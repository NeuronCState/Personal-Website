/**
 * webgl-fallback.js — WebGL Fallback Renderer
 *
 * Pure-JS WebGL2/WebGL1 renderer that replicates the Rust/WebGPU
 * shader (metaball blobs, mica dark-mode, breathing, audio-reactive).
 * Used when WebGPU or the Rust WASM module is unavailable.
 *
 * Single full-screen triangle, all computation in fragment shader.
 */

window.NeuronWebGLRenderer = (() => {
    'use strict';

    let gl = null;
    let program = null;
    let canvas = null;
    let animFrame = null;
    let startTime = 0;
    let _ready = false;

    // ── Uniform locations ──
    const loc = {};

    // ── State mirrors (same as gpu-bridge) ──
    let darkMode = 0;
    let audioLevel = 0;
    let mouseNorm = [0.5, 0.5];
    const blobs = [
        { x: 0.5, y: 0.5, s: 1.0, o: 0.0, r: 1, g: 1, b: 1 },
        { x: 0.5, y: 0.5, s: 1.0, o: 0.0, r: 1, g: 1, b: 1 },
        { x: 0.5, y: 0.5, s: 1.0, o: 0.0, r: 1, g: 1, b: 1 },
    ];

    // ── Shaders ──

    const VERT_SRC = `
        attribute vec2 a_pos;
        void main() {
            gl_Position = vec4(a_pos, 0.0, 1.0);
        }
    `;

    // Fragment shader — port of the WGSL neuron-bg shader
    const FRAG_SRC = `
        precision highp float;

        uniform vec2 u_resolution;
        uniform float u_time;
        uniform float u_dark_mode;
        uniform vec2 u_mouse;
        uniform float u_audio_level;

        // Blob data: [x, y, scale, opacity, r, g, b, _]
        uniform vec4 u_blob_pos[3];   // xy = position, z = scale, w = opacity
        uniform vec3 u_blob_color[3]; // rgb

        // Soft inverse-square metaball field
        float blob_field(vec2 p, vec2 centre, float radius) {
            float d2 = dot(p - centre, p - centre);
            float r2 = radius * radius;
            return r2 / (d2 + r2 * 0.08);
        }

        void main() {
            vec2 px = gl_FragCoord.xy;
            vec2 uv = px / u_resolution;
            // Flip Y — WebGL's gl_FragCoord.y is bottom-up
            uv.y = 1.0 - uv.y;
            px.y = u_resolution.y - px.y;

            vec3 colour = vec3(0.0);
            float alpha = 0.0;

            // 1. Metaball blobs
            for (int i = 0; i < 3; i++) {
                vec2 centre = u_blob_pos[i].xy * u_resolution;
                float base_r = u_blob_pos[i].z * min(u_resolution.x, u_resolution.y) * 0.35;
                float opacity = u_blob_pos[i].w;

                if (opacity < 0.001) continue;

                // Breathing — visible drift + scale pulse
                float phase = u_time * 0.13 + float(i) * 2.094;
                float bx = sin(phase) * base_r * 0.14;
                float by = cos(phase * 0.57 + 1.0) * base_r * 0.12;
                float bs = 1.0 + sin(phase * 0.79) * 0.09;

                // Audio-reactive pulse
                float ap = 1.0 + u_audio_level * 0.18;

                vec2 c = centre + vec2(bx, by);
                float r = base_r * bs * ap;

                float f = blob_field(px, c, r);
                float intensity = smoothstep(0.12, 0.55, f) * opacity;
                float bloom = smoothstep(0.06, 0.30, f) * u_audio_level * 0.25 * opacity;

                colour += u_blob_color[i] * (intensity + bloom);
                alpha = max(alpha, intensity + bloom);
            }

            // 2. Dark-mode mica gradient
            if (u_dark_mode > 0.01) {
                vec3 mica = vec3(0.0);

                float d1 = distance(uv, vec2(0.25, 0.20));
                mica += vec3(0.94, 0.62, 0.48) * exp(-d1 * d1 * 3.0) * 0.09;

                float d2 = distance(uv, vec2(0.80, 0.45));
                mica += vec3(0.36, 0.75, 0.74) * exp(-d2 * d2 * 3.5) * 0.07;

                float d3 = distance(uv, vec2(0.30, 0.82));
                mica += vec3(0.29, 0.56, 0.85) * exp(-d3 * d3 * 3.0) * 0.06;

                float dm = u_dark_mode;
                // Lightly tint blobs and add subtle mica ambient (keep saturation)
                colour = colour * (1.0 - dm * 0.18) + mica * dm * 0.45;
                alpha = max(alpha, max(max(mica.r, mica.g), mica.b) * 2.5 * dm);
            }

            // 3. Mouse proximity ambient glow — wide, visible halo
            vec2 mouse_px = u_mouse * u_resolution;
            // Flip mouse Y to match
            mouse_px.y = u_resolution.y - mouse_px.y;
            float mouse_d = distance(px, mouse_px);
            float mouse_glow = exp(-mouse_d * mouse_d / (320.0 * 320.0)) * 0.14;
            if (mouse_glow > 0.001) {
                vec3 glow_col = u_dark_mode > 0.5
                    ? vec3(0.75, 0.80, 0.88)
                    : vec3(0.95, 0.55, 0.40);
                colour += glow_col * mouse_glow;
                alpha = max(alpha, mouse_glow);
            }

            // Output (premultiplied alpha)
            float a = clamp(alpha, 0.0, 1.0);
            gl_FragColor = vec4(colour * a, a);
        }
    `;

    // ── Helpers ──

    function compileShader(type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            console.error('[WebGL] Shader compile:', gl.getShaderInfoLog(s));
            gl.deleteShader(s);
            return null;
        }
        return s;
    }

    function createProgram(vSrc, fSrc) {
        const v = compileShader(gl.VERTEX_SHADER, vSrc);
        const f = compileShader(gl.FRAGMENT_SHADER, fSrc);
        if (!v || !f) return null;
        const p = gl.createProgram();
        gl.attachShader(p, v);
        gl.attachShader(p, f);
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
            console.error('[WebGL] Link:', gl.getProgramInfoLog(p));
            return null;
        }
        // Detach & delete shaders after linking
        gl.detachShader(p, v);
        gl.detachShader(p, f);
        gl.deleteShader(v);
        gl.deleteShader(f);
        return p;
    }

    // ── Public API ──

    function init(canvasEl) {
        canvas = canvasEl;

        // Request Display P3 color space when available for wider gamut
        // preserveDrawingBuffer: true prevents the compositor from reading a cleared
        // buffer during GSAP layer recomposition (page switch animations)
        const ctxOpts = { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true, colorSpace: 'display-p3' };
        const ctxOptsFallback = { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true };

        // Try WebGL2 first (with P3, then sRGB), then WebGL1
        gl = canvas.getContext('webgl2', ctxOpts);
        if (!gl) gl = canvas.getContext('webgl2', ctxOptsFallback);
        if (!gl) {
            gl = canvas.getContext('webgl', ctxOpts);
            if (!gl) gl = canvas.getContext('webgl', ctxOptsFallback);
        }
        if (!gl) {
            console.warn('[WebGL] No WebGL support');
            return false;
        }

        program = createProgram(VERT_SRC, FRAG_SRC);
        if (!program) return false;

        // Full-screen triangle (over-sized to cover clip space)
        const verts = new Float32Array([-1, -1, 3, -1, -1, 3]);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

        const aPos = gl.getAttribLocation(program, 'a_pos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        gl.useProgram(program);

        // Cache uniform locations
        loc.resolution = gl.getUniformLocation(program, 'u_resolution');
        loc.time = gl.getUniformLocation(program, 'u_time');
        loc.dark_mode = gl.getUniformLocation(program, 'u_dark_mode');
        loc.mouse = gl.getUniformLocation(program, 'u_mouse');
        loc.audio_level = gl.getUniformLocation(program, 'u_audio_level');
        for (let i = 0; i < 3; i++) {
            loc[`blob_pos_${i}`] = gl.getUniformLocation(program, `u_blob_pos[${i}]`);
            loc[`blob_color_${i}`] = gl.getUniformLocation(program, `u_blob_color[${i}]`);
        }

        // Blending for premultiplied alpha compositing
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        _ready = true;
        startTime = performance.now() * 0.001;

        console.log('[WebGL] ✓ Fallback renderer active');
        return true;
    }

    function resize(w, h) {
        if (!canvas) return;
        canvas.width = w;
        canvas.height = h;
        if (gl) gl.viewport(0, 0, w, h);
    }

    function render() {
        if (!_ready || !gl) return;

        // Clear to fully transparent — required with preserveDrawingBuffer:true
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        const time = performance.now() * 0.001 - startTime;

        gl.uniform2f(loc.resolution, canvas.width, canvas.height);
        gl.uniform1f(loc.time, time);
        gl.uniform1f(loc.dark_mode, darkMode);
        gl.uniform2f(loc.mouse, mouseNorm[0], mouseNorm[1]);
        gl.uniform1f(loc.audio_level, audioLevel);

        for (let i = 0; i < 3; i++) {
            const b = blobs[i];
            gl.uniform4f(loc[`blob_pos_${i}`], b.x, b.y, b.s, b.o);
            gl.uniform3f(loc[`blob_color_${i}`], b.r, b.g, b.b);
        }

        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function destroy() {
        if (program && gl) {
            gl.deleteProgram(program);
            program = null;
        }
        gl = null;
        _ready = false;
    }

    return {
        init,
        resize,
        render,
        destroy,

        get ready() { return _ready; },
        get _gl() { return gl; },

        setDarkMode(v) { darkMode = v; },
        setAudioLevel(v) { audioLevel = v; },
        setMouse(x, y) { mouseNorm = [x, y]; },

        setBlob(idx, x, y, s, o, r, g, b) {
            if (idx < 3) {
                blobs[idx] = { x, y, s, o, r, g, b };
            }
        },
    };
})();
