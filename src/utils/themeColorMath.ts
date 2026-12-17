export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

export type CustomBackdropStyle =
  | 'oled-void'
  | 'studio-graphite'
  | 'porcelain-sunbeams'
  | 'anime'
  | 'glass'
  | 'aurora';

export type CustomSurfaceFinish = 'matte' | 'glass' | 'anime';

export type CustomSoundVoice =
  | 'pitch-black'
  | 'studio-dark'
  | 'studio-light'
  | 'neo-anime'
  | 'liquid-glass';

export interface CustomThemeConfig {
  id: string;
  name: string;
  bgColor: string;
  panelColor: string;
  accentColor: string;
  secondaryGlowColor: string;
  backdropStyle: CustomBackdropStyle;
  surfaceFinish: CustomSurfaceFinish;
  soundVoice: CustomSoundVoice;
  radiusPx: number;
  blurPx: number;
}

export const DEFAULT_CUSTOM_THEME_DRAFT: Omit<CustomThemeConfig, 'id'> = {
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
};

export const CUSTOM_THEME_STARTER_PRESETS: Array<Omit<CustomThemeConfig, 'id'>> = [
  {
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
  {
    name: 'Royal Amethyst',
    bgColor: '#0c0818',
    panelColor: '#17112b',
    accentColor: '#a855f7',
    secondaryGlowColor: '#38bdf8',
    backdropStyle: 'glass',
    surfaceFinish: 'glass',
    soundVoice: 'liquid-glass',
    radiusPx: 18,
    blurPx: 22,
  },
  {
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
  {
    name: 'Sunset Cyber',
    bgColor: '#140a14',
    panelColor: '#211224',
    accentColor: '#fb7185',
    secondaryGlowColor: '#facc15',
    backdropStyle: 'anime',
    surfaceFinish: 'anime',
    soundVoice: 'neo-anime',
    radiusPx: 5,
    blurPx: 12,
  },
];

export function normalizeHex(input: string, fallback = '#00e5ff'): string {
  const raw = String(input ?? '').trim();
  const cleaned = raw.startsWith('#') ? raw.slice(1) : raw;
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [a, b, c] = cleaned.split('');
    return `#${a}${a}${b}${b}${c}${c}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  return fallback.toLowerCase();
}

export function hexToRgb(hex: string, fallback = '#00e5ff'): RgbTuple {
  const safe = normalizeHex(hex, fallback);
  const num = parseInt(safe.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex({ r, g, b }: RgbTuple): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function mixRgb(a: RgbTuple, b: RgbTuple, ratio: number): RgbTuple {
  const t = Math.max(0, Math.min(1, ratio));
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

export function rgbaString(rgb: RgbTuple, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, ${Number(a.toFixed(3))})`;
}

/**
 * WCAG 2.1 relative luminance (0 = black, 1 = white)
 */
export function getRelativeLuminance(rgb: RgbTuple): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

export function isLightColor(hex: string): boolean {
  return getRelativeLuminance(hexToRgb(hex, '#000000')) > 0.42;
}

export function pickReadableForeground(bgHex: string): '#090d14' | '#ffffff' {
  const lum = getRelativeLuminance(hexToRgb(bgHex, '#000000'));
  return lum > 0.36 ? '#090d14' : '#ffffff';
}

export function rgbToNormTuple(hex: string, fallback = '#00e5ff'): [number, number, number] {
  const { r, g, b } = hexToRgb(hex, fallback);
  return [
    Number((r / 255).toFixed(3)),
    Number((g / 255).toFixed(3)),
    Number((b / 255).toFixed(3)),
  ];
}

/**
 * Generates a full, WCAG-safe, cohesive set of StarEdit CSS variables
 * from ANY user-chosen canvas, panel, accent, and glow colors.
 */
export function buildCustomThemeCssVariables(theme: CustomThemeConfig): {
  isLight: boolean;
  vars: Record<string, string>;
} {
  const bgHex = normalizeHex(theme.bgColor, '#061311');
  const panelHex = normalizeHex(theme.panelColor, '#0d211e');
  const accentHex = normalizeHex(theme.accentColor, '#10b981');
  const glowHex = normalizeHex(theme.secondaryGlowColor, '#f59e0b');

  const bgRgb = hexToRgb(bgHex);
  const panelRgb = hexToRgb(panelHex);
  const accentRgb = hexToRgb(accentHex);
  const glowRgb = hexToRgb(glowHex);

  const isLight = isLightColor(panelHex);
  const white: RgbTuple = { r: 255, g: 255, b: 255 };
  const black: RgbTuple = { r: 6, g: 8, b: 14 };

  const panelAlpha =
    theme.surfaceFinish === 'glass'
      ? isLight
        ? 0.74
        : 0.62
      : theme.surfaceFinish === 'anime'
        ? isLight
          ? 0.90
          : 0.86
        : isLight
          ? 0.92
          : 0.88;

  const panelTopRgb = isLight ? mixRgb(panelRgb, white, 0.25) : mixRgb(panelRgb, white, 0.06);
  const panelBottomRgb = isLight ? mixRgb(panelRgb, bgRgb, 0.25) : mixRgb(panelRgb, black, 0.16);
  const elevatedRgb = isLight ? mixRgb(panelRgb, white, 0.45) : mixRgb(panelRgb, white, 0.10);
  const wellRgb = isLight ? mixRgb(panelRgb, bgRgb, 0.55) : mixRgb(panelRgb, black, 0.38);

  const ctaText = pickReadableForeground(accentHex);
  const shadow = isLight
    ? '0 8px 24px -10px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.85)'
    : theme.surfaceFinish === 'anime'
      ? `4px 4px 0px rgba(4, 5, 10, 0.90), inset 0 1px 0 ${rgbaString(white, 0.12)}`
      : `0 18px 46px -14px rgba(0, 4, 14, 0.78), inset 0 1px 0.5px ${rgbaString(white, theme.surfaceFinish === 'glass' ? 0.38 : 0.10)}`;

  return {
    isLight,
    vars: {
      '--studio-bg': bgHex,
      '--studio-desk-glow-1': rgbaString(accentRgb, isLight ? 0.10 : 0.16),
      '--studio-desk-glow-2': rgbaString(glowRgb, isLight ? 0.08 : 0.13),
      '--studio-desk-glow-3': rgbaString(mixRgb(accentRgb, glowRgb, 0.5), isLight ? 0.05 : 0.09),
      '--studio-panel-bg': rgbaString(panelRgb, panelAlpha),
      '--studio-panel-elevated': rgbaString(elevatedRgb, Math.min(0.96, panelAlpha + 0.14)),
      '--studio-island-top': rgbaString(panelTopRgb, panelAlpha),
      '--studio-island-bottom': rgbaString(panelBottomRgb, Math.min(0.95, panelAlpha + 0.08)),
      '--studio-island-border': isLight
        ? rgbaString(mixRgb(black, accentRgb, 0.15), 0.16)
        : rgbaString(white, theme.surfaceFinish === 'glass' ? 0.22 : 0.13),
      '--studio-border-strong': isLight
        ? rgbaString(mixRgb(black, accentRgb, 0.2), 0.28)
        : rgbaString(white, theme.surfaceFinish === 'glass' ? 0.34 : 0.22),
      '--studio-well-bg': rgbaString(wellRgb, isLight ? 0.88 : 0.72),
      '--studio-well-border': isLight ? rgbaString(black, 0.14) : rgbaString(white, 0.14),
      '--studio-hover-bg': isLight ? rgbaString(black, 0.06) : rgbaString(white, 0.10),
      '--studio-text': isLight ? '#12161f' : '#f6f9ff',
      '--studio-text-secondary': isLight ? '#384152' : '#c6d2e3',
      '--studio-text-muted': isLight ? '#616b7d' : '#8998ad',
      '--studio-accent': accentHex,
      '--studio-accent-rgb': `${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}`,
      '--studio-cta-bg': accentHex,
      '--studio-cta-text': ctaText,
      '--studio-shadow': shadow,
      '--studio-blur': `${Math.max(0, Math.min(36, Math.round(theme.blurPx)))}px`,
      '--studio-radius': `${Math.max(4, Math.min(24, Math.round(theme.radiusPx)))}px`,
    },
  };
}
