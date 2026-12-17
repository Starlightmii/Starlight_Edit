import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  buildContactSheetHeaderMeta,
  computeContactSheetTimestamps,
  formatContactSheetTimestampsCopy,
  summarizeSheetExposure,
} from './contactSheetOps';

describe('contactSheetOps', () => {
  it('samples evenly across the full sequence by default', () => {
    const project = createStarEditIntroProject();
    const res = computeContactSheetTimestamps(project, 9, { mode: 'full' });
    assert.equal(res.activeMode, 'full');
    assert.equal(res.samples.length, 9);
    assert.ok(res.samples[0].timeSec <= 0.1);
    assert.ok(res.samples[8].timeSec > project.project.durationSec - 0.5);
    for (let i = 1; i < res.samples.length; i++) {
      assert.ok(res.samples[i].timeSec >= res.samples[i - 1].timeSec);
    }
  });

  it('constrains samples inside valid In/Out work area bounds', () => {
    const project = createStarEditIntroProject();
    const res = computeContactSheetTimestamps(project, 4, {
      mode: 'work-area',
      inSec: 2.0,
      outSec: 6.0,
    });
    assert.equal(res.activeMode, 'work-area');
    assert.equal(res.samples.length, 4);
    assert.ok(res.rangeLabel.includes('2.0s–6.0s'));
    for (const sample of res.samples) {
      assert.ok(sample.timeSec >= 2.0 && sample.timeSec <= 6.0);
    }
  });

  it('falls back gracefully to full mode when work area is missing or invalid', () => {
    const project = createStarEditIntroProject();
    const res = computeContactSheetTimestamps(project, 4, {
      mode: 'work-area',
      inSec: 5,
      outSec: 5,
    });
    assert.equal(res.activeMode, 'full');
    assert.equal(res.samples.length, 4);
  });

  it('prioritizes timeline markers and distinct visual scene cuts in chapters mode', () => {
    const project = createStarEditIntroProject();
    project.project.markers = [
      { id: 'mk_1', timeSec: 1.4, label: 'Hook Impact', color: '#38BDF8' },
      { id: 'mk_2', timeSec: 7.2, label: 'Outro Logo', color: '#F59E0B' },
    ];
    const res = computeContactSheetTimestamps(project, 9, { mode: 'chapters' });
    assert.equal(res.activeMode, 'chapters');
    assert.equal(res.samples.length, 9);
    assert.equal(res.rangeLabel, 'Chapters & Markers');
    assert.ok(res.samples.some((s) => s.sourceHint === 'Hook Impact'));
    assert.ok(res.samples.some((s) => s.sourceHint === 'Outro Logo'));
  });

  it('builds studio slate metadata and summarizes exposure telemetry', () => {
    const project = createStarEditIntroProject();
    const meta = buildContactSheetHeaderMeta(project, 'Full Sequence', 4, 3);
    assert.equal(meta.title, project.project.title);
    assert.ok(meta.specLine.includes('4×3'));
    assert.ok(meta.rangeLine.includes('Full Sequence'));

    const summary = summarizeSheetExposure([
      { exposure: { avgIre: 42, peakIre: 78, status: 'safe' } },
      { exposure: { avgIre: 76, peakIre: 94, status: 'hot' } },
      { exposure: { avgIre: 88, peakIre: 100, status: 'clipped' } },
      { exposure: { avgIre: 6, peakIre: 18, status: 'dark' } },
    ]);
    assert.deepEqual(summary, {
      safeCount: 1,
      darkCount: 1,
      hotCount: 1,
      clippedCount: 1,
      avgPeakIre: 72.5,
    });
  });

  it('formats copyable QA timestamp notes with timecodes and IRE status', () => {
    const text = formatContactSheetTimestampsCopy(
      [
        {
          timeSec: 1.5,
          frame: 45,
          label: 'Intro · 1.50s (f45)',
          exposure: { avgIre: 44, peakIre: 82.4, status: 'safe' },
        },
      ],
      30,
    );
    assert.equal(text, '#1 [00:01:15] Intro · 1.50s (f45) · 82 IRE (SAFE)');
  });
});
