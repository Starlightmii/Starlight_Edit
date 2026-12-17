import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSliderPitch,
  computeSpatialPan,
  generateStudioRoomImpulseData,
  getThemeSoundProfile,
  StudioUiSoundEngine,
  THEME_SOUND_PROFILES,
  type UiSoundEvent,
} from './uiSoundEngine';
import { UI_SOUND_DATA_URIS } from './uiSoundBank';
import type { StudioThemeId } from '../store/settingsStore';

const ALL_FIVE_THEMES: StudioThemeId[] = [
  'pitch-black',
  'studio-dark',
  'studio-light',
  'neo-anime',
  'liquid-glass',
];

const ALL_EVENTS: UiSoundEvent[] = [
  'hover',
  'click',
  'tab',
  'toggle',
  'toggleOn',
  'toggleOff',
  'sliderTick',
  'modalOpen',
  'modalClose',
  'play',
  'pause',
  'undo',
  'redo',
  'themeSwitch',
  'success',
  'introChime',
];

describe('uiSoundEngine physical-modeling DSP & hybrid studio audio profiles', () => {
  it('defines 5 distinct physical DSP material profiles and valid hybrid CC0 samples across all 16 events', () => {
    const keys = Object.keys(THEME_SOUND_PROFILES) as StudioThemeId[];
    assert.equal(keys.length, 5);

    const clickSamples = new Set<string>();
    const synthKinds = new Set<string>();
    for (const id of ALL_FIVE_THEMES) {
      const profile = getThemeSoundProfile(id);
      assert.equal(profile.themeId, id);
      assert.ok(profile.signatureName.length > 3);
      assert.ok(profile.sourceCredit.includes('Physical DSP'));
      assert.ok(profile.baseFreqHz > 100);
      assert.ok(profile.chordHz.length >= 4);
      assert.ok(profile.acousticFilter.frequencyHz >= 200);
      assert.ok(profile.dsp.modalRatios.length >= 3);
      assert.equal(profile.dsp.modalRatios.length, profile.dsp.modalGains.length);
      assert.ok(profile.dsp.bodyDecayMs >= 40);
      assert.ok(profile.dsp.transientFreqHz >= 1000);
      synthKinds.add(profile.dsp.synthesisKind);

      for (const evt of ALL_EVENTS) {
        const sampleId = profile.samples[evt];
        const uri = UI_SOUND_DATA_URIS[sampleId];
        assert.ok(
          typeof uri === 'string' && uri.startsWith('data:audio/'),
          `Expected valid data:audio URI for ${id}.${evt} (${sampleId})`,
        );
      }
      clickSamples.add(profile.samples.click);
    }

    assert.equal(clickSamples.size, 5);
    assert.equal(synthKinds.size, 5);
    const uniqueFreqs = new Set(ALL_FIVE_THEMES.map((id) => THEME_SOUND_PROFILES[id].baseFreqHz));
    const uniqueNames = new Set(ALL_FIVE_THEMES.map((id) => THEME_SOUND_PROFILES[id].signatureName));
    assert.equal(uniqueFreqs.size, 5);
    assert.equal(uniqueNames.size, 5);

    // Liquid Glass uses true quartz modal physics & lush room send
    assert.ok(THEME_SOUND_PROFILES['liquid-glass'].dsp.modalRatios[1] > 2.7);
    assert.ok(THEME_SOUND_PROFILES['liquid-glass'].dsp.roomSendWet >= 0.3);
    // Neo-Tokyo Anime uses 2-operator FM synthesis
    assert.ok(THEME_SOUND_PROFILES['neo-anime'].dsp.fmModRatio >= 2.0);
    assert.ok(THEME_SOUND_PROFILES['neo-anime'].dsp.fmIndex >= 2.0);
  });

  it('generates deterministic decorrelated stereo early-reflections impulse response buffers', () => {
    const irA = generateStudioRoomImpulseData(48000, 0.145);
    const irB = generateStudioRoomImpulseData(48000, 0.145);
    assert.equal(irA.length, Math.round(48000 * 0.145));
    assert.equal(irA.left.length, irA.length);
    assert.equal(irA.right.length, irA.length);

    // Deterministic output across invocations
    assert.equal(irA.left[312], irB.left[312]);
    assert.equal(irA.right[538], irB.right[538]);

    // Stereo channels are decorrelated and remain within [-1, 1]
    let diffCount = 0;
    for (let i = 0; i < irA.length; i++) {
      assert.ok(irA.left[i] >= -1 && irA.left[i] <= 1);
      assert.ok(irA.right[i] >= -1 && irA.right[i] <= 1);
      if (Math.abs(irA.left[i] - irA.right[i]) > 1e-6) diffCount++;
    }
    assert.ok(diffCount > irA.length * 0.8);

    // Exponential decay: tail energy is far lower than early reflections
    const earlyPeak = Math.max(...Array.from(irA.left.slice(0, 1200)).map(Math.abs));
    const tailPeak = Math.max(...Array.from(irA.left.slice(-800)).map(Math.abs));
    assert.ok(earlyPeak > tailPeak * 5);
  });

  it('computes ergonomic stereo spatial panning and rotary slider pitch cleanly', () => {
    assert.equal(computeSpatialPan(0, 1440), -0.52);
    assert.equal(computeSpatialPan(720, 1440), 0);
    assert.equal(computeSpatialPan(1440, 1440), 0.52);
    assert.equal(computeSpatialPan(-200, 1440), -0.52);
    assert.equal(computeSpatialPan(500, 0), 0);

    assert.equal(computeSliderPitch(0), 0.86);
    assert.equal(computeSliderPitch(0.5), 1.02);
    assert.equal(computeSliderPitch(1), 1.18);
    assert.equal(computeSliderPitch(-2), 0.86);
    assert.equal(computeSliderPitch(9), 1.18);
  });

  it('safely no-ops in headless Node environments without throwing', () => {
    const engine = new StudioUiSoundEngine();
    engine.preloadTheme('liquid-glass');
    assert.equal(engine.play('click', 'neo-anime', 0.5, { pan: -0.3, engineMode: 'dsp-synth' }), false);
    assert.equal(engine.play('hover', 'pitch-black', 0.5, { pan: 0.25, engineMode: 'hybrid' }), false);
    assert.equal(engine.play('sliderTick', 'studio-dark', 0.5, { pitchMultiplier: 1.1 }), false);
    assert.equal(engine.play('themeSwitch', 'liquid-glass', 0.6), false);
    assert.equal(engine.play('introChime', 'pitch-black', 0), false);
    const wave = new Float32Array(64);
    assert.equal(engine.getWaveformSamples(wave), false);
    engine.dispose();
  });
});
