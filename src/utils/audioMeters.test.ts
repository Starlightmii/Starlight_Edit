import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import { computeAudioBusStates, computeStereoMeterLevels } from './audioMeters';

test('audioMeters — returns silence when paused or master muted', () => {
  const project = createStarEditIntroProject();

  const paused = computeStereoMeterLevels(project, 2.5, false, false);
  assert.equal(paused.leftNorm, 0);
  assert.equal(paused.rightNorm, 0);
  assert.equal(paused.activeVoices, 0);
  assert.equal(paused.isDucking, false);

  const muted = computeStereoMeterLevels(project, 2.5, true, true);
  assert.equal(muted.leftNorm, 0);
  assert.equal(muted.rightNorm, 0);
  assert.equal(muted.activeVoices, 0);
});

test('audioMeters — reads configured sidechain duckDb and respects sidechain disable', () => {
  const project = createStarEditIntroProject();

  // At t=2.0s both BGM and VO dialogue are active -> sidechain ducking uses project duckDb (-8.0 dB)
  const duringVo = computeStereoMeterLevels(project, 2.0, true, false);
  assert.ok(duringVo.leftNorm > 0.35, `Expected live left channel energy, got ${duringVo.leftNorm}`);
  assert.ok(duringVo.rightNorm > 0.35, `Expected live right channel energy, got ${duringVo.rightNorm}`);
  assert.ok(duringVo.activeVoices >= 2);
  assert.equal(duringVo.isDucking, true);
  assert.equal(duringVo.duckDb, -8.0);
  assert.ok(duringVo.peakDb > -30 && duringVo.peakDb <= 0);

  // Disabling sidechain stops ducking immediately
  const noDuck = structuredClone(project);
  noDuck.audioMaster.sidechainDuckBgmFromDialogue.enabled = false;
  const unDucked = computeStereoMeterLevels(noDuck, 2.0, true, false);
  assert.equal(unDucked.isDucking, false);
  assert.equal(unDucked.duckDb, 0);
});

test('computeAudioBusStates — isolates soloed tracks and attenuates un-soloed buses to silent floor', () => {
  const project = createStarEditIntroProject();

  const normal = computeAudioBusStates(project, 2.0, true, false);
  assert.equal(normal.hasSolo, false);
  assert.equal(normal.duckingActive, true);
  const bgmNormal = normal.buses.find((b) => b.bus === 'bgm')!;
  assert.equal(bgmNormal.status, 'ducked');
  assert.equal(bgmNormal.isDucked, true);
  assert.ok(bgmNormal.meterPct > 20);

  // Solo only the dialogue bus
  const soloProject = structuredClone(project);
  for (const t of soloProject.tracks) {
    if (t.kind === 'audio' && t.bus === 'dialogue') {
      t.solo = true;
    }
  }
  const soloed = computeAudioBusStates(soloProject, 2.0, true, false);
  assert.equal(soloed.hasSolo, true);
  assert.equal(soloed.soloCount, 1);
  assert.equal(soloed.duckingActive, false);

  const voSolo = soloed.buses.find((b) => b.bus === 'dialogue')!;
  const bgmSuppressed = soloed.buses.find((b) => b.bus === 'bgm')!;
  assert.equal(voSolo.status, 'soloed');
  assert.equal(voSolo.audible, true);
  assert.ok(voSolo.meterPct > 20);

  assert.equal(bgmSuppressed.suppressedBySolo, true);
  assert.equal(bgmSuppressed.audible, false);
  assert.equal(bgmSuppressed.status, 'solo-dim');
  assert.equal(bgmSuppressed.levelDb, -48);
  assert.equal(bgmSuppressed.meterPct, 3);
});

