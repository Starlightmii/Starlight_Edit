import { create } from 'zustand';
import { uiSoundEngine } from '../engine/uiSoundEngine';
import {
  buildCustomThemeCssVariables,
  type CustomBackdropStyle,
  type CustomSoundVoice,
  type CustomSurfaceFinish,
  type CustomThemeConfig,
  normalizeHex,
  rgbToNormTuple,
} from '../utils/themeColorMath';

export type { CustomBackdropStyle, CustomSoundVoice, CustomSurfaceFinish, CustomThemeConfig };

export type StudioThemeId =
  | 'pitch-black'
  | 'studio-dark'
  | 'studio-light'
  | 'neo-anime'
  | 'liquid-glass';

export type AmbientBackdropMode =
  | 'none'
  | 'oled-void'
  | 'studio-graphite'
  | 'porcelain-sunbeams'
  | 'anime'
  | 'glass'
  | 'aurora';

export type UiSoundEngineMode = 'dsp-synth' | 'hybrid';

export type AccentPresetId =
  | 'oled-cyan'
  | 'vermilion'
  | 'cobalt'
  | 'anime-magenta'
  | 'glass-sapphire'
  | 'emerald'
  | 'amber'
  | 'ultraviolet';

export type WorkspaceLayoutId = 'editing' | 'color' | 'agent-dev' | 'cinema-focus';

export type SafeZoneStyle = 'action-title' | 'rule-of-thirds' | 'crosshair' | 'off';

export type MonitorBackdropStyle = 'matte-black' | 'studio-dark' | 'checkerboard';

export type TimecodeFormat = 'smpte' | 'seconds' | 'frames';

export type TerminalThemeId = 'oled-void' | 'carbon' | 'paper' | 'tokyo-night' | 'prism';

export type DensityPreset = 'compact' | 'balanced' | 'spacious';

export type AiAudioFormat = 'wav' | 'mp3';

export type SettingsSectionId =
  | 'appearance'
  | 'workspace'
  | 'preview'
  | 'timeline'
  | 'ai'
  | 'gpu'
  | 'terminal'
  | 'shortcuts';

export const AI_VOICE_PRESETS = [
  { id: 'alloy', label: 'Alloy · Neutral Studio' },
  { id: 'nova', label: 'Nova · Crisp Host' },
  { id: 'onyx', label: 'Onyx · Deep Cinema' },
  { id: 'shimmer', label: 'Shimmer · Bright Tech' },
  { id: 'echo', label: 'Echo · Warm Narrator' },
  { id: 'fable', label: 'Fable · Expressive Story' },
] as const;

export interface AiProviderClientPayload {
  baseUrl: string;
  endpointUrl: string;
  apiKey: string;
  model: string;
  voice?: string;
  format?: AiAudioFormat;
  language?: string;
}

export interface StudioPreferences {
  // Appearance & UI Style (5 Handcrafted Themes + Unlimited User Custom Themes)
  theme: StudioThemeId;
  activeCustomThemeId: string | null;
  customThemes: CustomThemeConfig[];
  accent: AccentPresetId;
  glassBlurPx: number; // 0 - 36
  panelRadiusPx: number; // 4 - 24
  density: DensityPreset;

  // Ambient Backdrop & Motion
  bioMembraneEnabled: boolean;
  bioPlanktonEnabled: boolean;
  bioBiolum: number; // 0.2 - 2.0
  bioPrism: number; // 0 - 2.0

  // Procedural DSP UI Sound Effects Per Theme
  uiSoundsEnabled: boolean;
  uiSoundVolume: number; // 0 - 1
  uiSoundHoverEnabled: boolean;
  uiSoundSpatialEnabled: boolean;
  uiSoundEngineMode: UiSoundEngineMode;

  // Quick Brand Icon & Tagline Intro on Startup
  showIntroOnStartup: boolean;

  // Workspace Layout
  activeLayout: WorkspaceLayoutId;
  showLeftLibrary: boolean;
  showRightInspector: boolean;
  showTerminal: boolean;
  inspectorPosition: 'right' | 'left';
  bottomDockHeightPx: number; // 190 - 390
  terminalWidthPct: number; // 26 - 68

  // Preview Monitor
  previewScale: 0.5 | 0.75 | 1;
  safeZoneStyle: SafeZoneStyle;
  monitorBackdrop: MonitorBackdropStyle;
  showTransportPill: boolean;
  showMonitorHud: boolean;
  loopPlayback: boolean;

  // Timeline
  trackHeightPx: number; // 26 - 48
  showWaveforms: boolean;
  showBeatGrid: boolean;
  snapToleranceSec: number; // 0.05, 0.15, 0.3
  defaultClipDurationSec: number; // 1 - 20
  timecodeFormat: TimecodeFormat;

  // Terminal & Workspace
  terminalFontSizePx: number; // 10 - 15
  terminalTheme: TerminalThemeId;
  autoSyncProjectFile: boolean;

  // GPU & Native Engine
  gpuBackendPreference: 'auto' | 'webgpu' | 'webgl2' | 'tauri-rust';
  enableBlake3Cache: boolean;

  // User-Configured AI Providers (non-secret endpoints & models; API key stays in session memory only)
  aiBaseUrl: string;
  aiTtsEndpoint: string;
  aiTtsModel: string;
  aiTtsVoice: string;
  aiTtsFormat: AiAudioFormat;
  aiSttEndpoint: string;
  aiSttModel: string;
  aiSttLanguage: string;
  aiDirectorEndpoint: string;
  aiDirectorModel: string;
}

export interface ThemeSpec {
  id: StudioThemeId;
  name: string;
  tagline: string;
  badge: string;
  description: string;
  soundSignature: string;
  isLight: boolean;
  backdropMode: AmbientBackdropMode;
  defaultAccent: AccentPresetId;
  defaultRadiusPx: number;
  defaultBlurPx: number;
  defaultTerminalTheme: TerminalThemeId;
  swatch: [string, string, string];
  vars: Record<string, string>;
}

export const STUDIO_THEMES: Record<StudioThemeId, ThemeSpec> = {
  'pitch-black': {
    id: 'pitch-black',
    name: 'Pitch Black',
    tagline: 'Pure OLED Zero-Glare Void',
    badge: 'OLED',
    description:
      'True #000000 OLED canvas with stepped #0B0B0E surfaces to eliminate halation, surgical 1px hairlines, and crisp cyan focus.',
    soundSignature: 'OLED Optical Taptic',
    isLight: false,
    backdropMode: 'oled-void',
    defaultAccent: 'oled-cyan',
    defaultRadiusPx: 10,
    defaultBlurPx: 10,
    defaultTerminalTheme: 'oled-void',
    swatch: ['#000000', '#0e0e12', '#00e5ff'],
    vars: {
      '--studio-bg': '#000000',
      '--studio-desk-glow-1': 'rgba(0, 229, 255, 0.055)',
      '--studio-desk-glow-2': 'transparent',
      '--studio-desk-glow-3': 'transparent',
      '--studio-panel-bg': 'rgba(10, 10, 14, 0.88)',
      '--studio-panel-elevated': 'rgba(16, 16, 22, 0.94)',
      '--studio-island-top': 'rgba(13, 14, 19, 0.86)',
      '--studio-island-bottom': 'rgba(8, 8, 12, 0.91)',
      '--studio-island-border': 'rgba(255, 255, 255, 0.10)',
      '--studio-border-strong': 'rgba(255, 255, 255, 0.18)',
      '--studio-well-bg': 'rgba(5, 5, 8, 0.84)',
      '--studio-well-border': 'rgba(255, 255, 255, 0.09)',
      '--studio-hover-bg': 'rgba(255, 255, 255, 0.065)',
      '--studio-text': '#f4f7fb',
      '--studio-text-secondary': '#b4becb',
      '--studio-text-muted': '#747e8e',
      '--studio-cta-bg': '#00e5ff',
      '--studio-cta-text': '#02060a',
      '--studio-shadow': '0 14px 36px -14px rgba(0, 0, 0, 0.96), inset 0 1px 0 rgba(255, 255, 255, 0.07)',
    },
  },
  'studio-dark': {
    id: 'studio-dark',
    name: 'Studio Dark',
    tagline: 'Pro Graphite Cinema Suite',
    badge: 'Dark',
    description:
      'Balanced anodized graphite NLE workstation with volumetric studio key-light beams, matte elevation, and Leica vermilion.',
    soundSignature: 'Analog Console Switch',
    isLight: false,
    backdropMode: 'studio-graphite',
    defaultAccent: 'vermilion',
    defaultRadiusPx: 8,
    defaultBlurPx: 12,
    defaultTerminalTheme: 'carbon',
    swatch: ['#0f1116', '#191c24', '#ff5a36'],
    vars: {
      '--studio-bg': '#0e1015',
      '--studio-desk-glow-1': 'rgba(255, 90, 54, 0.055)',
      '--studio-desk-glow-2': 'rgba(148, 163, 184, 0.045)',
      '--studio-desk-glow-3': 'transparent',
      '--studio-panel-bg': 'rgba(21, 24, 32, 0.88)',
      '--studio-panel-elevated': 'rgba(28, 32, 43, 0.94)',
      '--studio-island-top': 'rgba(25, 29, 39, 0.87)',
      '--studio-island-bottom': 'rgba(18, 21, 29, 0.92)',
      '--studio-island-border': 'rgba(255, 255, 255, 0.095)',
      '--studio-border-strong': 'rgba(255, 255, 255, 0.17)',
      '--studio-well-bg': 'rgba(13, 15, 22, 0.82)',
      '--studio-well-border': 'rgba(255, 255, 255, 0.09)',
      '--studio-hover-bg': 'rgba(255, 255, 255, 0.065)',
      '--studio-text': '#f3f4f6',
      '--studio-text-secondary': '#b9c0cc',
      '--studio-text-muted': '#7e8696',
      '--studio-cta-bg': '#ff5a36',
      '--studio-cta-text': '#ffffff',
      '--studio-shadow': '0 12px 32px -12px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
    },
  },
  'studio-light': {
    id: 'studio-light',
    name: 'Daylight Light',
    tagline: 'Editorial Porcelain Studio',
    badge: 'Light',
    description:
      'High-clarity daylight studio on warm porcelain stone with drifting morning window sunbeams, crisp white cards, and cobalt.',
    soundSignature: 'Porcelain & Wood Marimba',
    isLight: true,
    backdropMode: 'porcelain-sunbeams',
    defaultAccent: 'cobalt',
    defaultRadiusPx: 10,
    defaultBlurPx: 12,
    defaultTerminalTheme: 'paper',
    swatch: ['#eeebe4', '#ffffff', '#2563eb'],
    vars: {
      '--studio-bg': '#ece9e2',
      '--studio-desk-glow-1': 'rgba(37, 99, 235, 0.05)',
      '--studio-desk-glow-2': 'rgba(245, 198, 130, 0.06)',
      '--studio-desk-glow-3': 'transparent',
      '--studio-panel-bg': 'rgba(255, 255, 255, 0.89)',
      '--studio-panel-elevated': 'rgba(252, 251, 249, 0.95)',
      '--studio-island-top': 'rgba(255, 255, 255, 0.90)',
      '--studio-island-bottom': 'rgba(250, 249, 246, 0.92)',
      '--studio-island-border': '#d8d4ca',
      '--studio-border-strong': '#c1bcb0',
      '--studio-well-bg': 'rgba(243, 241, 235, 0.88)',
      '--studio-well-border': '#dbd7ce',
      '--studio-hover-bg': 'rgba(17, 24, 39, 0.055)',
      '--studio-text': '#14171f',
      '--studio-text-secondary': '#3f4756',
      '--studio-text-muted': '#687182',
      '--studio-cta-bg': '#2563eb',
      '--studio-cta-text': '#ffffff',
      '--studio-shadow': '0 6px 20px -8px rgba(20, 23, 31, 0.10)',
    },
  },
  'neo-anime': {
    id: 'neo-anime',
    name: 'Neo-Tokyo Anime',
    tagline: 'Shibuya Cel-Shaded Studio',
    badge: 'Anime',
    description:
      'Japanese cel-shaded editorial suite on Sumi-ink slate with hard graphic shadows, signal crimson & warm gold trim over a twilight comet sky.',
    soundSignature: 'Tactical Mecha HUD',
    isLight: false,
    backdropMode: 'anime',
    defaultAccent: 'anime-magenta',
    defaultRadiusPx: 4,
    defaultBlurPx: 10,
    defaultTerminalTheme: 'tokyo-night',
    swatch: ['#0c0e14', '#161a26', '#ff2e54'],
    vars: {
      '--studio-bg': '#0c0e14',
      '--studio-desk-glow-1': 'rgba(255, 46, 84, 0.11)',
      '--studio-desk-glow-2': 'rgba(255, 200, 87, 0.08)',
      '--studio-desk-glow-3': 'rgba(99, 102, 241, 0.08)',
      '--studio-panel-bg': 'rgba(20, 23, 34, 0.88)',
      '--studio-panel-elevated': 'rgba(24, 28, 41, 0.95)',
      '--studio-island-top': 'rgba(23, 27, 40, 0.88)',
      '--studio-island-bottom': 'rgba(15, 18, 28, 0.93)',
      '--studio-island-border': 'rgba(250, 246, 239, 0.16)',
      '--studio-border-strong': 'rgba(250, 246, 239, 0.30)',
      '--studio-well-bg': 'rgba(9, 11, 18, 0.82)',
      '--studio-well-border': 'rgba(250, 246, 239, 0.12)',
      '--studio-hover-bg': 'rgba(255, 46, 84, 0.14)',
      '--studio-text': '#faf6ef',
      '--studio-text-secondary': '#c4cbd9',
      '--studio-text-muted': '#818a9e',
      '--studio-cta-bg': '#ff2e54',
      '--studio-cta-text': '#ffffff',
      '--studio-shadow': '4px 4px 0px rgba(4, 5, 10, 0.90), inset 0 1px 0 rgba(250, 246, 239, 0.10)',
    },
  },
  'liquid-glass': {
    id: 'liquid-glass',
    name: 'Liquid Glass',
    tagline: 'M3 Expressive × ColorOS 17 Fluid',
    badge: 'Fluid',
    description:
      'Google Material 3 Expressive shape-morphing & spring physics fused with ColorOS 17 Luminous Fluid glass, contour glows, and elastic feedback.',
    soundSignature: 'Spatial Crystal Glass',
    isLight: false,
    backdropMode: 'glass',
    defaultAccent: 'glass-sapphire',
    defaultRadiusPx: 22,
    defaultBlurPx: 30,
    defaultTerminalTheme: 'prism',
    swatch: ['#070b1a', '#38bdf8', '#a78bfa'],
    vars: {
      '--studio-bg': '#070b1a',
      '--studio-desk-glow-1': 'rgba(56, 189, 248, 0.24)',
      '--studio-desk-glow-2': 'rgba(139, 92, 246, 0.22)',
      '--studio-desk-glow-3': 'rgba(45, 212, 191, 0.16)',
      '--studio-panel-bg': 'rgba(16, 26, 52, 0.56)',
      '--studio-panel-elevated': 'rgba(16, 25, 50, 0.74)',
      '--studio-island-top': 'rgba(26, 40, 76, 0.50)',
      '--studio-island-bottom': 'rgba(11, 18, 38, 0.65)',
      '--studio-island-border': 'rgba(224, 242, 254, 0.24)',
      '--studio-border-strong': 'rgba(224, 242, 254, 0.42)',
      '--studio-well-bg': 'rgba(7, 13, 28, 0.54)',
      '--studio-well-border': 'rgba(224, 242, 254, 0.20)',
      '--studio-hover-bg': 'rgba(224, 242, 254, 0.16)',
      '--studio-text': '#f8fbff',
      '--studio-text-secondary': '#e0edff',
      '--studio-text-muted': '#b8d0ef',
      '--studio-cta-bg': 'linear-gradient(135deg, #38bdf8 0%, #6366f1 56%, #a78bfa 100%)',
      '--studio-cta-text': '#ffffff',
      '--studio-shadow':
        '0 24px 58px -16px rgba(2, 6, 23, 0.72), inset 0 1px 1px rgba(255, 255, 255, 0.48), inset 0 -1px 1px rgba(125, 211, 252, 0.22)',
    },
  },
};

const LEGACY_THEME_MAP: Record<string, StudioThemeId> = {
  'lumen-abyss': 'pitch-black',
  'linear-mono': 'pitch-black',
  'carbon-hardware': 'studio-dark',
  'lumen-amber': 'studio-dark',
  'lumen-crimson': 'neo-anime',
  'swiss-daylight': 'studio-light',
  'nordic-studio': 'studio-light',
  'prism-frost': 'studio-light',
  'lumen-trench': 'liquid-glass',
  'lumen-amoeba': 'liquid-glass',
  'obsidian-glass': 'liquid-glass',
};

const LEGACY_ACCENT_MAP: Record<string, AccentPresetId> = {
  'cyan-jelly': 'oled-cyan',
  'pure-ice': 'oled-cyan',
  'acid-spore': 'emerald',
  'crimson-pulse': 'anime-magenta',
  rose: 'anime-magenta',
  'solar-amber': 'amber',
  sky: 'glass-sapphire',
  indigo: 'cobalt',
};

const LEGACY_TERMINAL_MAP: Record<string, TerminalThemeId> = {
  'lumen-abyss': 'oled-void',
  phosphor: 'prism',
};

export interface AccentSpec {
  id: AccentPresetId;
  name: string;
  hex: string;
  rgb: string;
  rgbNorm: [number, number, number];
}

export const ACCENT_PRESETS: Record<AccentPresetId, AccentSpec> = {
  'oled-cyan': {
    id: 'oled-cyan',
    name: 'OLED Cyan',
    hex: '#00e5ff',
    rgb: '0, 229, 255',
    rgbNorm: [0.0, 0.9, 1.0],
  },
  vermilion: {
    id: 'vermilion',
    name: 'Leica Vermilion',
    hex: '#ff5a36',
    rgb: '255, 90, 54',
    rgbNorm: [1.0, 0.35, 0.21],
  },
  cobalt: {
    id: 'cobalt',
    name: 'Studio Cobalt',
    hex: '#2563eb',
    rgb: '37, 99, 235',
    rgbNorm: [0.15, 0.39, 0.92],
  },
  'anime-magenta': {
    id: 'anime-magenta',
    name: 'Signal Crimson',
    hex: '#ff2e54',
    rgb: '255, 46, 84',
    rgbNorm: [1.0, 0.18, 0.33],
  },
  'glass-sapphire': {
    id: 'glass-sapphire',
    name: 'Prism Sapphire',
    hex: '#38bdf8',
    rgb: '56, 189, 248',
    rgbNorm: [0.22, 0.74, 0.97],
  },
  ultraviolet: {
    id: 'ultraviolet',
    name: 'Ultraviolet',
    hex: '#a78bfa',
    rgb: '167, 139, 250',
    rgbNorm: [0.65, 0.55, 0.98],
  },
  emerald: {
    id: 'emerald',
    name: 'Signal Emerald',
    hex: '#10b981',
    rgb: '16, 185, 129',
    rgbNorm: [0.06, 0.73, 0.51],
  },
  amber: {
    id: 'amber',
    name: 'Solar Amber',
    hex: '#f59e0b',
    rgb: '245, 158, 11',
    rgbNorm: [0.96, 0.62, 0.04],
  },
};

export const TERMINAL_THEMES: Record<
  TerminalThemeId,
  {
    name: string;
    bg: string;
    promptColor: string;
    textColor: string;
    mutedColor: string;
    chipBg: string;
    isLight: boolean;
  }
> = {
  'oled-void': {
    name: 'OLED Pitch Void',
    bg: '#020305',
    promptColor: '#00e5ff',
    textColor: '#edf5ff',
    mutedColor: '#768496',
    chipBg: 'rgba(0, 229, 255, 0.14)',
    isLight: false,
  },
  carbon: {
    name: 'Studio Carbon',
    bg: '#101218',
    promptColor: '#ff5a36',
    textColor: '#eef0f4',
    mutedColor: '#8b93a3',
    chipBg: 'rgba(255, 90, 54, 0.14)',
    isLight: false,
  },
  paper: {
    name: 'Daylight Paper',
    bg: '#f7f5f0',
    promptColor: '#2563eb',
    textColor: '#14171f',
    mutedColor: '#667085',
    chipBg: 'rgba(37, 99, 235, 0.10)',
    isLight: true,
  },
  'tokyo-night': {
    name: 'Shibuya Ink',
    bg: 'rgba(11, 13, 21, 0.86)',
    promptColor: '#ff2e54',
    textColor: '#faf6ef',
    mutedColor: '#8791a8',
    chipBg: 'rgba(255, 46, 84, 0.16)',
    isLight: false,
  },
  prism: {
    name: 'Liquid Crystal',
    bg: 'rgba(6, 11, 24, 0.56)',
    promptColor: '#7dd3fc',
    textColor: '#f8fbff',
    mutedColor: '#a2bddb',
    chipBg: 'rgba(125, 211, 252, 0.20)',
    isLight: false,
  },
};

export const DEFAULT_STUDIO_PREFERENCES: StudioPreferences = {
  theme: 'pitch-black',
  activeCustomThemeId: null,
  customThemes: [],
  accent: 'oled-cyan',
  glassBlurPx: 10,
  panelRadiusPx: 10,
  density: 'balanced',

  bioMembraneEnabled: true,
  bioPlanktonEnabled: true,
  bioBiolum: 1.0,
  bioPrism: 1.0,

  uiSoundsEnabled: true,
  uiSoundVolume: 0.45,
  uiSoundHoverEnabled: true,
  uiSoundSpatialEnabled: true,
  uiSoundEngineMode: 'dsp-synth',

  showIntroOnStartup: true,

  activeLayout: 'editing',
  showLeftLibrary: true,
  showRightInspector: true,
  showTerminal: false,
  inspectorPosition: 'right',
  bottomDockHeightPx: 318,
  terminalWidthPct: 43,

  previewScale: 1,
  safeZoneStyle: 'action-title',
  monitorBackdrop: 'matte-black',
  showTransportPill: true,
  showMonitorHud: true,
  loopPlayback: true,

  trackHeightPx: 46,
  showWaveforms: true,
  showBeatGrid: true,
  snapToleranceSec: 0.15,
  defaultClipDurationSec: 5,
  timecodeFormat: 'smpte',

  terminalFontSizePx: 11,
  terminalTheme: 'oled-void',
  autoSyncProjectFile: true,

  gpuBackendPreference: 'auto',
  enableBlake3Cache: true,

  aiBaseUrl: '',
  aiTtsEndpoint: '',
  aiTtsModel: 'tts-1',
  aiTtsVoice: 'alloy',
  aiTtsFormat: 'wav',
  aiSttEndpoint: '',
  aiSttModel: 'whisper-1',
  aiSttLanguage: 'auto',
  aiDirectorEndpoint: '',
  aiDirectorModel: 'gpt-4o-mini',
};

export const STORAGE_KEY = 'staredit.studio.preferences.v5';

export function clampPreferences(input: Partial<StudioPreferences>): StudioPreferences {
  const merged: StudioPreferences = {
    ...DEFAULT_STUDIO_PREFERENCES,
    ...input,
  };

  if (!(merged.theme in STUDIO_THEMES)) {
    const mapped = LEGACY_THEME_MAP[String(merged.theme)];
    merged.theme = mapped ?? DEFAULT_STUDIO_PREFERENCES.theme;
  }
  if (!(merged.accent in ACCENT_PRESETS)) {
    const mapped = LEGACY_ACCENT_MAP[String(merged.accent)];
    merged.accent = mapped ?? STUDIO_THEMES[merged.theme].defaultAccent;
  }
  if (!(merged.terminalTheme in TERMINAL_THEMES)) {
    const mapped = LEGACY_TERMINAL_MAP[String(merged.terminalTheme)];
    merged.terminalTheme = mapped ?? STUDIO_THEMES[merged.theme].defaultTerminalTheme;
  }

  merged.glassBlurPx = Math.max(0, Math.min(36, Math.round(Number(merged.glassBlurPx) || 0)));
  merged.panelRadiusPx = Math.max(4, Math.min(24, Math.round(Number(merged.panelRadiusPx) || 10)));
  merged.bioBiolum = Math.max(0.2, Math.min(2.0, Number(merged.bioBiolum ?? 1.0)));
  merged.bioPrism = Math.max(0, Math.min(2.0, Number(merged.bioPrism ?? 1.0)));
  merged.uiSoundVolume = Math.max(
    0,
    Math.min(1, Number.isFinite(Number(merged.uiSoundVolume)) ? Number(merged.uiSoundVolume) : 0.45),
  );
  merged.uiSoundsEnabled = merged.uiSoundsEnabled !== false;
  merged.uiSoundHoverEnabled = merged.uiSoundHoverEnabled !== false;
  merged.uiSoundSpatialEnabled = merged.uiSoundSpatialEnabled !== false;
  merged.uiSoundEngineMode =
    merged.uiSoundEngineMode === 'hybrid' ? 'hybrid' : 'dsp-synth';

  const validBackdrops = new Set<CustomBackdropStyle>([
    'oled-void',
    'studio-graphite',
    'porcelain-sunbeams',
    'anime',
    'glass',
    'aurora',
  ]);
  const validFinishes = new Set<CustomSurfaceFinish>(['matte', 'glass', 'anime']);
  const validVoices = new Set<CustomSoundVoice>([
    'pitch-black',
    'studio-dark',
    'studio-light',
    'neo-anime',
    'liquid-glass',
  ]);

  const rawCustomList = Array.isArray(merged.customThemes) ? merged.customThemes : [];
  merged.customThemes = rawCustomList
    .filter((item): item is CustomThemeConfig => Boolean(item && typeof item === 'object' && item.id))
    .slice(0, 24)
    .map((item) => ({
      id: String(item.id),
      name: String(item.name || 'Custom Studio').trim().slice(0, 32) || 'Custom Studio',
      bgColor: normalizeHex(item.bgColor, '#061311'),
      panelColor: normalizeHex(item.panelColor, '#0d211e'),
      accentColor: normalizeHex(item.accentColor, '#10b981'),
      secondaryGlowColor: normalizeHex(item.secondaryGlowColor, '#f59e0b'),
      backdropStyle: validBackdrops.has(item.backdropStyle) ? item.backdropStyle : 'aurora',
      surfaceFinish: validFinishes.has(item.surfaceFinish) ? item.surfaceFinish : 'glass',
      soundVoice: validVoices.has(item.soundVoice) ? item.soundVoice : 'liquid-glass',
      radiusPx: Math.max(4, Math.min(24, Math.round(Number(item.radiusPx) || 12))),
      blurPx: Math.max(0, Math.min(36, Math.round(Number(item.blurPx) || 16))),
    }));

  if (
    merged.activeCustomThemeId &&
    !merged.customThemes.some((t) => t.id === merged.activeCustomThemeId)
  ) {
    merged.activeCustomThemeId = null;
  }

  merged.bottomDockHeightPx = Math.max(190, Math.min(420, Math.round(Number(merged.bottomDockHeightPx) || 304)));
  merged.terminalWidthPct = Math.max(26, Math.min(68, Math.round(Number(merged.terminalWidthPct) || 43)));
  merged.trackHeightPx = Math.max(30, Math.min(68, Math.round(Number(merged.trackHeightPx) || 46)));
  merged.terminalFontSizePx = Math.max(10, Math.min(15, Math.round(Number(merged.terminalFontSizePx) || 11)));
  merged.defaultClipDurationSec = Math.max(1, Math.min(20, Number(merged.defaultClipDurationSec) || 5));

  merged.aiBaseUrl = String(merged.aiBaseUrl ?? '').trim().slice(0, 400);
  merged.aiTtsEndpoint = String(merged.aiTtsEndpoint ?? '').trim().slice(0, 400);
  merged.aiTtsModel = String(merged.aiTtsModel ?? 'tts-1').trim().slice(0, 120) || 'tts-1';
  merged.aiTtsVoice = String(merged.aiTtsVoice ?? 'alloy').trim().slice(0, 80) || 'alloy';
  merged.aiTtsFormat = merged.aiTtsFormat === 'mp3' ? 'mp3' : 'wav';
  merged.aiSttEndpoint = String(merged.aiSttEndpoint ?? '').trim().slice(0, 400);
  merged.aiSttModel = String(merged.aiSttModel ?? 'whisper-1').trim().slice(0, 120) || 'whisper-1';
  merged.aiSttLanguage = String(merged.aiSttLanguage ?? 'auto').trim().slice(0, 24) || 'auto';
  merged.aiDirectorEndpoint = String(merged.aiDirectorEndpoint ?? '').trim().slice(0, 400);
  merged.aiDirectorModel =
    String(merged.aiDirectorModel ?? 'gpt-4o-mini').trim().slice(0, 120) || 'gpt-4o-mini';

  return merged;
}

export interface ActiveThemeRuntime {
  isCustom: boolean;
  customTheme: CustomThemeConfig | null;
  displayName: string;
  isLight: boolean;
  backdropMode: AmbientBackdropMode;
  soundVoice: StudioThemeId;
  surfaceFinish: CustomSurfaceFinish;
  swatch: [string, string, string];
  bgRgbNorm: [number, number, number];
  primaryRgbNorm: [number, number, number];
  secondaryRgbNorm: [number, number, number];
}

export function resolveActiveThemeRuntime(prefs: StudioPreferences): ActiveThemeRuntime {
  const custom = prefs.activeCustomThemeId
    ? prefs.customThemes.find((t) => t.id === prefs.activeCustomThemeId) ?? null
    : null;

  if (custom) {
    const computed = buildCustomThemeCssVariables(custom);
    return {
      isCustom: true,
      customTheme: custom,
      displayName: custom.name,
      isLight: computed.isLight,
      backdropMode: custom.backdropStyle,
      soundVoice: custom.soundVoice,
      surfaceFinish: custom.surfaceFinish,
      swatch: [custom.bgColor, custom.panelColor, custom.accentColor],
      bgRgbNorm: rgbToNormTuple(custom.bgColor, '#061311'),
      primaryRgbNorm: rgbToNormTuple(custom.accentColor, '#10b981'),
      secondaryRgbNorm: rgbToNormTuple(custom.secondaryGlowColor, '#f59e0b'),
    };
  }

  const themeSpec = STUDIO_THEMES[prefs.theme] ?? STUDIO_THEMES['pitch-black'];
  const accentSpec = ACCENT_PRESETS[prefs.accent] ?? ACCENT_PRESETS['oled-cyan'];
  const secondaryHex =
    prefs.theme === 'liquid-glass'
      ? '#c084fc'
      : prefs.theme === 'neo-anime'
        ? '#ffc857'
        : prefs.theme === 'studio-dark'
          ? '#94a3b8'
          : prefs.theme === 'studio-light'
            ? '#f5c682'
            : '#38bdf8';

  return {
    isCustom: false,
    customTheme: null,
    displayName: themeSpec.name,
    isLight: themeSpec.isLight,
    backdropMode: themeSpec.backdropMode,
    soundVoice: themeSpec.id,
    surfaceFinish:
      themeSpec.id === 'liquid-glass'
        ? 'glass'
        : themeSpec.id === 'neo-anime'
          ? 'anime'
          : 'matte',
    swatch: themeSpec.swatch,
    bgRgbNorm: rgbToNormTuple(themeSpec.swatch[0], '#000000'),
    primaryRgbNorm: accentSpec.rgbNorm,
    secondaryRgbNorm: rgbToNormTuple(secondaryHex, '#38bdf8'),
  };
}

export function buildStudioCssVariables(prefs: StudioPreferences): Record<string, string> {
  const custom = prefs.activeCustomThemeId
    ? prefs.customThemes.find((t) => t.id === prefs.activeCustomThemeId) ?? null
    : null;

  if (custom) {
    const computed = buildCustomThemeCssVariables(custom);
    return {
      ...computed.vars,
      '--studio-blur': `${prefs.glassBlurPx}px`,
      '--studio-radius': `${prefs.panelRadiusPx}px`,
      '--studio-bio-biolum': String(prefs.bioBiolum),
    };
  }

  const themeSpec = STUDIO_THEMES[prefs.theme] ?? STUDIO_THEMES['pitch-black'];
  const accentSpec = ACCENT_PRESETS[prefs.accent] ?? ACCENT_PRESETS['oled-cyan'];
  return {
    ...themeSpec.vars,
    '--studio-accent': accentSpec.hex,
    '--studio-accent-rgb': accentSpec.rgb,
    '--studio-blur': `${prefs.glassBlurPx}px`,
    '--studio-radius': `${prefs.panelRadiusPx}px`,
    '--studio-bio-biolum': String(prefs.bioBiolum),
  };
}

const ALL_THEME_CLASSES = [
  'theme-pitch-black',
  'theme-studio-dark',
  'theme-studio-light',
  'theme-neo-anime',
  'theme-liquid-glass',
  'theme-custom',
];

let themeSnapRaf1 = 0;
let themeSnapRaf2 = 0;
let themeSnapTimeout: ReturnType<typeof setTimeout> | null = null;
const THEME_SNAP_STYLE_ID = 'staredit-theme-snap';

export function applyPreferencesToDocument(prefs: StudioPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const runtime = resolveActiveThemeRuntime(prefs);
  const nextThemeId = runtime.isCustom ? `custom:${runtime.customTheme?.id}` : prefs.theme;
  const nextMode = runtime.isLight ? 'light' : 'dark';
  const themeSwitched =
    root.dataset.studioTheme !== undefined &&
    (root.dataset.studioTheme !== nextThemeId ||
      root.dataset.studioMode !== nextMode ||
      root.dataset.studioAccent !== prefs.accent);

  if (themeSwitched && document.head) {
    if (themeSnapRaf1 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(themeSnapRaf1);
    if (themeSnapRaf2 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(themeSnapRaf2);
    if (themeSnapTimeout) clearTimeout(themeSnapTimeout);
    let snapStyleEl = document.getElementById(THEME_SNAP_STYLE_ID) as HTMLStyleElement | null;
    if (!snapStyleEl) {
      snapStyleEl = document.createElement('style');
      snapStyleEl.id = THEME_SNAP_STYLE_ID;
      snapStyleEl.textContent = '*,*::before,*::after{transition:none!important;}';
      document.head.appendChild(snapStyleEl);
    }
  }

  const vars = buildStudioCssVariables(prefs);
  for (const [k, v] of Object.entries(vars)) {
    root.style.setProperty(k, v);
  }
  root.dataset.studioTheme = nextThemeId;
  root.dataset.studioAccent = prefs.accent;
  root.dataset.studioMode = nextMode;
  root.dataset.studioBackdrop = runtime.backdropMode;
  root.dataset.studioFinish = runtime.surfaceFinish;
  root.classList.toggle('dark', !runtime.isLight);
  root.classList.toggle('light', runtime.isLight);
  root.classList.toggle(
    'ambient-shader',
    runtime.backdropMode !== 'none' && prefs.bioMembraneEnabled,
  );
  const activeClass = runtime.isCustom
    ? runtime.surfaceFinish === 'glass'
      ? 'theme-liquid-glass'
      : runtime.surfaceFinish === 'anime'
        ? 'theme-neo-anime'
        : runtime.isLight
          ? 'theme-studio-light'
          : 'theme-custom'
    : `theme-${prefs.theme}`;
  for (const cls of ALL_THEME_CLASSES) {
    root.classList.toggle(cls, cls === activeClass || (runtime.isCustom && cls === 'theme-custom'));
  }

  if (themeSwitched && document.head) {
    // Force full style recalculation immediately, then release transitions after React commits inline styles
    void (document.body ? getComputedStyle(document.body).color : getComputedStyle(root).color);
    void root.offsetHeight;
    const clearSnap = () => {
      document.getElementById(THEME_SNAP_STYLE_ID)?.remove();
      themeSnapRaf1 = 0;
      themeSnapRaf2 = 0;
      if (themeSnapTimeout) {
        clearTimeout(themeSnapTimeout);
        themeSnapTimeout = null;
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      themeSnapRaf1 = requestAnimationFrame(() => {
        themeSnapRaf2 = requestAnimationFrame(clearSnap);
      });
    }
    themeSnapTimeout = setTimeout(clearSnap, 120);
  }
}

export function getLayoutPresetPatch(layout: WorkspaceLayoutId): Partial<StudioPreferences> {
  switch (layout) {
    case 'editing':
      return {
        activeLayout: 'editing',
        showLeftLibrary: true,
        showRightInspector: true,
        showTerminal: false,
        bottomDockHeightPx: 304,
        terminalWidthPct: 43,
      };
    case 'color':
      return {
        activeLayout: 'color',
        showLeftLibrary: false,
        showRightInspector: true,
        showTerminal: false,
        bottomDockHeightPx: 224,
      };
    case 'agent-dev':
      return {
        activeLayout: 'agent-dev',
        showLeftLibrary: true,
        showRightInspector: false,
        showTerminal: true,
        bottomDockHeightPx: 300,
        terminalWidthPct: 54,
      };
    case 'cinema-focus':
      return {
        activeLayout: 'cinema-focus',
        showLeftLibrary: false,
        showRightInspector: false,
        showTerminal: false,
        bottomDockHeightPx: 204,
      };
  }
}

function loadSavedPreferences(): StudioPreferences {
  if (typeof window === 'undefined') return DEFAULT_STUDIO_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STUDIO_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<StudioPreferences>;
    return clampPreferences(parsed);
  } catch {
    return DEFAULT_STUDIO_PREFERENCES;
  }
}

function savePreferences(prefs: StudioPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

interface SettingsStoreState {
  prefs: StudioPreferences;
  /** Session-only AI provider API key — never written to localStorage or exported JSON. */
  aiApiKey: string;
  settingsOpen: boolean;
  settingsSection: SettingsSectionId;
  setSettingsOpen: (open: boolean) => void;
  setSettingsSection: (section: SettingsSectionId) => void;
  openSettingsSection: (section: SettingsSectionId) => void;
  setAiApiKey: (key: string) => void;
  updatePrefs: (patch: Partial<StudioPreferences>) => void;
  applyStylePreset: (themeId: StudioThemeId) => void;
  saveCustomTheme: (draft: Omit<CustomThemeConfig, 'id'> & { id?: string }) => CustomThemeConfig;
  activateCustomTheme: (customId: string) => void;
  deleteCustomTheme: (customId: string) => void;
  applyLayoutPreset: (layout: WorkspaceLayoutId) => void;
  resetPrefs: () => void;
  importPrefsJson: (rawJson: string) => { ok: boolean; error?: string };
}

const initialPrefs = loadSavedPreferences();
applyPreferencesToDocument(initialPrefs);

export const useSettingsStore = create<SettingsStoreState>((set, get) => ({
  prefs: initialPrefs,
  aiApiKey: '',
  settingsOpen: false,
  settingsSection: 'appearance',

  setSettingsOpen: (open) => {
    const cur = get().prefs;
    const prevOpen = get().settingsOpen;
    if (cur.uiSoundsEnabled && open !== prevOpen) {
      const runtime = resolveActiveThemeRuntime(cur);
      uiSoundEngine.play(open ? 'modalOpen' : 'modalClose', runtime.soundVoice, cur.uiSoundVolume, {
        spatialEnabled: cur.uiSoundSpatialEnabled,
        engineMode: cur.uiSoundEngineMode,
      });
    }
    set({ settingsOpen: open });
  },

  setSettingsSection: (section) => set({ settingsSection: section }),

  openSettingsSection: (section) => {
    const cur = get().prefs;
    const prevOpen = get().settingsOpen;
    if (cur.uiSoundsEnabled && !prevOpen) {
      const runtime = resolveActiveThemeRuntime(cur);
      uiSoundEngine.play('modalOpen', runtime.soundVoice, cur.uiSoundVolume, {
        spatialEnabled: cur.uiSoundSpatialEnabled,
        engineMode: cur.uiSoundEngineMode,
      });
    }
    set({ settingsSection: section, settingsOpen: true });
  },

  setAiApiKey: (key) => set({ aiApiKey: String(key ?? '').trim().slice(0, 512) }),

  updatePrefs: (patch) => {
    const next = clampPreferences({ ...get().prefs, ...patch });
    applyPreferencesToDocument(next);
    savePreferences(next);
    set({ prefs: next });
  },

  applyStylePreset: (themeId) => {
    const spec = STUDIO_THEMES[themeId];
    if (!spec) return;
    const next = clampPreferences({
      ...get().prefs,
      theme: spec.id,
      activeCustomThemeId: null,
      accent: spec.defaultAccent,
      panelRadiusPx: spec.defaultRadiusPx,
      glassBlurPx: spec.defaultBlurPx,
      terminalTheme: spec.defaultTerminalTheme,
    });
    applyPreferencesToDocument(next);
    savePreferences(next);
    set({ prefs: next });
    if (next.uiSoundsEnabled) {
      uiSoundEngine.play('themeSwitch', spec.id, next.uiSoundVolume, {
        spatialEnabled: next.uiSoundSpatialEnabled,
        engineMode: next.uiSoundEngineMode,
      });
    }
  },

  saveCustomTheme: (draft) => {
    const cur = get().prefs;
    const id = draft.id && draft.id.trim() ? draft.id.trim() : `custom-${Date.now().toString(36)}`;
    const normalized: CustomThemeConfig = {
      id,
      name: String(draft.name || 'Custom Studio').trim().slice(0, 32) || 'Custom Studio',
      bgColor: normalizeHex(draft.bgColor, '#061311'),
      panelColor: normalizeHex(draft.panelColor, '#0d211e'),
      accentColor: normalizeHex(draft.accentColor, '#10b981'),
      secondaryGlowColor: normalizeHex(draft.secondaryGlowColor, '#f59e0b'),
      backdropStyle: draft.backdropStyle,
      surfaceFinish: draft.surfaceFinish,
      soundVoice: draft.soundVoice,
      radiusPx: Math.max(4, Math.min(24, Math.round(Number(draft.radiusPx) || 14))),
      blurPx: Math.max(0, Math.min(36, Math.round(Number(draft.blurPx) || 18))),
    };

    const existingIdx = cur.customThemes.findIndex((t) => t.id === id);
    const nextList =
      existingIdx >= 0
        ? cur.customThemes.map((t, i) => (i === existingIdx ? normalized : t))
        : [...cur.customThemes, normalized];

    const computed = buildCustomThemeCssVariables(normalized);
    const next = clampPreferences({
      ...cur,
      customThemes: nextList,
      activeCustomThemeId: normalized.id,
      panelRadiusPx: normalized.radiusPx,
      glassBlurPx: normalized.blurPx,
      terminalTheme: computed.isLight
        ? 'paper'
        : normalized.surfaceFinish === 'glass'
          ? 'prism'
          : 'oled-void',
    });
    applyPreferencesToDocument(next);
    savePreferences(next);
    set({ prefs: next });
    if (next.uiSoundsEnabled) {
      uiSoundEngine.play('themeSwitch', normalized.soundVoice, next.uiSoundVolume, {
        spatialEnabled: next.uiSoundSpatialEnabled,
        engineMode: next.uiSoundEngineMode,
      });
    }
    return normalized;
  },

  activateCustomTheme: (customId) => {
    const cur = get().prefs;
    const found = cur.customThemes.find((t) => t.id === customId);
    if (!found) return;
    const computed = buildCustomThemeCssVariables(found);
    const next = clampPreferences({
      ...cur,
      activeCustomThemeId: found.id,
      panelRadiusPx: found.radiusPx,
      glassBlurPx: found.blurPx,
      terminalTheme: computed.isLight
        ? 'paper'
        : found.surfaceFinish === 'glass'
          ? 'prism'
          : 'oled-void',
    });
    applyPreferencesToDocument(next);
    savePreferences(next);
    set({ prefs: next });
    if (next.uiSoundsEnabled) {
      uiSoundEngine.play('themeSwitch', found.soundVoice, next.uiSoundVolume, {
        spatialEnabled: next.uiSoundSpatialEnabled,
        engineMode: next.uiSoundEngineMode,
      });
    }
  },

  deleteCustomTheme: (customId) => {
    const cur = get().prefs;
    const remaining = cur.customThemes.filter((t) => t.id !== customId);
    const wasActive = cur.activeCustomThemeId === customId;
    const next = clampPreferences({
      ...cur,
      customThemes: remaining,
      activeCustomThemeId: wasActive ? null : cur.activeCustomThemeId,
    });
    applyPreferencesToDocument(next);
    savePreferences(next);
    set({ prefs: next });
  },

  applyLayoutPreset: (layout) => {
    const next = clampPreferences({
      ...get().prefs,
      ...getLayoutPresetPatch(layout),
    });
    applyPreferencesToDocument(next);
    savePreferences(next);
    set({ prefs: next });
  },

  resetPrefs: () => {
    applyPreferencesToDocument(DEFAULT_STUDIO_PREFERENCES);
    savePreferences(DEFAULT_STUDIO_PREFERENCES);
    set({ prefs: DEFAULT_STUDIO_PREFERENCES });
  },

  importPrefsJson: (rawJson) => {
    try {
      const parsed = JSON.parse(rawJson) as Partial<StudioPreferences>;
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: 'Settings JSON must be an object.' };
      }
      const next = clampPreferences(parsed);
      applyPreferencesToDocument(next);
      savePreferences(next);
      set({ prefs: next });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON' };
    }
  },
}));

export function getAiProviderPayload(
  kind: 'tts' | 'stt' | 'director',
  overrides?: Partial<AiProviderClientPayload>,
): AiProviderClientPayload {
  const { prefs, aiApiKey } = useSettingsStore.getState();
  if (kind === 'tts') {
    return {
      baseUrl: prefs.aiBaseUrl,
      endpointUrl: prefs.aiTtsEndpoint,
      apiKey: aiApiKey,
      model: prefs.aiTtsModel,
      voice: prefs.aiTtsVoice,
      format: prefs.aiTtsFormat,
      ...overrides,
    };
  }
  if (kind === 'stt') {
    return {
      baseUrl: prefs.aiBaseUrl,
      endpointUrl: prefs.aiSttEndpoint,
      apiKey: aiApiKey,
      model: prefs.aiSttModel,
      language: prefs.aiSttLanguage,
      ...overrides,
    };
  }
  return {
    baseUrl: prefs.aiBaseUrl,
    endpointUrl: prefs.aiDirectorEndpoint,
    apiKey: aiApiKey,
    model: prefs.aiDirectorModel,
    ...overrides,
  };
}

export function isAiProviderConfigured(kind: 'tts' | 'stt' | 'director'): boolean {
  const payload = getAiProviderPayload(kind);
  return Boolean(payload.apiKey.trim() && (payload.endpointUrl.trim() || payload.baseUrl.trim()));
}
