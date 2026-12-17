import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  AlignHorizontalSpaceAround,
  BookmarkPlus,
  CheckCircle2,
  Hand,
  Scissors,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import {
  BEAT_DIVISIONS,
  BPM_QUICK_PRESETS,
  clearGeneratedBeatMarkers,
  computeTapTempoBpm,
  generateBeatMarkers,
  getBeatStepSec,
  quantizeTrackClipsToBeats,
  sliceClipToBeatGrid,
  type BeatDivision,
} from '../utils/beatSyncOps';
import { computeAnchoredPopoverBounds, type AnchoredPopoverBounds } from '../utils/popoverBounds';

interface TimelineBeatSyncPopoverProps {
  anchorRef?: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

export const TimelineBeatSyncPopover: React.FC<TimelineBeatSyncPopoverProps> = ({
  anchorRef,
  onClose,
}) => {
  const project = useEditorStore((s) => s.project);
  const selectedTrackId = useEditorStore((s) => s.selectedTrackId);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const workArea = useEditorStore((s) => s.workArea);
  const setBpm = useEditorStore((s) => s.setBpm);
  const runBeatDetection = useEditorStore((s) => s.runBeatDetection);
  const commitProject = useEditorStore((s) => s.commitProject);

  const bpm = project.project.bpm;
  const [division, setDivision] = useState<BeatDivision>(4);
  const [detecting, setDetecting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const tapTimesRef = useRef<number[]>([]);

  const unlockedTracks = useMemo(
    () => project.tracks.filter((t) => !t.locked && t.clips.length > 0),
    [project.tracks],
  );
  const [targetTrackId, setTargetTrackId] = useState<string>(
    () =>
      selectedTrackId && unlockedTracks.some((t) => t.id === selectedTrackId)
        ? selectedTrackId
        : unlockedTracks[0]?.id ?? '',
  );

  const activeTrackId = unlockedTracks.some((t) => t.id === targetTrackId)
    ? targetTrackId
    : unlockedTracks[0]?.id ?? '';

  const selectedClip = useMemo(() => {
    if (!selectedClipId) return null;
    for (const track of project.tracks) {
      const found = track.clips.find((c) => c.id === selectedClipId);
      if (found) return { clip: found, locked: track.locked };
    }
    return null;
  }, [project.tracks, selectedClipId]);

  const beatMarkerCount = useMemo(
    () => (project.project.markers ?? []).filter((m) => m.id.startsWith('beat_m_')).length,
    [project.project.markers],
  );

  const stepSec = getBeatStepSec(bpm, division);

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = [...tapTimesRef.current.filter((t) => now - t <= 2500), now].slice(-6);
    tapTimesRef.current = recent;
    const detected = computeTapTempoBpm(recent);
    if (detected !== null) {
      setBpm(detected);
      setStatus(`Tap tempo locked to ${detected} BPM`);
    } else {
      setStatus('Keep tapping rhythm to calculate BPM...');
    }
  };

  const handleAutoDetect = async () => {
    setDetecting(true);
    try {
      await runBeatDetection();
      const updatedBpm = useEditorStore.getState().project.project.bpm;
      setStatus(`Detected sequence beat grid at ${updatedBpm} BPM`);
    } finally {
      setDetecting(false);
    }
  };

  const handleQuantizeTrack = () => {
    if (!activeTrackId) return;
    const res = quantizeTrackClipsToBeats(project, activeTrackId, {
      bpm,
      division,
      closeGaps: true,
    });
    if (res.adjustedCount > 0) {
      commitProject(res.project);
      setStatus(`Quantized ${res.adjustedCount} clip${res.adjustedCount === 1 ? '' : 's'} onto ${bpm} BPM grid`);
    } else {
      setStatus('Track clips are already aligned to this beat grid');
    }
  };

  const handleBeatSliceClip = () => {
    if (!selectedClip || selectedClip.locked) return;
    const res = sliceClipToBeatGrid(project, selectedClip.clip.id, {
      bpm,
      division,
    });
    if (res.createdSlices > 1) {
      commitProject(res.project);
      setStatus(`Sliced "${selectedClip.clip.name ?? selectedClip.clip.id}" into ${res.createdSlices} beat cuts`);
    } else {
      setStatus('Selected clip is shorter than one grid division — choose 1 Beat or 2 Beats');
    }
  };

  const handleDropBeatMarkers = () => {
    const res = generateBeatMarkers(project, {
      bpm,
      division,
      rangeStartSec: workArea ? workArea.inSec : 0,
      rangeEndSec: workArea ? workArea.outSec : project.project.durationSec,
      clearPrevious: true,
    });
    commitProject(res.project);
    setStatus(
      `Placed ${res.addedCount} rhythmic ${division >= 4 ? 'bar' : 'beat'} markers${workArea ? ' inside Work Area' : ''}`,
    );
  };

  const handleClearBeatMarkers = () => {
    const res = clearGeneratedBeatMarkers(project);
    if (res.removedCount > 0) {
      commitProject(res.project);
      setStatus(`Cleared ${res.removedCount} generated beat markers (chapters preserved)`);
    }
  };

  const [bounds, setBounds] = useState<AnchoredPopoverBounds>(() =>
    computeAnchoredPopoverBounds({
      anchorRect: null,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
      viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 720,
      preferredWidth: 360,
      preferredMaxHeight: 460,
      preferPlacement: 'above',
    }),
  );

  useEffect(() => {
    const updatePosition = () => {
      const rect = anchorRef?.current?.getBoundingClientRect() ?? null;
      setBounds(
        computeAnchoredPopoverBounds({
          anchorRect: rect,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          preferredWidth: 360,
          preferredMaxHeight: 460,
          preferPlacement: 'above',
        }),
      );
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [anchorRef, onClose]);

  const popoverNode = (
    <div
      role="dialog"
      aria-label="Beat-Sync Rhythm Studio"
      data-testid="beat-sync-popover"
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: `${bounds.left}px`,
        maxWidth: `${bounds.maxWidth}px`,
        maxHeight: `${bounds.maxHeight}px`,
        ...(bounds.top !== undefined ? { top: `${bounds.top}px` } : { bottom: `${bounds.bottom}px` }),
      }}
      className="z-[95] w-[360px] flex flex-col rounded-xl glass-capsule border studio-border shadow-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="h-9 px-3 border-b studio-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Activity className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span className="text-[11.5px] font-semibold studio-text truncate">
            Beat-Sync Rhythm Studio
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            data-testid="beat-sync-step-badge"
            className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded glass-well border studio-border studio-accent-text whitespace-nowrap"
          >
            {stepSec.toFixed(2)}s
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Beat-Sync Studio"
            className="h-6 w-6 rounded-md studio-ghost flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-3 space-y-3 overflow-y-auto text-[11px]">
        {/* Tempo & Tap Controls */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold studio-text">Sequence Tempo (BPM)</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="tap-tempo-btn"
                onClick={handleTapTempo}
                className="h-6 px-2 rounded-md studio-btn text-[10px] font-medium flex items-center gap-1 whitespace-nowrap"
                title="Click rhythmically to set tempo by ear"
              >
                <Hand className="w-3 h-3 studio-accent-text" />
                <span>Tap</span>
              </button>
              <button
                type="button"
                data-testid="auto-detect-bpm-btn"
                disabled={detecting}
                onClick={() => void handleAutoDetect()}
                className="h-6 px-2 rounded-md studio-btn text-[10px] font-medium flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                title="Analyze audio track beat grid"
              >
                <Sparkles className="w-3 h-3 text-emerald-500" />
                <span>{detecting ? '...' : 'Auto'}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Decrease BPM"
              onClick={() => setBpm(bpm - 1)}
              className="h-7 w-7 rounded-md studio-btn font-mono text-xs flex items-center justify-center shrink-0"
            >
              -
            </button>
            <input
              type="number"
              aria-label="Sequence BPM"
              data-testid="beat-sync-bpm-input"
              min={40}
              max={240}
              value={bpm}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) setBpm(n);
              }}
              className="flex-1 h-7 glass-well rounded-md px-2 text-center font-mono text-xs font-semibold studio-text focus:outline-none"
            />
            <button
              type="button"
              aria-label="Increase BPM"
              onClick={() => setBpm(bpm + 1)}
              className="h-7 w-7 rounded-md studio-btn font-mono text-xs flex items-center justify-center shrink-0"
            >
              +
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {BPM_QUICK_PRESETS.map((preset) => (
              <button
                key={preset.bpm}
                type="button"
                data-testid={`bpm-preset-${preset.bpm}`}
                onClick={() => {
                  setBpm(preset.bpm);
                  setStatus(`Tempo set to ${preset.bpm} BPM`);
                }}
                className={`h-6 rounded-md text-[9.5px] font-mono border transition-all truncate px-1 ${
                  bpm === preset.bpm
                    ? 'studio-accent-active'
                    : 'glass-well studio-border studio-text-muted hover:studio-text'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Division Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="font-semibold studio-text">Grid Division</span>
            <span className="font-mono text-[10px] studio-text-muted">
              1 cut / {stepSec.toFixed(2)}s
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {BEAT_DIVISIONS.map((div) => (
              <button
                key={div.value}
                type="button"
                data-testid={`beat-div-${div.value}`}
                aria-pressed={division === div.value}
                onClick={() => setDivision(div.value)}
                className={`h-6 rounded-md text-[10px] font-medium border transition-all whitespace-nowrap ${
                  division === div.value
                    ? 'studio-accent-active'
                    : 'glass-well studio-border studio-text-muted hover:studio-text'
                }`}
              >
                {div.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Quantize Track & Beat-Slice Selected Clip */}
        <div className="space-y-2 pt-2 border-t studio-border">
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Target track for beat quantization"
              data-testid="beat-quantize-track-select"
              value={activeTrackId}
              onChange={(e) => setTargetTrackId(e.target.value)}
              className="flex-1 min-w-0 h-7 glass-well rounded-md px-2 text-[10.5px] studio-text focus:outline-none"
            >
              {unlockedTracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name ?? t.id} ({t.clips.length})
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="beat-quantize-track-btn"
              disabled={!activeTrackId}
              onClick={handleQuantizeTrack}
              className="h-7 px-2.5 rounded-md studio-btn text-[10.5px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <AlignHorizontalSpaceAround className="w-3 h-3 studio-accent-text" />
              <span>Quantize</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="beat-slice-clip-btn"
            disabled={!selectedClip || selectedClip.locked}
            onClick={handleBeatSliceClip}
            className="w-full h-7 px-2.5 rounded-md btn-luminous text-[11px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Scissors className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {selectedClip
                ? `Beat-Slice "${selectedClip.clip.name ?? selectedClip.clip.id}"`
                : 'Select a clip to Beat-Slice'}
            </span>
          </button>
        </div>

        {/* Ruler Beat Markers */}
        <div className="flex items-center gap-1.5 pt-2 border-t studio-border">
          <button
            type="button"
            data-testid="drop-beat-markers-btn"
            onClick={handleDropBeatMarkers}
            className="flex-1 h-7 px-2 rounded-md studio-btn text-[10.5px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Drop {division >= 4 ? 'Bar' : 'Beat'} Markers</span>
          </button>
          {beatMarkerCount > 0 && (
            <button
              type="button"
              data-testid="clear-beat-markers-btn"
              onClick={handleClearBeatMarkers}
              title="Remove generated beat markers while keeping editorial chapters"
              className="h-7 px-2 rounded-md studio-btn text-[10.5px] font-medium flex items-center gap-1 hover:text-rose-500 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear ({beatMarkerCount})</span>
            </button>
          )}
        </div>

        {status && (
          <div
            data-testid="beat-sync-status"
            className="px-2.5 py-1.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-[10.5px] studio-text flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">{status}</span>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(popoverNode, document.body) : popoverNode;
};
