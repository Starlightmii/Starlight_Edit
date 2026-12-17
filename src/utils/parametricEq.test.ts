import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EQ_BANDS,
  EQ_PRESETS,
  detectActiveEqPreset,
  evaluateCompositeEqDb,
  freqHzToNormX,
  isEqFlat,
  normXToFreqHz,
  normalizeMasterEq,
} from './parametricEq';

test('parametricEq — flat EQ evaluates strictly to 0 dB across the audible spectrum', () => {
  const flat = normalizeMasterEq(undefined);
  assert.equal(isEqFlat(flat), true);
  assert.equal(detectActiveEqPreset(flat), 'flat');
  for (const hz of [30, 100, 380, 1000, 2400, 10000, 18000]) {
    assert.equal(evaluateCompositeEqDb(flat, hz), 0);
  }
});

test('parametricEq — biquad response accurately reflects Voice Clarity and Cinema Sub presets', () => {
  const voice = EQ_PRESETS.find((p) => p.id === 'voice_clarity')!.eq;
  assert.equal(isEqFlat(voice), false);
  assert.equal(detectActiveEqPreset(voice), 'voice_clarity');
  // Low shelf cut at 40 Hz should be negative, presence boost at 2400 Hz should be positive
  assert.ok(evaluateCompositeEqDb(voice, 40) < -1.5);
  assert.ok(evaluateCompositeEqDb(voice, 2400) > 2.5);

  const sub = EQ_PRESETS.find((p) => p.id === 'cinema_sub')!.eq;
  assert.ok(evaluateCompositeEqDb(sub, 45) > 3.0);
  assert.ok(evaluateCompositeEqDb(sub, 14000) > 1.8);
});

test('parametricEq — bypassing EQ disables response and clamps out-of-range gains safely', () => {
  const bypassed = normalizeMasterEq({ enabled: false, lowDb: 25, airDb: -25 });
  assert.equal(bypassed.lowDb, 12);
  assert.equal(bypassed.airDb, -12);
  assert.equal(isEqFlat(bypassed), true);
  assert.equal(evaluateCompositeEqDb(bypassed, 60), 0);
});

test('parametricEq — log frequency mapping is monotonic and invertible across 20Hz..20kHz', () => {
  assert.equal(EQ_BANDS.length, 4);
  assert.ok(Math.abs(freqHzToNormX(20) - 0) < 1e-6);
  assert.ok(Math.abs(freqHzToNormX(20000) - 1) < 1e-6);
  for (const band of EQ_BANDS) {
    const x = freqHzToNormX(band.freqHz);
    const back = normXToFreqHz(x);
    assert.ok(Math.abs(back - band.freqHz) < 1, `Expected ${back} ≈ ${band.freqHz}`);
  }
});
