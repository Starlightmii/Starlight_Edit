import test from 'node:test';
import assert from 'node:assert/strict';
import { formatEffectDisplayName, formatTemplatePropLabel } from './inspectorLabels';

test('formatTemplatePropLabel formats known template property keys into readable labels', () => {
  assert.equal(formatTemplatePropLabel('eyebrow'), 'Eyebrow');
  assert.equal(formatTemplatePropLabel('line1'), 'Headline 1');
  assert.equal(formatTemplatePropLabel('line2'), 'Headline 2');
  assert.equal(formatTemplatePropLabel('captionText'), 'Caption');
  assert.equal(formatTemplatePropLabel('subheadline'), 'Subhead');
});

test('formatTemplatePropLabel converts camelCase and snake_case fallback keys cleanly', () => {
  assert.equal(formatTemplatePropLabel('customAccentHue'), 'Custom Accent Hue');
  assert.equal(formatTemplatePropLabel('lower_third_tag'), 'Lower Third Tag');
});

test('formatEffectDisplayName maps all built-in VFX types to human-readable titles', () => {
  assert.equal(formatEffectDisplayName('optical_bloom'), 'Optical Bloom');
  assert.equal(formatEffectDisplayName('crt_phosphor'), 'CRT Scanlines');
  assert.equal(formatEffectDisplayName('dual_kawase_blur'), 'Dual-Kawase Blur');
  assert.equal(formatEffectDisplayName('bayer_dither'), 'Bayer 1-Bit Dither');
});
