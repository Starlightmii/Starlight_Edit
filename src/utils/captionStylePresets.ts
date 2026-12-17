import type { StarEditProject } from '../schema/projectSchema';
import {
  CAPTION_STYLE_PRESETS,
  type CaptionVisualStyleId,
} from '../engine/aiEditingSkills';

export interface CaptionAccentSwatch {
  id: string;
  label: string;
  hex: string;
}

export const CAPTION_ACCENT_SWATCHES: CaptionAccentSwatch[] = [
  { id: 'champagne', label: 'Champagne Gold', hex: '#E5A952' },
  { id: 'cyan', label: 'Broadcast Cyan', hex: '#38BDF8' },
  { id: 'emerald', label: 'Emerald Pulse', hex: '#34D399' },
  { id: 'coral', label: 'Cinema Coral', hex: '#FB7185' },
  { id: 'chalk', label: 'Studio Chalk', hex: '#F8FAFC' },
];

export const CAPTION_POSITION_PRESETS: Array<{ id: string; label: string; y: number }> = [
  { id: 'bottom', label: 'Bottom', y: 0 },
  { id: 'mid_low', label: 'Mid-Low', y: -90 },
  { id: 'center', label: 'Center', y: -240 },
];

export { CAPTION_STYLE_PRESETS, type CaptionVisualStyleId };

function isSubtitleClip(clip: { kind: string; templateId?: string }): boolean {
  return (
    clip.kind === 'template' &&
    (clip.templateId === 'voice_dialog_subtitle' || clip.templateId === 'karaoke_caption')
  );
}

/**
 * Inspects the project's subtitle clips to determine the currently active caption look.
 */
export function detectActiveCaptionStyle(project: StarEditProject): {
  styleId: CaptionVisualStyleId;
  accentColor: string;
  offsetY: number;
  scale: number;
  clipCount: number;
} {
  let clipCount = 0;
  let styleId: CaptionVisualStyleId = 'apple_glass';
  let accentColor = '#E5A952';
  let offsetY = 0;
  let scale = 1;

  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (!isSubtitleClip(clip)) continue;
      if (clipCount === 0) {
        const rawStyle = clip.props?.captionStyle;
        if (
          rawStyle === 'apple_glass' ||
          rawStyle === 'kinetic_bold' ||
          rawStyle === 'minimal_cinema' ||
          rawStyle === 'neon_broadcast'
        ) {
          styleId = rawStyle;
        }
        if (typeof clip.props?.accentColor === 'string' && clip.props.accentColor.trim()) {
          accentColor = clip.props.accentColor;
        }
        if (clip.transform) {
          offsetY = Math.round(clip.transform.y ?? 0);
          scale = Number((clip.transform.scale ?? 1).toFixed(2));
        }
      }
      clipCount++;
    }
  }

  return { styleId, accentColor, offsetY, scale, clipCount };
}

/**
 * Applies a caption visual style, highlight accent, vertical offset, or scale across
 * every subtitle clip in the project (pure & immutable).
 */
export function applyCaptionLookToProject(
  project: StarEditProject,
  opts: {
    styleId?: CaptionVisualStyleId;
    accentColor?: string;
    offsetY?: number;
    scale?: number;
  },
): { project: StarEditProject; updatedCount: number } {
  const next = structuredClone(project);
  let updatedCount = 0;

  for (const track of next.tracks) {
    for (const clip of track.clips) {
      if (!isSubtitleClip(clip)) continue;
      clip.props = {
        ...(clip.props ?? {}),
        ...(opts.styleId ? { captionStyle: opts.styleId } : {}),
        ...(opts.accentColor ? { accentColor: opts.accentColor } : {}),
      };
      if (opts.offsetY !== undefined || opts.scale !== undefined) {
        clip.transform = {
          x: clip.transform?.x ?? 0,
          y: opts.offsetY !== undefined ? opts.offsetY : (clip.transform?.y ?? 0),
          scale: opts.scale !== undefined ? opts.scale : (clip.transform?.scale ?? 1),
          rotationDeg: clip.transform?.rotationDeg ?? 0,
          opacity: clip.transform?.opacity ?? 1,
        };
      }
      updatedCount++;
    }
  }

  return { project: next, updatedCount };
}

function formatSrtClock(sec: number): string {
  const clamped = Math.max(0, sec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function exportTimelineCaptionsToSrt(project: StarEditProject): string {
  const cues: Array<{ startSec: number; endSec: number; text: string }> = [];
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (!isSubtitleClip(clip)) continue;
      const text =
        typeof clip.props?.text === 'string' && clip.props.text.trim()
          ? clip.props.text.trim()
          : clip.name || 'Subtitle';
      cues.push({
        startSec: clip.startSec,
        endSec: clip.startSec + clip.durationSec,
        text,
      });
    }
  }
  cues.sort((a, b) => a.startSec - b.startSec);
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtClock(cue.startSec)} --> ${formatSrtClock(cue.endSec)}\n${cue.text}`,
    )
    .join('\n\n');
}
