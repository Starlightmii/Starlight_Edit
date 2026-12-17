import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  SFX_CATALOG,
  buildSfxClipPlacement,
  spotSfxToTimelineCuts,
} from './sfxStudioOps';

test('buildSfxClipPlacement inserts procedural SFX clip with custom gain, fade, and preroll without mutating source', () => {
  const project = createStarEditIntroProject();
  const trackBefore = project.tracks.find((t) => t.id === 'track_sfx');
  assert.ok(trackBefore);
  const countBefore = trackBefore.clips.length;

  const whoosh = SFX_CATALOG.find((s) => s.id === 'whoosh');
  assert.ok(whoosh);

  const placed = buildSfxClipPlacement(project, whoosh, {
    mode: 'preroll',
    atTimeSec: 10.0,
    durationSec: 1.5,
    gainDb: -4.5,
    fadeOutSec: 0.35,
    idSuffix: 'sfx1',
  });

  assert.ok(placed);
  assert.equal(placed.trackId, 'track_sfx');
  assert.equal(placed.startSec, 9.75);
  assert.equal(placed.durationSec, 1.5);

  // Original project unchanged
  assert.equal(project.tracks.find((t) => t.id === 'track_sfx')?.clips.length, countBefore);

  const inserted = placed.project.tracks
    .find((t) => t.id === 'track_sfx')
    ?.clips.find((c) => c.id === placed.clipId);

  assert.ok(inserted);
  assert.equal(inserted.gainDb, -4.5);
  assert.equal(inserted.fadeOutSec, 0.35);

  const linkedAsset = placed.project.assets.find((a) => a.id === inserted.assetId);
  assert.ok(linkedAsset);
  assert.equal(linkedAsset.path, 'procedural://sfx/whoosh');
});

test('spotSfxToTimelineCuts adds SFX only at uncovered visual cuts cleanly', () => {
  const project = createStarEditIntroProject();
  const sfxTrack = project.tracks.find((t) => t.id === 'track_sfx');
  assert.ok(sfxTrack);

  // Create project with sparse SFX so multiple visual cuts are uncovered
  const sparseProject = {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id === 'track_sfx' ? { ...t, clips: t.clips.slice(0, 1) } : t,
    ),
  };

  const uiTick = SFX_CATALOG.find((s) => s.id === 'ui_tick');
  assert.ok(uiTick);

  const spotted = spotSfxToTimelineCuts(sparseProject, uiTick, {
    durationSec: 0.4,
    gainDb: -3,
    fadeOutSec: 0.1,
    idPrefix: 'sp1',
  });

  assert.ok(spotted);
  assert.ok(spotted.addedCount >= 4);

  // Running spotSfxToTimelineCuts a second time at the same cuts adds 0 duplicates
  const secondRun = spotSfxToTimelineCuts(spotted.project, uiTick, {
    durationSec: 0.4,
    gainDb: -3,
    fadeOutSec: 0.1,
    idPrefix: 'sp2',
  });
  assert.ok(secondRun);
  assert.equal(secondRun.addedCount, 0);
});
