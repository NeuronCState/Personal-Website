/**
 * gpu-bridge.js — GPU Rendering Bridge
 *
 * Manages the background visual effects with a three-tier fallback:
 *   1. WebGPU (Rust/WASM) — best quality, lowest CPU
 *   2. WebGL  (JS shader)  — same visuals, slightly more CPU
 *   3. Static (no animation) — CSS blob elements frozen, zero cost
 *
 * CSS blob animations are NEVER used as an animated fallback.
 */

window.NeuronGPUBridge = (() => {
    'use strict';

    // ── Renderer state ──
    let _backend = 'none';       // 'webgpu' | 'webgl' | 'static' | 'none'
    let _ready = false;
    let _fallback = false;       // true → no GPU renderer, static only

    let gpu = null;              // Rust NeuronGPU WASM instance (tier 1)
    let webglRenderer = null;    // NeuronWebGLRenderer (tier 2)
    let canvas = null;
    let animFrame = null;
    let startTime = 0;

    // ── Current state ──
    let darkMode = 0;
    let darkModeTarget = 0;
    let audioLevel = 0;
    let mouseNorm = [0.5, 0.5];

    // ── Blob configs per page (normalised screen coords) ──
    // sRGB base colors — saturated for punch
    const BLOB_COLORS = [
        [0.95, 0.50, 0.32],   // warm copper (more saturated)
        [0.30, 0.80, 0.78],   // teal
        [0.24, 0.54, 0.92],   // blue
    ];

    // P3 wide-gamut colors — used when display supports Display P3
    const BLOB_COLORS_P3 = [
        [0.99, 0.46, 0.26],   // warm copper — out-of-sRGB red-orange
        [0.22, 0.86, 0.84],   // teal — extended green
        [0.18, 0.50, 0.98],   // blue — deeper vivid blue
    ];

    // Select palette based on display gamut
    const _useP3 = window.matchMedia('(color-gamut: p3)').matches;
    const activeBlobColors = _useP3 ? BLOB_COLORS_P3 : BLOB_COLORS;

    const BLOB_CONFIGS = {
        blog:    [{ x: 0.18, y: 0.12, s: 1.10, o: 0.68 }, { x: 0.85, y: 0.55, s: 1.02, o: 0.58 }, { x: 0.40, y: 0.82, s: 0.96, o: 0.50 }],
        wall:    [{ x: 0.72, y: 0.18, s: 1.22, o: 0.62 }, { x: 0.15, y: 0.65, s: 1.10, o: 0.52 }, { x: 0.88, y: 0.85, s: 0.88, o: 0.44 }],
        teach:   [{ x: 0.85, y: 0.12, s: 1.18, o: 0.60 }, { x: 0.10, y: 0.50, s: 0.90, o: 0.50 }, { x: 0.55, y: 0.88, s: 0.82, o: 0.42 }],
        yiban:   [{ x: 0.25, y: 0.80, s: 1.15, o: 0.60 }, { x: 0.80, y: 0.20, s: 1.00, o: 0.52 }, { x: 0.12, y: 0.25, s: 0.92, o: 0.44 }],
        cloud:   [{ x: 0.08, y: 0.78, s: 1.28, o: 0.60 }, { x: 0.92, y: 0.15, s: 1.14, o: 0.50 }, { x: 0.50, y: 0.42, s: 0.80, o: 0.40 }],
        monitor: [{ x: 0.82, y: 0.78, s: 0.86, o: 0.46 }, { x: 0.20, y: 0.18, s: 0.78, o: 0.38 }, { x: 0.55, y: 0.50, s: 0.72, o: 0.32 }],
        about:   [{ x: 0.50, y: 0.15, s: 1.25, o: 0.65 }, { x: 0.12, y: 0.72, s: 1.00, o: 0.52 }, { x: 0.88, y: 0.60, s: 1.10, o: 0.48 }],
    };

    // Interpolation state
    let blobCurrent = BLOB_CONFIGS.blog.map(b => ({ ...b }));
    let blobTarget  = BLOB_CONFIGS.blog.map(b => ({ ...b }));

    // ── Canvas setup (shared by both GPU tiers) ────────────────

    function ensureCanvas() {
        canvas = document.getElementById('neuron-gpu-canvas');
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.id = 'neuron-gpu-canvas';
            // ★ canvas 放回 .bg-canvas 内部
            const bgCanvas = document.querySelector('.bg-canvas');
            if (bgCanvas) bgCanvas.prepend(canvas);
            else document.body.prepend(canvas);
        }
        // ★ 确保 canvas 在 .bg-canvas 内部
        const bgCanvas = document.querySelector('.bg-canvas');
        if (bgCanvas && canvas.parentElement !== bgCanvas) {
            bgCanvas.prepend(canvas);
        }

        // Cap render DPR at 1.0 — soft blobs look identical at lower resolution
        // but GPU commit cost drops 2-4x (the CSS size stays 100% so it upscales)
        const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
        canvas.width  = Math.round(window.innerWidth  * dpr);
        canvas.height = Math.round(window.innerHeight * dpr);
        canvas.style.cssText =
            'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;';

        return canvas;
    }

    /** Hide CSS blob elements — GPU/WebGL canvas takes over */
    function hideCSSBlobs() {
        document.querySelectorAll('.bg-blob').forEach(b => {
            b.style.display = 'none';
        });
    }

    // ── Tier 1: WebGPU (Rust WASM) ─────────────────────────────

    async function tryWebGPU() {
        if (!navigator.gpu) {
            console.info('[NeuronGPU] WebGPU API not available, trying WebGL...');
            return false;
        }

        // Safari exposes navigator.gpu but may lack a usable adapter
        try {
            const adapter = await navigator.gpu.requestAdapter();
            if (!adapter) {
                console.info('[NeuronGPU] WebGPU adapter unavailable (Safari?), trying WebGL...');
                return false;
            }
        } catch (adapterErr) {
            console.info('[NeuronGPU] WebGPU adapter request failed:', adapterErr.message);
            return false;
        }

        try {
            const module = await import('../wgpu-renderer/pkg/neuron_gpu.js');
            await module.default();  // init WASM

            ensureCanvas();
            gpu = await module.NeuronGPU.create('neuron-gpu-canvas');

            _backend = 'webgpu';
            console.log('[NeuronGPU] ✓ WebGPU (Rust/WASM) renderer active');
            return true;
        } catch (e) {
            console.warn('[NeuronGPU] WebGPU init failed:', e.message || e);
            gpu = null;
            return false;
        }
    }

    // ── Tier 2: WebGL (JS fallback) ─────────────────────────────

    function tryWebGL() {
        if (!window.NeuronWebGLRenderer) {
            console.warn('[NeuronGPU] WebGL renderer module not loaded');
            return false;
        }

        try {
            ensureCanvas();

            if (!NeuronWebGLRenderer.init(canvas)) {
                console.warn('[NeuronGPU] WebGL context creation failed');
                return false;
            }

            const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
            NeuronWebGLRenderer.resize(
                Math.round(window.innerWidth * dpr),
                Math.round(window.innerHeight * dpr)
            );

            webglRenderer = NeuronWebGLRenderer;
            _backend = 'webgl';
            console.log('[NeuronGPU] ✓ WebGL fallback renderer active');
            return true;
        } catch (e) {
            console.warn('[NeuronGPU] WebGL init failed:', e);
            webglRenderer = null;
            return false;
        }
    }

    // ── Tier 3: Static (no animation) ───────────────────────────

    function activateStatic() {
        _backend = 'static';
        _fallback = true;
        // Hide GPU canvas (nothing is rendering to it)
        if (canvas) canvas.style.display = 'none';
        // Keep CSS blobs visible but FREEZE their animations to avoid jank
        document.querySelectorAll('.blob-inner').forEach(b => {
            b.style.animation = 'none';
        });
        document.querySelectorAll('.bg-blob').forEach(b => {
            b.style.willChange = 'auto';
        });
        console.log('[NeuronGPU] Static mode — no GPU animation, blobs frozen');
    }

    // ── Initialisation ─────────────────────────────────────────

    async function init() {
        // Tier 1: WebGL (default — most compatible)
        if (tryWebGL()) {
            hideCSSBlobs();
            finishInit();
            return true;
        }

        // Tier 2: WebGPU (best quality, try next)
        if (await tryWebGPU()) {
            hideCSSBlobs();
            finishInit();
            return true;
        }

        // Tier 3: Static (minimal — frozen blobs, no animation)
        activateStatic();
        return false;
    }

    function finishInit() {
        pushBlobsToRenderer();

        window.addEventListener('resize', handleResize, { passive: true });
        document.addEventListener('mousemove', handleMouse, { passive: true });

        // WebGL context loss recovery
        if (canvas && _backend === 'webgl') {
            canvas.addEventListener('webglcontextlost', (e) => {
                e.preventDefault(); // Allow context restore
                console.warn('[NeuronGPU] WebGL context lost');
            });
            canvas.addEventListener('webglcontextrestored', () => {
                console.log('[NeuronGPU] WebGL context restored, re-initializing...');
                if (tryWebGL()) {
                    pushBlobsToRenderer();
                }
            });
        }

        if (document.body.classList.contains('dark-theme')) {
            darkMode = darkModeTarget = 1;
        }

        // Watch for dark-theme class changes — pages.js may add/remove it
        // after GPU bridge init (script timing race)
        const _darkObserver = new MutationObserver(() => {
            const isDark = document.body.classList.contains('dark-theme');
            const target = isDark ? 1 : 0;
            if (target !== darkModeTarget) {
                darkModeTarget = target;
                _darkConverged = false;
            }
        });
        _darkObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

        startTime = performance.now() * 0.001;
        _ready = true;
        animFrame = requestAnimationFrame(loop);
    }

    // ── Event handlers ─────────────────────────────────────────

    function handleResize() {
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
        const w = Math.round(window.innerWidth  * dpr);
        const h = Math.round(window.innerHeight * dpr);
        canvas.width  = w;
        canvas.height = h;

        if (_backend === 'webgpu' && gpu) {
            gpu.resize(w, h);
        } else if (_backend === 'webgl' && webglRenderer) {
            webglRenderer.resize(w, h);
        }
    }

    let _mouseRaf = 0;
    function handleMouse(e) {
        // Coalesce rapid mouse events into a single rAF update
        const cx = e.clientX, cy = e.clientY;
        if (_mouseRaf) return;
        _mouseRaf = 1;
        mouseNorm[0] = cx / window.innerWidth;
        mouseNorm[1] = cy / window.innerHeight;
        _idleFrameCount = 0;  // ★ 鼠标移动时立即恢复全帧率
        // Reset flag in microtask (faster than rAF, but coalesces within same event burst)
        Promise.resolve().then(() => { _mouseRaf = 0; });
    }

    // ── Blob management ────────────────────────────────────────

    function pushBlobsToRenderer() {
        for (let i = 0; i < 3; i++) {
            const b = blobCurrent[i];
            const c = activeBlobColors[i];
            // Keep blobs visible in dark mode (65% opacity) instead of aggressively dimming
            const eff_opacity = b.o * (1 - darkMode * 0.35);

            if (_backend === 'webgpu' && gpu) {
                gpu.set_blob(i, b.x, b.y, b.s, eff_opacity, c[0], c[1], c[2]);
            } else if (_backend === 'webgl' && webglRenderer) {
                webglRenderer.setBlob(i, b.x, b.y, b.s, eff_opacity, c[0], c[1], c[2]);
            }
        }
    }

    // ── Render loop ────────────────────────────────────────────

    // Exponential decay rate (per second) — lower = slower, more graceful
    const BLOB_DECAY_RATE = 1.6;   // ~2.2s to reach 95% of target
    const DARK_DECAY_RATE = 2.5;   // ~1.2s for dark-mode crossfade
    let lastFrameTime = 0;
    let _blobsConverged = false;
    let _darkConverged = false;

    // ── Throttle: reduce GPU work during user input to lower INP ──
    let _inputActive = false;
    let _inputTimer = 0;
    let _skipCount = 0;
    let _idleFrameCount = 0;

    function _onInputStart() {
        _inputActive = true;
        _skipCount = 0;
        clearTimeout(_inputTimer);
        _inputTimer = setTimeout(() => { _inputActive = false; }, 400);
    }

    // Listen for user interactions that benefit from lower GPU overhead
    function _hookInputThrottle() {
        const events = ['pointerdown', 'keydown', 'focusin'];
        events.forEach(evt => {
            document.addEventListener(evt, _onInputStart, { passive: true, capture: true });
        });
    }
    // Hook after DOM ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _hookInputThrottle);
    } else {
        _hookInputThrottle();
    }

    function loop() {
        if (!_ready) return;

        // Skip rendering when tab is not visible — save CPU/GPU
        if (document.hidden) {
            animFrame = requestAnimationFrame(loop);
            return;
        }

        // During user input: render every 3rd frame (~20fps)
        // Uses setTimeout instead of rAF to avoid blocking the compositor thread
        if (_inputActive) {
            _skipCount++;
            if (_skipCount % 3 !== 0) {
                animFrame = requestAnimationFrame(loop);
                return;
            }
        }

        const now = performance.now() * 0.001;
        const time = now - startTime;
        const dt = lastFrameTime ? Math.min(now - lastFrameTime, 0.05) : 0.016;
        lastFrameTime = now;

        // Delta-time driven exponential ease (frame-rate independent)
        const blobAlpha = 1 - Math.exp(-BLOB_DECAY_RATE * dt);
        const darkAlpha = 1 - Math.exp(-DARK_DECAY_RATE * dt);

        // Smooth dark-mode transition — skip when converged
        if (!_darkConverged) {
            if (Math.abs(darkMode - darkModeTarget) > 0.001) {
                darkMode += (darkModeTarget - darkMode) * darkAlpha;
            } else {
                darkMode = darkModeTarget;
                _darkConverged = true;
            }
        }

        // Interpolate blobs toward target — skip when converged
        if (!_blobsConverged) {
            let maxDelta = 0;
            for (let i = 0; i < 3; i++) {
                const dx = blobTarget[i].x - blobCurrent[i].x;
                const dy = blobTarget[i].y - blobCurrent[i].y;
                const ds = blobTarget[i].s - blobCurrent[i].s;
                const do_ = blobTarget[i].o - blobCurrent[i].o;
                blobCurrent[i].x += dx * blobAlpha;
                blobCurrent[i].y += dy * blobAlpha;
                blobCurrent[i].s += ds * blobAlpha;
                blobCurrent[i].o += do_ * blobAlpha;
                maxDelta = Math.max(maxDelta, Math.abs(dx), Math.abs(dy), Math.abs(ds), Math.abs(do_));
            }
            if (maxDelta < 0.0005) _blobsConverged = true;
        }

        // Only push blob data to GPU when interpolation is active
        const needBlobPush = !_blobsConverged || !_darkConverged;

        // ★ 空闲节流：当 blob 和暗色模式都收敛且无音频时，降至 ~15fps
        const isIdle = _blobsConverged && _darkConverged && audioLevel < 0.01;
        if (isIdle) {
            _idleFrameCount = (_idleFrameCount || 0) + 1;
            if (_idleFrameCount % 4 !== 0) {
                animFrame = requestAnimationFrame(loop);
                return;
            }
        } else {
            _idleFrameCount = 0;
        }

        if (_backend === 'webgpu' && gpu) {
            try {
                gpu.set_time(time);
                gpu.set_mouse(mouseNorm[0], mouseNorm[1]);
                gpu.set_audio_level(audioLevel);
                if (needBlobPush) {
                    gpu.set_dark_mode(darkMode);
                    pushBlobsToRenderer();
                }
                gpu.render();
            } catch (e) {
                // WebGPU device lost — fallback to WebGL
                console.warn('[NeuronGPU] WebGPU render error, falling back to WebGL:', e.message || e);
                gpu = null;
                _backend = 'none';
                // Attempt WebGL fallback
                if (tryWebGL()) {
                    _backend = 'webgl';
                    pushBlobsToRenderer();
                    console.log('[NeuronGPU] ✓ Recovered: WebGL fallback active');
                } else {
                    console.error('[NeuronGPU] Both WebGPU and WebGL failed');
                    activateStatic();
                }
            }
        } else if (_backend === 'webgl' && webglRenderer) {
            // Check for WebGL context loss
            if (webglRenderer._gl && webglRenderer._gl.isContextLost && webglRenderer._gl.isContextLost()) {
                // Context lost — skip this frame, browser will fire webglcontextrestored
            } else {
                webglRenderer.setMouse(mouseNorm[0], mouseNorm[1]);
                webglRenderer.setAudioLevel(audioLevel);
                if (needBlobPush) {
                    webglRenderer.setDarkMode(darkMode);
                    pushBlobsToRenderer();
                }
                webglRenderer.render();
            }
        }

        animFrame = requestAnimationFrame(loop);
    }

    // ── Public API ─────────────────────────────────────────────

    // FPS display removed

    return {
        init,

        get ready()    { return _ready; },
        get fallback() { return _fallback; },
        get backend()  { return _backend; },

        /** Morph blobs to the target page layout. */
        morphBlobsForPage(pageName) {
            if (_fallback) return;
            const conf = BLOB_CONFIGS[pageName] || BLOB_CONFIGS.blog;
            for (let i = 0; i < 3; i++) {
                blobTarget[i] = { ...conf[i] };
            }
            _blobsConverged = false; // re-enable interpolation
            // Cancel input throttle — page switch needs full framerate for smooth blob morph
            _inputActive = false;
            clearTimeout(_inputTimer);
        },

        /** Smoothly transition between light / dark background. */
        setDarkMode(dark) {
            darkModeTarget = dark ? 1 : 0;
            _darkConverged = false; // re-enable interpolation
        },

        /** Feed current audio frequency energy (0..1). */
        setAudioLevel(v) {
            audioLevel = v;
        },

        /** Pause the render loop — canvas stays visible (frozen last frame). */
        pause() {
            if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
            // ★ 不再隐藏 canvas —— 保留最后一帧可见，模态框下仍能看到光球
        },

        /** Resume after pause — restart render loop. */
        resume() {
            if (_ready && !animFrame) animFrame = requestAnimationFrame(loop);
        },

        /** Tear down. */
        destroy() {
            if (animFrame) cancelAnimationFrame(animFrame);
            window.removeEventListener('resize', handleResize);
            document.removeEventListener('mousemove', handleMouse);
            _ready = false;

            if (_backend === 'webgpu') gpu = null;
            if (_backend === 'webgl' && webglRenderer) {
                webglRenderer.destroy();
                webglRenderer = null;
            }
            _backend = 'none';
        },
    };
})();

// ── Auto-init after DOM ready ──
(function _autoInit() {
    const go = () => NeuronGPUBridge.init().catch(e => {
        console.warn('[NeuronGPU] Auto-init error:', e);
    });
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', go);
    } else {
        go();
    }
})();
