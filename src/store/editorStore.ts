import { create } from 'zustand';
import { isLocalServerOrigin } from '../utils/runtimeEnv';
import {
  type AspectRatioKey,
  type Asset,
  ASPECT_RATIO_DIMENSIONS,
  type AudioMaster,
  type Clip,
  type ClipEffect,
  type KeyframePoint,
  type MasterGrade,
  parseProjectDocument,
  type StarEditProject,
  type TransitionType,
} from '../schema/projectSchema';
import { snapCloseGaps, type TimelineValidationReport, validateTimeline } from '../schema/validator';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import { DEFAULT_SHOW_CANVAS_TRANSFORM } from '../utils/sceneStoryboard';
import {
  addReferenceStill,
  clampWipePct,
  cloneMasterGrade,
  createReferenceStill,
  removeReferenceStill,
  type ReferenceStill,
  type StillWipeMode,
} from '../utils/referenceStills';
import {
  nextExposureAssistMode,
  type ExposureAssistMode,
} from '../utils/scopeStats';
import type {
  EngineAdapter,
  GpuBackendPreference,
  RenderFrameMetrics,
  SfxPreset,
} from '../engine/EngineAdapter';
import { createEngineAdapter } from '../engine/EngineFactory';
import { dispatchMcpTool, type McpToolDispatchResult } from '../mcp/mcpTools';
import { buildCaptionClipsFromSrt, parseSrt } from '../engine/srtParser';
import {
  buildFreezeFrameClip,
  computeMagneticSnap,
  computeShuttleRate,
  type TimelineToolMode,
} from '../engine/nleEditing';
import {
  computeBatchClipMove,
  computeRateStretch,
  computeRippleTrim,
  computeRippleTrimToPlayhead,
  findAdjacentEditPoint,
  retimeClipKeyframe,
} from '../engine/proTimelineOps';
import { useWindowStore } from './windowStore';
import { getAiProviderPayload, useSettingsStore } from './settingsStore';

export interface McpLogEntry {
  id: string;
  timestamp: string;
  source: 'studio' | 'http-mcp';
  tool: string;
  ok: boolean;
  summary: string;
  data: Record<string, unknown>;
}

interface EditorState {
  // Core declarative .staredit.json store + Undo/Redo
  project: StarEditProject;
  past: StarEditProject[];
  future: StarEditProject[];
  validation: TimelineValidationReport;

  // Pluggable EngineAdapter (WebEngineAdapter now -> TauriRustAdapter later)
  engine: EngineAdapter;
  gpuBackendPreference: GpuBackendPreference;

  // Transport & viewport
  currentTimeSec: number;
  isPlaying: boolean;
  playbackRate: number;
  masterMuted: boolean;
  loop: boolean;
  showSafeZones: boolean;
  showScopesOverlay: boolean;
  exposureAssistMode: ExposureAssistMode;
  showCanvasTransform: boolean;
  previewCanvasEl: HTMLCanvasElement | null;
  lastRenderMetrics: RenderFrameMetrics | null;

  // Selection, NLE tool & timeline view
  timelineTool: TimelineToolMode;
  selectedTrackId: string | null;
  selectedClipId: string | null;
  selectedClipIds: string[];
  clipboardClip: Clip | null;
  timelineZoom: number; // pixels per second
  snapToBeats: boolean;
  activeSnapGuideSec: number | null;
  workArea: { inSec: number; outSec: number } | null;

  // Color Grading Reference Stills & Live Wipe Compare
  referenceStills: ReferenceStill[];
  activeStillId: string | null;
  stillWipeMode: StillWipeMode;
  stillWipeSplitPct: number;

  // Modals & MCP live sync
  contactSheetOpen: boolean;
  contactSheetGrid: { cols: number; rows: number };
  exportModalOpen: boolean;
  mcpConnected: boolean;
  mcpLogs: McpLogEntry[];

  // Actions
  setGpuBackend: (pref: GpuBackendPreference) => void;
  setPreviewCanvasEl: (canvas: HTMLCanvasElement | null) => void;
  toggleScopesOverlay: () => void;
  setExposureAssistMode: (mode: ExposureAssistMode) => void;
  cycleExposureAssistMode: () => void;
  toggleCanvasTransform: () => void;
  setTimelineTool: (tool: TimelineToolMode) => void;
  setCurrentTimeSec: (t: number) => void;
  stepFrames: (deltaFrames: number) => void;
  togglePlay: () => void;
  setIsPlaying: (playing: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  shuttlePlayback: (key: 'j' | 'k' | 'l') => void;
  toggleMasterMute: () => void;
  toggleSafeZones: () => void;
  toggleSnapToBeats: () => void;
  clearSnapGuide: () => void;
  setTimelineZoom: (pxPerSec: number) => void;
  selectClip: (trackId: string | null, clipId: string | null) => void;
  setSelectedClipIds: (clipIds: string[], primaryTrackId?: string | null) => void;
  toggleClipSelection: (trackId: string, clipId: string) => void;
  selectTrackClips: (trackId: string) => void;
  selectAllUnlockedClips: () => void;
  applyBatchClipTransform: (mutator: (project: StarEditProject, clipIds: string[]) => StarEditProject) => void;
  setLastRenderMetrics: (m: RenderFrameMetrics) => void;

  // Transactional mutations (push to Undo/Redo + sync to Express MCP server)
  commitProject: (next: StarEditProject, pushToServer?: boolean) => void;
  applyServerProject: (next: StarEditProject, logEntry?: McpLogEntry) => void;
  undo: () => void;
  redo: () => void;

  // Project settings & markers
  setAspectRatio: (aspect: AspectRatioKey) => void;
  setFps: (fps: 24 | 30 | 60 | 120) => void;
  setProjectTitle: (title: string) => void;
  setBpm: (bpm: number) => void;
  addMarker: (label?: string, timeSec?: number, color?: string) => void;
  updateMarker: (
    markerId: string,
    patch: Partial<{ label: string; color: string; timeSec: number }>,
  ) => void;
  removeMarker: (markerId: string) => void;
  loadProjectJson: (rawJson: string) => { ok: boolean; error?: string };
  resetDemoProject: () => void;
  fixTimelineGaps: () => void;

  // Track & Clip operations
  addTrack: (kind: 'visual' | 'scene3d' | 'audio') => void;
  setWorkAreaIn: (timeSec?: number) => void;
  setWorkAreaOut: (timeSec?: number) => void;
  clearWorkArea: () => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackSolo: (trackId: string) => void;
  toggleTrackLock: (trackId: string) => void;
  renameTrack: (trackId: string, name: string) => void;
  updateTrackGain: (trackId: string, gainDb: number) => void;
  updateClip: (clipId: string, updater: (clip: Clip) => Clip) => void;
  moveClip: (clipId: string, newStartSec: number) => void;
  moveClipsBatch: (clipIds: string[], deltaSec: number) => void;
  nudgeSelectedClips: (deltaFrames: number) => void;
  moveClipToTrack: (clipId: string, targetTrackId: string, newStartSec: number) => void;
  trimClip: (clipId: string, newStartSec: number, newDurationSec: number) => void;
  rippleTrimClip: (clipId: string, newDurationSec: number) => void;
  rateStretchClip: (
    clipId: string,
    origDurationSec: number,
    origSpeed: number | undefined,
    newDurationSec: number,
  ) => void;
  rippleTrimToPlayhead: (edge: 'head' | 'tail') => void;
  splitClipAt: (clipId: string, splitTimeSec: number) => void;
  splitAllTracksAt: (splitTimeSec?: number) => void;
  splitSelectedClip: () => void;
  jumpToAdjacentEdit: (direction: 'prev' | 'next') => void;
  toggleClipDisabled: (clipId?: string) => void;
  setClipLabelColor: (clipId: string, labelColor: Clip['labelColor']) => void;
  retimeKeyframe: (clipId: string, oldTimeSec: number, newTimeSec: number) => void;
  copySelectedClip: () => void;
  pasteClipboardClip: () => void;
  freezeFrameSelectedClip: () => void;
  duplicateSelectedClip: () => void;
  rippleDeleteSelectedClip: () => void;
  deleteSelectedClips: (ripple?: boolean) => void;
  deleteClip: (clipId: string) => void;
  importSrtCaptions: (srtText: string, accentColor?: string) => { ok: boolean; count: number; error?: string };
  addClipFromRegistry: (kind: 'shader' | 'template' | 'scene3d' | 'sfx', presetId: string, label: string) => void;
  addUploadedAssetClip: (asset: Asset) => void;
  setClipTransition: (clipId: string, type: TransitionType | null, durationSec?: number) => void;
  setKeyframe: (clipId: string, property: string, point: KeyframePoint) => void;
  toggleKeyframeAtPlayhead: (clipId: string, property: string, currentValue: number) => void;
  removeKeyframe: (clipId: string, property: string, index: number) => void;
  addEffectToClip: (clipId: string, effect: ClipEffect) => void;
  toggleClipEffect: (clipId: string, index: number) => void;
  removeClipEffect: (clipId: string, index: number) => void;
  updateMasterGrade: (patch: Partial<MasterGrade>) => void;
  grabReferenceStill: (label?: string) => ReferenceStill | null;
  setActiveStillId: (stillId: string | null) => void;
  setStillWipeMode: (mode: StillWipeMode) => void;
  setStillWipeSplitPct: (pct: number) => void;
  applyReferenceStillGrade: (stillId: string) => void;
  removeReferenceStillById: (stillId: string) => void;
  clearReferenceStills: () => void;
  updateAudioMaster: (patch: Partial<AudioMaster>) => void;

  // Audio & MCP
  runBeatDetection: () => Promise<void>;
  previewSfx: (preset: SfxPreset) => void;
  previewVoiceover: (text: string, speaker?: string, rate?: number, pitch?: number, assetUrl?: string) => void;
  addVocalDialogClip: (speaker: string, text: string, rate?: number, pitch?: number) => void;
  synthesizeAiSpeechLine: (opts: {
    clipId?: string;
    text: string;
    speaker?: string;
    voiceName?: string;
    style?: string;
    startSec?: number;
  }) => Promise<{ ok: boolean; clipId?: string; voiceName?: string; error?: string; code?: string }>;
  synthesizeAllDemoDialogs: (
    forceRegenerate?: boolean,
  ) => Promise<{ ok: boolean; generatedCount?: number; error?: string; code?: string }>;
  transcribeAudioWithAiStt: (opts: {
    assetId?: string;
    audioBase64?: string;
    filename?: string;
    mimeType?: string;
    startSec?: number;
    speaker?: string;
    accentColor?: string;
    language?: string;
  }) => Promise<{ ok: boolean; cueCount?: number; text?: string; error?: string; code?: string }>;
  runMcpTool: (toolName: string, args: Record<string, unknown>) => Promise<McpToolDispatchResult>;
  setMcpConnected: (connected: boolean) => void;
  openContactSheet: (cols?: number, rows?: number) => void;
  closeContactSheet: () => void;
  setExportModalOpen: (open: boolean) => void;
}

const initialProject = createStarEditIntroProject();
const initialBackendPref = useSettingsStore.getState().prefs.gpuBackendPreference ?? 'auto';
const initialEngine: EngineAdapter = createEngineAdapter(initialBackendPref);

async function syncProjectToServer(project: StarEditProject): Promise<void> {
  const { activeProjectId, instanceId } = useWindowStore.getState();
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('staredit-live-sync-v2');
      ch.postMessage({
        type: 'project_updated',
        projectId: activeProjectId,
        instanceId,
        project,
      });
      ch.close();
    }
  } catch {
    // BroadcastChannel optional
  }

  if (!isLocalServerOrigin()) return;
  try {
    await fetch(`/api/state?project=${encodeURIComponent(activeProjectId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project, instanceId }),
    });
  } catch {
    // Non-fatal in offline/local fallback
  }
}

export const useEditorStore = create<EditorState>((set, get) => ({
  project: initialProject,
  past: [],
  future: [],
  validation: validateTimeline(initialProject),
  engine: initialEngine,
  gpuBackendPreference: initialBackendPref,

  currentTimeSec: 0.4,
  isPlaying: false,
  playbackRate: 1,
  masterMuted: false,
  loop: true,
  showSafeZones: false,
  showScopesOverlay: false,
  exposureAssistMode: 'off',
  showCanvasTransform: DEFAULT_SHOW_CANVAS_TRANSFORM,
  previewCanvasEl: null,
  lastRenderMetrics: null,

  timelineTool: 'select',
  selectedTrackId: 'track_mograph',
  selectedClipId: 'intro_title_1',
  selectedClipIds: ['intro_title_1'],
  clipboardClip: null,
  timelineZoom: 44,
  snapToBeats: true,
  activeSnapGuideSec: null,
  workArea: null,

  referenceStills: [],
  activeStillId: null,
  stillWipeMode: 'vertical',
  stillWipeSplitPct: 50,

  contactSheetOpen: false,
  contactSheetGrid: { cols: 3, rows: 3 },
  exportModalOpen: false,
  mcpConnected: false,
  mcpLogs: [],

  setGpuBackend: (pref) => {
    const prevEngine = get().engine;
    prevEngine.stopAudio();
    prevEngine.dispose();
    const nextEngine = createEngineAdapter(pref);
    useSettingsStore.getState().updatePrefs({ gpuBackendPreference: pref });
    set({ engine: nextEngine, gpuBackendPreference: pref });
  },

  setPreviewCanvasEl: (canvas) => set({ previewCanvasEl: canvas }),
  toggleScopesOverlay: () => set((s) => ({ showScopesOverlay: !s.showScopesOverlay })),
  setExposureAssistMode: (mode) => set({ exposureAssistMode: mode }),
  cycleExposureAssistMode: () =>
    set((s) => ({ exposureAssistMode: nextExposureAssistMode(s.exposureAssistMode) })),
  toggleCanvasTransform: () => set((s) => ({ showCanvasTransform: !s.showCanvasTransform })),
  setTimelineTool: (tool) => set({ timelineTool: tool }),

  setCurrentTimeSec: (t) => {
    const dur = get().project.project.durationSec;
    const clamped = Math.max(0, Math.min(dur - 0.001, t));
    set({ currentTimeSec: clamped });
  },

  stepFrames: (deltaFrames) => {
    const { currentTimeSec, project } = get();
    const step = deltaFrames / project.project.fps;
    const next = Math.max(0, Math.min(project.project.durationSec - 0.001, currentTimeSec + step));
    set({ currentTimeSec: Number(next.toFixed(4)), isPlaying: false });
  },

  togglePlay: () => {
    const { isPlaying, engine } = get();
    if (isPlaying) {
      engine.stopAudio();
      set({ isPlaying: false });
    } else {
      engine.unlockAudioAndSpeech();
      set((s) => ({ isPlaying: true, playbackRate: s.playbackRate === 0 ? 1 : s.playbackRate }));
    }
  },

  setIsPlaying: (playing) => {
    if (!playing) {
      get().engine.stopAudio();
    } else {
      get().engine.unlockAudioAndSpeech();
    }
    set({ isPlaying: playing });
  },

  setPlaybackRate: (rate) => {
    const clamped = Math.max(-4, Math.min(4, rate));
    set({ playbackRate: clamped === 0 ? 1 : clamped });
  },

  shuttlePlayback: (key) => {
    const { playbackRate, isPlaying, engine } = get();
    const next = computeShuttleRate(playbackRate, isPlaying, key);
    if (!next.isPlaying) engine.stopAudio();
    set({ isPlaying: next.isPlaying, playbackRate: next.playbackRate });
  },

  toggleMasterMute: () => {
    const { masterMuted, engine } = get();
    if (!masterMuted) engine.stopAudio();
    set({ masterMuted: !masterMuted });
  },

  toggleSafeZones: () => set((s) => ({ showSafeZones: !s.showSafeZones })),
  toggleSnapToBeats: () => set((s) => ({ snapToBeats: !s.snapToBeats })),
  clearSnapGuide: () => set({ activeSnapGuideSec: null }),
  setTimelineZoom: (pxPerSec) => set({ timelineZoom: Math.max(16, Math.min(180, pxPerSec)) }),
  selectClip: (trackId, clipId) =>
    set({
      selectedTrackId: trackId,
      selectedClipId: clipId,
      selectedClipIds: clipId ? [clipId] : [],
    }),
  setSelectedClipIds: (clipIds, primaryTrackId) => {
    const unique = Array.from(new Set(clipIds));
    const primaryId = unique[0] ?? null;
    let resolvedTrack = primaryTrackId ?? get().selectedTrackId;
    if (primaryId && !primaryTrackId) {
      const tr = get().project.tracks.find((t) => t.clips.some((c) => c.id === primaryId));
      resolvedTrack = tr?.id ?? null;
    }
    set({
      selectedClipIds: unique,
      selectedClipId: primaryId,
      selectedTrackId: primaryId ? resolvedTrack : null,
    });
  },
  toggleClipSelection: (trackId, clipId) => {
    const cur = get().selectedClipIds;
    const exists = cur.includes(clipId);
    const nextIds = exists ? cur.filter((id) => id !== clipId) : [...cur, clipId];
    set({
      selectedClipIds: nextIds,
      selectedClipId: nextIds.length > 0 ? nextIds[nextIds.length - 1] : null,
      selectedTrackId: nextIds.length > 0 ? trackId : null,
    });
  },
  selectTrackClips: (trackId) => {
    const track = get().project.tracks.find((t) => t.id === trackId);
    if (!track || track.clips.length === 0) return;
    const ids = track.clips.map((c) => c.id);
    set({
      selectedTrackId: track.id,
      selectedClipId: ids[0] ?? null,
      selectedClipIds: ids,
    });
  },
  selectAllUnlockedClips: () => {
    const ids: string[] = [];
    let firstTrack: string | null = null;
    for (const tr of get().project.tracks) {
      if (tr.locked) continue;
      for (const c of tr.clips) {
        if (!firstTrack) firstTrack = tr.id;
        ids.push(c.id);
      }
    }
    set({
      selectedClipIds: ids,
      selectedClipId: ids[0] ?? null,
      selectedTrackId: firstTrack,
    });
  },
  applyBatchClipTransform: (mutator) => {
    const { project, selectedClipIds, commitProject } = get();
    if (selectedClipIds.length === 0) return;
    const next = mutator(structuredClone(project), selectedClipIds);
    commitProject(next);
  },
  setLastRenderMetrics: (m) => set({ lastRenderMetrics: m }),

  commitProject: (next, pushToServer = true) => {
    const prev = get().project;
    const past = [...get().past, structuredClone(prev)];
    if (past.length > 50) past.shift();
    const validation = validateTimeline(next);
    set({ project: next, past, future: [], validation });
    if (pushToServer) {
      void syncProjectToServer(next);
    }
  },

  applyServerProject: (next, logEntry) => {
    const validation = validateTimeline(next);
    set((s) => {
      const hasCurrentSelection =
        s.selectedClipId !== null &&
        next.tracks.some((tr) => tr.clips.some((c) => c.id === s.selectedClipId));

      let nextTrackId = s.selectedTrackId;
      let nextClipId = s.selectedClipId;
      if (!hasCurrentSelection) {
        const preferredTrack =
          next.tracks.find((tr) => tr.id === 'track_mograph' && tr.clips.length > 0) ??
          next.tracks.find((tr) => tr.clips.length > 0);
        nextTrackId = preferredTrack?.id ?? null;
        nextClipId = preferredTrack?.clips[0]?.id ?? null;
      }

      return {
        project: next,
        validation,
        selectedTrackId: nextTrackId,
        selectedClipId: nextClipId,
        currentTimeSec: Math.min(s.currentTimeSec, Math.max(0, next.project.durationSec - 0.05)),
        mcpLogs: logEntry ? [logEntry, ...s.mcpLogs].slice(0, 60) : s.mcpLogs,
      };
    });
  },

  undo: () => {
    const { past, future, project } = get();
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    const nextPast = past.slice(0, -1);
    const nextFuture = [structuredClone(project), ...future];
    set({
      project: previous,
      past: nextPast,
      future: nextFuture,
      validation: validateTimeline(previous),
    });
    void syncProjectToServer(previous);
  },

  redo: () => {
    const { past, future, project } = get();
    if (future.length === 0) return;
    const next = future[0];
    const nextFuture = future.slice(1);
    const nextPast = [...past, structuredClone(project)];
    set({
      project: next,
      past: nextPast,
      future: nextFuture,
      validation: validateTimeline(next),
    });
    void syncProjectToServer(next);
  },

  setAspectRatio: (aspect) => {
    const dims = ASPECT_RATIO_DIMENSIONS[aspect];
    const next = structuredClone(get().project);
    next.project.width = dims.width;
    next.project.height = dims.height;
    get().commitProject(next);
  },

  setFps: (fps) => {
    const next = structuredClone(get().project);
    next.project.fps = fps;
    get().commitProject(next);
  },

  setProjectTitle: (title) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const next = structuredClone(get().project);
    next.project.title = trimmed;
    get().commitProject(next);
  },

  setBpm: (bpm) => {
    const safeBpm = Math.max(40, Math.min(240, bpm));
    const next = structuredClone(get().project);
    next.project.bpm = safeBpm;
    const step = 60 / safeBpm;
    const markers: number[] = [];
    for (let t = 0; t <= next.project.durationSec + 1e-4; t += step) {
      markers.push(Number(t.toFixed(3)));
    }
    next.project.beatMarkersSec = markers;
    get().commitProject(next);
  },

  addMarker: (label, timeSec, color = '#38BDF8') => {
    const t = Number(Math.max(0, timeSec ?? get().currentTimeSec).toFixed(2));
    const next = structuredClone(get().project);
    const existing = next.project.markers ?? [];
    const markerLabel = label?.trim() || `Chapter ${existing.length + 1}`;
    existing.push({
      id: `m_${Date.now().toString(36)}`,
      timeSec: t,
      label: markerLabel,
      color,
    });
    existing.sort((a, b) => a.timeSec - b.timeSec);
    next.project.markers = existing;
    get().commitProject(next);
  },

  updateMarker: (markerId, patch) => {
    const next = structuredClone(get().project);
    const list = next.project.markers ?? [];
    const idx = list.findIndex((m) => m.id === markerId);
    if (idx === -1) return;
    const current = list[idx];
    const nextLabel =
      patch.label !== undefined
        ? patch.label.replace(/\s+/g, ' ').trim().slice(0, 60) || current.label
        : current.label;
    const nextTime =
      patch.timeSec !== undefined
        ? Number(Math.max(0, Math.min(next.project.durationSec, patch.timeSec)).toFixed(2))
        : current.timeSec;
    list[idx] = {
      ...current,
      label: nextLabel,
      color: patch.color ?? current.color,
      timeSec: nextTime,
    };
    list.sort((a, b) => a.timeSec - b.timeSec);
    next.project.markers = list;
    get().commitProject(next);
  },

  removeMarker: (markerId) => {
    const next = structuredClone(get().project);
    next.project.markers = (next.project.markers ?? []).filter((m) => m.id !== markerId);
    get().commitProject(next);
  },

  loadProjectJson: (rawJson) => {
    try {
      const parsed = JSON.parse(rawJson);
      const checked = parseProjectDocument(parsed);
      if (!checked.ok || !checked.data) {
        const msg = checked.errors?.map((e) => `${e.path}: ${e.message}`).join('; ') || 'Invalid schema';
        return { ok: false, error: msg };
      }
      get().commitProject(checked.data);
      set({ currentTimeSec: 0, selectedClipId: null, selectedTrackId: null });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON' };
    }
  },

  resetDemoProject: () => {
    const demo = createStarEditIntroProject();
    get().commitProject(demo);
    set({ currentTimeSec: 0, selectedTrackId: 'track_mograph', selectedClipId: 'intro_title_1' });
  },

  fixTimelineGaps: () => {
    const fixed = snapCloseGaps(get().project);
    get().commitProject(fixed);
  },

  addTrack: (kind) => {
    const next = structuredClone(get().project);
    const sameKindCount = next.tracks.filter((t) => t.kind === kind).length;
    const maxZ = next.tracks.reduce((m, t) => Math.max(m, t.zIndex), 0);
    const id = `track_${kind}_${Date.now().toString(36).slice(-4)}`;
    const name =
      kind === 'visual'
        ? `Visual Overlay ${sameKindCount + 1}`
        : kind === 'scene3d'
          ? `3D Stage ${sameKindCount + 1}`
          : `Audio Bus ${sameKindCount + 1}`;
    next.tracks.push({
      id,
      name,
      kind,
      zIndex: kind === 'audio' ? 0 : maxZ + 1,
      bus: kind === 'audio' ? 'sfx' : undefined,
      muted: false,
      solo: false,
      locked: false,
      gainDb: 0,
      clips: [],
    });
    get().commitProject(next);
    set({ selectedTrackId: id });
  },

  setWorkAreaIn: (timeSec) => {
    const t = Number(Math.max(0, timeSec ?? get().currentTimeSec).toFixed(2));
    const dur = get().project.project.durationSec;
    const existing = get().workArea;
    const outSec = existing && existing.outSec > t + 0.25 ? existing.outSec : Math.min(dur, Number((t + 4).toFixed(2)));
    set({ workArea: { inSec: t, outSec: Math.max(t + 0.25, outSec) } });
  },

  setWorkAreaOut: (timeSec) => {
    const dur = get().project.project.durationSec;
    const t = Number(Math.min(dur, Math.max(0.25, timeSec ?? get().currentTimeSec)).toFixed(2));
    const existing = get().workArea;
    const inSec = existing && existing.inSec < t - 0.25 ? existing.inSec : Math.max(0, Number((t - 4).toFixed(2)));
    set({ workArea: { inSec: Math.min(inSec, t - 0.25), outSec: t } });
  },

  clearWorkArea: () => set({ workArea: null }),

  toggleTrackMute: (trackId) => {
    const next = structuredClone(get().project);
    const t = next.tracks.find((tr) => tr.id === trackId);
    if (!t) return;
    t.muted = !t.muted;
    get().commitProject(next);
  },

  toggleTrackSolo: (trackId) => {
    const next = structuredClone(get().project);
    const t = next.tracks.find((tr) => tr.id === trackId);
    if (!t) return;
    t.solo = !t.solo;
    get().commitProject(next);
  },

  toggleTrackLock: (trackId) => {
    const next = structuredClone(get().project);
    const t = next.tracks.find((tr) => tr.id === trackId);
    if (!t) return;
    t.locked = !t.locked;
    get().commitProject(next);
  },

  renameTrack: (trackId, name) => {
    const trimmed = name.trim().slice(0, 42);
    if (!trimmed) return;
    const next = structuredClone(get().project);
    const t = next.tracks.find((tr) => tr.id === trackId);
    if (!t || t.name === trimmed) return;
    t.name = trimmed;
    get().commitProject(next);
  },

  updateTrackGain: (trackId, gainDb) => {
    const next = structuredClone(get().project);
    const t = next.tracks.find((tr) => tr.id === trackId);
    if (!t) return;
    t.gainDb = Math.max(-60, Math.min(12, gainDb));
    get().commitProject(next);
  },

  updateClip: (clipId, updater) => {
    const next = structuredClone(get().project);
    for (const track of next.tracks) {
      const idx = track.clips.findIndex((c) => c.id === clipId);
      if (idx !== -1) {
        if (track.locked) return;
        track.clips[idx] = updater(track.clips[idx]);
        get().commitProject(next);
        return;
      }
    }
  },

  moveClip: (clipId, newStartSec) => {
    const { snapToBeats, project, currentTimeSec, timelineZoom } = get();
    let clipDur = 0;
    for (const tr of project.tracks) {
      const found = tr.clips.find((c) => c.id === clipId);
      if (found) {
        clipDur = found.durationSec;
        break;
      }
    }
    const thresholdSec = Math.max(0.08, Math.min(0.24, 10 / Math.max(16, timelineZoom)));
    const snap = computeMagneticSnap(newStartSec, project, {
      excludeClipId: clipId,
      playheadSec: currentTimeSec,
      thresholdSec,
      snapEnabled: snapToBeats,
      clipDurationSec: clipDur,
    });
    set({ activeSnapGuideSec: snap.snapGuideSec });
    get().updateClip(clipId, (c) => ({ ...c, startSec: snap.snappedSec }));
  },

  moveClipToTrack: (clipId, targetTrackId, newStartSec) => {
    const { project, snapToBeats, currentTimeSec, timelineZoom } = get();
    const next = structuredClone(project);
    const dstTrack = next.tracks.find((t) => t.id === targetTrackId);
    if (!dstTrack || dstTrack.locked) return;

    let srcTrackIdx = -1;
    let clipIdx = -1;
    for (let ti = 0; ti < next.tracks.length; ti++) {
      const ci = next.tracks[ti].clips.findIndex((c) => c.id === clipId);
      if (ci !== -1) {
        srcTrackIdx = ti;
        clipIdx = ci;
        break;
      }
    }
    if (srcTrackIdx === -1 || clipIdx === -1) return;
    const srcTrack = next.tracks[srcTrackIdx];
    if (srcTrack.locked) return;

    const clip = srcTrack.clips[clipIdx];
    // Prevent placing audio clips on visual/3d tracks or vice versa
    const isAudioClip = clip.kind === 'audio';
    const isAudioTrack = dstTrack.kind === 'audio';
    if (isAudioClip !== isAudioTrack) return;

    const thresholdSec = Math.max(0.08, Math.min(0.24, 10 / Math.max(16, timelineZoom)));
    const snap = computeMagneticSnap(newStartSec, project, {
      excludeClipId: clipId,
      playheadSec: currentTimeSec,
      thresholdSec,
      snapEnabled: snapToBeats,
      clipDurationSec: clip.durationSec,
    });

    srcTrack.clips.splice(clipIdx, 1);
    clip.startSec = snap.snappedSec;
    dstTrack.clips.push(clip);
    dstTrack.clips.sort((a, b) => a.startSec - b.startSec);
    set({ activeSnapGuideSec: snap.snapGuideSec, selectedTrackId: dstTrack.id, selectedClipId: clip.id });
    get().commitProject(next);
  },

  trimClip: (clipId, newStartSec, newDurationSec) => {
    const { snapToBeats, project, currentTimeSec, timelineZoom } = get();
    const thresholdSec = Math.max(0.08, Math.min(0.2, 8 / Math.max(16, timelineZoom)));
    const endSnap = computeMagneticSnap(newStartSec + newDurationSec, project, {
      excludeClipId: clipId,
      playheadSec: currentTimeSec,
      thresholdSec,
      snapEnabled: snapToBeats,
    });
    const finalStart = Number(Math.max(0, newStartSec).toFixed(3));
    const finalDuration =
      endSnap.snapGuideSec !== null && endSnap.snappedSec > finalStart + 0.2
        ? Number((endSnap.snappedSec - finalStart).toFixed(3))
        : Number(Math.max(0.2, newDurationSec).toFixed(3));
    set({ activeSnapGuideSec: endSnap.snapGuideSec });
    get().updateClip(clipId, (c) => ({
      ...c,
      startSec: finalStart,
      durationSec: finalDuration,
    }));
  },

  moveClipsBatch: (clipIds, deltaSec) => {
    const { project } = get();
    if (clipIds.length === 0 || Math.abs(deltaSec) < 0.0005) return;
    const next = structuredClone(project);
    next.tracks = computeBatchClipMove(next.tracks, clipIds, deltaSec);
    const maxEnd = next.tracks.reduce(
      (m, tr) => tr.clips.reduce((cm, c) => Math.max(cm, c.startSec + c.durationSec), m),
      next.project.durationSec,
    );
    next.project.durationSec = Number(maxEnd.toFixed(3));
    get().commitProject(next);
  },

  nudgeSelectedClips: (deltaFrames) => {
    const { selectedClipIds, selectedClipId, project } = get();
    const ids = selectedClipIds.length > 0 ? selectedClipIds : selectedClipId ? [selectedClipId] : [];
    if (ids.length === 0) return;
    const deltaSec = deltaFrames / Math.max(1, project.project.fps);
    get().moveClipsBatch(ids, deltaSec);
  },

  rippleTrimClip: (clipId, newDurationSec) => {
    const { project } = get();
    const next = structuredClone(project);
    const tr = next.tracks.find((t) => t.clips.some((c) => c.id === clipId));
    if (!tr || tr.locked) return;
    tr.clips = computeRippleTrim(tr, clipId, newDurationSec);
    const maxEnd = tr.clips.reduce(
      (m, c) => Math.max(m, c.startSec + c.durationSec),
      next.project.durationSec,
    );
    next.project.durationSec = Number(maxEnd.toFixed(3));
    get().commitProject(next);
  },

  rateStretchClip: (clipId, origDurationSec, origSpeed, newDurationSec) => {
    const stretched = computeRateStretch(origDurationSec, origSpeed, newDurationSec);
    get().updateClip(clipId, (c) => ({
      ...c,
      durationSec: stretched.durationSec,
      speed: stretched.speed,
    }));
  },

  rippleTrimToPlayhead: (edge) => {
    const { project, currentTimeSec, selectedTrackId, selectedClipId } = get();
    const next = structuredClone(project);
    // Prefer the track of the selected clip, otherwise first unlocked track with a clip under playhead
    const preferredTrack =
      next.tracks.find((t) => selectedClipId && t.clips.some((c) => c.id === selectedClipId)) ??
      next.tracks.find((t) => t.id === selectedTrackId) ??
      next.tracks.find(
        (t) =>
          !t.locked &&
          t.clips.some(
            (c) => currentTimeSec > c.startSec + 0.05 && currentTimeSec < c.startSec + c.durationSec - 0.05,
          ),
      );
    if (!preferredTrack) return;

    const res = computeRippleTrimToPlayhead(preferredTrack, currentTimeSec, edge);
    if (!res.mutated) return;
    preferredTrack.clips = res.clips;
    get().commitProject(next);
    set({
      currentTimeSec: res.newPlayheadSec,
      selectedTrackId: preferredTrack.id,
      selectedClipId: res.affectedClipId,
      selectedClipIds: res.affectedClipId ? [res.affectedClipId] : [],
    });
  },

  splitClipAt: (clipId, splitTimeSec) => {
    const { project } = get();
    const hist = { project: structuredClone(project), past: [], future: [] };
    const res = dispatchMcpTool(hist, 'clip_split', {
      clipId,
      splitTimeSec: Number(splitTimeSec.toFixed(3)),
    });
    if (res.ok && res.mutated) {
      get().commitProject(hist.project);
    }
  },

  splitAllTracksAt: (splitTimeSec) => {
    const { project, currentTimeSec } = get();
    const cutSec = Number((splitTimeSec ?? currentTimeSec).toFixed(3));
    const hist = { project: structuredClone(project), past: [], future: [] };
    let anyMutated = false;

    for (const track of project.tracks) {
      if (track.locked) continue;
      const hit = track.clips.find(
        (c) => cutSec > c.startSec + 0.08 && cutSec < c.startSec + c.durationSec - 0.08,
      );
      if (hit) {
        const res = dispatchMcpTool(hist, 'clip_split', {
          clipId: hit.id,
          splitTimeSec: cutSec,
        });
        if (res.ok && res.mutated) anyMutated = true;
      }
    }

    if (anyMutated) {
      get().commitProject(hist.project);
    }
  },

  splitSelectedClip: () => {
    const { selectedClipId, currentTimeSec } = get();
    if (!selectedClipId) return;
    get().splitClipAt(selectedClipId, currentTimeSec);
  },

  jumpToAdjacentEdit: (direction) => {
    const { project, currentTimeSec } = get();
    const targetSec = findAdjacentEditPoint(project, currentTimeSec, direction);
    set({ isPlaying: false, currentTimeSec: targetSec });
  },

  toggleClipDisabled: (clipId) => {
    const { selectedClipIds, selectedClipId, project } = get();
    const targetIds = clipId
      ? [clipId]
      : selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [];
    if (targetIds.length === 0) return;

    const idSet = new Set(targetIds);
    const next = structuredClone(project);
    let mutated = false;
    for (const track of next.tracks) {
      if (track.locked) continue;
      for (const c of track.clips) {
        if (idSet.has(c.id)) {
          c.disabled = !c.disabled;
          mutated = true;
        }
      }
    }
    if (mutated) {
      get().commitProject(next);
    }
  },

  setClipLabelColor: (clipId, labelColor) => {
    get().updateClip(clipId, (c) => ({ ...c, labelColor }));
  },

  retimeKeyframe: (clipId, oldTimeSec, newTimeSec) => {
    get().updateClip(clipId, (c) => retimeClipKeyframe(c, oldTimeSec, newTimeSec));
  },

  copySelectedClip: () => {
    const { selectedClipId, project } = get();
    if (!selectedClipId) return;
    for (const track of project.tracks) {
      const found = track.clips.find((c) => c.id === selectedClipId);
      if (found) {
        set({ clipboardClip: structuredClone(found) });
        return;
      }
    }
  },

  pasteClipboardClip: () => {
    const { clipboardClip, project, selectedTrackId, currentTimeSec } = get();
    if (!clipboardClip) return;
    const next = structuredClone(project);
    const desiredKind = clipboardClip.kind === 'audio' ? 'audio' : clipboardClip.kind === 'scene3d' ? 'scene3d' : 'visual';
    const targetTrack =
      next.tracks.find((t) => t.id === selectedTrackId && !t.locked && (t.kind === 'audio') === (desiredKind === 'audio')) ??
      next.tracks.find((t) => !t.locked && (t.kind === 'audio') === (desiredKind === 'audio'));
    if (!targetTrack) return;

    const newId = `${clipboardClip.id}_p_${Date.now().toString(36).slice(-3)}`;
    const pasted: Clip = {
      ...structuredClone(clipboardClip),
      id: newId,
      name: `${clipboardClip.name ?? clipboardClip.id}`,
      startSec: Number(currentTimeSec.toFixed(3)),
    };
    targetTrack.clips.push(pasted);
    targetTrack.clips.sort((a, b) => a.startSec - b.startSec);
    next.project.durationSec = Number(
      Math.max(next.project.durationSec, pasted.startSec + pasted.durationSec).toFixed(3),
    );
    get().commitProject(next);
    set({ selectedTrackId: targetTrack.id, selectedClipId: newId });
  },

  freezeFrameSelectedClip: () => {
    const { selectedClipId, currentTimeSec, project } = get();
    if (!selectedClipId) return;
    const next = structuredClone(project);
    for (const track of next.tracks) {
      const idx = track.clips.findIndex((c) => c.id === selectedClipId);
      if (idx !== -1 && !track.locked) {
        const src = track.clips[idx];
        const insertAt =
          currentTimeSec >= src.startSec && currentTimeSec <= src.startSec + src.durationSec
            ? currentTimeSec
            : src.startSec + src.durationSec;
        const frozen = buildFreezeFrameClip(src, insertAt, 2.0);
        // Shift trailing clips on same track forward so freeze frame inserts cleanly without overlap
        for (const c of track.clips) {
          if (c.id !== src.id && c.startSec >= insertAt - 0.01) {
            c.startSec = Number((c.startSec + frozen.durationSec).toFixed(3));
          }
        }
        // If playhead is inside clip, split remaining tail after the freeze frame
        if (insertAt > src.startSec + 0.15 && insertAt < src.startSec + src.durationSec - 0.15) {
          const origEnd = src.startSec + src.durationSec;
          src.durationSec = Number((insertAt - src.startSec).toFixed(3));
          const tail: Clip = {
            ...structuredClone(src),
            id: `${src.id}_tail_${Date.now().toString(36).slice(-3)}`,
            startSec: Number((insertAt + frozen.durationSec).toFixed(3)),
            durationSec: Number((origEnd - insertAt).toFixed(3)),
          };
          track.clips.push(frozen, tail);
        } else {
          track.clips.push(frozen);
        }
        track.clips.sort((a, b) => a.startSec - b.startSec);
        const maxEnd = track.clips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), next.project.durationSec);
        next.project.durationSec = Number(maxEnd.toFixed(3));
        get().commitProject(next);
        set({ selectedTrackId: track.id, selectedClipId: frozen.id, currentTimeSec: frozen.startSec + 0.05 });
        return;
      }
    }
  },

  duplicateSelectedClip: () => {
    const { selectedClipId, project } = get();
    if (!selectedClipId) return;
    const next = structuredClone(project);
    for (const track of next.tracks) {
      const idx = track.clips.findIndex((c) => c.id === selectedClipId);
      if (idx !== -1 && !track.locked) {
        const src = track.clips[idx];
        const copyId = `${src.id}_copy_${Date.now().toString(36).slice(-3)}`;
        const copyStart = Number((src.startSec + src.durationSec).toFixed(3));
        const clone: Clip = {
          ...structuredClone(src),
          id: copyId,
          name: `${src.name ?? src.id} Copy`,
          startSec: copyStart,
        };
        track.clips.push(clone);
        next.project.durationSec = Number(
          Math.max(next.project.durationSec, copyStart + clone.durationSec).toFixed(3),
        );
        get().commitProject(next);
        set({ selectedTrackId: track.id, selectedClipId: copyId });
        return;
      }
    }
  },

  rippleDeleteSelectedClip: () => {
    const { selectedClipId, project } = get();
    if (!selectedClipId) return;
    const next = structuredClone(project);
    for (const track of next.tracks) {
      const idx = track.clips.findIndex((c) => c.id === selectedClipId);
      if (idx !== -1) {
        if (track.locked) return;
        const removed = track.clips[idx];
        const removedEnd = removed.startSec + removed.durationSec;
        track.clips.splice(idx, 1);
        for (const c of track.clips) {
          if (c.startSec >= removedEnd - 0.01) {
            c.startSec = Number(Math.max(0, c.startSec - removed.durationSec).toFixed(3));
          }
        }
        get().commitProject(next);
        set({ selectedClipId: null });
        return;
      }
    }
  },

  deleteSelectedClips: (ripple = false) => {
    const { selectedClipIds, selectedClipId, project } = get();
    const ids = selectedClipIds.length > 0 ? selectedClipIds : selectedClipId ? [selectedClipId] : [];
    if (ids.length === 0) return;
    if (ids.length === 1 && ripple) {
      get().rippleDeleteSelectedClip();
      return;
    }
    const idSet = new Set(ids);
    const next = structuredClone(project);
    let mutated = false;
    for (const track of next.tracks) {
      if (track.locked) continue;
      const before = track.clips.length;
      if (ripple) {
        // Ripple each removed clip from right to left so offsets stay accurate
        const removed = track.clips
          .filter((c) => idSet.has(c.id))
          .sort((a, b) => b.startSec - a.startSec);
        for (const rem of removed) {
          const remEnd = rem.startSec + rem.durationSec;
          track.clips = track.clips.filter((c) => c.id !== rem.id);
          for (const c of track.clips) {
            if (c.startSec >= remEnd - 0.01) {
              c.startSec = Number(Math.max(0, c.startSec - rem.durationSec).toFixed(3));
            }
          }
        }
      } else {
        track.clips = track.clips.filter((c) => !idSet.has(c.id));
      }
      if (track.clips.length !== before) mutated = true;
    }
    if (mutated) {
      get().commitProject(next);
      set({ selectedClipId: null, selectedClipIds: [] });
    }
  },

  deleteClip: (clipId) => {
    const next = structuredClone(get().project);
    for (const track of next.tracks) {
      const idx = track.clips.findIndex((c) => c.id === clipId);
      if (idx !== -1) {
        if (track.locked) return;
        track.clips.splice(idx, 1);
        get().commitProject(next);
        const remaining = get().selectedClipIds.filter((id) => id !== clipId);
        set({
          selectedClipIds: remaining,
          selectedClipId: get().selectedClipId === clipId ? (remaining[0] ?? null) : get().selectedClipId,
        });
        return;
      }
    }
  },

  importSrtCaptions: (srtText, accentColor = '#38bdf8') => {
    const entries = parseSrt(srtText);
    if (entries.length === 0) {
      return { ok: false, count: 0, error: 'No valid SRT subtitle blocks found.' };
    }
    const next = structuredClone(get().project);
    const clips = buildCaptionClipsFromSrt(entries, accentColor);
    let capTrack = next.tracks.find((t) => t.id === 'track_captions');
    if (!capTrack) {
      const maxZ = next.tracks.reduce((m, t) => Math.max(m, t.zIndex), 0);
      capTrack = {
        id: 'track_captions',
        name: 'Auto Captions (SRT)',
        kind: 'visual',
        zIndex: maxZ + 2,
        muted: false,
        solo: false,
        locked: false,
        gainDb: 0,
        clips: [],
      };
      next.tracks.push(capTrack);
    }
    capTrack.clips = clips;
    const maxEnd = clips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), next.project.durationSec);
    next.project.durationSec = Number(maxEnd.toFixed(3));
    get().commitProject(next);
    set({
      selectedTrackId: capTrack.id,
      selectedClipId: clips[0]?.id ?? null,
      currentTimeSec: clips[0] ? Number((clips[0].startSec + 0.35).toFixed(2)) : 0,
    });
    return { ok: true, count: clips.length };
  },

  addClipFromRegistry: (kind, presetId, label) => {
    const { project, currentTimeSec, engine } = get();
    const next = structuredClone(project);
    const id = `${kind}_${presetId}_${Date.now().toString(36).slice(-4)}`;

    if (kind === 'sfx') {
      const sfxPreset = presetId as SfxPreset;
      engine.previewSfx(sfxPreset, 0.85);
      const assetId = `asset_${id}`;
      next.assets.push({
        id: assetId,
        name: label,
        type: 'sfx',
        path: `procedural://sfx/${sfxPreset}`,
        sfxPreset,
        durationSec: 0.9,
      });
      const track = next.tracks.find((t) => t.kind === 'audio' && t.bus === 'sfx') ?? next.tracks.find((t) => t.kind === 'audio');
      if (track) {
        track.clips.push({
          id,
          name: label,
          kind: 'audio',
          assetId,
          startSec: Number(currentTimeSec.toFixed(2)),
          durationSec: 0.9,
          gainDb: -2,
        });
        get().commitProject(next);
        set({ selectedTrackId: track.id, selectedClipId: id });
      }
      return;
    }

    if (kind === 'shader') {
      const track = next.tracks.find((t) => t.id === 'track_bg') ?? next.tracks.find((t) => t.kind === 'visual');
      if (!track) return;
      const endSec = track.clips.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0);
      track.clips.push({
        id,
        name: label,
        kind: 'shader',
        preset: presetId,
        startSec: Number(endSec.toFixed(3)),
        durationSec: 5.0,
        uniforms: { speed: 1.0, intensity: 1.0, beatReactive: true, accentHue: 0.54 },
      });
      next.project.durationSec = Number(Math.max(next.project.durationSec, endSec + 5.0).toFixed(3));
      get().commitProject(next);
      set({ selectedTrackId: track.id, selectedClipId: id, currentTimeSec: endSec + 0.1 });
      return;
    }

    if (kind === 'scene3d') {
      const track = next.tracks.find((t) => t.kind === 'scene3d');
      if (!track) return;
      track.clips.push({
        id,
        name: label,
        kind: 'scene3d',
        scene3dPreset: presetId as Clip['scene3dPreset'],
        startSec: Number(currentTimeSec.toFixed(2)),
        durationSec: 5.0,
        camera: { distance: 5.4, orbitSpeed: 0.55, elevation: 0.35, fovDeg: 50 },
        transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 0.8 },
      });
      get().commitProject(next);
      set({ selectedTrackId: track.id, selectedClipId: id });
      return;
    }

    // Motion graphic template
    const track = next.tracks.find((t) => t.id === 'track_mograph') ?? next.tracks.find((t) => t.kind === 'visual');
    if (!track) return;
    track.clips.push({
      id,
      name: label,
      kind: 'template',
      templateId: presetId,
      startSec: Number(currentTimeSec.toFixed(2)),
      durationSec: 4.5,
      props: {
        title: label,
        eyebrow: 'STAREDIT STUDIO v2.0',
        line1: label.toUpperCase(),
        line2: 'LIVE GPU GRAPHICS',
        slamAtSec: 1.4,
        accentColor: '#22D3EE',
      },
      transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
    });
    get().commitProject(next);
    set({ selectedTrackId: track.id, selectedClipId: id });
  },

  addUploadedAssetClip: (asset) => {
    const { project, currentTimeSec } = get();
    const next = structuredClone(project);
    if (!next.assets.some((a) => a.id === asset.id)) {
      next.assets.push(asset);
    }
    if (asset.type === 'lut3d') {
      next.masterGrade.lutAssetId = asset.id;
      get().commitProject(next);
      return;
    }

    const id = `asset_${Date.now().toString(36).slice(-5)}`;
    if (asset.type === 'audio' || asset.type === 'sfx') {
      const preferredBus = asset.type === 'sfx' ? 'sfx' : 'bgm';
      const track =
        next.tracks.find((t) => t.kind === 'audio' && t.bus === preferredBus) ??
        next.tracks.find((t) => t.kind === 'audio');
      if (!track) return;
      const start = Number(currentTimeSec.toFixed(2));
      const dur = asset.durationSec ?? (asset.type === 'sfx' ? 1.0 : 8.0);
      track.clips.push({
        id,
        name: asset.name ?? asset.id,
        kind: 'audio',
        assetId: asset.id,
        startSec: start,
        durationSec: dur,
        gainDb: asset.type === 'audio' ? -2 : -1,
      });
      next.project.durationSec = Number(Math.max(next.project.durationSec, start + dur).toFixed(3));
      get().commitProject(next);
      set({ selectedTrackId: track.id, selectedClipId: id });
      return;
    }

    const track = next.tracks.find((t) => t.id === 'track_bg') ?? next.tracks.find((t) => t.kind === 'visual');
    if (!track) return;
    const endSec = track.clips.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0);
    const dur = asset.durationSec ?? 4.5;
    track.clips.push({
      id,
      name: asset.name ?? asset.id,
      kind: 'video',
      assetId: asset.id,
      preset: 'obsidian_void',
      startSec: Number(endSec.toFixed(3)),
      durationSec: dur,
      transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
    });
    next.project.durationSec = Number(Math.max(next.project.durationSec, endSec + dur).toFixed(3));
    get().commitProject(next);
    set({ selectedTrackId: track.id, selectedClipId: id, currentTimeSec: endSec + 0.1 });
  },

  setClipTransition: (clipId, type, durationSec = 0.8) => {
    get().updateClip(clipId, (c) => ({
      ...c,
      transitionOut: type ? { type, durationSec } : undefined,
    }));
  },

  setKeyframe: (clipId, property, point) => {
    get().updateClip(clipId, (c) => {
      const kf = { ...(c.keyframes ?? {}) };
      const list = [...(kf[property] ?? [])];
      const idx = list.findIndex((p) => Math.abs(p.timeSec - point.timeSec) < 0.03);
      if (idx >= 0) list[idx] = point;
      else list.push(point);
      list.sort((a, b) => a.timeSec - b.timeSec);
      kf[property] = list;
      return { ...c, keyframes: kf };
    });
  },

  toggleKeyframeAtPlayhead: (clipId, property, currentValue) => {
    const { currentTimeSec } = get();
    get().updateClip(clipId, (c) => {
      const localSec = Number(
        Math.max(0, Math.min(c.durationSec, currentTimeSec - c.startSec)).toFixed(3),
      );
      const kf = { ...(c.keyframes ?? {}) };
      const list = [...(kf[property] ?? [])];
      const existingIdx = list.findIndex((p) => Math.abs(p.timeSec - localSec) < 0.06);
      if (existingIdx >= 0) {
        list.splice(existingIdx, 1);
      } else {
        list.push({ timeSec: localSec, value: Number(currentValue.toFixed(3)), easing: 'cubic_in_out' });
        list.sort((a, b) => a.timeSec - b.timeSec);
      }
      if (list.length === 0) {
        delete kf[property];
      } else {
        kf[property] = list;
      }
      return { ...c, keyframes: Object.keys(kf).length > 0 ? kf : undefined };
    });
  },

  removeKeyframe: (clipId, property, index) => {
    get().updateClip(clipId, (c) => {
      const kf = { ...(c.keyframes ?? {}) };
      const list = [...(kf[property] ?? [])];
      list.splice(index, 1);
      kf[property] = list;
      return { ...c, keyframes: kf };
    });
  },

  addEffectToClip: (clipId, effect) => {
    get().updateClip(clipId, (c) => ({
      ...c,
      effects: [...(c.effects ?? []), effect],
    }));
  },

  toggleClipEffect: (clipId, index) => {
    get().updateClip(clipId, (c) => {
      const effects = [...(c.effects ?? [])];
      if (effects[index]) {
        effects[index] = { ...effects[index], enabled: !effects[index].enabled };
      }
      return { ...c, effects };
    });
  },

  removeClipEffect: (clipId, index) => {
    get().updateClip(clipId, (c) => {
      const effects = [...(c.effects ?? [])];
      effects.splice(index, 1);
      return { ...c, effects };
    });
  },

  updateMasterGrade: (patch) => {
    const next = structuredClone(get().project);
    next.masterGrade = { ...next.masterGrade, ...patch };
    get().commitProject(next);
  },

  grabReferenceStill: (label) => {
    const { previewCanvasEl, project, currentTimeSec, referenceStills } = get();
    if (!previewCanvasEl || previewCanvasEl.width === 0 || previewCanvasEl.height === 0) {
      return null;
    }
    try {
      const dataUrl = previewCanvasEl.toDataURL('image/jpeg', 0.88);
      if (!dataUrl || dataUrl.length < 32) return null;
      const still = createReferenceStill({
        label,
        timeSec: currentTimeSec,
        fps: project.project.fps,
        dataUrl,
        grade: project.masterGrade,
        existingCount: referenceStills.length,
      });
      set({
        referenceStills: addReferenceStill(referenceStills, still, 12),
      });
      return still;
    } catch {
      return null;
    }
  },

  setActiveStillId: (stillId) => set({ activeStillId: stillId }),

  setStillWipeMode: (mode) => set({ stillWipeMode: mode }),

  setStillWipeSplitPct: (pct) => set({ stillWipeSplitPct: clampWipePct(pct) }),

  applyReferenceStillGrade: (stillId) => {
    const still = get().referenceStills.find((s) => s.id === stillId);
    if (!still) return;
    get().updateMasterGrade(cloneMasterGrade(still.gradeSnapshot));
  },

  removeReferenceStillById: (stillId) => {
    const { referenceStills, activeStillId } = get();
    set({
      referenceStills: removeReferenceStill(referenceStills, stillId),
      activeStillId: activeStillId === stillId ? null : activeStillId,
    });
  },

  clearReferenceStills: () => set({ referenceStills: [], activeStillId: null }),

  updateAudioMaster: (patch) => {
    const next = structuredClone(get().project);
    next.audioMaster = {
      ...next.audioMaster,
      ...patch,
      sidechainDuckBgmFromDialogue: patch.sidechainDuckBgmFromDialogue
        ? { ...next.audioMaster.sidechainDuckBgmFromDialogue, ...patch.sidechainDuckBgmFromDialogue }
        : next.audioMaster.sidechainDuckBgmFromDialogue,
    };
    get().commitProject(next);
  },

  runBeatDetection: async () => {
    const { project, engine } = get();
    const firstAudio = project.assets.find((a) => a.type === 'audio')?.id ?? 'bgm_neurostar';
    const result = await engine.detectBeats(project, firstAudio);
    const next = structuredClone(project);
    next.project.bpm = result.bpm;
    next.project.beatMarkersSec = result.beatMarkersSec;
    get().commitProject(next);
  },

  previewSfx: (preset) => {
    get().engine.previewSfx(preset, 0.85);
  },

  previewVoiceover: (text, speaker, rate, pitch, assetUrl) => {
    get().engine.previewVoiceover(text, speaker, rate, pitch, assetUrl);
  },

  addVocalDialogClip: (speaker, text, rate = 1.04, pitch = 1.0) => {
    const cleanText = text.trim();
    if (!cleanText) return;
    const { project, currentTimeSec, commitProject, engine } = get();
    const next = structuredClone(project);
    const wordCount = Math.max(3, cleanText.split(/\s+/).length);
    const estDuration = Math.max(1.8, Math.min(8.0, Number((wordCount / 2.6 / rate).toFixed(2))));
    const startSec = Math.max(0, Number(Math.min(next.project.durationSec - estDuration, currentTimeSec).toFixed(2)));
    const id = `vo_custom_${Date.now().toString(36)}`;
    const cleanSpeaker = (speaker.trim() || 'ALEX · HOST').toUpperCase();

    let voiceTrack = next.tracks.find((t) => t.kind === 'audio' && t.bus === 'dialogue');
    if (!voiceTrack) {
      voiceTrack = {
        id: 'track_voice',
        name: 'Vocal Dialogs (2-Host)',
        kind: 'audio',
        zIndex: 18,
        bus: 'dialogue',
        muted: false,
        solo: false,
        locked: false,
        gainDb: 1.0,
        clips: [],
      };
      next.tracks.push(voiceTrack);
    }

    voiceTrack.clips.push({
      id,
      name: `VO · ${cleanText.slice(0, 26)}${cleanText.length > 26 ? '…' : ''}`,
      kind: 'audio',
      labelColor: 'rose',
      startSec,
      durationSec: estDuration,
      gainDb: 0,
      voiceoverText: cleanText,
      voiceSpeaker: cleanSpeaker,
      voiceRate: rate,
      voicePitch: pitch,
    });

    // Also add synced broadcast lower-third subtitle clip on captions track
    let captionTrack = next.tracks.find((t) => t.id === 'track_captions');
    if (!captionTrack) {
      captionTrack = {
        id: 'track_captions',
        name: 'Voice Dialog Captions',
        kind: 'visual',
        zIndex: 12,
        muted: false,
        solo: false,
        locked: false,
        gainDb: 0,
        clips: [],
      };
      next.tracks.push(captionTrack);
    }
    captionTrack.clips.push({
      id: `sub_${id}`,
      name: `SUB · ${cleanText.slice(0, 22)}${cleanText.length > 22 ? '…' : ''}`,
      kind: 'template',
      templateId: 'voice_dialog_subtitle',
      labelColor: 'cyan',
      startSec,
      durationSec: estDuration,
      props: {
        speaker: cleanSpeaker,
        text: cleanText,
        accentColor: /nova|design/i.test(cleanSpeaker) ? '#A78BFA' : '#00F2FE',
      },
      transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
    });

    commitProject(next);
    set({ selectedClipId: id, selectedClipIds: [id] });
    engine.previewVoiceover(cleanText, cleanSpeaker, rate, pitch);
  },

  synthesizeAiSpeechLine: async (opts) => {
    const { activeProjectId } = useWindowStore.getState();
    const { currentTimeSec, commitProject, engine } = get();
    const provider = getAiProviderPayload('tts', opts.voiceName ? { voice: opts.voiceName } : undefined);
    try {
      const resp = await fetch(`/api/ai/tts?project=${encodeURIComponent(activeProjectId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProjectId,
          clipId: opts.clipId,
          text: opts.text,
          speaker: opts.speaker,
          voiceName: opts.voiceName ?? provider.voice,
          style: opts.style,
          startSec: opts.startSec ?? Number(currentTimeSec.toFixed(2)),
          provider,
        }),
      });
      const json = (await resp.json()) as {
        ok: boolean;
        clipId?: string;
        voiceName?: string;
        asset?: Asset;
        project?: StarEditProject;
        error?: string;
        code?: string;
      };
      if (!resp.ok || !json.ok || !json.project) {
        return {
          ok: false,
          code: json.code ?? 'UPSTREAM_ERROR',
          error: json.error ?? 'AI TTS generation failed. Check Settings → AI Providers.',
        };
      }
      commitProject(json.project, false);
      if (json.clipId) {
        set({ selectedClipId: json.clipId, selectedClipIds: [json.clipId] });
      }
      if (json.asset?.path) {
        engine.previewVoiceover(opts.text, opts.speaker, 1.0, 1.0, json.asset.path);
      }
      return {
        ok: true,
        clipId: json.clipId,
        voiceName: json.voiceName,
      };
    } catch (err) {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        error: err instanceof Error ? err.message : 'Unable to reach AI TTS proxy server.',
      };
    }
  },

  synthesizeAllDemoDialogs: async (forceRegenerate = false) => {
    const { activeProjectId } = useWindowStore.getState();
    const { commitProject } = get();
    const provider = getAiProviderPayload('tts');
    try {
      const resp = await fetch(
        `/api/ai/tts-batch?project=${encodeURIComponent(activeProjectId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: activeProjectId,
            forceRegenerate,
            provider,
          }),
        },
      );
      const json = (await resp.json()) as {
        ok: boolean;
        generatedCount?: number;
        project?: StarEditProject;
        error?: string;
        code?: string;
      };
      if (!resp.ok || !json.ok || !json.project) {
        return {
          ok: false,
          code: json.code ?? 'UPSTREAM_ERROR',
          error: json.error ?? 'AI TTS batch synthesis failed. Check Settings → AI Providers.',
        };
      }
      commitProject(json.project, false);
      return {
        ok: true,
        generatedCount: json.generatedCount ?? 0,
      };
    } catch (err) {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        error: err instanceof Error ? err.message : 'Unable to reach AI TTS proxy server.',
      };
    }
  },

  transcribeAudioWithAiStt: async (opts) => {
    const { activeProjectId } = useWindowStore.getState();
    const { commitProject } = get();
    const provider = getAiProviderPayload(
      'stt',
      opts.language ? { language: opts.language } : undefined,
    );
    try {
      const resp = await fetch(`/api/ai/stt?project=${encodeURIComponent(activeProjectId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProjectId,
          assetId: opts.assetId,
          audioBase64: opts.audioBase64,
          filename: opts.filename,
          mimeType: opts.mimeType,
          startSec: opts.startSec,
          speaker: opts.speaker,
          accentColor: opts.accentColor,
          provider,
        }),
      });
      const json = (await resp.json()) as {
        ok: boolean;
        cueCount?: number;
        text?: string;
        project?: StarEditProject;
        error?: string;
        code?: string;
      };
      if (!resp.ok || !json.ok || !json.project) {
        return {
          ok: false,
          code: json.code ?? 'UPSTREAM_ERROR',
          error: json.error ?? 'AI STT transcription failed. Check Settings → AI Providers.',
        };
      }
      commitProject(json.project, false);
      return {
        ok: true,
        cueCount: json.cueCount ?? 0,
        text: json.text ?? '',
      };
    } catch (err) {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        error: err instanceof Error ? err.message : 'Unable to reach AI STT proxy server.',
      };
    }
  },

  runMcpTool: async (toolName, args) => {
    const { activeProjectId } = useWindowStore.getState();
    // Call real Express JSON-RPC 2.0 Streamable HTTP /mcp endpoint scoped to active project
    try {
      const resp = await fetch(`/mcp?project=${encodeURIComponent(activeProjectId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: `ui-${Date.now()}`,
          method: 'tools/call',
          params: { name: toolName, arguments: args },
        }),
      });
      const json = (await resp.json()) as {
        result?: {
          structuredContent?: McpToolDispatchResult & { project?: StarEditProject };
        };
        error?: { message: string };
      };
      const payload = json.result?.structuredContent;
      if (payload) {
        if (payload.mutated && payload.project) {
          get().commitProject(payload.project, false);
        }
        if (payload.uiAction?.type === 'open_contact_sheet') {
          set({
            contactSheetOpen: true,
            contactSheetGrid: {
              cols: payload.uiAction.cols ?? 3,
              rows: payload.uiAction.rows ?? 3,
            },
          });
        }
        if (toolName === 'audio_generate_sfx' && typeof payload.data.sfxPreset === 'string') {
          get().engine.previewSfx(payload.data.sfxPreset as SfxPreset, 0.85);
        }
        const entry: McpLogEntry = {
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toLocaleTimeString(),
          source: 'studio',
          tool: toolName,
          ok: payload.ok,
          summary: payload.summary,
          data: payload.data,
        };
        set((s) => ({ mcpLogs: [entry, ...s.mcpLogs].slice(0, 60) }));
        return payload;
      }
    } catch {
      // Fallback to local dispatcher if server unreachable
    }

    const hist = { project: structuredClone(get().project), past: [...get().past], future: [...get().future] };
    const localRes = dispatchMcpTool(hist, toolName, args);
    if (localRes.mutated) {
      get().commitProject(hist.project, true);
    }
    if (localRes.uiAction?.type === 'open_contact_sheet') {
      set({
        contactSheetOpen: true,
        contactSheetGrid: {
          cols: localRes.uiAction.cols ?? 3,
          rows: localRes.uiAction.rows ?? 3,
        },
      });
    }
    const entry: McpLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString(),
      source: 'studio',
      tool: toolName,
      ok: localRes.ok,
      summary: localRes.summary,
      data: localRes.data,
    };
    set((s) => ({ mcpLogs: [entry, ...s.mcpLogs].slice(0, 60) }));
    return localRes;
  },

  setMcpConnected: (connected) => set({ mcpConnected: connected }),
  openContactSheet: (cols = 3, rows = 3) => set({ contactSheetOpen: true, contactSheetGrid: { cols, rows } }),
  closeContactSheet: () => set({ contactSheetOpen: false }),
  setExportModalOpen: (open) => set({ exportModalOpen: open }),
}));
