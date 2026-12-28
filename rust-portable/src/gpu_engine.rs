use naga::front::wgsl;
use naga::valid::{Capabilities, ValidationFlags, Validator};
use serde::{Deserialize, Serialize};
#[cfg(feature = "gpu")]
use std::collections::HashMap;
#[cfg(feature = "gpu")]
use std::sync::Mutex;
#[cfg(feature = "gpu")]
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GpuAdapterCapabilities {
    pub hardware_accelerated: bool,
    pub backend: String,
    pub adapter_name: String,
    pub driver: String,
    pub driver_info: String,
    pub device_type: String,
    pub supports_wgsl: bool,
    pub supports_compute: bool,
    pub max_texture_dimension_2d: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WgslValidationResult {
    pub ok: bool,
    pub error: Option<String>,
    pub line: Option<usize>,
    pub column: Option<usize>,
    pub entry_points: Vec<String>,
}

#[cfg(feature = "gpu")]
#[repr(C)]
#[derive(Copy, Clone, Debug, bytemuck::Pod, bytemuck::Zeroable)]
pub struct FrameUniforms {
    pub resolution: [f32; 2],
    pub time_sec: f32,
    pub beat_pulse: f32,
    pub exposure: f32,
    pub contrast: f32,
    pub saturation: f32,
    pub vignette: f32,
}

#[cfg(feature = "gpu")]
pub const DEFAULT_BACKDROP_WGSL: &str = r#"
struct Uniforms {
    resolution: vec2<f32>,
    time_sec: f32,
    beat_pulse: f32,
    exposure: f32,
    contrast: f32,
    saturation: f32,
    vignette: f32,
};

@group(0) @binding(0)
var<uniform> u: Uniforms;

struct VsOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VsOut {
    var positions = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -3.0),
        vec2<f32>(-1.0,  1.0),
        vec2<f32>( 3.0,  1.0)
    );
    var out: VsOut;
    let p = positions[idx];
    out.pos = vec4<f32>(p, 0.0, 1.0);
    out.uv = p * 0.5 + vec2<f32>(0.5, 0.5);
    return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    let uv = in.uv;
    let p = (uv - 0.5) * vec2<f32>(u.resolution.x / max(u.resolution.y, 1.0), 1.0);
    let wave = 0.5 + 0.5 * sin(p.x * 3.4 + u.time_sec * 1.15 + cos(p.y * 2.8 - u.time_sec * 0.7));
    let glow = exp(-length(p) * (2.2 - u.beat_pulse * 0.35));

    var col = mix(vec3<f32>(0.024, 0.028, 0.062), vec3<f32>(0.09, 0.25, 0.38), wave * 0.65);
    col = col + vec3<f32>(0.42, 0.32, 0.62) * glow * 0.42;

    col = col * pow(2.0, u.exposure);
    col = (col - 0.5) * u.contrast + 0.5;
    let luma = dot(col, vec3<f32>(0.2126, 0.7152, 0.0722));
    col = mix(vec3<f32>(luma), col, u.saturation);
    let vig = 1.0 - smoothstep(0.35, 1.15, length(p)) * u.vignette;
    col = clamp(col * vig, vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(col, 1.0);
}
"#;

pub fn validate_wgsl_source(source: &str) -> WgslValidationResult {
    match wgsl::parse_str(source) {
        Ok(module) => {
            let mut validator = Validator::new(ValidationFlags::all(), Capabilities::all());
            match validator.validate(&module) {
                Ok(_) => WgslValidationResult {
                    ok: true,
                    error: None,
                    line: None,
                    column: None,
                    entry_points: module.entry_points.iter().map(|ep| ep.name.clone()).collect(),
                },
                Err(err) => WgslValidationResult {
                    ok: false,
                    error: Some(err.emit_to_string(source)),
                    line: None,
                    column: None,
                    entry_points: vec![],
                },
            }
        }
        Err(err) => {
            let loc = err.location(source);
            WgslValidationResult {
                ok: false,
                error: Some(err.emit_to_string(source)),
                line: loc.map(|l| l.line_number as usize),
                column: loc.map(|l| l.line_position as usize),
                entry_points: vec![],
            }
        }
    }
}

#[cfg(feature = "gpu")]
struct CachedGpuResources {
    pipeline: wgpu::RenderPipeline,
    pipeline_layout: wgpu::PipelineLayout,
    uniform_buffer: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
}

#[cfg(feature = "gpu")]
pub struct WgpuEngine {
    pub capabilities: GpuAdapterCapabilities,
    device: Option<wgpu::Device>,
    queue: Option<wgpu::Queue>,
    cached: Option<CachedGpuResources>,
    custom_pipelines: Mutex<HashMap<String, wgpu::RenderPipeline>>,
    frame_cache: Mutex<HashMap<String, Vec<u8>>>,
}

#[cfg(not(feature = "gpu"))]
pub struct WgpuEngine {
    pub capabilities: GpuAdapterCapabilities,
}

#[cfg(not(feature = "gpu"))]
impl WgpuEngine {
    pub fn initialize() -> Self {
        Self {
            capabilities: GpuAdapterCapabilities {
                hardware_accelerated: false,
                backend: "static-cpu-fallback".to_string(),
                adapter_name: "Static Binary (use glibc/Windows/macOS build for native wgpu)".to_string(),
                driver: String::new(),
                driver_info: "Compiled without dynamic libloading/wgpu for universal static musl portability".to_string(),
                device_type: "Cpu".to_string(),
                supports_wgsl: true,
                supports_compute: false,
                max_texture_dimension_2d: 4096,
            },
        }
    }

    pub fn cached_custom_pipeline_count(&self) -> usize {
        0
    }

    #[allow(clippy::too_many_arguments)]
    pub fn render_probe_frame_rgba(
        &self,
        _width: u32,
        _height: u32,
        _time_sec: f32,
        _bpm: f32,
        _exposure: f32,
        _contrast: f32,
        _saturation: f32,
        _vignette: f32,
    ) -> Result<Vec<u8>, String> {
        Err("Native wgpu backend disabled in static musl build; use staredit-linux-x86_64 or GPU browser preview".into())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn render_probe_frame_rgba_shutter(
        &self,
        _width: u32,
        _height: u32,
        _time_sec: f32,
        _fps: u32,
        _motion_blur_samples: u32,
        _frame_index: u32,
        _bpm: f32,
        _exposure: f32,
        _contrast: f32,
        _saturation: f32,
        _vignette: f32,
    ) -> Result<Vec<u8>, String> {
        Err("Native wgpu backend disabled in static musl build; use staredit-linux-x86_64 or GPU browser preview".into())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn render_custom_wgsl_rgba(
        &self,
        wgsl_src: &str,
        _width: u32,
        _height: u32,
        _time_sec: f32,
        _bpm: f32,
        _exposure: f32,
        _contrast: f32,
        _saturation: f32,
        _vignette: f32,
    ) -> Result<(Vec<u8>, f64), String> {
        let check = validate_wgsl_source(wgsl_src);
        if !check.ok {
            return Err(check.error.unwrap_or_else(|| "Invalid WGSL".into()));
        }
        Err("Native wgpu execution disabled in static musl build; use staredit-linux-x86_64 for GPU shader execution".into())
    }
}

#[cfg(feature = "gpu")]
fn create_pipeline_checked(
    device: &wgpu::Device,
    layout: &wgpu::PipelineLayout,
    wgsl_src: &str,
    label: &str,
    vert_entry: &str,
    frag_entry: &str,
) -> Result<wgpu::RenderPipeline, String> {
    device.push_error_scope(wgpu::ErrorFilter::Validation);
    let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(label),
        source: wgpu::ShaderSource::Wgsl(wgsl_src.into()),
    });
    let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(label),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module: &shader,
            entry_point: Some(vert_entry),
            buffers: &[],
            compilation_options: Default::default(),
        },
        fragment: Some(wgpu::FragmentState {
            module: &shader,
            entry_point: Some(frag_entry),
            targets: &[Some(wgpu::ColorTargetState {
                format: wgpu::TextureFormat::Rgba8Unorm,
                blend: Some(wgpu::BlendState::REPLACE),
                write_mask: wgpu::ColorWrites::ALL,
            })],
            compilation_options: Default::default(),
        }),
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState::default(),
        multiview: None,
        cache: None,
    });
    if let Some(err) = pollster::block_on(device.pop_error_scope()) {
        return Err(format!("wgpu validation error: {}", err));
    }
    Ok(pipeline)
}

#[cfg(feature = "gpu")]
fn find_wgsl_stages(source: &str) -> Result<(Option<String>, Option<String>), String> {
    let module = wgsl::parse_str(source).map_err(|e| e.emit_to_string(source))?;
    let mut validator = Validator::new(ValidationFlags::all(), Capabilities::all());
    validator.validate(&module).map_err(|e| e.emit_to_string(source))?;
    let mut vert = None;
    let mut frag = None;
    for ep in &module.entry_points {
        match ep.stage {
            naga::ShaderStage::Vertex if vert.is_none() => vert = Some(ep.name.clone()),
            naga::ShaderStage::Fragment if frag.is_none() => frag = Some(ep.name.clone()),
            _ => {}
        }
    }
    Ok((vert, frag))
}

#[cfg(feature = "gpu")]
fn srgb_to_linear_lut() -> [f32; 256] {
    let mut lut = [0.0f32; 256];
    for (i, slot) in lut.iter_mut().enumerate() {
        let c = i as f32 / 255.0;
        *slot = if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        };
    }
    lut
}

#[cfg(feature = "gpu")]
#[inline]
fn linear_to_srgb(c: f32) -> f32 {
    let c = c.clamp(0.0, 1.0);
    if c <= 0.003_130_8 {
        c * 12.92
    } else {
        1.055 * c.powf(1.0 / 2.4) - 0.055
    }
}

#[cfg(feature = "gpu")]
#[inline]
fn hash_u32(mut x: u32) -> u32 {
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^= x >> 16;
    x
}

#[cfg(feature = "gpu")]
#[inline]
fn hash_to_unit_f32(h: u32) -> f32 {
    (h as f32) * (1.0 / u32::MAX as f32)
}

#[cfg(feature = "gpu")]
impl WgpuEngine {
    pub fn initialize() -> Self {
        let instance = wgpu::Instance::new(&wgpu::InstanceDescriptor {
            backends: wgpu::Backends::PRIMARY | wgpu::Backends::GL,
            ..Default::default()
        });

        let adapter_opt = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            compatible_surface: None,
            force_fallback_adapter: false,
        }));

        if let Some(adapter) = adapter_opt {
            let info = adapter.get_info();
            let limits = adapter.limits();
            let is_hw = matches!(
                info.device_type,
                wgpu::DeviceType::DiscreteGpu | wgpu::DeviceType::IntegratedGpu | wgpu::DeviceType::VirtualGpu
            );
            let device_res = pollster::block_on(adapter.request_device(
                &wgpu::DeviceDescriptor {
                    label: Some("StarEdit Studio Portable wgpu Device"),
                    required_features: wgpu::Features::empty(),
                    required_limits: wgpu::Limits::downlevel_defaults(),
                    memory_hints: wgpu::MemoryHints::Performance,
                },
                None,
            ));

            if let Ok((device, queue)) = device_res {
                let uniform_buffer = device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("StarEdit Frame Uniforms"),
                    size: std::mem::size_of::<FrameUniforms>() as u64,
                    usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                });
                let bind_group_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                    label: Some("StarEdit Uniform BGL"),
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
                    label: Some("StarEdit Uniform BG"),
                    layout: &bind_group_layout,
                    entries: &[wgpu::BindGroupEntry {
                        binding: 0,
                        resource: uniform_buffer.as_entire_binding(),
                    }],
                });
                let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                    label: Some("StarEdit Pipeline Layout"),
                    bind_group_layouts: &[&bind_group_layout],
                    push_constant_ranges: &[],
                });
                if let Ok(pipeline) = create_pipeline_checked(
                    &device,
                    &pipeline_layout,
                    DEFAULT_BACKDROP_WGSL,
                    "StarEdit Default WGSL",
                    "vs_main",
                    "fs_main",
                ) {
                    return Self {
                        capabilities: GpuAdapterCapabilities {
                            hardware_accelerated: is_hw,
                            backend: format!("wgpu-{:?}", info.backend).to_ascii_lowercase(),
                            adapter_name: info.name,
                            driver: info.driver,
                            driver_info: info.driver_info,
                            device_type: format!("{:?}", info.device_type),
                            supports_wgsl: true,
                            supports_compute: limits.max_compute_workgroup_size_x > 0,
                            max_texture_dimension_2d: limits.max_texture_dimension_2d,
                        },
                        device: Some(device),
                        queue: Some(queue),
                        cached: Some(CachedGpuResources {
                            pipeline,
                            pipeline_layout,
                            uniform_buffer,
                            bind_group,
                        }),
                        custom_pipelines: Mutex::new(HashMap::new()),
                        frame_cache: Mutex::new(HashMap::new()),
                    };
                }
            }
        }

        Self {
            capabilities: GpuAdapterCapabilities {
                hardware_accelerated: false,
                backend: "wgpu-cpu-fallback".to_string(),
                adapter_name: "CPU Fallback Rasterizer".to_string(),
                driver: String::new(),
                driver_info: "No hardware Vulkan/DX12/Metal adapter detected".to_string(),
                device_type: "Cpu".to_string(),
                supports_wgsl: true,
                supports_compute: false,
                max_texture_dimension_2d: 4096,
            },
            device: None,
            queue: None,
            cached: None,
            custom_pipelines: Mutex::new(HashMap::new()),
            frame_cache: Mutex::new(HashMap::new()),
        }
    }

    pub fn cached_custom_pipeline_count(&self) -> usize {
        self.custom_pipelines.lock().map(|m| m.len()).unwrap_or(0)
    }

    fn execute_pipeline_readback(
        &self,
        pipeline: &wgpu::RenderPipeline,
        w: u32,
        h: u32,
        uniforms: FrameUniforms,
    ) -> Result<Vec<u8>, String> {
        let (Some(device), Some(queue), Some(res)) = (&self.device, &self.queue, &self.cached) else {
            return Err("No hardware wgpu device initialized".into());
        };
        let texture_desc = wgpu::TextureDescriptor {
            size: wgpu::Extent3d {
                width: w,
                height: h,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::COPY_SRC | wgpu::TextureUsages::RENDER_ATTACHMENT,
            label: Some("StarEdit GPU Offscreen"),
            view_formats: &[],
        };
        let texture = device.create_texture(&texture_desc);
        let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
        queue.write_buffer(&res.uniform_buffer, 0, bytemuck::bytes_of(&uniforms));

        let align = wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
        let unpadded_bpr = w * 4;
        let padded_bpr = ((unpadded_bpr + align - 1) / align) * align;

        let output_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("StarEdit Readback Buffer"),
            size: (padded_bpr * h) as u64,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });

        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
            label: Some("StarEdit GPU Encoder"),
        });
        {
            let mut rpass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("StarEdit GPU Pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            rpass.set_pipeline(pipeline);
            rpass.set_bind_group(0, &res.bind_group, &[]);
            rpass.draw(0..3, 0..1);
        }

        encoder.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo {
                texture: &texture,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            wgpu::TexelCopyBufferInfo {
                buffer: &output_buffer,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(padded_bpr),
                    rows_per_image: Some(h),
                },
            },
            texture_desc.size,
        );

        queue.submit(Some(encoder.finish()));

        let slice = output_buffer.slice(..);
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(wgpu::MapMode::Read, move |r| {
            let _ = tx.send(r);
        });
        device.poll(wgpu::Maintain::Wait);
        rx.recv()
            .map_err(|e| e.to_string())?
            .map_err(|e| format!("GPU readback failed: {:?}", e))?;

        let data = slice.get_mapped_range();
        let mut rgba = Vec::with_capacity((w * h * 4) as usize);
        for row in 0..h as usize {
            let start = row * padded_bpr as usize;
            rgba.extend_from_slice(&data[start..start + unpadded_bpr as usize]);
        }
        drop(data);
        output_buffer.unmap();
        Ok(rgba)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn render_probe_frame_rgba(
        &self,
        width: u32,
        height: u32,
        time_sec: f32,
        bpm: f32,
        exposure: f32,
        contrast: f32,
        saturation: f32,
        vignette: f32,
    ) -> Result<Vec<u8>, String> {
        let w = width.clamp(64, 3840);
        let h = height.clamp(64, 2160);
        let mut hasher = blake3::Hasher::new();
        hasher.update(&w.to_le_bytes());
        hasher.update(&h.to_le_bytes());
        hasher.update(&time_sec.to_le_bytes());
        hasher.update(&bpm.to_le_bytes());
        hasher.update(&exposure.to_le_bytes());
        hasher.update(&contrast.to_le_bytes());
        hasher.update(&saturation.to_le_bytes());
        hasher.update(&vignette.to_le_bytes());
        let key = hasher.finalize().to_hex().to_string();

        if let Ok(cache) = self.frame_cache.lock() {
            if let Some(hit) = cache.get(&key) {
                return Ok(hit.clone());
            }
        }

        let Some(res) = &self.cached else {
            return Err("No hardware wgpu device initialized".into());
        };
        let beat_phase = (time_sec * (bpm.max(40.0) / 60.0)).fract();
        let beat_pulse = (-beat_phase * 5.0).exp();
        let uniforms = FrameUniforms {
            resolution: [w as f32, h as f32],
            time_sec,
            beat_pulse,
            exposure,
            contrast,
            saturation,
            vignette,
        };
        let rgba = self.execute_pipeline_readback(&res.pipeline, w, h, uniforms)?;
        if let Ok(mut cache) = self.frame_cache.lock() {
            if cache.len() > 64 {
                cache.clear();
            }
            cache.insert(key, rgba.clone());
        }
        Ok(rgba)
    }

    /// Renders a frame with optional N-subframe 180° shutter motion blur accumulated in linear RGB,
    /// followed by zero-mean film grain and triangular anti-banding dither before 8-bit quantization.
    #[allow(clippy::too_many_arguments)]
    pub fn render_probe_frame_rgba_shutter(
        &self,
        width: u32,
        height: u32,
        time_sec: f32,
        fps: u32,
        motion_blur_samples: u32,
        frame_index: u32,
        bpm: f32,
        exposure: f32,
        contrast: f32,
        saturation: f32,
        vignette: f32,
    ) -> Result<Vec<u8>, String> {
        if motion_blur_samples <= 1 {
            return self.render_probe_frame_rgba(
                width, height, time_sec, bpm, exposure, contrast, saturation, vignette,
            );
        }
        let Some(res) = &self.cached else {
            return Err("No hardware wgpu device initialized".into());
        };

        let w = width.clamp(64, 3840);
        let h = height.clamp(64, 2160);
        let samples = motion_blur_samples.clamp(2, 16);
        let shutter_sec = 0.5 / fps.max(1) as f32;
        let inv_n = 1.0 / samples as f32;
        let lut = srgb_to_linear_lut();
        let pixel_count = (w * h) as usize;
        let mut acc = vec![0.0f32; pixel_count * 4];

        for s in 0..samples {
            let sub_t = time_sec + ((s as f32 + 0.5) * inv_n) * shutter_sec;
            let beat_phase = (sub_t * (bpm.max(40.0) / 60.0)).fract();
            let beat_pulse = (-beat_phase * 5.0).exp();
            let uniforms = FrameUniforms {
                resolution: [w as f32, h as f32],
                time_sec: sub_t,
                beat_pulse,
                exposure,
                contrast,
                saturation,
                vignette,
            };
            let rgba = self.execute_pipeline_readback(&res.pipeline, w, h, uniforms)?;
            for p in 0..pixel_count {
                let i = p * 4;
                acc[i] += lut[rgba[i] as usize];
                acc[i + 1] += lut[rgba[i + 1] as usize];
                acc[i + 2] += lut[rgba[i + 2] as usize];
                acc[i + 3] += rgba[i + 3] as f32 * (1.0 / 255.0);
            }
        }

        let mut out = vec![0u8; pixel_count * 4];
        let frame_seed = frame_index.wrapping_mul(0x9e37_79b9);
        for p in 0..pixel_count {
            let i = p * 4;
            let base_seed = (p as u32).wrapping_mul(0x85eb_ca6b) ^ frame_seed;
            // Zero-mean subtle luminance film grain (~±0.9 LSB) so shadows are never lifted
            let grain = (hash_to_unit_f32(hash_u32(base_seed)) - 0.5) * 1.8;

            for c in 0..3 {
                let srgb_val = linear_to_srgb(acc[i + c] * inv_n) * 255.0;
                let ch_seed = base_seed.wrapping_add((c as u32 + 1).wrapping_mul(0xc2b2_ae35));
                // Triangular PDF anti-banding dither in [-1.0, 1.0] LSB (exact zero mean)
                let u1 = hash_to_unit_f32(hash_u32(ch_seed));
                let u2 = hash_to_unit_f32(hash_u32(ch_seed ^ 0x27d4_eb2f));
                let dither = u1 + u2 - 1.0;
                out[i + c] = (srgb_val + grain + dither).clamp(0.0, 255.0).round() as u8;
            }
            out[i + 3] = (acc[i + 3] * inv_n * 255.0).clamp(0.0, 255.0).round() as u8;
        }
        Ok(out)
    }

    /// Validates, caches, and executes a custom WGSL shader on the hardware wgpu GPU backend.
    #[allow(clippy::too_many_arguments)]
    pub fn render_custom_wgsl_rgba(
        &self,
        wgsl_src: &str,
        width: u32,
        height: u32,
        time_sec: f32,
        bpm: f32,
        exposure: f32,
        contrast: f32,
        saturation: f32,
        vignette: f32,
    ) -> Result<(Vec<u8>, f64), String> {
        let t0 = Instant::now();
        let (vert_opt, frag_opt) = find_wgsl_stages(wgsl_src)?;
        let Some(vert_entry) = vert_opt else {
            return Err("WGSL shader is missing a @vertex entry point (e.g. fn vs_main)".into());
        };
        let Some(frag_entry) = frag_opt else {
            return Err("WGSL shader is missing a @fragment entry point (e.g. fn fs_main)".into());
        };
        let (Some(device), Some(res)) = (&self.device, &self.cached) else {
            return Err("No hardware wgpu device initialized".into());
        };
        let hash = blake3::hash(wgsl_src.as_bytes()).to_hex().to_string();

        let mut map = self.custom_pipelines.lock().map_err(|_| "Pipeline cache poisoned")?;
        if !map.contains_key(&hash) {
            if map.len() > 24 {
                map.clear();
            }
            let p = create_pipeline_checked(
                device,
                &res.pipeline_layout,
                wgsl_src,
                "Custom Agent WGSL",
                &vert_entry,
                &frag_entry,
            )?;
            map.insert(hash.clone(), p);
        }
        let pipeline = map.get(&hash).unwrap();

        let w = width.clamp(64, 3840);
        let h = height.clamp(64, 2160);
        let beat_phase = (time_sec * (bpm.max(40.0) / 60.0)).fract();
        let beat_pulse = (-beat_phase * 5.0).exp();
        let uniforms = FrameUniforms {
            resolution: [w as f32, h as f32],
            time_sec,
            beat_pulse,
            exposure,
            contrast,
            saturation,
            vignette,
        };
        let rgba = self.execute_pipeline_readback(pipeline, w, h, uniforms)?;
        let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
        Ok((rgba, elapsed_ms))
    }
}
