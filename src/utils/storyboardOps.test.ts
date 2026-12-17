import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import { buildProjectStoryboardScenes } from './sceneStoryboard';
import {
  deleteStoryboardScene,
  duplicateStoryboardScene,
  swapStoryboardScenes,
} from './storyboardOps';

test('swapStoryboardScenes swaps multi-track clips & chapter markers while preserving duration and BGM bed', () => {
  const project = createStarEditIntroProject();
  const beforeScenes = buildProjectStoryboardScenes(project);
  assert.ok(beforeScenes.length >= 3, 'default project should have at least 3 scenes');

  const bgmTrackBefore = project.tracks.find((t) => t.bus === 'bgm');
  const bgmClipBefore = bgmTrackBefore?.clips[0];
  assert.ok(bgmClipBefore, 'default project should include a continuous BGM clip');

  const result = swapStoryboardScenes(project, 0, 1);
  assert.equal(result.swapped, true);
  assert.equal(result.project.project.durationSec, project.project.durationSec);

  const afterScenes = buildProjectStoryboardScenes(result.project);
  assert.equal(afterScenes.length, beforeScenes.length);
  assert.equal(afterScenes[0].label, beforeScenes[1].label);
  assert.equal(afterScenes[1].label, beforeScenes[0].label);
  assert.equal(afterScenes[0].startSec, beforeScenes[0].startSec);
  assert.equal(afterScenes[1].startSec, Number((beforeScenes[0].startSec + beforeScenes[1].endSec - beforeScenes[1].startSec).toFixed(3)));

  // Continuous BGM track stays intact at startSec=0
  const bgmClipAfter = result.project.tracks.find((t) => t.bus === 'bgm')?.clips[0];
  assert.equal(bgmClipAfter?.startSec, bgmClipBefore.startSec);
  assert.equal(bgmClipAfter?.durationSec, bgmClipBefore.durationSec);
});

test('duplicateStoryboardScene clones all scene clips with unique IDs and ripples downstream scenes', () => {
  const project = createStarEditIntroProject();
  const beforeScenes = buildProjectStoryboardScenes(project);
  const scene0Dur = Number((beforeScenes[0].endSec - beforeScenes[0].startSec).toFixed(3));
  const bgmBefore = project.tracks.find((t) => t.bus === 'bgm')?.clips[0];

  const result = duplicateStoryboardScene(project, 0, 'test1');
  assert.equal(result.duplicated, true);
  assert.ok(result.insertedMarkerId);

  const afterScenes = buildProjectStoryboardScenes(result.project);
  assert.equal(afterScenes.length, beforeScenes.length + 1);
  assert.equal(
    result.project.project.durationSec,
    Number((project.project.durationSec + scene0Dur).toFixed(3)),
  );
  assert.equal(afterScenes[1].label, `${beforeScenes[0].label} (Copy)`);
  assert.equal(afterScenes[2].label, beforeScenes[1].label);

  // Ensure every clip ID across all tracks is unique
  const allIds = result.project.tracks.flatMap((t) => t.clips.map((c) => c.id));
  assert.equal(new Set(allIds).size, allIds.length, 'all clip IDs must remain unique after scene duplication');

  // Continuous BGM extends smoothly to match extended project duration
  const bgmAfter = result.project.tracks.find((t) => t.bus === 'bgm')?.clips[0];
  if (bgmBefore && bgmBefore.startSec + bgmBefore.durationSec >= project.project.durationSec - 0.35) {
    assert.ok((bgmAfter?.durationSec ?? 0) > bgmBefore.durationSec);
  }
});

test('deleteStoryboardScene ripple-deletes target scene and pulls remaining scenes backward cleanly', () => {
  const project = createStarEditIntroProject();
  const beforeScenes = buildProjectStoryboardScenes(project);
  const scene1Dur = Number((beforeScenes[1].endSec - beforeScenes[1].startSec).toFixed(3));

  const result = deleteStoryboardScene(project, 1);
  assert.equal(result.deleted, true);

  const afterScenes = buildProjectStoryboardScenes(result.project);
  assert.equal(afterScenes.length, beforeScenes.length - 1);
  assert.equal(afterScenes[0].label, beforeScenes[0].label);
  assert.equal(afterScenes[1].label, beforeScenes[2].label);
  assert.equal(
    result.project.project.durationSec,
    Number((project.project.durationSec - scene1Dur).toFixed(3)),
  );
  assert.equal(afterScenes[1].startSec, beforeScenes[1].startSec);
});

test('deleteStoryboardScene prevents deleting the final remaining scene', () => {
  const project = createStarEditIntroProject();
  const singleSceneProject = {
    ...project,
    project: {
      ...project.project,
      markers: project.project.markers?.slice(0, 1) ?? [],
    },
  };

  const result = deleteStoryboardScene(singleSceneProject, 0);
  assert.equal(result.deleted, false);
  assert.equal(result.project, singleSceneProject);
});
