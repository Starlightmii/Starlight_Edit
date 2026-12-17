export type SocialFramingMode = 'off' | 'reels_9_16' | 'feed_4_5' | 'square_1_1' | 'cinema_239';

export interface SocialFramingPreset {
  id: SocialFramingMode;
  label: string;
  shortLabel: string;
  targetAspect: number | null;
  description: string;
  hasSocialUiZones?: boolean;
}

export interface CropFrameRectPct {
  /** Percentage offsets [0..100] inside the source canvas box */
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

export const SOCIAL_FRAMING_PRESETS: SocialFramingPreset[] = [
  {
    id: 'off',
    label: 'Crop Mask Off',
    shortLabel: 'Crop',
    targetAspect: null,
    description: 'Full native canvas frame',
  },
  {
    id: 'reels_9_16',
    label: '9:16 Reels / TikTok / Shorts',
    shortLabel: '9:16',
    targetAspect: 9 / 16,
    description: 'Vertical social center crop with right-rail & bottom caption danger zones',
    hasSocialUiZones: true,
  },
  {
    id: 'feed_4_5',
    label: '4:5 Instagram Portrait',
    shortLabel: '4:5',
    targetAspect: 4 / 5,
    description: 'Portrait feed framing guide',
  },
  {
    id: 'square_1_1',
    label: '1:1 Square Social',
    shortLabel: '1:1',
    targetAspect: 1,
    description: 'Centered 1:1 square framing mask',
  },
  {
    id: 'cinema_239',
    label: '2.39:1 Anamorphic Scope',
    shortLabel: '2.39',
    targetAspect: 2.39,
    description: 'Theatrical widescreen letterbox framing guide',
  },
];

export function nextSocialFramingMode(current: SocialFramingMode): SocialFramingMode {
  const idx = SOCIAL_FRAMING_PRESETS.findIndex((p) => p.id === current);
  const nextIdx = (idx + 1) % SOCIAL_FRAMING_PRESETS.length;
  return SOCIAL_FRAMING_PRESETS[nextIdx].id;
}

export function getSocialFramingPreset(mode: SocialFramingMode): SocialFramingPreset {
  return SOCIAL_FRAMING_PRESETS.find((p) => p.id === mode) ?? SOCIAL_FRAMING_PRESETS[0];
}

export function computeCropFrameRectPct(
  canvasWidth: number,
  canvasHeight: number,
  mode: SocialFramingMode,
): CropFrameRectPct | null {
  const preset = getSocialFramingPreset(mode);
  if (!preset.targetAspect || canvasWidth <= 0 || canvasHeight <= 0) {
    return null;
  }

  const sourceAspect = canvasWidth / canvasHeight;
  const targetAspect = preset.targetAspect;

  if (Math.abs(sourceAspect - targetAspect) < 0.01) {
    return { leftPct: 0, topPct: 0, widthPct: 100, heightPct: 100 };
  }

  if (targetAspect < sourceAspect) {
    // Pillarboxed center crop (e.g., 9:16 inside 16:9)
    const widthPct = (targetAspect / sourceAspect) * 100;
    const leftPct = (100 - widthPct) / 2;
    return {
      leftPct: Number(leftPct.toFixed(3)),
      topPct: 0,
      widthPct: Number(widthPct.toFixed(3)),
      heightPct: 100,
    };
  }

  // Letterboxed center crop (e.g., 2.39:1 inside 16:9)
  const heightPct = (sourceAspect / targetAspect) * 100;
  const topPct = (100 - heightPct) / 2;
  return {
    leftPct: 0,
    topPct: Number(topPct.toFixed(3)),
    widthPct: 100,
    heightPct: Number(heightPct.toFixed(3)),
  };
}
