import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveClipColorFamily,
  resolveClipVisualPreview,
  resolveTimelineThemeTokens,
} from './timelineTheme';
import {
  DEFAULT_STUDIO_PREFERENCES,
  resolveActiveThemeRuntime,
  type StudioPreferences,
} from '../store/settingsStore';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import type { Asset } from '../schema/projectSchema';

describe('timelineTheme full-theme sync & clip preview metadata', () => {
  it('syncs Daylight Light theme with light porcelain lanes, dark-ink clip palettes, and light markers', () => {
    const prefs: StudioPreferences = {
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'studio-light',
      accent: 'cobalt',
    };
    const runtime = resolveActiveThemeRuntime(prefs);
    const tokens = resolveTimelineThemeTokens(runtime, prefs.theme);

    assert.equal(tokens.isLight, true);
    assert.equal(tokens.mode, 'light');
    assert.equal(tokens.lanesBg, '#ebe8e0');
    assert.equal(tokens.markerText, '#14171f');
    assert.equal(tokens.transitionText, '#14171f');
    assert.equal(tokens.clipPalettes.cyan.titleColor, '#0c2340');
    assert.equal(tokens.clipPalettes.emerald.titleColor, '#064e3b');
    assert.equal(tokens.clipPalettes.amber.titleColor, '#451a03');
  });

  it('syncs Liquid Glass, Neo-Tokyo Anime, Studio Dark, and Pitch Black with distinct geometry & surfaces', () => {
    const glassRuntime = resolveActiveThemeRuntime({
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'liquid-glass',
    });
    const glassTokens = resolveTimelineThemeTokens(glassRuntime, 'liquid-glass');
    assert.equal(glassTokens.isLight, false);
    assert.equal(glassTokens.clipRadiusPx, 8);
    assert.match(glassTokens.clipBackdropFilter, /blur/);

    const animeRuntime = resolveActiveThemeRuntime({
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'neo-anime',
    });
    const animeTokens = resolveTimelineThemeTokens(animeRuntime, 'neo-anime');
    assert.equal(animeTokens.clipRadiusPx, 3);
    assert.match(animeTokens.clipBaseShadow, /2px 2px 0/);

    const darkRuntime = resolveActiveThemeRuntime({
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'studio-dark',
    });
    const darkTokens = resolveTimelineThemeTokens(darkRuntime, 'studio-dark');
    assert.equal(darkTokens.lanesBg, '#11141c');

    const oledRuntime = resolveActiveThemeRuntime({
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'pitch-black',
    });
    const oledTokens = resolveTimelineThemeTokens(oledRuntime, 'pitch-black');
    assert.equal(oledTokens.lanesBg, '#050609');
  });

  it('syncs custom light themes automatically without hardcoding built-in theme IDs', () => {
    const customPrefs: StudioPreferences = {
      ...DEFAULT_STUDIO_PREFERENCES,
      theme: 'pitch-black',
      activeCustomThemeId: 'matcha-1',
      customThemes: [
        {
          id: 'matcha-1',
          name: 'Matcha Paper',
          bgColor: '#e9ede5',
          panelColor: '#f9fbf7',
          accentColor: '#15803d',
          secondaryGlowColor: '#ca8a04',
          backdropStyle: 'porcelain-sunbeams',
          surfaceFinish: 'matte',
          soundVoice: 'studio-light',
          radiusPx: 10,
          blurPx: 8,
        },
      ],
    };
    const runtime = resolveActiveThemeRuntime(customPrefs);
    const tokens = resolveTimelineThemeTokens(runtime, customPrefs.theme);
    assert.equal(tokens.isLight, true);
    assert.equal(tokens.themeKey, 'custom:matcha-1');
  });

  it('resolves rich shader, 3D stage, template, and voiceover visual previews for pro timeline clips', () => {
    const project = createStarEditIntroProject();
    const assetMap = new Map<string, Asset>(project.assets.map((a) => [a.id, a]));

    const shaderClip = project.tracks[0].clips[0];
    const shaderPreview = resolveClipVisualPreview(shaderClip, assetMap);
    assert.equal(shaderPreview.visualKind, 'shader');
    assert.ok(shaderPreview.thumbnailUrl?.includes('shader_obsidian_void'));

    const stage3dTrack = project.tracks.find((t) => t.kind === 'scene3d')!;
    const stage3dPreview = resolveClipVisualPreview(stage3dTrack.clips[0], assetMap);
    assert.equal(stage3dPreview.visualKind, 'scene3d');
    assert.ok(stage3dPreview.thumbnailUrl?.includes('stage_3d_'));

    const voiceTrack = project.tracks.find((t) => t.id === 'track_voice')!;
    const voiceClip = voiceTrack.clips[0];
    const voicePreview = resolveClipVisualPreview(voiceClip, assetMap);
    assert.equal(voicePreview.visualKind, 'voice');
    assert.equal(resolveClipColorFamily(voiceClip), 'rose');
    assert.ok(voicePreview.headlinePreview && voicePreview.headlinePreview.length > 8);
  });
});
