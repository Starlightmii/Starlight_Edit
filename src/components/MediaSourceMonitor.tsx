import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightToLine,
  CornerDownRight,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { Asset } from '../schema/projectSchema';
import { synthesizeSfxWav } from '../engine/audioEngine';
import { useEditorStore } from '../store/editorStore';
import {
  buildSubclipPlacement,
  clampSourceRange,
  formatSourceClock,
  generateDeterministicWaveformBars,
  isNonBrowserProceduralPath,
  markSourceIn,
  markSourceOut,
  resolveAssetSourceDuration,
  resolveProceduralSfxPreset,
} from '../utils/sourceTrimmer';

interface MediaSourceMonitorProps {
  asset: Asset;
  previewImageUrl?: string | null;
  onClose: () => void;
  onInserted?: (msg: string) => void;
}

const IMAGE_DURATION_PRESETS = [3, 5, 8, 12];

/**
 * Premiere / DaVinci-style Source Monitor & In/Out Subclip Trimmer
 * docked inside the Media Pool drawer. Auditions audio/video assets,
 * marks [In / Out] subclip boundaries, and inserts trimmed clips at playhead or track end.
 */
export const MediaSourceMonitor: React.FC<MediaSourceMonitorProps> = ({
  asset,
  previewImageUrl,
  onClose,
  onInserted,
}) => {
  const project = useEditorStore((s) => s.project);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const commitProject = useEditorStore((s) => s.commitProject);
  const selectClip = useEditorStore((s) => s.selectClip);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);

  const isAudio = asset.type === 'audio' || asset.type === 'sfx';
  const isVideo = asset.type === 'video';
  const isImage = asset.type === 'image';
  const isLut = asset.type === 'lut3d';

  const initialTotal = useMemo(() => resolveAssetSourceDuration(asset), [asset]);
  const playableMediaSrc = useMemo(() => {
    if (isAudio) {
      const sfxPreset = resolveProceduralSfxPreset(asset);
      if (sfxPreset && isNonBrowserProceduralPath(asset.path)) {
        return synthesizeSfxWav(sfxPreset, initialTotal).dataUrl;
      }
      return isNonBrowserProceduralPath(asset.path) ? undefined : asset.path;
    }
    if (isVideo) {
      return isNonBrowserProceduralPath(asset.path) ? undefined : asset.path;
    }
    return undefined;
  }, [asset, initialTotal, isAudio, isVideo]);
  const [totalDurationSec, setTotalDurationSec] = useState(initialTotal);
  const [inSec, setInSec] = useState(0);
  const [outSec, setOutSec] = useState(isImage ? 5 : initialTotal);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [playing, setPlaying] = useState(false);

  const mediaRef = useRef<HTMLAudioElement | HTMLVideoElement | null>(null);
  const waveformBars = useMemo(
    () => generateDeterministicWaveformBars(asset.id + (asset.name ?? ''), 36),
    [asset.id, asset.name],
  );

  // Reset trim bounds ONLY when a different asset ID is loaded into Source Monitor
  useEffect(() => {
    const dur = resolveAssetSourceDuration(asset);
    setTotalDurationSec(dur);
    setInSec(0);
    setOutSec(asset.type === 'image' ? 5 : dur);
    setPlayheadSec(0);
    setPlaying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id]);

  // Stop audition playback on unmount
  useEffect(() => {
    const el = mediaRef.current;
    return () => {
      if (el) {
        el.pause();
      }
    };
  }, [asset.id]);

  const effectiveRange = useMemo(
    () => clampSourceRange(totalDurationSec, inSec, outSec),
    [totalDurationSec, inSec, outSec],
  );

  const syncPlayheadToMedia = (sec: number) => {
    const clamped = Math.max(0, Math.min(totalDurationSec, sec));
    setPlayheadSec(Number(clamped.toFixed(2)));
    if (mediaRef.current && Number.isFinite(clamped)) {
      try {
        mediaRef.current.currentTime = clamped;
      } catch {
        // Ignore seek before metadata ready
      }
    }
  };

  const toggleAuditionPlay = () => {
    const el = mediaRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    if (playheadSec < effectiveRange.inSec || playheadSec >= effectiveRange.outSec - 0.05) {
      syncPlayheadToMedia(effectiveRange.inSec);
    }
    void el.play().then(
      () => setPlaying(true),
      () => setPlaying(false),
    );
  };

  const handleTimeUpdate = () => {
    const el = mediaRef.current;
    if (!el) return;
    const t = el.currentTime;
    if (t >= effectiveRange.outSec) {
      el.pause();
      el.currentTime = effectiveRange.inSec;
      setPlayheadSec(effectiveRange.inSec);
      setPlaying(false);
      return;
    }
    setPlayheadSec(Number(t.toFixed(2)));
  };

  const handleLoadedMetadata = () => {
    const el = mediaRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0.2) return;
    const realDur = Number(el.duration.toFixed(2));
    setTotalDurationSec(realDur);
    setInSec((prev) => Math.min(prev, Math.max(0, realDur - 0.4)));
    setOutSec((prev) => (prev === initialTotal || prev > realDur ? realDur : prev));
  };

  const handleWaveformScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    syncPlayheadToMedia(ratio * totalDurationSec);
  };

  const handleMarkIn = () => {
    const next = markSourceIn(
      { inSec, outSec, playheadSec, totalDurationSec },
      playheadSec,
    );
    setInSec(next.inSec);
    setOutSec(next.outSec);
  };

  const handleMarkOut = () => {
    const next = markSourceOut(
      { inSec, outSec, playheadSec, totalDurationSec },
      playheadSec,
    );
    setInSec(next.inSec);
    setOutSec(next.outSec);
  };

  const handleInsert = (mode: 'playhead' | 'append') => {
    const res = buildSubclipPlacement(project, asset, {
      inSec: isImage ? 0 : effectiveRange.inSec,
      outSec: effectiveRange.outSec,
      atTimeSec: currentTimeSec,
      mode,
    });
    if (!res) return;
    commitProject(res.project);
    if (res.trackId) {
      selectClip(res.trackId, res.clipId);
      setCurrentTimeSec(Number((res.startSec + 0.05).toFixed(2)));
    }
    onInserted?.(
      isLut
        ? `Applied 3D LUT "${res.label}" to Master Grade`
        : `Inserted ${res.durationSec.toFixed(1)}s subclip at ${formatSourceClock(res.startSec)}`,
    );
  };

  const inPct = (effectiveRange.inSec / Math.max(0.1, totalDurationSec)) * 100;
  const outPct = (effectiveRange.outSec / Math.max(0.1, totalDurationSec)) * 100;
  const playheadPct = (playheadSec / Math.max(0.1, totalDurationSec)) * 100;

  return (
    <div
      data-testid="media-source-monitor"
      className="mx-2.5 mt-2 p-2 rounded-lg glass-well border border-[var(--studio-accent)]/55 space-y-1.5 shrink-0 shadow-sm"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="px-1.5 py-0.5 rounded bg-[var(--studio-accent)] text-[var(--studio-cta-text)] text-[8.5px] font-mono font-bold uppercase shrink-0">
            Source
          </span>
          <span className="text-[11px] font-semibold studio-text truncate">
            {asset.name || asset.id}
          </span>
        </div>
        <button
          type="button"
          data-testid="source-monitor-close"
          onClick={onClose}
          aria-label="Close Source Monitor"
          className="h-5 w-5 rounded studio-ghost flex items-center justify-center shrink-0"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* Live Source Preview Stage */}
      {isImage && previewImageUrl && (
        <div className="relative aspect-video max-h-[104px] w-full rounded overflow-hidden bg-black border studio-border">
          <img
            src={previewImageUrl}
            alt={asset.name || asset.id}
            className="w-full h-full object-cover"
          />
          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-mono tabular-nums text-white">
            Dur {effectiveRange.durationSec.toFixed(1)}s
          </span>
        </div>
      )}

      {isVideo && (
        <div className="relative aspect-video w-full rounded overflow-hidden bg-black border studio-border">
          <video
            ref={mediaRef as React.RefObject<HTMLVideoElement>}
            src={playableMediaSrc}
            onLoadedMetadata={handleLoadedMetadata}
            onTimeUpdate={handleTimeUpdate}
            onEnded={() => setPlaying(false)}
            playsInline
            className="w-full h-full object-contain"
          />
          <button
            type="button"
            data-testid="source-monitor-play"
            onClick={toggleAuditionPlay}
            aria-label={playing ? 'Pause source video' : 'Play source video'}
            className="absolute bottom-1.5 left-1.5 h-6 px-2 rounded bg-black/80 border border-white/20 text-white text-[9.5px] font-mono flex items-center gap-1"
          >
            {playing ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
            <span>{formatSourceClock(playheadSec)}</span>
          </button>
        </div>
      )}

      {isAudio && (
        <div className="space-y-1.5">
          <audio
            ref={mediaRef as React.RefObject<HTMLAudioElement>}
            src={playableMediaSrc}
            preload="metadata"
            onLoadedMetadata={handleLoadedMetadata}
            onTimeUpdate={handleTimeUpdate}
            onEnded={() => setPlaying(false)}
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="source-monitor-play"
              onClick={toggleAuditionPlay}
              aria-label={playing ? 'Pause source audio' : 'Play source audio'}
              className="h-7 w-7 rounded-md btn-luminous flex items-center justify-center shrink-0"
            >
              {playing ? (
                <Pause className="w-3 h-3 fill-current" />
              ) : (
                <Play className="w-3 h-3 fill-current translate-x-[0.5px]" />
              )}
            </button>

            {/* Interactive Waveform Scrub & In/Out Selection Window */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="Source playhead scrub"
              aria-valuemin={0}
              aria-valuemax={Number(totalDurationSec.toFixed(2))}
              aria-valuenow={Number(playheadSec.toFixed(2))}
              aria-valuetext={formatSourceClock(playheadSec)}
              data-testid="source-waveform-scrub"
              onClick={handleWaveformScrub}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 1 : 0.25;
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  syncPlayheadToMedia(playheadSec - step);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  syncPlayheadToMedia(playheadSec + step);
                } else if (e.key === 'Home') {
                  e.preventDefault();
                  syncPlayheadToMedia(0);
                } else if (e.key === 'End') {
                  e.preventDefault();
                  syncPlayheadToMedia(totalDurationSec);
                }
              }}
              title="Click or use Left/Right keys to scrub source playhead"
              className="relative flex-1 h-8 rounded-md bg-black/20 dark:bg-black/45 border studio-border overflow-hidden cursor-ew-resize flex items-center px-1 gap-[2px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--studio-accent)]"
            >
              {/* Active In/Out highlight window */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 bg-[var(--studio-accent)]/18 border-x border-[var(--studio-accent)]"
                style={{ left: `${inPct}%`, width: `${Math.max(1, outPct - inPct)}%` }}
              />
              {waveformBars.map((amp, i) => {
                const barPct = ((i + 0.5) / waveformBars.length) * 100;
                const inside = barPct >= inPct && barPct <= outPct;
                return (
                  <span
                    key={i}
                    className={`flex-1 rounded-full transition-colors ${
                      inside ? 'bg-[var(--studio-accent)]' : 'bg-zinc-500/35'
                    }`}
                    style={{ height: `${Math.round(amp * 82)}%` }}
                  />
                );
              })}
              {/* Live Playhead Needle */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-white shadow-[0_0_6px_rgba(0,0,0,0.9)]"
                style={{ left: `${playheadPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Duration Presets (Image) OR Precision In/Out Trim Controls (Audio/Video) */}
      {isImage && (
        <div className="flex items-center justify-between gap-1">
          <span className="text-[9.5px] font-mono studio-text-muted">Duration:</span>
          <div className="flex items-center gap-1">
            {IMAGE_DURATION_PRESETS.map((sec) => {
              const active = Math.abs(effectiveRange.durationSec - sec) < 0.05;
              return (
                <button
                  key={sec}
                  type="button"
                  data-testid={`source-img-dur-${sec}`}
                  aria-pressed={active}
                  onClick={() => {
                    setInSec(0);
                    setOutSec(sec);
                  }}
                  className={`h-5 px-1.5 rounded text-[9.5px] font-mono tabular-nums ${
                    active ? 'studio-accent-active' : 'studio-btn'
                  }`}
                >
                  {sec}s
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(isAudio || isVideo) && (
        <div className="space-y-1.5">
          {/* Mark In / Out + Reset Row + Full Unclipped Timecode Readout */}
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="source-mark-in-btn"
                onClick={handleMarkIn}
                title="Mark Source In at current scrub playhead"
                className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-mono font-semibold"
              >
                [In
              </button>
              <button
                type="button"
                data-testid="source-mark-out-btn"
                onClick={handleMarkOut}
                title="Mark Source Out at current scrub playhead"
                className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-mono font-semibold"
              >
                Out]
              </button>
              <button
                type="button"
                data-testid="source-reset-trim-btn"
                onClick={() => {
                  setInSec(0);
                  setOutSec(totalDurationSec);
                  syncPlayheadToMedia(0);
                }}
                aria-label="Reset In and Out trim points"
                title="Reset In/Out to full clip"
                className="h-5 w-5 rounded studio-ghost flex items-center justify-center"
              >
                <RotateCcw className="w-2.5 h-2.5" />
              </button>
            </div>
            <span className="text-[9.5px] font-mono tabular-nums studio-text-muted">
              Play {formatSourceClock(playheadSec)}
            </span>
          </div>
          <div
            data-testid="source-trim-readout"
            className="flex items-center justify-between px-1.5 py-0.5 rounded bg-black/15 dark:bg-black/35 text-[9.5px] font-mono tabular-nums studio-accent-text font-semibold"
          >
            <span>
              {formatSourceClock(effectiveRange.inSec)}–{formatSourceClock(effectiveRange.outSec)}
            </span>
            <span>({effectiveRange.durationSec.toFixed(1)}s)</span>
          </div>

          {/* Direct Numeric In / Out Precision Sliders */}
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5 block">
              <div className="flex items-center justify-between text-[9px] font-mono studio-text-muted">
                <span>IN</span>
                <span className="tabular-nums">{effectiveRange.inSec.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                data-testid="source-in-slider"
                aria-label="Source In point seconds"
                min={0}
                max={Math.max(0.4, Number((totalDurationSec - 0.4).toFixed(1)))}
                step={0.1}
                value={effectiveRange.inSec}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setInSec(v);
                  if (v >= outSec - 0.4) setOutSec(Math.min(totalDurationSec, v + 0.4));
                }}
                className="w-full"
              />
            </label>
            <label className="space-y-0.5 block">
              <div className="flex items-center justify-between text-[9px] font-mono studio-text-muted">
                <span>OUT</span>
                <span className="tabular-nums">{effectiveRange.outSec.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                data-testid="source-out-slider"
                aria-label="Source Out point seconds"
                min={0.4}
                max={Number(totalDurationSec.toFixed(1))}
                step={0.1}
                value={effectiveRange.outSec}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setOutSec(v);
                  if (v <= inSec + 0.4) setInSec(Math.max(0, v - 0.4));
                }}
                className="w-full"
              />
            </label>
          </div>
        </div>
      )}

      {/* Insert / Append Action Bar */}
      {isLut ? (
        <button
          type="button"
          data-testid="source-insert-playhead-btn"
          onClick={() => handleInsert('playhead')}
          className="w-full h-7 rounded-md btn-luminous text-[10.5px] font-semibold flex items-center justify-center gap-1"
        >
          <Sparkles className="w-3 h-3" />
          <span>Apply 3D LUT to Master Grade</span>
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            data-testid="source-insert-playhead-btn"
            onClick={() => handleInsert('playhead')}
            title="Insert trimmed subclip at the current timeline playhead"
            className="h-6 px-2 rounded-md btn-luminous text-[10px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <CornerDownRight className="w-3 h-3 shrink-0" />
            <span>Insert @ Play</span>
          </button>
          <button
            type="button"
            data-testid="source-append-btn"
            onClick={() => handleInsert('append')}
            title="Append trimmed subclip to end of target track"
            className="h-6 px-2 rounded-md studio-btn text-[10px] font-medium flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <ArrowRightToLine className="w-3 h-3 shrink-0" />
            <span>Append</span>
          </button>
        </div>
      )}
    </div>
  );
};
