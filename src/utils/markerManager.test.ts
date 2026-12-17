import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MARKER_COLOR_PALETTE,
  buildMarkerIndex,
  findActiveMarkerId,
  formatMarkerTimecode,
  normalizeMarkerLabel,
} from './markerManager';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';

test('markerManager — sorts markers, computes chapter durations, timecodes, and active chapter', () => {
  const proj = createStarEditIntroProject();
  const markers = proj.project.markers ?? [];
  assert.equal(markers.length, 7);

  const index = buildMarkerIndex(markers, proj.project.durationSec, proj.project.fps, 41.0);
  assert.equal(index.length, 7);
  assert.equal(index[0].timecode, '00:00:00');
  assert.ok(index[0].durationSec > 8 && index[0].durationSec < 9);

  // Scene 05 starts at 40.2s, so at 41.0s it must be active
  const active = index.filter((item) => item.isActive);
  assert.equal(active.length, 1);
  assert.equal(active[0].index, 5);
  assert.equal(findActiveMarkerId(markers, 41.0), active[0].marker.id);
});

test('markerManager — filters by query and color tag, and normalizes labels safely', () => {
  const sample = [
    { id: 'm1', timeSec: 12.5, label: 'Sponsor Read', color: '#F43F5E' },
    { id: 'm2', timeSec: 0, label: 'Cold Open', color: '#38BDF8' },
    { id: 'm3', timeSec: 25.0, label: 'B-Roll Cutaway', color: '#F43F5E' },
  ];

  const roseOnly = buildMarkerIndex(sample, 40, 30, 14, '', '#f43f5e');
  assert.equal(roseOnly.length, 2);
  assert.equal(roseOnly[0].marker.id, 'm1');
  assert.equal(roseOnly[0].isActive, true);
  assert.equal(roseOnly[0].durationSec, 12.5);

  const searchHit = buildMarkerIndex(sample, 40, 30, 0, 'cutaway', null);
  assert.equal(searchHit.length, 1);
  assert.equal(searchHit[0].marker.id, 'm3');

  assert.equal(MARKER_COLOR_PALETTE.length, 6);
  assert.equal(formatMarkerTimecode(59.4, 30), '00:59:12');
  assert.equal(normalizeMarkerLabel('   ', 4), 'Chapter 4');
  assert.equal(normalizeMarkerLabel('  Hero   Title  ', 1), 'Hero Title');
  assert.equal(normalizeMarkerLabel('x'.repeat(90), 1).length, 60);
});
