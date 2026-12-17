import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENE3D_PRESETS } from '../engine/scene3d';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  CAMERA_RIG_PRESETS,
  buildScene3DClipPlacement,
  findActiveScene3DClipAtTime,
  resolveScene3DCamera,
  swapActiveScene3DClipPreset,
} from './scene3dPresetOps';

test('resolveScene3DCamera clamps out-of-range camera rig coordinates safely', () => {
  const clamped = resolveScene3DCamera({
    distance: 40,
    orbitSpeed: -10,
    elevation: 5,
    fovDeg: 140,
  });
  assert.deepEqual(clamped, {
    distance: 14,
    orbitSpeed: -2.5,
    elevation: 1.2,
    fovDeg: 95,
  });

  const macro = CAMERA_RIG_PRESETS.find((r) => r.id === 'macro');
  assert.ok(macro);
  assert.deepEqual(resolveScene3DCamera(macro), {
    distance: 3.4,
    orbitSpeed: 0.28,
    elevation: 0.12,
    fovDeg: 38,
  });
});

test('buildScene3DClipPlacement inserts 3D clip with camera rig without mutating source project', () => {
  const project = createStarEditIntroProject();
  const trackBefore = project.tracks.find((t) => t.id === 'track_3d');
  assert.ok(trackBefore);
  const countBefore = trackBefore.clips.length;

  const gyro = SCENE3D_PRESETS.find((p) => p.id === 'extruded_title_3d');
  assert.ok(gyro);

  const placed = buildScene3DClipPlacement(project, gyro, {
    durationSec: 6,
    mode: 'playhead',
    atTimeSec: 3.2,
    blendMode: 'add',
    camera: { distance: 3.4, orbitSpeed: 1.15, elevation: 0.12, fovDeg: 38 },
    idSuffix: '3dtest',
  });

  assert.ok(placed);
  assert.equal(placed.trackId, 'track_3d');
  assert.equal(placed.startSec, 3.2);
  assert.equal(placed.durationSec, 6);

  // Original project unchanged
  assert.equal(project.tracks.find((t) => t.id === 'track_3d')?.clips.length, countBefore);

  const inserted = placed.project.tracks
    .find((t) => t.id === 'track_3d')
    ?.clips.find((c) => c.id === placed.clipId);

  assert.ok(inserted);
  assert.equal(inserted.scene3dPreset, 'extruded_title_3d');
  assert.equal(inserted.blendMode, 'add');
  assert.equal(inserted.camera?.distance, 3.4);
  assert.equal(inserted.camera?.fovDeg, 38);
});

test('findActiveScene3DClipAtTime and swapActiveScene3DClipPreset swap active 3D stage in place', () => {
  const project = createStarEditIntroProject();
  const active = findActiveScene3DClipAtTime(project, null, 0.25);
  assert.ok(active);
  assert.equal(active.trackId, 'track_3d');

  const monolith = SCENE3D_PRESETS.find((p) => p.id === 'crystalline_monolith');
  assert.ok(monolith);

  const swapped = swapActiveScene3DClipPreset(project, active.clip.id, monolith, {
    blendMode: 'normal',
    camera: { distance: 4.8, orbitSpeed: -0.35, elevation: -0.45, fovDeg: 64 },
  });

  assert.ok(swapped);
  const swappedClip = swapped.project.tracks
    .find((t) => t.id === active.trackId)
    ?.clips.find((c) => c.id === active.clip.id);

  assert.ok(swappedClip);
  assert.equal(swappedClip.scene3dPreset, 'crystalline_monolith');
  assert.equal(swappedClip.blendMode, 'normal');
  assert.equal(swappedClip.camera?.fovDeg, 64);
  assert.equal(swappedClip.startSec, active.clip.startSec);
  assert.equal(swappedClip.durationSec, active.clip.durationSec);
});
