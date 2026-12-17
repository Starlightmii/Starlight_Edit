import type { MasterGrade } from '../schema/projectSchema';

export interface CinemaColorLookPreset {
  id: string;
  name: string;
  tagline: string;
  swatchGradient: string;
  accentHex: string;
  grade: MasterGrade;
}

export const CINEMA_COLOR_LOOKS: CinemaColorLookPreset[] = [
  {
    id: 'leica_neutral',
    name: 'Leica Neutral',
    tagline: 'Clean optical micro-contrast',
    swatchGradient: 'linear-gradient(135deg, #17191f 0%, #525967 52%, #e8e2d8 100%)',
    accentHex: '#d6d3cd',
    grade: {
      lutAssetId: null,
      exposure: 0.05,
      contrast: 1.08,
      saturation: 1.02,
      vignette: 0.14,
      lift: { r: 0, g: 0, b: 0 },
      gamma: { r: 0.01, g: 0.01, b: 0 },
      gain: { r: 0.03, g: 0.02, b: 0.01 },
    },
  },
  {
    id: 'kodak_2383_warm',
    name: 'Kodak 2383 Print',
    tagline: 'Golden highlights & rich shadows',
    swatchGradient: 'linear-gradient(135deg, #131c24 0%, #8a562d 52%, #f4ca86 100%)',
    accentHex: '#e5a952',
    grade: {
      lutAssetId: 'builtin_kodak_2383',
      exposure: 0.08,
      contrast: 1.15,
      saturation: 1.12,
      vignette: 0.24,
      lift: { r: -0.02, g: 0, b: 0.03 },
      gamma: { r: 0.04, g: 0.02, b: -0.02 },
      gain: { r: 0.08, g: 0.04, b: -0.03 },
    },
  },
  {
    id: 'teal_amber_cinema',
    name: 'Teal & Champagne',
    tagline: 'Anamorphic blockbuster split-tone',
    swatchGradient: 'linear-gradient(135deg, #0b2c38 0%, #165e6d 48%, #e59c48 100%)',
    accentHex: '#38bdf8',
    grade: {
      lutAssetId: 'builtin_teal_orange',
      exposure: 0.04,
      contrast: 1.18,
      saturation: 1.14,
      vignette: 0.28,
      lift: { r: -0.05, g: 0.02, b: 0.06 },
      gamma: { r: -0.01, g: 0.01, b: 0.02 },
      gain: { r: 0.09, g: 0.04, b: -0.05 },
    },
  },
  {
    id: 'porcelain_daylight',
    name: 'Porcelain Air',
    tagline: 'Bright architectural editorial lift',
    swatchGradient: 'linear-gradient(135deg, #cbd5e1 0%, #f1efe9 52%, #60a5fa 100%)',
    accentHex: '#2563eb',
    grade: {
      lutAssetId: 'builtin_fuji_eterna',
      exposure: 0.16,
      contrast: 1.04,
      saturation: 0.96,
      vignette: 0.06,
      lift: { r: 0.03, g: 0.03, b: 0.04 },
      gamma: { r: 0.03, g: 0.03, b: 0.04 },
      gain: { r: 0.04, g: 0.05, b: 0.06 },
    },
  },
  {
    id: 'neo_tokyo_night',
    name: 'Shibuya Twilight',
    tagline: 'Deep indigo ink & crimson highs',
    swatchGradient: 'linear-gradient(135deg, #101223 0%, #4b1d3f 54%, #ff2e54 100%)',
    accentHex: '#ff2e54',
    grade: {
      lutAssetId: null,
      exposure: 0.02,
      contrast: 1.24,
      saturation: 1.22,
      vignette: 0.34,
      lift: { r: 0.01, g: -0.02, b: 0.07 },
      gamma: { r: 0.04, g: -0.02, b: 0.04 },
      gain: { r: 0.09, g: -0.01, b: 0.04 },
    },
  },
  {
    id: 'silver_noir',
    name: 'Silver Halide',
    tagline: 'Monochrome cinema gelatin print',
    swatchGradient: 'linear-gradient(135deg, #090a0d 0%, #5b606b 52%, #f1f5f9 100%)',
    accentHex: '#e2e8f0',
    grade: {
      lutAssetId: null,
      exposure: 0.06,
      contrast: 1.32,
      saturation: 0.08,
      vignette: 0.36,
      lift: { r: -0.02, g: -0.02, b: -0.01 },
      gamma: { r: 0, g: 0, b: 0 },
      gain: { r: 0.05, g: 0.05, b: 0.06 },
    },
  },
];

export function buildResetColorGrade(): MasterGrade {
  return {
    lutAssetId: null,
    exposure: 0,
    contrast: 1.04,
    saturation: 1.05,
    vignette: 0.18,
    lift: { r: 0, g: 0, b: 0 },
    gamma: { r: 0, g: 0, b: 0 },
    gain: { r: 0, g: 0, b: 0 },
    curves: undefined,
  };
}
