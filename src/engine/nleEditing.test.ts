import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFreezeFrameClip,
  computeCanvasTransformDrag,
  computeFitTimelineZoom,
  computeMagneticSnap,
  computeShuttleRate,
} from './nleEditing';
import { createNeurostarDemoProject } from '../presets/neurostarDemo';

test('computeMagneticSnap locks to playhead, clip edges, and markers within threshold', () => {
  const project = createNeurostarDemoProject();
  project.project.markers = [{ id: 'mk_1', timeSec: 7.5, label: 'Drop', color: '#38BDF8' }];

  // Snap to playhead at 3.12s (clear of beat markers)
  const playheadSnap = computeMagneticSnap(3.16, project, {
    playheadSec: 3.12,
    thresholdSec: 0.15,
    snapEnabled: true,
  });
  assert.equal(playheadSnap.snappedSec, 3.12);
  assert.equal(playheadSnap.snapGuideSec, 3.12);
  assert.equal(playheadSnap.source, 'playhead');

  // Snap to clip edge at 5.0s
  const edgeSnap = computeMagneticSnap(5.08, project, {
    excludeClipId: 'bg_02',
    playheadSec: 0.4,
    thresholdSec: 0.15,
    snapEnabled: true,
  });
  assert.equal(edgeSnap.snappedSec, 5.0);
  assert.equal(edgeSnap.source, 'clip_edge');

  // Snap to marker at 7.5s
  const markerSnap = computeMagneticSnap(7.44, project, {
    playheadSec: 0.4,
    thresholdSec: 0.15,
    snapEnabled: true,
  });
  assert.equal(markerSnap.snappedSec, 7.5);
  assert.equal(markerSnap.source, 'marker');

  // Snap disabled returns raw value with null guide
  const noSnap = computeMagneticSnap(3.26, project, {
    playheadSec: 3.2,
    thresholdSec: 0.15,
    snapEnabled: false,
  });
  assert.equal(noSnap.snappedSec, 3.26);
  assert.equal(noSnap.snapGuideSec, null);
});

test('computeShuttleRate follows Premiere Pro J / K / L shuttle speed progression', () => {
  let state = computeShuttleRate(1, false, 'l');
  assert.deepEqual(state, { isPlaying: true, playbackRate: 1 });

  state = computeShuttleRate(state.playbackRate, state.isPlaying, 'l');
  assert.deepEqual(state, { isPlaying: true, playbackRate: 2 });

  state = computeShuttleRate(state.playbackRate, state.isPlaying, 'l');
  assert.deepEqual(state, { isPlaying: true, playbackRate: 4 });

  // K immediately pauses and resets rate
  state = computeShuttleRate(state.playbackRate, state.isPlaying, 'k');
  assert.deepEqual(state, { isPlaying: false, playbackRate: 1 });

  // J shuttles backwards -1x -> -2x -> -4x
  state = computeShuttleRate(state.playbackRate, state.isPlaying, 'j');
  assert.deepEqual(state, { isPlaying: true, playbackRate: -1 });

  state = computeShuttleRate(state.playbackRate, state.isPlaying, 'j');
  assert.deepEqual(state, { isPlaying: true, playbackRate: -2 });

  state = computeShuttleRate(state.playbackRate, state.isPlaying, 'j');
  assert.deepEqual(state, { isPlaying: true, playbackRate: -4 });
});

test('computeCanvasTransformDrag converts display pixels to project coords with center snap, scale, and rotate', () => {
  const orig = { x: 100, y: 50, scale: 1, rotationDeg: 0, opacity: 1 };

  // Move to center triggers magnetic center snap
  const movedCenter = computeCanvasTransformDrag(orig, {
    mode: 'move',
    deltaClientX: -48, // -48 * (1920/960) = -96 -> 100 - 96 = 4 (within 18px center snap -> 0)
    deltaClientY: -24, // -24 * (1080/540) = -48 -> 50 - 48 = 2 (within 18px -> 0)
    displayWidth: 960,
    displayHeight: 540,
    projectWidth: 1920,
    projectHeight: 1080,
    snapToCenter: true,
  });
  assert.equal(movedCenter.transform.x, 0);
  assert.equal(movedCenter.transform.y, 0);
  assert.equal(movedCenter.snapCenterX, true);
  assert.equal(movedCenter.snapCenterY, true);

  // Corner SE drag scales up cleanly
  const scaled = computeCanvasTransformDrag(orig, {
    mode: 'scale',
    corner: 'se',
    deltaClientX: 100,
    deltaClientY: 100,
    displayWidth: 800,
    displayHeight: 450,
    projectWidth: 1920,
    projectHeight: 1080,
  });
  assert.ok(scaled.transform.scale > 1.2);

  // Rotate directly right of center -> 90 degrees
  const rotated = computeCanvasTransformDrag(orig, {
    mode: 'rotate',
    deltaClientX: 0,
    deltaClientY: 0,
    displayWidth: 800,
    displayHeight: 450,
    projectWidth: 1920,
    projectHeight: 1080,
    centerClientX: 400,
    centerClientY: 300,
    pointerClientX: 500,
    pointerClientY: 300,
  });
  assert.equal(rotated.transform.rotationDeg, 90);
});

test('buildFreezeFrameClip and computeFitTimelineZoom produce valid NLE values', () => {
  const project = createNeurostarDemoProject();
  const hero = project.tracks[2].clips[0];
  const frozen = buildFreezeFrameClip(hero, 2.5, 2.0);

  assert.equal(frozen.startSec, 2.5);
  assert.equal(frozen.durationSec, 2.0);
  assert.ok(frozen.name?.includes('[Freeze]'));
  assert.notEqual(frozen.id, hero.id);

  const zoom = computeFitTimelineZoom(35, 960);
  assert.ok(zoom >= 16 && zoom <= 180);
});
