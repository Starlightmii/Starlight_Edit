import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getThemeVisualAsset, listAllThemeVisualAssets } from './themeAssets';

test('themeAssets — provides 5 distinct bespoke app icons and 5 distinct 16:9 studio banners', () => {
  const all = listAllThemeVisualAssets();
  assert.equal(all.length, 5);

  const iconSet = new Set(all.map((t) => t.iconSrc));
  const bannerSet = new Set(all.map((t) => t.bannerSrc));

  assert.equal(iconSet.size, 5, 'Every theme must have its own unique app icon image');
  assert.equal(bannerSet.size, 5, 'Every theme must have its own unique 16:9 studio banner image');

  for (const spec of all) {
    const iconDiskPath = path.join(process.cwd(), spec.iconSrc.replace(/^\//, ''));
    const bannerDiskPath = path.join(process.cwd(), spec.bannerSrc.replace(/^\//, ''));
    assert.equal(fs.existsSync(iconDiskPath), true, `Missing icon file on disk: ${spec.iconSrc}`);
    assert.equal(
      fs.existsSync(bannerDiskPath),
      true,
      `Missing banner file on disk: ${spec.bannerSrc}`,
    );
  }
});

test('themeAssets — Daylight Light uses its dedicated porcelain icon and sunlit banner', () => {
  const daylight = getThemeVisualAsset('studio-light');
  assert.match(daylight.iconSrc, /theme_icon_daylight_porcelain/);
  assert.match(daylight.bannerSrc, /theme_banner_daylight_light/);
  assert.notEqual(daylight.iconSrc, getThemeVisualAsset('liquid-glass').iconSrc);
});
