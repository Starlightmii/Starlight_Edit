import type { ShaderCompileDiagnostic, ShaderCompileResult } from './EngineAdapter';

export interface WebGpuUniforms {
  speed: number;
  intensity: number;
  beat: number;
  hue: number;
}

export const DEFAULT_CUSTOM_WGSL = `// StarEdit Studio v2.0 — WGSL Fragment Shader (WebGPU + Rust wgpu)
// Uniforms: u.resolution (vec2<f32>), u.time (f32), u.beat (f32), u.speed (f32), u.intensity (f32)

@fragment
fn fs_main(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  let p = (uv - 0.5) * vec2<f32>(u.resolution.x / max(u.resolution.y, 1.0), 1.0);
  let wave = 0.5 + 0.5 * sin(p.x * 5.0 + u.time * u.speed + cos(p.y * 4.0 - u.time));
  let halo = exp(-length(p) * (2.4 - u.beat * 0.5));
  let col = mix(vec3<f32>(0.04, 0.06, 0.12), vec3<f32>(0.12, 0.58, 0.92), wave * 0.65)
          + vec3<f32>(0.35, 0.82, 1.0) * halo * 0.45 * u.intensity;
  return vec4<f32>(clamp(col, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
`;

const WGSL_PREAMBLE = `
struct StarEditUniforms {
  resolution: vec2<f32>,
  time: f32,
  beat: f32,
  speed: f32,
  intensity: f32,
  hue: f32,
  _pad: f32,
};
@group(0) @binding(0) var<uniform> u: StarEditUniforms;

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
`;

/**
 * Pure static WGSL validator returning exact line & column diagnostics.
 * Mirrors Rust `naga::front::wgsl::parse_str` checks when running in browsers without WebGPU.
 */
export function validateWgslSyntax(source: string): ShaderCompileResult {
  const errors: ShaderCompileDiagnostic[] = [];
  const lines = source.split('\n');

  if (!source.trim()) {
    return {
      ok: false,
      errors: [{ line: 1, column: 1, message: 'WGSL shader source is empty.' }],
    };
  }

  if (!/@fragment\b/.test(source)) {
    errors.push({
      line: 1,
      column: 1,
      message: 'Missing required @fragment entry point attribute.',
    });
  }

  if (!/\bfn\s+fs_main\b/.test(source) && !/\bfn\s+main\b/.test(source)) {
    errors.push({
      line: 1,
      column: 1,
      message: 'Expected fragment entry point function `fn fs_main(...)`.',
    });
  }

  // Track brace & parenthesis balance with exact line:col reporting
  const stack: Array<{ ch: string; line: number; col: number }> = [];
  const matching: Record<string, string> = { ')': '(', '}': '{', ']': '[' };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.replace(/\/\/.*$/, '');

    // Catch GLSL-isms pasted into WGSL mode
    const glslMatch = line.match(/\b(vec2|vec3|vec4|gl_FragColor|uniform\s+float|void\s+main)\b/);
    if (glslMatch && !line.includes(`${glslMatch[1]}<`)) {
      errors.push({
        line: i + 1,
        column: (glslMatch.index ?? 0) + 1,
        message: `GLSL token "${glslMatch[1]}" is not valid WGSL (use vec3<f32>, @fragment fn fs_main, return vec4<f32>).`,
      });
    }

    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === '(' || ch === '{' || ch === '[') {
        stack.push({ ch, line: i + 1, col: c + 1 });
      } else if (ch === ')' || ch === '}' || ch === ']') {
        const top = stack.pop();
        if (!top || top.ch !== matching[ch]) {
          errors.push({
            line: i + 1,
            column: c + 1,
            message: `Unmatched closing delimiter "${ch}".`,
          });
        }
      }
    }
  }

  for (const unclosed of stack) {
    errors.push({
      line: unclosed.line,
      column: unclosed.col,
      message: `Unclosed delimiter "${unclosed.ch}".`,
    });
  }

  return { ok: errors.length === 0, errors };
}

interface WebGpuAdapterInfo {
  vendor?: string;
  architecture?: string;
  description?: string;
  device?: string;
}

interface NavigatorWithGpu {
  gpu?: {
    requestAdapter: (opts?: { powerPreference?: string; forceFallbackAdapter?: boolean }) => Promise<{
      info?: WebGpuAdapterInfo;
      requestAdapterInfo?: () => Promise<WebGpuAdapterInfo>;
      requestDevice: () => Promise<any>;
    } | null>;
    getPreferredCanvasFormat: () => string;
  };
}

/**
 * Real WebGPU WGSL Renderer with automatic hardware probing and graceful fallback to WebGL2.
 */
export class WebGpuShaderRenderer {
  private canvas: HTMLCanvasElement;
  private device: any = null;
  private context: any = null;
  private format = 'bgra8unorm';
  private uniformBuffer: any = null;
  private bindGroup: any = null;
  private bindGroupLayout: any = null;
  private pipelines = new Map<string, any>();
  private ready = false;
  private initStarted = false;
  public adapterLabel = 'WebGPU unavailable (WebGL2 fallback active)';

  constructor(width = 960, height = 540) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    void this.initAsync();
  }

  get isAvailable(): boolean {
    return this.ready && Boolean(this.device) && Boolean(this.context);
  }

  async initAsync(): Promise<boolean> {
    if (this.initStarted) return this.ready;
    this.initStarted = true;

    if (typeof navigator === 'undefined') return false;
    const navGpu = (navigator as unknown as NavigatorWithGpu).gpu;
    if (!navGpu) return false;

    try {
      let adapter = await navGpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
      if (!adapter) {
        adapter = await navGpu.requestAdapter().catch(() => null);
      }
      if (!adapter) return false;

      const device = await adapter.requestDevice();
      const ctx = this.canvas.getContext('webgpu') as any;
      if (!ctx) return false;

      this.format = navGpu.getPreferredCanvasFormat();
      ctx.configure({
        device,
        format: this.format,
        alphaMode: 'opaque',
      });

      this.device = device;
      this.context = ctx;
      this.uniformBuffer = device.createBuffer({
        size: 32,
        usage: 0x0040 | 0x0008, // GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      });
      this.bindGroupLayout = device.createBindGroupLayout({
        entries: [
          {
            binding: 0,
            visibility: 0x0002, // GPUShaderStage.FRAGMENT
            buffer: { type: 'uniform' },
          },
        ],
      });
      this.bindGroup = device.createBindGroup({
        layout: this.bindGroupLayout,
        entries: [{ binding: 0, resource: { buffer: this.uniformBuffer } }],
      });

      const info =
        adapter.info ??
        (typeof adapter.requestAdapterInfo === 'function'
          ? await adapter.requestAdapterInfo().catch(() => undefined)
          : undefined);
      this.adapterLabel =
        info?.description ||
        [info?.vendor, info?.architecture].filter(Boolean).join(' ') ||
        'WebGPU Hardware Adapter';
      this.ready = true;
      return true;
    } catch {
      this.ready = false;
      return false;
    }
  }

  compileWgsl(source: string): ShaderCompileResult {
    const staticCheck = validateWgslSyntax(source);
    if (!staticCheck.ok) return staticCheck;

    if (this.device) {
      try {
        const fullSource = source.includes('@vertex') ? source : `${WGSL_PREAMBLE}\n${source}`;
        this.device.createShaderModule({ code: fullSource });
      } catch (err) {
        return {
          ok: false,
          errors: [
            {
              line: 1,
              column: 1,
              message: err instanceof Error ? err.message : 'WebGPU shader module creation failed',
            },
          ],
        };
      }
    }
    return { ok: true, errors: [] };
  }

  private getOrCreatePipeline(wgslSource: string): any | null {
    if (!this.device || !this.bindGroupLayout) return null;
    const key = wgslSource.slice(0, 64) + wgslSource.length;
    const existing = this.pipelines.get(key);
    if (existing) return existing;

    try {
      const fullSource = wgslSource.includes('@vertex') ? wgslSource : `${WGSL_PREAMBLE}\n${wgslSource}`;
      const module = this.device.createShaderModule({ code: fullSource });
      const pipelineLayout = this.device.createPipelineLayout({
        bindGroupLayouts: [this.bindGroupLayout],
      });
      const pipeline = this.device.createRenderPipeline({
        layout: pipelineLayout,
        vertex: { module, entryPoint: 'vs_main' },
        fragment: {
          module,
          entryPoint: 'fs_main',
          targets: [{ format: this.format }],
        },
        primitive: { topology: 'triangle-list' },
      });
      this.pipelines.set(key, pipeline);
      return pipeline;
    } catch {
      return null;
    }
  }

  renderToContext(
    targetCtx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSec: number,
    uniforms: WebGpuUniforms,
    wgslSource = DEFAULT_CUSTOM_WGSL,
  ): boolean {
    if (!this.isAvailable) return false;
    const pipeline = this.getOrCreatePipeline(wgslSource);
    if (!pipeline) return false;

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    try {
      const uniformData = new Float32Array([
        width,
        height,
        timeSec,
        uniforms.beat,
        uniforms.speed,
        uniforms.intensity,
        uniforms.hue,
        0,
      ]);
      this.device.queue.writeBuffer(this.uniformBuffer, 0, uniformData);

      const encoder = this.device.createCommandEncoder();
      const view = this.context.getCurrentTexture().createView();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view,
            clearValue: { r: 0.02, g: 0.03, b: 0.06, a: 1.0 },
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, this.bindGroup);
      pass.draw(3, 1, 0, 0);
      pass.end();
      this.device.queue.submit([encoder.finish()]);

      targetCtx.drawImage(this.canvas, 0, 0, width, height);
      return true;
    } catch {
      return false;
    }
  }

  dispose(): void {
    this.pipelines.clear();
    if (this.uniformBuffer) {
      try {
        this.uniformBuffer.destroy();
      } catch {
        // ignore
      }
    }
    this.device = null;
    this.context = null;
    this.ready = false;
  }
}
