import type { ClipEffect } from '../schema/projectSchema';

const TEMPLATE_PROP_LABELS: Record<string, string> = {
  captionText: 'Caption',
  eyebrow: 'Eyebrow',
  title: 'Title',
  subtitle: 'Subtitle',
  line1: 'Headline 1',
  line2: 'Headline 2',
  headline: 'Headline',
  subheadline: 'Subhead',
  speaker: 'Speaker',
  caption: 'Caption',
};

const EFFECT_DISPLAY_LABELS: Record<ClipEffect['type'], string> = {
  optical_bloom: 'Optical Bloom',
  chromatic_glitch: 'Chromatic Glitch',
  crt_phosphor: 'CRT Scanlines',
  film_grain: 'Film Grain',
  dual_kawase_blur: 'Dual-Kawase Blur',
  bayer_dither: 'Bayer 1-Bit Dither',
};

export function formatTemplatePropLabel(field: string): string {
  if (TEMPLATE_PROP_LABELS[field]) {
    return TEMPLATE_PROP_LABELS[field];
  }
  return field
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatEffectDisplayName(type: ClipEffect['type'] | string): string {
  if (type in EFFECT_DISPLAY_LABELS) {
    return EFFECT_DISPLAY_LABELS[type as ClipEffect['type']];
  }
  return formatTemplatePropLabel(type);
}
