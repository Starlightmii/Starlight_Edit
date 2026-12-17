import type { Clip, StarEditProject, Track, TransitionType } from '../schema/projectSchema';

export type AlignMode = 'left' | 'right' | 'playhead';

export interface SelectedClipItem {
  track: Track;
  clip: Clip;
}

export interface ClipSelectionSummary {
  count: number;
  items: SelectedClipItem[];
  trackIds: string[];
  minStartSec: number;
  maxEndSec: number;
  spanSec: number;
  totalDurationSec: number;
  avgDurationSec: number;
  hasVisual: boolean;
  hasAudio: boolean;
  disabledCount: number;
  kindCounts: Record<Clip['kind'], number>;
}

export interface BatchClipPatch {
  labelColor?: Clip['labelColor'] | null;
  opacity?: number;
  scale?: number;
  speed?: number;
  gainDb?: number;
  blendMode?: Clip['blendMode'];
  disabled?: boolean;
  transitionOut?: { type: TransitionType; durationSec: number } | null;
  clearEffects?: boolean;
}

function roundSec(val: number): number {
  return Math.max(0, Number(val.toFixed(3)));
}

export function summarizeClipSelection(
  project: StarEditProject,
  selectedClipIds: string[],
): ClipSelectionSummary {
  const idSet = new Set(selectedClipIds);
  const items: SelectedClipItem[] = [];
  const trackIdSet = new Set<string>();
  const kindCounts: Record<Clip['kind'], number> = {
    shader: 0,
    template: 0,
    scene3d: 0,
    audio: 0,
    video: 0,
  };

  let minStartSec = Infinity;
  let maxEndSec = 0;
  let totalDurationSec = 0;
  let disabledCount = 0;

  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (!idSet.has(clip.id)) continue;
      items.push({ track, clip });
      trackIdSet.add(track.id);
      kindCounts[clip.kind] += 1;
      minStartSec = Math.min(minStartSec, clip.startSec);
      maxEndSec = Math.max(maxEndSec, clip.startSec + clip.durationSec);
      totalDurationSec += clip.durationSec;
      if (clip.disabled) disabledCount += 1;
    }
  }

  const count = items.length;
  const safeMin = count > 0 ? roundSec(minStartSec) : 0;
  const safeMax = count > 0 ? roundSec(maxEndSec) : 0;

  return {
    count,
    items,
    trackIds: Array.from(trackIdSet),
    minStartSec: safeMin,
    maxEndSec: safeMax,
    spanSec: roundSec(Math.max(0, safeMax - safeMin)),
    totalDurationSec: roundSec(totalDurationSec),
    avgDurationSec: count > 0 ? roundSec(totalDurationSec / count) : 0,
    hasVisual: kindCounts.shader + kindCounts.template + kindCounts.scene3d + kindCounts.video > 0,
    hasAudio: kindCounts.audio > 0,
    disabledCount,
    kindCounts,
  };
}

function recalculateProjectDuration(project: StarEditProject): StarEditProject {
  let maxEnd = project.project.durationSec;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      maxEnd = Math.max(maxEnd, clip.startSec + clip.durationSec);
    }
  }
  return {
    ...project,
    project: {
      ...project.project,
      durationSec: Number(Math.max(1, maxEnd).toFixed(2)),
    },
  };
}

/**
 * Aligns selected clips to earliest start (`left`), latest end (`right`), or moves the
 * entire selection group as a locked block to `playheadSec` (`playhead`).
 */
export function alignSelectedClips(
  project: StarEditProject,
  selectedClipIds: string[],
  mode: AlignMode,
  playheadSec = 0,
): StarEditProject {
  const summary = summarizeClipSelection(project, selectedClipIds);
  if (summary.count < 2 && mode !== 'playhead') return project;
  if (summary.count === 0) return project;

  const idSet = new Set(selectedClipIds);
  const targetPlayhead = roundSec(playheadSec);
  const deltaToPlayhead = targetPlayhead - summary.minStartSec;

  const nextTracks = project.tracks.map((track) => {
    if (track.locked) return track;
    let mutated = false;
    const nextClips = track.clips.map((clip) => {
      if (!idSet.has(clip.id)) return clip;
      mutated = true;
      let nextStart = clip.startSec;
      if (mode === 'left') {
        nextStart = summary.minStartSec;
      } else if (mode === 'right') {
        nextStart = Math.max(0, summary.maxEndSec - clip.durationSec);
      } else {
        nextStart = Math.max(0, clip.startSec + deltaToPlayhead);
      }
      return {
        ...clip,
        startSec: roundSec(nextStart),
      };
    });
    if (!mutated) return track;
    return {
      ...track,
      clips: [...nextClips].sort((a, b) => a.startSec - b.startSec),
    };
  });

  return recalculateProjectDuration({ ...project, tracks: nextTracks });
}

/**
 * Sequences selected clips chronologically back-to-back per track (closing gaps or
 * inserting a uniform `gapSec` spacing), starting from each track's earliest selected clip.
 */
export function sequenceSelectedClipsBackToBack(
  project: StarEditProject,
  selectedClipIds: string[],
  gapSec = 0,
): StarEditProject {
  const idSet = new Set(selectedClipIds);
  const safeGap = Math.max(0, Number.isFinite(gapSec) ? gapSec : 0);

  const nextTracks = project.tracks.map((track) => {
    if (track.locked) return track;
    const selectedOnTrack = track.clips
      .filter((c) => idSet.has(c.id))
      .sort((a, b) => a.startSec - b.startSec);
    if (selectedOnTrack.length < 2) return track;

    let cursor = roundSec(selectedOnTrack[0].startSec);
    const updatedById = new Map<string, number>();
    for (const clip of selectedOnTrack) {
      updatedById.set(clip.id, cursor);
      cursor = roundSec(cursor + clip.durationSec + safeGap);
    }

    const nextClips = track.clips
      .map((clip) => {
        const nextStart = updatedById.get(clip.id);
        return nextStart === undefined ? clip : { ...clip, startSec: nextStart };
      })
      .sort((a, b) => a.startSec - b.startSec);

    return {
      ...track,
      clips: nextClips,
    };
  });

  return recalculateProjectDuration({ ...project, tracks: nextTracks });
}

/**
 * Sets a uniform duration across all unlocked selected clips.
 */
export function matchSelectedClipsDuration(
  project: StarEditProject,
  selectedClipIds: string[],
  targetDurationSec: number,
): StarEditProject {
  const idSet = new Set(selectedClipIds);
  const safeDur = Math.max(0.25, Math.min(120, Number(targetDurationSec.toFixed(2))));

  const nextTracks = project.tracks.map((track) => {
    if (track.locked) return track;
    let mutated = false;
    const nextClips = track.clips.map((clip) => {
      if (!idSet.has(clip.id)) return clip;
      mutated = true;
      return {
        ...clip,
        durationSec: safeDur,
      };
    });
    return mutated ? { ...track, clips: nextClips } : track;
  });

  return recalculateProjectDuration({ ...project, tracks: nextTracks });
}

/**
 * Applies a batch property patch atomically across all unlocked selected clips.
 */
export function batchPatchSelectedClips(
  project: StarEditProject,
  selectedClipIds: string[],
  patch: BatchClipPatch,
): StarEditProject {
  const idSet = new Set(selectedClipIds);
  if (idSet.size === 0) return project;

  const nextTracks = project.tracks.map((track) => {
    if (track.locked) return track;
    let mutated = false;
    const nextClips = track.clips.map((clip) => {
      if (!idSet.has(clip.id)) return clip;
      mutated = true;
      const next: Clip = { ...clip };

      if (patch.labelColor !== undefined) {
        if (patch.labelColor === null) {
          delete next.labelColor;
        } else {
          next.labelColor = patch.labelColor;
        }
      }

      if (patch.disabled !== undefined) {
        next.disabled = patch.disabled;
      }

      if (clip.kind !== 'audio') {
        if (patch.opacity !== undefined || patch.scale !== undefined) {
          const base = clip.transform ?? { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 };
          next.transform = {
            ...base,
            opacity:
              patch.opacity !== undefined
                ? Math.max(0, Math.min(1, Number(patch.opacity.toFixed(2))))
                : base.opacity,
            scale:
              patch.scale !== undefined
                ? Math.max(0.1, Math.min(4, Number(patch.scale.toFixed(2))))
                : base.scale,
          };
        }

        if (patch.speed !== undefined) {
          next.speed = Math.max(0.25, Math.min(4.0, Number(patch.speed.toFixed(2))));
        }

        if (patch.blendMode !== undefined) {
          next.blendMode = patch.blendMode;
        }

        if (patch.transitionOut !== undefined) {
          if (patch.transitionOut === null) {
            delete next.transitionOut;
          } else {
            next.transitionOut = {
              type: patch.transitionOut.type,
              durationSec: Math.max(0.15, Math.min(2.5, patch.transitionOut.durationSec)),
            };
          }
        }

        if (patch.clearEffects) {
          delete next.effects;
        }
      }

      if (clip.kind === 'audio' && patch.gainDb !== undefined) {
        next.gainDb = Math.max(-36, Math.min(12, Number(patch.gainDb.toFixed(1))));
      }

      return next;
    });
    return mutated ? { ...track, clips: nextClips } : track;
  });

  return { ...project, tracks: nextTracks };
}
