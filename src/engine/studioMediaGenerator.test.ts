import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodePcmToWavBytes,
  synthesizeSfxWav,
  synthesizeStudioMusicWav,
} from './audioEngine';
import {
  generateStudioMusicAsset,
  generateStudioSfxAsset,
  hashPromptSeed,
  IMAGE_STYLE_OPTIONS,
  MUSIC_THEME_OPTIONS,
  VIDEO_MOTION_OPTIONS,
} from './studioMediaGenerator';

describe('Local Studio Audio WAV Synthesizer & Media Generator', () => {
  it('encodes Float32 PCM samples into a valid RIFF/WAVE 16-bit header', () => {
    const samples = new Float32Array(1000);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.sin((i / 22050) * Math.PI * 2 * 440) * 0.5;
    }
    const bytes = encodePcmToWavBytes(samples, 22050);
    assert.equal(bytes.length, 44 + samples.length * 2);
    assert.equal(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]), 'RIFF');
    assert.equal(String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]), 'WAVE');
    assert.equal(String.fromCharCode(bytes[36], bytes[37], bytes[38], bytes[39]), 'data');
  });

  it('synthesizes non-silent playable WAV music tracks across themes', () => {
    const res = synthesizeStudioMusicWav('optical_synthwave', 3, 120, 11025);
    assert.ok(res.bytes.length > 44 + 20000);
    assert.ok(res.dataUrl.startsWith('data:audio/wav;base64,'));
    let energy = 0;
    for (let i = 44; i < res.bytes.length; i += 40) {
      energy += res.bytes[i];
    }
    assert.ok(energy > 0, 'WAV music payload should contain audible signal');
  });

  it('synthesizes playable WAV sound effects and creates valid StarEdit assets', () => {
    const sfx = synthesizeSfxWav('sub_drop', 0.8, 11025);
    assert.ok(sfx.dataUrl.startsWith('data:audio/wav;base64,'));
    assert.equal(sfx.durationSec, 0.8);

    const musicAsset = generateStudioMusicAsset('crystal_horizon', 4, 112);
    assert.equal(musicAsset.asset.type, 'audio');
    assert.ok(musicAsset.asset.path.startsWith('data:audio/wav;base64,'));

    const sfxAsset = generateStudioSfxAsset('whoosh', 0.9);
    assert.equal(sfxAsset.asset.type, 'sfx');
    assert.equal(sfxAsset.asset.sfxPreset, 'whoosh');
  });

  it('hashes prompt seeds deterministically and exposes complete generator catalogs', () => {
    assert.equal(hashPromptSeed('Nebula Prism'), hashPromptSeed('  nebula prism '));
    assert.notEqual(hashPromptSeed('Nebula Prism'), hashPromptSeed('Crimson Canyon'));
    assert.ok(IMAGE_STYLE_OPTIONS.length >= 5);
    assert.ok(VIDEO_MOTION_OPTIONS.length >= 4);
    assert.ok(MUSIC_THEME_OPTIONS.length >= 4);
  });
});
