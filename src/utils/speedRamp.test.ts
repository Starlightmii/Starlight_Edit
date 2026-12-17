import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEED_RAMP_PRESETS,
  addSpeedRampNode,
  evaluateSpeedAtNormPos,
  getSpeedRampPreset,
  integrateSpeedRampTime,
  normalizeSpeedRamp,
  removeSpeedRampNode,
  summarizeSpeedRamp,
  updateSpeedRampNode,
} from './speedRamp';

test('speedRamp — provides 6 distinct presets with anchored endpoints and valid speeds', () => {
  assert.equal(SPEED_RAMP_PRESETS.length, 6);
  for (const preset of SPEED_RAMP_PRESETS) {
    const norm = normalizeSpeedRamp(preset.points);
    assert.equal(norm[0].pos, 0);
    assert.equal(norm[norm.length - 1].pos, 1);
    for (const pt of norm) {
      assert.ok(pt.speed >= 0.1 && pt.speed <= 4.0);
    }
  }
});

test('speedRamp — evaluates smooth cosine-interpolated instantaneous speed accurately', () => {
  const hero = getSpeedRampPreset('hero_slowmo');
  const startSpeed = evaluateSpeedAtNormPos(hero, 0, 1.0);
  const midSpeed = evaluateSpeedAtNormPos(hero, 0.5, 1.0);
  const endSpeed = evaluateSpeedAtNormPos(hero, 1.0, 1.0);

  assert.equal(startSpeed, 2.4);
  assert.ok(midSpeed >= 0.28 && midSpeed <= 0.35, `Expected slow-mo middle, got ${midSpeed}`);
  assert.equal(endSpeed, 1.8);
});

test('speedRamp — integrates monotonic remapped clip time and respects reverse playback', () => {
  const burst = getSpeedRampPreset('montage_burst');
  const dur = 6.0;
  let prev = -1;
  for (let i = 0; i <= 12; i++) {
    const raw = (i / 12) * dur;
    const res = integrateSpeedRampTime(burst, raw, dur, 1.0, false);
    assert.ok(res.remappedLocalSec >= prev, `Expected monotonic time at t=${raw}`);
    prev = res.remappedLocalSec;
  }

  const endForward = integrateSpeedRampTime(burst, dur, dur, 1.0, false);
  assert.ok(endForward.totalRemappedSec > dur, 'Montage burst should traverse more source time than 1x');

  const startRev = integrateSpeedRampTime(burst, 0, dur, 1.0, true);
  const endRev = integrateSpeedRampTime(burst, dur, dur, 1.0, true);
  assert.ok(Math.abs(startRev.remappedLocalSec - endForward.totalRemappedSec) < 0.01);
  assert.equal(endRev.remappedLocalSec, 0);
});

test('speedRamp — updates, adds, and removes nodes while keeping endpoints anchored', () => {
  let ramp = normalizeSpeedRamp(undefined);
  assert.equal(ramp.length, 2);

  ramp = addSpeedRampNode(ramp, 0.5, 2.5);
  assert.equal(ramp.length, 3);
  assert.equal(ramp[1].pos, 0.5);
  assert.equal(ramp[1].speed, 2.5);

  // Endpoint 0 must remain anchored at pos=0 even if dragged rightward
  ramp = updateSpeedRampNode(ramp, 0, 0.4, 0.4);
  assert.equal(ramp[0].pos, 0);
  assert.equal(ramp[0].speed, 0.4);

  // Interior node cannot cross neighbor endpoints
  ramp = updateSpeedRampNode(ramp, 1, 0.99, 3.6);
  assert.ok(ramp[1].pos < 1 && ramp[1].pos >= 0.95);
  assert.equal(ramp[1].speed, 3.6);

  // Removing interior node restores 2-node ramp; removing endpoints is ignored
  ramp = removeSpeedRampNode(ramp, 1);
  assert.equal(ramp.length, 2);
  ramp = removeSpeedRampNode(ramp, 0);
  assert.equal(ramp.length, 2);
});

test('speedRamp — summarizes active vs flat speed ramps cleanly for timeline badges', () => {
  const flat = summarizeSpeedRamp(undefined, 1.0);
  assert.equal(flat.active, false);
  assert.equal(flat.badgeLabel, null);

  const hero = summarizeSpeedRamp(getSpeedRampPreset('hero_slowmo'), 1.0);
  assert.equal(hero.active, true);
  assert.equal(hero.badgeLabel, '0.3–2.4×');
});
