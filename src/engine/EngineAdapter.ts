import type { StarEditProject } from '../schema/projectSchema';
import type { TimelineValidationReport } from '../schema/validator';
import type {
  ContactSheetOptions,
  ContactSheetSampleMode,
  ContactSheetThemeTone,
} from '../utils/contactSheetOps';
import type { FrameExposureStats } from '../utils/scopeStats';

export type { ContactSheetOptions, ContactSheetSampleMode, ContactSheetThemeTone };

export type RenderQuality = 'preview' | 'full' | 'thumbnail';

export interface RenderFrameOptions {
  quality?: RenderQuality;
  showSafeZones?: boolean;
  targetCanvas?: HTMLCanvasElement;
  isPlaying?: boolean;
  useDomColorFilter?: boolean;
}

export type RenderBackend = 'webgpu' | 'webgl2' | 'canvas2d' | 'wgpu-native';
export type GpuBackendPreference = 'auto' | 'webgpu' | 'webgl2' | 'tauri-rust';

export interface RenderFrameMetrics {
  renderTimeMs: number;
  backend: RenderBackend;
  activeClips: number;
  quantizedFrame: number;
  beatPulse: number;
}

export interface EngineCapabilities {
  adapterName: string;
  activeBackend: RenderBackend;
  webgpuSupported: boolean;
  webgl2Supported: boolean;
  tauriNativeDetected: boolean;
  gpuDeviceLabel: string;
  supportsWgsl: boolean;
  supports3DLut: boolean;
}

export interface ShaderCompileDiagnostic {
  line: number;
  column: number;
  message: string;
}

export interface ShaderCompileResult {
  ok: boolean;
  errors: ShaderCompileDiagnostic[];
}

export interface BeatDetectionResult {
  assetId: string;
  bpm: number;
  beatMarkersSec: number[];
  confidence: number;
}

export interface InspectedFrame {
  timeSec: number;
  frame: number;
  label: string;
  dataUrl: string;
}

export interface ContactSheetFrame {
  timeSec: number;
  frame: number;
  label: string;
  sourceHint?: string;
  exposure?: FrameExposureStats;
}

export interface ContactSheetResult {
  cols: number;
  rows: number;
  width: number;
  height: number;
  dataUrl: string;
  mode: ContactSheetSampleMode;
  rangeLabel: string;
  themeTone: ContactSheetThemeTone;
  frames: ContactSheetFrame[];
}

export interface ExportVideoOptions {
  format: 'webm' | 'staredit-json' | 'otio' | 'wav';
  width?: number;
  height?: number;
  fps?: number;
  range?: { inSec: number; outSec: number } | null;
  onProgress?: (progress: number, status: string) => void;
}

export interface ExportVideoResult {
  ok: boolean;
  filename: string;
  mimeType: string;
  blob?: Blob;
  textContent?: string;
  ffmpegCommand: string;
}

export type SfxPreset = 'whoosh' | 'sub_drop' | 'ui_tick' | 'glitch_riser';

/**
 * Strict engine isolation boundary for StarEdit Studio v2.0.
 *
 * UI components depend ONLY on this interface—never on WebGPU, WebGL2, WebAudio, or Node APIs.
 * - Web preview: WebEngineAdapter.ts (WebGPU WGSL / WebGL2 GLSL + Canvas2D + WebAudio)
 * - Native desktop: TauriRustAdapter.ts (wgpu + naga WGSL + staredit-frame:// + bundled FFmpeg sidecar)
 */
export interface EngineAdapter {
  readonly adapterName: string;

  getCapabilities(): EngineCapabilities;

  renderFrame(
    project: StarEditProject,
    timeSec: number,
    options?: RenderFrameOptions,
  ): RenderFrameMetrics;

  validateTimeline(project: StarEditProject): TimelineValidationReport;

  exportVideo(project: StarEditProject, options: ExportVideoOptions): Promise<ExportVideoResult>;

  detectBeats(project: StarEditProject, assetId: string): Promise<BeatDetectionResult>;

  compileCustomShader(glslSource: string): ShaderCompileResult;

  compileWgslShader(wgslSource: string): ShaderCompileResult;

  inspectFrames(project: StarEditProject, timestampsSec: number[]): Promise<InspectedFrame[]>;

  renderContactSheet(
    project: StarEditProject,
    cols?: number,
    rows?: number,
    options?: ContactSheetOptions,
  ): Promise<ContactSheetResult>;

  previewSfx(preset: SfxPreset, durationSec?: number): void;

  previewVoiceover(text: string, speaker?: string, rate?: number, pitch?: number, assetUrl?: string): void;

  unlockAudioAndSpeech(): void;

  preloadAudio?(project: StarEditProject): void;

  preloadShaders?(project: StarEditProject): void;

  syncAudioPlayback(project: StarEditProject, timeSec: number, isPlaying: boolean): void;

  stopAudio(): void;

  dispose(): void;
}
