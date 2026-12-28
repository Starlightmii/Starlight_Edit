import React, { useEffect, useMemo, useRef, useState } from 'react';
import { resolveBrowserAssetUrl } from '../utils/runtimeEnv';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Contrast,
  Copy,
  Frame,
  Maximize2,
  Minimize2,
  Move,
  Pause,
  Pipette,
  Play,
  Repeat,
  RotateCw,
  Rows2,
  SkipBack,
  SkipForward,
  Sparkles,
  SplitSquareHorizontal,
  SplitSquareVertical,
  SunMedium,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatTimecode,
  inferAspectRatio,
  quantizeSecondsToFrame,
  type Clip,
} from '../schema/projectSchema';
import { useEditorStore } from '../store/editorStore';
import { useSettingsStore } from '../store/settingsStore';
import { useWindowStore } from '../store/windowStore';
import {
  computeCanvasTransformDrag,
  type CanvasTransformValue,
  type ViewportZoomPreset,
} from '../engine/nleEditing';
import { EjectPanelIcon, SocialCropIcon, StoryboardStripIcon } from './StudioIcons';
import { VideoScopesPanel } from './VideoScopesPanel';
import {
  getStepChapterTarget,
  resolveActiveMarkerChapter,
} from '../utils/captionSync';
import {
  buildProjectStoryboardScenes,
  computeMonitorScrubTime,
  computeStoryboardSeekSec,
  resolveActiveStoryboardSceneId,
} from '../utils/sceneStoryboard';
import { computeStereoMeterLevels } from '../utils/audioMeters';
import {
  computeCropFrameRectPct,
  getSocialFramingPreset,
  nextSocialFramingMode,
  type SocialFramingMode,
} from '../utils/socialFraming';
import { buildUnGradedReferenceProject } from '../engine/aiEditingSkills';
import {
  deleteStoryboardScene,
  duplicateStoryboardScene,
  swapStoryboardScenes,
} from '../utils/storyboardOps';
import { buildPixelSample, type PixelColorSample } from '../utils/pixelSampler';
import { publishLiveTime } from '../utils/liveClock';
import { buildWipeClipPath } from '../utils/referenceStills';
import {
  computeLoopButtonMeta,
  computePlayInToOutTarget,
  computeWorkAreaOverlayGeometry,
} from '../utils/transportOps';
import { ExposureOverlayCanvas } from './ExposureOverlayCanvas';
import { MonitorEyedropperHud } from './MonitorEyedropperHud';

const ZOOM_OPTIONS: Array<{ value: ViewportZoomPreset; label: string }> = [
  { value: 'fit', label: 'Fit' },
  { value: '0.5', label: '50%' },
  { value: '0.75', label: '75%' },
  { value: '1', label: '100%' },
  { value: '1.5', label: '150%' },
];

const RATE_CYCLE = [0.5, 1, 1.5, 2];

export const PreviewViewport: React.FC<{ isFloating?: boolean }> = ({ isFloating = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const beforeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);

  const project = useEditorStore((s) => s.project);
  const engine = useEditorStore((s) => s.engine);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const playbackRate = useEditorStore((s) => s.playbackRate);
  const masterMuted = useEditorStore((s) => s.masterMuted);
  const showSafeZones = useEditorStore((s) => s.showSafeZones);
  const showScopesOverlay = useEditorStore((s) => s.showScopesOverlay);
  const exposureAssistMode = useEditorStore((s) => s.exposureAssistMode);
  const showCanvasTransform = useEditorStore((s) => s.showCanvasTransform);
  const lastRenderMetrics = useEditorStore((s) => s.lastRenderMetrics);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);

  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const stepFrames = useEditorStore((s) => s.stepFrames);
  const togglePlay = useEditorStore((s) => s.togglePlay);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setPlaybackRate = useEditorStore((s) => s.setPlaybackRate);
  const toggleMasterMute = useEditorStore((s) => s.toggleMasterMute);
  const toggleSafeZones = useEditorStore((s) => s.toggleSafeZones);
  const toggleScopesOverlay = useEditorStore((s) => s.toggleScopesOverlay);
  const cycleExposureAssistMode = useEditorStore((s) => s.cycleExposureAssistMode);
  const toggleCanvasTransform = useEditorStore((s) => s.toggleCanvasTransform);
  const updateClip = useEditorStore((s) => s.updateClip);
  const commitProject = useEditorStore((s) => s.commitProject);
  const setPreviewCanvasEl = useEditorStore((s) => s.setPreviewCanvasEl);
  const setLastRenderMetrics = useEditorStore((s) => s.setLastRenderMetrics);
  const referenceStills = useEditorStore((s) => s.referenceStills);
  const activeStillId = useEditorStore((s) => s.activeStillId);
  const stillWipeMode = useEditorStore((s) => s.stillWipeMode);
  const stillWipeSplitPct = useEditorStore((s) => s.stillWipeSplitPct);
  const setActiveStillId = useEditorStore((s) => s.setActiveStillId);
  const setStillWipeMode = useEditorStore((s) => s.setStillWipeMode);
  const setStillWipeSplitPct = useEditorStore((s) => s.setStillWipeSplitPct);
  const applyReferenceStillGrade = useEditorStore((s) => s.applyReferenceStillGrade);
  const workArea = useEditorStore((s) => s.workArea);
  const clearWorkArea = useEditorStore((s) => s.clearWorkArea);

  const activeReferenceStill = useMemo(
    () => referenceStills.find((s) => s.id === activeStillId) ?? null,
    [referenceStills, activeStillId],
  );

  const prefs = useSettingsStore((s) => s.prefs);
  const updatePrefs = useSettingsStore((s) => s.updatePrefs);
  const ejectPanel = useWindowStore((s) => s.ejectPanel);

  const [viewportZoom, setViewportZoom] = useState<ViewportZoomPreset>('fit');
  const [snapshotSaved, setSnapshotSaved] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSplitPct, setCompareSplitPct] = useState(50);
  const [socialFraming, setSocialFraming] = useState<SocialFramingMode>('off');
  const [storyboardOpen, setStoryboardOpen] = useState(false);
  const [storyboardNotice, setStoryboardNotice] = useState<string | null>(null);
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [eyedropperPinned, setEyedropperPinned] = useState(false);
  const [eyedropperNormPos, setEyedropperNormPos] = useState<{ x: number; y: number }>({
    x: 0.5,
    y: 0.5,
  });
  const [sampledColor, setSampledColor] = useState<PixelColorSample | null>(null);
  const eyedropperCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mediaTick, setMediaTick] = useState(0);
  const scrubBarRef = useRef<HTMLDivElement | null>(null);
  const scrubFillRef = useRef<HTMLDivElement | null>(null);
  const timecodeSpanRef = useRef<HTMLSpanElement | null>(null);
  const frameCounterSpanRef = useRef<HTMLSpanElement | null>(null);
  const compareModeRef = useRef<boolean>(false);
  compareModeRef.current = compareMode;
  const [dragGuides, setDragGuides] = useState<{
    active: boolean;
    snapCenterX: boolean;
    snapCenterY: boolean;
  }>({ active: false, snapCenterX: false, snapCenterY: false });

  const socialFramingPreset = useMemo(
    () => getSocialFramingPreset(socialFraming),
    [socialFraming],
  );
  const socialCropRect = useMemo(
    () =>
      computeCropFrameRectPct(
        project.project.width,
        project.project.height,
        socialFraming,
      ),
    [project.project.width, project.project.height, socialFraming],
  );

  useEffect(() => {
    if (!theaterMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTheaterMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [theaterMode]);

  useEffect(() => {
    const onMediaLoaded = () => setMediaTick((n) => n + 1);
    window.addEventListener('staredit:media-loaded', onMediaLoaded);
    return () => window.removeEventListener('staredit:media-loaded', onMediaLoaded);
  }, []);

  useEffect(() => {
    setPreviewCanvasEl(canvasRef.current);
    return () => setPreviewCanvasEl(null);
  }, [setPreviewCanvasEl]);

  const sampleCanvasAtNorm = React.useCallback(
    (normX: number, normY: number) => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0) return;
      const clampedX = Math.max(0, Math.min(1, normX));
      const clampedY = Math.max(0, Math.min(1, normY));
      const sx = Math.min(canvas.width - 1, Math.floor(clampedX * canvas.width));
      const sy = Math.min(canvas.height - 1, Math.floor(clampedY * canvas.height));

      if (!eyedropperCanvasRef.current) {
        eyedropperCanvasRef.current = document.createElement('canvas');
        eyedropperCanvasRef.current.width = 1;
        eyedropperCanvasRef.current.height = 1;
      }
      const pCtx = eyedropperCanvasRef.current.getContext('2d', { willReadFrequently: true });
      if (!pCtx) return;
      try {
        pCtx.clearRect(0, 0, 1, 1);
        pCtx.drawImage(canvas, sx, sy, 1, 1, 0, 0, 1, 1);
        const data = pCtx.getImageData(0, 0, 1, 1).data;
        const projX = Math.round(clampedX * project.project.width);
        const projY = Math.round(clampedY * project.project.height);
        setSampledColor(buildPixelSample(data[0], data[1], data[2], projX, projY));
        setEyedropperNormPos({ x: clampedX, y: clampedY });
      } catch {
        // Ignore readback errors if canvas is temporarily tainted or uninitialized
      }
    },
    [project.project.height, project.project.width],
  );

  // Sync Eyedropper event from Inspector Color tab & Escape dismissal
  useEffect(() => {
    const onToggleEyedropper = () => {
      setEyedropperActive((prev) => {
        const next = !prev;
        if (next) {
          setEyedropperPinned(false);
          requestAnimationFrame(() => sampleCanvasAtNorm(0.5, 0.5));
        }
        return next;
      });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && eyedropperActive) {
        setEyedropperActive(false);
        setEyedropperPinned(false);
      }
    };
    window.addEventListener('staredit:toggle-eyedropper', onToggleEyedropper);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('staredit:toggle-eyedropper', onToggleEyedropper);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [eyedropperActive, sampleCanvasAtNorm]);

  // Re-sample pinned coordinate whenever timeline frame or master color grade updates
  useEffect(() => {
    if (!eyedropperActive) return;
    const id = requestAnimationFrame(() => {
      sampleCanvasAtNorm(eyedropperNormPos.x, eyedropperNormPos.y);
    });
    return () => cancelAnimationFrame(id);
  }, [eyedropperActive, eyedropperNormPos.x, eyedropperNormPos.y, currentTimeSec, project, sampleCanvasAtNorm]);

  // Eagerly fetch & warm all project MP3 audio buffers AND pre-compile GLSL shaders before Play is clicked
  useEffect(() => {
    engine.preloadAudio?.(project);
    engine.preloadShaders?.(project);
  }, [engine, project]);

  const [liveFps, setLiveFps] = useState<number>(0);
  const rafSampleRef = useRef<{ frames: number; sinceMs: number }>({ frames: 0, sinceMs: 0 });
  const lastMetricsPushRef = useRef<number>(0);

  // Wall-clock anchored playback loop completely decoupled from React commits (60-144 fps in Zen/Firefox & Chrome)
  useEffect(() => {
    if (!isPlaying) {
      setLiveFps(0);
      rafSampleRef.current = { frames: 0, sinceMs: 0 };
      return;
    }
    let rafId = 0;
    const initialState = useEditorStore.getState();
    let anchorPerfMs = performance.now();
    let anchorTimeSec = initialState.currentTimeSec;
    let lastStoreWrittenTimeSec = initialState.currentTimeSec;
    let lastRenderedTimeSec = initialState.currentTimeSec;
    let lastStorePushMs = anchorPerfMs;
    let lastRate = initialState.playbackRate || 1;
    rafSampleRef.current = { frames: 0, sinceMs: anchorPerfMs };

    const updatePlayheadDom = (
      sec: number,
      proj: typeof initialState.project,
      tcFmt: 'smpte' | 'seconds' | 'frames',
    ) => {
      const frame = quantizeSecondsToFrame(sec, proj.project.fps);
      const total = quantizeSecondsToFrame(proj.project.durationSec, proj.project.fps);
      if (timecodeSpanRef.current) {
        timecodeSpanRef.current.textContent =
          tcFmt === 'seconds'
            ? `${sec.toFixed(2)}s`
            : tcFmt === 'frames'
              ? `f${frame}`
              : formatTimecode(sec, proj.project.fps);
      }
      if (frameCounterSpanRef.current) {
        frameCounterSpanRef.current.textContent = `f${frame}/${total}`;
      }
      if (scrubFillRef.current) {
        const pct = Math.min(100, (sec / Math.max(0.1, proj.project.durationSec)) * 100);
        scrubFillRef.current.style.width = `${pct}%`;
      }
    };

    const tick = (now: number) => {
      const state = useEditorStore.getState();
      const livePrefs = useSettingsStore.getState().prefs;
      const shouldLoop = livePrefs.loopPlayback;
      const rangeStart = state.workArea ? state.workArea.inSec : 0;
      const rangeEnd = state.workArea
        ? Math.min(state.project.project.durationSec, state.workArea.outSec)
        : state.project.project.durationSec;

      const rate = state.playbackRate || 1;
      // Re-anchor cleanly whenever the user manually scrubs, seeks, or changes J/K/L shuttle rate
      if (Math.abs(state.currentTimeSec - lastStoreWrittenTimeSec) > 0.08 || rate !== lastRate) {
        anchorTimeSec = state.currentTimeSec;
        lastStoreWrittenTimeSec = state.currentTimeSec;
        anchorPerfMs = now;
        lastRate = rate;
      }

      const elapsedSec = Math.max(0, (now - anchorPerfMs) / 1000);
      let nextTime = anchorTimeSec + elapsedSec * rate;

      if (rate > 0) {
        if (state.workArea && nextTime < rangeStart) {
          nextTime = rangeStart;
          anchorTimeSec = rangeStart;
          anchorPerfMs = now;
        }
        if (nextTime >= rangeEnd) {
          if (shouldLoop) {
            nextTime = rangeStart;
            anchorTimeSec = rangeStart;
            anchorPerfMs = now;
          } else {
            const endTime = Math.max(rangeStart, rangeEnd - 0.001);
            lastRenderedTimeSec = endTime;
            lastStoreWrittenTimeSec = endTime;
            updatePlayheadDom(endTime, state.project, livePrefs.timecodeFormat);
            publishLiveTime(endTime);
            state.setCurrentTimeSec(endTime);
            state.setIsPlaying(false);
            return;
          }
        }
      } else {
        // Reverse J-shuttle playback
        if (nextTime <= rangeStart) {
          if (shouldLoop) {
            nextTime = Math.max(rangeStart, rangeEnd - 0.05);
            anchorTimeSec = nextTime;
            anchorPerfMs = now;
          } else {
            lastRenderedTimeSec = rangeStart;
            lastStoreWrittenTimeSec = rangeStart;
            updatePlayheadDom(rangeStart, state.project, livePrefs.timecodeFormat);
            publishLiveTime(rangeStart);
            state.setCurrentTimeSec(rangeStart);
            state.setIsPlaying(false);
            return;
          }
        }
      }

      lastRenderedTimeSec = nextTime;
      const canvas = canvasRef.current;
      if (canvas) {
        const renderActionTitleZones = state.showSafeZones && livePrefs.safeZoneStyle === 'action-title';
        const quality =
          livePrefs.previewScale >= 1 ? 'full' : livePrefs.previewScale >= 0.75 ? 'preview' : 'thumbnail';
        const grade = state.project.masterGrade;
        const br = Math.max(0.2, 1 + grade.exposure * 0.45);
        const ct = Math.max(0.4, grade.contrast);
        const sat = Math.max(0, grade.saturation);
        const hasFilter =
          Math.abs(br - 1) > 0.01 || Math.abs(ct - 1) > 0.01 || Math.abs(sat - 1) > 0.01;
        canvas.style.filter = hasFilter
          ? `brightness(${br.toFixed(3)}) contrast(${ct.toFixed(3)}) saturate(${sat.toFixed(3)})`
          : 'none';

        const metrics = state.engine.renderFrame(state.project, nextTime, {
          quality,
          showSafeZones: renderActionTitleZones,
          targetCanvas: canvas,
          isPlaying: true,
          useDomColorFilter: true,
        });

        if (compareModeRef.current && beforeCanvasRef.current) {
          const rawRef = buildUnGradedReferenceProject(state.project);
          state.engine.renderFrame(rawRef, nextTime, {
            quality,
            showSafeZones: false,
            targetCanvas: beforeCanvasRef.current,
            isPlaying: true,
          });
        }

        // Count strictly completed renderFrame() iterations for honest live FPS telemetry
        const sample = rafSampleRef.current;
        sample.frames += 1;
        if (now - sample.sinceMs >= 500) {
          const measured = Math.round((sample.frames * 1000) / Math.max(1, now - sample.sinceMs));
          setLiveFps(Math.max(1, Math.min(240, measured)));
          sample.frames = 0;
          sample.sinceMs = now;
        }
        if (now - lastMetricsPushRef.current >= 240) {
          lastMetricsPushRef.current = now;
          setLastRenderMetrics(metrics);
        }
        updatePlayheadDom(nextTime, state.project, livePrefs.timecodeFormat);
      }

      publishLiveTime(nextTime);
      state.engine.syncAudioPlayback(
        state.project,
        nextTime,
        !state.masterMuted && rate > 0,
      );
      if (!state.masterMuted && rate > 0) {
        const audioClockSec = (
          state.engine as { getAudioClockSec?: () => number | null }
        ).getAudioClockSec?.();
        if (
          typeof audioClockSec === 'number' &&
          Number.isFinite(audioClockSec) &&
          audioClockSec >= rangeStart &&
          audioClockSec < rangeEnd
        ) {
          const drift = audioClockSec - nextTime;
          if (Math.abs(drift) > 0.045 && Math.abs(drift) < 0.35) {
            anchorTimeSec += drift * 0.25;
          }
        }
      }

      // Throttle Zustand store writes to ~4 Hz so TimelinePanel & Inspector never churn at 60 fps
      if (now - lastStorePushMs >= 240) {
        lastStorePushMs = now;
        lastStoreWrittenTimeSec = nextTime;
        state.setCurrentTimeSec(nextTime);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      const latestStoreSec = useEditorStore.getState().currentTimeSec;
      if (
        Math.abs(latestStoreSec - lastStoreWrittenTimeSec) <= 0.08 &&
        Math.abs(lastRenderedTimeSec - lastStoreWrittenTimeSec) > 0.001
      ) {
        publishLiveTime(lastRenderedTimeSec);
        useEditorStore.getState().setCurrentTimeSec(lastRenderedTimeSec);
      }
    };
  }, [isPlaying, setCurrentTimeSec, setIsPlaying, setLastRenderMetrics]);

  // Render exact deterministic frame when paused / scrubbing / project / settings change (tick() owns playback)
  useEffect(() => {
    if (isPlaying) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderActionTitleZones = showSafeZones && prefs.safeZoneStyle === 'action-title';
    const quality =
      prefs.previewScale >= 1 ? 'full' : prefs.previewScale >= 0.75 ? 'preview' : 'thumbnail';
    const grade = project.masterGrade;
    const br = Math.max(0.2, 1 + grade.exposure * 0.45);
    const ct = Math.max(0.4, grade.contrast);
    const sat = Math.max(0, grade.saturation);
    const hasFilter =
      Math.abs(br - 1) > 0.01 || Math.abs(ct - 1) > 0.01 || Math.abs(sat - 1) > 0.01;
    // GPU-composited CSS filter avoids full-frame CPU ctx.filter self-copy stalls in Zen/Firefox & Chrome
    canvas.style.filter = hasFilter
      ? `brightness(${br.toFixed(3)}) contrast(${ct.toFixed(3)}) saturate(${sat.toFixed(3)})`
      : 'none';

    const metrics = engine.renderFrame(project, currentTimeSec, {
      quality,
      showSafeZones: renderActionTitleZones,
      targetCanvas: canvas,
      isPlaying: false,
      useDomColorFilter: true,
    });
    lastMetricsPushRef.current = performance.now();
    setLastRenderMetrics(metrics);

    if (compareMode && beforeCanvasRef.current) {
      const rawRef = buildUnGradedReferenceProject(project);
      engine.renderFrame(rawRef, currentTimeSec, {
        quality,
        showSafeZones: false,
        targetCanvas: beforeCanvasRef.current,
        isPlaying: false,
      });
    }
  }, [
    engine,
    project,
    currentTimeSec,
    isPlaying,
    showSafeZones,
    compareMode,
    prefs.safeZoneStyle,
    prefs.previewScale,
    setLastRenderMetrics,
    mediaTick,
  ]);

  // Find selected visual clip for Direct On-Canvas Transform Gizmo
  const selectedVisualClip: Clip | null = useMemo(() => {
    if (!selectedClipId) return null;
    for (const track of project.tracks) {
      const found = track.clips.find((c) => c.id === selectedClipId);
      if (found && found.kind !== 'audio') {
        return found;
      }
    }
    return null;
  }, [project.tracks, selectedClipId]);

  const clipIsVisibleAtPlayhead = useMemo(() => {
    if (!selectedVisualClip) return false;
    return (
      currentTimeSec >= selectedVisualClip.startSec - 0.02 &&
      currentTimeSec <= selectedVisualClip.startSec + selectedVisualClip.durationSec + 0.02
    );
  }, [selectedVisualClip, currentTimeSec]);

  const activeTransform: CanvasTransformValue = useMemo(() => {
    const t = selectedVisualClip?.transform;
    return {
      x: t?.x ?? 0,
      y: t?.y ?? 0,
      scale: t?.scale ?? 1,
      rotationDeg: t?.rotationDeg ?? 0,
      opacity: t?.opacity ?? 1,
    };
  }, [selectedVisualClip]);

  const startCanvasGizmoDrag = (
    e: React.PointerEvent,
    mode: 'move' | 'scale' | 'rotate',
    corner?: 'nw' | 'ne' | 'sw' | 'se',
  ) => {
    if (!selectedVisualClip || !stageBoxRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    const boxRect = stageBoxRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig: CanvasTransformValue = { ...activeTransform };

    const centerClientX =
      boxRect.left + boxRect.width * (0.5 + orig.x / Math.max(1, project.project.width));
    const centerClientY =
      boxRect.top + boxRect.height * (0.5 + orig.y / Math.max(1, project.project.height));

    setDragGuides({ active: true, snapCenterX: false, snapCenterY: false });

    const onMove = (ev: PointerEvent) => {
      const result = computeCanvasTransformDrag(orig, {
        mode,
        deltaClientX: ev.clientX - startX,
        deltaClientY: ev.clientY - startY,
        displayWidth: boxRect.width,
        displayHeight: boxRect.height,
        projectWidth: project.project.width,
        projectHeight: project.project.height,
        corner,
        centerClientX,
        centerClientY,
        pointerClientX: ev.clientX,
        pointerClientY: ev.clientY,
        snapToCenter: !ev.altKey,
      });

      setDragGuides({
        active: true,
        snapCenterX: result.snapCenterX,
        snapCenterY: result.snapCenterY,
      });

      updateClip(selectedVisualClip.id, (c) => ({
        ...c,
        transform: {
          x: result.transform.x,
          y: result.transform.y,
          scale: result.transform.scale,
          rotationDeg: result.transform.rotationDeg,
          opacity: result.transform.opacity,
        },
      }));
    };

    const onUp = () => {
      setDragGuides({ active: false, snapCenterX: false, snapCenterY: false });
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startCompareSplitDrag = (e: React.PointerEvent) => {
    if (!stageBoxRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const updateSplit = (clientX: number) => {
      const rect = stageBoxRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      setCompareSplitPct(Math.max(4, Math.min(96, Number(pct.toFixed(1)))));
    };
    updateSplit(e.clientX);
    const onMove = (ev: PointerEvent) => updateSplit(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startStillWipeDrag = (e: React.PointerEvent) => {
    if (!stageBoxRef.current || stillWipeMode === 'difference') return;
    e.preventDefault();
    e.stopPropagation();
    const isHorizontal = stillWipeMode === 'horizontal';
    const updateSplit = (clientX: number, clientY: number) => {
      const rect = stageBoxRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const pct = isHorizontal
        ? ((clientY - rect.top) / rect.height) * 100
        : ((clientX - rect.left) / rect.width) * 100;
      setStillWipeSplitPct(Number(pct.toFixed(1)));
    };
    updateSplit(e.clientX, e.clientY);
    const onMove = (ev: PointerEvent) => updateSplit(ev.clientX, ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleCaptureSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      const slug = project.project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      link.download = `${slug}-f${quantizeSecondsToFrame(currentTimeSec, project.project.fps)}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setSnapshotSaved(true);
      window.setTimeout(() => setSnapshotSaved(false), 1600);
    } catch {
      // Ignore canvas taint edge cases
    }
  };

  const cyclePlaybackRate = () => {
    const idx = RATE_CYCLE.findIndex((r) => Math.abs(r - Math.abs(playbackRate)) < 0.05);
    const nextRate = RATE_CYCLE[(idx + 1) % RATE_CYCLE.length];
    setPlaybackRate(nextRate);
  };

  const aspect = inferAspectRatio(project.project.width, project.project.height);
  const aspectRatioCss = `${project.project.width} / ${project.project.height}`;
  const currentFrame = quantizeSecondsToFrame(currentTimeSec, project.project.fps);
  const totalFrames = quantizeSecondsToFrame(project.project.durationSec, project.project.fps);

  const formattedClock =
    prefs.timecodeFormat === 'seconds'
      ? `${currentTimeSec.toFixed(2)}s`
      : prefs.timecodeFormat === 'frames'
        ? `f${currentFrame}`
        : formatTimecode(currentTimeSec, project.project.fps);

  const stageBgClass =
    prefs.monitorBackdrop === 'checkerboard'
      ? 'monitor-checkerboard'
      : prefs.monitorBackdrop === 'studio-dark'
        ? 'dark:bg-[#101014] bg-[#dedcd6]'
        : 'dark:bg-[#09090b] bg-[#e6e4de]';

  const zoomScale = viewportZoom === 'fit' ? 1 : Number(viewportZoom);

  // Gizmo layout percentage relative to project dimensions
  const gizmoCenterLeftPct = 50 + (activeTransform.x / Math.max(1, project.project.width)) * 100;
  const gizmoCenterTopPct = 50 + (activeTransform.y / Math.max(1, project.project.height)) * 100;
  const baseBoxW = selectedVisualClip?.kind === 'template' ? 54 : 64;
  const baseBoxH = selectedVisualClip?.kind === 'template' ? 28 : 58;
  const gizmoWidthPct = Math.max(14, Math.min(96, baseBoxW * activeTransform.scale));
  const gizmoHeightPct = Math.max(12, Math.min(92, baseBoxH * activeTransform.scale));

  const rateLabel = `${playbackRate < 0 ? '-' : ''}${Number(Math.abs(playbackRate).toFixed(2)).toString()}×`;
  const markers = project.project.markers ?? [];
  const activeChapter = useMemo(
    () => resolveActiveMarkerChapter(markers, currentTimeSec),
    [markers, currentTimeSec],
  );
  const storyboardScenes = useMemo(() => buildProjectStoryboardScenes(project), [project]);
  const activeStoryboardId = useMemo(
    () => resolveActiveStoryboardSceneId(storyboardScenes, currentTimeSec),
    [storyboardScenes, currentTimeSec],
  );
  const stereoMeter = useMemo(
    () => computeStereoMeterLevels(project, currentTimeSec, isPlaying, masterMuted),
    [project, currentTimeSec, isPlaying, masterMuted],
  );

  const workAreaGeo = useMemo(
    () => computeWorkAreaOverlayGeometry(project.project.durationSec, workArea),
    [project.project.durationSec, workArea],
  );

  const loopMeta = useMemo(
    () => computeLoopButtonMeta(prefs.loopPlayback, workArea, project.project.durationSec),
    [prefs.loopPlayback, workArea, project.project.durationSec],
  );

  const jumpToChapter = (timeSec: number) => {
    publishLiveTime(timeSec);
    setCurrentTimeSec(timeSec);
    if (isPlaying && !masterMuted) {
      engine.syncAudioPlayback(project, timeSec, true);
    }
  };

  const handlePlayInToOut = () => {
    const target = computePlayInToOutTarget(project.project.durationSec, workArea);
    setCurrentTimeSec(target.startSec);
    setIsPlaying(true);
    if (!masterMuted) {
      engine.syncAudioPlayback(project, target.startSec, true);
    }
  };

  const handleMonitorScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const bar = scrubBarRef.current;
    if (!bar) return;
    e.preventDefault();
    const applyAtClientX = (clientX: number) => {
      const rect = bar.getBoundingClientRect();
      const targetSec = computeMonitorScrubTime(
        clientX,
        rect.left,
        rect.width,
        project.project.durationSec,
      );
      jumpToChapter(targetSec);
    };
    applyAtClientX(e.clientX);
    const onMove = (ev: PointerEvent) => applyAtClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const stepChapter = (dir: 'prev' | 'next') => {
    const target = getStepChapterTarget(markers, currentTimeSec, dir);
    if (target) {
      jumpToChapter(target.timeSec);
    }
  };

  return (
    <section
      className={
        theaterMode
          ? 'fixed inset-0 z-50 bg-[#05070e] flex flex-col min-h-0 overflow-hidden'
          : 'order-1 md:order-none flex-1 min-w-0 min-h-[280px] md:min-h-0 glass-island flex flex-col relative overflow-hidden'
      }
      data-theater={theaterMode ? 'open' : 'closed'}
    >
      {/* Crisp Architectural Monitor Header */}
      {(prefs.showMonitorHud || theaterMode) && (
        <div className="h-8 px-2.5 sm:px-3.5 border-b studio-border flex items-center justify-between text-[11px] font-mono tabular-nums studio-text-muted shrink-0 select-none gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
            <span ref={timecodeSpanRef} className="studio-accent-text font-semibold shrink-0" data-testid="timecode-readout">
              {formattedClock}
            </span>
            {markers.length > 0 && (
              <>
                <span className="opacity-35 hidden md:inline shrink-0">·</span>
                <div className="hidden md:flex items-center gap-0.5 min-w-0 shrink">
                  <button
                    type="button"
                    onClick={() => stepChapter('prev')}
                    aria-label="Previous chapter"
                    title="Jump to previous chapter marker"
                    className="h-5 w-5 rounded studio-ghost flex items-center justify-center shrink-0"
                  >
                    <ChevronLeft className="w-3 h-3" />
                  </button>
                  <select
                    aria-label="Jump to Chapter"
                    data-testid="chapter-jump-select"
                    value={activeChapter.marker?.id ?? ''}
                    onChange={(e) => {
                      const found = markers.find((m) => m.id === e.target.value);
                      if (found) jumpToChapter(found.timeSec);
                    }}
                    className="h-5 w-[156px] max-w-[180px] px-1 rounded studio-ghost text-[10px] font-mono cursor-pointer focus:outline-none truncate"
                  >
                    {markers.map((m) => (
                      <option key={m.id} value={m.id} className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900">
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => stepChapter('next')}
                    aria-label="Next chapter"
                    title="Jump to next chapter marker"
                    className="h-5 w-5 rounded studio-ghost flex items-center justify-center shrink-0"
                  >
                    <ChevronRight className="w-3 h-3" />
                  </button>
                  {storyboardScenes.length > 0 && (
                    <button
                      type="button"
                      data-testid="storyboard-toggle-btn"
                      onClick={() => setStoryboardOpen((v) => !v)}
                      aria-pressed={storyboardOpen}
                      aria-label="Toggle Scene Storyboard Strip"
                      title="Open visual 16:9 Scene Storyboard strip to jump between chapters"
                      className={`h-5 px-1.5 ml-1 rounded flex items-center gap-1 text-[10px] font-sans font-medium whitespace-nowrap shrink-0 border transition-all ${
                        storyboardOpen
                          ? 'studio-accent-active'
                          : 'studio-ghost border-transparent'
                      }`}
                    >
                      <StoryboardStripIcon className="w-3 h-3" />
                      <span className="hidden lg:inline">Scenes</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 text-[10px] studio-text-muted pl-1.5 sm:pl-2 border-l studio-border">
            <select
              aria-label="Program Monitor Zoom"
              value={viewportZoom}
              onChange={(e) => setViewportZoom(e.target.value as ViewportZoomPreset)}
              className="h-5 px-1 rounded studio-ghost text-[10px] font-mono cursor-pointer focus:outline-none"
            >
              {ZOOM_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900">
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="opacity-35">·</span>
            <span>
              {project.project.width}×{project.project.height}
            </span>
            <span className="opacity-35 hidden sm:inline">·</span>
            <span ref={frameCounterSpanRef} className="hidden sm:inline">
              f{currentFrame}/{totalFrames}
            </span>
            <span className="opacity-35">·</span>
            <span className="studio-text-secondary" data-testid="gpu-backend-badge">
              {lastRenderMetrics
                ? `${
                    lastRenderMetrics.backend === 'webgpu'
                      ? 'WebGPU'
                      : lastRenderMetrics.backend === 'webgl2'
                        ? 'WebGL2'
                        : lastRenderMetrics.backend === 'wgpu-native'
                          ? 'Rust wgpu'
                          : 'Canvas2D'
                  } ${isPlaying && liveFps > 0 ? `${liveFps}fps` : `${lastRenderMetrics.renderTimeMs.toFixed(1)}ms`}`
                : 'GPU Ready'}
            </span>
            {!isFloating && (
              <button
                type="button"
                onClick={() => ejectPanel('preview')}
                aria-label="Eject Cinema Monitor"
                title="Eject Cinema Monitor as floating window"
                className="h-5 w-5 rounded studio-ghost flex items-center justify-center ml-0.5"
              >
                <EjectPanelIcon className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Interactive Visual 16:9 Scene Storyboard Studio Strip */}
      {storyboardOpen && storyboardScenes.length > 0 && (
        <div
          data-testid="scene-storyboard-strip"
          className="shrink-0 px-3 py-2 border-b studio-border bg-black/5 dark:bg-black/25 select-none space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <div className="flex items-center gap-2 min-w-0">
              <StoryboardStripIcon className="w-3.5 h-3.5 studio-accent-text shrink-0" />
              <span className="text-[11px] font-semibold studio-text tracking-normal whitespace-nowrap">
                Storyboard Studio
              </span>
              <span
                data-testid="storyboard-scene-count"
                className="font-mono tabular-nums px-1.5 py-0.5 rounded glass-well border studio-border studio-text-muted whitespace-nowrap"
              >
                {storyboardScenes.length} Scenes · {project.project.durationSec.toFixed(1)}s
              </span>
              <span className="hidden md:inline studio-text-muted truncate">
                Click card to seek · Reorder, duplicate or ripple-delete blocks
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {storyboardNotice && (
                <span
                  data-testid="storyboard-notice"
                  className="font-mono text-[9.5px] studio-accent-text shrink-0"
                >
                  {storyboardNotice}
                </span>
              )}
              <button
                type="button"
                data-testid="storyboard-close-btn"
                onClick={() => setStoryboardOpen(false)}
                aria-label="Close Storyboard Studio Strip"
                title="Hide Storyboard Strip"
                className="h-5 w-5 rounded studio-ghost flex items-center justify-center shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto no-scrollbar pb-0.5">
            <div
              className={
                storyboardScenes.length <= 7
                  ? 'grid gap-1.5 min-w-[620px]'
                  : 'flex items-stretch gap-2 min-w-max'
              }
              style={
                storyboardScenes.length <= 7
                  ? { gridTemplateColumns: `repeat(${storyboardScenes.length}, minmax(0, 1fr))` }
                  : undefined
              }
            >
              {storyboardScenes.map((scene, idx) => {
                const isCurrent = activeStoryboardId === scene.id;
                const canMoveLeft = idx > 0;
                const canMoveRight = idx < storyboardScenes.length - 1;
                const canDelete = storyboardScenes.length > 1;

                const flashNotice = (msg: string) => {
                  setStoryboardNotice(msg);
                  window.setTimeout(() => {
                    setStoryboardNotice((prev) => (prev === msg ? null : prev));
                  }, 2400);
                };

                const handleSwap = (targetIdx: number) => {
                  const res = swapStoryboardScenes(project, idx, targetIdx);
                  if (!res.swapped) return;
                  commitProject(res.project);
                  jumpToChapter(
                    Math.min(res.project.project.durationSec - 0.15, res.movedSceneStartSec + 0.45),
                  );
                  flashNotice(
                    `Swapped Scene ${String(idx + 1).padStart(2, '0')} ↔ ${String(targetIdx + 1).padStart(2, '0')}`,
                  );
                };

                const handleDuplicate = () => {
                  const res = duplicateStoryboardScene(project, idx);
                  if (!res.duplicated) return;
                  commitProject(res.project);
                  jumpToChapter(
                    Math.min(res.project.project.durationSec - 0.15, res.insertedStartSec + 0.45),
                  );
                  flashNotice(`Duplicated Scene ${scene.code}`);
                };

                const handleDelete = () => {
                  const res = deleteStoryboardScene(project, idx);
                  if (!res.deleted) return;
                  commitProject(res.project);
                  jumpToChapter(res.nextFocusSec);
                  flashNotice(`Ripple-deleted Scene ${scene.code}`);
                };

                return (
                  <div
                    key={scene.id}
                    data-testid={`storyboard-card-${scene.code}`}
                    className={`group relative flex flex-col ${
                      storyboardScenes.length <= 7 ? 'w-full' : 'w-[140px] shrink-0'
                    } rounded-md overflow-hidden border transition-all ${
                      isCurrent
                        ? 'border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)] shadow-md'
                        : 'studio-border hover:border-[var(--studio-accent)]/60 opacity-90 hover:opacity-100'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`storyboard-scene-${scene.code}`}
                      onClick={() => jumpToChapter(computeStoryboardSeekSec(scene))}
                      className="relative h-[52px] w-full bg-zinc-950 overflow-hidden text-left block"
                      title={`Jump to Scene ${scene.code}: ${scene.label} (${scene.startSec.toFixed(1)}s)`}
                    >
                      {resolveBrowserAssetUrl(scene.bannerSrc) ? (
                        <img
                          src={resolveBrowserAssetUrl(scene.bannerSrc)!}
                          alt={`${scene.code} ${scene.label} scene banner`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div
                          className="w-full h-full"
                          style={{
                            background: `linear-gradient(135deg, #0b0f19 0%, ${scene.accentColor}44 100%)`,
                          }}
                        />
                      )}
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background:
                            'linear-gradient(180deg, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0.16) 40%, rgba(0,0,0,0.88) 100%)',
                        }}
                      />
                      <span className="absolute top-1 left-1 px-1 py-[1px] rounded bg-black/55 backdrop-blur-[2px] border border-white/10 font-mono text-[8.5px] font-semibold text-white/95 leading-none">
                        {scene.code}
                      </span>
                      <span className="absolute top-1 right-1 px-1 py-[1px] rounded bg-black/55 backdrop-blur-[2px] border border-white/10 font-mono text-[8.5px] text-white/90 tabular-nums leading-none">
                        {scene.durationSec.toFixed(1)}s
                      </span>
                      <span className="absolute bottom-1 left-1.5 right-1.5 text-[10px] font-medium text-white truncate drop-shadow">
                        {scene.label}
                      </span>
                    </button>

                    {/* Per-Scene Block Actions */}
                    <div
                      className="h-5 px-1 glass-well border-t studio-border flex items-center justify-between gap-0.5"
                      role="group"
                      aria-label={`Scene ${scene.code} actions`}
                    >
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          data-testid={`storyboard-move-left-${idx}`}
                          disabled={!canMoveLeft}
                          onClick={() => handleSwap(idx - 1)}
                          aria-label={`Move Scene ${scene.code} left`}
                          title="Swap scene earlier"
                          className="h-4 w-4 rounded studio-ghost disabled:opacity-25 flex items-center justify-center"
                        >
                          <ArrowLeft className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`storyboard-move-right-${idx}`}
                          disabled={!canMoveRight}
                          onClick={() => handleSwap(idx + 1)}
                          aria-label={`Move Scene ${scene.code} right`}
                          title="Swap scene later"
                          className="h-4 w-4 rounded studio-ghost disabled:opacity-25 flex items-center justify-center"
                        >
                          <ArrowRight className="w-2.5 h-2.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          data-testid={`storyboard-duplicate-${idx}`}
                          onClick={handleDuplicate}
                          aria-label={`Duplicate Scene ${scene.code}`}
                          title="Duplicate full multi-track scene"
                          className="h-4 w-4 rounded studio-ghost flex items-center justify-center"
                        >
                          <Copy className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`storyboard-delete-${idx}`}
                          disabled={!canDelete}
                          onClick={handleDelete}
                          aria-label={`Delete Scene ${scene.code}`}
                          title="Ripple-delete scene"
                          className="h-4 w-4 rounded studio-ghost hover:text-rose-500 disabled:opacity-25 flex items-center justify-center"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Cinema Canvas Viewport Stage + Responsive Transport Wrapper */}
      <div className={`flex-1 min-h-0 flex flex-col relative overflow-hidden ${stageBgClass}`}>
        <div
          className={`flex-1 min-h-0 px-2.5 sm:px-4 pt-2.5 sm:pt-3 pb-2 ${prefs.showTransportPill ? 'md:pb-14' : 'md:pb-4'} flex items-center justify-center gap-2 sm:gap-3 relative overflow-hidden`}
        >
        <div
          ref={stageBoxRef}
          onDoubleClick={togglePlay}
          title={showCanvasTransform ? undefined : 'Double-click monitor to Play / Pause'}
          className="relative max-w-full max-h-full shadow-[0_18px_50px_-14px_rgba(0,0,0,0.65)] ring-1 ring-black/25 dark:ring-white/12 rounded-md overflow-hidden bg-black flex items-center justify-center transition-transform duration-150"
          style={{
            aspectRatio: aspectRatioCss,
            height: aspect === '9:16' ? '100%' : undefined,
            width: aspect === '9:16' ? undefined : '100%',
            transform: zoomScale !== 1 ? `scale(${zoomScale})` : undefined,
          }}
        >
          <canvas
            ref={canvasRef}
            data-testid="studio-preview-canvas"
            className="w-full h-full block object-contain"
          />

          {/* Direct Slim Cinema Monitor Scrub Rail with Chapter Ticks */}
          <div
            ref={scrubBarRef}
            data-testid="monitor-scrub-rail"
            onPointerDown={handleMonitorScrubPointerDown}
            role="slider"
            aria-label="Monitor timeline scrub"
            aria-valuemin={0}
            aria-valuemax={Number(project.project.durationSec.toFixed(1))}
            aria-valuenow={Number(currentTimeSec.toFixed(1))}
            title="Click or drag along bottom edge to scrub timeline"
            className="group/scrub absolute left-0 right-0 bottom-0 h-3 z-20 cursor-ew-resize flex items-end bg-gradient-to-t from-black/55 to-transparent"
          >
            <div className="relative w-full h-[3px] group-hover/scrub:h-[5px] transition-all bg-white/20">
              {workAreaGeo.active && (
                <div
                  data-testid="monitor-workarea-bracket"
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 bg-[var(--studio-accent)]/35 border-x border-[var(--studio-accent)]"
                  style={{
                    left: `${workAreaGeo.leftPct}%`,
                    width: `${workAreaGeo.widthPct}%`,
                  }}
                />
              )}
              <div
                ref={scrubFillRef}
                className="relative h-full"
                style={{
                  width: `${Math.min(100, (currentTimeSec / Math.max(0.1, project.project.durationSec)) * 100)}%`,
                  backgroundColor: 'var(--studio-accent)',
                }}
              />
              {markers.map((m) => (
                <span
                  key={m.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-white/65"
                  style={{
                    left: `${Math.min(99.5, (m.timeSec / Math.max(0.1, project.project.durationSec)) * 100)}%`,
                  }}
                />
              ))}
            </div>
          </div>

          {/* Live A/B Color Grade Split-Screen Wipe Compare (Before: Raw vs After: Master Grade) */}
          {compareMode && !activeReferenceStill && (
            <>
              <canvas
                ref={beforeCanvasRef}
                data-testid="studio-compare-before-canvas"
                className="pointer-events-none absolute inset-0 w-full h-full block object-contain"
                style={{ clipPath: `inset(0 ${100 - compareSplitPct}% 0 0)` }}
              />
              <div
                data-testid="compare-split-handle"
                role="slider"
                aria-label="Color Grade A/B Wipe Position"
                aria-valuemin={4}
                aria-valuemax={96}
                aria-valuenow={Math.round(compareSplitPct)}
                tabIndex={0}
                onPointerDown={startCompareSplitDrag}
                style={{ left: `${compareSplitPct}%` }}
                className="absolute top-0 bottom-0 -translate-x-1/2 w-5 z-30 cursor-ew-resize flex items-center justify-center group select-none"
              >
                <div className="w-[1.5px] h-full bg-white/90 shadow-[0_0_10px_rgba(0,0,0,0.9)]" />
                <div className="absolute w-7 h-7 rounded-full bg-zinc-950/90 border border-white/80 text-white shadow-lg flex items-center justify-center group-hover:scale-110 transition-transform">
                  <SplitSquareHorizontal className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-20 px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[9.5px] font-mono tracking-wider text-zinc-200 uppercase">
                Before · Raw
              </div>
              <div className="pointer-events-none absolute bottom-2.5 right-2.5 z-20 px-2 py-0.5 rounded bg-black/75 border border-[var(--studio-accent)]/60 text-[9.5px] font-mono tracking-wider text-white uppercase">
                After · Grade
              </div>
            </>
          )}

          {/* Live Cross-Scene Reference Still Wipe Overlay (Vertical / Horizontal / Difference Matte) */}
          {activeReferenceStill && (
            <>
              <img
                src={activeReferenceStill.dataUrl}
                alt={`Reference still ${activeReferenceStill.label}`}
                data-testid="reference-still-wipe-img"
                className="pointer-events-none absolute inset-0 w-full h-full block object-contain z-20"
                style={{
                  clipPath: buildWipeClipPath(stillWipeMode, stillWipeSplitPct),
                  mixBlendMode: stillWipeMode === 'difference' ? 'difference' : 'normal',
                }}
              />
              {stillWipeMode !== 'difference' && (
                <div
                  data-testid="reference-still-wipe-handle"
                  role="slider"
                  aria-label="Reference Still Wipe Position"
                  aria-valuemin={4}
                  aria-valuemax={96}
                  aria-valuenow={Math.round(stillWipeSplitPct)}
                  tabIndex={0}
                  onPointerDown={startStillWipeDrag}
                  style={
                    stillWipeMode === 'horizontal'
                      ? { top: `${stillWipeSplitPct}%` }
                      : { left: `${stillWipeSplitPct}%` }
                  }
                  className={
                    stillWipeMode === 'horizontal'
                      ? 'absolute left-0 right-0 -translate-y-1/2 h-5 z-30 cursor-ns-resize flex items-center justify-center group select-none'
                      : 'absolute top-0 bottom-0 -translate-x-1/2 w-5 z-30 cursor-ew-resize flex items-center justify-center group select-none'
                  }
                >
                  <div
                    className={
                      stillWipeMode === 'horizontal'
                        ? 'h-[1.5px] w-full bg-[var(--studio-accent)] shadow-[0_0_10px_rgba(0,0,0,0.9)]'
                        : 'w-[1.5px] h-full bg-[var(--studio-accent)] shadow-[0_0_10px_rgba(0,0,0,0.9)]'
                    }
                  />
                  <div className="absolute w-7 h-7 rounded-full bg-zinc-950/90 border border-[var(--studio-accent)] text-white shadow-lg flex items-center justify-center group-hover:scale-110 transition-transform">
                    {stillWipeMode === 'horizontal' ? (
                      <SplitSquareVertical className="w-3.5 h-3.5" />
                    ) : (
                      <SplitSquareHorizontal className="w-3.5 h-3.5" />
                    )}
                  </div>
                </div>
              )}

              {/* Floating Reference Wipe Control Capsule */}
              <div
                data-testid="monitor-reference-wipe-hud"
                className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 glass-capsule rounded-lg px-2 py-1 flex items-center gap-1 shadow-xl select-none"
              >
                <span className="text-[9.5px] font-mono font-semibold studio-accent-text whitespace-nowrap pr-1">
                  REF WIPE
                </span>
                <button
                  type="button"
                  data-testid="monitor-wipe-vertical"
                  aria-pressed={stillWipeMode === 'vertical'}
                  onClick={() => setStillWipeMode('vertical')}
                  title="Vertical Split Wipe"
                  className={`h-5 px-1.5 rounded text-[9.5px] font-medium flex items-center gap-0.5 whitespace-nowrap ${
                    stillWipeMode === 'vertical' ? 'studio-accent-active' : 'studio-ghost'
                  }`}
                >
                  <Columns2 className="w-2.5 h-2.5" />
                  <span>V</span>
                </button>
                <button
                  type="button"
                  data-testid="monitor-wipe-horizontal"
                  aria-pressed={stillWipeMode === 'horizontal'}
                  onClick={() => setStillWipeMode('horizontal')}
                  title="Horizontal Split Wipe"
                  className={`h-5 px-1.5 rounded text-[9.5px] font-medium flex items-center gap-0.5 whitespace-nowrap ${
                    stillWipeMode === 'horizontal' ? 'studio-accent-active' : 'studio-ghost'
                  }`}
                >
                  <Rows2 className="w-2.5 h-2.5" />
                  <span>H</span>
                </button>
                <button
                  type="button"
                  data-testid="monitor-wipe-difference"
                  aria-pressed={stillWipeMode === 'difference'}
                  onClick={() => setStillWipeMode('difference')}
                  title="Difference Matte Exposure & Color Check"
                  className={`h-5 px-1.5 rounded text-[9.5px] font-medium flex items-center gap-0.5 whitespace-nowrap ${
                    stillWipeMode === 'difference' ? 'studio-accent-active' : 'studio-ghost'
                  }`}
                >
                  <Contrast className="w-2.5 h-2.5" />
                  <span>Diff</span>
                </button>
                <div className="h-3.5 w-px border-l studio-border mx-0.5" />
                <button
                  type="button"
                  data-testid="monitor-wipe-match-grade"
                  onClick={() => applyReferenceStillGrade(activeReferenceStill.id)}
                  title="Match live grade to this Reference Still"
                  className="h-5 px-1.5 rounded btn-luminous text-[9.5px] font-semibold flex items-center gap-0.5 whitespace-nowrap"
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>Match Grade</span>
                </button>
                <button
                  type="button"
                  data-testid="monitor-wipe-close"
                  onClick={() => setActiveStillId(null)}
                  aria-label="Close Reference Wipe"
                  title="Exit Reference Wipe"
                  className="h-5 w-5 rounded studio-ghost flex items-center justify-center"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>

              <div className="pointer-events-none absolute bottom-4 left-2.5 z-20 px-2 py-0.5 rounded bg-black/80 border border-[var(--studio-accent)]/70 text-[9.5px] font-mono tracking-wider text-white uppercase">
                REF · {activeReferenceStill.label} · {activeReferenceStill.timecode}
              </div>
              <div className="pointer-events-none absolute bottom-4 right-2.5 z-20 px-2 py-0.5 rounded bg-black/80 border border-white/20 text-[9.5px] font-mono tracking-wider text-zinc-200 uppercase">
                LIVE · {formatTimecode(currentTimeSec, project.project.fps)}
              </div>
            </>
          )}

          {/* Broadcast Exposure Assist Overlay (Zebra Stripes / False Color IRE) */}
          <ExposureOverlayCanvas />

          {/* Custom Monitor Guide Overlays (Rule of Thirds / Center Crosshair) */}
          {showSafeZones && prefs.safeZoneStyle === 'rule-of-thirds' && (
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <line x1="33.33" y1="0" x2="33.33" y2="100" stroke="rgba(255,255,255,0.28)" strokeWidth="0.3" />
              <line x1="66.66" y1="0" x2="66.66" y2="100" stroke="rgba(255,255,255,0.28)" strokeWidth="0.3" />
              <line x1="0" y1="33.33" x2="100" y2="33.33" stroke="rgba(255,255,255,0.28)" strokeWidth="0.3" />
              <line x1="0" y1="66.66" x2="100" y2="66.66" stroke="rgba(255,255,255,0.28)" strokeWidth="0.3" />
            </svg>
          )}

          {showSafeZones && prefs.safeZoneStyle === 'crosshair' && (
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(255,255,255,0.22)" strokeWidth="0.3" />
              <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(255,255,255,0.22)" strokeWidth="0.3" />
              <circle cx="50" cy="50" r="6" fill="none" stroke="rgba(255,255,255,0.38)" strokeWidth="0.4" />
            </svg>
          )}

          {/* Multi-Platform Social Framing & Anamorphic Scope Crop Overlay */}
          {socialCropRect && (
            <div
              data-testid="social-framing-overlay"
              className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
            >
              {/* Pillarbox side mattes (e.g. 9:16, 4:5, 1:1 on 16:9 canvas) */}
              {socialCropRect.leftPct > 0.1 && (
                <>
                  <div
                    className="absolute top-0 bottom-0 left-0 bg-black/62 backdrop-blur-[1px]"
                    style={{ width: `${socialCropRect.leftPct}%` }}
                  />
                  <div
                    className="absolute top-0 bottom-0 right-0 bg-black/62 backdrop-blur-[1px]"
                    style={{ width: `${socialCropRect.leftPct}%` }}
                  />
                </>
              )}
              {/* Letterbox top/bottom mattes (e.g. 2.39:1 scope on 16:9 canvas) */}
              {socialCropRect.topPct > 0.1 && (
                <>
                  <div
                    className="absolute left-0 right-0 top-0 bg-black/72"
                    style={{ height: `${socialCropRect.topPct}%` }}
                  />
                  <div
                    className="absolute left-0 right-0 bottom-0 bg-black/72"
                    style={{ height: `${socialCropRect.topPct}%` }}
                  />
                </>
              )}
              {/* Active safe framing window */}
              <div
                className="absolute border border-white/75 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                style={{
                  left: `${socialCropRect.leftPct}%`,
                  top: `${socialCropRect.topPct}%`,
                  width: `${socialCropRect.widthPct}%`,
                  height: `${socialCropRect.heightPct}%`,
                }}
              >
                <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 border border-white/20 text-[9px] font-mono tracking-wider text-white uppercase">
                  {socialFramingPreset.shortLabel} SAFE
                </div>
                {socialFramingPreset.hasSocialUiZones && (
                  <>
                    {/* TikTok / Reels right action icon rail danger zone */}
                    <div
                      className="absolute right-0 top-[36%] bottom-[18%] w-[16%] border-l border-y border-rose-400/55 bg-rose-500/14 flex items-center justify-center"
                      aria-hidden="true"
                    >
                      <span className="text-[7.5px] font-mono uppercase tracking-wider text-rose-200/90 -rotate-90 whitespace-nowrap">
                        UI Rail
                      </span>
                    </div>
                    {/* TikTok / Reels bottom caption & audio ticker danger zone */}
                    <div
                      className="absolute left-0 right-0 bottom-0 h-[18%] border-t border-rose-400/55 bg-rose-500/14 flex items-center justify-center"
                      aria-hidden="true"
                    >
                      <span className="text-[8px] font-mono uppercase tracking-wider text-rose-200/90">
                        Caption &amp; Handle Zone
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Live Magnetic Center Alignment Snap Guides during On-Canvas Drag */}
          {dragGuides.active && dragGuides.snapCenterX && (
            <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px bg-cyan-400/90 shadow-[0_0_8px_rgba(34,211,238,0.85)] z-20" />
          )}
          {dragGuides.active && dragGuides.snapCenterY && (
            <div className="pointer-events-none absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-cyan-400/90 shadow-[0_0_8px_rgba(34,211,238,0.85)] z-20" />
          )}

          {/* Direct On-Canvas Transform Gizmo (Auto-hidden during playback for unobstructed viewing) */}
          {!compareMode && !isPlaying && showCanvasTransform && selectedVisualClip && clipIsVisibleAtPlayhead && (
            <div
              data-testid="canvas-transform-box"
              onPointerDown={(e) => startCanvasGizmoDrag(e, 'move')}
              title="Drag to move · Drag corners to scale · Drag top handle to rotate · Hold Alt to disable center snap"
              style={{
                left: `${gizmoCenterLeftPct}%`,
                top: `${gizmoCenterTopPct}%`,
                width: `${gizmoWidthPct}%`,
                height: `${gizmoHeightPct}%`,
                transform: `translate(-50%, -50%) rotate(${activeTransform.rotationDeg}deg)`,
                borderColor: 'var(--studio-accent)',
              }}
              className="absolute z-20 border-[1.5px] border-dashed cursor-move select-none group shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
            >
              {/* Top Rotation Stem & Handle */}
              <div
                onPointerDown={(e) => startCanvasGizmoDrag(e, 'rotate')}
                title="Drag to rotate clip"
                className="absolute -top-6 left-1/2 -translate-x-1/2 flex flex-col items-center cursor-grab active:cursor-grabbing"
              >
                <div className="w-5 h-5 rounded-full bg-zinc-950/90 border border-[var(--studio-accent)] text-white flex items-center justify-center shadow hover:scale-110 transition-transform">
                  <RotateCw className="w-2.5 h-2.5" />
                </div>
                <div
                  className="w-px h-2"
                  style={{ backgroundColor: 'var(--studio-accent)' }}
                />
              </div>

              {/* Center Anchor Crosshair */}
              <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-white/80 bg-black/50 flex items-center justify-center">
                <div className="w-1 h-1 rounded-full bg-white" />
              </div>

              {/* 4 Corner Scale Handles */}
              {(
                [
                  { id: 'nw', pos: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                  { id: 'ne', pos: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                  { id: 'sw', pos: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                  { id: 'se', pos: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                ] as const
              ).map((handle) => (
                <div
                  key={handle.id}
                  data-testid={`canvas-handle-${handle.id}`}
                  onPointerDown={(e) => startCanvasGizmoDrag(e, 'scale', handle.id)}
                  className={`absolute w-3 h-3 rounded-[2px] bg-white border-[1.5px] shadow-sm hover:scale-125 transition-transform ${handle.pos}`}
                  style={{ borderColor: 'var(--studio-accent)' }}
                />
              ))}

              {/* Compact Live Coordinate Readout HUD */}
              <div
                data-testid="canvas-transform-hud"
                className={`pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-zinc-950/90 border border-white/15 text-[10px] font-mono tabular-nums text-white whitespace-nowrap shadow-lg transition-opacity ${
                  dragGuides.active ? 'opacity-100' : 'opacity-80 group-hover:opacity-100'
                }`}
              >
                X:{activeTransform.x} Y:{activeTransform.y} · {activeTransform.scale.toFixed(2)}× ·{' '}
                {activeTransform.rotationDeg}°
              </div>
            </div>
          )}

          {/* Live Interactive Pixel Eyedropper Sampling Overlay */}
          {eyedropperActive && (
            <div
              data-testid="monitor-eyedropper-layer"
              onPointerMove={(e) => {
                if (eyedropperPinned) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                sampleCanvasAtNorm(
                  (e.clientX - rect.left) / rect.width,
                  (e.clientY - rect.top) / rect.height,
                );
              }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                sampleCanvasAtNorm(
                  (e.clientX - rect.left) / rect.width,
                  (e.clientY - rect.top) / rect.height,
                );
                setEyedropperPinned(true);
              }}
              title="Click any pixel to pin Color Sampler · Press Esc to exit"
              className="absolute inset-0 z-30 cursor-crosshair"
            >
              {sampledColor && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
                  style={{
                    left: `${eyedropperNormPos.x * 100}%`,
                    top: `${eyedropperNormPos.y * 100}%`,
                  }}
                >
                  <div className="w-5 h-5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.8)] flex items-center justify-center">
                    <span
                      className="w-1.5 h-1.5 rounded-full border border-black/50"
                      style={{ backgroundColor: sampledColor.hex }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live Stereo L/R Peak VU Meter & Sidechain Ducking Strip */}
        <button
          type="button"
          data-testid="stereo-vu-meter"
          data-ducking={stereoMeter.isDucking ? 'true' : 'false'}
          onClick={toggleMasterMute}
          aria-label={
            masterMuted
              ? 'Master audio muted — click to unmute'
              : `Stereo master meter ${stereoMeter.leftNorm > 0 ? `${stereoMeter.peakDb} dBFS` : 'idle'} — click to mute`
          }
          title={
            masterMuted
              ? 'Audio Muted · Click to unmute'
              : stereoMeter.isDucking
                ? `Stereo Output (${stereoMeter.peakDb} dBFS) · Sidechain Ducking ${stereoMeter.duckDb} dB active · Click to mute`
                : `Stereo Output (${stereoMeter.leftNorm > 0 ? `${stereoMeter.peakDb} dBFS` : 'Idle'}) · Click to mute`
          }
          className="hidden sm:flex flex-col items-center justify-between w-[26px] h-[min(74%,220px)] min-h-[118px] py-1.5 px-1 rounded-md glass-well border studio-border shrink-0 select-none hover:border-[var(--studio-accent)]/60 transition-colors cursor-pointer"
        >
          <span
            className={`text-[7.5px] font-mono font-semibold uppercase tracking-wider leading-none ${
              masterMuted
                ? 'text-rose-400'
                : stereoMeter.isDucking
                  ? 'text-amber-400'
                  : 'studio-text-muted'
            }`}
          >
            {masterMuted ? 'MUTE' : stereoMeter.isDucking ? 'DUCK' : 'L·R'}
          </span>

          <div className="relative flex-1 w-full my-1.5 flex items-end justify-center gap-[3px]">
            {/* Subtle -6 dB and -12 dB reference hairlines */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 right-0 top-[12.5%] h-px bg-rose-400/25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 right-0 top-[25%] h-px bg-amber-400/25"
            />
            {[
              { id: 'L', norm: stereoMeter.leftNorm },
              { id: 'R', norm: stereoMeter.rightNorm },
            ].map((ch) => (
              <div
                key={ch.id}
                className="relative w-[5px] h-full rounded-[2px] bg-black/30 dark:bg-black/60 overflow-hidden flex items-end"
              >
                <div
                  className="w-full rounded-[2px] transition-[height] duration-75"
                  style={{
                    height: `${Math.round(ch.norm * 100)}%`,
                    background:
                      'linear-gradient(180deg, #f43f5e 0%, #f59e0b 26%, #10b981 58%, #34d399 100%)',
                  }}
                />
              </div>
            ))}
          </div>

          <span className="text-[7.5px] font-mono tabular-nums studio-text-muted leading-none">
            {masterMuted || stereoMeter.leftNorm === 0
              ? '-∞'
              : `${Math.round(stereoMeter.peakDb)}`}
          </span>
        </button>

        </div>

        {/* Optional Live Floating Broadcast Scopes Overlay */}
        {showScopesOverlay && (
          <div className="mt-1 mx-2 mb-1 md:mt-0 md:mx-0 md:mb-0 md:absolute md:top-3 md:right-3 z-20 md:w-[244px] glass-capsule rounded-lg p-2 shadow-xl">
            <VideoScopesPanel compact onClose={toggleScopesOverlay} />
          </div>
        )}

        {/* Live Floating Broadcast Pixel Color Sampler HUD */}
        {eyedropperActive && (
          <MonitorEyedropperHud
            sample={sampledColor}
            pinned={eyedropperPinned}
            selectedClip={selectedVisualClip}
            onUnpin={() => setEyedropperPinned(false)}
            onClose={() => {
              setEyedropperActive(false);
              setEyedropperPinned(false);
            }}
          />
        )}

        {/* Tactile Hardware Transport Dock */}
        {prefs.showTransportPill && (
          <div className="shrink-0 py-1.5 px-2 flex justify-center md:py-0 md:px-0 md:block md:absolute md:bottom-3 md:left-1/2 md:-translate-x-1/2 z-20 select-none md:max-w-[96%]">
            <div className="glass-capsule rounded-lg h-auto md:h-9 py-1 md:py-0 px-1.5 md:px-2 flex flex-wrap md:flex-nowrap items-center justify-center gap-1 md:overflow-x-auto no-scrollbar max-w-full">
              <button
                type="button"
                onClick={() => setCurrentTimeSec(0)}
                aria-label="Jump to start"
                title="Jump to start (Home)"
                className="h-7 w-7 rounded-md studio-ghost flex items-center justify-center shrink-0"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => stepFrames(-1)}
                aria-label="Step back one frame"
                title="Step -1 frame (Left Arrow)"
                className="h-7 px-1.5 rounded-md studio-ghost flex items-center gap-0.5 text-[11px] font-mono shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>1f</span>
              </button>

              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                title="Play / Pause (Space · J/K/L Shuttle)"
                className="h-7 w-8 rounded-md btn-luminous flex items-center justify-center shrink-0"
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => stepFrames(1)}
                aria-label="Step forward one frame"
                title="Step +1 frame (Right Arrow)"
                className="h-7 px-1.5 rounded-md studio-ghost flex items-center gap-0.5 text-[11px] font-mono shrink-0"
              >
                <span>1f</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setCurrentTimeSec(project.project.durationSec - 0.05)}
                aria-label="Jump to end"
                title="Jump to end (End)"
                className="h-7 w-7 rounded-md studio-ghost flex items-center justify-center shrink-0"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-px border-l studio-border mx-0.5 shrink-0" />

              {/* Playback Shuttle Speed Control (J/K/L compatible) */}
              <button
                type="button"
                data-testid="playback-rate-btn"
                onClick={cyclePlaybackRate}
                title="Playback Speed (Use J / K / L keys to shuttle reverse / stop / forward up to 4×)"
                className={`h-7 px-2 rounded-md text-[11px] font-mono tabular-nums font-semibold whitespace-nowrap shrink-0 border transition-all ${
                  playbackRate !== 1
                    ? 'studio-accent-active'
                    : 'studio-ghost border-transparent'
                }`}
              >
                {rateLabel}
              </button>

              {/* Loop Playback Toggle (Full Sequence or Work Area) */}
              <button
                type="button"
                data-testid="loop-playback-btn"
                onClick={() => updatePrefs({ loopPlayback: !prefs.loopPlayback })}
                aria-pressed={loopMeta.active}
                aria-label={loopMeta.ariaLabel}
                title={loopMeta.title}
                className={`h-7 w-7 rounded-md flex items-center justify-center shrink-0 border transition-all ${
                  loopMeta.active
                    ? 'studio-accent-active'
                    : 'studio-ghost border-transparent'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>

              {/* Active Work Area Quick-Play & Clear */}
              {workAreaGeo.active && (
                <div className="flex items-center rounded-md glass-well border studio-border shrink-0 overflow-hidden">
                  <button
                    type="button"
                    data-testid="play-in-out-btn"
                    onClick={handlePlayInToOut}
                    title={`Play Work Area ${workAreaGeo.inSec.toFixed(1)}s → ${workAreaGeo.outSec.toFixed(1)}s (${workAreaGeo.spanSec.toFixed(1)}s) · Shift+Space`}
                    className="h-6 px-1.5 text-[10px] font-mono tabular-nums studio-accent-text hover:bg-[var(--studio-accent)]/15 flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>In–Out</span>
                    <span className="opacity-80">{workAreaGeo.spanSec.toFixed(1)}s</span>
                  </button>
                  <button
                    type="button"
                    data-testid="monitor-clear-workarea-btn"
                    onClick={clearWorkArea}
                    aria-label="Clear Work Area"
                    title="Clear Work Area (Alt+X)"
                    className="h-6 w-5 border-l studio-border studio-ghost hover:text-rose-500 flex items-center justify-center"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={toggleMasterMute}
                aria-pressed={masterMuted}
                aria-label={masterMuted ? 'Unmute Monitor Audio' : 'Mute Monitor Audio'}
                title={masterMuted ? 'Unmute Monitor Audio' : 'Mute Monitor Audio'}
                className={`h-7 w-7 rounded-md flex items-center justify-center shrink-0 border transition-all ${
                  masterMuted
                    ? 'bg-rose-500/20 text-rose-500 border-rose-500/40'
                    : 'studio-ghost border-transparent'
                }`}
              >
                {masterMuted ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>

              <div className="h-4 w-px border-l studio-border mx-0.5 shrink-0" />

              <button
                type="button"
                onClick={toggleCanvasTransform}
                aria-pressed={showCanvasTransform}
                aria-label="Toggle On-Canvas Transform"
                title="Toggle Direct On-Canvas Transform Gizmo"
                className={`h-7 px-1.5 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all whitespace-nowrap shrink-0 border ${
                  showCanvasTransform
                    ? 'studio-accent-active'
                    : 'studio-ghost border-transparent'
                }`}
              >
                <Move className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">Transform</span>
              </button>

              <button
                type="button"
                onClick={toggleSafeZones}
                aria-pressed={showSafeZones}
                aria-label="Guides"
                title="Toggle Safe Zones & Framing Guides"
                className={`h-7 px-1.5 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all whitespace-nowrap shrink-0 border ${
                  showSafeZones
                    ? 'studio-accent-active'
                    : 'studio-ghost border-transparent'
                }`}
              >
                <Frame className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">Guides</span>
              </button>

              <button
                type="button"
                data-testid="social-framing-btn"
                onClick={() => setSocialFraming((m) => nextSocialFramingMode(m))}
                aria-pressed={socialFraming !== 'off'}
                aria-label="Cycle Social Crop Mask"
                title={`Social & Cinema Framing Mask: ${socialFramingPreset.label} — click to cycle (Off · 9:16 · 4:5 · 1:1 · 2.39:1)`}
                className={`h-7 px-1.5 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all whitespace-nowrap shrink-0 border ${
                  socialFraming !== 'off'
                    ? 'studio-accent-active'
                    : 'studio-ghost border-transparent'
                }`}
              >
                <SocialCropIcon className="w-3.5 h-3.5" />
                <span className="font-mono text-[10.5px]">{socialFramingPreset.shortLabel}</span>
              </button>

              <button
                type="button"
                onClick={toggleScopesOverlay}
                aria-pressed={showScopesOverlay}
                aria-label="Scopes"
                title="Toggle live Broadcast Scopes HUD"
                className={`h-7 px-1.5 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all whitespace-nowrap shrink-0 border ${
                  showScopesOverlay
                    ? 'studio-accent-active'
                    : 'studio-ghost border-transparent'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">Scopes</span>
              </button>

              <button
                type="button"
                data-testid="exposure-assist-btn"
                onClick={cycleExposureAssistMode}
                aria-pressed={exposureAssistMode !== 'off'}
                aria-label="Cycle Monitor Exposure Assist"
                title="Exposure Assist: Click to cycle Off → Zebra Clipping (≥90 IRE) → False Color IRE Map"
                className={`h-7 px-1.5 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all whitespace-nowrap shrink-0 border ${
                  exposureAssistMode !== 'off'
                    ? 'studio-accent-active'
                    : 'studio-ghost border-transparent'
                }`}
              >
                <SunMedium className="w-3.5 h-3.5" />
                <span className="hidden xl:inline font-mono text-[10.5px]">
                  {exposureAssistMode === 'zebra'
                    ? 'Zebra'
                    : exposureAssistMode === 'false-color'
                      ? 'False'
                      : 'IRE'}
                </span>
              </button>

              <button
                type="button"
                data-testid="compare-grade-btn"
                onClick={() => setCompareMode((v) => !v)}
                aria-pressed={compareMode}
                aria-label="Toggle A/B Color Grade Wipe Compare"
                title="A/B Split-Screen Color Grade Compare (Before Raw vs After Grade)"
                className={`h-7 px-1.5 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all whitespace-nowrap shrink-0 border ${
                  compareMode
                    ? 'studio-accent-active'
                    : 'studio-ghost border-transparent'
                }`}
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">A/B</span>
              </button>

              <button
                type="button"
                data-testid="monitor-eyedropper-btn"
                onClick={() => {
                  setEyedropperActive((prev) => {
                    const next = !prev;
                    if (next) {
                      setEyedropperPinned(false);
                      requestAnimationFrame(() => sampleCanvasAtNorm(0.5, 0.5));
                    }
                    return next;
                  });
                }}
                aria-pressed={eyedropperActive}
                aria-label="Toggle Pixel Color Eyedropper"
                title="Cinema Monitor Color Sampler & Auto White Balance Eyedropper"
                className={`h-7 px-1.5 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all whitespace-nowrap shrink-0 border ${
                  eyedropperActive
                    ? 'studio-accent-active'
                    : 'studio-ghost border-transparent'
                }`}
              >
                <Pipette className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">Pick</span>
              </button>

              <button
                type="button"
                onClick={handleCaptureSnapshot}
                aria-label="Capture PNG Frame Snapshot"
                title="Capture PNG Frame Snapshot"
                className={`h-7 px-2 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all whitespace-nowrap shrink-0 border ${
                  snapshotSaved
                    ? 'bg-emerald-500/20 text-emerald-500 border-emerald-500/40'
                    : 'studio-ghost border-transparent'
                }`}
              >
                {snapshotSaved ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                data-testid="theater-mode-btn"
                onClick={() => setTheaterMode((v) => !v)}
                aria-pressed={theaterMode}
                aria-label={theaterMode ? 'Exit Theater Preview' : 'Theater Preview'}
                title={theaterMode ? 'Exit Theater Preview (Esc)' : 'Expand Cinema Theater Preview'}
                className={`h-7 px-2 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all whitespace-nowrap shrink-0 border ${
                  theaterMode
                    ? 'studio-accent-active'
                    : 'studio-ghost border-transparent'
                }`}
              >
                {theaterMode ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
