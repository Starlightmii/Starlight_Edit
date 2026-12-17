import type { Clip, StarEditProject, Track } from '../schema/projectSchema';
import { buildProjectStoryboardScenes } from './sceneStoryboard';

function round3(n: number): number {
  return Number(n.toFixed(3));
}

function cloneClipWithOffset(clip: Clip, deltaSec: number, newId?: string): Clip {
  const cloned: Clip = JSON.parse(JSON.stringify(clip));
  if (newId) {
    cloned.id = newId;
  }
  cloned.startSec = Math.max(0, round3(cloned.startSec + deltaSec));
  return cloned;
}

interface SceneWindow {
  id: string;
  index: number;
  label: string;
  startSec: number;
  endSec: number;
  exactDurSec: number;
}

function buildExactSceneWindows(project: StarEditProject): SceneWindow[] {
  const scenes = buildProjectStoryboardScenes(project);
  return scenes.map((s) => ({
    id: s.id,
    index: s.index,
    label: s.label,
    startSec: s.startSec,
    endSec: s.endSec,
    exactDurSec: Math.max(0.1, round3(s.endSec - s.startSec)),
  }));
}

/**
 * Determines whether a clip acts as a continuous multi-scene bed (e.g., BGM soundtrack
 * or full-sequence watermark) that should remain intact across single-scene swaps/deletes.
 */
function isPersistentBedClip(
  track: Track,
  clip: Clip,
  windows: SceneWindow[],
  totalDurationSec: number,
): boolean {
  if (windows.length < 2) return false;
  const maxSceneDur = Math.max(...windows.map((w) => w.exactDurSec));
  if (track.bus === 'bgm' && clip.durationSec > maxSceneDur * 1.45) {
    return true;
  }
  if (clip.durationSec >= totalDurationSec * 0.72 && clip.durationSec > maxSceneDur * 1.5) {
    return true;
  }
  return false;
}

/**
 * Assigns a clip to its owning scene index using an interior probe point so clips
 * aligned to scene boundaries never fall into adjacent scenes due to float jitter.
 */
function resolveClipSceneIndex(clip: Clip, windows: SceneWindow[]): number {
  if (windows.length === 0) return -1;
  const probeSec = clip.startSec + Math.min(0.25, Math.max(0.02, clip.durationSec * 0.5));
  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    const isLast = i === windows.length - 1;
    if (probeSec >= w.startSec - 0.04 && (isLast || probeSec < w.endSec - 0.04)) {
      return i;
    }
  }
  return probeSec < windows[0].startSec ? 0 : windows.length - 1;
}

function resolveMarkerSceneIndex(
  markerId: string,
  timeSec: number,
  windows: SceneWindow[],
): number {
  const directIdx = windows.findIndex((w) => w.id === markerId);
  if (directIdx !== -1) return directIdx;
  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    const isLast = i === windows.length - 1;
    if (timeSec >= w.startSec - 0.04 && (isLast || timeSec < w.endSec - 0.04)) {
      return i;
    }
  }
  return timeSec < windows[0].startSec ? 0 : windows.length - 1;
}

export interface SceneSwapResult {
  project: StarEditProject;
  swapped: boolean;
  movedSceneStartSec: number;
}

/**
 * Swaps two storyboard scenes across all scene-aligned tracks (visual, 3D, captions,
 * voiceover, SFX) and chapter markers while preserving continuous BGM beds and total duration.
 */
export function swapStoryboardScenes(
  project: StarEditProject,
  indexA: number,
  indexB: number,
): SceneSwapResult {
  const windows = buildExactSceneWindows(project);
  if (
    windows.length < 2 ||
    indexA === indexB ||
    indexA < 0 ||
    indexB < 0 ||
    indexA >= windows.length ||
    indexB >= windows.length
  ) {
    return { project, swapped: false, movedSceneStartSec: 0 };
  }

  const order = windows.map((_, idx) => idx);
  const tmp = order[indexA];
  order[indexA] = order[indexB];
  order[indexB] = tmp;

  const newStartByOrigIdx = new Map<number, number>();
  const deltaByOrigIdx = new Map<number, number>();
  let cursor = windows[0].startSec;

  for (const origIdx of order) {
    const w = windows[origIdx];
    newStartByOrigIdx.set(origIdx, cursor);
    deltaByOrigIdx.set(origIdx, round3(cursor - w.startSec));
    cursor = round3(cursor + w.exactDurSec);
  }

  const totalDur = project.project.durationSec;

  const nextTracks = project.tracks.map((track) => {
    const nextClips = track.clips
      .map((clip) => {
        if (isPersistentBedClip(track, clip, windows, totalDur)) {
          return cloneClipWithOffset(clip, 0);
        }
        const ownerIdx = resolveClipSceneIndex(clip, windows);
        const delta = deltaByOrigIdx.get(ownerIdx) ?? 0;
        return cloneClipWithOffset(clip, delta);
      })
      .sort((a, b) => a.startSec - b.startSec);

    return {
      ...track,
      clips: nextClips,
    };
  });

  const nextMarkers = (project.project.markers ?? [])
    .map((marker) => {
      const ownerIdx = resolveMarkerSceneIndex(marker.id, marker.timeSec, windows);
      const delta = deltaByOrigIdx.get(ownerIdx) ?? 0;
      return {
        ...marker,
        timeSec: Math.max(0, round3(marker.timeSec + delta)),
      };
    })
    .sort((a, b) => a.timeSec - b.timeSec);

  const nextProject: StarEditProject = {
    ...project,
    project: {
      ...project.project,
      markers: nextMarkers,
    },
    tracks: nextTracks,
  };

  return {
    project: nextProject,
    swapped: true,
    movedSceneStartSec: newStartByOrigIdx.get(indexA) ?? 0,
  };
}

export interface SceneDuplicateResult {
  project: StarEditProject;
  duplicated: boolean;
  insertedStartSec: number;
  insertedMarkerId: string | null;
}

/**
 * Duplicates a complete multi-track storyboard scene immediately after itself,
 * rippling all downstream clips & markers forward and extending sequence duration.
 */
export function duplicateStoryboardScene(
  project: StarEditProject,
  sceneIndex: number,
  idSuffix?: string,
): SceneDuplicateResult {
  const windows = buildExactSceneWindows(project);
  if (sceneIndex < 0 || sceneIndex >= windows.length) {
    return { project, duplicated: false, insertedStartSec: 0, insertedMarkerId: null };
  }

  const target = windows[sceneIndex];
  const shift = target.exactDurSec;
  const insertAt = target.endSec;
  const totalDur = project.project.durationSec;
  const nextTotalDur = round3(totalDur + shift);
  const suffix = idSuffix ?? `${Date.now().toString(36).slice(-5)}_${sceneIndex}`;

  const nextTracks = project.tracks.map((track) => {
    const nextClips: Clip[] = [];
    for (const clip of track.clips) {
      if (isPersistentBedClip(track, clip, windows, totalDur)) {
        const cloned = cloneClipWithOffset(clip, 0);
        const clipEnd = clip.startSec + clip.durationSec;
        if (clipEnd >= totalDur - 0.35) {
          cloned.durationSec = round3(clip.durationSec + shift);
        }
        nextClips.push(cloned);
        continue;
      }

      const ownerIdx = resolveClipSceneIndex(clip, windows);
      if (ownerIdx === sceneIndex) {
        nextClips.push(cloneClipWithOffset(clip, 0));
        nextClips.push(cloneClipWithOffset(clip, shift, `${clip.id}_dup_${suffix}`));
      } else if (ownerIdx > sceneIndex) {
        nextClips.push(cloneClipWithOffset(clip, shift));
      } else {
        nextClips.push(cloneClipWithOffset(clip, 0));
      }
    }
    nextClips.sort((a, b) => a.startSec - b.startSec);
    return {
      ...track,
      clips: nextClips,
    };
  });

  let insertedMarkerId: string | null = null;
  const nextMarkers: NonNullable<StarEditProject['project']['markers']> = [];
  for (const marker of project.project.markers ?? []) {
    const ownerIdx = resolveMarkerSceneIndex(marker.id, marker.timeSec, windows);
    if (ownerIdx === sceneIndex) {
      nextMarkers.push({ ...marker });
      const dupId = `${marker.id}_dup_${suffix}`;
      if (marker.id === target.id) {
        insertedMarkerId = dupId;
      }
      const cleanLabel = marker.label.replace(/^\d+\s*[·.\-:]?\s*/, '').trim() || marker.label;
      nextMarkers.push({
        ...marker,
        id: dupId,
        timeSec: round3(marker.timeSec + shift),
        label: marker.id === target.id ? `${cleanLabel} (Copy)` : marker.label,
      });
    } else if (ownerIdx > sceneIndex) {
      nextMarkers.push({
        ...marker,
        timeSec: round3(marker.timeSec + shift),
      });
    } else {
      nextMarkers.push({ ...marker });
    }
  }
  nextMarkers.sort((a, b) => a.timeSec - b.timeSec);

  const nextProject: StarEditProject = {
    ...project,
    project: {
      ...project.project,
      durationSec: nextTotalDur,
      markers: nextMarkers,
    },
    tracks: nextTracks,
  };

  return {
    project: nextProject,
    duplicated: true,
    insertedStartSec: insertAt,
    insertedMarkerId,
  };
}

export interface SceneDeleteResult {
  project: StarEditProject;
  deleted: boolean;
  nextFocusSec: number;
}

/**
 * Ripple-deletes a full multi-track storyboard scene (guarded so at least one scene
 * always remains), pulling all downstream scenes and markers backward cleanly.
 */
export function deleteStoryboardScene(
  project: StarEditProject,
  sceneIndex: number,
): SceneDeleteResult {
  const windows = buildExactSceneWindows(project);
  if (windows.length <= 1 || sceneIndex < 0 || sceneIndex >= windows.length) {
    return { project, deleted: false, nextFocusSec: 0 };
  }

  const target = windows[sceneIndex];
  const shift = target.exactDurSec;
  const totalDur = project.project.durationSec;
  const nextTotalDur = Math.max(1, round3(totalDur - shift));

  const nextTracks = project.tracks.map((track) => {
    const nextClips: Clip[] = [];
    for (const clip of track.clips) {
      if (isPersistentBedClip(track, clip, windows, totalDur)) {
        const cloned = cloneClipWithOffset(clip, 0);
        if (cloned.startSec + cloned.durationSec > nextTotalDur) {
          cloned.durationSec = Math.max(0.5, round3(nextTotalDur - cloned.startSec));
        }
        nextClips.push(cloned);
        continue;
      }

      const ownerIdx = resolveClipSceneIndex(clip, windows);
      if (ownerIdx === sceneIndex) {
        continue;
      } else if (ownerIdx > sceneIndex) {
        nextClips.push(cloneClipWithOffset(clip, -shift));
      } else {
        nextClips.push(cloneClipWithOffset(clip, 0));
      }
    }
    nextClips.sort((a, b) => a.startSec - b.startSec);
    return {
      ...track,
      clips: nextClips,
    };
  });

  const nextMarkers = (project.project.markers ?? [])
    .filter((marker) => resolveMarkerSceneIndex(marker.id, marker.timeSec, windows) !== sceneIndex)
    .map((marker) => {
      const ownerIdx = resolveMarkerSceneIndex(marker.id, marker.timeSec, windows);
      if (ownerIdx > sceneIndex) {
        return {
          ...marker,
          timeSec: Math.max(0, round3(marker.timeSec - shift)),
        };
      }
      return { ...marker };
    })
    .sort((a, b) => a.timeSec - b.timeSec);

  const nextProject: StarEditProject = {
    ...project,
    project: {
      ...project.project,
      durationSec: nextTotalDur,
      markers: nextMarkers,
    },
    tracks: nextTracks,
  };

  return {
    project: nextProject,
    deleted: true,
    nextFocusSec: Math.max(0, Math.min(target.startSec, round3(nextTotalDur - 0.2))),
  };
}
