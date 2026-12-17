import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPhraseSyncedWordTimings,
  estimateWordSpokenWeight,
  getStepChapterTarget,
  layoutBroadcastCaptionLines,
  resolveActiveCaptionWordIndex,
  resolveActiveMarkerChapter,
} from './captionSync';

describe('captionSync — Phrase-locked vocal-to-caption synchronization', () => {
  it('assigns minimal weight to punctuation dashes and higher weight to multi-syllable words', () => {
    assert.ok(estimateWordSpokenWeight('—') < 0.3);
    assert.ok(estimateWordSpokenWeight('deterministic') > estimateWordSpokenWeight('a'));
    assert.ok(estimateWordSpokenWeight('timeline.') > estimateWordSpokenWeight('timeline'));
  });

  it('builds monotonic phrase-locked word timestamps honoring real MP3 pause gaps', () => {
    const { text, wordTimings } = buildPhraseSyncedWordTimings([
      { text: 'Welcome to StarEdit Studio', startSec: 0.0, endSec: 2.28 },
      { text: '—', startSec: 2.28, endSec: 2.71 },
      { text: 'your real-time WebGL video editor', startSec: 2.71, endSec: 5.67 },
      { text: 'running right in the browser.', startSec: 6.04, endSec: 8.01 },
    ]);

    const words = text.split(/\s+/);
    assert.equal(words.length, wordTimings.length);
    for (let i = 1; i < wordTimings.length; i++) {
      assert.ok(wordTimings[i] >= wordTimings[i - 1], `Non-monotonic timing at ${i}`);
    }

    // "your" starts at exact post-pause onset 2.71s
    const yourIdx = words.indexOf('your');
    assert.equal(wordTimings[yourIdx], 2.71);

    // "running" starts at exact post-pause onset 6.04s
    const runningIdx = words.indexOf('running');
    assert.equal(wordTimings[runningIdx], 6.04);

    // Active word lookup tracks exact spoken boundaries
    assert.equal(resolveActiveCaptionWordIndex(words, 0.05, 8.15, wordTimings), 0);
    assert.equal(resolveActiveCaptionWordIndex(words, 2.72, 8.15, wordTimings), yourIdx);
    assert.equal(resolveActiveCaptionWordIndex(words, 6.06, 8.15, wordTimings), runningIdx);
    assert.equal(resolveActiveCaptionWordIndex(words, 8.0, 8.15, wordTimings), words.length - 1);
  });

  it('falls back gracefully to weighted word sync when wordTimings are omitted', () => {
    const words = ['Zero', 'lag,', 'automatic', 'sidechain', 'audio', 'ducking.'];
    assert.equal(resolveActiveCaptionWordIndex(words, 0.0, 4.0), 0);
    assert.equal(resolveActiveCaptionWordIndex(words, 3.9, 4.0), words.length - 1);
  });

  it('breaks long subtitles into 2 visually balanced lines without single-word orphans', () => {
    const shortLayout = layoutBroadcastCaptionLines([90, 60, 120, 80], 12, 600);
    assert.equal(shortLayout.lines.length, 1);
    assert.equal(shortLayout.fitRatio, 1);

    const longWidths = [95, 70, 90, 95, 45, 95, 90, 40, 100, 75, 110, 55, 85, 115, 100, 110, 65, 55, 95];
    const longLayout = layoutBroadcastCaptionLines(longWidths, 10, 980);
    assert.equal(longLayout.lines.length, 2);
    assert.ok(longLayout.lines[0].length >= 2 && longLayout.lines[1].length >= 2);
    assert.equal(longLayout.lines[0].length + longLayout.lines[1].length, longWidths.length);
    assert.ok(Math.abs(longLayout.lineWidths[0] - longLayout.lineWidths[1]) < 140);
  });

  it('resolves active chapter and prev/next step targets across project markers', () => {
    const markers = [
      { id: 'm1', timeSec: 0.0, label: '01 Meet', color: '#38BDF8' },
      { id: 'm2', timeSec: 8.5, label: '02 Workspace', color: '#38BDF8' },
      { id: 'm3', timeSec: 18.0, label: '03 Timeline', color: '#F59E0B' },
    ];
    assert.equal(resolveActiveMarkerChapter(markers, 10.2).index, 1);
    assert.equal(getStepChapterTarget(markers, 8.5, 'next')?.id, 'm3');
    assert.equal(getStepChapterTarget(markers, 18.2, 'prev')?.id, 'm2');
    assert.equal(getStepChapterTarget(markers, 20.0, 'prev')?.id, 'm3');
  });
});

