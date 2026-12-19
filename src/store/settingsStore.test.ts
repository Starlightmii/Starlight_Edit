import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCENT_PRESETS,
  buildStudioCssVariables,
  clampPreferences,
  DEFAULT_STUDIO_PREFERENCES,
  getLayoutPresetPatch,
  STUDIO_THEMES,
} from './settingsStore';

describe('settingsStore 5-theme 2026 UI/UX architecture', () => {
  it('exposes strictly 5 curated themes with custom UI sound effects enabled by default', () => {
    const themeKeys = Object.keys(STUDIO_THEMES);
    assert.deepEqual(themeKeys, [
      'pitch-black',
      'studio-dark',
      'studio-light',
      'neo-anime',
      'liquid-glass',
    ]);
    assert.equal(DEFAULT_STUDIO_PREFERENCES.theme, 'pitch-black');
    assert.equal(DEFAULT_STUDIO_PREFERENCES.accent, 'oled-cyan');
    assert.equal(DEFAULT_STUDIO_PREFERENCES.uiSoundsEnabled, true);
    assert.equal(DEFAULT_STUDIO_PREFERENCES.uiSoundVolume, 0.45);
    assert.equal(DEFAULT_STUDIO_PREFERENCES.uiSoundHoverEnabled, true);
    assert.equal(DEFAULT_STUDIO_PREFERENCES.uiSoundSpatialEnabled, true);
    assert.equal(DEFAULT_STUDIO_PREFERENCES.showIntroOnStartup, true);
    assert.equal(ACCENT_PRESETS['oled-cyan'].hex, '#00e5ff');
  });

  it('migrates legacy theme IDs cleanly and enforces safe bounds on preferences', () => {
    const migratedLight = clampPreferences({ theme: 'swiss-daylight' as never });
    assert.equal(migratedLight.theme, 'studio-light');

    const migratedGlass = clampPreferences({ theme: 'obsidian-glass' as never });
    assert.equal(migratedGlass.theme, 'liquid-glass');

    const clamped = clampPreferences({
      theme: 'unknown-style' as never,
      accent: 'neon-pink' as never,
      glassBlurPx: 200,
      panelRadiusPx: 99,
      uiSoundVolume: 4.5,
      bioBiolum: 0.01,
      bioPrism: 9,
      bottomDockHeightPx: 40,
      terminalWidthPct: 95,
    });

    assert.equal(clamped.theme, DEFAULT_STUDIO_PREFERENCES.theme);
    assert.equal(clamped.accent, DEFAULT_STUDIO_PREFERENCES.accent);
    assert.equal(clamped.glassBlurPx, 36);
    assert.equal(clamped.panelRadiusPx, 24);
    assert.equal(clamped.uiSoundVolume, 1);
    assert.equal(clamped.bioBiolum, 0.2);
    assert.equal(clamped.bioPrism, 2.0);
    assert.equal(clamped.bottomDockHeightPx, 190);
    assert.equal(clamped.terminalWidthPct, 68);
  });

  it('buildStudioCssVariables maps all 5 themes with bespoke ambient backdrops and supports custom user themes', () => {
    const oledVars = buildStudioCssVariables({
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'pitch-black',
      accent: 'oled-cyan',
    });
    assert.equal(oledVars['--studio-bg'], '#000000');
    assert.equal(oledVars['--studio-accent'], '#00e5ff');
    assert.equal(STUDIO_THEMES['pitch-black'].isLight, false);
    assert.equal(STUDIO_THEMES['pitch-black'].backdropMode, 'oled-void');

    const darkVars = buildStudioCssVariables({
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'studio-dark',
      accent: 'vermilion',
    });
    assert.equal(darkVars['--studio-bg'], '#0e1015');
    assert.equal(darkVars['--studio-accent'], '#ff5a36');
    assert.equal(STUDIO_THEMES['studio-dark'].isLight, false);
    assert.equal(STUDIO_THEMES['studio-dark'].backdropMode, 'studio-graphite');

    const lightVars = buildStudioCssVariables({
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'studio-light',
      accent: 'cobalt',
    });
    assert.equal(lightVars['--studio-bg'], '#ece9e2');
    assert.equal(lightVars['--studio-text'], '#14171f');
    assert.equal(STUDIO_THEMES['studio-light'].isLight, true);
    assert.equal(STUDIO_THEMES['studio-light'].backdropMode, 'porcelain-sunbeams');

    const animeVars = buildStudioCssVariables({
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'neo-anime',
      accent: 'anime-magenta',
    });
    assert.equal(animeVars['--studio-bg'], '#0c0e14');
    assert.equal(animeVars['--studio-accent'], '#ff2e54');
    assert.equal(STUDIO_THEMES['neo-anime'].backdropMode, 'anime');

    const glassVars = buildStudioCssVariables({
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'liquid-glass',
      accent: 'glass-sapphire',
      glassBlurPx: 28,
      panelRadiusPx: 20,
    });
    assert.equal(glassVars['--studio-bg'], '#070b1a');
    assert.equal(glassVars['--studio-blur'], '28px');
    assert.equal(glassVars['--studio-radius'], '20px');
    assert.equal(STUDIO_THEMES['liquid-glass'].backdropMode, 'glass');

    // Custom user theme with arbitrary colors
    const customVars = buildStudioCssVariables({
      ...DEFAULT_STUDIO_PREFERENCES,
      activeCustomThemeId: 'emerald-1',
      customThemes: [
        {
          id: 'emerald-1',
          name: 'Emerald Gold',
          bgColor: '#061311',
          panelColor: '#0d211e',
          accentColor: '#10b981',
          secondaryGlowColor: '#f59e0b',
          backdropStyle: 'aurora',
          surfaceFinish: 'glass',
          soundVoice: 'liquid-glass',
          radiusPx: 14,
          blurPx: 18,
        },
      ],
    });
    assert.equal(customVars['--studio-bg'], '#061311');
    assert.equal(customVars['--studio-accent'], '#10b981');
  });

  it('getLayoutPresetPatch toggles expected studio panels for editing, agent-dev, and cinema-focus', () => {
    assert.equal(DEFAULT_STUDIO_PREFERENCES.showTerminal, false);

    const editing = getLayoutPresetPatch('editing');
    assert.equal(editing.showLeftLibrary, true);
    assert.equal(editing.showRightInspector, true);
    assert.equal(editing.showTerminal, false);

    const agent = getLayoutPresetPatch('agent-dev');
    assert.equal(agent.showTerminal, true);
    assert.equal(agent.showRightInspector, false);

    const cinema = getLayoutPresetPatch('cinema-focus');
    assert.equal(cinema.showLeftLibrary, false);
    assert.equal(cinema.showRightInspector, false);
    assert.equal(cinema.showTerminal, false);
  });
});
