import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TONE_CURVE_PRESETS,
  addToneCurvePoint,
  buildToneCurveLuts,
  evaluateToneCurve,
  isToneCurvesActive,
  removeToneCurvePoint,
  updateToneCurvePoint,
} from './toneCurves';

test('toneCurves — default empty curve evaluates linearly and compiles identity LUT', () => {
  assert.equal(isToneCurvesActive(undefined), false);
  assert.equal(isToneCurvesActive({}), false);
  assert.equal(evaluateToneCurve(undefined, 0), 0);
  assert.equal(evaluateToneCurve(undefined, 0.5), 0.5);
  assert.equal(evaluateToneCurve(undefined, 1), 1);

  const luts = buildToneCurveLuts(undefined);
  assert.equal(luts.isIdentity, true);
  assert.equal(luts.r[0], 0);
  assert.equal(luts.g[128], 128);
  assert.equal(luts.b[255], 255);
});

test('toneCurves — monotone cubic spline matches S-Curve contrast and Matte black lift cleanly', () => {
  const sCurve = TONE_CURVE_PRESETS.find((p) => p.id === 'cinema_s')!;
  const matte = TONE_CURVE_PRESETS.find((p) => p.id === 'matte_fade')!;

  assert.equal(isToneCurvesActive(sCurve.curves), true);
  const sLuts = buildToneCurveLuts(sCurve.curves);
  assert.equal(sLuts.isIdentity, false);
  // S-curve darkens shadows (64 -> <64) and lifts highlights (192 -> >192)
  assert.ok(sLuts.r[64] < 60, `Expected crushed shadow < 60, got ${sLuts.r[64]}`);
  assert.ok(sLuts.r[192] > 198, `Expected lifted highlight > 198, got ${sLuts.r[192]}`);

  const matteLuts = buildToneCurveLuts(matte.curves);
  // Matte film raises black floor > 15 and softens white ceiling < 245
  assert.ok(matteLuts.r[0] >= 18, `Expected matte black floor >= 18, got ${matteLuts.r[0]}`);
  assert.ok(matteLuts.r[255] <= 245, `Expected rolled white <= 245, got ${matteLuts.r[255]}`);
});

test('toneCurves — composes master curve with RGB channel curves cleanly', () => {
  const warm = TONE_CURVE_PRESETS.find((p) => p.id === 'kodak_warm')!;
  const luts = buildToneCurveLuts(warm.curves);
  assert.equal(luts.isIdentity, false);
  // Warm print boosts red midtones relative to blue midtones
  assert.ok(luts.r[128] > luts.b[128], `Expected warm red ${luts.r[128]} > blue ${luts.b[128]}`);
  // Cool shadow toe lifts blue at x=0 above red
  assert.ok(luts.b[0] > luts.r[0], `Expected blue shadow toe ${luts.b[0]} > red ${luts.r[0]}`);
});

test('toneCurves — adds, drags, and removes interior nodes while keeping endpoints anchored', () => {
  const { points: added, insertedIndex } = addToneCurvePoint(undefined, 0.4, 0.55);
  assert.equal(added.length, 3);
  assert.equal(insertedIndex, 1);
  assert.equal(added[0].x, 0);
  assert.equal(added[2].x, 1);

  const dragged = updateToneCurvePoint(added, 1, 0.5, 0.7);
  assert.equal(dragged[1].x, 0.5);
  assert.equal(dragged[1].y, 0.7);

  // Endpoint x remains locked at 0 while allowing matte lift y adjustment
  const liftedBlack = updateToneCurvePoint(dragged, 0, 0.3, 0.12);
  assert.equal(liftedBlack[0].x, 0);
  assert.equal(liftedBlack[0].y, 0.12);

  // Removing interior point restores 2-point curve; removing endpoint is ignored
  const afterRemove = removeToneCurvePoint(liftedBlack, 1);
  assert.equal(afterRemove.length, 2);
  const keepEndpoints = removeToneCurvePoint(afterRemove, 0);
  assert.equal(keepEndpoints.length, 2);
});
