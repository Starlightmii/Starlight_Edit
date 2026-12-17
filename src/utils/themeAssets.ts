import type { StudioThemeId } from '../store/settingsStore';

export interface ThemeVisualAssetSpec {
  id: StudioThemeId;
  iconSrc: string;
  iconScaleClass: string;
  iconBorderClass: string;
  iconGlowStyle: string;
  bannerSrc: string;
  bannerPosition: string;
  bannerScrim: string;
  bannerFallbackGradient: string;
  surfaceLabel: string;
  iconStrokeWidth: number;
}

export const THEME_VISUAL_ASSETS: Record<StudioThemeId, ThemeVisualAssetSpec> = {
  'pitch-black': {
    id: 'pitch-black',
    iconSrc: '/src/assets/images/staredit_icon_oled_1797008006461.jpg',
    iconScaleClass: 'scale-[1.06]',
    iconBorderClass: 'border-cyan-400/35 bg-[#000000]',
    iconGlowStyle: '0 2px 14px rgba(0, 229, 255, 0.30)',
    bannerSrc: '/src/assets/images/theme_banner_pitch_black_1797276495913.jpg',
    bannerPosition: 'center center',
    bannerScrim:
      'linear-gradient(180deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.28) 55%, rgba(0,0,0,0.78) 100%)',
    bannerFallbackGradient: 'radial-gradient(circle at 30% 40%, #052630 0%, #000000 72%)',
    surfaceLabel: 'Pure OLED Obsidian',
    iconStrokeWidth: 1.5,
  },
  'studio-dark': {
    id: 'studio-dark',
    iconSrc: '/src/assets/images/staredit_app_icon_1796924934565.jpg',
    iconScaleClass: 'scale-100',
    iconBorderClass: 'border-white/20 bg-[#0d1016]',
    iconGlowStyle: '0 2px 12px rgba(255, 90, 54, 0.28)',
    bannerSrc: '/src/assets/images/theme_banner_studio_dark_1797276496836.jpg',
    bannerPosition: 'center 52%',
    bannerScrim:
      'linear-gradient(180deg, rgba(13,16,22,0.06) 0%, rgba(13,16,22,0.26) 55%, rgba(13,16,22,0.78) 100%)',
    bannerFallbackGradient: 'linear-gradient(135deg, #0d1016 0%, #1d1924 52%, #291b1a 100%)',
    surfaceLabel: 'Anodized Graphite Suite',
    iconStrokeWidth: 1.65,
  },
  'studio-light': {
    id: 'studio-light',
    iconSrc: '/src/assets/images/theme_icon_daylight_porcelain_1797276496487.jpg',
    iconScaleClass: 'scale-[1.18]',
    iconBorderClass: 'border-slate-300/90 bg-[#f6f3ec]',
    iconGlowStyle: '0 2px 10px rgba(37, 99, 235, 0.20)',
    bannerSrc: '/src/assets/images/theme_banner_daylight_light_1797276500353.jpg',
    bannerPosition: 'center 55%',
    bannerScrim:
      'linear-gradient(180deg, rgba(245,242,235,0.02) 0%, rgba(20,23,31,0.08) 60%, rgba(20,23,31,0.46) 100%)',
    bannerFallbackGradient: 'linear-gradient(135deg, #e7e3da 0%, #f8f5ec 52%, #e6ecf8 100%)',
    surfaceLabel: 'Porcelain & Sunlit Travertine',
    iconStrokeWidth: 1.6,
  },
  'neo-anime': {
    id: 'neo-anime',
    iconSrc: '/src/assets/images/staredit_icon_anime_cel_1797010128019.jpg',
    iconScaleClass: 'scale-[1.24]',
    iconBorderClass: 'border-rose-500/45 bg-[#12161c]',
    iconGlowStyle: '0 2px 14px rgba(255, 46, 84, 0.36)',
    bannerSrc: '/src/assets/images/theme_banner_neo_anime_1797276499626.jpg',
    bannerPosition: 'center 42%',
    bannerScrim:
      'linear-gradient(180deg, rgba(11,14,24,0.05) 0%, rgba(11,14,24,0.22) 55%, rgba(11,14,24,0.78) 100%)',
    bannerFallbackGradient: 'linear-gradient(160deg, #0b0e18 0%, #24162c 68%, #4b1d2e 100%)',
    surfaceLabel: 'Shibuya Sumi-Ink Cel',
    iconStrokeWidth: 1.85,
  },
  'liquid-glass': {
    id: 'liquid-glass',
    iconSrc: '/src/assets/images/staredit_icon_glass_1797008007768.jpg',
    iconScaleClass: 'scale-[1.30]',
    iconBorderClass: 'border-white/45 bg-[#0e1938]',
    iconGlowStyle: '0 4px 18px rgba(125, 211, 252, 0.42)',
    bannerSrc: '/src/assets/images/theme_banner_liquid_glass_1797276499807.jpg',
    bannerPosition: 'center center',
    bannerScrim:
      'linear-gradient(180deg, rgba(8,18,44,0.08) 0%, rgba(8,18,44,0.26) 58%, rgba(8,18,44,0.74) 100%)',
    bannerFallbackGradient:
      'linear-gradient(135deg, #09183a 0%, #1d4ed8 38%, #6d28d9 72%, #0d9488 100%)',
    surfaceLabel: 'Spatial Crystal Refraction',
    iconStrokeWidth: 1.55,
  },
};

export function getThemeVisualAsset(themeId: StudioThemeId): ThemeVisualAssetSpec {
  return THEME_VISUAL_ASSETS[themeId] ?? THEME_VISUAL_ASSETS['pitch-black'];
}

export function listAllThemeVisualAssets(): ThemeVisualAssetSpec[] {
  return [
    THEME_VISUAL_ASSETS['pitch-black'],
    THEME_VISUAL_ASSETS['studio-dark'],
    THEME_VISUAL_ASSETS['studio-light'],
    THEME_VISUAL_ASSETS['neo-anime'],
    THEME_VISUAL_ASSETS['liquid-glass'],
  ];
}
