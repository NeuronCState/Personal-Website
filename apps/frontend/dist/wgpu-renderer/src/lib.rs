// ══════════════════════════════════════════════════════════════════
// neuron-gpu — Rust/WebGPU Background Renderer (WASM)
//
// Replaces CSS gradient blobs, mica dark-mode overlay, and
// audio-reactive effects with GPU-accelerated shader rendering.
// ══════════════════════════════════════════════════════════════════

use wasm_bindgen::prelude::*;
use wgpu::util::DeviceExt;

// ── GPU-side data structures ──────────────────────────────────────
// Layout must exactly match the WGSL `Uniforms` / `BlobGPU` structs.

#[repr(C)]
#[derive(Copy, Clone, Debug, bytemuck::Pod, bytemuck::Zeroable)]
struct BlobGPU {
    /// [x, y, scale, opacity]  — all in normalized 0‥1 coords
    pos_scale: [f32; 4],
    /// [r, g, b, a]
    color: [f32; 4],
}

impl Default for BlobGPU {
    fn default() -> Self {
        Self {
            pos_scale: [0.5, 0.5, 1.0, 0.0],
            color: [1.0, 1.0, 1.0, 1.0],
        }
    }
}

#[repr(C)]
#[derive(Copy, Clone, Debug, bytemuck::Pod, bytemuck::Zeroable)]
struct Uniforms {
    resolution: [f32; 2], // offset  0
    time: f32,            // offset  8
    dark_mode: f32,       // offset 12
    mouse: [f32; 2],      // offset 16
    audio_level: f32,     // offset 24
    _pad: f32,            // offset 28
    blobs: [BlobGPU; 3],  // offset 32  (3 × 32 = 96 bytes)
    // total: 128 bytes
}

// ── Public WASM API ──────────────────────────────────────────────

#[wasm_bindgen]
pub struct NeuronGPU {
    device: wgpu::Device,
    queue: wgpu::Queue,
    surface: wgpu::Surface<'static>,
    surface_config: wgpu::SurfaceConfiguration,
    pipeline: wgpu::RenderPipeline,
    uniform_buf: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
    uniforms: Uniforms,
    // Keep canvas alive so the surface reference stays valid
    _canvas: web_sys::HtmlCanvasElement,
}

#[wasm_bindgen]
impl NeuronGPU {
    /// Create a new WebGPU renderer attached to the given `<canvas>` element.
    pub async fn create(canvas_id: String) -> Result<NeuronGPU, JsValue> {
        console_log::init_with_level(log::Level::Warn).ok();

        // ── Grab canvas ──
        let window = web_sys::window().ok_or("no window")?;
        let document = window.document().ok_or("no document")?;
        let canvas: web_sys::HtmlCanvasElement = document
            .get_element_by_id(&canvas_id)
            .ok_or("canvas not found")?
            .dyn_into()
            .map_err(|_| "element is not a canvas")?;

        let width = canvas.client_width().max(1) as u32;
        let height = canvas.client_height().max(1) as u32;
        canvas.set_width(width);
        canvas.set_height(height);

        // ── wgpu instance (browser WebGPU backend) ──
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor {
            backends: wgpu::Backends::BROWSER_WEBGPU,
            ..Default::default()
        });

        // Safety: canvas is kept alive in the struct → surface is valid for 'static
        let surface: wgpu::Surface<'static> = {
            let s = instance
                .create_surface(wgpu::SurfaceTarget::Canvas(canvas.clone()))
                .map_err(|e| format!("create_surface: {e}"))?;
            unsafe { std::mem::transmute(s) }
        };

        let adapter = instance
            .request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::LowPower,
                compatible_surface: Some(&surface),
                force_fallback_adapter: false,
            })
            .await
            .ok_or("no suitable GPU adapter")?;

        let (device, queue) = adapter
            .request_device(
                &wgpu::DeviceDescriptor {
                    label: Some("neuron"),
                    required_features: wgpu::Features::empty(),
                    required_limits: wgpu::Limits::downlevel_webgl2_defaults(),
                    ..Default::default()
                },
                None,
            )
            .await
            .map_err(|e| format!("request_device: {e}"))?;

        // ── Surface config ──
        let caps = surface.get_capabilities(&adapter);
        let format = caps
            .formats
            .iter()
            .find(|f| f.is_srgb())
            .copied()
            .unwrap_or(caps.formats[0]);

        // Prefer PreMultiplied alpha for transparent canvas compositing so the
        // shader's transparent pixels (alpha=0) let the CSS background show through.
        // Fall back to Opaque if PreMultiplied is unavailable.
        // Use Auto to let the browser/platform choose the best alpha compositing.
        // On browsers with transparency support this will effectively use
        // PreMultiplied or Inherit, ensuring transparent shader pixels let
        // the CSS background show through. Only falls back to Opaque if the
        // platform doesn't support canvas transparency at all.
        let alpha_mode = if caps.alpha_modes.contains(&wgpu::CompositeAlphaMode::PreMultiplied) {
            wgpu::CompositeAlphaMode::PreMultiplied
        } else {
            wgpu::CompositeAlphaMode::Auto
        };

        let config = wgpu::SurfaceConfiguration {
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            format,
            width,
            height,
            present_mode: wgpu::PresentMode::Fifo,
            desired_maximum_frame_latency: 2,
            alpha_mode,
            view_formats: vec![],
        };
        surface.configure(&device, &config);

        // ── Shader ──
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("neuron_bg"),
            source: wgpu::ShaderSource::Wgsl(include_str!("shader.wgsl").into()),
        });

        // ── Uniform buffer ──
        let uniforms = Uniforms {
            resolution: [width as f32, height as f32],
            time: 0.0,
            dark_mode: 0.0,
            mouse: [0.5, 0.5],
            audio_level: 0.0,
            _pad: 0.0,
            blobs: [BlobGPU::default(); 3],
        };

        let uniform_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("uniforms"),
            contents: bytemuck::bytes_of(&uniforms),
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        });

        // ── Bind group ──
        let bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("bgl"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });

        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("bg"),
            layout: &bgl,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: uniform_buf.as_entire_binding(),
            }],
        });

        // ── Render pipeline ──
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("pl"),
            bind_group_layouts: &[&bgl],
            push_constant_ranges: &[],
        });

        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("neuron_bg_pipeline"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs"),
                buffers: &[],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs"),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend: Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
                compilation_options: Default::default(),
            }),
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleList,
                ..Default::default()
            },
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview: None,
            cache: None,
        });

        log::info!("NeuronGPU initialized {}×{}", width, height);

        Ok(NeuronGPU {
            device,
            queue,
            surface,
            surface_config: config,
            pipeline,
            uniform_buf,
            bind_group,
            uniforms,
            _canvas: canvas,
        })
    }

    // ── Setters (called every frame from JS) ──

    pub fn resize(&mut self, w: u32, h: u32) {
        let w = w.max(1);
        let h = h.max(1);
        self.surface_config.width = w;
        self.surface_config.height = h;
        self.surface.configure(&self.device, &self.surface_config);
        self.uniforms.resolution = [w as f32, h as f32];
    }

    pub fn set_time(&mut self, t: f32) {
        self.uniforms.time = t;
    }

    pub fn set_dark_mode(&mut self, v: f32) {
        self.uniforms.dark_mode = v;
    }

    pub fn set_mouse(&mut self, x: f32, y: f32) {
        self.uniforms.mouse = [x, y];
    }

    pub fn set_audio_level(&mut self, v: f32) {
        self.uniforms.audio_level = v;
    }

    /// Configure one of the 3 background blobs.
    /// `idx` = 0‥2, positions in normalised 0‥1 coords.
    pub fn set_blob(
        &mut self,
        idx: usize,
        x: f32,
        y: f32,
        scale: f32,
        opacity: f32,
        r: f32,
        g: f32,
        b: f32,
    ) {
        if idx < 3 {
            self.uniforms.blobs[idx] = BlobGPU {
                pos_scale: [x, y, scale, opacity],
                color: [r, g, b, 1.0],
            };
        }
    }

    // ── Render one frame ──

    pub fn render(&mut self) {
        // Upload uniforms
        self.queue
            .write_buffer(&self.uniform_buf, 0, bytemuck::bytes_of(&self.uniforms));

        let frame = match self.surface.get_current_texture() {
            Ok(f) => f,
            Err(wgpu::SurfaceError::Lost | wgpu::SurfaceError::Outdated) => {
                self.surface
                    .configure(&self.device, &self.surface_config);
                return;
            }
            Err(_) => return,
        };

        let view = frame
            .texture
            .create_view(&wgpu::TextureViewDescriptor::default());

        let mut enc = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor::default());

        {
            let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("bg"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        // Force explicit RGBA(0,0,0,0) clear to avoid driver bugs
                        load: wgpu::LoadOp::Clear(wgpu::Color {
                            r: 0.0,
                            g: 0.0,
                            b: 0.0,
                            a: 0.0,
                        }),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                ..Default::default()
            });

            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.bind_group, &[]);
            pass.draw(0..3, 0..1); // full-screen triangle
        }

        self.queue.submit(std::iter::once(enc.finish()));
        frame.present();
    }
}
