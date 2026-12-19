import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseProjectDocument } from '../schema/projectSchema';
import { validateTimeline } from '../schema/validator';
import {
  computeAudioClipPlaybackParams,
  computeDialogueDuckIntervals,
  computeSfxSafetyGain,
  shouldUseProceduralBgmFallback,
  synthesizeSfxWav,
} from '../engine/audioEngine';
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

    assert.ok(bgTrack && bgTrack.clips.length === 7);
    assert.ok(platesTrack && platesTrack.clips.length === 7);
    assert.ok(stage3dTrack && stage3dTrack.clips.length === 7);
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

  it('never falls back to procedural tu-tu BGM for file-backed tracks and ducks/balances cinema SFX cleanly', () => {
    const intro = createStarEditIntroProject();
    const bgmClip = intro.tracks.find((t) => t.id === 'track_bgm')!.clips[0];
    const bgmAsset = intro.assets.find((a) => a.id === bgmClip.assetId);
    assert.ok(bgmAsset);

    // Real MP3/WAV/data assets must NEVER trigger the procedural BGM synth while loading or decoding
    assert.equal(shouldUseProceduralBgmFallback(false, bgmAsset!.path), false);
    assert.equal(shouldUseProceduralBgmFallback(true, bgmAsset!.path), false);
    assert.equal(shouldUseProceduralBgmFallback(false, 'data:audio/mp3;base64,AAA='), false);
    assert.equal(shouldUseProceduralBgmFallback(false, '/api/assets/file/track.mp3'), false);
    // Explicit procedural:// tracks may still synthesize ambient backing
    assert.equal(shouldUseProceduralBgmFallback(false, 'procedural://bgm/ambient'), true);
    assert.equal(shouldUseProceduralBgmFallback(true, 'procedural://bgm/ambient'), false);

    // SFX gain staging ducks under dialogue and keeps micro-clicks delicate
    const tickIdle = computeSfxSafetyGain(-5.0, -7.5, 'ui_tick', false);
    const tickDuringVo = computeSfxSafetyGain(-5.0, -7.5, 'ui_tick', true);
    const dropIdle = computeSfxSafetyGain(-1.5, -7.5, 'sub_drop', false);
    assert.ok(tickDuringVo < tickIdle, 'SFX should duck while dialogue is active');
    assert.ok(tickIdle < dropIdle, 'UI micro-clicks should sit softer than cinema sub impacts');
    assert.ok(dropIdle <= 0.32, 'SFX peak gain stays broadcast-safe');

    // Demo SFX track uses short crisp tactile clicks and balanced bus level
    const sfxTrack = intro.tracks.find((t) => t.id === 'track_sfx')!;
    assert.ok(sfxTrack.gainDb <= -6.0);
    const ticks = sfxTrack.clips.filter((c) => c.assetId === 'intro_sfx_tick');
    assert.ok(ticks.length > 0 && ticks.every((c) => c.durationSec <= 0.18));

    // All 4 offline WAV presets produce valid non-empty RIFF/WAVE payloads
    for (const preset of ['sub_drop', 'whoosh', 'ui_tick', 'glitch_riser'] as const) {
      const dur = preset === 'ui_tick' ? 0.14 : 0.8;
      const wav = synthesizeSfxWav(preset, dur, 11025);
      assert.ok(wav.bytes.length > 44 + 1000, `${preset} WAV too short`);
      assert.ok(wav.dataUrl.startsWith('data:audio/wav;base64,'));
    }
  });

  it('showcases all 4 3D optical stages, synced signature transitions, natural BGM outro, and studio mastering EQ', () => {
    const intro = createStarEditIntroProject();
    const bgTrack = intro.tracks.find((t) => t.id === 'track_bg')!;
    const platesTrack = intro.tracks.find((t) => t.id === 'track_plates')!;
    const stage3dTrack = intro.tracks.find((t) => t.id === 'track_3d')!;
    const mographTrack = intro.tracks.find((t) => t.id === 'track_mograph')!;
    const bgmOutro = intro.tracks.find((t) => t.id === 'track_bgm')!.clips[1];

    // All 4 distinct 3D presets appear across the 6 chapters
    const used3d = new Set(stage3dTrack.clips.map((c) => c.scene3dPreset));
    assert.deepEqual(
      used3d,
      new Set(['extruded_title_3d', 'particle_nebula', 'orbital_torus', 'crystalline_monolith']),
    );

    // Every WebGL2 background cut uses a matching transition on the foreground cinema plate
    const plateTransitions = new Set<string>();
    for (const bgClip of bgTrack.clips) {
      if (!bgClip.transitionOut) continue;
      const cutTime = bgClip.startSec + bgClip.durationSec;
      const plate = platesTrack.clips.find((p) => Math.abs(p.startSec + p.durationSec - cutTime) < 0.05);
      assert.ok(plate && plate.transitionOut);
      assert.equal(plate.transitionOut.type, bgClip.transitionOut.type);
      plateTransitions.add(plate.transitionOut.type);
    }
    assert.ok(plateTransitions.size >= 4, 'Expected diverse signature transitions across acts');

    // Jade Horizon outro uses the real tail of the 63.84s MP3 (no jarring restart from 0.0s)
    assert.ok((bgmOutro.sourceOffsetSec ?? 0) >= 50);
    assert.ok((bgmOutro.sourceOffsetSec ?? 0) + bgmOutro.durationSec <= 63.84);

    // All mid-film walkthrough & KPI cards animate smoothly in and out via opacity keyframes
    const midCards = mographTrack.clips.filter(
      (c) => c.templateId === 'studio_ui_walkthrough' || c.templateId === 'kpi_metric_cards',
    );
    assert.ok(midCards.every((c) => (c.keyframes?.['transform.opacity']?.length ?? 0) >= 4));

    // All 7 Cinema Plates use smooth Steadicam drift rotation & keyframed scale/opacity
    assert.ok(
      platesTrack.clips.every(
        (c) =>
          (c.keyframes?.['transform.rotationDeg']?.length ?? 0) >= 2 &&
          (c.keyframes?.['transform.opacity']?.length ?? 0) >= 3,
      ),
    );

    // Beat drop plate pairs optical bloom with beat-triggered chromatic aberration
    const dropPlate = platesTrack.clips.find((c) => c.id === 'intro_plate_6_prism');
    assert.ok(dropPlate?.effects?.some((e) => e.type === 'optical_bloom' && e.enabled));
    assert.ok(dropPlate?.effects?.some((e) => e.type === 'chromatic_glitch' && e.triggerSecs?.includes(0.02)));

    // All 7 3D Optical Stage clips feature keyframed scale & opacity arcs with spatial framing
    assert.ok(
      stage3dTrack.clips.every(
        (c) =>
          (c.keyframes?.['transform.scale']?.length ?? 0) >= 3 &&
          (c.keyframes?.['transform.opacity']?.length ?? 0) >= 4,
      ),
    );
    const sfxTrack = intro.tracks.find((t) => t.id === 'track_sfx')!;
    assert.ok(sfxTrack.clips.length >= 19);

    // Studio 4-band mastering EQ is enabled cleanly
    assert.equal(intro.audioMaster.eq?.enabled, true);
  });
});
