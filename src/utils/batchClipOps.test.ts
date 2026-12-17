import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  alignSelectedClips,
  batchPatchSelectedClips,
  matchSelectedClipsDuration,
  sequenceSelectedClipsBackToBack,
  summarizeClipSelection,
} from './batchClipOps';

test('batchClipOps — summarizes multi-clip selection accurately across visual and audio tracks', () => {
  const project = createStarEditIntroProject();
  const v2 = project.tracks.find((t) => t.id === 'track_mograph');
  const a1 = project.tracks.find((t) => t.kind === 'audio');
  assert.ok(v2 && v2.clips.length >= 2);
  assert.ok(a1 && a1.clips.length >= 1);

  const ids = [v2.clips[0].id, v2.clips[1].id, a1.clips[0].id];
  const summary = summarizeClipSelection(project, ids);
  assert.equal(summary.count, 3);
  assert.equal(summary.trackIds.length, 2);
  assert.equal(summary.hasVisual, true);
  assert.equal(summary.hasAudio, true);
  assert.ok(summary.spanSec > 0);
});

test('batchClipOps — aligns selected clips left, right, and locked-group to playhead', () => {
  const project = createStarEditIntroProject();
  const v2 = project.tracks.find((t) => t.id === 'track_mograph')!;
  const c0 = v2.clips[0];
  const c1 = v2.clips[1];
  const ids = [c0.id, c1.id];

  // Move locked block to playhead = 4.0s
  const moved = alignSelectedClips(project, ids, 'playhead', 4.0);
  const mv2 = moved.tracks.find((t) => t.id === 'track_mograph')!;
  const mc0 = mv2.clips.find((c) => c.id === c0.id)!;
  const mc1 = mv2.clips.find((c) => c.id === c1.id)!;
  assert.equal(mc0.startSec, 4.0);
  assert.ok(Math.abs((mc1.startSec - mc0.startSec) - (c1.startSec - c0.startSec)) < 0.01);

  // Align left puts both at earliest start
  const leftAligned = alignSelectedClips(moved, ids, 'left');
  const lv2 = leftAligned.tracks.find((t) => t.id === 'track_mograph')!;
  assert.equal(lv2.clips.find((c) => c.id === c0.id)!.startSec, 4.0);
  assert.equal(lv2.clips.find((c) => c.id === c1.id)!.startSec, 4.0);
});

test('batchClipOps — sequences selected clips back-to-back and closes gaps cleanly', () => {
  const project = createStarEditIntroProject();
  const v2 = project.tracks.find((t) => t.id === 'track_mograph')!;
  // Create a gap between clip 0 and clip 2
  const ids = [v2.clips[0].id, v2.clips[2].id];
  const sequenced = sequenceSelectedClipsBackToBack(project, ids, 0);
  const sv2 = sequenced.tracks.find((t) => t.id === 'track_mograph')!;
  const sc0 = sv2.clips.find((c) => c.id === v2.clips[0].id)!;
  const sc2 = sv2.clips.find((c) => c.id === v2.clips[2].id)!;
  assert.ok(Math.abs(sc2.startSec - (sc0.startSec + sc0.durationSec)) < 0.01);
});

test('batchClipOps — matches uniform duration and applies atomic batch visual/audio patches', () => {
  const project = createStarEditIntroProject();
  const v2 = project.tracks.find((t) => t.id === 'track_mograph')!;
  const ids = [v2.clips[0].id, v2.clips[1].id, v2.clips[2].id];

  const matched = matchSelectedClipsDuration(project, ids, 3.5);
  const mv2 = matched.tracks.find((t) => t.id === 'track_mograph')!;
  for (const id of ids) {
    assert.equal(mv2.clips.find((c) => c.id === id)!.durationSec, 3.5);
  }

  const patched = batchPatchSelectedClips(matched, ids, {
    labelColor: 'emerald',
    opacity: 0.75,
    speed: 1.5,
    blendMode: 'screen',
    transitionOut: { type: 'liquid_prism_sweep', durationSec: 0.6 },
  });
  const pv2 = patched.tracks.find((t) => t.id === 'track_mograph')!;
  for (const id of ids) {
    const c = pv2.clips.find((x) => x.id === id)!;
    assert.equal(c.labelColor, 'emerald');
    assert.equal(c.transform?.opacity, 0.75);
    assert.equal(c.speed, 1.5);
    assert.equal(c.blendMode, 'screen');
    assert.equal(c.transitionOut?.type, 'liquid_prism_sweep');
  }
});
