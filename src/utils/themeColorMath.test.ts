import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomThemeCssVariables,
  CUSTOM_THEME_STARTER_PRESETS,
  DEFAULT_CUSTOM_THEME_DRAFT,
  hexToRgb,
  isLightColor,
  normalizeHex,
  pickReadableForeground,
  rgbToNormTuple,
} from './themeColorMath';

describe('themeColorMath custom theme color & contrast engine', () => {
  it('normalizes 3-digit, 6-digit, and invalid hex inputs cleanly', () => {
    assert.equal(normalizeHex('#0f8'), '#00ff88');
    assert.equal(normalizeHex('FF5A36'), '#ff5a36');
    assert.equal(normalizeHex('not-a-color', '#123456'), '#123456');
    assert.deepEqual(hexToRgb('#10b981'), { r: 16, g: 185, b: 129 });
    assert.deepEqual(rgbToNormTuple('#ffffff'), [1, 1, 1]);
  });

  it('auto-detects light vs dark surfaces and guarantees readable CTA foregrounds for any color', () => {
    assert.equal(isLightColor('#f9fbf7'), true);
    assert.equal(isLightColor('#0d211e'), false);
    assert.equal(pickReadableForeground('#facc15'), '#090d14');
    assert.equal(pickReadableForeground('#1e1b4b'), '#ffffff');
  });

  it('generates complete CSS variable sets for both dark and light custom themes', () => {
    const darkTheme = buildCustomThemeCssVariables({
      id: 'custom-1',
      ...DEFAULT_CUSTOM_THEME_DRAFT,
    });
    assert.equal(darkTheme.isLight, false);
    assert.equal(darkTheme.vars['--studio-bg'], '#061311');
    assert.equal(darkTheme.vars['--studio-accent'], '#10b981');
    assert.equal(darkTheme.vars['--studio-text'], '#f6f9ff');

    const lightPreset = CUSTOM_THEME_STARTER_PRESETS.find((p) => p.name === 'Matcha Paper')!;
    const lightTheme = buildCustomThemeCssVariables({
      id: 'custom-light',
      ...lightPreset,
    });
    assert.equal(lightTheme.isLight, true);
    assert.equal(lightTheme.vars['--studio-text'], '#12161f');
    assert.equal(lightTheme.vars['--studio-accent'], '#15803d');
  });
});
