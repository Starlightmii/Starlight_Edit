import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCropFrameRectPct,
  nextSocialFramingMode,
} from './socialFraming';

test('socialFraming — computes exact centered 9:16 pillarbox inside 16:9 canvas', () => {
  const rect = computeCropFrameRectPct(1920, 1080, 'reels_9_16');
  assert.ok(rect);
  assert.equal(rect.topPct, 0);
  assert.equal(rect.heightPct, 100);
  // (9/16) / (16/9) = 81/256 ≈ 31.641%
  assert.ok(Math.abs(rect.widthPct - 31.641) < 0.05);
  assert.ok(Math.abs(rect.leftPct * 2 + rect.widthPct - 100) < 0.01);
});

test('socialFraming — computes exact centered 2.39:1 cinema letterbox inside 16:9 canvas', () => {
  const rect = computeCropFrameRectPct(1920, 1080, 'cinema_239');
  assert.ok(rect);
  assert.equal(rect.leftPct, 0);
  assert.equal(rect.widthPct, 100);
  assert.ok(rect.heightPct > 74 && rect.heightPct < 75);
  assert.ok(Math.abs(rect.topPct * 2 + rect.heightPct - 100) < 0.01);
});

test('socialFraming — cycles through all framing modes cleanly', () => {
  assert.equal(nextSocialFramingMode('off'), 'reels_9_16');
  assert.equal(nextSocialFramingMode('reels_9_16'), 'feed_4_5');
  assert.equal(nextSocialFramingMode('feed_4_5'), 'square_1_1');
  assert.equal(nextSocialFramingMode('square_1_1'), 'cinema_239');
  assert.equal(nextSocialFramingMode('cinema_239'), 'off');
  assert.equal(computeCropFrameRectPct(1920, 1080, 'off'), null);
});
