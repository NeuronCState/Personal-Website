/**
 * gpu/bridge.js — GPU Rendering Bridge
 *
 * Manages the background visual effects with a three-tier fallback:
 *   1. WebGPU (Rust/WASM) — best quality, lowest CPU
 *   2. WebGL  (JS shader)  — same visuals, slightly more CPU
 *   3. Static (no animation) — CSS blob elements frozen, zero cost
 *
 * Exposes the public API and handles auto-init after DOM ready.
 */

import {
    ensureCanvas,
    hideCSSBlobs,
    pushBlobsToRenderer,
    handleMouse,
    handleResize,
    loop,
    tryWebGPU,
    tryWebGL,
    activateStatic,
    setBackend, getBackend, getGpu, setGpu,
    getDarkModeTarget, setDarkModeTarget, getDarkConverged, setDarkConverged,
    getBlobsConverged, setBlobsConverged,
    setAudioLevel,
    getAnimFrame, setAnimFrame,
    getBlobTarget, getBlobConfigs,
} from './renderer.js';

import { webgl } from '../webgl-fallback.js';

let _ready = false;
let _fallback = false;
let startTime = 0;
let canvas = null;

// ── Init ──────────────────────────────────────────────────────────────────

async function init() {
    // Tier 1: WebGL (default — most compatible)
    if (tryWebGL()) {
        hideCSSBlobs();
        finishInit();
        return true;
    }

    // Tier 2: WebGPU (best quality)
    if (await tryWebGPU()) {
        hideCSSBlobs();
        finishInit();
        return true;
    }

    // Tier 3: Static
    activateStatic();
    _fallback = true;
    return false;
}

function finishInit() {
    canvas = ensureCanvas();
    pushBlobsToRenderer();

    window.addEventListener('resize', handleResize, { passive: true });
    document.addEventListener('mousemove', handleMouse, { passive: true });

    if (canvas && getBackend() === 'webgl') {
        canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            console.warn('[NeuronGPU] WebGL context lost');
        });
        canvas.addEventListener('webglcontextrestored', () => {
            console.log('[NeuronGPU] WebGL context restored, re-initializing...');
            if (webgl.ready) pushBlobsToRenderer();
        });
    }

    if (document.body.classList.contains('dark-theme')) {
        setDarkModeTarget(1);
        setDarkConverged(false);
    }

    const _darkObserver = new MutationObserver(() => {
        const isDark = document.body.classList.contains('dark-theme');
        setDarkModeTarget(isDark ? 1 : 0);
    });
    _darkObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

    startTime = performance.now() * 0.001;
    _ready = true;
    setAnimFrame(requestAnimationFrame(loop));
}

// ── Public API ──

export const NeuronGPUBridge = {
    init,

    get ready()    { return _ready; },
    get fallback() { return _fallback; },
    get backend()  { return getBackend(); },

    morphBlobsForPage(pageName) {
        if (_fallback) return;
        const conf = getBlobConfigs()[pageName] || getBlobConfigs().blog;
        const target = getBlobTarget();
        for (let i = 0; i < 3; i++) {
            target[i] = { ...conf[i] };
        }
        setBlobsConverged(false);
    },

    setDarkMode(dark) {
        setDarkModeTarget(dark ? 1 : 0);
        setDarkConverged(false);
    },

    setAudioLevel(v) {
        setAudioLevel(v);
    },

    pause() {
        const af = getAnimFrame();
        if (af) { cancelAnimationFrame(af); setAnimFrame(null); }
    },

    resume() {
        if (_ready && !getAnimFrame()) {
            setAnimFrame(requestAnimationFrame(loop));
        }
    },

    destroy() {
        const af = getAnimFrame();
        if (af) { cancelAnimationFrame(af); setAnimFrame(null); }
        window.removeEventListener('resize', handleResize);
        document.removeEventListener('mousemove', handleMouse);
        _ready = false;
        setGpu(null);
        if (webgl.destroy) webgl.destroy();
        setBackend('none');
    },

    switchBackend(backend) {
        if (!_ready) return Promise.reject(new Error('Not initialized'));

        if (backend === 'webgpu') {
            if (getBackend() === 'webgpu') return Promise.resolve('webgpu');
            const oldCanvas = document.getElementById('neuron-gpu-canvas');
            if (oldCanvas) oldCanvas.remove();
            canvas = null;
            setBackend('none');
            setGpu(null);
            return (async () => {
                const ok = await tryWebGPU();
                if (!ok) throw new Error('WebGPU unavailable');
                hideCSSBlobs();
                pushBlobsToRenderer();
                return 'webgpu';
            })();
        } else if (backend === 'webgl') {
            if (getBackend() === 'webgl') return Promise.resolve('webgl');
            const af = getAnimFrame();
            if (af) { cancelAnimationFrame(af); setAnimFrame(null); }
            setGpu(null);
            setBackend('none');
            setBlobsConverged(false);
            setDarkConverged(false);
            const ok = tryWebGL();
            if (!ok) return Promise.resolve('none');
            hideCSSBlobs();
            pushBlobsToRenderer();
            _ready = true;
            setAnimFrame(requestAnimationFrame(loop));
            return Promise.resolve('webgl');
        }
        return Promise.reject(new Error('Unknown backend: ' + backend));
    },
};

// ── Auto-init ──

function autoInit() {
    const tryInit = () => {
        if (window.NeuronGPUBridge) {
            NeuronGPUBridge.init().catch(e => {
                console.warn('[NeuronGPU] Auto-init error:', e);
            });
        } else {
            setTimeout(tryInit, 10);
        }
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', tryInit);
    } else {
        tryInit();
    }
}

autoInit();

// Expose globally for legacy compatibility
if (typeof window !== 'undefined') {
    window.NeuronGPUBridge = NeuronGPUBridge;
}
