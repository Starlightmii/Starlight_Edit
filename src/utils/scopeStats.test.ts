import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeFrameExposure,
  EXPOSURE_LEGEND_BANDS,
  mapIreToFalseColorRgba,
  nextExposureAssistMode,
  renderExposureAssistRgba,
} from './scopeStats';

test('scopeStats — detects safe mid-gray, dark/crushed, and clipped broadcast frames accurately', () => {
  // Mid-gray frame (~50 IRE)
  const midGray = new Uint8ClampedArray([128, 128, 128, 255, 128, 128, 128, 255]);
  const midStats = analyzeFrameExposure(midGray);
  assert.ok(midStats.avgIre > 49 && midStats.avgIre < 51);
  assert.equal(midStats.clippedPct, 0);
  assert.equal(midStats.crushedPct, 0);
  assert.equal(midStats.status, 'safe');

  // Clipped pure white frame (100 IRE)
  const clipped = new Uint8ClampedArray([255, 255, 255, 255, 255, 255, 255, 255]);
  const clipStats = analyzeFrameExposure(clipped);
  assert.equal(clipStats.avgIre, 100);
  assert.equal(clipStats.clippedPct, 100);
  assert.equal(clipStats.status, 'clipped');

  // Deep crushed black frame (0 IRE)
  const dark = new Uint8ClampedArray([2, 2, 2, 255, 4, 4, 4, 255]);
  const darkStats = analyzeFrameExposure(dark);
  assert.equal(darkStats.crushedPct, 100);
  assert.equal(darkStats.status, 'dark');

  // Dark cinema title frame with ~1% crisp white typography (must NOT trigger false CLIP alarm)
  const titleOverDark = new Uint8ClampedArray(100 * 4);
  for (let i = 0; i < 100; i++) {
    const v = i === 0 ? 255 : 28;
    titleOverDark[i * 4] = v;
    titleOverDark[i * 4 + 1] = v;
    titleOverDark[i * 4 + 2] = v;
    titleOverDark[i * 4 + 3] = 255;
  }
  const titleStats = analyzeFrameExposure(titleOverDark);
  assert.equal(titleStats.clippedPct, 1);
  assert.equal(titleStats.status, 'safe');

  // Over-bright daylight frame with hot highlights
  const hotFrame = new Uint8ClampedArray([242, 242, 242, 255, 195, 195, 195, 255]);
  const hotStats = analyzeFrameExposure(hotFrame);
  assert.equal(hotStats.status, 'hot');
});

test('scopeStats — maps broadcast False Color IRE bands and cycles exposure assist cleanly', () => {
  assert.equal(EXPOSURE_LEGEND_BANDS.length, 7);
  assert.equal(nextExposureAssistMode('off'), 'zebra');
  assert.equal(nextExposureAssistMode('zebra'), 'false-color');
  assert.equal(nextExposureAssistMode('false-color'), 'off');

  assert.deepEqual(mapIreToFalseColorRgba(2), [124, 58, 237, 220]);
  assert.deepEqual(mapIreToFalseColorRgba(45), [16, 185, 129, 220]);
  assert.deepEqual(mapIreToFalseColorRgba(62), [244, 114, 182, 220]);
  assert.deepEqual(mapIreToFalseColorRgba(96), [239, 68, 68, 220]);
});

test('scopeStats — renderExposureAssistRgba leaves safe pixels transparent in zebra mode and colors all pixels in false-color', () => {
  // 4x1 strip: crushed (0), midgray (128), skin (165), clipped (250)
  const strip = new Uint8ClampedArray([
    2, 2, 2, 255,
    128, 128, 128, 255,
    165, 165, 165, 255,
    250, 250, 250, 255,
  ]);

  const zebra = renderExposureAssistRgba(strip, 4, 1, 'zebra', 90, 3);
  assert.ok(zebra[3] > 0, 'Crushed pixel on even stripe should receive crush tint');
  assert.equal(zebra[7], 0, 'Safe midgray pixel stays transparent in zebra mode');
  assert.equal(zebra[11], 0, 'Safe skin pixel stays transparent in zebra mode');
  assert.ok(zebra[15] > 0, 'Clipped highlight pixel receives zebra warning');

  const fc = renderExposureAssistRgba(strip, 4, 1, 'false-color');
  assert.equal(fc[3], 218);
  assert.equal(fc[4], 16); // midgray emerald G=185, R=16
  assert.equal(fc[5], 185);
  assert.equal(fc[12], 239); // clipped red R=239
});
