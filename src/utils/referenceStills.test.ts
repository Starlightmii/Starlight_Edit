import test from 'node:test';
import assert from 'node:assert/strict';
import type { MasterGrade } from '../schema/projectSchema';
import {
  addReferenceStill,
  buildWipeClipPath,
  cloneMasterGrade,
  createReferenceStill,
  removeReferenceStill,
  renameReferenceStill,
  summarizeGradeDelta,
} from './referenceStills';

const BASE_GRADE: MasterGrade = {
  lutAssetId: 'builtin_teal_orange',
  exposure: 0.15,
  contrast: 1.18,
  saturation: 1.12,
  vignette: 0.24,
  lift: { r: -0.04, g: 0, b: 0.06 },
  gamma: { r: 0.01, g: 0.01, b: -0.02 },
  gain: { r: 0.08, g: 0.03, b: -0.05 },
  curves: {
    master: [
      { x: 0, y: 0 },
      { x: 0.5, y: 0.55 },
      { x: 1, y: 1 },
    ],
  },
};

test('cloneMasterGrade deep-clones wheels and curves cleanly without shared references', () => {
  const cloned = cloneMasterGrade(BASE_GRADE);
  cloned.lift.r = 0.5;
  cloned.curves!.master![1].y = 0.9;
  assert.equal(BASE_GRADE.lift.r, -0.04);
  assert.equal(BASE_GRADE.curves!.master![1].y, 0.55);
});

test('createReferenceStill formats timecode, auto-numbers labels, and addReferenceStill caps gallery size', () => {
  const s1 = createReferenceStill({
    timeSec: 12.5,
    fps: 30,
    dataUrl: 'data:image/jpeg;base64,AAA',
    grade: BASE_GRADE,
    existingCount: 0,
    now: 1000,
  });
  assert.equal(s1.label, 'Still 01');
  assert.equal(s1.timecode, '00:12:15');

  const s2 = createReferenceStill({
    label: 'Hero Lens',
    timeSec: 25.0,
    fps: 30,
    dataUrl: 'data:image/jpeg;base64,BBB',
    grade: BASE_GRADE,
    existingCount: 1,
    now: 2000,
  });
  let list = addReferenceStill([], s1, 2);
  list = addReferenceStill(list, s2, 2);
  assert.equal(list.length, 2);
  assert.equal(list[0].label, 'Hero Lens');

  const renamed = renameReferenceStill(list, s1.id, 'Scene 01 Match');
  assert.equal(renamed[1].label, 'Scene 01 Match');

  const removed = removeReferenceStill(renamed, s2.id);
  assert.equal(removed.length, 1);
  assert.equal(removed[0].id, s1.id);
});

test('buildWipeClipPath produces vertical, horizontal, and difference clip paths with safe bounds', () => {
  assert.equal(buildWipeClipPath('vertical', 50), 'inset(0 50% 0 0)');
  assert.equal(buildWipeClipPath('vertical', 0), 'inset(0 96% 0 0)');
  assert.equal(buildWipeClipPath('horizontal', 40), 'inset(0 0 60% 0)');
  assert.equal(buildWipeClipPath('difference', 25), 'inset(0 0 0 0)');
});

test('summarizeGradeDelta detects exact grade match vs differing color parameters', () => {
  const exact = summarizeGradeDelta(BASE_GRADE, cloneMasterGrade(BASE_GRADE));
  assert.equal(exact.isMatch, true);
  assert.equal(exact.label, 'Grade Match');

  const shifted = cloneMasterGrade(BASE_GRADE);
  shifted.lutAssetId = null;
  shifted.contrast = 1.0;
  shifted.saturation = 0.85;
  const diff = summarizeGradeDelta(BASE_GRADE, shifted);
  assert.equal(diff.isMatch, false);
  assert.equal(diff.label, 'Δ LUT · Con · Sat');
});
