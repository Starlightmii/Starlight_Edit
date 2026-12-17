import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import { buildMediaBinSummary } from './mediaBin';
import {
  collectAssetTimelineUses,
  purgeUnusedAssets,
  sortAndFilterMediaEntries,
  swapSelectedClipAsset,
} from './mediaPoolOps';

test('sortAndFilterMediaEntries sorts by timeline, name, and unused filter cleanly', () => {
  const proj = createStarEditIntroProject();
  proj.assets.push({
    id: 'asset_unused_test',
    name: 'AAA Unused Spare Plate',
    type: 'image',
    path: '/assets/unused.png',
  });
  const summary = buildMediaBinSummary(proj, 'all', '');
  const byName = sortAndFilterMediaEntries(summary.entries, 'name', false);
  assert.equal(byName[0]?.asset.id, 'asset_unused_test');

  const unusedOnly = sortAndFilterMediaEntries(summary.entries, 'timeline', true);
  assert.equal(unusedOnly.length, 1);
  assert.equal(unusedOnly[0]?.asset.id, 'asset_unused_test');
});

test('swapSelectedClipAsset swaps compatible visual clip asset immutably and rejects audio->video mismatch', () => {
  const proj = createStarEditIntroProject();
  const visualTrack = proj.tracks.find((t) => t.kind === 'visual');
  const firstVisual = visualTrack?.clips[0];
  const targetImage = proj.assets.find((a) => a.type === 'image');
  assert.ok(firstVisual && targetImage);

  const swapped = swapSelectedClipAsset(proj, firstVisual.id, targetImage);
  assert.equal(swapped.ok, true);
  const updatedClip = swapped.project.tracks
    .find((t) => t.id === visualTrack?.id)
    ?.clips.find((c) => c.id === firstVisual.id);
  assert.equal(updatedClip?.assetId, targetImage.id);

  const audioAsset = proj.assets.find((a) => a.type === 'audio' || a.type === 'sfx');
  assert.ok(audioAsset);
  const rejected = swapSelectedClipAsset(proj, firstVisual.id, audioAsset);
  assert.equal(rejected.ok, false);
});

test('collectAssetTimelineUses and purgeUnusedAssets work accurately without removing used media', () => {
  const proj = createStarEditIntroProject();
  const usedImg = proj.assets.find((a) => a.type === 'image');
  assert.ok(usedImg);
  const uses = collectAssetTimelineUses(proj, usedImg.id);
  assert.ok(uses.length >= 1);

  const beforeCount = proj.assets.length;
  proj.assets.push({
    id: 'unused_temp_1',
    name: 'Unused Temp',
    type: 'audio',
    path: '/assets/temp.wav',
  });
  const purged = purgeUnusedAssets(proj);
  assert.equal(purged.removedCount, 1);
  assert.equal(purged.project.assets.length, beforeCount);
});
