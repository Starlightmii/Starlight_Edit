import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTION_TEMPLATES } from '../engine/templates';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  buildCustomizedTemplateProps,
  buildMotionTemplateClipPlacement,
  filterMotionTemplates,
} from './motionTemplateOps';

test('filterMotionTemplates computes category counts and searches cleanly', () => {
  const all = filterMotionTemplates(MOTION_TEMPLATES, 'all', '');
  assert.equal(all.counts.all, MOTION_TEMPLATES.length);
  assert.ok(all.counts.Typography >= 2);
  assert.ok(all.counts['Glass & UI'] >= 3);

  const glass = filterMotionTemplates(MOTION_TEMPLATES, 'Glass & UI', 'Bento');
  assert.equal(glass.templates.length, 1);
  assert.equal(glass.templates[0].id, 'beam_glass_bento');
});

test('buildCustomizedTemplateProps maps custom headline and accent color onto diverse templates', () => {
  const kinetic = MOTION_TEMPLATES.find((t) => t.id === 'kinetic_headline_slam');
  const bento = MOTION_TEMPLATES.find((t) => t.id === 'beam_glass_bento');
  const captions = MOTION_TEMPLATES.find((t) => t.id === 'capcut_captions');
  assert.ok(kinetic && bento && captions);

  const kProps = buildCustomizedTemplateProps(kinetic, {
    headlineOverride: 'Launch Day',
    accentColor: '#f59e0b',
  });
  assert.equal(kProps.line1, 'Launch Day');
  assert.equal(kProps.accentColor, '#F59E0B');

  const bProps = buildCustomizedTemplateProps(bento, {
    headlineOverride: 'Built for Speed',
    accentColor: '#34d399',
  });
  assert.equal(bProps.title, 'Built for Speed');
  assert.equal(bProps.accentColor, '#34D399');

  const cProps = buildCustomizedTemplateProps(captions, {
    headlineOverride: 'Custom Sub',
  });
  assert.equal(cProps.captionText, 'Custom Sub');
});

test('buildMotionTemplateClipPlacement inserts at playhead or appends without mutating source', () => {
  const project = createStarEditIntroProject();
  const bento = MOTION_TEMPLATES.find((t) => t.id === 'beam_glass_bento');
  assert.ok(bento);

  const atPlay = buildMotionTemplateClipPlacement(project, bento, {
    durationSec: 5,
    mode: 'playhead',
    atTimeSec: 12.5,
    headlineOverride: 'Built for Speed',
    accentColor: '#F59E0B',
    idSuffix: 'm1',
  });
  assert.ok(atPlay);
  assert.equal(atPlay.startSec, 12.5);
  assert.equal(atPlay.durationSec, 5);

  const track = atPlay.project.tracks.find((t) => t.id === atPlay.trackId);
  const clip = track?.clips.find((c) => c.id === atPlay.clipId);
  assert.ok(clip);
  assert.equal(clip.props?.title, 'Built for Speed');
  assert.equal(clip.props?.accentColor, '#F59E0B');

  // Original remains unchanged
  const origTrack = project.tracks.find((t) => t.id === atPlay.trackId);
  assert.equal(origTrack?.clips.some((c) => c.id === atPlay.clipId), false);
});
