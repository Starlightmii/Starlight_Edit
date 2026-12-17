import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  clearGeneratedBeatMarkers,
  computeBeatGridTimes,
  computeTapTempoBpm,
  generateBeatMarkers,
  quantizeTrackClipsToBeats,
  sliceClipToBeatGrid,
} from './beatSyncOps';

test('computeBeatGridTimes calculates exact bar intervals at 120 BPM', () => {
  // At 120 BPM, 1 beat = 0.5s, 1 bar (4 beats) = 2.0s
  const bars = computeBeatGridTimes(120, 8, 4, 0);
  assert.deepEqual(bars, [0, 2, 4, 6, 8]);

  const ranged = computeBeatGridTimes(120, 10, 2, 0, 3, 6);
  assert.deepEqual(ranged, [3, 4, 5, 6]);
});

test('computeTapTempoBpm computes accurate tempo from taps and ignores stale pauses', () => {
  // 500ms apart = 120 BPM
  assert.equal(computeTapTempoBpm([1000, 1500, 2000, 2500]), 120);
  // Stale gap of 4000ms is ignored; remaining taps are 400ms apart = 150 BPM
  assert.equal(computeTapTempoBpm([1000, 5000, 5400, 5800]), 150);
  assert.equal(computeTapTempoBpm([1000]), null);
});

test('sliceClipToBeatGrid splits a clip cleanly on interior bar boundaries with unique IDs', () => {
  const project = structuredClone(createStarEditIntroProject());
  // Clip hero_title starts at 0, duration 8.5s; at 120 BPM, 1 bar = 2.0s -> cuts at 2, 4, 6, 8 -> 5 slices
  const targetTrack = project.tracks.find((t) => t.id === 'track_mograph');
  assert.ok(targetTrack && targetTrack.clips.length > 0);
  const firstClip = targetTrack.clips[0];
  const origCount = targetTrack.clips.length;

  const res = sliceClipToBeatGrid(project, firstClip.id, { bpm: 120, division: 4 });
  assert.equal(res.createdSlices, 5);
  const updatedTrack = res.project.tracks.find((t) => t.id === 'track_mograph')!;
  assert.equal(updatedTrack.clips.length, origCount + 4);
  assert.equal(updatedTrack.clips[0].startSec, 0);
  assert.equal(updatedTrack.clips[0].durationSec, 2);
  assert.equal(updatedTrack.clips[1].startSec, 2);
  assert.equal(updatedTrack.clips[4].startSec, 8);
  assert.equal(updatedTrack.clips[4].durationSec, 0.5);
});

test('quantizeTrackClipsToBeats snaps track clip starts & durations onto beat grid without overlap', () => {
  const project = structuredClone(createStarEditIntroProject());
  const track = project.tracks.find((t) => t.id === 'track_bg')!;
  track.clips[0].durationSec = 3.73;
  track.clips[1].startSec = 3.73;

  const res = quantizeTrackClipsToBeats(project, 'track_bg', { bpm: 120, division: 4, closeGaps: true });
  assert.ok(res.adjustedCount >= 1);
  const updated = res.project.tracks.find((t) => t.id === 'track_bg')!;
  // First clip should snap end to 4.0s (2 bars at 120 BPM)
  assert.equal(updated.clips[0].durationSec, 4);
  assert.equal(updated.clips[1].startSec, 4);
});

test('generateBeatMarkers and clearGeneratedBeatMarkers preserve existing editorial chapter markers', () => {
  const project = createStarEditIntroProject();
  const initialMarkerCount = project.project.markers?.length ?? 0;
  assert.ok(initialMarkerCount >= 7);

  const gen = generateBeatMarkers(project, { bpm: 124, division: 8, rangeStartSec: 0, rangeEndSec: 16 });
  assert.ok(gen.addedCount >= 4);
  assert.equal(gen.project.project.markers?.length, initialMarkerCount + gen.addedCount);

  const cleared = clearGeneratedBeatMarkers(gen.project);
  assert.equal(cleared.removedCount, gen.addedCount);
  assert.equal(cleared.project.project.markers?.length, initialMarkerCount);
});
