import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  applyTransitionToClipSafe,
  applyTransitionToTrackCuts,
  clearTransitionFromClip,
  clearTransitionsOnTrack,
  computeTransitionPreviewSeekSec,
  findTrackCutSeams,
  resolveActiveBridgeTrack,
} from './transitionOps';

test('findTrackCutSeams detects adjacent visual seams with safe max duration bounds', () => {
  const project = createStarEditIntroProject();
  const track = resolveActiveBridgeTrack(project, null);
  assert.ok(track, 'expected a default visual track');

  const seams = findTrackCutSeams(project, track.id);
  assert.ok(seams.length >= 4, 'expected multi-scene cut seams on primary shader/visual track');
  for (const seam of seams) {
    assert.ok(seam.cutSec > 0);
    assert.ok(seam.maxSafeDurationSec >= 0.15 && seam.maxSafeDurationSec <= 2.5);
  }
});

test('applyTransitionToClipSafe clamps duration safely without mutating source project', () => {
  const project = createStarEditIntroProject();
  const track = project.tracks.find((t) => t.id === 'track_bg');
  assert.ok(track && track.clips.length > 0);
  const clip = track.clips[0];
  const prevType = clip.transitionOut?.type;

  const res = applyTransitionToClipSafe(project, clip.id, 'neural_warp_tunnel', 1.4);
  assert.ok(res);
  const updatedClip = res.project.tracks.find((t) => t.id === 'track_bg')?.clips[0];
  assert.equal(updatedClip?.transitionOut?.type, 'neural_warp_tunnel');
  assert.equal(updatedClip?.transitionOut?.durationSec, 1.4);
  assert.equal(clip.transitionOut?.type, prevType);

  const cleared = clearTransitionFromClip(res.project, clip.id);
  assert.equal(cleared.tracks.find((t) => t.id === 'track_bg')?.clips[0]?.transitionOut, undefined);
});

test('applyTransitionToTrackCuts and clearTransitionsOnTrack update all seams cleanly', () => {
  const project = createStarEditIntroProject();
  const seams = findTrackCutSeams(project, 'track_bg');
  assert.ok(seams.length >= 4);

  const bridged = applyTransitionToTrackCuts(project, 'track_bg', 'aurora_eclipse_bloom', 1.1);
  assert.equal(bridged.appliedCount, seams.length);

  const updatedSeams = findTrackCutSeams(bridged.project, 'track_bg');
  assert.ok(
    updatedSeams.every(
      (s) => s.activeTransition?.type === 'aurora_eclipse_bloom' && s.activeTransition.durationSec === 1.1,
    ),
  );

  const cleared = clearTransitionsOnTrack(bridged.project, 'track_bg');
  assert.equal(cleared.clearedCount, seams.length);
  const clearedSeams = findTrackCutSeams(cleared.project, 'track_bg');
  assert.ok(clearedSeams.every((s) => s.activeTransition === null));
});

test('computeTransitionPreviewSeekSec lands cleanly inside the bridge window', () => {
  const seek = computeTransitionPreviewSeekSec(17.7, 0.8);
  assert.ok(seek >= 17.3 && seek < 17.7);
});
