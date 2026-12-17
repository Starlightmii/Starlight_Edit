import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOTION_CURVE_PRESETS,
  applyMotionPresetToKeyframes,
  clearPropertyKeyframes,
} from './motionPresets';

test('motionPresets — provides 5 distinct cinema presets and builds monotonic duration-safe keyframes', () => {
  assert.equal(MOTION_CURVE_PRESETS.length, 5);
  for (const preset of MOTION_CURVE_PRESETS) {
    const res = applyMotionPresetToKeyframes(undefined, preset.id, 6.0);
    assert.equal(res.primaryProperty, preset.primaryProperty);
    const pts = res.keyframes[preset.primaryProperty];
    assert.ok(Array.isArray(pts) && pts.length >= 2, `Preset ${preset.id} must have >=2 keyframes`);
    for (let i = 1; i < pts.length; i++) {
      assert.ok(pts[i].timeSec >= pts[i - 1].timeSec, `Preset ${preset.id} timestamps must be monotonic`);
      assert.ok(pts[i].timeSec <= 6.01, `Preset ${preset.id} must not exceed clip duration`);
    }
  }
});

test('motionPresets — merges with unrelated property keyframes and clears cleanly', () => {
  const existing = {
    'transform.rotationDeg': [{ timeSec: 0, value: 5, easing: 'linear' as const }],
  };
  const applied = applyMotionPresetToKeyframes(existing, 'ken_burns', 8.0);
  assert.equal(applied.keyframes['transform.rotationDeg'].length, 1);
  assert.equal(applied.keyframes['transform.scale'][0].value, 1.0);
  assert.equal(applied.keyframes['transform.scale'][1].value, 1.16);
  assert.equal(applied.keyframes['transform.scale'][1].timeSec, 8.0);

  const afterClearScale = clearPropertyKeyframes(applied.keyframes, 'transform.scale');
  assert.ok(afterClearScale);
  assert.equal(afterClearScale['transform.scale'], undefined);
  assert.equal(afterClearScale['transform.rotationDeg'].length, 1);

  const afterClearAll = clearPropertyKeyframes(afterClearScale, 'transform.rotationDeg');
  assert.equal(afterClearAll, undefined);
});
