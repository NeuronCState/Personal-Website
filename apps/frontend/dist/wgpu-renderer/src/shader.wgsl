// ═══════════════════════════════════════════════════════════════
// neuron-bg  —  Full-screen background shader
//
// Renders soft metaball blobs (light mode), mica gradient overlay
// (dark mode), and audio-reactive bloom — all in a single pass.
//
// Input: 3 configurable blobs via uniform buffer.
// Output: premultiplied-alpha RGBA for transparent canvas compositing.
// ═══════════════════════════════════════════════════════════════

struct BlobGPU {
    pos_scale : vec4f, // xy = normalised position, z = scale, w = opacity
    color     : vec4f, // rgba
}

struct Uniforms {
    resolution  : vec2f,
    time        : f32,
    dark_mode   : f32,
    mouse       : vec2f,
    audio_level : f32,
    _pad        : f32,
    blobs       : array<BlobGPU, 3>,
}

@group(0) @binding(0) var<uniform> u : Uniforms;

// ── Vertex: full-screen triangle (no vertex buffer) ─────────────

@vertex
fn vs(@builtin(vertex_index) i : u32) -> @builtin(position) vec4f {
    // Over-sized triangle that covers the entire clip space
    let pos = array(
        vec2f(-1.0, -1.0),
        vec2f( 3.0, -1.0),
        vec2f(-1.0,  3.0),
    );
    return vec4f(pos[i], 0.0, 1.0);
}

// ── Helpers ─────────────────────────────────────────────────────

// Soft inverse-square metaball field.
// Returns ~1.0 at centre, falls off with distance².
fn blob_field(p : vec2f, centre : vec2f, radius : f32) -> f32 {
    let d2 = dot(p - centre, p - centre);
    let r2 = radius * radius;
    return r2 / (d2 + r2 * 0.08);
}

// ── Fragment ────────────────────────────────────────────────────

@fragment
fn fs(@builtin(position) frag : vec4f) -> @location(0) vec4f {
    let px  = frag.xy;
    let res = u.resolution;
    let uv  = px / res;

    var colour = vec3f(0.0);
    var alpha  = 0.0;

    // ── 1. Metaball blobs ───────────────────────────────────────
    for (var i = 0u; i < 3u; i++) {
        let b       = u.blobs[i];
        let centre  = b.pos_scale.xy * res;
        let base_r  = b.pos_scale.z * min(res.x, res.y) * 0.35;
        let opacity = b.pos_scale.w;

        // Skip invisible blobs
        if (opacity < 0.001) { continue; }

        // Breathing — visible drift + scale pulse (replaces CSS keyframes)
        let phase = u.time * 0.13 + f32(i) * 2.094; // 120° phase offset
        let bx = sin(phase)                * base_r * 0.14;
        let by = cos(phase * 0.57 + 1.0)  * base_r * 0.12;
        let bs = 1.0 + sin(phase * 0.79)  * 0.09;

        // Audio-reactive pulse
        let ap = 1.0 + u.audio_level * 0.18;

        let c = centre + vec2f(bx, by);
        let r = base_r * bs * ap;

        let f         = blob_field(px, c, r);
        let intensity = smoothstep(0.12, 0.55, f) * opacity;
        let bloom     = smoothstep(0.06, 0.30, f) * u.audio_level * 0.25 * opacity;

        colour += b.color.rgb * (intensity + bloom);
        alpha   = max(alpha, intensity + bloom);
    }

    // ── 2. Dark-mode mica gradient ──────────────────────────────
    if (u.dark_mode > 0.01) {
        var mica = vec3f(0.0);

        // Warm copper — top-left
        let d1 = distance(uv, vec2f(0.25, 0.20));
        mica += vec3f(0.94, 0.62, 0.48) * exp(-d1 * d1 * 3.0) * 0.09;

        // Teal — right centre
        let d2 = distance(uv, vec2f(0.80, 0.45));
        mica += vec3f(0.36, 0.75, 0.74) * exp(-d2 * d2 * 3.5) * 0.07;

        // Blue — bottom-left
        let d3 = distance(uv, vec2f(0.30, 0.82));
        mica += vec3f(0.29, 0.56, 0.85) * exp(-d3 * d3 * 3.0) * 0.06;

        let dm = u.dark_mode;
        colour = mix(colour, mica, dm);
        alpha  = mix(alpha, max(max(mica.r, mica.g), mica.b) * 2.5, dm);
    }

    // ── 3. Mouse proximity ambient glow — wide, visible halo ────
    let mouse_px  = u.mouse * res;
    let mouse_d   = distance(px, mouse_px);
    let mouse_glow = exp(-mouse_d * mouse_d / (320.0 * 320.0)) * 0.14;
    if (mouse_glow > 0.001) {
        let glow_col = select(
            vec3f(0.95, 0.55, 0.40),  // light: vivid warm copper
            vec3f(0.75, 0.80, 0.88),  // dark:  bright cool silver
            u.dark_mode > 0.5,
        );
        colour += glow_col * mouse_glow;
        alpha   = max(alpha, mouse_glow);
    }

    // ── Output (premultiplied alpha) ────────────────────────────
    let a = clamp(alpha, 0.0, 1.0);
    return vec4f(colour * a, a);
}
