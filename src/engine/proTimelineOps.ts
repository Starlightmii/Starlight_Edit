import type { Clip, StarEditProject, Track } from '../schema/projectSchema';

export interface RateStretchResult {
  durationSec: number;
  speed: number;
}

export interface RippleTrimToPlayheadResult {
  mutated: boolean;
  clips: Clip[];
  affectedClipId: string | null;
  newPlayheadSec: number;
}

/**
 * Premiere Pro / DaVinci Resolve Ripple Trim (Tool B):
 * Adjusts a clip's duration and shifts all downstream clips on the same track by the exact delta
 * so no gaps or overlaps are introduced.
 */
export function computeRippleTrim(
  track: Track,
  clipId: string,
  targetDurationSec: number,
  minDurationSec = 0.2,
): Clip[] {
  const clips = structuredClone(track.clips);
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx === -1) return clips;

  const target = clips[idx];
  const origEnd = target.startSec + target.durationSec;
  const clampedDur = Number(Math.max(minDurationSec, targetDurationSec).toFixed(3));
  const delta = clampedDur - target.durationSec;
  target.durationSec = clampedDur;

  if (Math.abs(delta) > 0.0005) {
    for (const c of clips) {
      if (c.id !== clipId && c.startSec >= origEnd - 0.015) {
        c.startSec = Number(Math.max(0, c.startSec + delta).toFixed(3));
      }
    }
  }

  clips.sort((a, b) => a.startSec - b.startSec);
  return clips;
}

/**
 * Premiere Pro Rate Stretch (Tool R):
 * Resizes a clip's duration while inversely scaling its playback speed (clamped 0.25x - 4.0x)
 * so the same source content plays faster or slower to fit the target duration.
 */
export function computeRateStretch(
  origDurationSec: number,
  origSpeed: number | undefined,
  targetDurationSec: number,
): RateStretchResult {
  const safeOrigDur = Math.max(0.2, origDurationSec);
  const safeOrigSpeed = Math.max(0.25, Math.min(4.0, origSpeed ?? 1.0));
  const sourceSpanSec = safeOrigDur * safeOrigSpeed;

  const minDur = Math.max(0.2, sourceSpanSec / 4.0);
  const maxDur = sourceSpanSec / 0.25;
  const clampedDur = Math.max(minDur, Math.min(maxDur, targetDurationSec));
  const nextSpeed = Math.max(0.25, Math.min(4.0, sourceSpanSec / clampedDur));

  return {
    durationSec: Number(clampedDur.toFixed(3)),
    speed: Number(nextSpeed.toFixed(2)),
  };
}

/**
 * Premiere Pro Q / W Ripple Trim Previous/Next Edit to Playhead:
 * - edge='head' (Q): trims the start of the clip under playhead up to playhead and ripples everything left.
 * - edge='tail' (W): trims the end of the clip under playhead to playhead and ripples downstream clips left.
 */
export function computeRippleTrimToPlayhead(
  track: Track,
  playheadSec: number,
  edge: 'head' | 'tail',
  minRemainingSec = 0.2,
): RippleTrimToPlayheadResult {
  if (track.locked) {
    return { mutated: false, clips: track.clips, affectedClipId: null, newPlayheadSec: playheadSec };
  }

  const clips = structuredClone(track.clips);
  const target = clips.find(
    (c) => playheadSec > c.startSec + 0.05 && playheadSec < c.startSec + c.durationSec - 0.05,
  );
  if (!target) {
    return { mutated: false, clips: track.clips, affectedClipId: null, newPlayheadSec: playheadSec };
  }

  const origStart = target.startSec;
  const origEnd = target.startSec + target.durationSec;

  if (edge === 'head') {
    const cutAmount = playheadSec - origStart;
    const remaining = origEnd - playheadSec;
    if (remaining < minRemainingSec || cutAmount <= 0.04) {
      return { mutated: false, clips: track.clips, affectedClipId: null, newPlayheadSec: playheadSec };
    }
    target.durationSec = Number(remaining.toFixed(3));
    // Shift target and all downstream clips left by cutAmount so target begins at origStart
    for (const c of clips) {
      if (c.id === target.id) {
        c.startSec = Number(origStart.toFixed(3));
      } else if (c.startSec >= origEnd - 0.015) {
        c.startSec = Number(Math.max(0, c.startSec - cutAmount).toFixed(3));
      }
    }
    clips.sort((a, b) => a.startSec - b.startSec);
    return {
      mutated: true,
      clips,
      affectedClipId: target.id,
      newPlayheadSec: Number(origStart.toFixed(3)),
    };
  }

  // edge === 'tail'
  const newDur = playheadSec - origStart;
  const removedTail = origEnd - playheadSec;
  if (newDur < minRemainingSec || removedTail <= 0.04) {
    return { mutated: false, clips: track.clips, affectedClipId: null, newPlayheadSec: playheadSec };
  }

  target.durationSec = Number(newDur.toFixed(3));
  for (const c of clips) {
    if (c.id !== target.id && c.startSec >= origEnd - 0.015) {
      c.startSec = Number(Math.max(0, c.startSec - removedTail).toFixed(3));
    }
  }
  clips.sort((a, b) => a.startSec - b.startSec);
  return {
    mutated: true,
    clips,
    affectedClipId: target.id,
    newPlayheadSec: Number(playheadSec.toFixed(3)),
  };
}

/**
 * DaVinci Resolve / Premiere Pro Up/Down Arrow Edit-Point Navigation:
 * Finds the nearest previous or next unique edit point (clip start/end, chapter marker, or 0/end).
 */
export function findAdjacentEditPoint(
  project: StarEditProject,
  currentTimeSec: number,
  direction: 'prev' | 'next',
): number {
  const epsilon = 0.015;
  const points = new Set<number>([0, Number(project.project.durationSec.toFixed(3))]);

  for (const marker of project.project.markers ?? []) {
    points.add(Number(marker.timeSec.toFixed(3)));
  }
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      points.add(Number(clip.startSec.toFixed(3)));
      points.add(Number((clip.startSec + clip.durationSec).toFixed(3)));
    }
  }

  const sorted = Array.from(points).sort((a, b) => a - b);
  if (direction === 'prev') {
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (sorted[i] < currentTimeSec - epsilon) {
        return sorted[i];
      }
    }
    return 0;
  }

  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i] > currentTimeSec + epsilon) {
      return sorted[i];
    }
  }
  return Math.max(0, Number((project.project.durationSec - 0.001).toFixed(3)));
}

/**
 * Multi-Select Batch Clip Move:
 * Shifts all unlocked selected clips together by deltaSec, clamping the group shift so no clip goes < 0s.
 */
export function computeBatchClipMove(
  tracks: Track[],
  selectedClipIds: string[],
  deltaSec: number,
): Track[] {
  const selectedSet = new Set(selectedClipIds);
  if (selectedSet.size === 0 || Math.abs(deltaSec) < 0.0005) return tracks;

  // Clamp group delta so the earliest selected clip never moves below 0s
  let minStart = Infinity;
  for (const track of tracks) {
    if (track.locked) continue;
    for (const clip of track.clips) {
      if (selectedSet.has(clip.id)) {
        minStart = Math.min(minStart, clip.startSec);
      }
    }
  }
  if (!Number.isFinite(minStart)) return tracks;
  const safeDelta = Math.max(-minStart, deltaSec);

  const nextTracks = structuredClone(tracks);
  for (const track of nextTracks) {
    if (track.locked) continue;
    let touched = false;
    for (const clip of track.clips) {
      if (selectedSet.has(clip.id)) {
        clip.startSec = Number(Math.max(0, clip.startSec + safeDelta).toFixed(3));
        touched = true;
      }
    }
    if (touched) {
      track.clips.sort((a, b) => a.startSec - b.startSec);
    }
  }
  return nextTracks;
}

/**
 * Marquee Box Selection Hit-Test:
 * Returns IDs of all clips on unlocked tracks whose time interval & track index intersect the marquee box.
 */
export function computeMarqueeSelectedClipIds(
  tracks: Track[],
  rangeSec: { startSec: number; endSec: number },
  trackRange: { minIdx: number; maxIdx: number },
): string[] {
  const minSec = Math.min(rangeSec.startSec, rangeSec.endSec);
  const maxSec = Math.max(rangeSec.startSec, rangeSec.endSec);
  const minTrack = Math.max(0, Math.min(trackRange.minIdx, trackRange.maxIdx));
  const maxTrack = Math.min(tracks.length - 1, Math.max(trackRange.minIdx, trackRange.maxIdx));

  const hits: string[] = [];
  for (let i = minTrack; i <= maxTrack; i++) {
    const track = tracks[i];
    if (!track || track.locked) continue;
    for (const clip of track.clips) {
      const clipEnd = clip.startSec + clip.durationSec;
      if (clipEnd >= minSec && clip.startSec <= maxSec) {
        hits.push(clip.id);
      }
    }
  }
  return hits;
}

/**
 * Interactive Audio Gain Rubberband Drag:
 * Maps vertical pixel drag (up = louder, down = quieter) into clamped [-24, +12] dB with 0.5 dB precision.
 */
export function computeDragGainDb(
  startGainDb: number | undefined,
  deltaClientY: number,
  trackHeightPx: number,
): number {
  const base = Number.isFinite(startGainDb) ? Number(startGainDb) : 0;
  const usableHeight = Math.max(24, trackHeightPx - 10);
  // Full vertical drag across usable height corresponds to 30 dB range
  const deltaDb = (-deltaClientY / usableHeight) * 30;
  const raw = Math.max(-24, Math.min(12, base + deltaDb));
  return Number((Math.round(raw * 2) / 2).toFixed(1));
}

/**
 * Direct Keyframe Diamond Retiming:
 * Moves all keyframe entries matching oldTimeSec (within 0.02s tolerance) to newTimeSec clamped to [0, durationSec].
 */
export function retimeClipKeyframe(
  clip: Clip,
  oldTimeSec: number,
  newTimeSec: number,
): Clip {
  if (!clip.keyframes) return clip;
  const clampedNew = Number(Math.max(0, Math.min(clip.durationSec, newTimeSec)).toFixed(2));
  const next = structuredClone(clip);
  if (!next.keyframes) return next;

  for (const prop of Object.keys(next.keyframes)) {
    const list = next.keyframes[prop];
    let changed = false;
    for (const pt of list) {
      if (Math.abs(pt.timeSec - oldTimeSec) <= 0.025) {
        pt.timeSec = clampedNew;
        changed = true;
      }
    }
    if (changed) {
      list.sort((a, b) => a.timeSec - b.timeSec);
    }
  }
  return next;
}
