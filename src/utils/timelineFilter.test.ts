import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  collectUnlockedMatchIds,
  findMatchingTimelineClips,
} from './timelineFilter';

test('timelineFilter — finds clips across tracks by name, asset, or spoken dialogue in chronological order', () => {
  const project = createStarEditIntroProject();

  const empty = findMatchingTimelineClips(project, '   ');
  assert.equal(empty.matches.length, 0);
  assert.equal(empty.matchIds.size, 0);

  const finale = findMatchingTimelineClips(project, 'Solar Eclipse');
  assert.ok(finale.matches.length >= 1);
  assert.equal(finale.matches[0].clipId, 'intro_plate_7_finale');
  assert.equal(finale.matches[0].startSec, 59.4);

  const razor = findMatchingTimelineClips(project, 'Razor');
  assert.ok(razor.matches.length >= 2);
  for (let i = 1; i < razor.matches.length; i++) {
    assert.ok(razor.matches[i].startSec >= razor.matches[i - 1].startSec);
  }
});

test('timelineFilter — supports kind filters and excludes locked-track clips from batch selection', () => {
  const project = createStarEditIntroProject();
  const captions = findMatchingTimelineClips(project, '', 'captions');
  assert.ok(captions.matches.length >= 5);
  assert.ok(captions.matches.every((m) => m.label.startsWith('SUB')));

  const audioMatches = findMatchingTimelineClips(project, 'Drop', 'audio');
  assert.ok(audioMatches.matches.length >= 1);
  assert.ok(audioMatches.matches.every((m) => m.kind === 'audio'));

  // Lock first matching track and verify collectUnlockedMatchIds skips it
  const lockedProject = structuredClone(project);
  const firstTrack = lockedProject.tracks.find((t) => t.id === audioMatches.matches[0].trackId);
  assert.ok(firstTrack);
  firstTrack.locked = true;
  const lockedSearch = findMatchingTimelineClips(lockedProject, 'Drop', 'audio');
  const unlockedIds = collectUnlockedMatchIds(lockedSearch.matches);
  assert.ok(!unlockedIds.includes(audioMatches.matches[0].clipId));
});
