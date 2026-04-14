(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // ../../../Personal-Website-main/frontend/js/gpu-bridge.js
  window.NeuronGPUBridge = (() => {
    "use strict";
    let _backend = "none";
    let _ready = false;
    let _fallback = false;
    let gpu = null;
    let webglRenderer = null;
    let canvas = null;
    let animFrame = null;
    let startTime = 0;
    let darkMode = 0;
    let darkModeTarget = 0;
    let audioLevel = 0;
    let mouseNorm = [0.5, 0.5];
    const BLOB_COLORS = [
      [0.95, 0.5, 0.32],
      // warm copper (more saturated)
      [0.3, 0.8, 0.78],
      // teal
      [0.24, 0.54, 0.92]
      // blue
    ];
    const BLOB_COLORS_P3 = [
      [0.99, 0.46, 0.26],
      // warm copper — out-of-sRGB red-orange
      [0.22, 0.86, 0.84],
      // teal — extended green
      [0.18, 0.5, 0.98]
      // blue — deeper vivid blue
    ];
    const _useP3 = window.matchMedia("(color-gamut: p3)").matches;
    const activeBlobColors = _useP3 ? BLOB_COLORS_P3 : BLOB_COLORS;
    const BLOB_CONFIGS = {
      blog: [{ x: 0.18, y: 0.12, s: 1.1, o: 0.68 }, { x: 0.85, y: 0.55, s: 1.02, o: 0.58 }, { x: 0.4, y: 0.82, s: 0.96, o: 0.5 }],
      wall: [{ x: 0.72, y: 0.18, s: 1.22, o: 0.62 }, { x: 0.15, y: 0.65, s: 1.1, o: 0.52 }, { x: 0.88, y: 0.85, s: 0.88, o: 0.44 }],
      teach: [{ x: 0.85, y: 0.12, s: 1.18, o: 0.6 }, { x: 0.1, y: 0.5, s: 0.9, o: 0.5 }, { x: 0.55, y: 0.88, s: 0.82, o: 0.42 }],
      yiban: [{ x: 0.25, y: 0.8, s: 1.15, o: 0.6 }, { x: 0.8, y: 0.2, s: 1, o: 0.52 }, { x: 0.12, y: 0.25, s: 0.92, o: 0.44 }],
      cloud: [{ x: 0.08, y: 0.78, s: 1.28, o: 0.6 }, { x: 0.92, y: 0.15, s: 1.14, o: 0.5 }, { x: 0.5, y: 0.42, s: 0.8, o: 0.4 }],
      monitor: [{ x: 0.82, y: 0.78, s: 0.86, o: 0.46 }, { x: 0.2, y: 0.18, s: 0.78, o: 0.38 }, { x: 0.55, y: 0.5, s: 0.72, o: 0.32 }],
      about: [{ x: 0.5, y: 0.15, s: 1.25, o: 0.65 }, { x: 0.12, y: 0.72, s: 1, o: 0.52 }, { x: 0.88, y: 0.6, s: 1.1, o: 0.48 }]
    };
    let blobCurrent = BLOB_CONFIGS.blog.map((b) => ({ ...b }));
    let blobTarget = BLOB_CONFIGS.blog.map((b) => ({ ...b }));
    function ensureCanvas() {
      canvas = document.getElementById("neuron-gpu-canvas");
      if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.id = "neuron-gpu-canvas";
        const bgCanvas2 = document.querySelector(".bg-canvas");
        if (bgCanvas2) bgCanvas2.prepend(canvas);
        else document.body.prepend(canvas);
      }
      const bgCanvas = document.querySelector(".bg-canvas");
      if (bgCanvas && canvas.parentElement !== bgCanvas) {
        bgCanvas.prepend(canvas);
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 1);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;";
      return canvas;
    }
    function hideCSSBlobs() {
      document.querySelectorAll(".bg-blob").forEach((b) => {
        b.style.display = "none";
      });
    }
    async function tryWebGPU() {
      if (!navigator.gpu) {
        console.info("[NeuronGPU] WebGPU API not available, trying WebGL...");
        return false;
      }
      try {
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) {
          console.info("[NeuronGPU] WebGPU adapter unavailable (Safari?), trying WebGL...");
          return false;
        }
      } catch (adapterErr) {
        console.info("[NeuronGPU] WebGPU adapter request failed:", adapterErr.message);
        return false;
      }
      try {
        const module = await import("../wgpu-renderer/pkg/neuron_gpu.js");
        await module.default();
        ensureCanvas();
        gpu = await module.NeuronGPU.create("neuron-gpu-canvas");
        _backend = "webgpu";
        console.log("[NeuronGPU] \u2713 WebGPU (Rust/WASM) renderer active");
        return true;
      } catch (e) {
        console.warn("[NeuronGPU] WebGPU init failed:", e.message || e);
        gpu = null;
        return false;
      }
    }
    function tryWebGL() {
      if (!window.NeuronWebGLRenderer) {
        console.warn("[NeuronGPU] WebGL renderer module not loaded");
        return false;
      }
      try {
        ensureCanvas();
        if (!NeuronWebGLRenderer.init(canvas)) {
          console.warn("[NeuronGPU] WebGL context creation failed");
          return false;
        }
        const dpr = Math.min(window.devicePixelRatio || 1, 1);
        NeuronWebGLRenderer.resize(
          Math.round(window.innerWidth * dpr),
          Math.round(window.innerHeight * dpr)
        );
        webglRenderer = NeuronWebGLRenderer;
        _backend = "webgl";
        console.log("[NeuronGPU] \u2713 WebGL fallback renderer active");
        return true;
      } catch (e) {
        console.warn("[NeuronGPU] WebGL init failed:", e);
        webglRenderer = null;
        return false;
      }
    }
    function activateStatic() {
      _backend = "static";
      _fallback = true;
      if (canvas) canvas.style.display = "none";
      document.querySelectorAll(".blob-inner").forEach((b) => {
        b.style.animation = "none";
      });
      document.querySelectorAll(".bg-blob").forEach((b) => {
        b.style.willChange = "auto";
      });
      console.log("[NeuronGPU] Static mode \u2014 no GPU animation, blobs frozen");
    }
    async function init() {
      // Try WebGL first (default)
      if (tryWebGL()) {
        hideCSSBlobs();
        finishInit();
        return true;
      }
      // Then try WebGPU
      if (await tryWebGPU()) {
        hideCSSBlobs();
        finishInit();
        return true;
      }
      // Fall back to static
      activateStatic();
      return false;
    }
    function finishInit() {
      pushBlobsToRenderer();
      window.addEventListener("resize", handleResize, { passive: true });
      document.addEventListener("mousemove", handleMouse, { passive: true });
      if (canvas && _backend === "webgl") {
        canvas.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          console.warn("[NeuronGPU] WebGL context lost");
        });
        canvas.addEventListener("webglcontextrestored", () => {
          console.log("[NeuronGPU] WebGL context restored, re-initializing...");
          if (tryWebGL()) {
            pushBlobsToRenderer();
          }
        });
      }
      if (document.body.classList.contains("dark-theme")) {
        darkMode = darkModeTarget = 1;
      }
      const _darkObserver = new MutationObserver(() => {
        const isDark = document.body.classList.contains("dark-theme");
        const target = isDark ? 1 : 0;
        if (target !== darkModeTarget) {
          darkModeTarget = target;
          _darkConverged = false;
        }
      });
      _darkObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
      startTime = performance.now() * 1e-3;
      _ready = true;
      animFrame = requestAnimationFrame(loop);
    }
    function handleResize() {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1);
      const w = Math.round(window.innerWidth * dpr);
      const h = Math.round(window.innerHeight * dpr);
      canvas.width = w;
      canvas.height = h;
      if (_backend === "webgpu" && gpu) {
        gpu.resize(w, h);
      } else if (_backend === "webgl" && webglRenderer) {
        webglRenderer.resize(w, h);
      }
    }
    let _mouseRaf = 0;
    function handleMouse(e) {
      const cx = e.clientX, cy = e.clientY;
      if (_mouseRaf) return;
      _mouseRaf = 1;
      mouseNorm[0] = cx / window.innerWidth;
      mouseNorm[1] = cy / window.innerHeight;
      _idleFrameCount = 0;
      Promise.resolve().then(() => {
        _mouseRaf = 0;
      });
    }
    function pushBlobsToRenderer() {
      for (let i = 0; i < 3; i++) {
        const b = blobCurrent[i];
        const c = activeBlobColors[i];
        const eff_opacity = b.o * (1 - darkMode * 0.35);
        if (_backend === "webgpu" && gpu) {
          gpu.set_blob(i, b.x, b.y, b.s, eff_opacity, c[0], c[1], c[2]);
        } else if (_backend === "webgl" && webglRenderer) {
          webglRenderer.setBlob(i, b.x, b.y, b.s, eff_opacity, c[0], c[1], c[2]);
        }
      }
    }
    const BLOB_DECAY_RATE = 1.6;
    const DARK_DECAY_RATE = 2.5;
    let lastFrameTime = 0;
    let _blobsConverged = false;
    let _darkConverged = false;
    let _inputActive = false;
    let _inputTimer = 0;
    let _skipCount = 0;
    let _idleFrameCount = 0;
    function _onInputStart() {
      _inputActive = true;
      _skipCount = 0;
      clearTimeout(_inputTimer);
      _inputTimer = setTimeout(() => {
        _inputActive = false;
      }, 400);
    }
    function _hookInputThrottle() {
      const events = ["pointerdown", "keydown", "focusin"];
      events.forEach((evt) => {
        document.addEventListener(evt, _onInputStart, { passive: true, capture: true });
      });
    }
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", _hookInputThrottle);
    } else {
      _hookInputThrottle();
    }
    function loop() {
      if (!_ready) return;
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
      const now = performance.now() * 1e-3;
      const time = now - startTime;
      const dt = lastFrameTime ? Math.min(now - lastFrameTime, 0.05) : 0.016;
      lastFrameTime = now;
      const blobAlpha = 1 - Math.exp(-BLOB_DECAY_RATE * dt);
      const darkAlpha = 1 - Math.exp(-DARK_DECAY_RATE * dt);
      if (!_darkConverged) {
        if (Math.abs(darkMode - darkModeTarget) > 1e-3) {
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
        if (maxDelta < 5e-4) _blobsConverged = true;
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
      if (_backend === "webgpu" && gpu) {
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
          console.warn("[NeuronGPU] WebGPU render error, falling back to WebGL:", e.message || e);
          gpu = null;
          _backend = "none";
          if (tryWebGL()) {
            _backend = "webgl";
            pushBlobsToRenderer();
            console.log("[NeuronGPU] \u2713 Recovered: WebGL fallback active");
          } else {
            console.error("[NeuronGPU] Both WebGPU and WebGL failed");
            activateStatic();
          }
        }
      } else if (_backend === "webgl" && webglRenderer) {
        if (webglRenderer._gl && webglRenderer._gl.isContextLost && webglRenderer._gl.isContextLost()) {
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
    return {
      init,
      get ready() {
        return _ready;
      },
      get fallback() {
        return _fallback;
      },
      get backend() {
        return _backend;
      },
      /** Morph blobs to the target page layout. */
      morphBlobsForPage(pageName) {
        if (_fallback) return;
        const conf = BLOB_CONFIGS[pageName] || BLOB_CONFIGS.blog;
        for (let i = 0; i < 3; i++) {
          blobTarget[i] = { ...conf[i] };
        }
        _blobsConverged = false;
        _inputActive = false;
        clearTimeout(_inputTimer);
      },
      /** Smoothly transition between light / dark background. */
      setDarkMode(dark) {
        darkModeTarget = dark ? 1 : 0;
        _darkConverged = false;
      },
      /** Feed current audio frequency energy (0..1). */
      setAudioLevel(v) {
        audioLevel = v;
      },
      /** Pause the render loop — canvas stays visible (frozen last frame). */
      pause() {
        if (animFrame) {
          cancelAnimationFrame(animFrame);
          animFrame = null;
        }
      },
      /** Resume after pause — restart render loop. */
      resume() {
        if (_ready && !animFrame) animFrame = requestAnimationFrame(loop);
      },
      /** Tear down. */
      destroy() {
        if (animFrame) cancelAnimationFrame(animFrame);
        window.removeEventListener("resize", handleResize);
        document.removeEventListener("mousemove", handleMouse);
        _ready = false;
        if (_backend === "webgpu") gpu = null;
        if (_backend === "webgl" && webglRenderer) {
          webglRenderer.destroy();
          webglRenderer = null;
        }
        _backend = "none";
      }
    };
  })();
  (function _autoInit() {
    const go = () => NeuronGPUBridge.init().catch((e) => {
      console.warn("[NeuronGPU] Auto-init error:", e);
    });
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", go);
    } else {
      go();
    }
  })();
})();
