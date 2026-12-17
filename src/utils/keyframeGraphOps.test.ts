import test from 'node:test';
import assert from 'node:assert/strict';
import type { KeyframePoint } from '../schema/projectSchema';
import {
  applyEasingToAllKeyframes,
  insertKeyframeAtGraphPos,
  moveKeyframePoint,
  reversePropertyKeyframes,
  updateKeyframeEasing,
} from './keyframeGraphOps';

const SCALE_BOUNDS = { durationSec: 8, min: 0.2, max: 2.0, step: 0.02 };

test('moveKeyframePoint drags in 2D, clamps bounds, snaps to step, and tracks sorted index', () => {
  const initial: KeyframePoint[] = [
    { timeSec: 0, value: 1.0, easing: 'expo_out' },
    { timeSec: 4, value: 1.2, easing: 'cubic_in_out' },
    { timeSec: 8, value: 1.0, easing: 'linear' },
  ];

  // Drag index 0 past index 1 to t=5.5, value=1.451 (snaps to 1.46)
  const moved = moveKeyframePoint(initial, 0, 5.5, 1.451, SCALE_BOUNDS);
  assert.equal(moved.activeIndex, 1);
  assert.equal(moved.points[1].timeSec, 5.5);
  assert.equal(moved.points[1].value, 1.46);
  assert.equal(moved.points[1].easing, 'expo_out');
  assert.ok(moved.points[0].timeSec <= moved.points[1].timeSec);
  assert.ok(moved.points[1].timeSec <= moved.points[2].timeSec);
});

test('insertKeyframeAtGraphPos inserts sorted point and updates nearby point without duplicates', () => {
  const initial: KeyframePoint[] = [
    { timeSec: 0, value: 1.0, easing: 'linear' },
    { timeSec: 8, value: 1.3, easing: 'expo_out' },
  ];

  const inserted = insertKeyframeAtGraphPos(initial, 3.25, 1.5, 'spring(240, 18)', SCALE_BOUNDS);
  assert.equal(inserted.points.length, 3);
  assert.equal(inserted.activeIndex, 1);
  assert.equal(inserted.points[1].timeSec, 3.25);
  assert.equal(inserted.points[1].value, 1.5);

  // Double-clicking near 3.25s updates instead of duplicating
  const updated = insertKeyframeAtGraphPos(inserted.points, 3.27, 1.6, 'cubic_in_out', SCALE_BOUNDS);
  assert.equal(updated.points.length, 3);
  assert.equal(updated.activeIndex, 1);
  assert.equal(updated.points[1].value, 1.6);
  assert.equal(updated.points[1].easing, 'cubic_in_out');
});

test('reversePropertyKeyframes mirrors keyframe timing across clip duration cleanly', () => {
  const initial: KeyframePoint[] = [
    { timeSec: 0, value: 1.0, easing: 'expo_out' },
    { timeSec: 2, value: 1.4, easing: 'cubic_in_out' },
    { timeSec: 8, value: 1.2, easing: 'linear' },
  ];

  const reversed = reversePropertyKeyframes(initial, 8);
  assert.deepEqual(
    reversed.map((p) => ({ t: p.timeSec, v: p.value })),
    [
      { t: 0, v: 1.2 },
      { t: 6, v: 1.4 },
      { t: 8, v: 1.0 },
    ],
  );
});

test('updateKeyframeEasing and applyEasingToAllKeyframes update easing non-destructively', () => {
  const initial: KeyframePoint[] = [
    { timeSec: 0, value: 1.0, easing: 'linear' },
    { timeSec: 4, value: 1.5, easing: 'linear' },
  ];

  const single = updateKeyframeEasing(initial, 1, 'spring(150, 14)');
  assert.equal(single[0].easing, 'linear');
  assert.equal(single[1].easing, 'spring(150, 14)');

  const all = applyEasingToAllKeyframes(single, 'expo_out');
  assert.equal(all[0].easing, 'expo_out');
  assert.equal(all[1].easing, 'expo_out');
});
