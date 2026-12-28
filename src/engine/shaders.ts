import type { ShaderCompileDiagnostic, ShaderCompileResult } from './EngineAdapter';

export interface ShaderPresetMeta {
  id: string;
  name: string;
  description: string;
  accentHex: string;
  defaultUniforms: Record<string, number | boolean>;
  fragmentGlsl: string;
}

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_HEADER = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform float u_time;
uniform vec2 u_resolution;
uniform float u_speed;
uniform float u_intensity;
uniform float u_beat;
uniform float u_hue;
uniform float u_local_time;
uniform float u_duration;
uniform float u_progress;
uniform float u_aspect;

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    v += amp * noise(p);
    p = p * 2.02 + vec2(17.1, 31.7);
    amp *= 0.5;
  }
  return v;
}
`;

export const SHADER_PRESETS: ShaderPresetMeta[] = [
  {
    id: 'obsidian_void',
    name: 'Obsidian Void',
    description: 'Deep obsidian nebula with drifting starlight and beat-reactive cyan horizon.',
    accentHex: '#22D3EE',
    defaultUniforms: { speed: 1.15, intensity: 1.0, beatReactive: true, accentHue: 0.54 },
    fragmentGlsl: `${FRAG_HEADER}
void main() {
  vec2 uv = (v_uv - 0.5) * vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  float t = u_time * u_speed;
  float neb = fbm(uv * 2.4 + vec2(t * 0.14, -t * 0.09));
  float neb2 = fbm(uv * 4.5 - vec2(t * 0.18, t * 0.11));
  vec3 accent = hsv2rgb(vec3(u_hue, 0.78, 1.0));
  vec3 col = vec3(0.025, 0.032, 0.055);
  col += accent * pow(neb, 2.2) * (0.38 + u_beat * 0.25) * u_intensity;
  col += vec3(0.18, 0.22, 0.55) * pow(neb2, 2.8) * 0.35 * u_intensity;
  float radial = exp(-length(uv * vec2(0.9, 1.3)) * 2.1);
  col += accent * radial * (0.22 + u_beat * 0.16);
  // Anti-aliased circular pinpoint starfield with organic sub-cell jitter
  vec2 stUv = v_uv * vec2(72.0, 40.5);
  vec2 cell = floor(stUv);
  vec2 local = fract(stUv) - 0.5;
  float st = hash21(cell);
  if (st > 0.968) {
    vec2 jitter = (vec2(hash21(cell + 17.3), hash21(cell + 71.9)) - 0.5) * 0.55;
    float d = length(local - jitter);
    float core = smoothstep(0.14, 0.015, d);
    float halo = exp(-d * 14.0) * 0.28;
    float twinkle = 0.55 + 0.45 * sin(t * 2.8 + st * 90.0);
    vec3 starTint = mix(vec3(0.82, 0.93, 1.0), vec3(1.0, 0.96, 0.9), fract(st * 37.0));
    col += starTint * (core + halo) * twinkle * 0.72;
  }
  outColor = vec4(col, 1.0);
}`,
  },
  {
    id: 'liquid_glass',
    name: 'Liquid Glass',
    description: 'Refractive fluid glass waves with specular cyan and sapphire caustics.',
    accentHex: '#38BDF8',
    defaultUniforms: { speed: 0.95, intensity: 1.05, beatReactive: true, accentHue: 0.58 },
    fragmentGlsl: `${FRAG_HEADER}
void main() {
  vec2 uv = (v_uv - 0.5) * vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  float t = u_time * u_speed;
  vec2 p = uv * 2.8;
  for (int i = 1; i <= 3; i++) {
    float fi = float(i);
    p.x += 0.35 / fi * sin(fi * 2.4 * p.y + t * 0.9 + fi);
    p.y += 0.35 / fi * cos(fi * 2.1 * p.x - t * 0.7);
  }
  float caustic = 0.5 + 0.5 * sin(p.x * 2.6 + p.y * 2.1);
  float ridge = pow(1.0 - abs(sin(p.x * 1.8 - p.y * 1.6)), 4.0);
  vec3 accent = hsv2rgb(vec3(u_hue, 0.72, 1.0));
  vec3 col = vec3(0.022, 0.036, 0.068);
  col += accent * caustic * 0.28 * u_intensity;
  col += mix(accent, vec3(0.92, 0.98, 1.0), 0.48) * ridge * (0.46 + u_beat * 0.24) * u_intensity;
  float vig = smoothstep(1.38, 0.24, length(uv));
  col *= mix(0.42, 1.0, vig);
  outColor = vec4(col, 1.0);
}`,
  },
  {
    id: 'neural_synapse',
    name: 'Neural Synapse',
    description: 'Firing synaptic energy filaments pulsing across a deep indigo neural lattice.',
    accentHex: '#60A5FA',
    defaultUniforms: { speed: 1.25, intensity: 1.1, beatReactive: true, accentHue: 0.62 },
    fragmentGlsl: `${FRAG_HEADER}
void main() {
  vec2 uv = (v_uv - 0.5) * vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  float t = u_time * u_speed;
  vec3 col = vec3(0.025, 0.03, 0.065);
  vec3 accent = hsv2rgb(vec3(u_hue, 0.76, 1.0));
  for (int i = 0; i < 4; i++) {
    float fi = float(i) + 1.0;
    float wave = sin(uv.x * (4.0 + fi * 1.8) + t * (1.1 + fi * 0.25) + fbm(uv * 3.0 + fi) * 2.4);
    float line = 0.014 / (abs(uv.y * 2.2 + wave * 0.42 - (fi - 2.5) * 0.28) + 0.015);
    col += accent * line * (0.14 + u_beat * 0.1) * u_intensity;
  }
  float nodes = pow(fbm(uv * 6.0 + vec2(t * 0.2, 0.0)), 3.0);
  col += vec3(0.55, 0.35, 1.0) * nodes * 0.5 * u_intensity;
  outColor = vec4(col, 1.0);
}`,
  },
  {
    id: 'aurora_veil',
    name: 'Aurora Veil',
    description: 'Bioluminescent northern curtains with emerald and cyan volumetric glow.',
    accentHex: '#34D399',
    defaultUniforms: { speed: 0.85, intensity: 1.0, beatReactive: true, accentHue: 0.48 },
    fragmentGlsl: `${FRAG_HEADER}
void main() {
  vec2 uv = v_uv;
  float t = u_time * u_speed;
  vec3 col = vec3(0.018, 0.035, 0.055);
  float curtain = sin(uv.x * 5.2 + t * 0.65 + fbm(vec2(uv.x * 3.0, t * 0.2)) * 3.2);
  float band = exp(-abs(uv.y - 0.54 - curtain * 0.18) * 5.2);
  float rays = 0.65 + 0.35 * sin(uv.x * 38.0 + t * 1.8);
  vec3 c1 = hsv2rgb(vec3(u_hue, 0.72, 1.0));
  vec3 c2 = vec3(0.15, 0.55, 0.95);
  col += mix(c1, c2, uv.x) * band * rays * (0.68 + u_beat * 0.22) * u_intensity;
  col += vec3(0.04, 0.12, 0.18) * (1.0 - uv.y) * 0.5;
  outColor = vec4(col, 1.0);
}`,
  },
  {
    id: 'amber_crt',
    name: 'Amber CRT',
    description: 'Warm amber phosphor terminal field with subtle scanlines and tube bloom.',
    accentHex: '#F59E0B',
    defaultUniforms: { speed: 1.0, intensity: 0.95, beatReactive: false, accentHue: 0.1 },
    fragmentGlsl: `${FRAG_HEADER}
void main() {
  vec2 uv = v_uv - 0.5;
  float dist = dot(uv, uv);
  vec2 warped = uv * (1.0 + dist * 0.18) + 0.5;
  float t = u_time * u_speed;
  float scan = 0.88 + 0.12 * sin(warped.y * u_resolution.y * 1.15);
  float sweep = exp(-abs(fract(warped.y - t * 0.18) - 0.5) * 26.0);
  float grid = smoothstep(0.96, 1.0, max(sin(warped.x * 80.0), sin(warped.y * 45.0)));
  vec3 amber = hsv2rgb(vec3(u_hue, 0.85, 1.0));
  vec3 col = vec3(0.055, 0.036, 0.015);
  col += amber * (0.14 * exp(-dist * 3.2) + sweep * 0.16 + grid * 0.06) * u_intensity;
  col *= scan;
  outColor = vec4(col, 1.0);
}`,
  },
  {
    id: 'prism_refract',
    name: 'Prism Refract',
    description: 'Optical chromatic dispersion rays and warm rose/violet lens prism flares (seam-free).',
    accentHex: '#F43F5E',
    defaultUniforms: { speed: 1.1, intensity: 1.05, beatReactive: true, accentHue: 0.82 },
    fragmentGlsl: `${FRAG_HEADER}
void main() {
  vec2 uv = (v_uv - 0.5) * vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  float t = u_time * u_speed;
  float rad = length(uv);
  vec2 dir = uv / max(1e-4, rad);
  // Seamless Chebyshev-style angular harmonics from continuous unit vector (zero atan branch cut)
  float c2 = dir.x * dir.x - dir.y * dir.y;
  float s2 = 2.0 * dir.x * dir.y;
  float rays = 0.5 + 0.5 * (c2 * cos(t * 1.1 + rad * 4.0) + s2 * sin(t * 1.1 + rad * 4.0));
  float wobble = (dir.x * cos(t * 0.9) + dir.y * sin(t * 0.9)) * 0.045;
  float r = exp(-abs(rad - 0.41 - wobble) * 8.5);
  float g = exp(-abs(rad - 0.435 - wobble) * 8.5);
  float b = exp(-abs(rad - 0.46 - wobble) * 8.5);
  vec3 col = vec3(0.022, 0.018, 0.042);
  col += vec3(r * 0.92, g * 0.46, b * 0.85) * (0.52 + u_beat * 0.34) * u_intensity;
  col += hsv2rgb(vec3(fract(u_hue + rad * 0.25), 0.72, 0.9)) * rays * 0.16 * u_intensity;
  float vig = smoothstep(1.32, 0.18, rad);
  col *= mix(0.32, 1.0, vig);
  outColor = vec4(col, 1.0);
}`,
  },
  {
    id: 'holo_grid',
    name: 'Holo Grid',
    description: 'Perspective holographic cyber-horizon with rhythmic energy pulse rings.',
    accentHex: '#22D3EE',
    defaultUniforms: { speed: 1.3, intensity: 1.1, beatReactive: true, accentHue: 0.52 },
    fragmentGlsl: `${FRAG_HEADER}
void main() {
  vec2 uv = v_uv;
  float t = u_time * u_speed;
  vec3 accent = hsv2rgb(vec3(u_hue, 0.8, 1.0));
  vec3 col = mix(vec3(0.02, 0.03, 0.06), vec3(0.04, 0.08, 0.14), smoothstep(0.0, 0.55, uv.y));
  if (uv.y < 0.52) {
    float depth = 0.52 / max(0.015, 0.52 - uv.y);
    float gx = abs(fract((uv.x - 0.5) * depth * 0.7) - 0.5);
    float gz = abs(fract(depth * 0.45 - t * 0.9) - 0.5);
    float line = smoothstep(0.05, 0.0, min(gx, gz));
    float fade = exp(-depth * 0.09);
    col += accent * line * fade * (0.85 + u_beat * 0.35) * u_intensity;
  }
  float horizon = exp(-abs(uv.y - 0.52) * 28.0);
  col += mix(accent, vec3(1.0), 0.35) * horizon * (0.7 + u_beat * 0.3) * u_intensity;
  outColor = vec4(col, 1.0);
}`,
  },
];

export const SHADER_PRESET_MAP = new Map(SHADER_PRESETS.map((s) => [s.id, s]));

export function parseGlslInfoLog(log: string): ShaderCompileDiagnostic[] {
  const diagnostics: ShaderCompileDiagnostic[] = [];
  const lines = log
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    // Standard WebGL2 format: ERROR: 0:12: 'foo' : undeclared identifier
    const match = line.match(/(?:ERROR|WARNING):\s*(\d+):(\d+):\s*(.+)/i);
    if (match) {
      diagnostics.push({
        column: Number(match[1]) || 1,
        line: Number(match[2]) || 1,
        message: match[3].trim(),
      });
    } else {
      diagnostics.push({ line: 1, column: 1, message: line });
    }
  }
  return diagnostics;
}

interface CachedProgram {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
}

const UNIFORM_NAMES = [
  'u_time',
  'u_resolution',
  'u_speed',
  'u_intensity',
  'u_beat',
  'u_hue',
  'u_local_time',
  'u_duration',
  'u_progress',
  'u_aspect',
] as const;

export class WebGLShaderRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private quadVao: WebGLVertexArrayObject | null = null;
  private programs = new Map<string, CachedProgram>();
  private customProgramCache = new Map<string, { entry: CachedProgram | null; result: ShaderCompileResult }>();

  constructor(width = 1280, height = 720) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    try {
      this.gl = this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      });
    } catch {
      this.gl = null;
    }
    if (this.gl) {
      this.initQuad();
    }
  }

  private cacheUniforms(program: WebGLProgram): CachedProgram {
    const uniforms = new Map<string, WebGLUniformLocation | null>();
    if (this.gl) {
      for (const name of UNIFORM_NAMES) {
        uniforms.set(name, this.gl.getUniformLocation(program, name));
      }
    }
    return { program, uniforms };
  }

  get isWebGL2Active(): boolean {
    return this.gl !== null;
  }

  private initQuad(): void {
    const gl = this.gl;
    if (!gl) return;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.quadVao = vao;
  }

  private compileShader(type: number, source: string): { shader: WebGLShader | null; errors: ShaderCompileDiagnostic[] } {
    const gl = this.gl;
    if (!gl) {
      return { shader: null, errors: [{ line: 1, column: 1, message: 'WebGL2 context unavailable' }] };
    }
    const shader = gl.createShader(type);
    if (!shader) {
      return { shader: null, errors: [{ line: 1, column: 1, message: 'Failed to allocate shader object' }] };
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || 'Unknown GLSL compilation error';
      gl.deleteShader(shader);
      return { shader: null, errors: parseGlslInfoLog(log) };
    }
    return { shader, errors: [] };
  }

  private buildProgram(fragmentSource: string): { program: WebGLProgram | null; result: ShaderCompileResult } {
    const gl = this.gl;
    if (!gl) {
      return {
        program: null,
        result: { ok: false, errors: [{ line: 1, column: 1, message: 'WebGL2 unavailable in this browser context' }] },
      };
    }
    const vert = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    if (!vert.shader) {
      return { program: null, result: { ok: false, errors: vert.errors } };
    }
    const frag = this.compileShader(gl.FRAGMENT_SHADER, fragmentSource);
    if (!frag.shader) {
      gl.deleteShader(vert.shader);
      return { program: null, result: { ok: false, errors: frag.errors } };
    }
    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vert.shader);
      gl.deleteShader(frag.shader);
      return { program: null, result: { ok: false, errors: [{ line: 1, column: 1, message: 'Program link error' }] } };
    }
    gl.attachShader(program, vert.shader);
    gl.attachShader(program, frag.shader);
    gl.bindAttribLocation(program, 0, 'a_pos');
    gl.linkProgram(program);
    gl.deleteShader(vert.shader);
    gl.deleteShader(frag.shader);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) || 'Program link failed';
      gl.deleteProgram(program);
      return { program: null, result: { ok: false, errors: parseGlslInfoLog(log) } };
    }
    return { program, result: { ok: true, errors: [] } };
  }

  compileCustomGlsl(source: string): ShaderCompileResult {
    const cached = this.customProgramCache.get(source);
    if (cached) return cached.result;
    const fullSource = source.includes('#version 300 es') ? source : `${FRAG_HEADER}\n${source}`;
    const built = this.buildProgram(fullSource);
    const entry = built.program ? this.cacheUniforms(built.program) : null;
    this.customProgramCache.set(source, { entry, result: built.result });
    return built.result;
  }

  preloadPreset(presetId: string): void {
    const gl = this.gl;
    if (!gl || !this.quadVao) return;
    const preset = SHADER_PRESET_MAP.get(presetId) ?? SHADER_PRESETS[0];
    if (this.programs.has(preset.id)) return;
    const built = this.buildProgram(preset.fragmentGlsl);
    if (built.program) {
      this.programs.set(preset.id, this.cacheUniforms(built.program));
    }
  }

  renderToContext(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    presetId: string,
    timeSec: number,
    uniforms: {
      speed: number;
      intensity: number;
      beat: number;
      hue: number;
      localTime?: number;
      duration?: number;
      progress?: number;
    },
    customGlsl?: string,
    maxWidth = 1920,
    maxHeight = 1080,
  ): boolean {
    const gl = this.gl;
    if (!gl || !this.quadVao) {
      this.renderCanvas2DFallback(ctx, width, height, presetId, timeSec, uniforms);
      return false;
    }

    // Native resolution up to maxWidth x maxHeight (adaptive DRS during live playback keeps 60fps!)
    const targetW = Math.min(maxWidth, Math.max(240, Math.round(width)));
    const targetH = Math.min(maxHeight, Math.max(135, Math.round(height)));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    let cached: CachedProgram | null = null;
    if (customGlsl && customGlsl.trim().length > 0) {
      this.compileCustomGlsl(customGlsl);
      cached = this.customProgramCache.get(customGlsl)?.entry ?? null;
    }

    if (!cached) {
      const preset = SHADER_PRESET_MAP.get(presetId) ?? SHADER_PRESETS[0];
      cached = this.programs.get(preset.id) ?? null;
      if (!cached) {
        const built = this.buildProgram(preset.fragmentGlsl);
        if (built.program) {
          cached = this.cacheUniforms(built.program);
          this.programs.set(preset.id, cached);
        }
      }
    }

    if (!cached) {
      this.renderCanvas2DFallback(ctx, width, height, presetId, timeSec, uniforms);
      return false;
    }

    gl.viewport(0, 0, targetW, targetH);
    gl.useProgram(cached.program);
    gl.bindVertexArray(this.quadVao);

    const loc = cached.uniforms;
    const set1f = (name: string, val: number) => {
      const l = loc.get(name);
      if (l) gl.uniform1f(l, val);
    };
    const set2f = (name: string, x: number, y: number) => {
      const l = loc.get(name);
      if (l) gl.uniform2f(l, x, y);
    };

    const localT = uniforms.localTime ?? timeSec;
    const dur = Math.max(0.05, uniforms.duration ?? 1);
    const prog = uniforms.progress ?? Math.max(0, Math.min(1, localT / dur));

    set1f('u_time', timeSec);
    set2f('u_resolution', targetW, targetH);
    set1f('u_speed', uniforms.speed);
    set1f('u_intensity', uniforms.intensity);
    set1f('u_beat', uniforms.beat);
    set1f('u_hue', uniforms.hue);
    set1f('u_local_time', localT);
    set1f('u_duration', dur);
    set1f('u_progress', prog);
    set1f('u_aspect', targetW / Math.max(1, targetH));

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    ctx.drawImage(this.canvas, 0, 0, width, height);
    return true;
  }

  private renderCanvas2DFallback(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    presetId: string,
    timeSec: number,
    uniforms: { speed: number; intensity: number; beat: number; hue: number },
  ): void {
    const preset = SHADER_PRESET_MAP.get(presetId) ?? SHADER_PRESETS[0];
    const grad = ctx.createRadialGradient(
      width * (0.5 + Math.sin(timeSec * uniforms.speed * 0.4) * 0.14),
      height * (0.48 + Math.cos(timeSec * uniforms.speed * 0.3) * 0.1),
      width * 0.05,
      width * 0.5,
      height * 0.5,
      width * 0.72,
    );
    grad.addColorStop(0, `${preset.accentHex}55`);
    grad.addColorStop(0.55, '#0D1322');
    grad.addColorStop(1, '#07090F');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  dispose(): void {
    if (!this.gl) return;
    for (const item of this.programs.values()) {
      this.gl.deleteProgram(item.program);
    }
    this.programs.clear();
    for (const item of this.customProgramCache.values()) {
      if (item.entry) this.gl.deleteProgram(item.entry.program);
    }
    this.customProgramCache.clear();
  }
}
