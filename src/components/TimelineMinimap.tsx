import React, { useRef } from 'react';
import type { Clip, StarEditProject } from '../schema/projectSchema';
import {
  resolveClipColorFamily,
  type TimelineThemeTokens,
} from '../utils/timelineTheme';

interface TimelineMinimapProps {
  project: StarEditProject;
  currentTimeSec: number;
  workArea: { inSec: number; outSec: number } | null;
  scrollLeftPx: number;
  viewportWidthPx: number;
  totalWidthPx: number;
  tokens: TimelineThemeTokens;
  onScrollToPx: (nextScrollLeft: number) => void;
  onSeekSec: (sec: number) => void;
  onZoomChange: (nextZoom: number) => void;
}

function getMiniClipColor(clip: Clip, tokens: TimelineThemeTokens): string {
  if (clip.disabled) {
    return tokens.isLight ? 'rgba(100, 116, 139, 0.30)' : 'rgba(148, 163, 184, 0.28)';
  }
  const family = resolveClipColorFamily(clip);
  return tokens.clipPalettes[family].minimapColor;
}

export const TimelineMinimap: React.FC<TimelineMinimapProps> = ({
  project,
  currentTimeSec,
  workArea,
  scrollLeftPx,
  viewportWidthPx,
  totalWidthPx,
  tokens,
  onScrollToPx,
  onSeekSec,
  onZoomChange,
}) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const seqDur = Math.max(1, project.project.durationSec + 2);
  const safeTotal = Math.max(viewportWidthPx, totalWidthPx, 1);

  const viewLeftPct = Math.max(0, Math.min(100, (scrollLeftPx / safeTotal) * 100));
  const viewWidthPct = Math.max(8, Math.min(100 - viewLeftPct, (viewportWidthPx / safeTotal) * 100));
  const playheadPct = Math.max(0, Math.min(100, (currentTimeSec / seqDur) * 100));

  const startViewportDrag = (e: React.PointerEvent, mode: 'pan' | 'left' | 'right') => {
    e.stopPropagation();
    const bar = barRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const startX = e.clientX;
    const origLeftRatio = scrollLeftPx / safeTotal;
    const origWidthRatio = Math.min(1, viewportWidthPx / safeTotal);

    const onMove = (ev: PointerEvent) => {
      const dxRatio = (ev.clientX - startX) / Math.max(1, rect.width);
      if (mode === 'pan') {
        const nextRatio = Math.max(0, Math.min(1 - origWidthRatio, origLeftRatio + dxRatio));
        onScrollToPx(nextRatio * safeTotal);
      } else if (mode === 'right') {
        const nextWidthRatio = Math.max(0.08, Math.min(1 - origLeftRatio, origWidthRatio + dxRatio));
        const nextTotalWidth = viewportWidthPx / nextWidthRatio;
        const nextZoom = Math.max(16, Math.min(180, Math.round(nextTotalWidth / seqDur)));
        onZoomChange(nextZoom);
      } else {
        const clampedDelta = Math.max(-origLeftRatio, Math.min(origWidthRatio - 0.08, dxRatio));
        const nextLeftRatio = origLeftRatio + clampedDelta;
        const nextWidthRatio = origWidthRatio - clampedDelta;
        const nextTotalWidth = viewportWidthPx / Math.max(0.08, nextWidthRatio);
        const nextZoom = Math.max(16, Math.min(180, Math.round(nextTotalWidth / seqDur)));
        onZoomChange(nextZoom);
        onScrollToPx(nextLeftRatio * nextTotalWidth);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleTrackClick = (e: React.PointerEvent<HTMLDivElement>) => {
    const bar = barRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const clickRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    if (e.shiftKey) {
      onSeekSec(Number((clickRatio * project.project.durationSec).toFixed(3)));
      return;
    }
    const targetScroll = clickRatio * safeTotal - viewportWidthPx * 0.5;
    onScrollToPx(Math.max(0, Math.min(safeTotal - viewportWidthPx, targetScroll)));
  };

  const trackCount = Math.max(1, project.tracks.length);

  return (
    <div
      data-testid="timeline-minimap"
      style={{ backgroundColor: tokens.minimapBg }}
      className="h-[22px] border-t studio-border flex items-center shrink-0 select-none transition-colors duration-200"
    >
      {/* Left Label aligned with 214px Track Headers */}
      <div className="w-[214px] shrink-0 px-2.5 border-r studio-border h-full flex items-center justify-between text-[9px] font-mono studio-text-muted">
        <span className="uppercase tracking-wider">Navigator</span>
        <span className="tabular-nums opacity-85">
          {Math.round(viewWidthPct)}% view
        </span>
      </div>

      {/* Right Interactive Sequence Overview Strip */}
      <div
        ref={barRef}
        onPointerDown={handleTrackClick}
        title="Click or drag viewport bracket to pan · Drag bracket edges to zoom · Shift+Click to seek"
        className="relative flex-1 h-full overflow-hidden cursor-pointer"
      >
        {/* Miniature Multi-Track Clip Map */}
        <div className="absolute inset-x-0 inset-y-[3px] flex flex-col justify-between gap-px pointer-events-none">
          {project.tracks.map((track) => (
            <div
              key={track.id}
              style={{ height: `${Math.max(2, Math.floor(14 / trackCount))}px` }}
              className="relative w-full"
            >
              {track.clips.map((clip) => {
                const left = (clip.startSec / seqDur) * 100;
                const width = Math.max(0.6, (clip.durationSec / seqDur) * 100);
                return (
                  <div
                    key={clip.id}
                    style={{
                      left: `${left}%`,
                      width: `${width}%`,
                      backgroundColor: getMiniClipColor(clip, tokens),
                      opacity: tokens.isLight ? 0.78 : 0.68,
                    }}
                    className="absolute top-0 bottom-0 rounded-[1px]"
                  />
                );
              })}
            </div>
          ))}
        </div>

        {/* Work Area Tint */}
        {workArea && (
          <div
            style={{
              left: `${(workArea.inSec / seqDur) * 100}%`,
              width: `${Math.max(1, ((workArea.outSec - workArea.inSec) / seqDur) * 100)}%`,
              backgroundColor: 'rgba(var(--studio-accent-rgb), 0.25)',
            }}
            className="pointer-events-none absolute top-0 bottom-0"
          />
        )}

        {/* Chapter Marker Micro-Ticks */}
        {(project.project.markers ?? []).map((mk) => (
          <div
            key={mk.id}
            style={{
              left: `${(mk.timeSec / seqDur) * 100}%`,
              backgroundColor: 'var(--studio-accent)',
            }}
            className="pointer-events-none absolute top-0 h-1.5 w-[2px] -translate-x-1/2 opacity-85"
          />
        ))}

        {/* Playhead Needle */}
        <div
          style={{ left: `${playheadPct}%`, backgroundColor: 'var(--studio-accent)' }}
          className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] z-20"
        />

        {/* Interactive Viewport Window Bracket */}
        <div
          data-testid="timeline-minimap-viewport"
          onPointerDown={(e) => startViewportDrag(e, 'pan')}
          style={{
            left: `${viewLeftPct}%`,
            width: `${viewWidthPct}%`,
            borderColor: 'var(--studio-accent)',
            backgroundColor: tokens.minimapViewportBg,
          }}
          className="absolute top-[1px] bottom-[1px] rounded-[3px] border cursor-grab active:cursor-grabbing z-10"
        >
          <div
            onPointerDown={(e) => startViewportDrag(e, 'left')}
            title="Drag to zoom timeline"
            className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[var(--studio-accent)]/50 rounded-l-[2px]"
          />
          <div
            onPointerDown={(e) => startViewportDrag(e, 'right')}
            title="Drag to zoom timeline"
            className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[var(--studio-accent)]/50 rounded-r-[2px]"
          />
        </div>
      </div>
    </div>
  );
};
