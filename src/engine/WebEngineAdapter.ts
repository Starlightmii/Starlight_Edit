import {
  type Clip,
  type StarEditProject,
  inferAspectRatio,
  quantizeSecondsToFrame,
  SAFE_ZONE_INSETS,
} from '../schema/projectSchema';
import { exportToOtio } from '../schema/otioExport';
import { findPrimaryVisualTrack, validateTimeline } from '../schema/validator';
import { StudioAudioEngine } from './audioEngine';
import type {
  BeatDetectionResult,
  ContactSheetFrame,
  ContactSheetOptions,
  ContactSheetResult,
  EngineAdapter,
  EngineCapabilities,
  ExportVideoOptions,
  ExportVideoResult,
  InspectedFrame,
  RenderBackend,
  RenderFrameMetrics,
  RenderFrameOptions,
  SfxPreset,
  ShaderCompileResult,
} from './EngineAdapter';
import { applyReactiveBindings, computeBeatReactiveState, evaluateKeyframes } from './keyframes';
import { applyLut3DToCanvas, getBuiltInLut, getOrParseLut } from './lutParser';
import { renderScene3DPass } from './scene3d';
import { WebGLShaderRenderer } from './shaders';
import { renderMotionTemplate } from './templates';
import { renderTransitionBridge } from './transitions';
import { WebGpuShaderRenderer } from './webgpuRenderer';
import { integrateSpeedRampTime } from '../utils/speedRamp';
import { applyToneCurvesToCanvas } from '../utils/toneCurves';
import { encodeChannelsToWavBytes } from '../utils/deliveryExport';
import {
  buildContactSheetHeaderMeta,
  computeContactSheetTimestamps,
} from '../utils/contactSheetOps';
import { analyzeFrameExposure } from '../utils/scopeStats';
import { resolveProjectMediaUrl } from '../utils/runtimeEnv';

function resolvePlayableMediaUrl(rawPath: string, projectId?: string): string | null {
  return resolveProjectMediaUrl(rawPath, projectId);
}

export interface WebEngineAdapterOptions {
  preferWebGpu?: boolean;
}

const BLEND_MODE_MAP: Record<NonNullable<Clip['blendMode']>, GlobalCompositeOperation> = {
  normal: 'source-over',
  screen: 'screen',
  add: 'lighter',
  multiply: 'multiply',
  overlay: 'overlay',
};

/**
 * Web implementation of EngineAdapter (WebGPU WGSL + WebGL2 GLSL + Canvas2D + WebAudio).
 * Implements the exact 5-pass RenderGraph that TauriRustAdapter.ts mirrors in native Rust wgpu.
 */
export class WebEngineAdapter implements EngineAdapter {
  readonly adapterName: string;
  private preferWebGpu: boolean;
  private webgpuRenderer: WebGpuShaderRenderer;
  private shaderRenderer: WebGLShaderRenderer;
  private audioEngine: StudioAudioEngine;
  private incomingBuffer: HTMLCanvasElement;
  private offscreenCanvas: HTMLCanvasElement;
  private chromaBuffer: HTMLCanvasElement;
  private bloomBuffer: HTMLCanvasElement;
  private bloomBuffer2: HTMLCanvasElement;
  private blurBuffer: HTMLCanvasElement;
  private glitchBuffer: HTMLCanvasElement;
  private vignetteCanvas: HTMLCanvasElement;
  private vignetteKey = '';
  private grainPatternCanvas: HTMLCanvasElement | null = null;
  private grainPatternFastCanvas: HTMLCanvasElement | null = null;
  private grainPattern: CanvasPattern | null = null;
  private grainPatternCtx: CanvasRenderingContext2D | null = null;
  private grainPatternFast: CanvasPattern | null = null;
  private grainPatternFastCtx: CanvasRenderingContext2D | null = null;
  private currentDrsScale = 1.0;
  private lastDrsChangeMs = 0;
  private imageCache = new Map<string, HTMLImageElement>();
  private videoCache = new Map<string, HTMLVideoElement>();
  private externalLutCache = new Map<string, string | 'loading' | 'error'>();
  private activeVideoUrlsThisFrame = new Set<string>();
  private emaFrameMs = 8.0;

  constructor(options: WebEngineAdapterOptions = {}) {
    this.preferWebGpu = options.preferWebGpu ?? true;
    this.adapterName = this.preferWebGpu
      ? 'WebEngineAdapter (WebGPU WGSL + WebGL2 + Canvas2D)'
      : 'WebEngineAdapter (WebGL2 GLSL + Canvas2D)';
    this.webgpuRenderer = new WebGpuShaderRenderer(1920, 1080);
    this.shaderRenderer = new WebGLShaderRenderer(1920, 1080);
    this.audioEngine = new StudioAudioEngine();
    this.incomingBuffer = document.createElement('canvas');
    this.offscreenCanvas = document.createElement('canvas');
    this.chromaBuffer = document.createElement('canvas');
    this.bloomBuffer = document.createElement('canvas');
    this.bloomBuffer2 = document.createElement('canvas');
    this.blurBuffer = document.createElement('canvas');
    this.glitchBuffer = document.createElement('canvas');
    this.vignetteCanvas = document.createElement('canvas');
  }

  getCapabilities(): EngineCapabilities {
    const webgpuSupported = this.webgpuRenderer.isAvailable;
    const webgl2Supported = this.shaderRenderer.isWebGL2Active;
    const activeBackend: RenderBackend =
      this.preferWebGpu && webgpuSupported
        ? 'webgpu'
        : webgl2Supported
          ? 'webgl2'
          : 'canvas2d';

    return {
      adapterName: this.adapterName,
      activeBackend,
      webgpuSupported,
      webgl2Supported,
      tauriNativeDetected: typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window,
      gpuDeviceLabel: webgpuSupported
        ? this.webgpuRenderer.adapterLabel
        : webgl2Supported
          ? 'WebGL2 Hardware Context'
          : 'Canvas 2D Software Fallback',
      supportsWgsl: true,
      supports3DLut: true,
    };
  }

  validateTimeline(project: StarEditProject) {
    return validateTimeline(project);
  }

  compileCustomShader(glslSource: string): ShaderCompileResult {
    return this.shaderRenderer.compileCustomGlsl(glslSource);
  }

  compileWgslShader(wgslSource: string): ShaderCompileResult {
    return this.webgpuRenderer.compileWgsl(wgslSource);
  }

  previewSfx(preset: SfxPreset, durationSec = 0.85): void {
    this.audioEngine.playProceduralSfx(preset, durationSec, 0.28);
  }

  previewVoiceover(text: string, speaker?: string, rate?: number, pitch?: number, assetUrl?: string): void {
    this.audioEngine.previewVoiceover(text, speaker, rate, pitch, assetUrl);
  }

  unlockAudioAndSpeech(): void {
    this.audioEngine.unlockAudioAndSpeech();
  }

  preloadAudio(project: StarEditProject): void {
    this.audioEngine.preloadProjectAudio(project);
  }

  preloadShaders(project: StarEditProject): void {
    const seenCustom = new Set<string>();
    const seenPresets = new Set<string>();
    for (const track of project.tracks) {
      if (track.kind !== 'visual') continue;
      for (const clip of track.clips) {
        if (clip.disabled) continue;
        if (clip.kind !== 'shader' && clip.kind !== 'video') continue;
        if (clip.customGlsl && clip.customGlsl.trim().length > 0) {
          if (!seenCustom.has(clip.customGlsl)) {
            seenCustom.add(clip.customGlsl);
            this.shaderRenderer.compileCustomGlsl(clip.customGlsl);
          }
        } else if (clip.kind === 'shader') {
          const presetId = clip.preset ?? 'obsidian_void';
          if (!seenPresets.has(presetId)) {
            seenPresets.add(presetId);
            this.shaderRenderer.preloadPreset(presetId);
          }
        }
        if (
          clip.customWgsl &&
          clip.customWgsl.trim().length > 0 &&
          this.preferWebGpu &&
          this.webgpuRenderer.isAvailable
        ) {
          this.webgpuRenderer.compileWgsl(clip.customWgsl);
        }
      }
    }
  }

  syncAudioPlayback(project: StarEditProject, timeSec: number, isPlaying: boolean): void {
    this.audioEngine.syncPlayback(project, timeSec, isPlaying);
  }

  getAudioClockSec(): number | null {
    return this.audioEngine.getPlaybackClockSec();
  }

  stopAudio(): void {
    this.audioEngine.stop();
  }

  async detectBeats(project: StarEditProject, assetId: string): Promise<BeatDetectionResult> {
    return this.audioEngine.detectBeats(project, assetId);
  }

  private getOrLoadImage(url: string): HTMLImageElement | null {
    const existing = this.imageCache.get(url);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('staredit:media-loaded'));
      }
    };
    img.src = url;
    this.imageCache.set(url, img);
    return null;
  }

  private getOrLoadVideo(
    url: string,
    localTimeSec: number,
    isPlaying = false,
    playbackRate = 1.0,
  ): HTMLVideoElement | null {
    this.activeVideoUrlsThisFrame.add(url);
    let vid = this.videoCache.get(url);
    if (!vid) {
      vid = document.createElement('video');
      vid.crossOrigin = 'anonymous';
      vid.muted = true;
      vid.playsInline = true;
      vid.loop = true;
      vid.preload = 'auto';
      const notify = () => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('staredit:media-loaded'));
        }
      };
      vid.onloadeddata = notify;
      vid.onseeked = notify;
      vid.src = url;
      this.videoCache.set(url, vid);
      return null;
    }
    if (vid.readyState >= 2) {
      const dur = Number.isFinite(vid.duration) && vid.duration > 0.1 ? vid.duration : 10;
      const targetTime = ((localTimeSec % dur) + dur) % dur;
      const clampedRate = Math.max(0.25, Math.min(4.0, playbackRate || 1.0));
      let desiredRate = clampedRate;

      if (isPlaying) {
        // Hardware-paced continuous playback: avoid mid-clip hard seeks (crucial for Zen/Firefox smoothness!)
        const drift = targetTime - vid.currentTime;
        const absDrift = Math.abs(drift);
        const wrapDist = Math.min(absDrift, dur - absDrift);
        if (wrapDist > 0.9 && !vid.seeking) {
          try {
            vid.currentTime = targetTime;
          } catch {
            // Ignore seek errors on unbuffered streams
          }
        } else if (absDrift > 0.08 && dur - absDrift > 0.15) {
          // Gentle rate micro-nudge eliminates hard seek jitter while locking video to timeline clock
          desiredRate = Math.max(0.92, Math.min(1.08, clampedRate * (drift > 0 ? 1.05 : 0.95)));
        }
        if (Math.abs(vid.playbackRate - desiredRate) > 0.015) {
          vid.playbackRate = desiredRate;
        }
        if (vid.paused) {
          vid.play().catch(() => {
            // Ignore autoplay restriction errors until user gesture
          });
        }
      } else {
        if (Math.abs(vid.playbackRate - desiredRate) > 0.02) {
          vid.playbackRate = desiredRate;
        }
        if (!vid.paused) {
          vid.pause();
        }
        if (Math.abs(vid.currentTime - targetTime) > 0.03 && !vid.seeking) {
          try {
            vid.currentTime = targetTime;
          } catch {
            // Ignore seek errors on unbuffered streams
          }
        }
      }
      return vid;
    }
    return null;
  }

  private preloadUpcomingVideos(project: StarEditProject, timeSec: number): void {
    // Keep current + next ~4.0s of upcoming V1 video clips warm so cuts & transitions never stall on cold decode
    const primary = findPrimaryVisualTrack(project);
    if (!primary) return;
    let warmed = 0;
    for (const clip of primary.clips) {
      if (clip.disabled || clip.kind !== 'video' || !clip.assetId) continue;
      const inLookahead =
        timeSec >= clip.startSec - 4.0 && timeSec < clip.startSec + clip.durationSec + 0.5;
      if (!inLookahead) continue;
      const asset = project.assets.find((a) => a.id === clip.assetId && a.type === 'video');
      if (!asset) continue;
      const url = resolvePlayableMediaUrl(asset.path, project.project.id);
      if (!url) continue;
      let vid = this.videoCache.get(url);
      if (!vid) {
        vid = document.createElement('video');
        vid.crossOrigin = 'anonymous';
        vid.muted = true;
        vid.playsInline = true;
        vid.loop = true;
        vid.preload = 'auto';
        const notify = () => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('staredit:media-loaded'));
          }
        };
        vid.onloadeddata = notify;
        vid.onseeked = notify;
        vid.src = url;
        vid.load();
        this.videoCache.set(url, vid);
      }
      warmed++;
      if (warmed >= 3) break;
    }
  }

  private pauseInactiveVideos(isPlaying: boolean): void {
    for (const [url, vid] of this.videoCache.entries()) {
      if ((!isPlaying || !this.activeVideoUrlsThisFrame.has(url)) && !vid.paused) {
        vid.pause();
      }
    }
  }

  private updateStickyDrs(isPlaying: boolean): number {
    if (!isPlaying) {
      this.currentDrsScale = 1.0;
      return 1.0;
    }
    const nowMs = performance.now();
    const targetScale =
      this.emaFrameMs > 28
        ? 0.6
        : this.emaFrameMs > 19
          ? 0.78
          : this.emaFrameMs < 13
            ? 1.0
            : this.currentDrsScale;
    if (targetScale !== this.currentDrsScale && nowMs - this.lastDrsChangeMs >= 600) {
      this.currentDrsScale = targetScale;
      this.lastDrsChangeMs = nowMs;
    }
    return this.currentDrsScale;
  }

  renderFrame(
    project: StarEditProject,
    timeSec: number,
    options: RenderFrameOptions = {},
  ): RenderFrameMetrics {
    const startPerf = performance.now();
    const quality = options.quality ?? 'preview';
    const canvas = options.targetCanvas ?? this.offscreenCanvas;
    const isPlaying = Boolean(options.isPlaying);
    const scaleFactor = quality === 'thumbnail' ? 0.25 : quality === 'preview' ? 0.5 : 1.0;
    let renderW = Math.max(320, Math.round(project.project.width * scaleFactor));
    let renderH = Math.max(180, Math.round(project.project.height * scaleFactor));

    // Cap live playback to max 1280x720 so Zen/Firefox stays smooth; keep full res when paused/inspect/export
    if (isPlaying && (renderW > 1280 || renderH > 720)) {
      const cap = Math.min(1280 / renderW, 720 / renderH);
      renderW = Math.max(320, Math.round(renderW * cap));
      renderH = Math.max(180, Math.round(renderH * cap));
    }
    const drsScale = this.updateStickyDrs(isPlaying);

    if (canvas.width !== renderW || canvas.height !== renderH) {
      canvas.width = renderW;
      canvas.height = renderH;
    }

    // CRITICAL: Keep hardware GPU Canvas2D enabled (willReadFrequently: true forces CPU software mode in Zen/Firefox & Chrome!)
    const ctx = canvas.getContext('2d', { alpha: false });
    const quantizedFrame = quantizeSecondsToFrame(timeSec, project.project.fps);
    const audioState = computeBeatReactiveState(timeSec, project.project.bpm);

    if (!ctx) {
      return {
        renderTimeMs: 0,
        backend: 'canvas2d',
        activeClips: 0,
        quantizedFrame,
        beatPulse: audioState.beatPulse,
      };
    }

    this.activeVideoUrlsThisFrame.clear();
    this.preloadUpcomingVideos(project, timeSec);

    const primary = findPrimaryVisualTrack(project);
    const activeTransition = primary ? this.findActiveTransition(primary.clips, timeSec) : null;

    let usedBackend: RenderBackend = 'canvas2d';
    let activeClips = 0;

    if (activeTransition) {
      const { outgoing, incoming, progress } = activeTransition;
      // Render ONLY the primary track for outgoing & incoming buffers, then draw V2/V3/V4/V5 overlays ONCE!
      // Eliminates 2x WebGL2 shader execution & double-flashed lyrics during every transition.
      const outRender = this.renderSceneComposite(
        ctx,
        renderW,
        renderH,
        project,
        Math.min(timeSec, outgoing.startSec + outgoing.durationSec - 0.001),
        outgoing.id,
        isPlaying,
        drsScale,
        'primary',
      );
      usedBackend = outRender.backend;
      activeClips = outRender.activeClips;

      if (this.incomingBuffer.width !== renderW || this.incomingBuffer.height !== renderH) {
        this.incomingBuffer.width = renderW;
        this.incomingBuffer.height = renderH;
      }
      const inCtx = this.incomingBuffer.getContext('2d');
      if (inCtx) {
        const inRender = this.renderSceneComposite(
          inCtx,
          renderW,
          renderH,
          project,
          Math.max(timeSec, incoming.startSec + 0.001),
          incoming.id,
          isPlaying,
          drsScale,
          'primary',
        );
        if (inRender.backend === 'webgpu') usedBackend = 'webgpu';
        else if (inRender.backend === 'webgl2' && usedBackend === 'canvas2d') usedBackend = 'webgl2';
        activeClips += inRender.activeClips;

        renderTransitionBridge(
          ctx,
          renderW,
          renderH,
          outgoing.transitionOut!.type,
          progress,
          this.incomingBuffer,
        );
      }

      const ovRender = this.renderSceneComposite(
        ctx,
        renderW,
        renderH,
        project,
        timeSec,
        null,
        isPlaying,
        drsScale,
        'overlays',
      );
      if (ovRender.backend === 'webgpu') usedBackend = 'webgpu';
      else if (ovRender.backend === 'webgl2' && usedBackend === 'canvas2d') usedBackend = 'webgl2';
      activeClips += ovRender.activeClips;
    } else {
      const res = this.renderSceneComposite(ctx, renderW, renderH, project, timeSec, null, isPlaying, drsScale, 'all');
      usedBackend = res.backend;
      activeClips = res.activeClips;
    }

    this.pauseInactiveVideos(isPlaying);

    // Pass 5: Post-FX, Primary Wheels & Real 3D .cube LUT Color Grade
    this.applyPostFxAndColorGrade(
      ctx,
      renderW,
      renderH,
      project,
      timeSec,
      audioState.beatPulse,
      Boolean(options.useDomColorFilter),
      isPlaying,
    );

    if (options.showSafeZones) {
      this.drawSafeZoneOverlay(ctx, renderW, renderH, project);
    }

    const renderTimeMs = Number((performance.now() - startPerf).toFixed(2));
    this.emaFrameMs = this.emaFrameMs * 0.82 + renderTimeMs * 0.18;

    return {
      renderTimeMs,
      backend: usedBackend,
      activeClips,
      quantizedFrame,
      beatPulse: audioState.beatPulse,
    };
  }

  private findActiveTransition(clips: Clip[], timeSec: number) {
    let isSorted = true;
    for (let i = 1; i < clips.length; i++) {
      if (clips[i].startSec < clips[i - 1].startSec) {
        isSorted = false;
        break;
      }
    }
    const sorted = isSorted ? clips : [...clips].sort((a, b) => a.startSec - b.startSec);
    for (let i = 0; i < sorted.length - 1; i++) {
      const outgoing = sorted[i];
      const incoming = sorted[i + 1];
      if (!outgoing.transitionOut) continue;
      const cutSec = outgoing.startSec + outgoing.durationSec;
      const half = outgoing.transitionOut.durationSec / 2;
      if (timeSec >= cutSec - half && timeSec <= cutSec + half) {
        return {
          outgoing,
          incoming,
          progress: (timeSec - (cutSec - half)) / outgoing.transitionOut.durationSec,
        };
      }
    }
    return null;
  }

  private renderSceneComposite(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    project: StarEditProject,
    timeSec: number,
    forcedPrimaryClipId: string | null,
    isPlaying = false,
    drsScale = 1.0,
    layerPass: 'all' | 'primary' | 'overlays' = 'all',
  ): { backend: RenderBackend; activeClips: number } {
    if (layerPass !== 'overlays') {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#07090F';
      ctx.fillRect(0, 0, width, height);
    }

    const aspect = inferAspectRatio(project.project.width, project.project.height);
    const audioState = computeBeatReactiveState(timeSec, project.project.bpm);
    const visualTracks = project.tracks
      .filter((t) => (t.kind === 'visual' || t.kind === 'scene3d') && !t.muted)
      .sort((a, b) => a.zIndex - b.zIndex);

    const hasSolo = visualTracks.some((t) => t.solo);
    const activeTracks = hasSolo ? visualTracks.filter((t) => t.solo) : visualTracks;
    const primary = findPrimaryVisualTrack(project);

    let backend: RenderBackend = 'canvas2d';
    let activeClips = 0;

    for (const track of activeTracks) {
      const isPrimaryTrack = Boolean(primary && track.id === primary.id);
      if (layerPass === 'primary' && !isPrimaryTrack) continue;
      if (layerPass === 'overlays' && isPrimaryTrack) continue;
      for (const clip of track.clips) {
        if (clip.disabled) continue;
        const isForcedPrimary = forcedPrimaryClipId && primary && track.id === primary.id;
        if (isForcedPrimary) {
          if (clip.id !== forcedPrimaryClipId) continue;
        } else {
          if (timeSec < clip.startSec || timeSec >= clip.startSec + clip.durationSec) continue;
        }

        activeClips++;
        const rawLocal = Math.max(0, timeSec - clip.startSec);
        const speedMul = clip.speed ?? 1.0;
        const speedRampEval = clip.speedRamp?.length
          ? integrateSpeedRampTime(
              clip.speedRamp,
              rawLocal,
              clip.durationSec,
              speedMul,
              Boolean(clip.reversed),
            )
          : null;
        const localTimeSec = speedRampEval
          ? speedRampEval.remappedLocalSec
          : clip.reversed
            ? Math.max(0, (clip.durationSec - rawLocal) * speedMul)
            : rawLocal * speedMul;
        const effectiveSpeedMul = speedRampEval ? speedRampEval.instantSpeed : speedMul;

        const baseTransform = clip.transform ?? { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 };
        const scaleVal = applyReactiveBindings(
          evaluateKeyframes(clip.keyframes?.['transform.scale'], rawLocal, baseTransform.scale),
          'transform.scale',
          clip.reactiveBindings,
          audioState,
        );
        const opacityVal = applyReactiveBindings(
          evaluateKeyframes(clip.keyframes?.['transform.opacity'], rawLocal, baseTransform.opacity),
          'transform.opacity',
          clip.reactiveBindings,
          audioState,
        );
        const xVal = evaluateKeyframes(clip.keyframes?.['transform.x'], rawLocal, baseTransform.x);
        const yVal = evaluateKeyframes(clip.keyframes?.['transform.y'], rawLocal, baseTransform.y);
        const rotVal = evaluateKeyframes(
          clip.keyframes?.['transform.rotationDeg'],
          rawLocal,
          baseTransform.rotationDeg,
        );

        const blendOp = clip.blendMode ? BLEND_MODE_MAP[clip.blendMode] : 'source-over';
        const hasCrop = Boolean(
          clip.crop &&
            (clip.crop.top > 0 ||
              clip.crop.right > 0 ||
              clip.crop.bottom > 0 ||
              clip.crop.left > 0 ||
              clip.crop.radius > 0),
        );
        const applyCropPath = (targetCtx: CanvasRenderingContext2D) => {
          if (!hasCrop || !clip.crop) return;
          const x0 = (clip.crop.left / 100) * width;
          const y0 = (clip.crop.top / 100) * height;
          const cw = Math.max(4, width - ((clip.crop.left + clip.crop.right) / 100) * width);
          const ch = Math.max(4, height - ((clip.crop.top + clip.crop.bottom) / 100) * height);
          const rad = Math.min(cw / 2, ch / 2, (clip.crop.radius / 100) * Math.min(cw, ch));
          targetCtx.beginPath();
          if (typeof targetCtx.roundRect === 'function') {
            targetCtx.roundRect(x0, y0, cw, ch, rad);
          } else {
            targetCtx.rect(x0, y0, cw, ch);
          }
          targetCtx.clip();
        };

        // Pass 1: Backdrop Shader / Uploaded Image / Video
        if (clip.kind === 'shader' || clip.kind === 'video') {
          const speed = Number(clip.uniforms?.speed ?? 1.0) * effectiveSpeedMul;
          const intensity = Number(clip.uniforms?.intensity ?? 1.0);
          const hue = Number(clip.uniforms?.accentHue ?? 0.54);
          const beatReactive = Boolean(clip.uniforms?.beatReactive ?? true);

          ctx.save();
          ctx.globalCompositeOperation = blendOp;
          ctx.globalAlpha = Math.max(0, Math.min(1, opacityVal));
          applyCropPath(ctx);

          const useChroma = Boolean(clip.chromaKey?.enabled);
          let drawCtx = ctx;
          if (useChroma) {
            if (this.chromaBuffer.width !== width || this.chromaBuffer.height !== height) {
              this.chromaBuffer.width = width;
              this.chromaBuffer.height = height;
            }
            const cCtx = this.chromaBuffer.getContext('2d', { willReadFrequently: true });
            if (cCtx) {
              cCtx.clearRect(0, 0, width, height);
              drawCtx = cCtx;
            }
          }

          // Real Image & Video asset playback (bundled intro plates, uploaded files, or Studio Generator clips)
          const asset = clip.assetId
            ? project.assets.find((a) => a.id === clip.assetId)
            : undefined;
          let renderedMedia = false;

          const resolvedMediaUrl = asset ? resolvePlayableMediaUrl(asset.path, project.project.id) : null;
          if (asset && resolvedMediaUrl && (asset.type === 'image' || asset.type === 'video')) {
            const mediaSource =
              asset.type === 'image'
                ? this.getOrLoadImage(resolvedMediaUrl)
                : this.getOrLoadVideo(resolvedMediaUrl, localTimeSec, isPlaying, effectiveSpeedMul);

            if (mediaSource) {
              const natW =
                asset.type === 'image'
                  ? (mediaSource as HTMLImageElement).naturalWidth
                  : (mediaSource as HTMLVideoElement).videoWidth;
              const natH =
                asset.type === 'image'
                  ? (mediaSource as HTMLImageElement).naturalHeight
                  : (mediaSource as HTMLVideoElement).videoHeight;

              if (natW > 0 && natH > 0) {
                const imgRatio = natW / Math.max(1, natH);
                const canvasRatio = width / Math.max(1, height);
                const drawW = imgRatio > canvasRatio ? height * imgRatio : width;
                const drawH = imgRatio > canvasRatio ? height : width / imgRatio;

                // Subtle Ken Burns motion on image plates only when no explicit keyframes exist (preserves PNG alpha overlays)
                const progress = Math.max(0, Math.min(1, rawLocal / Math.max(0.1, clip.durationSec)));
                const hasExplicitKeyframes = Boolean(
                  clip.keyframes && Object.keys(clip.keyframes).length > 0,
                );
                const autoKenBurns =
                  asset.type === 'image' && !hasExplicitKeyframes
                    ? 1.0 + progress * 0.065
                    : 1.0;
                const finalScale = scaleVal * autoKenBurns;
                const sx = width / project.project.width;
                const sy = height / project.project.height;

                drawCtx.save();
                drawCtx.translate(width / 2 + xVal * sx, height / 2 + yVal * sy);
                drawCtx.rotate((rotVal * Math.PI) / 180);
                drawCtx.scale(finalScale, finalScale);
                drawCtx.drawImage(mediaSource, -drawW / 2, -drawH / 2, drawW, drawH);
                drawCtx.restore();
                renderedMedia = true;
              }
            }
          }

          if (!renderedMedia) {
            const evalTime = speedRampEval
              ? clip.startSec + speedRampEval.remappedLocalSec
              : clip.reversed
                ? Math.max(0, clip.durationSec - rawLocal) * speedMul
                : timeSec * speedMul;
            let okGpu = false;
            if (this.preferWebGpu && this.webgpuRenderer.isAvailable && clip.customWgsl) {
              okGpu = this.webgpuRenderer.renderToContext(
                drawCtx,
                width,
                height,
                evalTime,
                { speed, intensity, beat: beatReactive ? audioState.beatPulse : 0, hue },
                clip.customWgsl,
              );
              if (okGpu) backend = 'webgpu';
            }

            if (!okGpu) {
              // Sticky DRS with 600ms hysteresis caps gl.canvas <= renderW x renderH during live playback
              const maxShaderW = Math.min(width, Math.round((isPlaying ? 1280 : 1920) * drsScale));
              const maxShaderH = Math.min(height, Math.round((isPlaying ? 720 : 1080) * drsScale));
              const okGl = this.shaderRenderer.renderToContext(
                drawCtx,
                width,
                height,
                clip.preset ?? 'obsidian_void',
                evalTime,
                {
                  speed,
                  intensity,
                  beat: beatReactive ? audioState.beatPulse : 0,
                  hue,
                  localTime: localTimeSec,
                  duration: clip.durationSec,
                  progress: Math.max(0, Math.min(1, rawLocal / Math.max(0.05, clip.durationSec))),
                },
                clip.customGlsl,
                maxShaderW,
                maxShaderH,
              );
              if (okGl && backend !== 'webgpu') {
                backend = this.preferWebGpu && this.webgpuRenderer.isAvailable ? 'webgpu' : 'webgl2';
              }
            }
          }

          if (useChroma && drawCtx !== ctx && clip.chromaKey) {
            this.applyChromaKeyToBuffer(drawCtx, width, height, clip.chromaKey.colorHex, clip.chromaKey.similarity);
            ctx.drawImage(this.chromaBuffer, 0, 0);
          }
          ctx.restore();
        }

        // Pass 2: 3D Scene Stage
        if (clip.kind === 'scene3d') {
          ctx.save();
          ctx.globalCompositeOperation = blendOp;
          const sx3d = width / project.project.width;
          const sy3d = height / project.project.height;
          renderScene3DPass(
            ctx,
            width,
            height,
            clip,
            localTimeSec,
            scaleVal,
            opacityVal,
            audioState.beatPulse,
            xVal * sx3d,
            yVal * sy3d,
          );
          ctx.restore();
        }

        // Pass 3: 2D Motion Graphics & Typography Registry
        if (clip.kind === 'template' && clip.templateId) {
          ctx.save();
          ctx.globalCompositeOperation = blendOp;
          ctx.globalAlpha = Math.max(0, Math.min(1, opacityVal));
          applyCropPath(ctx);
          const sx = width / project.project.width;
          const sy = height / project.project.height;
          ctx.translate(width / 2 + xVal * sx, height / 2 + yVal * sy);
          ctx.rotate((rotVal * Math.PI) / 180);
          ctx.scale(scaleVal, scaleVal);
          ctx.translate(-width / 2, -height / 2);

          renderMotionTemplate(ctx, clip.templateId, clip.props ?? {}, {
            width,
            height,
            aspect,
            localTimeSec,
            durationSec: clip.durationSec,
            beatPulse: audioState.beatPulse,
            bassEnergy: audioState.bassEnergy,
            isPlaying,
          });
          ctx.restore();
        }

        if (clip.effects && clip.effects.length > 0) {
          this.applyClipEffects(ctx, width, height, clip, localTimeSec, isPlaying);
        }
      }
    }

    return { backend, activeClips };
  }

  private applyChromaKeyToBuffer(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    colorHex: string,
    similarity: number,
  ): void {
    const clean = colorHex.replace('#', '');
    const keyR = parseInt(clean.slice(0, 2), 16) || 0;
    const keyG = parseInt(clean.slice(2, 4), 16) || 208;
    const keyB = parseInt(clean.slice(4, 6), 16) || 72;
    const thresh = Math.max(12, similarity * 255);
    const feather = thresh * 0.35;

    const img = ctx.getImageData(0, 0, width, height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const dr = d[i] - keyR;
      const dg = d[i + 1] - keyG;
      const db = d[i + 2] - keyB;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist < thresh) {
        d[i + 3] = 0;
      } else if (dist < thresh + feather) {
        const factor = (dist - thresh) / feather;
        d[i + 3] = Math.round(d[i + 3] * factor);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  private applyClipEffects(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    clip: Clip,
    localTimeSec: number,
    isPlaying = false,
  ): void {
    for (const fx of clip.effects ?? []) {
      if (!fx.enabled || fx.intensity <= 0) continue;

      if (fx.type === 'chromatic_glitch') {
        let activePulse = 0.25;
        if (fx.triggerSecs && fx.triggerSecs.length > 0) {
          activePulse = 0;
          for (const trig of fx.triggerSecs) {
            const d = Math.abs(localTimeSec - trig);
            if (d < 0.24) {
              activePulse = Math.max(activePulse, 1 - d / 0.24);
            }
          }
        }
        if (activePulse > 0.05) {
          const shift = Math.round((fx.intensity * 0.8 + 4) * activePulse);
          if (this.glitchBuffer.width !== width || this.glitchBuffer.height !== height) {
            this.glitchBuffer.width = width;
            this.glitchBuffer.height = height;
          }
          const gCtx = this.glitchBuffer.getContext('2d');
          if (gCtx) {
            gCtx.clearRect(0, 0, width, height);
            gCtx.drawImage(ctx.canvas, 0, 0);
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            ctx.globalAlpha = 0.24 * activePulse;
            ctx.drawImage(this.glitchBuffer, -shift, 0);
            ctx.drawImage(this.glitchBuffer, shift, 0);
            ctx.restore();
          }
        }
      } else if (fx.type === 'crt_phosphor') {
        ctx.save();
        ctx.fillStyle = `rgba(0, 0, 0, ${0.18 * fx.intensity})`;
        for (let y = 0; y < height; y += 4) {
          ctx.fillRect(0, y, width, 1);
        }
        ctx.restore();
      } else if (fx.type === 'optical_bloom') {
        // Ultra-fast GPU mipmap-pyramid bloom (hardware bilinear 'low' — zero CPU Lanczos/ctx.filter stall!)
        const threshold = typeof fx.threshold === 'number' ? Math.max(0, Math.min(0.95, fx.threshold)) : 0.35;
        const thScale = 1.0 - threshold * 0.45;
        if (isPlaying) {
          const w1 = Math.max(64, Math.round(width / 10));
          const h1 = Math.max(36, Math.round(height / 10));
          if (this.bloomBuffer.width !== w1 || this.bloomBuffer.height !== h1) {
            this.bloomBuffer.width = w1;
            this.bloomBuffer.height = h1;
          }
          const bCtx = this.bloomBuffer.getContext('2d');
          if (bCtx) {
            bCtx.imageSmoothingEnabled = true;
            bCtx.imageSmoothingQuality = 'low';
            bCtx.clearRect(0, 0, w1, h1);
            bCtx.drawImage(ctx.canvas, 0, 0, w1, h1);

            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'low';
            ctx.globalAlpha = Math.min(0.38, fx.intensity * 0.36 * thScale);
            ctx.drawImage(this.bloomBuffer, 0, 0, width, height);
            ctx.restore();
          }
        } else {
          const w1 = Math.max(96, Math.round(width / 8));
          const h1 = Math.max(54, Math.round(height / 8));
          const w2 = Math.max(48, Math.round(width / 16));
          const h2 = Math.max(27, Math.round(height / 16));
          if (this.bloomBuffer.width !== w1 || this.bloomBuffer.height !== h1) {
            this.bloomBuffer.width = w1;
            this.bloomBuffer.height = h1;
          }
          if (this.bloomBuffer2.width !== w2 || this.bloomBuffer2.height !== h2) {
            this.bloomBuffer2.width = w2;
            this.bloomBuffer2.height = h2;
          }
          const bCtx = this.bloomBuffer.getContext('2d');
          const bCtx2 = this.bloomBuffer2.getContext('2d');
          if (bCtx && bCtx2) {
            bCtx.imageSmoothingEnabled = true;
            bCtx.imageSmoothingQuality = 'low';
            bCtx.clearRect(0, 0, w1, h1);
            bCtx.drawImage(ctx.canvas, 0, 0, w1, h1);
            bCtx2.imageSmoothingEnabled = true;
            bCtx2.imageSmoothingQuality = 'low';
            bCtx2.clearRect(0, 0, w2, h2);
            bCtx2.drawImage(this.bloomBuffer, 0, 0, w2, h2);

            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'low';
            ctx.globalAlpha = Math.min(0.36, fx.intensity * 0.32 * thScale);
            ctx.drawImage(this.bloomBuffer, 0, 0, width, height);
            ctx.globalAlpha = Math.min(0.24, fx.intensity * 0.22 * thScale);
            ctx.drawImage(this.bloomBuffer2, 0, 0, width, height);
            ctx.restore();
          }
        }
      } else if (fx.type === 'dual_kawase_blur') {
        // Fast multi-step hardware bilinear Kawase approximation (zero CPU Lanczos/ctx.filter stall!)
        const div = Math.max(3, Math.min(18, Math.round(2 + fx.intensity * 1.4)));
        const bw = Math.max(48, Math.round(width / div));
        const bh = Math.max(27, Math.round(height / div));
        if (this.blurBuffer.width !== bw || this.blurBuffer.height !== bh) {
          this.blurBuffer.width = bw;
          this.blurBuffer.height = bh;
        }
        const blCtx = this.blurBuffer.getContext('2d');
        if (blCtx) {
          blCtx.clearRect(0, 0, bw, bh);
          blCtx.imageSmoothingEnabled = true;
          blCtx.imageSmoothingQuality = 'low';
          blCtx.drawImage(ctx.canvas, 0, 0, bw, bh);
          ctx.save();
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'low';
          ctx.drawImage(this.blurBuffer, 0, 0, width, height);
          ctx.restore();
        }
      } else if (fx.type === 'bayer_dither') {
        // Subtle 4x4 ordered Bayer matrix anti-banding finish
        const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
        const strength = Math.min(0.18, fx.intensity * 0.035);
        const pw = 4;
        const img = ctx.getImageData(0, 0, width, height);
        const d = img.data;
        const amp = strength * 255;
        for (let y = 0; y < height; y++) {
          const row = (y & 3) * pw;
          const base = y * width * 4;
          for (let x = 0; x < width; x++) {
            const m = (bayer[row + (x & 3)] / 15 - 0.5) * amp;
            const i = base + x * 4;
            d[i] = Math.max(0, Math.min(255, d[i] + m));
            d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + m));
            d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + m));
          }
        }
        ctx.putImageData(img, 0, 0);
      } else if (fx.type === 'film_grain') {
        this.drawZeroMeanGrain(ctx, width, height, localTimeSec, fx.intensity, isPlaying);
      }
    }
  }

  private drawZeroMeanGrain(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSec: number,
    intensity: number,
    isPlaying: boolean,
  ): void {
    if (intensity <= 0.001) return;
    if (isPlaying) {
      if (!this.grainPatternFastCanvas) {
        const fc = document.createElement('canvas');
        fc.width = 256;
        fc.height = 256;
        const fctx = fc.getContext('2d');
        if (fctx) {
          const img = fctx.createImageData(256, 256);
          const d = img.data;
          let seed = 13379;
          for (let i = 0; i < d.length; i += 4) {
            seed = (seed * 16807) % 2147483647;
            const r1 = (seed & 0xffff) / 65535;
            seed = (seed * 16807) % 2147483647;
            const r2 = (seed & 0xffff) / 65535;
            // Triangular PDF zero-mean noise in [-1, +1]
            const tri = r1 + r2 - 1.0;
            const bright = tri >= 0;
            d[i] = bright ? 255 : 0;
            d[i + 1] = bright ? 255 : 0;
            d[i + 2] = bright ? 255 : 0;
            d[i + 3] = Math.round(Math.abs(tri) * 28);
          }
          fctx.putImageData(img, 0, 0);
        }
        this.grainPatternFastCanvas = fc;
        this.grainPatternFast = null;
      }
      if (!this.grainPatternFast || this.grainPatternFastCtx !== ctx) {
        this.grainPatternFast = ctx.createPattern(this.grainPatternFastCanvas, 'repeat');
        this.grainPatternFastCtx = ctx;
      }
      if (this.grainPatternFast) {
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(0.24, intensity * 0.34);
        const ox = Math.floor((Math.sin(timeSec * 41.3) * 0.5 + 0.5) * 256);
        const oy = Math.floor((Math.cos(timeSec * 29.7) * 0.5 + 0.5) * 256);
        ctx.translate(-ox, -oy);
        ctx.fillStyle = this.grainPatternFast;
        ctx.fillRect(ox, oy, width, height);
        ctx.restore();
      }
    } else {
      if (!this.grainPatternCanvas) {
        const gc = document.createElement('canvas');
        gc.width = 256;
        gc.height = 256;
        const gctx = gc.getContext('2d');
        if (gctx) {
          const img = gctx.createImageData(256, 256);
          const d = img.data;
          let seed = 13379;
          // Pre-compute zero-mean triangular PDF anti-banding luminance noise centered strictly at 128
          let sum = 0;
          const samples = new Int16Array(256 * 256);
          for (let p = 0; p < samples.length; p++) {
            seed = (seed * 16807) % 2147483647;
            const r1 = (seed & 0xffff) / 65535;
            seed = (seed * 16807) % 2147483647;
            const r2 = (seed & 0xffff) / 65535;
            const delta = Math.round((r1 + r2 - 1.0) * 124);
            samples[p] = delta;
            sum += delta;
          }
          const meanBias = Math.round(sum / samples.length);
          for (let p = 0; p < samples.length; p++) {
            const v = Math.max(1, Math.min(255, 128 + samples[p] - meanBias));
            const i = p * 4;
            d[i] = v;
            d[i + 1] = v;
            d[i + 2] = v;
            d[i + 3] = 255;
          }
          gctx.putImageData(img, 0, 0);
        }
        this.grainPatternCanvas = gc;
        this.grainPattern = null;
      }
      if (!this.grainPattern || this.grainPatternCtx !== ctx) {
        this.grainPattern = ctx.createPattern(this.grainPatternCanvas, 'repeat');
        this.grainPatternCtx = ctx;
      }
      if (this.grainPattern) {
        ctx.save();
        // 'overlay' with exact mean 128 keeps pure black at (0,0,0) and adds triangular anti-banding finish
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = Math.min(0.14, intensity * 0.2);
        const ox = Math.floor((Math.sin(timeSec * 41.3) * 0.5 + 0.5) * 256);
        const oy = Math.floor((Math.cos(timeSec * 29.7) * 0.5 + 0.5) * 256);
        ctx.translate(-ox, -oy);
        ctx.fillStyle = this.grainPattern;
        ctx.fillRect(ox, oy, width, height);
        ctx.restore();
      }
    }
  }

  private applyPostFxAndColorGrade(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    project: StarEditProject,
    timeSec: number,
    _beatPulse: number,
    useDomColorFilter = false,
    isPlaying = false,
  ): void {
    const grade = project.masterGrade;

    const brightness = Math.max(0.2, 1 + grade.exposure * 0.45);
    const contrast = Math.max(0.4, grade.contrast);
    const saturate = Math.max(0, grade.saturation);
    if (
      !useDomColorFilter &&
      (Math.abs(brightness - 1) > 0.01 ||
        Math.abs(contrast - 1) > 0.01 ||
        Math.abs(saturate - 1) > 0.01)
    ) {
      ctx.save();
      ctx.filter = `brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${saturate.toFixed(3)})`;
      ctx.drawImage(ctx.canvas, 0, 0);
      ctx.filter = 'none';
      ctx.restore();
    }

    const temp = typeof grade.temperature === 'number' ? grade.temperature : 0;
    if (Math.abs(temp) > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = isPlaying ? 'source-over' : 'soft-light';
      const tempAlpha = isPlaying
        ? Math.min(0.14, Math.abs(temp) * 0.12)
        : Math.min(0.32, Math.abs(temp) * 0.28);
      ctx.fillStyle =
        temp > 0
          ? `rgba(255, 198, 138, ${tempAlpha})`
          : `rgba(148, 198, 255, ${tempAlpha})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    const rBias = (grade.lift.r * 0.4 + grade.gamma.r * 0.5 + grade.gain.r * 0.6) * 90;
    const gBias = (grade.lift.g * 0.4 + grade.gamma.g * 0.5 + grade.gain.g * 0.6) * 90;
    const bBias = (grade.lift.b * 0.4 + grade.gamma.b * 0.5 + grade.gain.b * 0.6) * 90;
    if (Math.abs(rBias) + Math.abs(gBias) + Math.abs(bBias) > 1.5) {
      ctx.save();
      ctx.globalCompositeOperation = isPlaying ? 'source-over' : 'soft-light';
      ctx.fillStyle = `rgba(${Math.round(128 + rBias)}, ${Math.round(128 + gBias)}, ${Math.round(128 + bBias)}, ${isPlaying ? 0.14 : 0.35})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // Pass 5b: Real-time 256-entry RGB & Luma Tone Curves LUT
    if (grade.curves) {
      applyToneCurvesToCanvas(ctx, width, height, grade.curves);
    }

    // Real trilinear 3D .cube LUT grading (supports built-in cinema LUTs + embedded/external .cube assets)
    if (grade.lutAssetId) {
      const builtIn = getBuiltInLut(grade.lutAssetId);
      if (builtIn) {
        // Skip CPU getImageData readback during live playback to preserve 60+ fps in Zen/Firefox
        if (!isPlaying) {
          applyLut3DToCanvas(ctx, width, height, builtIn, 0.85);
        }
      } else {
        const asset = project.assets.find((a) => a.id === grade.lutAssetId && a.type === 'lut3d');
        let lutText: string | null = asset?.lutData ?? null;
        if (!lutText && asset?.path) {
          const lutUrl = resolvePlayableMediaUrl(asset.path, project.project.id);
          if (lutUrl) {
            const cached = this.externalLutCache.get(lutUrl);
            if (cached && cached !== 'loading' && cached !== 'error') {
              lutText = cached;
            } else if (!cached && typeof fetch === 'function') {
              this.externalLutCache.set(lutUrl, 'loading');
              fetch(lutUrl)
                .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`))))
                .then((text) => {
                  this.externalLutCache.set(lutUrl, text);
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('staredit:media-loaded'));
                  }
                })
                .catch(() => {
                  this.externalLutCache.set(lutUrl, 'error');
                });
            }
          }
        }
        // Apply exact 33-pt .cube LUT when paused/inspect/export; gracefully skip while loading/error
        if (asset && lutText && !isPlaying) {
          try {
            const parsed = getOrParseLut(asset.id, lutText);
            applyLut3DToCanvas(ctx, width, height, parsed, 0.88);
          } catch {
            // Skip gracefully on invalid .cube syntax rather than falling back to unrelated LUT
          }
        }
      }
    }

    if (grade.vignette > 0.01) {
      const vigAlpha = Math.min(0.88, grade.vignette * 1.15);
      const key = `${width}x${height}x${vigAlpha.toFixed(2)}`;
      if (this.vignetteKey !== key) {
        this.vignetteKey = key;
        this.vignetteCanvas.width = width;
        this.vignetteCanvas.height = height;
        const vCtx = this.vignetteCanvas.getContext('2d');
        if (vCtx) {
          vCtx.clearRect(0, 0, width, height);
          const vig = vCtx.createRadialGradient(
            width * 0.5,
            height * 0.5,
            Math.min(width, height) * 0.32,
            width * 0.5,
            height * 0.5,
            Math.hypot(width, height) * 0.56,
          );
          vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
          vig.addColorStop(1, `rgba(2, 4, 10, ${vigAlpha})`);
          vCtx.fillStyle = vig;
          vCtx.fillRect(0, 0, width, height);
        }
      }
      ctx.drawImage(this.vignetteCanvas, 0, 0);
    }

    // Final-pass zero-mean triangular anti-banding dither & film grain (mean strictly 128 — never lifts blacks!)
    if (width >= 640) {
      this.drawZeroMeanGrain(ctx, width, height, timeSec, isPlaying ? 0.12 : 0.2, isPlaying);
    }
  }

  private drawSafeZoneOverlay(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    project: StarEditProject,
  ): void {
    const aspect = inferAspectRatio(project.project.width, project.project.height);
    const safe = SAFE_ZONE_INSETS[aspect];
    const x = width * safe.left;
    const y = height * safe.top;
    const w = width * (1 - safe.left - safe.right);
    const h = height * (1 - safe.top - safe.bottom);

    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x, y, w, h);

    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(width / 2 - 12, height / 2);
    ctx.lineTo(width / 2 + 12, height / 2);
    ctx.moveTo(width / 2, height / 2 - 12);
    ctx.lineTo(width / 2, height / 2 + 12);
    ctx.stroke();

    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(34, 211, 238, 0.85)';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`SAFE TITLE (${aspect})`, x + 4, Math.max(12, y - 4));
    ctx.restore();
  }

  async inspectFrames(project: StarEditProject, timestampsSec: number[]): Promise<InspectedFrame[]> {
    const results: InspectedFrame[] = [];
    for (const rawT of timestampsSec) {
      const timeSec = Math.max(0, Math.min(project.project.durationSec - 0.01, rawT));
      const metrics = this.renderFrame(project, timeSec, {
        quality: 'thumbnail',
        showSafeZones: false,
        targetCanvas: this.offscreenCanvas,
      });
      results.push({
        timeSec: Number(timeSec.toFixed(2)),
        frame: metrics.quantizedFrame,
        label: `t=${timeSec.toFixed(2)}s (f${metrics.quantizedFrame})`,
        dataUrl: this.offscreenCanvas.toDataURL('image/png'),
      });
    }
    return results;
  }

  async renderContactSheet(
    project: StarEditProject,
    cols = 3,
    rows = 3,
    options: ContactSheetOptions = {},
  ): Promise<ContactSheetResult> {
    const safeCols = Math.max(1, Math.min(5, cols));
    const safeRows = Math.max(1, Math.min(5, rows));
    const totalCells = safeCols * safeRows;

    const { samples, rangeLabel, activeMode } = computeContactSheetTimestamps(
      project,
      totalCells,
      options,
    );
    const includeHeader = options.includeHeader !== false;
    const showSafeZones = options.showSafeZones !== false;
    const themeTone = options.themeTone ?? 'dark';
    const isLight = themeTone === 'light';

    const aspect = project.project.width / Math.max(1, project.project.height);
    const cellW = 360;
    const cellH = Math.round(cellW / Math.max(0.45, Math.min(2.4, aspect)));
    const pad = 12;
    const labelH = 28;
    const headerH = includeHeader ? 54 : 0;

    const sheetCanvas = document.createElement('canvas');
    sheetCanvas.width = safeCols * cellW + (safeCols + 1) * pad;
    sheetCanvas.height = headerH + safeRows * (cellH + labelH) + (safeRows + 1) * pad;
    const sCtx = sheetCanvas.getContext('2d')!;

    // Sheet surface background
    sCtx.fillStyle = isLight ? '#F1F5F9' : '#090B10';
    sCtx.fillRect(0, 0, sheetCanvas.width, sheetCanvas.height);

    // Top Studio Slate Header
    if (includeHeader) {
      const meta = buildContactSheetHeaderMeta(project, rangeLabel, safeCols, safeRows);
      sCtx.fillStyle = isLight ? '#FFFFFF' : '#0E1422';
      sCtx.fillRect(0, 0, sheetCanvas.width, headerH);
      sCtx.fillStyle = isLight ? '#CBD5E1' : '#1E293B';
      sCtx.fillRect(0, headerH - 1, sheetCanvas.width, 1);

      // Left title + range subtitle
      sCtx.font = '700 15px "Space Grotesk", "Inter", sans-serif';
      sCtx.fillStyle = isLight ? '#0F172A' : '#F8FAFC';
      sCtx.fillText(meta.title, pad, 24, sheetCanvas.width * 0.55);

      sCtx.font = '500 11px "JetBrains Mono", monospace';
      sCtx.fillStyle = isLight ? '#475569' : '#94A3B8';
      sCtx.fillText(meta.rangeLine, pad, 42, sheetCanvas.width * 0.58);

      // Right spec line
      sCtx.textAlign = 'right';
      sCtx.font = '600 11px "JetBrains Mono", monospace';
      sCtx.fillStyle = isLight ? '#0284C7' : '#38BDF8';
      sCtx.fillText(meta.specLine, sheetCanvas.width - pad, 24);

      sCtx.font = '500 10px "JetBrains Mono", monospace';
      sCtx.fillStyle = isLight ? '#64748B' : '#64748B';
      sCtx.fillText(
        `SAFE ZONES ${showSafeZones ? 'ON' : 'OFF'} · REC.709 QA`,
        sheetCanvas.width - pad,
        42,
      );
      sCtx.textAlign = 'left';
    }

    // Compact probe canvas for fast deterministic Rec.709 IRE telemetry per cell
    const probeW = 96;
    const probeH = Math.max(36, Math.round(probeW / Math.max(0.45, Math.min(2.4, aspect))));
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = probeW;
    probeCanvas.height = probeH;
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });

    const frames: ContactSheetFrame[] = [];
    const primary = findPrimaryVisualTrack(project);

    for (let i = 0; i < totalCells; i++) {
      const sample = samples[i];
      const timeSec = sample.timeSec;
      const metrics = this.renderFrame(project, timeSec, {
        quality: 'thumbnail',
        showSafeZones,
        targetCanvas: this.offscreenCanvas,
      });

      let exposure;
      if (probeCtx && this.offscreenCanvas.width > 0 && this.offscreenCanvas.height > 0) {
        try {
          probeCtx.drawImage(this.offscreenCanvas, 0, 0, probeW, probeH);
          const img = probeCtx.getImageData(0, 0, probeW, probeH);
          exposure = analyzeFrameExposure(img.data);
        } catch {
          exposure = undefined;
        }
      }

      const c = i % safeCols;
      const r = Math.floor(i / safeCols);
      const x = pad + c * (cellW + pad);
      const y = headerH + pad + r * (cellH + labelH + pad);

      sCtx.drawImage(this.offscreenCanvas, x, y, cellW, cellH);
      sCtx.strokeStyle = isLight ? '#CBD5E1' : '#1E293B';
      sCtx.lineWidth = 1;
      sCtx.strokeRect(x, y, cellW, cellH);

      // Subtle frame index (bottom-left, clears SAFE TITLE guide) & IRE telemetry badge (top-right)
      sCtx.fillStyle = 'rgba(9, 11, 16, 0.76)';
      sCtx.fillRect(x + 6, y + cellH - 24, 34, 18);
      sCtx.font = '700 10px "JetBrains Mono", monospace';
      sCtx.fillStyle = '#F8FAFC';
      sCtx.fillText(`#${i + 1}`, x + 12, y + cellH - 12);

      if (exposure) {
        const statusColor =
          exposure.status === 'clipped'
            ? '#EF4444'
            : exposure.status === 'hot'
              ? '#F59E0B'
              : exposure.status === 'dark'
                ? '#818CF8'
                : '#10B981';
        const badgeText = `${Math.round(exposure.peakIre)} IRE`;
        sCtx.fillStyle = 'rgba(9, 11, 16, 0.78)';
        sCtx.fillRect(x + cellW - 64, y + 6, 58, 18);
        sCtx.fillStyle = statusColor;
        sCtx.fillRect(x + cellW - 64, y + 6, 3, 18);
        sCtx.font = '600 10px "JetBrains Mono", monospace';
        sCtx.fillStyle = '#F1F5F9';
        sCtx.fillText(badgeText, x + cellW - 56, y + 18, 48);
      }

      // Label footer bar
      sCtx.fillStyle = isLight ? '#E2E8F0' : '#0F1522';
      sCtx.fillRect(x, y + cellH, cellW, labelH);

      const activeScene = primary?.clips.find(
        (cl) => timeSec >= cl.startSec && timeSec < cl.startSec + cl.durationSec,
      );
      const sceneTitle = sample.sourceHint || activeScene?.name || 'Scene';
      const label = `${sceneTitle} · ${timeSec.toFixed(2)}s (f${metrics.quantizedFrame})`;
      sCtx.font = '500 11px "JetBrains Mono", monospace';
      sCtx.fillStyle = isLight ? '#0F172A' : '#E2E8F0';
      sCtx.fillText(label, x + 8, y + cellH + 18, cellW - 16);

      frames.push({
        timeSec,
        frame: metrics.quantizedFrame,
        label,
        ...(sample.sourceHint ? { sourceHint: sample.sourceHint } : {}),
        ...(exposure ? { exposure } : {}),
      });
    }

    return {
      cols: safeCols,
      rows: safeRows,
      width: sheetCanvas.width,
      height: sheetCanvas.height,
      dataUrl: sheetCanvas.toDataURL('image/png'),
      mode: activeMode,
      rangeLabel,
      themeTone,
      frames,
    };
  }

  async exportVideo(project: StarEditProject, options: ExportVideoOptions): Promise<ExportVideoResult> {
    const fps = options.fps ?? project.project.fps;
    const width = options.width ?? project.project.width;
    const height = options.height ?? project.project.height;
    const slug = project.project.id.replace(/[^a-zA-Z0-9_-]/g, '_');

    const ffmpegCommand =
      `ffmpeg -y -f rawvideo -pix_fmt rgba -s ${width}x${height} -r ${fps} -i pipe:0 ` +
      `-c:v h264_nvenc -preset p4 -rc vbr -cq 19 -pix_fmt yuv420p ` +
      `-af "loudnorm=I=${project.audioMaster.targetLufs}:TP=${project.audioMaster.truePeakDb}" ` +
      `${slug}_${width}x${height}_${fps}fps.mp4`;

    if (options.format === 'staredit-json') {
      const textContent = JSON.stringify(project, null, 2);
      return {
        ok: true,
        filename: `${slug}.staredit.json`,
        mimeType: 'application/json',
        blob: new Blob([textContent], { type: 'application/json' }),
        textContent,
        ffmpegCommand,
      };
    }

    if (options.format === 'otio') {
      const textContent = JSON.stringify(exportToOtio(project), null, 2);
      return {
        ok: true,
        filename: `${slug}.otio`,
        mimeType: 'application/json',
        blob: new Blob([textContent], { type: 'application/json' }),
        textContent,
        ffmpegCommand,
      };
    }

    if (options.format === 'wav') {
      options.onProgress?.(0.15, 'Rendering multi-bus audio mixdown (BGM + Dialogue + SFX + EQ)...');
      const rangeStart =
        options.range && options.range.outSec > options.range.inSec
          ? Math.max(0, options.range.inSec)
          : 0;
      const rangeEnd =
        options.range && options.range.outSec > options.range.inSec
          ? Math.min(120, options.range.outSec)
          : Math.min(120, project.project.durationSec);
      const mixedBuffer = await this.audioEngine.renderMixedAudioBuffer(project, rangeEnd);
      if (!mixedBuffer) {
        return {
          ok: false,
          filename: `${slug}_master.wav`,
          mimeType: 'audio/wav',
          ffmpegCommand,
        };
      }
      const sr = mixedBuffer.sampleRate;
      const startSample = Math.max(0, Math.min(mixedBuffer.length - 1, Math.floor(rangeStart * sr)));
      const endSample = Math.max(startSample + 1, Math.min(mixedBuffer.length, Math.floor(rangeEnd * sr)));
      const channels: Float32Array[] = [];
      for (let ch = 0; ch < Math.min(2, mixedBuffer.numberOfChannels); ch++) {
        channels.push(mixedBuffer.getChannelData(ch).slice(startSample, endSample));
      }
      const wavBytes = encodeChannelsToWavBytes(channels, sr);
      const copyBuf = new Uint8Array(wavBytes.length);
      copyBuf.set(wavBytes);
      const suffix = options.range && options.range.outSec > options.range.inSec ? '_range' : '_master';
      options.onProgress?.(1, 'WAV mixdown complete.');
      return {
        ok: true,
        filename: `${slug}${suffix}.wav`,
        mimeType: 'audio/wav',
        blob: new Blob([copyBuf.buffer], { type: 'audio/wav' }),
        ffmpegCommand,
      };
    }

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = Math.min(1280, width);
    exportCanvas.height = Math.min(720, height);

    const rangeStart =
      options.range && options.range.outSec > options.range.inSec
        ? Math.max(0, options.range.inSec)
        : 0;
    const rawSpan =
      options.range && options.range.outSec > options.range.inSec
        ? options.range.outSec - rangeStart
        : project.project.durationSec;
    const exportDuration = Math.min(Math.max(0.2, rawSpan), 30.0);
    options.onProgress?.(0.02, 'Mixing BGM, vocal tracks & SFX...');

    let audioCtx: AudioContext | null = null;
    let audioSource: AudioBufferSourceNode | null = null;
    const videoStream = exportCanvas.captureStream(Math.min(fps, 24));
    const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

    try {
      const mixedBuffer = await this.audioEngine.renderMixedAudioBuffer(
        project,
        rangeStart + exportDuration,
      );
      if (mixedBuffer && typeof window !== 'undefined') {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          audioCtx = new AudioCtx();
          if (audioCtx.state === 'suspended') {
            await audioCtx.resume().catch(() => {});
          }
          const dest = audioCtx.createMediaStreamDestination();
          audioSource = audioCtx.createBufferSource();
          audioSource.buffer = mixedBuffer;
          audioSource.connect(dest);
          const audioTrack = dest.stream.getAudioTracks()[0];
          if (audioTrack) {
            combinedTracks.push(audioTrack);
          }
        }
      }
    } catch {
      // Fallback to video-only WebM if audio capture unsupported
    }

    const stream = new MediaStream(combinedTracks);
    const hasAudio = combinedTracks.length > 1;
    const mimeType = hasAudio && MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 6_000_000,
      audioBitsPerSecond: hasAudio ? 160_000 : undefined,
    });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        if (audioSource) {
          try {
            audioSource.stop();
          } catch {
            // Ignore
          }
        }
        if (audioCtx) {
          audioCtx.close().catch(() => {});
        }
        resolve(new Blob(chunks, { type: mimeType }));
      };
    });

    const encodeFps = Math.min(fps, 24);
    const totalSteps = Math.max(1, Math.round(exportDuration * encodeFps));
    const startedAtMs = performance.now();
    recorder.start();
    if (audioSource && audioCtx) {
      audioSource.start(audioCtx.currentTime, rangeStart, exportDuration);
    }

    for (let i = 0; i < totalSteps; i++) {
      const t = rangeStart + (i / totalSteps) * exportDuration;
      this.renderFrame(project, t, {
        quality: 'preview',
        showSafeZones: false,
        targetCanvas: exportCanvas,
      });
      options.onProgress?.((i + 1) / totalSteps, `Encoding ${i + 1}/${totalSteps} (${t.toFixed(1)}s / ${(rangeStart + exportDuration).toFixed(0)}s)`);
      const targetElapsedMs = ((i + 1) / encodeFps) * 1000;
      const waitMs = Math.max(8, targetElapsedMs - (performance.now() - startedAtMs));
      await new Promise((r) => setTimeout(r, waitMs));
    }

    recorder.stop();
    const blob = await donePromise;
    return {
      ok: true,
      filename: `${slug}.webm`,
      mimeType,
      blob,
      ffmpegCommand,
    };
  }

  dispose(): void {
    this.webgpuRenderer.dispose();
    this.shaderRenderer.dispose();
    this.audioEngine.dispose();
    this.grainPattern = null;
    this.grainPatternCtx = null;
    this.grainPatternFast = null;
    this.grainPatternFastCtx = null;
    this.imageCache.clear();
    for (const vid of this.videoCache.values()) {
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch {
        // Ignore
      }
    }
    this.videoCache.clear();
  }
}
