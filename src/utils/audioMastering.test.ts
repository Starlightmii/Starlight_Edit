import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  AUDIO_MASTER_PRESETS,
  computeMixHeadroomAudit,
  detectActiveAudioMasterPreset,
} from './audioMastering';

test('audioMastering — defines 4 calibrated loudness/ducking presets and detects active match accurately', () => {
  assert.equal(AUDIO_MASTER_PRESETS.length, 4);

  const yt = AUDIO_MASTER_PRESETS.find((p) => p.id === 'youtube_stream')!;
  const cinema = AUDIO_MASTER_PRESETS.find((p) => p.id === 'cinema_broadcast')!;

  assert.equal(
    detectActiveAudioMasterPreset({
      targetLufs: yt.patch.targetLufs!,
      truePeakDb: yt.patch.truePeakDb!,
      sidechainDuckBgmFromDialogue: yt.patch.sidechainDuckBgmFromDialogue!,
    }),
    'youtube_stream',
  );

  assert.equal(
    detectActiveAudioMasterPreset({
      targetLufs: cinema.patch.targetLufs!,
      truePeakDb: cinema.patch.truePeakDb!,
      sidechainDuckBgmFromDialogue: cinema.patch.sidechainDuckBgmFromDialogue!,
    }),
    'cinema_broadcast',
  );

  assert.equal(
    detectActiveAudioMasterPreset({
      targetLufs: -19.5,
      truePeakDb: -1.0,
      sidechainDuckBgmFromDialogue: {
        enabled: false,
        duckDb: 0,
        attackMs: 30,
        releaseMs: 200,
      },
    }),
    null,
  );
});

test('computeMixHeadroomAudit — flags Broadcast Safe defaults and Peak Overload on hot bus + EQ boosts', () => {
  const project = createStarEditIntroProject();
  const safeAudit = computeMixHeadroomAudit(project, -9.2);
  assert.equal(safeAudit.compliance, 'safe');
  assert.equal(safeAudit.statusLabel, 'Broadcast Safe');
  assert.ok(safeAudit.headroomMarginDb > 2);

  const hotProject = structuredClone(project);
  for (const t of hotProject.tracks) {
    if (t.kind === 'audio') {
      t.gainDb = 10;
    }
  }
  hotProject.audioMaster.eq = {
    enabled: true,
    lowDb: 6,
    lowMidDb: 0,
    presenceDb: 4,
    airDb: 0,
  };
  const hotAudit = computeMixHeadroomAudit(hotProject, -0.4);
  assert.equal(hotAudit.compliance, 'overload');
  assert.equal(hotAudit.statusLabel, 'Peak Overload');
  assert.equal(hotAudit.eqMaxBoostDb, 6);
  assert.ok(hotAudit.headroomMarginDb < 0);
});

