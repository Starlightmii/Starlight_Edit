import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  deleteCaptionCue,
  extractTimelineCaptionCues,
  findAndReplaceCaptionText,
  mergeCaptionCueWithNext,
  nudgeCaptionCueTiming,
  shiftAllCaptions,
  splitCaptionCue,
  updateCaptionCueText,
} from './captionCueOps';

test('extractTimelineCaptionCues lists all project caption clips chronologically with CPS telemetry', () => {
  const project = createStarEditIntroProject();
  const cues = extractTimelineCaptionCues(project);
  assert.ok(cues.length >= 5, 'intro project should include timed captions');
  assert.equal(cues[0].index, 1);
  assert.ok(cues[0].text.includes('Welcome to StarEdit Studio'), 'should extract real spoken subtitle text');
  assert.ok(!cues[0].text.startsWith('SUB ·'), 'should never fall back to clip label when props.text exists');
  assert.ok(cues[0].charsPerSec > 5);
  for (let i = 1; i < cues.length; i++) {
    assert.ok(cues[i].startSec >= cues[i - 1].startSec);
  }
});

test('splitCaptionCue splits a cue at word midpoint and mergeCaptionCueWithNext rejoins cleanly', () => {
  const project = createStarEditIntroProject();
  const before = extractTimelineCaptionCues(project);
  const first = before[0];

  const splitRes = splitCaptionCue(project, first.clipId, 't1');
  assert.equal(splitRes.didSplit, true);
  assert.ok(splitRes.secondClipId);

  const afterSplit = extractTimelineCaptionCues(splitRes.project);
  assert.equal(afterSplit.length, before.length + 1);
  assert.equal(`${afterSplit[0].text} ${afterSplit[1].text}`, first.text);
  assert.equal(
    Number((afterSplit[0].durationSec + afterSplit[1].durationSec).toFixed(2)),
    Number(first.durationSec.toFixed(2)),
  );

  // Merge them back together
  const mergeRes = mergeCaptionCueWithNext(splitRes.project, afterSplit[0].clipId);
  assert.equal(mergeRes.merged, true);
  const afterMerge = extractTimelineCaptionCues(mergeRes.project);
  assert.equal(afterMerge.length, before.length);
  assert.equal(afterMerge[0].text, first.text);
});

test('findAndReplaceCaptionText updates matching cues across timeline and syncs clip labels', () => {
  const project = createStarEditIntroProject();
  const res = findAndReplaceCaptionText(project, 'StarEdit', 'StarEdit Pro');
  assert.ok(res.matchCount >= 1);
  assert.ok(res.clipsUpdated >= 1);

  const afterCues = extractTimelineCaptionCues(res.project);
  assert.ok(afterCues.some((c) => c.text.includes('StarEdit Pro')));
});

test('updateCaptionCueText, nudgeCaptionCueTiming, shiftAllCaptions, and deleteCaptionCue operate immutably', () => {
  const project = createStarEditIntroProject();
  const cues = extractTimelineCaptionCues(project);
  const first = cues[0];

  const edited = updateCaptionCueText(project, first.clipId, 'Opening cinema title line');
  assert.equal(extractTimelineCaptionCues(edited)[0].text, 'Opening cinema title line');

  const nudged = nudgeCaptionCueTiming(edited, first.clipId, 0.5);
  assert.equal(
    extractTimelineCaptionCues(nudged)[0].startSec,
    Number((first.startSec + 0.5).toFixed(3)),
  );

  const shifted = shiftAllCaptions(project, 0.2);
  assert.equal(
    extractTimelineCaptionCues(shifted)[1].startSec,
    Number((cues[1].startSec + 0.2).toFixed(3)),
  );

  const deleted = deleteCaptionCue(project, first.clipId);
  assert.equal(extractTimelineCaptionCues(deleted).length, cues.length - 1);
});
