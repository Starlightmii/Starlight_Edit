import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import { applyPreflightAutoFixes, runProjectPreflight } from './projectPreflight';

test('runProjectPreflight reports Ready score on healthy default StarEdit intro sequence', () => {
  const project = createStarEditIntroProject();
  const report = runProjectPreflight(project);

  assert.equal(report.errorCount, 0);
  assert.equal(report.score, 100);
  assert.equal(report.grade, 'Ready');
  assert.equal(report.fixableCount, 0);
  assert.ok(report.checks.length >= 6);
});

test('runProjectPreflight detects odd dimensions, primary gaps, unsafe peak ceiling, and disabled sidechain', () => {
  const project = structuredClone(createStarEditIntroProject());
  project.project.width = 1921;
  project.audioMaster.truePeakDb = 0.0;
  project.audioMaster.sidechainDuckBgmFromDialogue.enabled = false;

  // Introduce a visual gap on primary track_bg
  const bgTrack = project.tracks.find((t) => t.id === 'track_bg');
  assert.ok(bgTrack && bgTrack.clips.length >= 2);
  bgTrack.clips[1].startSec += 1.25;

  const report = runProjectPreflight(project);
  assert.equal(report.grade, 'Blocked');
  assert.ok(report.errorCount >= 3);
  assert.ok(report.warnCount >= 1);
  assert.equal(report.fixableCount, 4);
  assert.ok(report.score < 50);

  const gapCheck = report.checks.find((c) => c.id === 'timeline_continuity');
  assert.equal(gapCheck?.severity, 'error');
  assert.equal(gapCheck?.autoFixable, true);
  assert.equal(typeof gapCheck?.seekTimeSec, 'number');
});

test('applyPreflightAutoFixes heals all safe issues and restores 100% Ready score', () => {
  const project = structuredClone(createStarEditIntroProject());
  project.project.width = 1281;
  project.audioMaster.truePeakDb = -0.2;
  project.audioMaster.targetLufs = -6;
  project.audioMaster.sidechainDuckBgmFromDialogue.enabled = false;

  const bgTrack = project.tracks.find((t) => t.id === 'track_bg');
  assert.ok(bgTrack && bgTrack.clips.length >= 2);
  bgTrack.clips[1].startSec += 0.8;

  const before = runProjectPreflight(project);
  assert.equal(before.grade, 'Blocked');
  assert.ok(before.fixableCount >= 3);

  const fixResult = applyPreflightAutoFixes(project);
  assert.ok(fixResult.fixedCount >= 4);
  assert.equal(fixResult.project.project.width % 2, 0);
  assert.ok(fixResult.project.audioMaster.truePeakDb <= -1.0);
  assert.equal(fixResult.project.audioMaster.sidechainDuckBgmFromDialogue.enabled, true);

  const after = runProjectPreflight(fixResult.project);
  assert.equal(after.errorCount, 0);
  assert.equal(after.score, 100);
  assert.equal(after.grade, 'Ready');
  assert.equal(after.fixableCount, 0);
});

test('runProjectPreflight flags muted tracks and disabled clips as non-destructive warnings', () => {
  const project = structuredClone(createStarEditIntroProject());
  const firstTrack = project.tracks[0];
  firstTrack.muted = true;
  if (firstTrack.clips[0]) {
    firstTrack.clips[0].disabled = true;
  }

  const report = runProjectPreflight(project);
  const mutedCheck = report.checks.find((c) => c.id === 'muted_or_disabled');
  assert.equal(mutedCheck?.severity, 'warn');
  assert.equal(mutedCheck?.autoFixable, false);
  assert.equal(typeof mutedCheck?.seekTimeSec, 'number');
  assert.equal(report.grade, 'Review');
});
