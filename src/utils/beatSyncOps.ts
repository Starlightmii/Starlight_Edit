import type { Clip, StarEditProject } from '../schema/projectSchema';

export type BeatDivision = 1 | 2 | 4 | 8;

export interface BeatSyncOptions {
  bpm: number;
  division: BeatDivision;
  offsetSec?: number;
  rangeStartSec?: number;
  rangeEndSec?: number;
}

export interface BeatQuantizeResult {
  project: StarEditProject;
  adjustedCount: number;
}

export interface BeatSliceResult {
  project: StarEditProject;
  createdSlices: number;
}

export interface BeatMarkerResult {
  project: StarEditProject;
  addedCount: number;
  removedCount: number;
}

export const BEAT_DIVISIONS: Array<{ value: BeatDivision; label: string; shortLabel: string }> = [
  { value: 1, label: 'Every Beat (1/4)', shortLabel: '1 Beat' },
  { value: 2, label: 'Half Bar (2 Beats)', shortLabel: '2 Beats' },
  { value: 4, label: '1 Bar (4 Beats)', shortLabel: '1 Bar' },
  { value: 8, label: '2 Bars (8 Beats)', shortLabel: '2 Bars' },
];

export const BPM_QUICK_PRESETS: Array<{ bpm: number; label: string }> = [
  { bpm: 90, label: '90 Lo-Fi' },
  { bpm: 120, label: '120 House' },
  { bpm: 124, label: '124 Studio' },
  { bpm: 140, label: '140 Energetic' },
];

export function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return 120;
  return Math.round(Math.max(40, Math.min(240, bpm)));
}

export function getBeatStepSec(bpm: number, division: BeatDivision): number {
  const safeBpm = clampBpm(bpm);
  return (60 / safeBpm) * division;
}

/**
 * Generates deterministic beat/bar grid timestamps inside [rangeStart, rangeEnd].
 */
export function computeBeatGridTimes(
  bpm: number,
  durationSec: number,
  division: BeatDivision,
  offsetSec = 0,
  rangeStartSec = 0,
  rangeEndSec?: number,
): number[] {
  const step = getBeatStepSec(bpm, division);
  if (step <= 0.05 || durationSec <= 0) return [];

  const start = Math.max(0, rangeStartSec);
  const end = Math.min(durationSec, rangeEndSec ?? durationSec);
  if (end <= start) return [];

  const normalizedOffset = ((offsetSec % step) + step) % step;
  let first = normalizedOffset;
  while (first < start - 1e-6) {
    first += step;
  }

  const times: number[] = [];
  const maxPoints = 512;
  for (let t = first; t <= end + 1e-6 && times.length < maxPoints; t += step) {
    const rounded = Number(t.toFixed(3));
    if (rounded >= start - 1e-6 && rounded <= end + 1e-6) {
      times.push(rounded);
    }
  }
  return times;
}

/**
 * Computes BPM from recent manual tap timestamps (in milliseconds).
 * Ignores stale gaps > 2.5 seconds so tapping restarts smoothly.
 */
export function computeTapTempoBpm(tapTimestampsMs: number[]): number | null {
  if (tapTimestampsMs.length < 2) return null;
  const intervals: number[] = [];
  for (let i = 1; i < tapTimestampsMs.length; i++) {
    const delta = tapTimestampsMs[i] - tapTimestampsMs[i - 1];
    if (delta >= 200 && delta <= 2500) {
      intervals.push(delta);
    }
  }
  if (intervals.length === 0) return null;
  const avgMs = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  return clampBpm(60000 / avgMs);
}

/**
 * Snaps clips on a target track to the nearest beat/bar grid line while
 * keeping chronological order and preventing overlaps.
 */
export function quantizeTrackClipsToBeats(
  project: StarEditProject,
  trackId: string,
  opts: BeatSyncOptions & { closeGaps?: boolean },
): BeatQuantizeResult {
  const step = getBeatStepSec(opts.bpm, opts.division);
  const offset = opts.offsetSec ?? 0;
  const cloned: StarEditProject = structuredClone(project);
  const track = cloned.tracks.find((t) => t.id === trackId);
  if (!track || track.locked || track.clips.length === 0) {
    return { project: cloned, adjustedCount: 0 };
  }

  const snap = (t: number) => {
    const idx = Math.round((t - offset) / step);
    return Number(Math.max(0, offset + idx * step).toFixed(3));
  };

  track.clips.sort((a, b) => a.startSec - b.startSec);
  let adjustedCount = 0;
  let prevEnd = 0;

  for (let i = 0; i < track.clips.length; i++) {
    const clip = track.clips[i];
    const origStart = clip.startSec;
    const origDur = clip.durationSec;

    let nextStart = opts.closeGaps && i > 0 ? prevEnd : Math.max(prevEnd, snap(origStart));
    const snappedEnd = snap(origStart + origDur);
    let nextDur = Math.max(Number(step.toFixed(3)), Number((snappedEnd - nextStart).toFixed(3)));

    // Keep within project duration when possible
    if (nextStart >= cloned.project.durationSec - 0.1) {
      nextStart = Math.max(prevEnd, Number((cloned.project.durationSec - Math.min(step, origDur)).toFixed(3)));
    }
    if (nextStart + nextDur > cloned.project.durationSec) {
      nextDur = Math.max(0.15, Number((cloned.project.durationSec - nextStart).toFixed(3)));
    }

    if (Math.abs(nextStart - origStart) > 0.005 || Math.abs(nextDur - origDur) > 0.005) {
      clip.startSec = nextStart;
      clip.durationSec = nextDur;
      adjustedCount++;
    }
    prevEnd = Number((clip.startSec + clip.durationSec).toFixed(3));
  }

  return { project: cloned, adjustedCount };
}

/**
 * Slices a selected clip cleanly at every beat/bar boundary strictly inside its span,
 * preserving sourceOffsetSec and assigning unique slice IDs.
 */
export function sliceClipToBeatGrid(
  project: StarEditProject,
  clipId: string,
  opts: BeatSyncOptions,
): BeatSliceResult {
  const cloned: StarEditProject = structuredClone(project);
  const track = cloned.tracks.find((t) => t.clips.some((c) => c.id === clipId));
  if (!track || track.locked) {
    return { project: cloned, createdSlices: 0 };
  }

  const clipIdx = track.clips.findIndex((c) => c.id === clipId);
  if (clipIdx === -1) return { project: cloned, createdSlices: 0 };

  const clip = track.clips[clipIdx];
  const clipStart = clip.startSec;
  const clipEnd = clip.startSec + clip.durationSec;
  const gridTimes = computeBeatGridTimes(
    opts.bpm,
    cloned.project.durationSec,
    opts.division,
    opts.offsetSec ?? 0,
    clipStart,
    clipEnd,
  );

  // Keep only strictly interior cut points with >= 0.15s margin from edges
  const cutPoints = gridTimes.filter((t) => t > clipStart + 0.15 && t < clipEnd - 0.15);
  if (cutPoints.length === 0) {
    return { project: cloned, createdSlices: 0 };
  }

  const boundaries = [clipStart, ...cutPoints, clipEnd];
  const baseSourceOffset = clip.sourceOffsetSec ?? 0;
  const speed = clip.speed ?? 1;
  const baseName = clip.name ?? clip.id;
  const existingIds = new Set(cloned.tracks.flatMap((t) => t.clips.map((c) => c.id)));

  const slices: Clip[] = boundaries.slice(0, -1).map((segStart, idx) => {
    const segEnd = boundaries[idx + 1];
    const segDur = Number((segEnd - segStart).toFixed(3));
    const offsetDelta = (segStart - clipStart) * speed;

    let sliceId = idx === 0 ? clip.id : `${clip.id}_b${idx + 1}`;
    let suffix = idx + 1;
    while (idx > 0 && existingIds.has(sliceId)) {
      suffix++;
      sliceId = `${clip.id}_b${suffix}`;
    }
    existingIds.add(sliceId);

    const slice: Clip = {
      ...structuredClone(clip),
      id: sliceId,
      name: `${baseName} · B${idx + 1}`,
      startSec: Number(segStart.toFixed(3)),
      durationSec: segDur,
      sourceOffsetSec:
        clip.sourceOffsetSec !== undefined || clip.kind === 'video' || clip.kind === 'audio'
          ? Number((baseSourceOffset + offsetDelta).toFixed(3))
          : undefined,
      // Only keep transitionOut on the final slice
      transitionOut: idx === boundaries.length - 2 ? clip.transitionOut : undefined,
    };
    return slice;
  });

  track.clips.splice(clipIdx, 1, ...slices);
  return {
    project: cloned,
    createdSlices: slices.length,
  };
}

/**
 * Adds rhythmic bar/beat markers across the sequence (or Work Area range) without
 * disturbing existing editorial chapter markers (uses `beat_m_` ID prefix).
 */
export function generateBeatMarkers(
  project: StarEditProject,
  opts: BeatSyncOptions & { clearPrevious?: boolean },
): BeatMarkerResult {
  const cloned: StarEditProject = structuredClone(project);
  const existing = cloned.project.markers ?? [];
  const kept = opts.clearPrevious !== false
    ? existing.filter((m) => !m.id.startsWith('beat_m_'))
    : [...existing];
  const removedCount = existing.length - kept.length;

  const gridTimes = computeBeatGridTimes(
    opts.bpm,
    cloned.project.durationSec,
    opts.division,
    opts.offsetSec ?? 0,
    opts.rangeStartSec ?? 0,
    opts.rangeEndSec ?? cloned.project.durationSec,
  );

  // Cap beat markers to keep timeline ruler clean and scannable
  const capped = gridTimes.slice(0, 64);
  const unitLabel = opts.division >= 4 ? 'Bar' : 'Beat';
  const newMarkers = capped.map((timeSec, idx) => ({
    id: `beat_m_${idx + 1}_${Math.round(timeSec * 100)}`,
    timeSec,
    label: `${unitLabel} ${idx + 1}`,
    color: '#10b981',
  }));

  cloned.project.markers = [...kept, ...newMarkers].sort((a, b) => a.timeSec - b.timeSec);
  return {
    project: cloned,
    addedCount: newMarkers.length,
    removedCount,
  };
}

/**
 * Removes only generated beat markers (`beat_m_*`), preserving chapter markers intact.
 */
export function clearGeneratedBeatMarkers(project: StarEditProject): BeatMarkerResult {
  const cloned: StarEditProject = structuredClone(project);
  const existing = cloned.project.markers ?? [];
  const kept = existing.filter((m) => !m.id.startsWith('beat_m_'));
  cloned.project.markers = kept;
  return {
    project: cloned,
    addedCount: 0,
    removedCount: existing.length - kept.length,
  };
}
