import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { resolveProjectMediaUrl } from '../utils/runtimeEnv';
import type { Clip, Track } from '../schema/projectSchema';
import { generateWaveformPeaks } from '../engine/audioEngine';
import type { ClipDetailSummary } from '../utils/timelineDetails';
import type {
  ClipColorPalette,
  ClipVisualPreviewMeta,
  TimelineThemeTokens,
} from '../utils/timelineTheme';

export interface TimelineClipHoverPreviewState {
  clip: Clip;
  track: Track;
  trackCode: string;
  summary: ClipDetailSummary;
  visual: ClipVisualPreviewMeta;
  palette: ClipColorPalette;
  anchorX: number;
  anchorTopY: number;
  hoverSec: number;
  hoverProgress: number; // 0..1 within clip
  formattedHoverTime: string;
}

interface TimelineClipPreviewPopoverProps {
  preview: TimelineClipHoverPreviewState;
  tokens: TimelineThemeTokens;
  projectId?: string;
}

export const TimelineClipPreviewPopover: React.FC<TimelineClipPreviewPopoverProps> = ({
  preview,
  tokens,
  projectId,
}) => {
  const { clip, trackCode, summary, visual, palette, anchorX, anchorTopY, hoverProgress, formattedHoverTime } =
    preview;

  const popoverW = 264;
  const popoverH = visual.visualKind === 'voice' ? 176 : 168;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const left = Math.max(10, Math.min(vw - popoverW - 10, Math.round(anchorX - popoverW / 2)));
  const top = Math.max(10, Math.round(anchorTopY - popoverH - 10));

  const audioPeaks = useMemo(() => {
    if (clip.kind !== 'audio') return null;
    return generateWaveformPeaks(clip.id, 46);
  }, [clip.id, clip.kind]);

  const clampedPct = Math.max(0, Math.min(100, hoverProgress * 100));

  const metadataItems: string[] = [];
  if (summary.sourceDetail && summary.sourceDetail !== summary.title && clip.kind !== 'audio') {
    metadataItems.push(summary.sourceDetail);
  }
  if (summary.speedLabel) metadataItems.push(summary.speedLabel);
  if (summary.blendLabel) metadataItems.push(summary.blendLabel);
  if (summary.gainLabel) metadataItems.push(summary.gainLabel);
  if (summary.fadeLabel) metadataItems.push(summary.fadeLabel);
  if (summary.activeEffects.length > 0) metadataItems.push(`FX: ${summary.activeEffects.slice(0, 2).join(', ')}`);
  if (summary.keyframeCount > 0) metadataItems.push(`${summary.keyframeCount} KF`);
  if (summary.transitionLabel) metadataItems.push(`Out: ${summary.transitionLabel}`);

  const node = (
    <div
      data-testid="timeline-clip-preview-popover"
      aria-hidden="true"
      style={{
        position: 'fixed',
        left: `${left}px`,
        top: `${top}px`,
        width: `${popoverW}px`,
        background: tokens.popoverBg,
        borderColor: tokens.popoverBorder,
        boxShadow: tokens.popoverShadow,
        borderRadius: `${Math.max(8, tokens.clipRadiusPx + 3)}px`,
        backdropFilter: tokens.finish === 'glass' ? 'blur(20px) saturate(180%)' : 'blur(10px)',
        WebkitBackdropFilter: tokens.finish === 'glass' ? 'blur(20px) saturate(180%)' : 'blur(10px)',
      }}
      className="pointer-events-none fixed z-[9990] border overflow-hidden select-none transition-opacity duration-100"
    >
      {/* Top 2px Channel Accent Bar */}
      <div className="h-[2.5px] w-full" style={{ backgroundColor: palette.topAccent }} />

      {/* 16:9 Pro Visual Preview Stage */}
      <div
        className="relative w-full h-[94px] overflow-hidden"
        style={{ background: visual.fallbackGradient }}
      >
        {/* Artwork / Media Plate / Shader / 3D Preview */}
        {resolveProjectMediaUrl(visual.thumbnailUrl, projectId) && (
          <img
            src={resolveProjectMediaUrl(visual.thumbnailUrl, projectId)!}
            alt=""
            referrerPolicy="no-referrer"
            draggable={false}
            className="w-full h-full object-cover"
          />
        )}

        {/* Motion Graphic / Caption Mini Stage Preview */}
        {(visual.visualKind === 'template' || visual.visualKind === 'captions') && (
          <div className="absolute inset-0 bg-[#090d16]/85 px-3.5 py-2.5 flex flex-col justify-center items-center text-center">
            <div
              className="text-[8px] font-mono uppercase tracking-[0.16em] opacity-80 mb-1"
              style={{ color: palette.topAccent }}
            >
              {summary.kindLabel}
            </div>
            <div className="text-[12px] font-display font-semibold text-white leading-snug line-clamp-2">
              {visual.headlinePreview || summary.title}
            </div>
            <div className="mt-1.5 h-[2px] w-10 rounded-full" style={{ backgroundColor: palette.topAccent }} />
          </div>
        )}

        {/* Audio / Voiceover / SFX Stereo Waveform Preview */}
        {clip.kind === 'audio' && (
          <div
            className="absolute inset-0 px-3 py-2 flex flex-col justify-between"
            style={{
              background: tokens.isLight
                ? 'linear-gradient(180deg, rgba(255,255,255,0.92) 0%, rgba(242,240,234,0.96) 100%)'
                : 'linear-gradient(180deg, rgba(10,14,22,0.92) 0%, rgba(6,9,15,0.96) 100%)',
            }}
          >
            {visual.visualKind === 'voice' && visual.headlinePreview ? (
              <div
                className="text-[10px] leading-tight line-clamp-2 font-medium"
                style={{ color: tokens.isLight ? '#14171f' : '#f1f5f9' }}
              >
                &ldquo;{visual.headlinePreview}&rdquo;
              </div>
            ) : (
              <div
                className="text-[9px] font-mono uppercase tracking-wider"
                style={{ color: palette.tagColor }}
              >
                {summary.sourceDetail}
              </div>
            )}

            {audioPeaks && (
              <div className="relative h-[44px] w-full flex items-center gap-[2px]">
                <div
                  className="absolute inset-x-0 top-1/2 h-px"
                  style={{ backgroundColor: palette.waveformCenterLine }}
                />
                {audioPeaks.map((pk, idx) => {
                  const pct = (idx / Math.max(1, audioPeaks.length - 1)) * 100;
                  const played = pct <= clampedPct;
                  return (
                    <div
                      key={idx}
                      style={{
                        height: `${Math.max(12, Math.round(pk * 94))}%`,
                        backgroundColor: played ? palette.waveformPlayed : palette.waveformUnplayed,
                      }}
                      className="flex-1 rounded-[1px]"
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Measured Bottom Contrast Scrim for Media / Shader / 3D Overlays */}
        {clip.kind !== 'audio' && (
          <div className="absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
        )}

        {/* Live Hover Scrub Needle & Timecode */}
        <div
          style={{ left: `${clampedPct}%`, backgroundColor: 'var(--studio-accent)' }}
          className="absolute top-0 bottom-0 w-[1.5px] z-20"
        />
        <div className="absolute bottom-1.5 left-2.5 right-2.5 flex items-center justify-between gap-2 z-20 text-[9.5px] font-mono tabular-nums">
          <span
            className="font-semibold tracking-wide"
            style={{
              color: clip.kind === 'audio' ? palette.tagColor : '#ffffff',
              textShadow: clip.kind === 'audio' ? 'none' : '0 1px 3px rgba(0,0,0,0.85)',
            }}
          >
            {trackCode} · {summary.shortTag}
          </span>
          <span
            className="px-1.5 py-px rounded-[3px] font-semibold"
            style={{
              backgroundColor: 'rgba(9, 11, 16, 0.82)',
              color: '#ffffff',
            }}
          >
            @ {formattedHoverTime}
          </span>
        </div>
      </div>

      {/* Clean Unboxed Pro Clip Telemetry Footer */}
      <div className="px-2.5 py-2 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div
            className="text-[11.5px] font-semibold truncate"
            style={{ color: tokens.isLight ? '#14171f' : '#f8fafc' }}
          >
            {summary.title}
          </div>
          <div
            className="text-[9.5px] font-mono tabular-nums shrink-0"
            style={{ color: tokens.isLight ? '#475569' : '#94a3b8' }}
          >
            {summary.durationLabel} · {summary.framesLabel}
          </div>
        </div>

        <div
          className="text-[9.5px] font-mono tabular-nums truncate"
          style={{ color: tokens.isLight ? '#525c6e' : '#94a3b8' }}
        >
          {summary.rangeLabel}
        </div>

        {metadataItems.length > 0 && (
          <div
            className="text-[9.5px] font-mono truncate"
            style={{ color: palette.tagColor }}
          >
            {metadataItems.join(' · ')}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
};
