import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  appendSnapshotCapped,
  buildSnapshotStorageKey,
  computeDetailedSnapshotDiff,
  computeSnapshotDiff,
  createProjectSnapshot,
  filterSnapshots,
  parseSnapshotProject,
  toggleSnapshotPinned,
  type ProjectSnapshot,
} from './projectSnapshots';

test('projectSnapshots — creates valid checkpoints, computes timeline diffs, and restores cleanly', () => {
  const baseProject = createStarEditIntroProject();
  const snap = createProjectSnapshot('staredit-intro', baseProject, 'Director Cut v1', 'Clean audio sync');

  assert.equal(snap.label, 'Director Cut v1');
  assert.equal(snap.trackCount, baseProject.tracks.length);
  assert.equal(snap.durationSec, baseProject.project.durationSec);

  const sameDiff = computeSnapshotDiff(baseProject, snap);
  assert.equal(sameDiff.clipDelta, 0);
  assert.equal(sameDiff.label, 'Matches current timeline');

  const edited = structuredClone(baseProject);
  edited.tracks[0].clips.pop();
  edited.project.durationSec = baseProject.project.durationSec + 2.5;

  const changedDiff = computeSnapshotDiff(edited, snap);
  assert.equal(changedDiff.clipDelta, -1);
  assert.equal(changedDiff.durationDeltaSec, 2.5);
  assert.match(changedDiff.label, /-1 clip/);
  assert.match(changedDiff.label, /\+2\.5s/);

  const restored = parseSnapshotProject(snap);
  assert.equal(restored.ok, true);
  if (restored.ok) {
    assert.equal(restored.data.project.title, baseProject.project.title);
  }
});

test('projectSnapshots — computes structural clip, color grade, and audio master diffs', () => {
  const baseProject = createStarEditIntroProject();
  const snap = createProjectSnapshot('staredit-intro', baseProject, 'Picture Lock');

  const edited = structuredClone(baseProject);
  const removed = edited.tracks[0].clips.pop();
  assert.ok(removed);
  edited.tracks[0].clips[0].startSec += 1.25;
  edited.tracks[0].clips.push({
    ...structuredClone(removed),
    id: 'extra_added_clip',
    name: 'Extra Shader Pass',
  });
  edited.masterGrade.contrast += 0.15;
  edited.audioMaster.targetLufs = -12;

  const detailed = computeDetailedSnapshotDiff(edited, snap);
  assert.equal(detailed.removedClips.length, 1);
  assert.equal(detailed.removedClips[0].clipId, removed.id);
  assert.equal(detailed.addedClips.length, 1);
  assert.equal(detailed.addedClips[0].name, 'Extra Shader Pass');
  assert.equal(detailed.modifiedClips.length, 1);
  assert.ok(detailed.modifiedClips[0].changeTags?.includes('moved'));
  assert.equal(detailed.gradeChanged, true);
  assert.equal(detailed.audioChanged, true);
});

test('projectSnapshots — protects pinned checkpoints when capping history and filters by query', () => {
  const baseProject = createStarEditIntroProject();
  let list: ProjectSnapshot[] = [];
  for (let i = 0; i < 6; i++) {
    list = appendSnapshotCapped(
      list,
      createProjectSnapshot('demo/proj', baseProject, `Cut ${i}`, i === 0 ? 'Hero opener' : ''),
      6,
    );
  }
  const pinnedTarget = list[list.length - 1];
  list = toggleSnapshotPinned(list, pinnedTarget.id);
  list = appendSnapshotCapped(
    list,
    createProjectSnapshot('demo/proj', baseProject, 'Cut 6'),
    4,
  );
  assert.equal(list.length, 4);
  assert.ok(list.some((s) => s.id === pinnedTarget.id));

  const filtered = filterSnapshots(list, 'Cut 6');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].label, 'Cut 6');
  assert.equal(buildSnapshotStorageKey('my/project:1'), 'staredit-snapshots-v1:my_project_1');
});
