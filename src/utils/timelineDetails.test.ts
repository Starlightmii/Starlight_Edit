import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackCodes,
  computeRulerTicks,
  formatCompactDuration,
  formatGainDb,
  summarizeClipDetails,
  summarizeSequenceDetails,
  summarizeTrackDetails,
} from './timelineDetails';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import type { Asset } from '../schema/projectSchema';

describe('timelineDetails rich NLE telemetry helpers', () => {
  it('assigns standard NLE channel codes (V1, V2, 3D1, V3, V4, V5, A1, A2, A3) and summarizes tracks', () => {
    const project = createStarEditIntroProject();
    const codes = buildTrackCodes(project.tracks);

    assert.equal(codes['track_bg'], 'V1');
    assert.equal(codes['track_3d'], '3D1');
    assert.equal(codes['track_mograph'], 'V3');
    assert.equal(codes['track_captions'], 'V5');
    assert.equal(codes['track_bgm'], 'A1');
    assert.equal(codes['track_voice'], 'A2');
    assert.equal(codes['track_sfx'], 'A3');

    const bgSummary = summarizeTrackDetails(project.tracks[0], codes['track_bg']);
    assert.equal(bgSummary.clipCount, 7);
    assert.equal(bgSummary.coverageSec, 67.5);
    assert.match(bgSummary.metaLine, /7 clips · 1m08s/);

    const bgmTrack = project.tracks.find((t) => t.id === 'track_bgm')!;
    const bgmSummary = summarizeTrackDetails(bgmTrack, codes['track_bgm']);
    assert.match(bgmSummary.metaLine, /2 clips/);
    assert.match(bgmSummary.metaLine, /BGM/);
  });

  it('extracts filmstrip thumbnail, keyframes, transitions, effects, voiceover tags, and audio offset', () => {
    const project = createStarEditIntroProject();
    const assetMap = new Map<string, Asset>(project.assets.map((a) => [a.id, a]));

    // 1. Animated WebGL2 shader clip on V1 with transitionOut
    const shaderClip = project.tracks[0].clips[0];
    const shaderDetail = summarizeClipDetails(shaderClip, project.project.fps, assetMap, 'smpte');
    assert.equal(shaderDetail.shortTag, 'GLSL');
    assert.equal(shaderDetail.durationLabel, '8.5s');
    assert.equal(shaderDetail.framesLabel, '255f');
    assert.ok(shaderDetail.transitionLabel?.includes('Prism Sweep'));

    // 2. Motion template clip with enabled VFX effects & keyframes
    const mographTrack = project.tracks.find((t) => t.id === 'track_mograph')!;
    const titleClip = mographTrack.clips[0];
    const titleDetail = summarizeClipDetails(titleClip, project.project.fps, assetMap, 'smpte');
    assert.equal(titleDetail.shortTag, 'GFX');
    assert.ok(titleDetail.keyframeCount >= 2);
    assert.ok(titleDetail.activeEffects.length >= 1);
    assert.ok(titleDetail.inlineTokens.some((tok) => tok.startsWith('FX ')));

    // 3. Audio BGM clip (Jade Horizon) with gain & fade info
    const bgmTrack = project.tracks.find((t) => t.id === 'track_bgm')!;
    const bgmDetail = summarizeClipDetails(bgmTrack.clips[0], project.project.fps, assetMap, 'seconds');
    assert.equal(bgmDetail.shortTag, 'AUD');
    assert.ok(bgmDetail.gainLabel?.includes('dB'));
    assert.ok(bgmDetail.sourceDetail.includes('Jade Horizon'));
    assert.ok(bgmDetail.rangeLabel.includes('0.00s → 59.50s'));

    // 4. Voiceover dialog clip exposes VO tag & script preview
    const voiceTrack = project.tracks.find((t) => t.id === 'track_voice')!;
    const voDetail = summarizeClipDetails(voiceTrack.clips[0], project.project.fps, assetMap, 'smpte');
    assert.equal(voDetail.shortTag, 'VO');
    assert.equal(voDetail.kindLabel, 'Voice Dialog');
    assert.ok(voDetail.sourceDetail.includes('StarEdit Studio'));
  });

  it('computes broadcast ruler major + minor sub-ticks and formats sequence summary cleanly', () => {
    const project = createStarEditIntroProject();
    const ticks = computeRulerTicks(30, 48, 30, 'smpte');
    const majors = ticks.filter((t) => t.isMajor);
    const minors = ticks.filter((t) => !t.isMajor);

    assert.ok(majors.length >= 15);
    assert.ok(minors.length >= 15);
    assert.equal(majors[0].label, '00:00');
    assert.equal(majors[1].label, '00:02');

    const seqSummary = summarizeSequenceDetails(project);
    assert.match(seqSummary, /9 Tracks/);
    assert.match(seqSummary, /67\.5s/);
    assert.match(seqSummary, /1920×1080/);
    assert.match(seqSummary, /124 BPM/);

    assert.equal(formatCompactDuration(4), '4.0s');
    assert.equal(formatCompactDuration(75), '1m15s');
    assert.equal(formatGainDb(0), '0 dB');
    assert.equal(formatGainDb(-4.5), '-4.5 dB');
    assert.equal(formatGainDb(3), '+3.0 dB');
  });
});
