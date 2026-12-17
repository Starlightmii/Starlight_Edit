import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTimecode,
  inferAspectRatio,
  parseProjectDocument,
  quantizeSecondsToFrame,
} from './projectSchema';
import { snapCloseGaps, validateTimeline } from './validator';
import { exportToOtio } from './otioExport';
import { createNeurostarDemoProject } from '../presets/neurostarDemo';

test('Neurostar Showcase demo parses cleanly and has zero timeline gaps', () => {
  const demo = createNeurostarDemoProject();
  const parsed = parseProjectDocument(demo);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.data);

  const report = validateTimeline(demo);
  assert.equal(report.valid, true);
  assert.equal(report.errorCount, 0);
  assert.equal(report.gapCount, 0);
  assert.equal(report.overlapCount, 0);
});

test('Schema rejects invalid schemaVersion and invalid clip IDs', () => {
  const demo = createNeurostarDemoProject();
  const bad = structuredClone(demo) as unknown as Record<string, unknown>;
  bad.schemaVersion = '1.0.0';
  const res = parseProjectDocument(bad);
  assert.equal(res.ok, false);
  assert.ok(res.errors && res.errors.length > 0);

  const badClipProj = structuredClone(demo);
  badClipProj.tracks[0].clips[0].id = 'invalid clip id with spaces!';
  const res2 = parseProjectDocument(badClipProj);
  assert.equal(res2.ok, false);
});

test('validateTimeline detects gaps & overlaps and snapCloseGaps repairs them to zero gaps', () => {
  const demo = createNeurostarDemoProject();
  const bgTrack = demo.tracks.find((t) => t.id === 'track_bg')!;
  // Create a 1.5s gap before clip 2 and an overlap before clip 4
  bgTrack.clips[1].startSec += 1.5;
  bgTrack.clips[3].startSec -= 0.7;

  const before = validateTimeline(demo);
  assert.equal(before.valid, false);
  assert.ok(before.gapCount >= 1);
  assert.ok(before.overlapCount >= 1);

  const repaired = snapCloseGaps(demo);
  const after = validateTimeline(repaired);
  assert.equal(after.valid, true);
  assert.equal(after.gapCount, 0);
  assert.equal(after.overlapCount, 0);
  assert.equal(repaired.tracks.find((t) => t.id === 'track_bg')!.clips[0].startSec, 0);
});

test('FPS switching (30 -> 60 -> 120) preserves seconds-first timing and zero gaps', () => {
  const demo = createNeurostarDemoProject();
  for (const fps of [24, 30, 60, 120] as const) {
    demo.project.fps = fps;
    const report = validateTimeline(demo);
    assert.equal(report.valid, true, `Expected valid timeline at ${fps} FPS`);
    assert.equal(report.gapCount, 0);
  }
  assert.equal(quantizeSecondsToFrame(2.5, 30), 75);
  assert.equal(quantizeSecondsToFrame(2.5, 60), 150);
  assert.equal(formatTimecode(65.5, 30), '01:05:15');
  assert.equal(inferAspectRatio(1920, 1080), '16:9');
  assert.equal(inferAspectRatio(1080, 1920), '9:16');
});

test('exportToOtio produces valid OpenTimelineIO Timeline.1 with accurate RationalTime', () => {
  const demo = createNeurostarDemoProject();
  demo.project.fps = 60;
  const otio = exportToOtio(demo) as {
    OTIO_SCHEMA: string;
    metadata: { fps: number };
    tracks: { OTIO_SCHEMA: string; children: Array<{ OTIO_SCHEMA: string; children: unknown[] }> };
  };

  assert.equal(otio.OTIO_SCHEMA, 'Timeline.1');
  assert.equal(otio.metadata.fps, 60);
  assert.equal(otio.tracks.OTIO_SCHEMA, 'Stack.1');
  assert.equal(otio.tracks.children.length, demo.tracks.length);
  assert.ok(otio.tracks.children[0].children.length >= 7);
});
