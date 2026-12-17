import type { EasingSpec, KeyframePoint } from '../schema/projectSchema';

export interface KeyframeBounds {
  durationSec: number;
  min: number;
  max: number;
  step: number;
}

export interface KeyframeEditResult {
  points: KeyframePoint[];
  activeIndex: number;
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.max(lo, Math.min(hi, v));
}

function snapStep(value: number, step: number, min: number, max: number): number {
  const clamped = clamp(value, min, max);
  if (step <= 0) return Number(clamped.toFixed(3));
  const snapped = Math.round(clamped / step) * step;
  const decimals = step < 0.1 ? 2 : step < 1 ? 2 : 0;
  return Number(clamp(snapped, min, max).toFixed(decimals));
}

function roundTime(t: number, durationSec: number): number {
  return Number(clamp(t, 0, Math.max(0.05, durationSec)).toFixed(2));
}

/**
 * Moves a keyframe diamond in 2D (timeSec & value) while keeping points
 * chronologically sorted and tracking the moved point's resulting index.
 */
export function moveKeyframePoint(
  points: KeyframePoint[],
  index: number,
  nextTimeSec: number,
  nextValue: number,
  bounds: KeyframeBounds,
): KeyframeEditResult {
  if (index < 0 || index >= points.length) {
    return { points: [...points], activeIndex: -1 };
  }

  const targetTime = roundTime(nextTimeSec, bounds.durationSec);
  const targetVal = snapStep(nextValue, bounds.step, bounds.min, bounds.max);
  const movedTag = Symbol('moved');

  const tagged = points.map((pt, i) => ({
    pt:
      i === index
        ? {
            ...pt,
            timeSec: targetTime,
            value: targetVal,
          }
        : { ...pt },
    isMoved: i === index ? movedTag : null,
  }));

  tagged.sort((a, b) => a.pt.timeSec - b.pt.timeSec);
  const activeIndex = tagged.findIndex((item) => item.isMoved === movedTag);

  return {
    points: tagged.map((item) => item.pt),
    activeIndex,
  };
}

/**
 * Inserts a new keyframe directly from a 2D graph double-click, or updates
 * an existing keyframe if within 0.04s to avoid stacked duplicates.
 */
export function insertKeyframeAtGraphPos(
  points: KeyframePoint[],
  timeSec: number,
  value: number,
  easing: EasingSpec,
  bounds: KeyframeBounds,
): KeyframeEditResult {
  const safeTime = roundTime(timeSec, bounds.durationSec);
  const safeVal = snapStep(value, bounds.step, bounds.min, bounds.max);

  const existingIdx = points.findIndex((pt) => Math.abs(pt.timeSec - safeTime) <= 0.04);
  if (existingIdx !== -1) {
    const next = points.map((pt, idx) =>
      idx === existingIdx ? { ...pt, timeSec: safeTime, value: safeVal, easing } : { ...pt },
    );
    return { points: next, activeIndex: existingIdx };
  }

  const insertedTag = Symbol('inserted');
  const combined = [
    ...points.map((pt) => ({ pt: { ...pt }, tag: null as symbol | null })),
    { pt: { timeSec: safeTime, value: safeVal, easing }, tag: insertedTag },
  ].sort((a, b) => a.pt.timeSec - b.pt.timeSec);

  return {
    points: combined.map((item) => item.pt),
    activeIndex: combined.findIndex((item) => item.tag === insertedTag),
  };
}

/**
 * Updates easing on a single keyframe index cleanly.
 */
export function updateKeyframeEasing(
  points: KeyframePoint[],
  index: number,
  easing: EasingSpec,
): KeyframePoint[] {
  if (index < 0 || index >= points.length) return [...points];
  return points.map((pt, idx) => (idx === index ? { ...pt, easing } : { ...pt }));
}

/**
 * Applies a uniform easing curve across every keyframe on a property.
 */
export function applyEasingToAllKeyframes(
  points: KeyframePoint[],
  easing: EasingSpec,
): KeyframePoint[] {
  return points.map((pt) => ({ ...pt, easing }));
}

/**
 * Mirrors all keyframe timings across the clip duration (t' = duration - t),
 * turning e.g. a Push-In animation into a Push-Out animation in one click.
 */
export function reversePropertyKeyframes(
  points: KeyframePoint[],
  durationSec: number,
): KeyframePoint[] {
  if (points.length === 0) return [];
  const safeDur = Math.max(0.05, durationSec);
  return points
    .map((pt) => ({
      ...pt,
      timeSec: roundTime(safeDur - pt.timeSec, safeDur),
    }))
    .sort((a, b) => a.timeSec - b.timeSec);
}
