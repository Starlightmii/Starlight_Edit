import test from 'node:test';
import assert from 'node:assert/strict';
import { SHADER_PRESETS } from '../engine/shaders';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  buildShaderClipPlacement,
  filterShaderPresets,
  findActiveShaderClipAtTime,
  swapActiveShaderClipPreset,
} from './shaderPresetOps';

test('filterShaderPresets filters by mood category and search query accurately', () => {
  const all = filterShaderPresets(SHADER_PRESETS, 'all', '');
  assert.equal(all.presets.length, SHADER_PRESETS.length);
  assert.equal(all.counts.cosmic, 3);
  assert.equal(all.counts.energy, 2);
  assert.equal(all.counts.retro, 2);

  const retro = filterShaderPresets(SHADER_PRESETS, 'retro', '');
  assert.deepEqual(
    retro.presets.map((p) => p.id),
    ['amber_crt', 'holo_grid'],
  );

  const queryFiltered = filterShaderPresets(SHADER_PRESETS, 'all', 'aurora');
  assert.equal(queryFiltered.presets.length, 1);
  assert.equal(queryFiltered.presets[0].id, 'aurora_veil');
});

test('buildShaderClipPlacement inserts shader clip onto track_bg with tuned uniforms without mutating source', () => {
  const project = createStarEditIntroProject();
  const initialTrack = project.tracks.find((t) => t.id === 'track_bg');
  assert.ok(initialTrack);
  const initialCount = initialTrack.clips.length;

  const aurora = SHADER_PRESETS.find((p) => p.id === 'aurora_veil');
  assert.ok(aurora);

  const placed = buildShaderClipPlacement(project, aurora, {
    durationSec: 6,
    mode: 'playhead',
    atTimeSec: 4.5,
    speed: 1.5,
    intensity: 1.25,
    beatReactive: false,
    accentHue: 0.45,
    idSuffix: 'unit1',
  });

  assert.ok(placed);
  assert.equal(placed.trackId, 'track_bg');
  assert.equal(placed.startSec, 4.5);
  assert.equal(placed.durationSec, 6);

  // Original project unchanged
  assert.equal(project.tracks.find((t) => t.id === 'track_bg')?.clips.length, initialCount);

  const updatedTrack = placed.project.tracks.find((t) => t.id === 'track_bg');
  const inserted = updatedTrack?.clips.find((c) => c.id === placed.clipId);
  assert.ok(inserted);
  assert.equal(inserted.preset, 'aurora_veil');
  assert.equal(inserted.uniforms?.speed, 1.5);
  assert.equal(inserted.uniforms?.intensity, 1.25);
  assert.equal(inserted.uniforms?.beatReactive, false);
  assert.equal(inserted.uniforms?.accentHue, 0.45);
});

test('findActiveShaderClipAtTime and swapActiveShaderClipPreset update active backdrop in place', () => {
  const project = createStarEditIntroProject();
  const active = findActiveShaderClipAtTime(project, null, 0.25);
  assert.ok(active);
  assert.equal(active.trackId, 'track_bg');

  const holo = SHADER_PRESETS.find((p) => p.id === 'holo_grid');
  assert.ok(holo);

  const swapped = swapActiveShaderClipPreset(project, active.clip.id, holo, {
    speed: 1.4,
    intensity: 1.15,
    beatReactive: true,
    accentHue: 0.78,
  });

  assert.ok(swapped);
  const swappedClip = swapped.project.tracks
    .find((t) => t.id === active.trackId)
    ?.clips.find((c) => c.id === active.clip.id);

  assert.ok(swappedClip);
  assert.equal(swappedClip.preset, 'holo_grid');
  assert.equal(swappedClip.startSec, active.clip.startSec);
  assert.equal(swappedClip.durationSec, active.clip.durationSec);
  assert.equal(swappedClip.uniforms?.accentHue, 0.78);
});
