import type { Clip, StarEditProject, Track, TransitionType } from '../schema/projectSchema';

export const TRANSITION_DURATION_PRESETS = [0.4, 0.6, 0.8, 1.2, 1.8] as const;

export interface TrackCutSeam {
  index: number;
  trackId: string;
  clipId: string;
  clipName: string;
  nextClipId: string;
  nextClipName: string;
  cutSec: number;
  maxSafeDurationSec: number;
  activeTransition: { type: TransitionType; durationSec: number } | null;
}

export function resolveActiveBridgeTrack(
  project: StarEditProject,
  selectedTrackId: string | null,
): Track | null {
  const visualTracks = project.tracks.filter((t) => t.kind === 'visual');
  if (visualTracks.length === 0) return null;
  if (selectedTrackId) {
    const chosen = visualTracks.find((t) => t.id === selectedTrackId);
    if (chosen) return chosen;
  }
  return (
    visualTracks.find((t) => t.id === 'track_bg') ??
    visualTracks.find((t) => t.clips.length >= 2) ??
    visualTracks[0]
  );
}

/**
 * Finds chronological outgoing cut seams between adjacent non-disabled clips on a visual track.
 */
export function findTrackCutSeams(project: StarEditProject, trackId: string): TrackCutSeam[] {
  const track = project.tracks.find((t) => t.id === trackId && t.kind === 'visual');
  if (!track) return [];

  const activeClips = [...track.clips]
    .filter((c) => !c.disabled)
    .sort((a, b) => a.startSec - b.startSec);

  const seams: TrackCutSeam[] = [];
  for (let i = 0; i < activeClips.length - 1; i += 1) {
    const outClip: Clip = activeClips[i];
    const inClip: Clip = activeClips[i + 1];
    const outEnd = Number((outClip.startSec + outClip.durationSec).toFixed(3));
    const gap = Math.abs(inClip.startSec - outEnd);
    if (gap > 0.35) continue;

    const maxSafeDurationSec = Number(
      Math.max(0.15, Math.min(2.5, outClip.durationSec * 0.85, inClip.durationSec * 0.85)).toFixed(2),
    );
    seams.push({
      index: seams.length + 1,
      trackId: track.id,
      clipId: outClip.id,
      clipName: outClip.name || outClip.id,
      nextClipId: inClip.id,
      nextClipName: inClip.name || inClip.id,
      cutSec: outEnd,
      maxSafeDurationSec,
      activeTransition: outClip.transitionOut
        ? { type: outClip.transitionOut.type, durationSec: outClip.transitionOut.durationSec }
        : null,
    });
  }
  return seams;
}

export function clampTransitionDurationForClip(
  durationSec: number,
  clipDurationSec: number,
): number {
  const safeMax = Math.max(0.15, Math.min(2.5, clipDurationSec * 0.85));
  const clamped = Math.max(0.15, Math.min(safeMax, Number.isFinite(durationSec) ? durationSec : 0.8));
  return Number(clamped.toFixed(2));
}

export function applyTransitionToClipSafe(
  project: StarEditProject,
  clipId: string,
  type: TransitionType,
  durationSec: number,
): { project: StarEditProject; appliedDurationSec: number } | null {
  const next = structuredClone(project);
  for (const track of next.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) {
      const clampedDur = clampTransitionDurationForClip(durationSec, clip.durationSec);
      clip.transitionOut = { type, durationSec: clampedDur };
      return { project: next, appliedDurationSec: clampedDur };
    }
  }
  return null;
}

export function clearTransitionFromClip(
  project: StarEditProject,
  clipId: string,
): StarEditProject {
  const next = structuredClone(project);
  for (const track of next.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) {
      delete clip.transitionOut;
      break;
    }
  }
  return next;
}

export function applyTransitionToTrackCuts(
  project: StarEditProject,
  trackId: string,
  type: TransitionType,
  durationSec: number,
): { project: StarEditProject; appliedCount: number } {
  const seams = findTrackCutSeams(project, trackId);
  if (seams.length === 0) {
    return { project: structuredClone(project), appliedCount: 0 };
  }

  const seamMap = new Map(seams.map((s) => [s.clipId, s]));
  const next = structuredClone(project);
  const track = next.tracks.find((t) => t.id === trackId);
  if (!track) return { project: next, appliedCount: 0 };

  let appliedCount = 0;
  for (const clip of track.clips) {
    const seam = seamMap.get(clip.id);
    if (!seam) continue;
    const clampedDur = Number(
      Math.max(0.15, Math.min(seam.maxSafeDurationSec, durationSec)).toFixed(2),
    );
    clip.transitionOut = { type, durationSec: clampedDur };
    appliedCount += 1;
  }

  return { project: next, appliedCount };
}

export function clearTransitionsOnTrack(
  project: StarEditProject,
  trackId: string,
): { project: StarEditProject; clearedCount: number } {
  const next = structuredClone(project);
  const track = next.tracks.find((t) => t.id === trackId);
  if (!track) return { project: next, clearedCount: 0 };

  let clearedCount = 0;
  for (const clip of track.clips) {
    if (clip.transitionOut) {
      delete clip.transitionOut;
      clearedCount += 1;
    }
  }
  return { project: next, clearedCount };
}

/**
 * Computes a playhead seek timestamp inside the active transition bridge window
 * slightly before the exact seam so the live transition preview is clearly visible.
 */
export function computeTransitionPreviewSeekSec(
  cutSec: number,
  durationSec: number,
): number {
  const halfSpan = Math.max(0.08, Math.min(0.35, durationSec * 0.22));
  return Number(Math.max(0, cutSec - halfSpan).toFixed(2));
}
