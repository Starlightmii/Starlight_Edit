import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  DEFAULT_SHOW_CANVAS_TRANSFORM,
  buildProjectStoryboardScenes,
  computeMonitorScrubTime,
  computeStoryboardSeekSec,
  resolveActiveClipAtPlayhead,
  resolveActiveStoryboardSceneId,
} from './sceneStoryboard';

test('sceneStoryboard — all 7 intro demo scenes use 7 unique bespoke 16:9 banners that exist on disk', () => {
  const project = createStarEditIntroProject();
  const scenes = buildProjectStoryboardScenes(project);

  assert.equal(scenes.length, 7);

  const uniqueBannerPaths = new Set<string>();
  for (const scene of scenes) {
    assert.ok(scene.bannerSrc, `Scene ${scene.code} (${scene.label}) is missing a bannerSrc`);
    assert.match(
      scene.bannerSrc,
      /^\/src\/assets\/images\/scene_banner_0[1-7]_.*\.jpg$/,
      `Scene ${scene.code} should use a newly generated bespoke scene_banner image, got ${scene.bannerSrc}`,
    );
    const absPath = path.join(process.cwd(), scene.bannerSrc.slice(1));
    assert.equal(fs.existsSync(absPath), true, `Expected scene banner to exist on disk: ${absPath}`);
    uniqueBannerPaths.add(scene.bannerSrc);
  }

  // Every one of the 7 chapters now has its own dedicated unique 16:9 cinema scene banner
  assert.equal(uniqueBannerPaths.size, 7);
});

test('sceneStoryboard — resolves active scene, post-transition seek frame, and clamped monitor scrub time', () => {
  const project = createStarEditIntroProject();
  const scenes = buildProjectStoryboardScenes(project);

  assert.equal(resolveActiveStoryboardSceneId(scenes, 0.4), 'm_intro_1');
  assert.equal(resolveActiveStoryboardSceneId(scenes, 10.2), 'm_intro_2');
  assert.equal(resolveActiveStoryboardSceneId(scenes, 22.0), 'm_intro_3');
  assert.equal(resolveActiveStoryboardSceneId(scenes, 33.0), 'm_intro_4');
  assert.equal(resolveActiveStoryboardSceneId(scenes, 44.5), 'm_intro_5');
  assert.equal(resolveActiveStoryboardSceneId(scenes, 54.0), 'm_intro_6');
  assert.equal(resolveActiveStoryboardSceneId(scenes, 62.0), 'm_intro_7');

  assert.equal(computeStoryboardSeekSec(scenes[0]), 0.4);
  assert.equal(computeStoryboardSeekSec(scenes[1]), 9.05);
  assert.equal(computeStoryboardSeekSec(scenes[6]), 59.95);

  assert.equal(computeMonitorScrubTime(50, 100, 400, 60), 0);
  assert.equal(computeMonitorScrubTime(300, 100, 400, 60), 29.99);
  assert.equal(computeMonitorScrubTime(900, 100, 400, 60), 59.98);
});

test('monitor defaults — Transform gizmo starts disabled so the opening cinema preview is unobstructed', () => {
  assert.equal(DEFAULT_SHOW_CANVAS_TRANSFORM, false);
});

test('resolveActiveClipAtPlayhead — resolves foreground hero template clip across every chapter', () => {
  const project = createStarEditIntroProject();
  assert.equal(resolveActiveClipAtPlayhead(project, 2.0)?.clipId, 'intro_title_1');
  assert.equal(resolveActiveClipAtPlayhead(project, 11.4)?.clipId, 'intro_ui_workspace_2');
  assert.equal(resolveActiveClipAtPlayhead(project, 21.5)?.clipId, 'intro_ui_timeline_3');
  assert.equal(resolveActiveClipAtPlayhead(project, 62.2)?.clipId, 'intro_finale_7');
});
