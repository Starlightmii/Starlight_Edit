import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMediaBinSummary } from './mediaBin';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';

test('mediaBin — indexes all intro project visual banners, audio files, and LUTs with live usage counts', () => {
  const proj = createStarEditIntroProject();
  const all = buildMediaBinSummary(proj, 'all', '');

  assert.equal(all.counts.all, proj.assets.length);
  assert.equal(all.counts.visual, 7, 'Must index all 7 bespoke cinema scene banners');
  assert.ok(all.counts.audio >= 12, 'Must index score, voiceover, and SFX audio assets');
  assert.ok(all.counts.lut >= 1, 'Must index 3D/LUT studio assets');

  const visual = buildMediaBinSummary(proj, 'visual', '');
  assert.equal(visual.entries.length, all.counts.visual);
  for (const entry of visual.entries) {
    assert.ok(entry.previewImageUrl, `Visual asset ${entry.asset.id} should have previewImageUrl`);
    assert.ok(entry.usageCount >= 1, `Banner ${entry.asset.id} should be tracked as used on timeline`);
    assert.ok(entry.firstUse !== null, `Banner ${entry.asset.id} should have jump-to-clip coordinates`);
  }
});

test('mediaBin — filters cleanly by search query and category', () => {
  const proj = createStarEditIntroProject();
  const eclipse = buildMediaBinSummary(proj, 'visual', 'Solar Eclipse');
  assert.equal(eclipse.entries.length, 1);
  assert.ok(eclipse.entries[0].firstUse);
  assert.ok(eclipse.entries[0].firstUse.startSec >= 58);

  const audioOnly = buildMediaBinSummary(proj, 'audio', 'Jade Horizon');
  assert.ok(audioOnly.entries.length >= 1);
  assert.equal(audioOnly.entries[0].category, 'audio');
});
