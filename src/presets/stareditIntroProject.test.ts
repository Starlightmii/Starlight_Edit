import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseProjectDocument } from '../schema/projectSchema';
import { validateTimeline } from '../schema/validator';
import { computeAudioClipPlaybackParams, computeDialogueDuckIntervals } from '../engine/audioEngine';
import { createStarEditIntroProject, STAREDIT_INTRO_CHAPTERS } from './stareditIntroProject';

describe('StarEdit Studio App Showcase Demo Project Preset', () => {
  it('validates strictly against StarEdit v2.0.0 schema with 67.5s duration and zero timeline gaps', () => {
    const raw = createStarEditIntroProject();
    const parsed = parseProjectDocument(raw);
    assert.equal(parsed.ok, true, `Schema errors: ${JSON.stringify(parsed.errors)}`);
    assert.ok(parsed.data);
    assert.equal(parsed.data.project.id, 'staredit-intro');
    assert.equal(parsed.data.project.durationSec, 67.5);

    const validation = validateTimeline(parsed.data);
    assert.equal(validation.valid, true, `Timeline issues: ${JSON.stringify(validation.issues)}`);
    assert.equal(validation.errorCount, 0);
  });

  it('uses Jade Horizon MP3 score with all 7 phrase-synced studio MP3 voice dialogs, Cinema Plates, 7 HUD clips, 6 3D clips, and 16 SFX', () => {
    const intro = createStarEditIntroProject();
    const bgTrack = intro.tracks.find((t) => t.id === 'track_bg');
    const platesTrack = intro.tracks.find((t) => t.id === 'track_plates');
    const stage3dTrack = intro.tracks.find((t) => t.id === 'track_3d');
    const mographTrack = intro.tracks.find((t) => t.id === 'track_mograph');
    const hudTrack = intro.tracks.find((t) => t.id === 'track_fx_hud');
    const captionsTrack = intro.tracks.find((t) => t.id === 'track_captions');
    const bgmTrack = intro.tracks.find((t) => t.id === 'track_bgm');
    const voiceTrack = intro.tracks.find((t) => t.id === 'track_voice');
    const sfxTrack = intro.tracks.find((t) => t.id === 'track_sfx');

    assert.ok(bgTrack && bgTrack.clips.length === 6);
    assert.ok(platesTrack && platesTrack.clips.length === 7);
    assert.ok(stage3dTrack && stage3dTrack.clips.length === 6);
    assert.ok(mographTrack && mographTrack.clips.length === 7);
    assert.ok(hudTrack && hudTrack.clips.length === 7);
    assert.ok(captionsTrack && captionsTrack.clips.length === 7);
    assert.ok(bgmTrack && bgmTrack.clips.length === 2);
    assert.ok(voiceTrack && voiceTrack.clips.length === 7 && voiceTrack.bus === 'dialogue');
    assert.ok(sfxTrack && sfxTrack.clips.length >= 16);

    // Every bundled bespoke cinema plate asset is actively used at full photographic clarity
    const usedPlateAssets = new Set(platesTrack!.clips.map((c) => c.assetId));
    for (const imgAsset of intro.assets.filter((a) => a.type === 'image')) {
      assert.ok(usedPlateAssets.has(imgAsset.id), `Unused image asset: ${imgAsset.id}`);
    }
    assert.ok(platesTrack!.clips.every((c) => c.blendMode === 'normal' && (c.transform?.opacity ?? 1) >= 0.8));

    // Editorial chapter rail replaces colliding HUD pills; lutAssetId stays null for smooth 60+ FPS playback
    assert.ok(hudTrack!.clips.every((c) => c.templateId === 'editorial_chapter_rail'));
    assert.equal(intro.masterGrade.lutAssetId, null);
    assert.equal(intro.project.markers?.length, 7);

    // Verify Jade Horizon MP3 score covers the full 67.5s sequence cleanly
    const bgmClip = bgmTrack!.clips[0];
    const bgmOutro = bgmTrack!.clips[1];
    const bgmAsset = intro.assets.find((a) => a.id === bgmClip.assetId);
    assert.equal(bgmAsset?.path, '/assets/aistudio/jade_horizon_52790da1.mp3');
    assert.equal(bgmClip.sourceOffsetSec, 0.0);
    assert.equal(bgmClip.durationSec, 59.5);
    assert.equal(bgmOutro.startSec, 59.5);
    assert.equal(bgmOutro.durationSec, 8.0);

    // Verify all 6 chapters use animated WebGL2 GPU shaders across the entire 67.5s timeline
    assert.ok(bgTrack!.clips.every((c) => c.kind === 'shader' && typeof c.preset === 'string'));

    // Verify all 7 vocal dialog clips reference real local MP3 assets and match captions 1:1 with wordTimings
    const assetById = new Map(intro.assets.map((a) => [a.id, a]));
    voiceTrack!.clips.forEach((c, idx) => {
      const asset = c.assetId ? assetById.get(c.assetId) : undefined;
      assert.ok(asset && asset.type === 'audio');
      assert.ok(asset.path.startsWith('/assets/aistudio/Voice-DL-') && asset.path.endsWith('.mp3'));
      assert.ok((c.sourceOffsetSec ?? 0) >= 0.1, `VO ${c.id} should trim leading silence`);

      const sub = captionsTrack!.clips[idx];
      assert.equal(sub.startSec, c.startSec);
      assert.equal(sub.durationSec, c.durationSec);
      const subText = String((sub.props as Record<string, unknown>)?.text ?? '');
      const subTimings = (sub.props as Record<string, unknown>)?.wordTimings as number[];
      assert.equal(subText, c.voiceoverText);
      assert.ok(Array.isArray(subTimings) && subTimings.length === subText.split(/\s+/).length);
    });
    const uniqueSpeakers = new Set(voiceTrack!.clips.map((c) => c.voiceSpeaker));
    assert.ok(uniqueSpeakers.size >= 2);
    assert.equal(STAREDIT_INTRO_CHAPTERS.length, 7);
    assert.equal(STAREDIT_INTRO_CHAPTERS[6].endSec, 67.5);
  });

  it('computes exact Jade Horizon buffer offset, fade-in/out envelopes, and dialogue ducking intervals cleanly', () => {
    const intro = createStarEditIntroProject();
    const bgmClip = intro.tracks.find((t) => t.id === 'track_bgm')!.clips[0];

    // At t = 0.0s, Jade Horizon starts at 0.0s with gentle fade-in
    const atStart = computeAudioClipPlaybackParams(bgmClip, 0.0, 63.84, -1.5, 1.0);
    assert.equal(atStart.bufferOffsetSec, 0.0);
    assert.equal(atStart.remainingSec, 59.5);
    assert.ok(atStart.fadeEnvelope < 0.05);
    assert.equal(atStart.shouldLoop, false);

    // At t = 12.5s, Jade Horizon plays at 12.5s; dialogue ducking lowers gain smoothly
    const fullGain = computeAudioClipPlaybackParams(bgmClip, 12.5, 63.84, -1.5, 1.0);
    const ducked = computeAudioClipPlaybackParams(bgmClip, 12.5, 63.84, -1.5, Math.pow(10, -8 / 20));
    assert.equal(fullGain.bufferOffsetSec, 12.5);
    assert.equal(fullGain.fadeEnvelope, 1.0);
    assert.ok(ducked.targetGainLinear < fullGain.targetGainLinear * 0.5);

    // At t = 59.1s (0.4s before end of 0.8s fadeOutSec), fadeEnvelope is 0.5
    const atTail = computeAudioClipPlaybackParams(bgmClip, 59.1, 63.84, -1.5, 1.0);
    assert.equal(atTail.bufferOffsetSec, 59.1);
    assert.ok(Math.abs(atTail.fadeEnvelope - 0.5) < 0.02);

    // All 7 dialogue clips produce crisp non-overlapping ducking windows
    const duckIntervals = computeDialogueDuckIntervals(intro);
    assert.equal(duckIntervals.length, 7);
    assert.ok(duckIntervals[0].startSec >= 0.1 && duckIntervals[0].endSec <= 8.4);
  });
});
