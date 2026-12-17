import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPixelSample,
  computeAutoWhiteBalanceGain,
  rgbToHex,
  rgbToHsl,
} from './pixelSampler';

test('rgbToHex and rgbToHsl convert primary and warm cinema colors accurately', () => {
  assert.equal(rgbToHex(229, 169, 82), '#E5A952');
  assert.equal(rgbToHex(-10, 300, 0), '#00FF00');
  assert.deepEqual(rgbToHsl(255, 0, 0), { h: 0, s: 100, l: 50 });
  assert.deepEqual(rgbToHsl(128, 128, 128), { h: 0, s: 0, l: 50 });
});

test('buildPixelSample computes accurate Rec.709 IRE luma and broadcast exposure zones', () => {
  const mid = buildPixelSample(128, 128, 128, 960, 540);
  assert.equal(mid.hex, '#808080');
  assert.equal(mid.lumaIre, 50.2);
  assert.equal(mid.zoneLabel, 'Midtones');
  assert.equal(mid.x, 960);
  assert.equal(mid.y, 540);

  const crushed = buildPixelSample(5, 6, 8, 10, 10);
  assert.equal(crushed.zoneLabel, 'Crushed');

  const hot = buildPixelSample(250, 248, 244, 200, 120);
  assert.equal(hot.zoneLabel, 'Near Clip');
});

test('computeAutoWhiteBalanceGain neutralizes warm/cool casts while preserving zero-centered exposure', () => {
  // Warm amber cast (high R, lower B) should pull R down and boost B
  const warmResult = computeAutoWhiteBalanceGain({ r: 220, g: 180, b: 120 });
  assert.ok(warmResult, 'should produce white balance gain for bright warm sample');
  assert.ok(warmResult.r < 0, 'warm cast should reduce red gain');
  assert.ok(warmResult.b > 0, 'warm cast should increase blue gain');
  assert.ok(
    Math.abs(warmResult.r + warmResult.g + warmResult.b) <= 0.03,
    'white balance adjustment should remain luminance-neutral',
  );

  // Already neutral gray should yield near-zero gain change
  const neutralResult = computeAutoWhiteBalanceGain({ r: 160, g: 160, b: 160 });
  assert.deepEqual(neutralResult, { r: 0, g: 0, b: 0 });
});

test('computeAutoWhiteBalanceGain rejects near-black samples safely', () => {
  const tooDark = computeAutoWhiteBalanceGain({ r: 4, g: 6, b: 8 });
  assert.equal(tooDark, null);
});
