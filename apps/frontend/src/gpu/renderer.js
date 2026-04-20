/**
 * gpu/renderer.js — Render loop + blob management + mouse handler
 *
 * Core GPU render loop extracted from bundle.js (lines 9049–9950).
 */

import { webgl } from '../webgl-fallback.js';

// ── Renderer state ──
let _backend = 'none';
let gpu = null;
let canvas = null;
let animFrame = null;
let startTime = 0;

// ── Visual state ──
let darkMode = 0;
let darkModeTarget = 0;
let audioLevel = 0;
let mouseNorm = [0.5, 0.5];

// ── Blob configs per page ──
const BLOB_COLORS = [
    [0.95, 0.50, 0.32],
    [0.30, 0.80, 0.78],
    [0.24, 0.54, 0.92],
];
const BLOB_COLORS_P3 = [
    [0.99, 0.46, 0.26],
    [0.22, 0.86, 0.84],
    [0.18, 0.50, 0.98],
];
const _useP3 = typeof window !== 'undefined' && window.matchMedia?.('color-gamut: p3').matches;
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

let blobCurrent = BLOB_CONFIGS.blog.map(b => ({ ...b }));
let blobTarget  = BLOB_CONFIGS.blog.map(b => ({ ...b }));

// ── Canvas setup ──

export function ensureCanvas() {
    canvas = document.getElementById('neuron-gpu-canvas');
    if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = 'neuron-gpu-canvas';
        const bgCanvas = document.querySelector('.bg-canvas');
        if (bgCanvas) bgCanvas.prepend(canvas);
        else document.body.prepend(canvas);
    }
    const bgCanvas = document.querySelector('.bg-canvas');
    if (bgCanvas && canvas.parentElement !== bgCanvas) {
        bgCanvas.prepend(canvas);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
    canvas.width  = Math.round(window.innerWidth  * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    canvas.style.cssText =
        'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;';

    return canvas;
}

export function hideCSSBlobs() {
    document.querySelectorAll('.bg-blob').forEach(b => { b.style.display = 'none'; });
}

// ── Blob management ──

export function pushBlobsToRenderer() {
    for (let i = 0; i < 3; i++) {
        const b = blobCurrent[i];
        const c = activeBlobColors[i];
        const eff_opacity = b.o * (1 - darkMode * 0.35);

        if (_backend === 'webgpu' && gpu) {
            gpu.set_blob(i, b.x, b.y, b.s, eff_opacity, c[0], c[1], c[2]);
        } else if (_backend === 'webgl' && webgl.ready) {
            webgl.setBlob(i, b.x, b.y, b.s, eff_opacity, c[0], c[1], c[2]);
        }
    }
}

// ── Mouse handler — immediate GPU push ──

let _mouseRaf = 0;
let _idleFrameCount = 0;

export function handleMouse(e) {
    const cx = e.clientX, cy = e.clientY;
    if (_mouseRaf) return;
    _mouseRaf = 1;
    mouseNorm[0] = cx / window.innerWidth;
    mouseNorm[1] = cy / window.innerHeight;
    _idleFrameCount = 0;

    // ★ Immediate push to GPU — bypasses rAF throttle
    if (_backend === 'webgpu' && gpu) {
        gpu.set_mouse(mouseNorm[0], mouseNorm[1]);
    } else if (_backend === 'webgl' && webgl.ready) {
        webgl.setMouse(mouseNorm[0], mouseNorm[1]);
    }

    Promise.resolve().then(() => { _mouseRaf = 0; });
}

// ── Resize handler ──

export function handleResize() {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
    const w = Math.round(window.innerWidth  * dpr);
    const h = Math.round(window.innerHeight * dpr);
    canvas.width  = w;
    canvas.height = h;

    if (_backend === 'webgpu' && gpu) {
        gpu.resize(w, h);
    } else if (_backend === 'webgl' && webgl.ready) {
        webgl.resize(w, h);
    }
}

// ── Render loop constants ──

const BLOB_DECAY_RATE = 1.6;
const DARK_DECAY_RATE = 2.5;
let lastFrameTime = 0;
let _blobsConverged = false;
let _darkConverged = false;

// Input throttle
let _inputActive = false;
let _inputTimer = 0;
let _skipCount = 0;

function onInputStart() {
    _inputActive = true;
    _skipCount = 0;
    clearTimeout(_inputTimer);
    _inputTimer = setTimeout(() => { _inputActive = false; }, 400);
}

function hookInputThrottle() {
    const events = ['pointerdown', 'keydown', 'focusin'];
    events.forEach(evt => {
        document.addEventListener(evt, onInputStart, { passive: true, capture: true });
    });
}
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hookInputThrottle);
} else {
    hookInputThrottle();
}

// ── WebGPU init ──

export async function tryWebGPU() {
    if (!navigator.gpu) {
        console.info('[NeuronGPU] WebGPU API not available, trying WebGL...');
        return false;
    }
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
        const module = await import('../../wgpu-renderer/pkg/neuron_gpu.js');
        await module.default();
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

// ── WebGL init ──

export function tryWebGL() {
    try {
        const oldCanvas = document.getElementById('neuron-gpu-canvas');
        if (oldCanvas) oldCanvas.remove();
        canvas = null;
        ensureCanvas();

        if (!webgl.init(canvas)) {
            console.warn('[NeuronGPU] WebGL context creation failed');
            return false;
        }

        const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
        webgl.resize(
            Math.round(window.innerWidth * dpr),
            Math.round(window.innerHeight * dpr)
        );

        _backend = 'webgl';
        console.log('[NeuronGPU] ✓ WebGL fallback renderer active');
        return true;
    } catch (e) {
        console.warn('[NeuronGPU] WebGL init failed:', e);
        return false;
    }
}

// ── Static mode ──

export function activateStatic() {
    _backend = 'static';
    if (canvas) canvas.style.display = 'none';
    document.querySelectorAll('.bg-blob').forEach(b => { b.style.display = ''; });
    document.querySelectorAll('.blob-inner').forEach(b => { b.style.animation = 'none'; });
    document.querySelectorAll('.bg-blob').forEach(b => { b.style.willChange = 'auto'; });
    console.log('[NeuronGPU] Static mode — CSS blobs visible');
}

// ── Main loop ──

export function loop() {
    if (_backend === 'none') return;

    if (document.hidden) {
        animFrame = requestAnimationFrame(loop);
        return;
    }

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

    const blobAlpha = 1 - Math.exp(-BLOB_DECAY_RATE * dt);
    const darkAlpha = 1 - Math.exp(-DARK_DECAY_RATE * dt);

    if (!_darkConverged) {
        if (Math.abs(darkMode - darkModeTarget) > 0.001) {
            darkMode += (darkModeTarget - darkMode) * darkAlpha;
        } else {
            darkMode = darkModeTarget;
            _darkConverged = true;
        }
    }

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

    const needBlobPush = !_blobsConverged || !_darkConverged;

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
            console.warn('[NeuronGPU] WebGPU render error, falling back to WebGL:', e.message || e);
            gpu = null;
            _backend = 'none';
            if (tryWebGL()) {
                _backend = 'webgl';
                pushBlobsToRenderer();
                console.log('[NeuronGPU] ✓ Recovered: WebGL fallback active');
            } else {
                console.error('[NeuronGPU] Both WebGPU and WebGL failed');
                activateStatic();
            }
        }
    } else if (_backend === 'webgl' && webgl.ready) {
        if (webgl._gl?.isContextLost?.()) {
            // Context lost — skip frame
        } else {
            webgl.setMouse(mouseNorm[0], mouseNorm[1]);
            webgl.setAudioLevel(audioLevel);
            if (needBlobPush) {
                webgl.setDarkMode(darkMode);
                pushBlobsToRenderer();
            } else {
                webgl.setDarkMode(darkMode);
            }
            webgl.render();
        }
    }

    animFrame = requestAnimationFrame(loop);
}

// ── State accessors ──

export function setBackend(b) { _backend = b; }
export function getBackend() { return _backend; }
export function getGpu() { return gpu; }
export function setGpu(g) { gpu = g; }
export function getDarkMode() { return darkMode; }
export function getDarkModeTarget() { return darkModeTarget; }
export function setDarkModeTarget(v) { darkModeTarget = v; }
export function getDarkConverged() { return _darkConverged; }
export function setDarkConverged(v) { _darkConverged = v; }
export function getBlobsConverged() { return _blobsConverged; }
export function setBlobsConverged(v) { _blobsConverged = v; }
export function setAudioLevel(v) { audioLevel = v; }
export function getAnimFrame() { return animFrame; }
export function setAnimFrame(v) { animFrame = v; }
export function getBlobTarget() { return blobTarget; }
export function getBlobCurrent() { return blobCurrent; }
export function getBlobConfigs() { return BLOB_CONFIGS; }
