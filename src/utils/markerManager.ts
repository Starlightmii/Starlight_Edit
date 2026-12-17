import type { TimelineMarker } from '../schema/projectSchema';

export interface MarkerColorPreset {
  id: string;
  label: string;
  hex: string;
}

export const MARKER_COLOR_PALETTE: MarkerColorPreset[] = [
  { id: 'cyan', label: 'Cyan (Chapter)', hex: '#38BDF8' },
  { id: 'amber', label: 'Amber (Beat / Cut)', hex: '#F59E0B' },
  { id: 'emerald', label: 'Emerald (Approved)', hex: '#10B981' },
  { id: 'rose', label: 'Rose (VFX / Note)', hex: '#F43F5E' },
  { id: 'violet', label: 'Violet (Audio Cue)', hex: '#A855F7' },
  { id: 'slate', label: 'Slate (Reference)', hex: '#94A3B8' },
];

export interface IndexedTimelineMarker {
  marker: TimelineMarker;
  index: number;
  endSec: number;
  durationSec: number;
  timecode: string;
  isActive: boolean;
}

export function formatMarkerTimecode(sec: number, fps = 30): string {
  const safeFps = Math.max(1, Math.round(fps));
  const clamped = Math.max(0, sec);
  const totalFrames = Math.round(clamped * safeFps);
  const frames = totalFrames % safeFps;
  const totalSeconds = Math.floor(totalFrames / safeFps);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(minutes)}:${pad(seconds)}:${pad(frames)}`;
}

export function normalizeMarkerLabel(raw: string, fallbackIndex = 1): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return `Chapter ${Math.max(1, fallbackIndex)}`;
  return cleaned.slice(0, 60);
}

export function findActiveMarkerId(
  markers: TimelineMarker[],
  playheadSec: number,
): string | null {
  if (markers.length === 0) return null;
  const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);
  let activeId: string | null = null;
  for (const m of sorted) {
    if (m.timeSec <= playheadSec + 0.04) {
      activeId = m.id;
    } else {
      break;
    }
  }
  return activeId;
}

/**
 * Sorts timeline markers chronologically, computes chapter durations and active chapter state,
 * and filters cleanly by optional search query and marker color hex.
 */
export function buildMarkerIndex(
  markers: TimelineMarker[],
  totalDurationSec: number,
  fps: number,
  playheadSec: number,
  rawQuery = '',
  colorHexFilter: string | null = null,
): IndexedTimelineMarker[] {
  const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);
  const activeId = findActiveMarkerId(sorted, playheadSec);
  const query = rawQuery.trim().toLowerCase();
  const normalizedColor = colorHexFilter ? colorHexFilter.toLowerCase() : null;

  const indexed: IndexedTimelineMarker[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const marker = sorted[i];
    const next = sorted[i + 1];
    const endSec = next
      ? Math.max(marker.timeSec, next.timeSec)
      : Math.max(marker.timeSec, totalDurationSec);
    const durationSec = Math.max(0, Number((endSec - marker.timeSec).toFixed(2)));
    const timecode = formatMarkerTimecode(marker.timeSec, fps);

    if (normalizedColor && (marker.color ?? '#38BDF8').toLowerCase() !== normalizedColor) {
      continue;
    }
    if (query) {
      const hay = `${marker.label} ${timecode}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }

    indexed.push({
      marker,
      index: i + 1,
      endSec,
      durationSec,
      timecode,
      isActive: marker.id === activeId,
    });
  }

  return indexed;
}
