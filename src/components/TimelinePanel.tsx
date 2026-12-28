import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveProjectMediaUrl } from '../utils/runtimeEnv';
import { subscribeLiveTime } from '../utils/liveClock';
import {
  clampContextMenuCoords,
  shouldDismissClipContextMenu,
} from '../utils/contextMenuUtils';
import {
  Activity,
  AlertTriangle,
  AudioWaveform,
  BookmarkPlus,
  Box,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Film,
  Image as ImageIcon,
  Keyboard,
  Lock,
  Magnet,
  Maximize2,
  Scissors,
  Search,
  Snowflake,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { resolveActiveThemeRuntime, useSettingsStore } from '../store/settingsStore';
import { useWindowStore } from '../store/windowStore';
import type { Asset, Clip, Track } from '../schema/projectSchema';
import { formatTimecode, quantizeSecondsToFrame } from '../schema/projectSchema';
import { generateWaveformPeaks } from '../engine/audioEngine';
import { computeFitTimelineZoom } from '../engine/nleEditing';
import { computeDragGainDb, computeMarqueeSelectedClipIds } from '../engine/proTimelineOps';
import {
  buildTrackCodes,
  computeRulerTicks,
  humanizeIdentifier,
  summarizeClipDetails,
  summarizeSequenceDetails,
  summarizeTrackDetails,
} from '../utils/timelineDetails';
import {
  getTrackBadgeStyle,
  resolveClipColorFamily,
  resolveClipVisualPreview,
  resolveTimelineThemeTokens,
} from '../utils/timelineTheme';
import {
  collectUnlockedMatchIds,
  findMatchingTimelineClips,
  type TimelineSearchKindFilter,
} from '../utils/timelineFilter';
import {
  EjectPanelIcon,
  RazorBladeIcon,
  RateStretchIcon,
  RippleTrimIcon,
  SelectArrowIcon,
} from './StudioIcons';
import { TimelineMinimap } from './TimelineMinimap';
import { TimelineContextMenu, type TimelineContextMenuState } from './TimelineContextMenu';
import {
  TimelineClipPreviewPopover,
  type TimelineClipHoverPreviewState,
} from './TimelineClipPreviewPopover';
import { TimelineMarkersPopover } from './TimelineMarkersPopover';
import { TimelineBeatSyncPopover } from './TimelineBeatSyncPopover';
import { TimelineClipFinderPopover } from './TimelineClipFinderPopover';

interface DragState {
  mode: 'move' | 'batch-move' | 'trim-left' | 'trim-right' | 'ripple-right' | 'stretch-right';
  clipId: string;
  selectedIds: string[];
  origTrackIndex: number;
  startX: number;
  startY: number;
  origStartSec: number;
  origDurationSec: number;
  origSpeed?: number;
  lastAppliedDeltaSec: number;
}

interface MarqueeState {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

function getClipKindIcon(clip: Clip, hasImageAsset: boolean) {
  if (clip.kind === 'audio') return AudioWaveform;
  if (clip.kind === 'scene3d') return Box;
  if (clip.kind === 'template') return Type;
  if (clip.kind === 'shader') return Sparkles;
  return hasImageAsset ? ImageIcon : Film;
}

function gainDbToTopPct(gainDb: number | undefined): number {
  const db = Number.isFinite(gainDb) ? Number(gainDb) : 0;
  const clamped = Math.max(-24, Math.min(12, db));
  const norm = (clamped + 24) / 36; // 0 at -24dB, 0.67 at 0dB, 1 at +12dB
  return Math.round(86 - norm * 70);
}

const TRACK_DENSITY_PRESETS = [
  { id: 's', label: 'S', px: 34, title: 'Compact Track Lanes (34px)' },
  { id: 'm', label: 'M', px: 46, title: 'Standard Detailed Lanes (46px)' },
  { id: 'l', label: 'L', px: 60, title: 'Expanded Filmstrip & Waveform Lanes (60px)' },
] as const;

export const TimelinePanel: React.FC<{ isFloating?: boolean }> = ({ isFloating = false }) => {
  const project = useEditorStore((s) => s.project);
  const validation = useEditorStore((s) => s.validation);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const timelineZoom = useEditorStore((s) => s.timelineZoom);
  const timelineTool = useEditorStore((s) => s.timelineTool);
  const snapToBeats = useEditorStore((s) => s.snapToBeats);
  const activeSnapGuideSec = useEditorStore((s) => s.activeSnapGuideSec);
  const clipboardClip = useEditorStore((s) => s.clipboardClip);
  const workArea = useEditorStore((s) => s.workArea);

  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const selectClip = useEditorStore((s) => s.selectClip);
  const setSelectedClipIds = useEditorStore((s) => s.setSelectedClipIds);
  const toggleClipSelection = useEditorStore((s) => s.toggleClipSelection);
  const setTimelineZoom = useEditorStore((s) => s.setTimelineZoom);
  const setTimelineTool = useEditorStore((s) => s.setTimelineTool);
  const toggleSnapToBeats = useEditorStore((s) => s.toggleSnapToBeats);
  const clearSnapGuide = useEditorStore((s) => s.clearSnapGuide);
  const addTrack = useEditorStore((s) => s.addTrack);
  const renameTrack = useEditorStore((s) => s.renameTrack);
  const setWorkAreaIn = useEditorStore((s) => s.setWorkAreaIn);
  const setWorkAreaOut = useEditorStore((s) => s.setWorkAreaOut);
  const clearWorkArea = useEditorStore((s) => s.clearWorkArea);
  const toggleTrackMute = useEditorStore((s) => s.toggleTrackMute);
  const toggleTrackSolo = useEditorStore((s) => s.toggleTrackSolo);
  const toggleTrackLock = useEditorStore((s) => s.toggleTrackLock);
  const moveClip = useEditorStore((s) => s.moveClip);
  const moveClipsBatch = useEditorStore((s) => s.moveClipsBatch);
  const moveClipToTrack = useEditorStore((s) => s.moveClipToTrack);
  const trimClip = useEditorStore((s) => s.trimClip);
  const rippleTrimClip = useEditorStore((s) => s.rippleTrimClip);
  const rateStretchClip = useEditorStore((s) => s.rateStretchClip);
  const rippleTrimToPlayhead = useEditorStore((s) => s.rippleTrimToPlayhead);
  const updateClip = useEditorStore((s) => s.updateClip);
  const splitSelectedClip = useEditorStore((s) => s.splitSelectedClip);
  const splitClipAt = useEditorStore((s) => s.splitClipAt);
  const splitAllTracksAt = useEditorStore((s) => s.splitAllTracksAt);
  const jumpToAdjacentEdit = useEditorStore((s) => s.jumpToAdjacentEdit);
  const toggleClipDisabled = useEditorStore((s) => s.toggleClipDisabled);
  const setClipLabelColor = useEditorStore((s) => s.setClipLabelColor);
  const setClipTransition = useEditorStore((s) => s.setClipTransition);
  const retimeKeyframe = useEditorStore((s) => s.retimeKeyframe);
  const copySelectedClip = useEditorStore((s) => s.copySelectedClip);
  const pasteClipboardClip = useEditorStore((s) => s.pasteClipboardClip);
  const duplicateSelectedClip = useEditorStore((s) => s.duplicateSelectedClip);
  const freezeFrameSelectedClip = useEditorStore((s) => s.freezeFrameSelectedClip);
  const deleteSelectedClips = useEditorStore((s) => s.deleteSelectedClips);
  const addMarker = useEditorStore((s) => s.addMarker);
  const removeMarker = useEditorStore((s) => s.removeMarker);
  const fixTimelineGaps = useEditorStore((s) => s.fixTimelineGaps);
  const prefs = useSettingsStore((s) => s.prefs);
  const updatePrefs = useSettingsStore((s) => s.updatePrefs);
  const ejectPanel = useWindowStore((s) => s.ejectPanel);

  const lanesScrollRef = useRef<HTMLDivElement | null>(null);
  const lanesContentRef = useRef<HTMLDivElement | null>(null);
  const trackHeadersRef = useRef<HTMLDivElement | null>(null);
  const playheadHeadRef = useRef<HTMLDivElement | null>(null);
  const playheadLineRef = useRef<HTMLDivElement | null>(null);
  const timelineClockRef = useRef<HTMLSpanElement | null>(null);
  const followPlayheadRef = useRef(true);
  const scrubbingRef = useRef(false);
  const bpmBtnRef = useRef<HTMLButtonElement | null>(null);
  const markersBtnRef = useRef<HTMLButtonElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const [scrubbing, setScrubbing] = useState(false);
  const [liveHudStatus, setLiveHudStatus] = useState<string | null>(null);
  const [hoveredClipId, setHoveredClipId] = useState<string | null>(null);
  const [hoverPreview, setHoverPreview] = useState<TimelineClipHoverPreviewState | null>(null);
  const [rulerHoverSec, setRulerHoverSec] = useState<number | null>(null);
  const [razorHover, setRazorHover] = useState<{
    clipId: string;
    localX: number;
    sec: number;
    allTracks: boolean;
  } | null>(null);
  const [marquee, setMarquee] = useState<MarqueeState | null>(null);
  const [contextMenu, setContextMenu] = useState<TimelineContextMenuState | null>(null);
  const contextMenuOpenedAtRef = useRef<number>(0);
  const handleCloseContextMenu = useCallback(() => setContextMenu(null), []);
  const [renamingTrackId, setRenamingTrackId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [scrollMetrics, setScrollMetrics] = useState({ scrollLeft: 0, clientWidth: 640 });
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [timelineSearchOpen, setTimelineSearchOpen] = useState(false);
  const [timelineQuery, setTimelineQuery] = useState('');
  const [timelineKindFilter, setTimelineKindFilter] = useState<TimelineSearchKindFilter>('all');
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const [markersManagerOpen, setMarkersManagerOpen] = useState(false);
  const [beatSyncOpen, setBeatSyncOpen] = useState(false);

  const searchResult = useMemo(
    () => findMatchingTimelineClips(project, timelineQuery, timelineKindFilter),
    [project, timelineQuery, timelineKindFilter],
  );
  const hasActiveSearch = timelineQuery.trim().length > 0 || timelineKindFilter !== 'all';
  const safeSearchMatchIdx =
    searchResult.matches.length > 0
      ? ((searchMatchIdx % searchResult.matches.length) + searchResult.matches.length) %
        searchResult.matches.length
      : 0;

  const closeTimelineSearch = () => {
    setTimelineQuery('');
    setTimelineKindFilter('all');
    setSearchMatchIdx(0);
    setTimelineSearchOpen(false);
  };

  const jumpToSearchMatch = (nextIdx: number) => {
    if (searchResult.matches.length === 0) return;
    const wrapped =
      ((nextIdx % searchResult.matches.length) + searchResult.matches.length) %
      searchResult.matches.length;
    setSearchMatchIdx(wrapped);
    const hit = searchResult.matches[wrapped];
    selectClip(hit.trackId, hit.clipId);
    setCurrentTimeSec(Number((hit.startSec + 0.15).toFixed(2)));
  };

  const selectAllFinderMatches = () => {
    const unlockedIds = collectUnlockedMatchIds(searchResult.matches);
    if (unlockedIds.length === 0) return;
    const firstUnlocked = searchResult.matches.find((m) => m.unlocked);
    setSelectedClipIds(unlockedIds, firstUnlocked?.trackId);
    if (firstUnlocked) {
      setCurrentTimeSec(Number((firstUnlocked.startSec + 0.15).toFixed(2)));
    }
    setLiveHudStatus(`Selected ${unlockedIds.length} Matching Clips`);
    window.setTimeout(() => setLiveHudStatus(null), 1600);
  };

  const themeRuntime = useMemo(() => resolveActiveThemeRuntime(prefs), [prefs]);
  const timelineTokens = useMemo(
    () => resolveTimelineThemeTokens(themeRuntime, prefs.theme),
    [themeRuntime, prefs.theme],
  );

  // Sync minimap viewport metrics on container resize
  useEffect(() => {
    const el = lanesScrollRef.current;
    if (!el) return;
    const sync = () => {
      setScrollMetrics({ scrollLeft: el.scrollLeft, clientWidth: Math.max(200, el.clientWidth) });
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const timelineSearchInputRef = useRef<HTMLInputElement | null>(null);

  // Listen for Shift+Z global fit-timeline shortcut event & Cmd/Ctrl+F Timeline Clip Finder
  useEffect(() => {
    const onFit = () => {
      const width = lanesScrollRef.current?.clientWidth ?? 900;
      const curDur = useEditorStore.getState().project.project.durationSec;
      setTimelineZoom(computeFitTimelineZoom(curDur, width));
    };
    const onFindShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'f') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'TEXTAREA') return;
        e.preventDefault();
        setMarkersManagerOpen(false);
        setBeatSyncOpen(false);
        setTimelineSearchOpen(true);
        requestAnimationFrame(() => {
          timelineSearchInputRef.current?.focus();
          timelineSearchInputRef.current?.select();
        });
      }
    };
    window.addEventListener('staredit:fit-timeline', onFit);
    window.addEventListener('keydown', onFindShortcut);
    return () => {
      window.removeEventListener('staredit:fit-timeline', onFit);
      window.removeEventListener('keydown', onFindShortcut);
    };
  }, [setTimelineZoom]);

  // Auto-follow playhead during playback or off-screen chapter/storyboard seeks
  useEffect(() => {
    if (!followPlayhead || scrubbing) return;
    const el = lanesScrollRef.current;
    if (!el) return;
    const px = currentTimeSec * timelineZoom;
    const left = el.scrollLeft;
    const width = Math.max(200, el.clientWidth);

    if (isPlaying) {
      if (px > left + width * 0.85 || px < left + 20) {
        const target = Math.max(0, Math.round(px - width * 0.18));
        el.scrollLeft = target;
        setScrollMetrics({ scrollLeft: target, clientWidth: width });
      }
    } else if (px < left + 12 || px > left + width - 24) {
      const target = Math.max(0, Math.round(px - width * 0.28));
      el.scrollLeft = target;
      setScrollMetrics({ scrollLeft: target, clientWidth: width });
    }
  }, [currentTimeSec, isPlaying, followPlayhead, scrubbing, timelineZoom]);

  // Dismiss clip context menu on genuine outside click or Escape (guarded against opening-gesture races)
  useEffect(() => {
    if (!contextMenu) return;
    let disposed = false;
    let rafId: number | null = null;
    const checkDismiss = (
      target: EventTarget | null,
      button: number,
      eventType: 'pointerdown' | 'mousedown',
    ) => {
      const el = target instanceof Element ? target : null;
      const isInsideMenu = Boolean(el?.closest('[data-testid="clip-context-menu"]'));
      const elapsedSinceOpenMs = performance.now() - contextMenuOpenedAtRef.current;
      if (
        shouldDismissClipContextMenu({
          isInsideMenu,
          button,
          eventType,
          elapsedSinceOpenMs,
        })
      ) {
        setContextMenu(null);
      }
    };
    const onPointerDown = (e: PointerEvent) => checkDismiss(e.target, e.button, 'pointerdown');
    const onMouseDown = (e: MouseEvent) => checkDismiss(e.target, e.button, 'mousedown');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    rafId = window.requestAnimationFrame(() => {
      if (disposed) return;
      window.addEventListener('pointerdown', onPointerDown, true);
      window.addEventListener('mousedown', onMouseDown, true);
      window.addEventListener('keydown', onKey);
    });
    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const fps = project.project.fps;
  const formatClockValue = (sec: number): string => {
    if (prefs.timecodeFormat === 'seconds') return `${sec.toFixed(2)}s`;
    if (prefs.timecodeFormat === 'frames') return `f${quantizeSecondsToFrame(sec, fps)}`;
    return formatTimecode(sec, fps);
  };

  const formattedClock = formatClockValue(currentTimeSec);
  const formattedTotalDuration = formatClockValue(project.project.durationSec);
  followPlayheadRef.current = followPlayhead;
  scrubbingRef.current = scrubbing;

  // Native 60-144 fps compositor-only playhead tracking (zero React re-renders during playback!)
  useEffect(() => {
    return subscribeLiveTime((sec) => {
      const px = sec * timelineZoom;
      if (playheadHeadRef.current) {
        playheadHeadRef.current.style.transform = `translate3d(${px}px, 0, 0) translateX(-50%)`;
      }
      if (playheadLineRef.current) {
        playheadLineRef.current.style.transform = `translate3d(${px}px, 0, 0)`;
      }
      if (timelineClockRef.current) {
        const text =
          prefs.timecodeFormat === 'seconds'
            ? `${sec.toFixed(2)}s`
            : prefs.timecodeFormat === 'frames'
              ? `f${quantizeSecondsToFrame(sec, fps)}`
              : formatTimecode(sec, fps);
        timelineClockRef.current.textContent = `${text} / ${formattedTotalDuration}`;
      }
      if (followPlayheadRef.current && !scrubbingRef.current && lanesScrollRef.current) {
        const el = lanesScrollRef.current;
        const left = el.scrollLeft;
        const width = Math.max(200, el.clientWidth);
        if (px > left + width * 0.85 || px < left + 20) {
          el.scrollLeft = Math.max(0, Math.round(px - width * 0.18));
        }
      }
    });
  }, [timelineZoom, prefs.timecodeFormat, fps, formattedTotalDuration]);

  const totalWidthPx = Math.max(900, Math.ceil((project.project.durationSec + 2) * timelineZoom));
  const playheadX = currentTimeSec * timelineZoom;
  const zoomPct = ((timelineZoom - 16) / (180 - 16)) * 100;

  const selectedSet = useMemo(() => {
    const s = new Set(selectedClipIds);
    if (selectedClipId) s.add(selectedClipId);
    return s;
  }, [selectedClipIds, selectedClipId]);

  const assetMap = useMemo(
    () => new Map<string, Asset>(project.assets.map((a) => [a.id, a])),
    [project.assets],
  );

  const trackCodes = useMemo(() => buildTrackCodes(project.tracks), [project.tracks]);

  const trackSummaries = useMemo(() => {
    const map: Record<string, ReturnType<typeof summarizeTrackDetails>> = {};
    for (const track of project.tracks) {
      map[track.id] = summarizeTrackDetails(track, trackCodes[track.id] ?? 'V1');
    }
    return map;
  }, [project.tracks, trackCodes]);

  const clipLookup = useMemo(() => {
    const map = new Map<string, { clip: Clip; track: Track }>();
    for (const track of project.tracks) {
      for (const clip of track.clips) {
        map.set(clip.id, { clip, track });
      }
    }
    return map;
  }, [project.tracks]);

  const rulerTicks = useMemo(
    () => computeRulerTicks(project.project.durationSec, timelineZoom, fps, prefs.timecodeFormat),
    [project.project.durationSec, timelineZoom, fps, prefs.timecodeFormat],
  );

  const sequenceOverview = useMemo(() => summarizeSequenceDetails(project), [project]);
  const beatMarkers = project.project.beatMarkersSec ?? [];

  const inspectedClipEntry = useMemo(() => {
    if (hoveredClipId && clipLookup.has(hoveredClipId)) {
      return clipLookup.get(hoveredClipId) ?? null;
    }
    if (selectedClipId && clipLookup.has(selectedClipId)) {
      return clipLookup.get(selectedClipId) ?? null;
    }
    return null;
  }, [hoveredClipId, selectedClipId, clipLookup]);

  const inspectedClipSummary = useMemo(() => {
    if (!inspectedClipEntry) return null;
    return summarizeClipDetails(inspectedClipEntry.clip, fps, assetMap, prefs.timecodeFormat);
  }, [inspectedClipEntry, fps, assetMap, prefs.timecodeFormat]);

  const clientXToSec = (clientX: number): number => {
    const container = lanesScrollRef.current;
    if (!container) return 0;
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left + container.scrollLeft;
    return Math.max(0, Math.min(project.project.durationSec - 0.001, x / timelineZoom));
  };

  const scrubFromClientX = (clientX: number) => {
    const sec = clientXToSec(clientX);
    setIsPlaying(false);
    setCurrentTimeSec(Number(sec.toFixed(3)));
  };

  // Pro cursor-anchored Alt/Ctrl + Mouse Wheel timeline zoom
  const handleLanesWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const container = lanesScrollRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const pointerOffsetX = e.clientX - rect.left;
    const anchorSec = (pointerOffsetX + container.scrollLeft) / timelineZoom;
    const factor = e.deltaY < 0 ? 1.16 : 0.86;
    const nextZoom = Math.max(16, Math.min(180, Math.round(timelineZoom * factor)));
    if (nextZoom === timelineZoom) return;
    setTimelineZoom(nextZoom);
    requestAnimationFrame(() => {
      if (lanesScrollRef.current) {
        const nextScroll = Math.max(0, anchorSec * nextZoom - pointerOffsetX);
        lanesScrollRef.current.scrollLeft = nextScroll;
        setScrollMetrics({
          scrollLeft: nextScroll,
          clientWidth: Math.max(200, lanesScrollRef.current.clientWidth),
        });
      }
    });
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrubbing(true);
    scrubFromClientX(e.clientX);
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sec = clientXToSec(e.clientX);
    setRulerHoverSec(sec);
    if (!scrubbing) return;
    scrubFromClientX(e.clientX);
  };

  const handleRulerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubbing) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setScrubbing(false);
    }
  };

  const handleFitZoom = () => {
    const width = lanesScrollRef.current?.clientWidth ?? 900;
    setTimelineZoom(computeFitTimelineZoom(project.project.durationSec, width));
  };

  // Marquee drag box selection on empty track background
  const handleLanesBackgroundPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || timelineTool === 'razor') return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-clip-card="1"]')) return;
    const content = lanesContentRef.current;
    if (!content) return;
    const rect = content.getBoundingClientRect();
    const startX = Math.max(0, e.clientX - rect.left);
    const startY = Math.max(0, e.clientY - rect.top);
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const curX = Math.max(0, ev.clientX - rect.left);
      const curY = Math.max(0, ev.clientY - rect.top);
      if (Math.hypot(curX - startX, curY - startY) < 6) return;
      moved = true;
      setMarquee({ startX, startY, curX, curY });

      const startSec = Math.min(startX, curX) / timelineZoom;
      const endSec = Math.max(startX, curX) / timelineZoom;
      const laneH = Math.max(24, prefs.trackHeightPx);
      const minIdx = Math.floor(Math.min(startY, curY) / laneH);
      const maxIdx = Math.floor(Math.max(startY, curY) / laneH);
      const hits = computeMarqueeSelectedClipIds(
        useEditorStore.getState().project.tracks,
        { startSec, endSec },
        { minIdx, maxIdx },
      );
      setSelectedClipIds(hits);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setMarquee(null);
      if (!moved) {
        scrubFromClientX(ev.clientX);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Direct manipulation: Audio Clip Gain Rubberband vertical drag
  const startAudioGainDrag = (e: React.PointerEvent, track: Track, clip: Clip) => {
    if (e.button !== 0 || track.locked) return;
    e.stopPropagation();
    selectClip(track.id, clip.id);
    const startY = e.clientY;
    const origGain = clip.gainDb ?? 0;
    setLiveHudStatus(`GAIN ${origGain >= 0 ? '+' : ''}${origGain.toFixed(1)} dB`);

    const onMove = (ev: PointerEvent) => {
      const nextDb = computeDragGainDb(origGain, ev.clientY - startY, prefs.trackHeightPx);
      setLiveHudStatus(`GAIN ${nextDb >= 0 ? '+' : ''}${nextDb.toFixed(1)} dB`);
      updateClip(clip.id, (c) => ({ ...c, gainDb: nextDb }));
    };

    const onUp = () => {
      setLiveHudStatus(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Direct manipulation: Audio Fade-In / Fade-Out corner drag
  const startAudioFadeDrag = (
    e: React.PointerEvent,
    edge: 'in' | 'out',
    track: Track,
    clip: Clip,
  ) => {
    if (e.button !== 0 || track.locked) return;
    e.stopPropagation();
    selectClip(track.id, clip.id);
    const startX = e.clientX;
    const origFade = edge === 'in' ? (clip.fadeInSec ?? 0) : (clip.fadeOutSec ?? 0);
    const maxFade = Number(Math.min(8, clip.durationSec * 0.48).toFixed(2));

    const onMove = (ev: PointerEvent) => {
      const dxSec = (ev.clientX - startX) / timelineZoom;
      const nextFade = Number(
        Math.max(0, Math.min(maxFade, edge === 'in' ? origFade + dxSec : origFade - dxSec)).toFixed(2),
      );
      setLiveHudStatus(`FADE ${edge === 'in' ? 'IN' : 'OUT'} ${nextFade.toFixed(2)}s`);
      updateClip(clip.id, (c) =>
        edge === 'in' ? { ...c, fadeInSec: nextFade } : { ...c, fadeOutSec: nextFade },
      );
    };

    const onUp = () => {
      setLiveHudStatus(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Direct manipulation: Draggable Keyframe Diamond retiming
  const startKeyframeDrag = (
    e: React.PointerEvent,
    track: Track,
    clip: Clip,
    origKfTimeSec: number,
  ) => {
    if (e.button !== 0 || track.locked) return;
    e.stopPropagation();
    selectClip(track.id, clip.id);
    const startX = e.clientX;
    let currentTime = origKfTimeSec;
    setLiveHudStatus(`KEYFRAME @ ${origKfTimeSec.toFixed(2)}s`);

    const onMove = (ev: PointerEvent) => {
      const dxSec = (ev.clientX - startX) / timelineZoom;
      const nextTime = Number(Math.max(0, Math.min(clip.durationSec, origKfTimeSec + dxSec)).toFixed(2));
      if (Math.abs(nextTime - currentTime) >= 0.02) {
        retimeKeyframe(clip.id, currentTime, nextTime);
        currentTime = nextTime;
        setLiveHudStatus(`KEYFRAME @ ${nextTime.toFixed(2)}s`);
      }
    };

    const onUp = () => {
      setLiveHudStatus(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startClipDrag = (
    e: React.PointerEvent,
    rawMode: 'move' | 'trim-left' | 'trim-right',
    track: Track,
    trackIndex: number,
    clip: Clip,
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setHoverPreview(null);

    // Razor Blade tool: click cuts single clip, Shift+Click cuts ALL unlocked tracks
    if (timelineTool === 'razor' && rawMode === 'move') {
      const cutSec = Number(clientXToSec(e.clientX).toFixed(3));
      if (e.shiftKey) {
        splitAllTracksAt(cutSec);
      } else if (!track.locked) {
        selectClip(track.id, clip.id);
        splitClipAt(clip.id, cutSec);
      }
      setRazorHover(null);
      return;
    }

    // Shift / Cmd+Click toggles multi-selection cleanly
    if (rawMode === 'move' && (e.shiftKey || e.metaKey || e.ctrlKey)) {
      toggleClipSelection(track.id, clip.id);
      return;
    }

    const isAlreadyInMulti = rawMode === 'move' && selectedSet.size > 1 && selectedSet.has(clip.id);
    if (!isAlreadyInMulti) {
      selectClip(track.id, clip.id);
    }

    if (track.locked) return;

    // Resolve pro drag mode based on active tool
    let mode: DragState['mode'] = rawMode;
    if (rawMode === 'move' && isAlreadyInMulti) {
      mode = 'batch-move';
    } else if (rawMode === 'trim-right' && timelineTool === 'ripple') {
      mode = 'ripple-right';
    } else if (rawMode === 'trim-right' && timelineTool === 'stretch') {
      mode = 'stretch-right';
    }

    dragRef.current = {
      mode,
      clipId: clip.id,
      selectedIds: isAlreadyInMulti ? Array.from(selectedSet) : [clip.id],
      origTrackIndex: trackIndex,
      startX: e.clientX,
      startY: e.clientY,
      origStartSec: clip.startSec,
      origDurationSec: clip.durationSec,
      origSpeed: clip.speed ?? 1.0,
      lastAppliedDeltaSec: 0,
    };

    const modeBadge =
      mode === 'batch-move'
        ? `BATCH MOVE (${selectedSet.size} CLIPS)`
        : mode === 'ripple-right'
          ? 'RIPPLE TRIM'
          : mode === 'stretch-right'
            ? 'RATE STRETCH'
            : mode === 'trim-left'
              ? 'TRIM IN'
              : mode === 'trim-right'
                ? 'TRIM OUT'
                : 'MOVE';
    setLiveHudStatus(modeBadge);

    const onMove = (ev: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const deltaSec = (ev.clientX - drag.startX) / timelineZoom;

      if (drag.mode === 'batch-move') {
        const incremental = deltaSec - drag.lastAppliedDeltaSec;
        if (Math.abs(incremental) >= 0.02) {
          moveClipsBatch(drag.selectedIds, incremental);
          drag.lastAppliedDeltaSec = deltaSec;
          setLiveHudStatus(
            `BATCH MOVE (${drag.selectedIds.length} CLIPS · ${deltaSec >= 0 ? '+' : ''}${deltaSec.toFixed(2)}s)`,
          );
        }
      } else if (drag.mode === 'move') {
        const nextStart = Math.max(0, drag.origStartSec + deltaSec);
        const rowShift = Math.round((ev.clientY - drag.startY) / Math.max(24, prefs.trackHeightPx));
        if (rowShift !== 0) {
          const tracks = useEditorStore.getState().project.tracks;
          const targetIdx = Math.max(0, Math.min(tracks.length - 1, drag.origTrackIndex + rowShift));
          const targetTrack = tracks[targetIdx];
          if (targetTrack) {
            moveClipToTrack(drag.clipId, targetTrack.id, nextStart);
            return;
          }
        }
        moveClip(drag.clipId, nextStart);
      } else if (drag.mode === 'ripple-right') {
        const nextDur = Math.max(0.25, drag.origDurationSec + deltaSec);
        rippleTrimClip(drag.clipId, nextDur);
        setLiveHudStatus(`RIPPLE TRIM · ${nextDur.toFixed(2)}s`);
      } else if (drag.mode === 'stretch-right') {
        const nextDur = Math.max(0.25, drag.origDurationSec + deltaSec);
        rateStretchClip(drag.clipId, drag.origDurationSec, drag.origSpeed, nextDur);
        const approxSpeed = ((drag.origDurationSec * (drag.origSpeed ?? 1)) / nextDur).toFixed(2);
        setLiveHudStatus(`RATE STRETCH · ${nextDur.toFixed(2)}s (${approxSpeed}×)`);
      } else if (drag.mode === 'trim-right') {
        trimClip(drag.clipId, drag.origStartSec, Math.max(0.25, drag.origDurationSec + deltaSec));
      } else if (drag.mode === 'trim-left') {
        const clampedDelta = Math.min(
          drag.origDurationSec - 0.25,
          Math.max(-drag.origStartSec, deltaSec),
        );
        trimClip(drag.clipId, drag.origStartSec + clampedDelta, drag.origDurationSec - clampedDelta);
      }
    };

    const onUp = () => {
      dragRef.current = null;
      setLiveHudStatus(null);
      clearSnapGuide();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const openClipContextMenu = (e: React.MouseEvent, track: Track, clip: Clip) => {
    e.preventDefault();
    e.stopPropagation();
    contextMenuOpenedAtRef.current = performance.now();
    if (!selectedSet.has(clip.id)) {
      selectClip(track.id, clip.id);
    }
    const clamped = clampContextMenuCoords({
      x: e.clientX,
      y: e.clientY,
      menuWidth: 240,
      menuHeight: 440,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });
    setContextMenu({ x: clamped.left, y: clamped.top, trackId: track.id, clip });
  };

  const showTwoRowDetails = prefs.trackHeightPx >= 40;
  const isExpandedLane = prefs.trackHeightPx >= 54;
  const activeDensityId = prefs.trackHeightPx <= 38 ? 's' : prefs.trackHeightPx >= 54 ? 'l' : 'm';

  return (
    <section
      aria-label="Multi-Track Timeline"
      data-timeline-theme={timelineTokens.themeKey}
      data-timeline-mode={timelineTokens.mode}
      className={`relative min-w-0 glass-island flex flex-col overflow-hidden select-none ${
        isFloating ? 'flex-1 h-full' : 'shrink-0 md:flex-1 h-[340px] md:min-h-0 md:h-full'
      }`}
    >
      {markersManagerOpen && (
        <TimelineMarkersPopover
          anchorRef={markersBtnRef}
          onClose={() => setMarkersManagerOpen(false)}
        />
      )}
      {beatSyncOpen && (
        <TimelineBeatSyncPopover
          anchorRef={bpmBtnRef}
          onClose={() => setBeatSyncOpen(false)}
        />
      )}
      {timelineSearchOpen && (
        <TimelineClipFinderPopover
          anchorRef={searchContainerRef}
          query={timelineQuery}
          kindFilter={timelineKindFilter}
          onKindFilterChange={(next) => {
            setTimelineKindFilter(next);
            setSearchMatchIdx(0);
          }}
          matches={searchResult.matches}
          activeMatchIdx={safeSearchMatchIdx}
          fps={project.project.fps}
          onJumpToIndex={jumpToSearchMatch}
          onSelectAllUnlocked={selectAllFinderMatches}
          onClose={closeTimelineSearch}
        />
      )}
      {/* Pro NLE Timeline Toolbar */}
      <div
        style={{ backgroundColor: timelineTokens.toolbarBg }}
        className="h-9 px-2 border-b studio-border flex items-center justify-between gap-1.5 shrink-0 overflow-x-auto no-scrollbar"
      >
        <div className="flex items-center gap-1 shrink-0">
          {/* Pro 4-Tool Palette: Select (V), Ripple Trim (B), Rate Stretch (R), Razor (C) */}
          <div
            role="group"
            aria-label="Timeline editing tools"
            className="flex items-center glass-well p-0.5 rounded-md border studio-border shrink-0"
          >
            <button
              type="button"
              data-testid="tool-select-btn"
              onClick={() => setTimelineTool('select')}
              aria-pressed={timelineTool === 'select'}
              title="Selection Tool (V) — Move, trim, drag tracks & marquee box select"
              className={`h-5 px-1.5 rounded text-[10px] font-medium flex items-center gap-0.5 whitespace-nowrap shrink-0 transition-all ${
                timelineTool === 'select' ? 'studio-accent-active' : 'studio-ghost'
              }`}
            >
              <SelectArrowIcon className="w-3 h-3" />
              <span className="font-mono text-[9px] opacity-85">V</span>
            </button>
            <button
              type="button"
              data-testid="tool-ripple-btn"
              onClick={() => setTimelineTool('ripple')}
              aria-pressed={timelineTool === 'ripple'}
              title="Ripple Edit Tool (B) — Trim clip edge & shift downstream clips automatically"
              className={`h-5 px-1.5 rounded text-[10px] font-medium flex items-center gap-0.5 whitespace-nowrap shrink-0 transition-all ${
                timelineTool === 'ripple'
                  ? 'bg-amber-500/25 text-amber-600 dark:text-amber-300 border border-amber-500/50'
                  : 'studio-ghost'
              }`}
            >
              <RippleTrimIcon className="w-3 h-3" />
              <span className="font-mono text-[9px] opacity-85">B</span>
            </button>
            <button
              type="button"
              data-testid="tool-stretch-btn"
              onClick={() => setTimelineTool('stretch')}
              aria-pressed={timelineTool === 'stretch'}
              title="Rate Stretch Tool (R) — Drag right clip edge to scale playback speed"
              className={`h-5 px-1.5 rounded text-[10px] font-medium flex items-center gap-0.5 whitespace-nowrap shrink-0 transition-all ${
                timelineTool === 'stretch'
                  ? 'bg-violet-500/25 text-violet-600 dark:text-violet-300 border border-violet-500/50'
                  : 'studio-ghost'
              }`}
            >
              <RateStretchIcon className="w-3 h-3" />
              <span className="font-mono text-[9px] opacity-85">R</span>
            </button>
            <button
              type="button"
              data-testid="tool-razor-btn"
              onClick={() => setTimelineTool('razor')}
              aria-pressed={timelineTool === 'razor'}
              title="Razor Blade Tool (C) — Click clip to cut · Shift+Click cuts all unlocked tracks"
              className={`h-5 px-1.5 rounded text-[10px] font-medium flex items-center gap-0.5 whitespace-nowrap shrink-0 transition-all ${
                timelineTool === 'razor'
                  ? 'bg-rose-500/25 text-rose-500 dark:text-rose-300 border border-rose-500/50'
                  : 'studio-ghost'
              }`}
            >
              <RazorBladeIcon className="w-3 h-3" />
              <span className="font-mono text-[9px] opacity-85">C</span>
            </button>
          </div>

          <button
            type="button"
            onClick={splitSelectedClip}
            disabled={!selectedClipId}
            title="Split selected clip at playhead (S) · Shift+S cuts all tracks"
            className="h-6 px-1.5 rounded-md text-[11px] font-medium studio-ghost disabled:opacity-30 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Scissors className="w-3 h-3" />
            <span className="hidden xl:inline">Split</span>
          </button>

          <button
            type="button"
            onClick={freezeFrameSelectedClip}
            disabled={!selectedClipId}
            title="Insert 2s Freeze Frame hold at playhead"
            className="h-6 px-1.5 rounded-md text-[11px] font-medium studio-ghost disabled:opacity-30 hidden 2xl:flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Snowflake className="w-3 h-3 text-sky-400" />
            <span>Freeze</span>
          </button>

          <button
            type="button"
            onClick={duplicateSelectedClip}
            disabled={!selectedClipId}
            title="Duplicate selected clip (Cmd/Ctrl+D)"
            className="h-6 w-6 rounded-md text-[11px] font-medium studio-ghost disabled:opacity-30 flex items-center justify-center shrink-0"
          >
            <Copy className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => deleteSelectedClips(false)}
            disabled={selectedSet.size === 0}
            title="Delete selected clip(s) (Delete) · Shift+Delete for Ripple Delete"
            className="h-6 w-6 rounded-md text-[11px] font-medium studio-ghost hover:text-rose-500 disabled:opacity-30 flex items-center justify-center shrink-0"
          >
            <Trash2 className="w-3 h-3" />
          </button>

          <div
            style={{ backgroundColor: timelineTokens.dividerColor }}
            className="w-px h-3.5 shrink-0"
          />

          {/* Prev / Next Edit Point Navigation (Up / Down Arrows) */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              data-testid="timeline-prev-edit-btn"
              onClick={() => jumpToAdjacentEdit('prev')}
              aria-label="Jump to previous edit point"
              title="Jump to Previous Edit Point / Marker (↑)"
              className="h-6 w-5 rounded studio-ghost flex items-center justify-center"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="timeline-next-edit-btn"
              onClick={() => jumpToAdjacentEdit('next')}
              aria-label="Jump to next edit point"
              title="Jump to Next Edit Point / Marker (↓)"
              className="h-6 w-5 rounded studio-ghost flex items-center justify-center"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center glass-well p-0.5 rounded-md border studio-border shrink-0">
            <button
              type="button"
              onClick={() => addMarker()}
              aria-label="Add chapter marker"
              title="Add chapter marker at playhead (M)"
              className="h-5 px-1.5 rounded text-[11px] font-medium studio-ghost flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <BookmarkPlus className="w-3 h-3 studio-accent-text" />
              <span className="hidden 2xl:inline">Marker</span>
            </button>
            <button
              ref={markersBtnRef}
              type="button"
              data-testid="toggle-markers-manager"
              aria-pressed={markersManagerOpen}
              aria-label={`Manage chapter markers (${(project.project.markers ?? []).length})`}
              title="Open Chapter Markers Manager — rename, recolor, jump & copy YouTube chapters"
              onClick={() => {
                setBeatSyncOpen(false);
                setTimelineSearchOpen(false);
                setMarkersManagerOpen((open) => !open);
              }}
              className={`h-5 px-1.5 rounded text-[10px] font-mono tabular-nums font-semibold transition-colors ${
                markersManagerOpen
                  ? 'bg-[var(--studio-accent)]/20 studio-text'
                  : 'studio-text-muted hover:studio-text'
              }`}
            >
              {(project.project.markers ?? []).length}
            </button>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setWorkAreaIn()}
              title="Set Work Area In point at playhead (I)"
              className={`h-6 px-1.5 rounded text-[10px] font-mono font-semibold whitespace-nowrap shrink-0 border ${
                workArea ? 'studio-accent-active' : 'border-transparent studio-ghost'
              }`}
            >
              [In
            </button>
            <button
              type="button"
              onClick={() => setWorkAreaOut()}
              title="Set Work Area Out point at playhead (O)"
              className={`h-6 px-1.5 rounded text-[10px] font-mono font-semibold whitespace-nowrap shrink-0 border ${
                workArea ? 'studio-accent-active' : 'border-transparent studio-ghost'
              }`}
            >
              Out]
            </button>
            {workArea && (
              <button
                type="button"
                onClick={clearWorkArea}
                title={`Clear Work Area (${workArea.inSec.toFixed(1)}s–${workArea.outSec.toFixed(1)}s)`}
                className="h-6 px-1 rounded text-[10px] font-mono whitespace-nowrap shrink-0 studio-ghost hover:text-rose-500"
              >
                ×
              </button>
            )}
          </div>

          <div
            style={{ backgroundColor: timelineTokens.dividerColor }}
            className="w-px h-3.5 shrink-0"
          />

          <button
            type="button"
            onClick={toggleSnapToBeats}
            aria-label="Toggle magnetic snapping"
            title="Toggle Magnetic Snapping (Playhead, Clip Edges, Markers & Beat Grid)"
            className={`h-6 px-1.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 flex items-center gap-1 transition-all border ${
              snapToBeats ? 'studio-accent-active' : 'border-transparent studio-ghost'
            }`}
          >
            <Magnet className="w-3 h-3" />
          </button>

          <button
            type="button"
            data-testid="timeline-follow-playhead-btn"
            onClick={() => setFollowPlayhead((v) => !v)}
            aria-pressed={followPlayhead}
            aria-label="Follow playhead"
            title="Auto-Scroll Timeline to Follow Playhead during Playback & Scene Jumps"
            className={`h-6 px-1.5 rounded-md text-[10.5px] font-medium whitespace-nowrap shrink-0 flex items-center gap-1 transition-all border ${
              followPlayhead ? 'studio-accent-active' : 'border-transparent studio-ghost'
            }`}
          >
            <Crosshair className="w-3 h-3" />
            <span className="hidden xl:inline">Follow</span>
          </button>

          <button
            ref={bpmBtnRef}
            type="button"
            data-testid="timeline-bpm-btn"
            aria-expanded={beatSyncOpen}
            aria-label={`Open Beat-Sync Rhythm Studio (${project.project.bpm} BPM)`}
            onClick={() => {
              setMarkersManagerOpen(false);
              setTimelineSearchOpen(false);
              setBeatSyncOpen((v) => !v);
            }}
            title="Beat-Sync Rhythm Studio (Tap Tempo, Beat-Slice & Quantize)"
            className={`h-6 px-1.5 rounded-md text-[10px] font-mono tabular-nums whitespace-nowrap shrink-0 flex items-center gap-1 border transition-all ${
              beatSyncOpen ? 'studio-accent-active' : 'border-transparent studio-ghost'
            }`}
          >
            <Activity className="w-3 h-3 text-emerald-500" />
            <span>{project.project.bpm}</span>
          </button>

          {/* Compact Expandable Timeline Clip Finder (Cmd/Ctrl+F) */}
          {timelineSearchOpen ? (
            <div
              ref={searchContainerRef}
              data-testid="timeline-search-bar"
              className="flex items-center gap-1 h-6 px-1.5 rounded-md glass-well border studio-border shrink-0"
            >
              <Search className="w-3 h-3 studio-text-muted shrink-0" />
              <input
                ref={timelineSearchInputRef}
                type="text"
                data-testid="timeline-search-input"
                value={timelineQuery}
                autoFocus
                onChange={(e) => {
                  setTimelineQuery(e.target.value);
                  setSearchMatchIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    closeTimelineSearch();
                  } else if (e.key === 'Enter' && searchResult.matches.length > 0) {
                    e.preventDefault();
                    jumpToSearchMatch(e.shiftKey ? safeSearchMatchIdx - 1 : safeSearchMatchIdx + 1);
                  }
                }}
                placeholder="Find clip..."
                className="w-[104px] bg-transparent text-[10.5px] studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none"
              />
              {hasActiveSearch && (
                <span
                  data-testid="timeline-search-count"
                  className="text-[9.5px] font-mono tabular-nums studio-accent-text shrink-0"
                >
                  {searchResult.matches.length > 0
                    ? `${safeSearchMatchIdx + 1}/${searchResult.matches.length}`
                    : '0'}
                </span>
              )}
              {searchResult.matches.length > 0 && (
                <div className="flex items-center shrink-0">
                  <button
                    type="button"
                    data-testid="timeline-search-prev"
                    onClick={() => jumpToSearchMatch(safeSearchMatchIdx - 1)}
                    aria-label="Previous matching clip"
                    title="Previous match (Shift+Enter)"
                    className="p-0.5 studio-ghost rounded"
                  >
                    <ChevronLeft className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    data-testid="timeline-search-next"
                    onClick={() => jumpToSearchMatch(safeSearchMatchIdx + 1)}
                    aria-label="Next matching clip"
                    title="Next match (Enter)"
                    className="p-0.5 studio-ghost rounded"
                  >
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              )}
              <button
                type="button"
                aria-label="Close timeline search"
                onClick={closeTimelineSearch}
                className="p-0.5 studio-ghost rounded"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-testid="timeline-search-toggle"
              onClick={() => {
                setMarkersManagerOpen(false);
                setBeatSyncOpen(false);
                setTimelineSearchOpen(true);
              }}
              aria-label="Find clip on timeline"
              title="Find & jump to any clip, dialogue line, or shader (⌘/Ctrl+F)"
              className="h-6 w-6 rounded-md studio-ghost flex items-center justify-center shrink-0"
            >
              <Search className="w-3 h-3" />
            </button>
          )}

          {!validation.valid && (
            <button
              type="button"
              onClick={fixTimelineGaps}
              className="h-6 px-1.5 rounded-md bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 text-[10.5px] font-medium text-amber-700 dark:text-amber-200 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="w-3 h-3" />
              <span>Fix {validation.gapCount || validation.errorCount}</span>
            </button>
          )}
        </div>

        {/* Right Track Height Density, Zoom, Fit & Shortcuts */}
        <div className="flex items-center gap-1 shrink-0">
          <div
            role="group"
            aria-label="Track height density"
            className="flex items-center glass-well p-0.5 rounded-md border studio-border shrink-0"
          >
            {TRACK_DENSITY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`timeline-density-${preset.id}`}
                onClick={() => updatePrefs({ trackHeightPx: preset.px })}
                aria-pressed={activeDensityId === preset.id}
                title={preset.title}
                className={`h-5 w-5 rounded text-[9.5px] font-mono font-semibold flex items-center justify-center transition-all ${
                  activeDensityId === preset.id ? 'studio-accent-active' : 'studio-ghost'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setTimelineZoom(timelineZoom - 12)}
              aria-label="Zoom out timeline"
              className="p-1 studio-ghost rounded"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <input
              aria-label="Timeline zoom"
              type="range"
              min={16}
              max={180}
              step={2}
              value={timelineZoom}
              onChange={(e) => setTimelineZoom(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right, var(--studio-accent) 0%, var(--studio-accent) ${zoomPct}%, var(--studio-border-strong) ${zoomPct}%, var(--studio-border-strong) 100%)`,
              }}
              className="w-10"
            />
            <button
              type="button"
              onClick={() => setTimelineZoom(timelineZoom + 12)}
              aria-label="Zoom in timeline"
              className="p-1 studio-ghost rounded"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleFitZoom}
              aria-label="Zoom timeline to fit sequence"
              title="Zoom to Fit Sequence (Shift+Z)"
              className="p-1 studio-ghost rounded"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('staredit:open-shortcuts'))}
            aria-label="Keyboard Shortcuts"
            title="Pro NLE Keyboard Shortcuts (?)"
            className="h-6 w-6 rounded-md studio-ghost flex items-center justify-center"
          >
            <Keyboard className="w-3.5 h-3.5" />
          </button>
          {!isFloating && (
            <button
              type="button"
              onClick={() => ejectPanel('timeline')}
              aria-label="Eject Timeline panel"
              title="Eject Timeline as floating window"
              className="h-6 w-6 rounded-md studio-ghost flex items-center justify-center"
            >
              <EjectPanelIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Tracks + Scrollable Lanes Grid */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Track Headers Column (Channel Code + Inline-Renamable Title + Telemetry + M/S/Lock) */}
        <div
          style={{ backgroundColor: timelineTokens.headerBg }}
          className="w-[152px] sm:w-[186px] lg:w-[232px] shrink-0 border-r studio-border flex flex-col"
        >
          <div className="h-9 px-1.5 sm:px-2.5 border-b studio-border flex items-center justify-between text-[10px] font-mono studio-text-muted gap-1">
            <span className="tabular-nums whitespace-nowrap">
              <span className="hidden sm:inline">Tracks · </span>
              <span className="sm:hidden">T·</span>
              {project.tracks.length}
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => addTrack('visual')}
                title="Add Visual Overlay Track"
                className="px-1 h-4 rounded studio-ghost text-[9px] font-semibold"
              >
                +V
              </button>
              <button
                type="button"
                onClick={() => addTrack('scene3d')}
                title="Add 3D Stage Track"
                className="px-1 h-4 rounded studio-ghost text-[9px] font-semibold"
              >
                +3D
              </button>
              <button
                type="button"
                onClick={() => addTrack('audio')}
                title="Add Audio Bus Track"
                className="px-1 h-4 rounded studio-ghost text-[9px] font-semibold"
              >
                +A
              </button>
            </div>
          </div>

          <div
            ref={trackHeadersRef}
            className="flex-1 overflow-y-hidden"
          >
            {project.tracks.map((track) => {
              const summary = trackSummaries[track.id];
              const code = summary?.code ?? 'V1';
              const isRenaming = renamingTrackId === track.id;
              const badgeStyle = getTrackBadgeStyle(track, timelineTokens);
              return (
                <div
                  key={track.id}
                  style={{
                    height: `${prefs.trackHeightPx}px`,
                    borderBottom: `1px solid ${timelineTokens.dividerColor}`,
                  }}
                  className={`px-1.5 sm:px-2 flex items-center justify-between gap-1 hover:bg-[var(--studio-hover-bg)] transition-colors ${
                    track.muted ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1">
                    <span
                      style={{
                        backgroundColor: badgeStyle.bg,
                        borderColor: badgeStyle.border,
                        color: badgeStyle.text,
                      }}
                      className="w-5 sm:w-6 h-5 rounded-[4px] border text-[8.5px] sm:text-[9px] font-mono font-bold tabular-nums flex items-center justify-center shrink-0"
                    >
                      {code}
                    </span>
                    <div className="min-w-0 flex-1 leading-tight">
                      {isRenaming ? (
                        <input
                          type="text"
                          autoFocus
                          aria-label={`Rename ${track.name ?? track.id}`}
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => {
                            renameTrack(track.id, renameDraft);
                            setRenamingTrackId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              renameTrack(track.id, renameDraft);
                              setRenamingTrackId(null);
                            } else if (e.key === 'Escape') {
                              setRenamingTrackId(null);
                            }
                          }}
                          className="w-full h-4 px-1 text-[11px] rounded glass-well border studio-border studio-text outline-none"
                        />
                      ) : (
                        <div
                          onDoubleClick={() => {
                            setRenamingTrackId(track.id);
                            setRenameDraft(track.name ?? track.id);
                          }}
                          title="Double-click to rename track"
                          className="text-[11px] font-medium studio-text truncate cursor-text"
                        >
                          {track.name ?? track.id}
                        </div>
                      )}
                      {showTwoRowDetails && summary && (
                        <div className="text-[9.5px] font-mono tabular-nums studio-text-muted truncate mt-0.5">
                          {summary.metaLine}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleTrackMute(track.id)}
                      aria-label={`${track.muted ? 'Unmute' : 'Mute'} ${track.name ?? track.id}`}
                      aria-pressed={Boolean(track.muted)}
                      title="Mute Track"
                      className={`w-4 sm:w-[18px] h-4 sm:h-[18px] rounded text-[9px] sm:text-[9.5px] font-mono font-medium flex items-center justify-center transition-colors ${
                        track.muted
                          ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/40'
                          : 'studio-ghost'
                      }`}
                    >
                      {track.muted ? <VolumeX className="w-2.5 h-2.5" /> : 'M'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleTrackSolo(track.id)}
                      aria-label={`${track.solo ? 'Unsolo' : 'Solo'} ${track.name ?? track.id}`}
                      aria-pressed={Boolean(track.solo)}
                      title="Solo Track"
                      className={`w-4 sm:w-[18px] h-4 sm:h-[18px] rounded text-[9px] sm:text-[9.5px] font-mono font-medium flex items-center justify-center transition-colors ${
                        track.solo
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40'
                          : 'studio-ghost'
                      }`}
                    >
                      S
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleTrackLock(track.id)}
                      aria-label={`${track.locked ? 'Unlock' : 'Lock'} ${track.name ?? track.id}`}
                      aria-pressed={Boolean(track.locked)}
                      title="Lock Track"
                      className={`w-4 sm:w-[18px] h-4 sm:h-[18px] rounded flex items-center justify-center transition-colors ${
                        track.locked ? 'studio-accent-active border' : 'studio-ghost'
                      }`}
                    >
                      {track.locked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Scrollable Dual-Band Broadcast Ruler & Pro Clip Lanes */}
        <div
          ref={lanesScrollRef}
          onWheel={handleLanesWheel}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (trackHeadersRef.current) {
              trackHeadersRef.current.scrollTop = el.scrollTop;
            }
            setHoverPreview(null);
            setScrollMetrics({
              scrollLeft: el.scrollLeft,
              clientWidth: Math.max(200, el.clientWidth),
            });
          }}
          style={{ backgroundColor: timelineTokens.lanesBg }}
          className="flex-1 overflow-x-auto overflow-y-auto relative"
        >
          <div style={{ width: `${totalWidthPx}px` }} className="relative min-h-full">
            {/* Dual-Band Broadcast Ruler (Top: Major/Minor Timecodes, Bottom: Chapter Markers & Beats) */}
            <div
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              onPointerUp={handleRulerPointerUp}
              onPointerLeave={() => setRulerHoverSec(null)}
              style={{
                backgroundColor: timelineTokens.rulerBg,
                backdropFilter: timelineTokens.finish === 'glass' ? 'blur(12px)' : undefined,
              }}
              className="sticky top-0 z-30 h-9 border-b studio-border cursor-ew-resize relative"
            >
              {workArea && (
                <div
                  data-testid="work-area-bar"
                  style={{
                    left: `${workArea.inSec * timelineZoom}px`,
                    width: `${Math.max(8, (workArea.outSec - workArea.inSec) * timelineZoom)}px`,
                    backgroundColor: 'rgba(var(--studio-accent-rgb), 0.24)',
                    borderColor: 'var(--studio-accent)',
                  }}
                  className="absolute top-0 bottom-0 border-x-2 pointer-events-none z-20"
                />
              )}

              {prefs.showBeatGrid &&
                beatMarkers.map((bt, idx) => (
                  <div
                    key={`b-${idx}`}
                    style={{
                      left: `${bt * timelineZoom}px`,
                      backgroundColor: 'rgba(var(--studio-accent-rgb), 0.42)',
                    }}
                    className="absolute bottom-0 w-px h-1.5 pointer-events-none"
                  />
                ))}

              {rulerTicks.map((tick) =>
                tick.isMajor ? (
                  <div
                    key={`maj-${tick.sec}`}
                    style={{
                      left: `${tick.sec * timelineZoom}px`,
                      borderLeftColor: timelineTokens.dividerColor,
                    }}
                    className="absolute top-0 bottom-0 border-l pl-1 pt-[2px] text-[9px] leading-none font-mono tabular-nums studio-text-muted pointer-events-none flex items-start"
                  >
                    {tick.label}
                  </div>
                ) : (
                  <div
                    key={`min-${tick.sec}`}
                    style={{
                      left: `${tick.sec * timelineZoom}px`,
                      backgroundColor: timelineTokens.rulerMinorTick,
                    }}
                    className="absolute top-0 h-2 w-px pointer-events-none"
                  />
                ),
              )}

              {(() => {
                const sortedMarkers = [...(project.project.markers ?? [])].sort(
                  (a, b) => a.timeSec - b.timeSec,
                );
                return sortedMarkers.map((marker, idx) => {
                  const nextMarker = sortedMarkers[idx + 1];
                  const gapPx = nextMarker
                    ? Math.max(22, (nextMarker.timeSec - marker.timeSec) * timelineZoom - 4)
                    : Math.max(88, (project.project.durationSec - marker.timeSec) * timelineZoom - 4);
                  return (
                    <button
                      key={marker.id}
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsPlaying(false);
                        setCurrentTimeSec(marker.timeSec);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        removeMarker(marker.id);
                      }}
                      title={`${marker.label} @ ${marker.timeSec.toFixed(2)}s (click to seek, double-click to remove)`}
                      style={{
                        left: `${marker.timeSec * timelineZoom + 2}px`,
                        maxWidth: `${Math.floor(gapPx)}px`,
                        backgroundColor: timelineTokens.markerBg,
                        borderColor: timelineTokens.markerBorder,
                        color: timelineTokens.markerText,
                      }}
                      className="absolute bottom-[2px] z-40 px-1.5 h-[15px] rounded-[3px] border text-[8.5px] font-mono font-medium shadow-sm flex items-center gap-1 whitespace-nowrap overflow-hidden transition-all hover:brightness-105"
                    >
                      <span
                        className="text-[8px] shrink-0"
                        style={{ color: marker.color || 'var(--studio-accent)' }}
                      >
                        ◆
                      </span>
                      <span className="truncate">{marker.label}</span>
                    </button>
                  );
                });
              })()}

              {rulerHoverSec !== null && !scrubbing && (
                <div
                  style={{
                    left: `${rulerHoverSec * timelineZoom}px`,
                    backgroundColor: timelineTokens.rulerHoverPillBg,
                    color: timelineTokens.rulerHoverPillText,
                  }}
                  className="absolute top-0.5 -translate-x-1/2 z-40 px-1 py-px rounded text-[8.5px] font-mono tabular-nums pointer-events-none whitespace-nowrap shadow-sm"
                >
                  {formatClockValue(rulerHoverSec)}
                </div>
              )}

              <div
                ref={playheadHeadRef}
                style={{
                  left: 0,
                  transform: `translate3d(${playheadX}px, 0, 0) translateX(-50%)`,
                }}
                className="absolute bottom-0 pointer-events-none z-40 will-change-transform"
              >
                <svg width="12" height="10" viewBox="0 0 12 10" fill="none">
                  <path
                    d="M1 1.5C1 0.67 1.67 0 2.5 0H9.5C10.33 0 11 0.67 11 1.5V5L6 9.8L1 5V1.5Z"
                    fill="var(--studio-accent)"
                  />
                </svg>
              </div>
            </div>

            {/* Track Lanes Container */}
            <div
              ref={lanesContentRef}
              onPointerDown={handleLanesBackgroundPointerDown}
              className={`relative ${
                timelineTool === 'razor' ? 'cursor-crosshair' : ''
              }`}
            >
              {prefs.showBeatGrid &&
                beatMarkers.map((bt, idx) => (
                  <div
                    key={`lane-beat-${idx}`}
                    style={{
                      left: `${bt * timelineZoom}px`,
                      backgroundColor: timelineTokens.beatLineColor,
                    }}
                    className="pointer-events-none absolute top-0 bottom-0 w-px z-0"
                  />
                ))}

              {(project.project.markers ?? []).map((marker) => (
                <div
                  key={`lane-mk-${marker.id}`}
                  style={{
                    left: `${marker.timeSec * timelineZoom}px`,
                    borderColor: marker.color
                      ? `${marker.color}${timelineTokens.isLight ? '55' : '38'}`
                      : timelineTokens.isLight
                        ? 'rgba(var(--studio-accent-rgb), 0.26)'
                        : 'rgba(var(--studio-accent-rgb), 0.18)',
                  }}
                  className="pointer-events-none absolute top-0 bottom-0 w-px border-l border-dashed z-0"
                />
              ))}

              {rulerHoverSec !== null && !scrubbing && (
                <div
                  style={{
                    left: `${rulerHoverSec * timelineZoom}px`,
                    backgroundColor: timelineTokens.rulerHoverLine,
                  }}
                  className="pointer-events-none absolute top-0 bottom-0 w-px z-20"
                />
              )}

              {/* Global Shift+Razor full-height cut line */}
              {timelineTool === 'razor' && razorHover?.allTracks && (
                <div
                  style={{ left: `${razorHover.sec * timelineZoom}px` }}
                  className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.95)] z-40"
                />
              )}

              {/* Live Marquee Box Selection Overlay */}
              {marquee && (
                <div
                  data-testid="timeline-marquee-box"
                  style={{
                    left: `${Math.min(marquee.startX, marquee.curX)}px`,
                    top: `${Math.min(marquee.startY, marquee.curY)}px`,
                    width: `${Math.abs(marquee.curX - marquee.startX)}px`,
                    height: `${Math.abs(marquee.curY - marquee.startY)}px`,
                    borderColor: 'var(--studio-accent)',
                    backgroundColor: 'rgba(var(--studio-accent-rgb), 0.16)',
                  }}
                  className="pointer-events-none absolute border rounded-[3px] z-40"
                />
              )}

              {project.tracks.map((track, trackIdx) => (
                <div
                  key={track.id}
                  style={{
                    height: `${prefs.trackHeightPx}px`,
                    backgroundColor: trackIdx % 2 === 1 ? timelineTokens.laneAltBg : 'transparent',
                    borderBottom: `1px solid ${timelineTokens.dividerColor}`,
                  }}
                  className={`relative ${track.muted ? 'opacity-40' : ''}`}
                >
                  {track.clips.map((clip) => {
                    const leftPx = clip.startSec * timelineZoom;
                    const widthPx = Math.max(20, clip.durationSec * timelineZoom);
                    const isSelected = selectedSet.has(clip.id);
                    const colorFamily = resolveClipColorFamily(clip);
                    const palette = timelineTokens.clipPalettes[colorFamily];
                    const summary = summarizeClipDetails(clip, fps, assetMap, prefs.timecodeFormat);
                    const visualPreview = resolveClipVisualPreview(clip, assetMap);
                    const KindIcon = getClipKindIcon(clip, Boolean(summary.thumbnailUrl));

                    const peaks =
                      prefs.showWaveforms && clip.kind === 'audio'
                        ? generateWaveformPeaks(
                            clip.id,
                            Math.max(20, Math.min(120, Math.floor(widthPx / 3))),
                          )
                        : null;

                    const clipPlayProgress =
                      clip.durationSec > 0
                        ? Math.max(0, Math.min(1, (currentTimeSec - clip.startSec) / clip.durationSec))
                        : 0;

                    const fadeInPx =
                      clip.kind === 'audio' && clip.fadeInSec
                        ? Math.min(widthPx * 0.45, clip.fadeInSec * timelineZoom)
                        : 0;
                    const fadeOutPx =
                      clip.kind === 'audio' && clip.fadeOutSec
                        ? Math.min(widthPx * 0.45, clip.fadeOutSec * timelineZoom)
                        : 0;

                    const gainTopPct = clip.kind === 'audio' ? gainDbToTopPct(clip.gainDb) : 50;

                    const hasArtworkThumb = Boolean(visualPreview.thumbnailUrl);
                    const showVisualPreviewTile =
                      clip.kind !== 'audio' &&
                      (hasArtworkThumb
                        ? widthPx >= 72
                        : visualPreview.visualKind === 'shader' || visualPreview.visualKind === 'scene3d'
                          ? widthPx >= 76
                          : widthPx >= 96);
                    const filmstripFrameCount =
                      hasArtworkThumb && isExpandedLane && widthPx >= 170
                        ? widthPx >= 260
                          ? 3
                          : 2
                        : 1;
                    const singleThumbW = isExpandedLane ? 54 : showTwoRowDetails ? 42 : 30;
                    const thumbStripW =
                      visualPreview.visualKind === 'template' || visualPreview.visualKind === 'captions'
                        ? isExpandedLane
                          ? 38
                          : 30
                        : singleThumbW * filmstripFrameCount;

                    const hasKeyframes = summary.keyframeMarkers.length > 0;
                    const showDurationOnRow1 = widthPx >= 64;
                    const showSecondRow = showTwoRowDetails && widthPx >= 82;

                    const transitionSpanPx = clip.transitionOut
                      ? Math.max(22, Math.round(clip.transitionOut.durationSec * timelineZoom))
                      : 0;

                    const rightTrimHoverColor =
                      timelineTool === 'ripple'
                        ? 'hover:bg-amber-500/75'
                        : timelineTool === 'stretch'
                          ? 'hover:bg-violet-500/75'
                          : '';

                    const updateClipHoverPreview = (e: React.PointerEvent<HTMLDivElement>) => {
                      if (dragRef.current || scrubbing || contextMenu || timelineTool === 'razor') {
                        return;
                      }
                      const rect = e.currentTarget.getBoundingClientRect();
                      const localX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
                      const progress = rect.width > 0 ? localX / rect.width : 0;
                      const hoverSec = Number((clip.startSec + progress * clip.durationSec).toFixed(2));
                      setHoverPreview({
                        clip,
                        track,
                        trackCode: trackCodes[track.id] ?? 'V1',
                        summary,
                        visual: visualPreview,
                        palette,
                        anchorX: e.clientX,
                        anchorTopY: rect.top,
                        hoverSec,
                        hoverProgress: progress,
                        formattedHoverTime: formatClockValue(hoverSec),
                      });
                    };

                    return (
                      <React.Fragment key={clip.id}>
                        <div
                          data-clip-card="1"
                          data-testid={`timeline-clip-${clip.id}`}
                          data-disabled={clip.disabled ? 'true' : 'false'}
                          data-clip-theme-mode={timelineTokens.mode}
                          onPointerDown={(e) => {
                            if (e.button === 2) {
                              e.stopPropagation();
                              return;
                            }
                            startClipDrag(e, 'move', track, trackIdx, clip);
                          }}
                          onContextMenu={(e) => {
                            setHoverPreview(null);
                            openClipContextMenu(e, track, clip);
                          }}
                          onPointerEnter={(e) => {
                            setHoveredClipId(clip.id);
                            updateClipHoverPreview(e);
                          }}
                          onPointerMove={(e) => {
                            if (timelineTool === 'razor') {
                              setHoverPreview(null);
                              if (track.locked && !e.shiftKey) {
                                if (razorHover?.clipId === clip.id) setRazorHover(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              const localX = Math.max(2, Math.min(rect.width - 2, e.clientX - rect.left));
                              const sec = Number((clip.startSec + localX / timelineZoom).toFixed(2));
                              setRazorHover({ clipId: clip.id, localX, sec, allTracks: e.shiftKey });
                              return;
                            }
                            if (razorHover?.clipId === clip.id) setRazorHover(null);
                            updateClipHoverPreview(e);
                          }}
                          onPointerLeave={() => {
                            if (hoveredClipId === clip.id) setHoveredClipId(null);
                            if (razorHover?.clipId === clip.id) setRazorHover(null);
                            setHoverPreview((cur) => (cur?.clip.id === clip.id ? null : cur));
                          }}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                            background: isSelected ? palette.bgSelected : palette.bg,
                            borderColor: isSelected ? 'var(--studio-accent)' : palette.border,
                            borderRadius: `${timelineTokens.clipRadiusPx}px`,
                            boxShadow: isSelected
                              ? timelineTokens.clipSelectedShadow
                              : timelineTokens.clipBaseShadow,
                            backdropFilter: timelineTokens.clipBackdropFilter,
                            WebkitBackdropFilter: timelineTokens.clipBackdropFilter,
                          }}
                          className={`group/clip absolute top-[2.5px] bottom-[2.5px] border flex items-stretch overflow-hidden transition-[filter,box-shadow,opacity] duration-150 ${
                            isSelected ? 'z-20' : 'z-10 hover:brightness-[1.03]'
                          } ${clip.disabled ? 'opacity-45 saturate-50' : ''} ${
                            hasActiveSearch
                              ? searchResult.matchIds.has(clip.id)
                                ? 'ring-1 ring-[var(--studio-accent)] z-25'
                                : 'opacity-25'
                              : ''
                          } ${
                            timelineTool === 'razor'
                              ? 'cursor-crosshair'
                              : 'cursor-grab active:cursor-grabbing'
                          }`}
                        >
                          {/* 2.5px Top Color-Coded Channel Bar */}
                          <div
                            aria-hidden="true"
                            style={{ backgroundColor: palette.topAccent }}
                            className="pointer-events-none absolute top-0 inset-x-0 h-[2.5px] z-20"
                          />

                          {/* Disabled / Bypassed Diagonal Hatch Overlay */}
                          {clip.disabled && (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 z-15"
                              style={{ backgroundImage: timelineTokens.disabledHatchBg }}
                            />
                          )}

                          {/* Pro Visual Preview Tile / Multi-Frame Filmstrip (Media Plates, Shaders, 3D Stages, Motion Templates) */}
                          {showVisualPreviewTile && (
                            <div
                              aria-hidden="true"
                              style={{
                                width: `${thumbStripW}px`,
                                borderRight: `1px solid ${palette.thumbBorder}`,
                                background: visualPreview.fallbackGradient,
                              }}
                              className="relative shrink-0 h-full overflow-hidden pt-[2.5px] pointer-events-none flex items-stretch"
                            >
                              {resolveProjectMediaUrl(visualPreview.thumbnailUrl, project.project.id) ? (
                                Array.from({ length: filmstripFrameCount }).map((_, fIdx) => (
                                  <div
                                    key={fIdx}
                                    style={{
                                      borderLeft:
                                        fIdx > 0 ? '1px solid rgba(255,255,255,0.18)' : undefined,
                                    }}
                                    className="relative flex-1 h-full overflow-hidden bg-black/30"
                                  >
                                    <img
                                      src={resolveProjectMediaUrl(visualPreview.thumbnailUrl, project.project.id)!}
                                      alt=""
                                      referrerPolicy="no-referrer"
                                      draggable={false}
                                      loading="lazy"
                                      style={{
                                        objectPosition:
                                          filmstripFrameCount === 1
                                            ? 'center'
                                            : fIdx === 0
                                              ? '20% center'
                                              : fIdx === 1
                                                ? '50% center'
                                                : '80% center',
                                      }}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                ))
                              ) : visualPreview.visualKind === 'template' ||
                                visualPreview.visualKind === 'captions' ? (
                                <div className="w-full h-full bg-[#0d121d]/92 flex flex-col items-center justify-center gap-0.5 px-1">
                                  <span
                                    style={{ color: palette.topAccent }}
                                    className="text-[10px] font-display font-bold leading-none tracking-tight"
                                  >
                                    {visualPreview.badgeCode}
                                  </span>
                                  <span className="w-3.5 h-[1.5px] rounded-full bg-white/45" />
                                </div>
                              ) : (
                                <div className="w-full h-full flex items-center justify-center bg-black/20">
                                  <KindIcon className="w-3.5 h-3.5 text-white/90 drop-shadow-sm" />
                                </div>
                              )}
                            </div>
                          )}

                          {/* Left Trim Handle */}
                          {timelineTool !== 'razor' && (
                            <div
                              onPointerDown={(e) =>
                                startClipDrag(e, 'trim-left', track, trackIdx, clip)
                              }
                              onMouseEnter={(e) => {
                                e.currentTarget.style.backgroundColor =
                                  timelineTokens.trimHandleHoverBg;
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.backgroundColor = 'transparent';
                              }}
                              className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize z-30 transition-colors"
                            />
                          )}

                          {/* Audio Fade-In / Fade-Out Ramp Overlays */}
                          {fadeInPx > 2 && (
                            <svg
                              aria-hidden="true"
                              className="pointer-events-none absolute left-0 top-[2.5px] bottom-0 h-[calc(100%-2.5px)] z-10"
                              style={{ width: `${fadeInPx}px` }}
                              viewBox="0 0 100 100"
                              preserveAspectRatio="none"
                            >
                              <polygon points="0,0 100,0 0,100" fill={timelineTokens.fadeMaskFill} />
                              <line
                                x1="0"
                                y1="100"
                                x2="100"
                                y2="0"
                                stroke={timelineTokens.fadeStroke}
                                strokeWidth="2.5"
                              />
                            </svg>
                          )}
                          {fadeOutPx > 2 && (
                            <svg
                              aria-hidden="true"
                              className="pointer-events-none absolute right-0 top-[2.5px] bottom-0 h-[calc(100%-2.5px)] z-10"
                              style={{ width: `${fadeOutPx}px` }}
                              viewBox="0 0 100 100"
                              preserveAspectRatio="none"
                            >
                              <polygon points="0,0 100,0 100,100" fill={timelineTokens.fadeMaskFill} />
                              <line
                                x1="0"
                                y1="0"
                                x2="100"
                                y2="100"
                                stroke={timelineTokens.fadeStroke}
                                strokeWidth="2.5"
                              />
                            </svg>
                          )}

                          {/* Interactive Audio Fade Corner Handles */}
                          {clip.kind === 'audio' && !track.locked && timelineTool === 'select' && widthPx >= 48 && (
                            <>
                              <div
                                data-testid={`audio-fade-in-${clip.id}`}
                                title="Drag horizontally to adjust Audio Fade-In"
                                onPointerDown={(e) => startAudioFadeDrag(e, 'in', track, clip)}
                                style={{
                                  left: `${Math.max(4, fadeInPx)}px`,
                                  backgroundColor: timelineTokens.fadeHandleFill,
                                  borderColor: timelineTokens.fadeHandleBorder,
                                }}
                                className="absolute top-[3.5px] -translate-x-1/2 w-[7px] h-[7px] rounded-full border cursor-ew-resize opacity-0 group-hover/clip:opacity-100 hover:scale-125 transition-all z-30"
                              />
                              <div
                                data-testid={`audio-fade-out-${clip.id}`}
                                title="Drag horizontally to adjust Audio Fade-Out"
                                onPointerDown={(e) => startAudioFadeDrag(e, 'out', track, clip)}
                                style={{
                                  right: `${Math.max(4, fadeOutPx)}px`,
                                  backgroundColor: timelineTokens.fadeHandleFill,
                                  borderColor: timelineTokens.fadeHandleBorder,
                                }}
                                className="absolute top-[3.5px] translate-x-1/2 w-[7px] h-[7px] rounded-full border cursor-ew-resize opacity-0 group-hover/clip:opacity-100 hover:scale-125 transition-all z-30"
                              />
                            </>
                          )}

                          {/* Playhead-Illuminated Stereo Audio Waveform + Draggable dB Gain Rubberband */}
                          {clip.kind === 'audio' && (
                            <div
                              className={`absolute inset-x-1 ${
                                showTwoRowDetails ? 'top-[19px] bottom-[2px]' : 'top-[5px] bottom-[2px]'
                              } z-0`}
                            >
                              {peaks && (
                                <div
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-0 flex flex-col justify-center"
                                >
                                  <div
                                    style={{ backgroundColor: palette.waveformCenterLine }}
                                    className="absolute inset-x-0 top-1/2 h-px"
                                  />
                                  <div className="relative h-full flex items-center gap-[1.5px]">
                                    {peaks.map((pk, idx) => {
                                      const heightPct = Math.max(14, Math.round(pk * 92));
                                      const barRatio = idx / Math.max(1, peaks.length - 1);
                                      const isPlayed = barRatio <= clipPlayProgress;
                                      return (
                                        <div
                                          key={idx}
                                          style={{
                                            height: `${heightPct}%`,
                                            backgroundColor: isPlayed
                                              ? palette.waveformPlayed
                                              : palette.waveformUnplayed,
                                          }}
                                          className="flex-1 rounded-[0.5px] min-w-[1px]"
                                        />
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {/* Interactive Audio Gain Rubberband Line (Drag vertically to adjust dB) */}
                              <div
                                data-testid={`audio-gain-line-${clip.id}`}
                                onPointerDown={(e) => startAudioGainDrag(e, track, clip)}
                                title={`Drag up/down to adjust clip gain (${summary.gainLabel ?? '0 dB'})`}
                                style={{ top: `${gainTopPct}%` }}
                                className={`absolute inset-x-0.5 -translate-y-1/2 h-[7px] flex items-center z-20 ${
                                  track.locked || timelineTool === 'razor'
                                    ? 'pointer-events-none'
                                    : 'cursor-ns-resize group/gain'
                                }`}
                              >
                                <div
                                  style={{ backgroundColor: palette.gainLine }}
                                  className="w-full h-[1px] group-hover/gain:h-[2px] transition-all"
                                />
                              </div>
                            </div>
                          )}

                          {/* Theme-Synced Text Content Column (Row 1 + Row 2 with bottom clearance for keyframes) */}
                          <div
                            className={`relative z-10 flex-1 min-w-0 px-2 flex flex-col pointer-events-none ${
                              clip.kind === 'audio' && showTwoRowDetails
                                ? 'justify-start pt-[3.5px]'
                                : hasKeyframes && showSecondRow
                                  ? 'justify-start pt-[3.5px] pb-[9px]'
                                  : 'justify-center pt-[2.5px]'
                            }`}
                          >
                            {/* Row 1: Kind Micro-Icon + Clip Title + Disabled/Speed/Duration */}
                            <div className="flex items-center justify-between gap-1.5 w-full min-w-0 leading-tight">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <KindIcon
                                  style={{ color: palette.iconColor }}
                                  className="w-2.5 h-2.5 shrink-0"
                                />
                                <span
                                  style={{ color: palette.titleColor }}
                                  className={`text-[10.5px] font-semibold truncate tracking-tight ${
                                    clip.disabled ? 'line-through opacity-75' : ''
                                  }`}
                                >
                                  {summary.title}
                                </span>
                                {clip.kind === 'audio' && summary.gainLabel && (
                                  <span
                                    style={{ color: palette.tagColor }}
                                    className="text-[9px] font-mono tabular-nums shrink-0 opacity-90"
                                  >
                                    · {summary.gainLabel}
                                  </span>
                                )}
                                {clip.kind === 'audio' &&
                                  visualPreview.visualKind === 'voice' &&
                                  visualPreview.headlinePreview &&
                                  widthPx >= 170 && (
                                    <span
                                      style={{ color: palette.metaColor }}
                                      className="text-[9px] italic truncate opacity-85"
                                    >
                                      &ldquo;{visualPreview.headlinePreview}&rdquo;
                                    </span>
                                  )}
                              </div>
                              <div
                                style={{ color: palette.metaColor }}
                                className="flex items-center gap-1.5 shrink-0 text-[9.5px] font-mono tabular-nums"
                              >
                                {clip.disabled && (
                                  <span className="text-rose-500 dark:text-rose-300 font-bold tracking-wider">
                                    OFF
                                  </span>
                                )}
                                {summary.speedLabel && (
                                  <span className="text-amber-600 dark:text-amber-300 font-semibold">
                                    {summary.speedLabel}
                                  </span>
                                )}
                                {showDurationOnRow1 && <span>{summary.durationLabel}</span>}
                              </div>
                            </div>

                            {/* Row 2: Unboxed Monospace Clip Telemetry + Live Headline Preview */}
                            {showSecondRow && clip.kind !== 'audio' && summary.inlineTokens.length > 0 && (
                              <div className="mt-[2px] flex items-center gap-1.5 w-full min-w-0 leading-tight">
                                <span
                                  style={{ color: palette.tagColor }}
                                  className="text-[8.5px] font-mono font-bold tracking-wider shrink-0"
                                >
                                  {summary.shortTag}
                                </span>
                                <span
                                  style={{ color: palette.metaColor }}
                                  className="text-[9px] font-mono tabular-nums truncate"
                                >
                                  {visualPreview.visualKind === 'template' &&
                                  visualPreview.headlinePreview &&
                                  widthPx >= 150
                                    ? `${visualPreview.headlinePreview} · ${summary.inlineTokens.join(' · ')}`
                                    : summary.inlineTokens.join(' · ')}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Interactive Keyframe Automation Rail + Draggable Diamond Markers */}
                          {hasKeyframes && (
                            <div className="absolute inset-x-0 bottom-[1px] h-[9px] z-25 pointer-events-none">
                              {summary.keyframeMarkers.length > 1 && (
                                <div
                                  style={{
                                    left: `${Math.max(
                                      2,
                                      Math.min(
                                        98,
                                        (summary.keyframeMarkers[0].timeSec /
                                          Math.max(0.01, clip.durationSec)) *
                                          100,
                                      ),
                                    )}%`,
                                    width: `${Math.max(
                                      0,
                                      Math.min(
                                        96,
                                        ((summary.keyframeMarkers[summary.keyframeMarkers.length - 1]
                                          .timeSec -
                                          summary.keyframeMarkers[0].timeSec) /
                                          Math.max(0.01, clip.durationSec)) *
                                          100,
                                      ),
                                    )}%`,
                                    backgroundColor: timelineTokens.keyframeRail,
                                  }}
                                  className="absolute bottom-[3px] h-[1px]"
                                />
                              )}
                              {summary.keyframeMarkers.map((kf) => {
                                const pct = Math.max(
                                  2,
                                  Math.min(98, (kf.timeSec / Math.max(0.01, clip.durationSec)) * 100),
                                );
                                return (
                                  <span
                                    key={kf.timeSec}
                                    data-testid={`clip-kf-marker-${clip.id}`}
                                    onPointerDown={(e) => startKeyframeDrag(e, track, clip, kf.timeSec)}
                                    title={`KF @ ${kf.timeSec.toFixed(2)}s · ${kf.properties.join(', ')} (drag horizontally to retime)`}
                                    style={{
                                      left: `${pct}%`,
                                      backgroundColor: timelineTokens.keyframeFill,
                                      borderColor: timelineTokens.keyframeBorder,
                                    }}
                                    className="pointer-events-auto cursor-ew-resize absolute bottom-[0.5px] -translate-x-1/2 w-[6px] h-[6px] rotate-45 hover:scale-125 border shadow-sm transition-transform"
                                  />
                                );
                              })}
                            </div>
                          )}

                          {/* Live Crimson Razor Blade Hover Preview Line */}
                          {timelineTool === 'razor' && razorHover?.clipId === clip.id && !razorHover.allTracks && (
                            <div
                              data-testid="razor-hover-line"
                              style={{ left: `${razorHover.localX}px` }}
                              className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.95)] z-30"
                            />
                          )}

                          {/* Right Trim / Ripple / Rate-Stretch Handle */}
                          {timelineTool !== 'razor' && (
                            <div
                              title={
                                timelineTool === 'ripple'
                                  ? 'Drag to Ripple Trim downstream clips'
                                  : timelineTool === 'stretch'
                                    ? 'Drag to Rate Stretch clip speed'
                                    : 'Drag to trim clip end'
                              }
                              onPointerDown={(e) =>
                                startClipDrag(e, 'trim-right', track, trackIdx, clip)
                              }
                              onMouseEnter={(e) => {
                                if (timelineTool === 'select') {
                                  e.currentTarget.style.backgroundColor =
                                    timelineTokens.trimHandleHoverBg;
                                }
                              }}
                              onMouseLeave={(e) => {
                                if (timelineTool === 'select') {
                                  e.currentTarget.style.backgroundColor = 'transparent';
                                }
                              }}
                              className={`absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize z-30 transition-colors ${rightTrimHoverColor}`}
                            />
                          )}
                        </div>

                        {/* Bottom-Docked Proportional Transition Seam Indicator */}
                        {clip.transitionOut && (
                          <div
                            data-testid={`clip-transition-${clip.id}`}
                            title={`Transition: ${humanizeIdentifier(clip.transitionOut.type)} (${clip.transitionOut.durationSec}s) — click to change`}
                            style={{
                              left: `${(clip.startSec + clip.durationSec) * timelineZoom}px`,
                              width: `${transitionSpanPx}px`,
                            }}
                            className="absolute bottom-[3px] h-[15px] -translate-x-1/2 z-25 pointer-events-none flex items-center justify-center"
                          >
                            <div
                              className="absolute inset-x-0 bottom-[1px] h-[3px] rounded-full border-x border-[var(--studio-accent)]/75"
                              style={{
                                backgroundColor: 'rgba(var(--studio-accent-rgb), 0.35)',
                              }}
                            />
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                setHoverPreview(null);
                                openClipContextMenu(e, track, clip);
                              }}
                              style={{
                                backgroundColor: timelineTokens.transitionBg,
                                borderColor: timelineTokens.transitionBorder,
                                color: timelineTokens.transitionText,
                              }}
                              className="pointer-events-auto relative z-10 px-1 h-[13px] max-w-full rounded-[3px] border flex items-center gap-0.5 shadow-sm overflow-hidden cursor-pointer hover:brightness-105 transition-all"
                            >
                              <span className="text-[8.5px] font-mono text-[var(--studio-accent)] leading-none shrink-0">
                                ⇄
                              </span>
                              {transitionSpanPx >= 72 && (
                                <span className="text-[8px] font-mono font-medium truncate leading-none">
                                  {humanizeIdentifier(clip.transitionOut.type)}
                                </span>
                              )}
                            </button>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              ))}
            </div>

            {activeSnapGuideSec !== null && (
              <div
                data-testid="magnetic-snap-guide"
                style={{ left: `${activeSnapGuideSec * timelineZoom}px` }}
                className="absolute top-0 bottom-0 w-[1.5px] bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.9)] z-40 pointer-events-none"
              />
            )}

            <div
              ref={playheadLineRef}
              style={{
                left: 0,
                transform: `translate3d(${playheadX}px, 0, 0)`,
                backgroundColor: 'var(--studio-accent)',
              }}
              className="absolute top-9 bottom-0 w-[1.5px] z-30 pointer-events-none will-change-transform"
            />
          </div>
        </div>
      </div>

      {/* Interactive Sequence Navigator Minimap */}
      <TimelineMinimap
        project={project}
        currentTimeSec={currentTimeSec}
        workArea={workArea}
        scrollLeftPx={scrollMetrics.scrollLeft}
        viewportWidthPx={scrollMetrics.clientWidth}
        totalWidthPx={totalWidthPx}
        tokens={timelineTokens}
        onScrollToPx={(nextLeft) => {
          if (lanesScrollRef.current) {
            lanesScrollRef.current.scrollLeft = nextLeft;
            setScrollMetrics((m) => ({ ...m, scrollLeft: nextLeft }));
          }
        }}
        onSeekSec={(sec) => {
          setIsPlaying(false);
          setCurrentTimeSec(sec);
        }}
        onZoomChange={(nextZoom) => setTimelineZoom(nextZoom)}
      />

      {/* Live Timeline Detail Inspection Footer Bar */}
      <div
        data-testid="timeline-detail-footer"
        style={{ backgroundColor: timelineTokens.footerBg }}
        className="h-6 px-2.5 border-t studio-border flex items-center justify-between gap-3 shrink-0 text-[10px] font-mono tabular-nums overflow-hidden"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
          {liveHudStatus ? (
            <>
              <span className="font-bold uppercase tracking-wider studio-accent-text shrink-0">
                {liveHudStatus}
              </span>
              {inspectedClipSummary && (
                <span className="studio-text-muted truncate">
                  {inspectedClipSummary.title} · {inspectedClipSummary.rangeLabel}
                </span>
              )}
            </>
          ) : selectedSet.size > 1 && !hoveredClipId ? (
            <>
              <span className="font-bold uppercase tracking-wider studio-accent-text shrink-0">
                MULTI · {selectedSet.size} CLIPS
              </span>
              <span className="studio-text-muted truncate">
                Drag any selected clip to batch-move · Alt+←/→ Nudge · D Bypass · ⇧⌫ Ripple Delete
              </span>
            </>
          ) : inspectedClipEntry && inspectedClipSummary ? (
            <>
              <span className="font-bold uppercase tracking-wider studio-accent-text shrink-0">
                {`${trackCodes[inspectedClipEntry.track.id] ?? 'V1'} · ${inspectedClipSummary.shortTag}`}
              </span>
              <span className="font-sans font-semibold text-[10.5px] studio-text-primary truncate max-w-[280px] shrink-0">
                {inspectedClipSummary.title}
              </span>
              <span className="studio-text-muted truncate">
                {inspectedClipSummary.inspectorSegments.join(' · ')}
              </span>
            </>
          ) : (
            <>
              <span className="font-bold uppercase tracking-wider studio-accent-text shrink-0">
                SEQ
              </span>
              <span className="studio-text-muted truncate">{sequenceOverview}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0 studio-text-muted">
          {rulerHoverSec !== null && !scrubbing && (
            <span className="studio-accent-text">Cursor {formatClockValue(rulerHoverSec)}</span>
          )}
          <span ref={timelineClockRef}>
            {formattedClock} / {formattedTotalDuration}
          </span>
        </div>
      </div>

      {/* Pro Right-Click Clip Context Menu */}
      {contextMenu && (
        <TimelineContextMenu
          menu={contextMenu}
          clipboardClip={clipboardClip}
          selectedCount={selectedSet.size}
          onClose={handleCloseContextMenu}
          onSplit={splitSelectedClip}
          onSplitAll={() => splitAllTracksAt()}
          onRippleTrimHead={() => rippleTrimToPlayhead('head')}
          onRippleTrimTail={() => rippleTrimToPlayhead('tail')}
          onDuplicate={duplicateSelectedClip}
          onCopy={copySelectedClip}
          onPaste={pasteClipboardClip}
          onFreeze={freezeFrameSelectedClip}
          onToggleDisable={() => toggleClipDisabled()}
          onSetSpeed={(spd) => updateClip(contextMenu.clip.id, (c) => ({ ...c, speed: spd }))}
          onToggleReverse={() =>
            updateClip(contextMenu.clip.id, (c) => ({ ...c, reversed: !c.reversed }))
          }
          onResetTransform={() =>
            updateClip(contextMenu.clip.id, (c) => ({
              ...c,
              transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
            }))
          }
          onSetLabelColor={(col) => setClipLabelColor(contextMenu.clip.id, col)}
          onSetTransition={(type) => setClipTransition(contextMenu.clip.id, type, 0.75)}
          onRippleDelete={() => deleteSelectedClips(true)}
          onDelete={() => deleteSelectedClips(false)}
        />
      )}

      {/* Pro Quick-Look Hover Preview Popover */}
      {hoverPreview && !contextMenu && !scrubbing && !dragRef.current && timelineTool !== 'razor' && (
        <TimelineClipPreviewPopover
          preview={hoverPreview}
          tokens={timelineTokens}
          projectId={project.project.id}
        />
      )}
    </section>
  );
};
