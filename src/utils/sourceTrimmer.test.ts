import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  buildSubclipPlacement,
  clampSourceRange,
  generateDeterministicWaveformBars,
  isNonBrowserProceduralPath,
  markSourceIn,
  markSourceOut,
  resolveProceduralSfxPreset,
} from './sourceTrimmer';

test('clampSourceRange and markSourceIn/Out enforce valid non-overlapping bounds', () => {
  const base = { inSec: 0, outSec: 20, playheadSec: 5, totalDurationSec: 20 };
  const markedIn = markSourceIn(base, 8);
  assert.equal(markedIn.inSec, 8);
  assert.equal(markedIn.outSec, 20);
  assert.equal(markedIn.playheadSec, 8);

  const markedOut = markSourceOut(markedIn, 14);
  assert.equal(markedOut.inSec, 8);
  assert.equal(markedOut.outSec, 14);

  // Pushing Out before In pulls In backward cleanly while honoring minSpanSec
  const pulled = markSourceOut(markedOut, 3);
  assert.equal(pulled.outSec, 3);
  assert.ok(pulled.inSec <= 2.6);

  const clamped = clampSourceRange(10, 9.9, 10, 0.4);
  assert.equal(clamped.durationSec, 0.4);
});

test('generateDeterministicWaveformBars produces consistent normalized bar amplitudes', () => {
  const a = generateDeterministicWaveformBars('jade_horizon', 36);
  const b = generateDeterministicWaveformBars('jade_horizon', 36);
  assert.equal(a.length, 36);
  assert.deepEqual(a, b);
  assert.ok(a.every((v) => v >= 0.16 && v <= 1));
});

test('buildSubclipPlacement inserts trimmed audio subclip with exact sourceOffsetSec and durationSec', () => {
  const project = createStarEditIntroProject();
  const bgmAsset = project.assets.find((a) => a.type === 'audio');
  assert.ok(bgmAsset, 'expected an audio asset in default project');

  const res = buildSubclipPlacement(project, bgmAsset, {
    inSec: 10,
    outSec: 18,
    atTimeSec: 4.5,
    mode: 'playhead',
    idSuffix: 'test1',
  });
  assert.ok(res);
  assert.equal(res.startSec, 4.5);
  assert.equal(res.durationSec, 8);
  assert.match(res.label, /00:10\.0→00:18\.0/);

  const track = res.project.tracks.find((t) => t.id === res.trackId);
  const inserted = track?.clips.find((c) => c.id === res.clipId);
  assert.ok(inserted);
  assert.equal(inserted.sourceOffsetSec, 10);
  assert.equal(inserted.durationSec, 8);
  // Original project remains unmutated
  const origTrack = project.tracks.find((t) => t.id === res.trackId);
  assert.equal(origTrack?.clips.some((c) => c.id === res.clipId), false);
});

test('buildSubclipPlacement inserts image plate at playhead or appends cleanly', () => {
  const project = createStarEditIntroProject();
  const imgAsset = project.assets.find((a) => a.type === 'image');
  assert.ok(imgAsset, 'expected an image asset in default project');

  const atPlayhead = buildSubclipPlacement(project, imgAsset, {
    inSec: 0,
    outSec: 6,
    atTimeSec: 2.0,
    mode: 'playhead',
    idSuffix: 'img1',
  });
  assert.ok(atPlayhead);
  assert.equal(atPlayhead.startSec, 2.0);
  assert.equal(atPlayhead.durationSec, 6);

  const appended = buildSubclipPlacement(project, imgAsset, {
    inSec: 0,
    outSec: 5,
    atTimeSec: 2.0,
    mode: 'append',
    idSuffix: 'img2',
  });
  assert.ok(appended);
  assert.ok(appended.startSec > 20, 'append mode should place clip after existing track end');
});

test('isNonBrowserProceduralPath and resolveProceduralSfxPreset resolve procedural SFX URLs safely', () => {
  assert.equal(isNonBrowserProceduralPath('procedural://sfx/sub_drop'), true);
  assert.equal(isNonBrowserProceduralPath('/assets/audio/theme.wav'), false);
  assert.equal(isNonBrowserProceduralPath(undefined), false);

  assert.equal(resolveProceduralSfxPreset({ path: 'procedural://sfx/sub_drop' }), 'sub_drop');
  assert.equal(resolveProceduralSfxPreset({ path: 'procedural://sfx/whoosh' }), 'whoosh');
  assert.equal(resolveProceduralSfxPreset({ path: 'procedural://sfx/unknown', sfxPreset: 'ui_tick' }), 'ui_tick');
  assert.equal(resolveProceduralSfxPreset({ path: '/assets/music.mp3' }), null);
});
