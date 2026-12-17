import type { StarEditProject } from '../schema/projectSchema';
import type {
  BeatDetectionResult,
  ContactSheetOptions,
  ContactSheetResult,
  EngineAdapter,
  EngineCapabilities,
  ExportVideoOptions,
  ExportVideoResult,
  InspectedFrame,
  RenderFrameMetrics,
  RenderFrameOptions,
  SfxPreset,
  ShaderCompileResult,
} from './EngineAdapter';
import { WebEngineAdapter } from './WebEngineAdapter';

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface TauriGpuProbe {
  backend: string;
  adapterName: string;
  driverInfo: string;
  deviceType: string;
  supportsWgsl: boolean;
  supportsCompute: boolean;
  maxTextureDimension2d: number;
}

function getTauriInternals(): TauriInternals | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  return candidate && typeof candidate.invoke === 'function' ? candidate : null;
}

/**
 * Drop-in Native Desktop EngineAdapter communicating with `src-tauri/` Rust wgpu + Naga + FFmpeg sidecar.
 * Automatically delegates interactive web preview frames to WebEngineAdapter when opened in a regular browser,
 * and switches to native `staredit-frame://` + Tauri IPC automatically inside `cargo tauri dev` / desktop bundles.
 */
export class TauriRustAdapter implements EngineAdapter {
  readonly adapterName = 'TauriRustAdapter (Native Rust wgpu + Naga + FFmpeg)';
  private fallback: WebEngineAdapter;
  private nativeGpuInfo: TauriGpuProbe | null = null;
  private inFlightFrame = false;

  constructor() {
    this.fallback = new WebEngineAdapter({ preferWebGpu: true });
    void this.probeNativeGpu();
  }

  get isNativeHost(): boolean {
    return getTauriInternals() !== null;
  }

  private async probeNativeGpu(): Promise<void> {
    const tauri = getTauriInternals();
    if (!tauri) return;
    try {
      this.nativeGpuInfo = await tauri.invoke<TauriGpuProbe>('probe_gpu_adapter');
    } catch {
      this.nativeGpuInfo = null;
    }
  }

  getCapabilities(): EngineCapabilities {
    const base = this.fallback.getCapabilities();
    if (this.isNativeHost) {
      return {
        adapterName: this.adapterName,
        activeBackend: 'wgpu-native',
        webgpuSupported: true,
        webgl2Supported: base.webgl2Supported,
        tauriNativeDetected: true,
        gpuDeviceLabel: this.nativeGpuInfo
          ? `${this.nativeGpuInfo.adapterName} (${this.nativeGpuInfo.backend})`
          : 'Rust wgpu Native GPU Adapter',
        supportsWgsl: true,
        supports3DLut: true,
      };
    }
    return {
      ...base,
      adapterName: `${this.adapterName} [Browser Fallback]`,
    };
  }

  renderFrame(
    project: StarEditProject,
    timeSec: number,
    options: RenderFrameOptions = {},
  ): RenderFrameMetrics {
    // Immediate synchronous pass keeps 60fps UI scrubbing smooth; inside Tauri host, stream native wgpu RGBA frames asynchronously
    const metrics = this.fallback.renderFrame(project, timeSec, options);
    const tauri = getTauriInternals();

    if (tauri && options.targetCanvas && !this.inFlightFrame) {
      this.inFlightFrame = true;
      const canvas = options.targetCanvas;
      const w = canvas.width;
      const h = canvas.height;
      fetch(`staredit-frame://localhost/frame?t=${timeSec.toFixed(4)}&w=${w}&h=${h}&q=${options.quality ?? 'preview'}`)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((buf) => {
          if (!buf || buf.byteLength !== w * h * 4) return;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          const imgData = new ImageData(new Uint8ClampedArray(buf), w, h);
          ctx.putImageData(imgData, 0, 0);
        })
        .catch(() => {
          // Keep synchronous fallback canvas intact
        })
        .finally(() => {
          this.inFlightFrame = false;
        });

      return { ...metrics, backend: 'wgpu-native' };
    }

    return metrics;
  }

  validateTimeline(project: StarEditProject) {
    return this.fallback.validateTimeline(project);
  }

  async exportVideo(project: StarEditProject, options: ExportVideoOptions): Promise<ExportVideoResult> {
    const tauri = getTauriInternals();
    if (tauri && options.format === 'webm') {
      try {
        const args = await tauri.invoke<string[]>('export_ffmpeg_native', {
          options: {
            width: options.width ?? project.project.width,
            height: options.height ?? project.project.height,
            fps: options.fps ?? project.project.fps,
            durationSec: project.project.durationSec,
            encoder: 'auto',
            targetLufs: project.audioMaster.targetLufs,
            outputPath: `${project.project.id}.mp4`,
          },
        });
        return {
          ok: true,
          filename: `${project.project.id}.mp4`,
          mimeType: 'video/mp4',
          ffmpegCommand: ['ffmpeg', ...args].join(' '),
        };
      } catch {
        // Fall through to web encoder
      }
    }
    return this.fallback.exportVideo(project, options);
  }

  detectBeats(project: StarEditProject, assetId: string): Promise<BeatDetectionResult> {
    return this.fallback.detectBeats(project, assetId);
  }

  compileCustomShader(glslSource: string): ShaderCompileResult {
    return this.fallback.compileCustomShader(glslSource);
  }

  compileWgslShader(wgslSource: string): ShaderCompileResult {
    return this.fallback.compileWgslShader(wgslSource);
  }

  inspectFrames(project: StarEditProject, timestampsSec: number[]): Promise<InspectedFrame[]> {
    return this.fallback.inspectFrames(project, timestampsSec);
  }

  renderContactSheet(
    project: StarEditProject,
    cols?: number,
    rows?: number,
    options?: ContactSheetOptions,
  ): Promise<ContactSheetResult> {
    return this.fallback.renderContactSheet(project, cols, rows, options);
  }

  previewSfx(preset: SfxPreset, durationSec?: number): void {
    this.fallback.previewSfx(preset, durationSec);
  }

  previewVoiceover(text: string, speaker?: string, rate?: number, pitch?: number, assetUrl?: string): void {
    this.fallback.previewVoiceover(text, speaker, rate, pitch, assetUrl);
  }

  unlockAudioAndSpeech(): void {
    this.fallback.unlockAudioAndSpeech();
  }

  syncAudioPlayback(project: StarEditProject, timeSec: number, isPlaying: boolean): void {
    this.fallback.syncAudioPlayback(project, timeSec, isPlaying);
  }

  stopAudio(): void {
    this.fallback.stopAudio();
  }

  dispose(): void {
    this.fallback.dispose();
  }
}
