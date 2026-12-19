import type { Asset, Clip, Track } from '../schema/projectSchema';
import type { ActiveThemeRuntime, StudioThemeId } from '../store/settingsStore';
import { resolveClipThumbnailUrl } from './timelineDetails';

export type ClipColorFamily = 'cyan' | 'indigo' | 'violet' | 'amber' | 'emerald' | 'rose' | 'neutral';

export interface ClipColorPalette {
  bg: string;
  bgSelected: string;
  border: string;
  topAccent: string;
  titleColor: string;
  metaColor: string;
  tagColor: string;
  iconColor: string;
  waveformPlayed: string;
  waveformUnplayed: string;
  waveformCenterLine: string;
  gainLine: string;
  thumbBorder: string;
  minimapColor: string;
}

export interface TimelineThemeTokens {
  mode: 'light' | 'dark';
  finish: 'matte' | 'glass' | 'anime';
  themeKey: string;
  isLight: boolean;
  toolbarBg: string;
  headerBg: string;
  headerHoverBg: string;
  lanesBg: string;
  laneAltBg: string;
  dividerColor: string;
  beatLineColor: string;
  rulerBg: string;
  rulerMinorTick: string;
  rulerHoverLine: string;
  rulerHoverPillBg: string;
  rulerHoverPillText: string;
  markerBg: string;
  markerHoverBg: string;
  markerBorder: string;
  markerText: string;
  transitionBg: string;
  transitionHoverBg: string;
  transitionBorder: string;
  transitionText: string;
  minimapBg: string;
  minimapViewportBg: string;
  footerBg: string;
  clipRadiusPx: number;
  clipBaseShadow: string;
  clipSelectedShadow: string;
  clipBackdropFilter: string;
  trimHandleHoverBg: string;
  disabledHatchBg: string;
  fadeMaskFill: string;
  fadeStroke: string;
  fadeHandleFill: string;
  fadeHandleBorder: string;
  keyframeFill: string;
  keyframeBorder: string;
  keyframeRail: string;
  popoverBg: string;
  popoverBorder: string;
  popoverShadow: string;
  trackCodeStyles: Record<'visual' | 'scene3d' | 'audio', { bg: string; border: string; text: string }>;
  clipPalettes: Record<ClipColorFamily, ClipColorPalette>;
}

export interface ClipVisualPreviewMeta {
  thumbnailUrl: string | null;
  fallbackGradient: string;
  visualKind: 'media' | 'shader' | 'scene3d' | 'template' | 'captions' | 'audio' | 'voice' | 'sfx';
  headlinePreview: string | null;
  badgeCode: string;
}

export const SHADER_PREVIEW_IMAGES: Record<string, string> = {
  obsidian_void: '/src/assets/images/shader_obsidian_void_1796923511773.jpg',
  liquid_glass: '/src/assets/images/shader_liquid_glass_1796923511888.jpg',
  neural_synapse: '/src/assets/images/shader_neural_synapse_1796924935896.jpg',
  aurora_veil: '/src/assets/images/shader_aurora_veil_1796923513839.jpg',
  amber_crt: '/src/assets/images/shader_amber_crt_1796924936889.jpg',
  prism_refract: '/src/assets/images/shader_prism_refract_1796923523247.jpg',
  holo_grid: '/src/assets/images/shader_holo_grid_1796924936921.jpg',
};

export const SCENE3D_PREVIEW_IMAGES: Record<string, string> = {
  orbital_torus: '/src/assets/images/stage_3d_torus_1796923513715.jpg',
  particle_nebula: '/src/assets/images/stage_3d_particles_1796924936465.jpg',
  crystalline_monolith: '/src/assets/images/stage_3d_monolith_1796924937309.jpg',
  extruded_title_3d: '/src/assets/images/stage_3d_torus_1796923513715.jpg',
};

const SHADER_PREVIEW_GRADIENTS: Record<string, string> = {
  obsidian_void: 'radial-gradient(circle at 32% 28%, #38bdf8 0%, #1e3a5f 38%, #070a12 86%)',
  liquid_glass: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 48%, #0f172a 100%)',
  neural_synapse: 'radial-gradient(circle at 68% 35%, #818cf8 0%, #312e81 44%, #0a0918 88%)',
  aurora_veil: 'linear-gradient(145deg, #065f46 0%, #10b981 44%, #0284c7 84%, #07131c 100%)',
  amber_crt: 'radial-gradient(circle at 50% 45%, #fbbf24 0%, #b45309 44%, #1a0c04 88%)',
  prism_refract: 'linear-gradient(135deg, #6d28d9 0%, #ec4899 52%, #fb7185 88%, #18091f 100%)',
  holo_grid: 'linear-gradient(180deg, #0b1120 0%, #0e7490 54%, #22d3ee 62%, #09090b 100%)',
};

const SCENE3D_PREVIEW_GRADIENTS: Record<string, string> = {
  orbital_torus: 'radial-gradient(circle at 50% 45%, #c4b5fd 0%, #6d28d9 45%, #160c2e 92%)',
  crystalline_monolith: 'linear-gradient(145deg, #38bdf8 0%, #7c3aed 48%, #0f172a 100%)',
  particle_nebula: 'radial-gradient(circle at 40% 40%, #67e8f9 0%, #4338ca 48%, #090b1a 92%)',
  extruded_title_3d: 'linear-gradient(135deg, #a78bfa 0%, #4f46e5 52%, #1e1b4b 100%)',
};

export function resolveClipColorFamily(clip: Clip): ClipColorFamily {
  if (clip.labelColor) return clip.labelColor;
  if (clip.kind === 'audio' && clip.voiceoverText) return 'rose';
  switch (clip.kind) {
    case 'video':
      return 'cyan';
    case 'shader':
      return 'indigo';
    case 'scene3d':
      return 'violet';
    case 'template':
      return 'amber';
    case 'audio':
      return 'emerald';
    default:
      return 'neutral';
  }
}

export function resolveClipVisualPreview(
  clip: Clip,
  assetMap: Map<string, Asset>,
): ClipVisualPreviewMeta {
  const asset = clip.assetId ? assetMap.get(clip.assetId) : undefined;
  const mediaThumb = resolveClipThumbnailUrl(clip, assetMap);

  if (clip.kind === 'shader') {
    const preset = clip.preset ?? 'obsidian_void';
    return {
      thumbnailUrl: SHADER_PREVIEW_IMAGES[preset] ?? null,
      fallbackGradient:
        SHADER_PREVIEW_GRADIENTS[preset] ??
        'linear-gradient(135deg, #4f46e5 0%, #0ea5e9 55%, #0f172a 100%)',
      visualKind: 'shader',
      headlinePreview: clip.customWgsl ? 'Custom WGSL' : clip.customGlsl ? 'Custom GLSL' : null,
      badgeCode: clip.customWgsl ? 'WGSL' : 'GLSL',
    };
  }

  if (clip.kind === 'scene3d') {
    const preset = clip.scene3dPreset ?? 'orbital_torus';
    const props = clip.props as Record<string, unknown> | undefined;
    const text3d = typeof props?.text === 'string' && props.text ? props.text : null;
    return {
      thumbnailUrl: SCENE3D_PREVIEW_IMAGES[preset] ?? null,
      fallbackGradient:
        SCENE3D_PREVIEW_GRADIENTS[preset] ??
        'linear-gradient(135deg, #7c3aed 0%, #4338ca 55%, #110c24 100%)',
      visualKind: 'scene3d',
      headlinePreview: text3d ?? (clip.camera ? `${Math.round(clip.camera.fovDeg)}° FOV` : null),
      badgeCode: '3D',
    };
  }

  if (clip.kind === 'template') {
    const props = clip.props as Record<string, unknown> | undefined;
    const isCaptions =
      clip.templateId === 'srt_karaoke_captions' || clip.templateId === 'voice_dialog_subtitle';
    const rawHeadline =
      (typeof props?.line1 === 'string' && props.line1) ||
      (typeof props?.heading === 'string' && props.heading) ||
      (typeof props?.title === 'string' && props.title) ||
      (typeof props?.headline === 'string' && props.headline) ||
      (typeof props?.text === 'string' && props.text) ||
      (typeof props?.caption === 'string' && props.caption) ||
      null;
    return {
      thumbnailUrl: null,
      fallbackGradient: isCaptions
        ? 'linear-gradient(135deg, #0284c7 0%, #6366f1 100%)'
        : 'linear-gradient(135deg, #f59e0b 0%, #d97706 55%, #78350f 100%)',
      visualKind: isCaptions ? 'captions' : 'template',
      headlinePreview: rawHeadline ? rawHeadline.slice(0, 68) : null,
      badgeCode: isCaptions ? 'CC' : 'Aa',
    };
  }

  if (clip.kind === 'audio') {
    const isVoice = Boolean(clip.voiceoverText);
    const isSfx = !isVoice && (asset?.type === 'sfx' || Boolean(asset?.sfxPreset));
    return {
      thumbnailUrl: null,
      fallbackGradient: isVoice
        ? 'linear-gradient(135deg, #e11d48 0%, #9f1239 100%)'
        : isSfx
          ? 'linear-gradient(135deg, #0891b2 0%, #0f766e 100%)'
          : 'linear-gradient(135deg, #059669 0%, #047857 100%)',
      visualKind: isVoice ? 'voice' : isSfx ? 'sfx' : 'audio',
      headlinePreview: isVoice ? clip.voiceoverText!.slice(0, 96) : null,
      badgeCode: isVoice ? 'VO' : isSfx ? 'SFX' : 'AUD',
    };
  }

  return {
    thumbnailUrl: mediaThumb,
    fallbackGradient: 'linear-gradient(135deg, #0284c7 0%, #1d4ed8 55%, #0f172a 100%)',
    visualKind: 'media',
    headlinePreview: asset?.name ?? null,
    badgeCode: asset?.type === 'image' ? 'IMG' : 'VID',
  };
}

function buildLightClipPalettes(): Record<ClipColorFamily, ClipColorPalette> {
  return {
    cyan: {
      bg: 'linear-gradient(180deg, #eff8ff 0%, #dceefb 100%)',
      bgSelected: 'linear-gradient(180deg, #ffffff 0%, #d3ebfc 100%)',
      border: 'rgba(2, 132, 199, 0.34)',
      topAccent: '#0284c7',
      titleColor: '#0c2340',
      metaColor: '#315472',
      tagColor: '#0369a1',
      iconColor: '#0284c7',
      waveformPlayed: '#0284c7',
      waveformUnplayed: 'rgba(2, 132, 199, 0.42)',
      waveformCenterLine: 'rgba(2, 132, 199, 0.22)',
      gainLine: 'rgba(3, 105, 161, 0.78)',
      thumbBorder: 'rgba(2, 132, 199, 0.22)',
      minimapColor: '#0284c7',
    },
    indigo: {
      bg: 'linear-gradient(180deg, #f0f2ff 0%, #e0e5fd 100%)',
      bgSelected: 'linear-gradient(180deg, #ffffff 0%, #d8dffc 100%)',
      border: 'rgba(79, 70, 229, 0.32)',
      topAccent: '#4f46e5',
      titleColor: '#1e1b4b',
      metaColor: '#433f7a',
      tagColor: '#4338ca',
      iconColor: '#4f46e5',
      waveformPlayed: '#4f46e5',
      waveformUnplayed: 'rgba(79, 70, 229, 0.40)',
      waveformCenterLine: 'rgba(79, 70, 229, 0.20)',
      gainLine: 'rgba(67, 56, 202, 0.78)',
      thumbBorder: 'rgba(79, 70, 229, 0.22)',
      minimapColor: '#4f46e5',
    },
    violet: {
      bg: 'linear-gradient(180deg, #f6f0ff 0%, #e9ddfc 100%)',
      bgSelected: 'linear-gradient(180deg, #ffffff 0%, #e2d2fc 100%)',
      border: 'rgba(124, 58, 237, 0.32)',
      topAccent: '#7c3aed',
      titleColor: '#2e1065',
      metaColor: '#563487',
      tagColor: '#6d28d9',
      iconColor: '#7c3aed',
      waveformPlayed: '#7c3aed',
      waveformUnplayed: 'rgba(124, 58, 237, 0.40)',
      waveformCenterLine: 'rgba(124, 58, 237, 0.20)',
      gainLine: 'rgba(109, 40, 217, 0.78)',
      thumbBorder: 'rgba(124, 58, 237, 0.22)',
      minimapColor: '#7c3aed',
    },
    amber: {
      bg: 'linear-gradient(180deg, #fef8ec 0%, #f9ebd0 100%)',
      bgSelected: 'linear-gradient(180deg, #fffdf8 0%, #f7e3bd 100%)',
      border: 'rgba(217, 119, 6, 0.36)',
      topAccent: '#d97706',
      titleColor: '#451a03',
      metaColor: '#7c4814',
      tagColor: '#b45309',
      iconColor: '#d97706',
      waveformPlayed: '#d97706',
      waveformUnplayed: 'rgba(217, 119, 6, 0.42)',
      waveformCenterLine: 'rgba(217, 119, 6, 0.22)',
      gainLine: 'rgba(180, 83, 9, 0.80)',
      thumbBorder: 'rgba(217, 119, 6, 0.24)',
      minimapColor: '#d97706',
    },
    emerald: {
      bg: 'linear-gradient(180deg, #edfbf4 0%, #d8f3e6 100%)',
      bgSelected: 'linear-gradient(180deg, #f8fffc 0%, #caeedc 100%)',
      border: 'rgba(5, 150, 105, 0.34)',
      topAccent: '#059669',
      titleColor: '#064e3b',
      metaColor: '#1f6450',
      tagColor: '#047857',
      iconColor: '#059669',
      waveformPlayed: '#059669',
      waveformUnplayed: 'rgba(5, 150, 105, 0.44)',
      waveformCenterLine: 'rgba(5, 150, 105, 0.24)',
      gainLine: 'rgba(4, 120, 87, 0.82)',
      thumbBorder: 'rgba(5, 150, 105, 0.22)',
      minimapColor: '#059669',
    },
    rose: {
      bg: 'linear-gradient(180deg, #fff1f5 0%, #fbdde6 100%)',
      bgSelected: 'linear-gradient(180deg, #ffffff 0%, #f9cfdc 100%)',
      border: 'rgba(225, 29, 72, 0.32)',
      topAccent: '#e11d48',
      titleColor: '#4c0519',
      metaColor: '#882442',
      tagColor: '#be123c',
      iconColor: '#e11d48',
      waveformPlayed: '#e11d48',
      waveformUnplayed: 'rgba(225, 29, 72, 0.42)',
      waveformCenterLine: 'rgba(225, 29, 72, 0.22)',
      gainLine: 'rgba(190, 18, 60, 0.80)',
      thumbBorder: 'rgba(225, 29, 72, 0.22)',
      minimapColor: '#e11d48',
    },
    neutral: {
      bg: 'linear-gradient(180deg, #f8f7f3 0%, #ebe8e0 100%)',
      bgSelected: 'linear-gradient(180deg, #ffffff 0%, #e3dfd5 100%)',
      border: 'rgba(71, 85, 105, 0.28)',
      topAccent: '#64748b',
      titleColor: '#1e293b',
      metaColor: '#475569',
      tagColor: '#334155',
      iconColor: '#475569',
      waveformPlayed: '#475569',
      waveformUnplayed: 'rgba(71, 85, 105, 0.40)',
      waveformCenterLine: 'rgba(71, 85, 105, 0.20)',
      gainLine: 'rgba(51, 65, 85, 0.78)',
      thumbBorder: 'rgba(71, 85, 105, 0.20)',
      minimapColor: '#64748b',
    },
  };
}

function buildDarkClipPalettes(variant: 'pitch-black' | 'studio-dark' | 'neo-anime' | 'liquid-glass'): Record<ClipColorFamily, ClipColorPalette> {
  const isGlass = variant === 'liquid-glass';
  const isAnime = variant === 'neo-anime';
  const isGraphite = variant === 'studio-dark';

  const make = (
    topHex: string,
    lightHex: string,
    rgb: string,
    solidTop: string,
    solidBot: string,
    graphiteTop: string,
    graphiteBot: string,
  ): ClipColorPalette => ({
    bg: isGlass
      ? `linear-gradient(160deg, rgba(255,255,255,0.14) 0%, rgba(${rgb}, 0.28) 38%, rgba(${rgb}, 0.16) 100%)`
      : isGraphite
        ? `linear-gradient(180deg, ${graphiteTop} 0%, ${graphiteBot} 100%)`
        : isAnime
          ? `linear-gradient(180deg, rgba(${rgb}, 0.22) 0%, #141724 100%)`
          : `linear-gradient(180deg, ${solidTop} 0%, ${solidBot} 100%)`,
    bgSelected: isGlass
      ? `linear-gradient(160deg, rgba(255,255,255,0.22) 0%, rgba(${rgb}, 0.42) 48%, rgba(${rgb}, 0.24) 100%)`
      : isAnime
        ? `linear-gradient(180deg, rgba(${rgb}, 0.34) 0%, #1a1e30 100%)`
        : `linear-gradient(180deg, rgba(${rgb}, 0.30) 0%, ${solidBot} 100%)`,
    border: isGlass
      ? `rgba(${rgb}, 0.46)`
      : isAnime
        ? `rgba(${rgb}, 0.56)`
        : `rgba(${rgb}, 0.36)`,
    topAccent: topHex,
    titleColor: '#f8fafc',
    metaColor: isGlass ? 'rgba(241, 245, 249, 0.78)' : 'rgba(226, 232, 240, 0.68)',
    tagColor: lightHex,
    iconColor: lightHex,
    waveformPlayed: lightHex,
    waveformUnplayed: `rgba(${rgb}, 0.44)`,
    waveformCenterLine: `rgba(${rgb}, 0.24)`,
    gainLine: isGlass ? 'rgba(255, 255, 255, 0.80)' : `rgba(${rgb}, 0.85)`,
    thumbBorder: isGlass ? 'rgba(224, 242, 254, 0.24)' : 'rgba(255, 255, 255, 0.12)',
    minimapColor: topHex,
  });

  return {
    cyan: make('#38bdf8', '#7dd3fc', '56, 189, 248', '#111b2a', '#0c131f', '#1c2636', '#151d2a'),
    indigo: make('#818cf8', '#a5b4fc', '129, 140, 248', '#14192e', '#0e1121', '#1f233a', '#171a2d'),
    violet: make('#a78bfa', '#c4b5fd', '167, 139, 250', '#1c152e', '#130e21', '#261f3b', '#1c162d'),
    amber: make('#f59e0b', '#fcd34d', '245, 158, 11', '#231a10', '#18110a', '#2d2318', '#211910'),
    emerald: make('#34d399', '#6ee7b7', '52, 211, 153', '#0e201b', '#091512', '#172b25', '#11201b'),
    rose: make('#fb7185', '#fda4af', '251, 113, 133', '#27131d', '#1a0c13', '#311b26', '#24131c'),
    neutral: make('#94a3b8', '#cbd5e1', '148, 163, 184', '#181c24', '#11141a', '#232833', '#1a1e26'),
  };
}

/**
 * Pure deterministic theme token generator that syncs the entire Multi-Track Timeline
 * and Minimap with every built-in theme (Pitch Black, Studio Dark, Daylight Light,
 * Neo-Tokyo Anime, Liquid Glass) and every custom user theme.
 */
export function resolveTimelineThemeTokens(
  runtime: ActiveThemeRuntime,
  builtInTheme: StudioThemeId,
): TimelineThemeTokens {
  const isLight = runtime.isLight;
  const finish = runtime.surfaceFinish;
  const themeKey = runtime.isCustom
    ? `custom:${runtime.customTheme?.id ?? 'user'}`
    : builtInTheme;

  if (isLight) {
    return {
      mode: 'light',
      finish,
      themeKey,
      isLight: true,
      toolbarBg: 'rgba(255, 255, 255, 0.62)',
      headerBg: 'rgba(246, 244, 239, 0.86)',
      headerHoverBg: 'rgba(15, 23, 42, 0.045)',
      lanesBg: finish === 'glass' ? 'rgba(244, 242, 237, 0.64)' : '#ebe8e0',
      laneAltBg: 'rgba(20, 23, 31, 0.032)',
      dividerColor: 'rgba(20, 23, 31, 0.09)',
      beatLineColor: 'rgba(20, 23, 31, 0.065)',
      rulerBg: 'rgba(251, 250, 247, 0.96)',
      rulerMinorTick: 'rgba(20, 23, 31, 0.22)',
      rulerHoverLine: 'rgba(20, 23, 31, 0.34)',
      rulerHoverPillBg: '#14171f',
      rulerHoverPillText: '#ffffff',
      markerBg: 'rgba(255, 255, 255, 0.96)',
      markerHoverBg: '#ffffff',
      markerBorder: 'rgba(var(--studio-accent-rgb), 0.45)',
      markerText: '#14171f',
      transitionBg: 'rgba(255, 255, 255, 0.96)',
      transitionHoverBg: '#ffffff',
      transitionBorder: 'rgba(var(--studio-accent-rgb), 0.65)',
      transitionText: '#14171f',
      minimapBg: 'rgba(243, 240, 234, 0.92)',
      minimapViewportBg: 'rgba(var(--studio-accent-rgb), 0.14)',
      footerBg: 'rgba(247, 245, 240, 0.92)',
      clipRadiusPx: finish === 'glass' ? 8 : finish === 'anime' ? 3 : 6,
      clipBaseShadow:
        '0 1px 2px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.78)',
      clipSelectedShadow:
        '0 0 0 1.5px var(--studio-accent), 0 4px 12px -2px rgba(var(--studio-accent-rgb), 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.92)',
      clipBackdropFilter: finish === 'glass' ? 'blur(10px) saturate(140%)' : 'none',
      trimHandleHoverBg: 'rgba(20, 23, 31, 0.24)',
      disabledHatchBg:
        'repeating-linear-gradient(-45deg, rgba(20, 23, 31, 0.12) 0 4px, transparent 4px 10px)',
      fadeMaskFill: 'rgba(20, 23, 31, 0.12)',
      fadeStroke: '#047857',
      fadeHandleFill: '#059669',
      fadeHandleBorder: '#ffffff',
      keyframeFill: '#d97706',
      keyframeBorder: '#ffffff',
      keyframeRail: 'rgba(217, 119, 6, 0.62)',
      popoverBg: 'rgba(255, 255, 255, 0.97)',
      popoverBorder: 'rgba(20, 23, 31, 0.14)',
      popoverShadow: '0 18px 40px -10px rgba(15, 23, 42, 0.22), 0 2px 6px rgba(15, 23, 42, 0.08)',
      trackCodeStyles: {
        visual: {
          bg: 'rgba(2, 132, 199, 0.12)',
          border: 'rgba(2, 132, 199, 0.34)',
          text: '#0369a1',
        },
        scene3d: {
          bg: 'rgba(124, 58, 237, 0.12)',
          border: 'rgba(124, 58, 237, 0.34)',
          text: '#6d28d9',
        },
        audio: {
          bg: 'rgba(5, 150, 105, 0.12)',
          border: 'rgba(5, 150, 105, 0.34)',
          text: '#047857',
        },
      },
      clipPalettes: buildLightClipPalettes(),
    };
  }

  const darkVariant: 'pitch-black' | 'studio-dark' | 'neo-anime' | 'liquid-glass' =
    finish === 'glass'
      ? 'liquid-glass'
      : finish === 'anime'
        ? 'neo-anime'
        : builtInTheme === 'studio-dark'
          ? 'studio-dark'
          : 'pitch-black';

  const isGlass = darkVariant === 'liquid-glass';
  const isAnime = darkVariant === 'neo-anime';
  const isGraphite = darkVariant === 'studio-dark';

  return {
    mode: 'dark',
    finish,
    themeKey,
    isLight: false,
    toolbarBg: isGlass
      ? 'rgba(16, 26, 52, 0.36)'
      : isAnime
        ? 'rgba(18, 21, 32, 0.85)'
        : 'transparent',
    headerBg: isGlass
      ? 'rgba(10, 18, 38, 0.42)'
      : isAnime
        ? 'rgba(13, 16, 25, 0.88)'
        : isGraphite
          ? 'rgba(18, 21, 29, 0.82)'
          : 'rgba(7, 8, 12, 0.86)',
    headerHoverBg: isGlass
      ? 'rgba(224, 242, 254, 0.08)'
      : isAnime
        ? 'rgba(255, 46, 84, 0.10)'
        : 'rgba(255, 255, 255, 0.04)',
    lanesBg: isGlass
      ? 'rgba(7, 13, 28, 0.38)'
      : isAnime
        ? 'rgba(10, 12, 20, 0.90)'
        : isGraphite
          ? '#11141c'
          : '#050609',
    laneAltBg: isGlass
      ? 'rgba(224, 242, 254, 0.032)'
      : isAnime
        ? 'rgba(250, 246, 239, 0.025)'
        : 'rgba(255, 255, 255, 0.018)',
    dividerColor: isGlass
      ? 'rgba(224, 242, 254, 0.12)'
      : isAnime
        ? 'rgba(250, 246, 239, 0.09)'
        : 'rgba(255, 255, 255, 0.06)',
    beatLineColor: isGlass
      ? 'rgba(186, 230, 253, 0.075)'
      : 'rgba(255, 255, 255, 0.038)',
    rulerBg: isGlass
      ? 'rgba(12, 22, 46, 0.72)'
      : isAnime
        ? 'rgba(17, 20, 31, 0.96)'
        : isGraphite
          ? 'rgba(22, 25, 34, 0.96)'
          : 'rgba(9, 10, 14, 0.96)',
    rulerMinorTick: isGlass
      ? 'rgba(224, 242, 254, 0.24)'
      : 'rgba(255, 255, 255, 0.16)',
    rulerHoverLine: isGlass
      ? 'rgba(186, 230, 253, 0.42)'
      : 'rgba(255, 255, 255, 0.28)',
    rulerHoverPillBg: isGlass ? 'rgba(14, 24, 52, 0.92)' : 'rgba(6, 8, 14, 0.92)',
    rulerHoverPillText: '#f8fafc',
    markerBg: isGlass
      ? 'rgba(18, 32, 64, 0.84)'
      : isAnime
        ? 'rgba(24, 28, 42, 0.95)'
        : 'rgba(16, 20, 30, 0.94)',
    markerHoverBg: isGlass
      ? 'rgba(28, 48, 92, 0.92)'
      : isAnime
        ? 'rgba(38, 28, 46, 0.98)'
        : 'rgba(26, 33, 48, 0.98)',
    markerBorder: isAnime
      ? 'rgba(255, 200, 87, 0.52)'
      : 'rgba(var(--studio-accent-rgb), 0.55)',
    markerText: '#f8fafc',
    transitionBg: isGlass
      ? 'rgba(14, 25, 54, 0.92)'
      : isAnime
        ? 'rgba(20, 22, 34, 0.96)'
        : 'rgba(9, 11, 16, 0.96)',
    transitionHoverBg: isGlass
      ? 'rgba(26, 44, 86, 0.96)'
      : 'rgba(22, 26, 36, 0.98)',
    transitionBorder: 'rgba(var(--studio-accent-rgb), 0.78)',
    transitionText: '#f8fafc',
    minimapBg: isGlass
      ? 'rgba(8, 15, 34, 0.50)'
      : isAnime
        ? 'rgba(12, 14, 22, 0.90)'
        : isGraphite
          ? 'rgba(15, 18, 25, 0.88)'
          : 'rgba(4, 5, 8, 0.90)',
    minimapViewportBg: isGlass
      ? 'rgba(186, 230, 253, 0.14)'
      : 'rgba(255, 255, 255, 0.08)',
    footerBg: isGlass
      ? 'rgba(10, 18, 40, 0.52)'
      : isAnime
        ? 'rgba(14, 17, 26, 0.92)'
        : isGraphite
          ? 'rgba(18, 21, 29, 0.90)'
          : 'rgba(7, 8, 12, 0.92)',
    clipRadiusPx: isGlass ? 8 : isAnime ? 3 : 5,
    clipBaseShadow: isGlass
      ? '0 4px 14px -4px rgba(2, 6, 23, 0.52), inset 0 1px 0.5px rgba(255, 255, 255, 0.28)'
      : isAnime
        ? '2px 2px 0 rgba(4, 5, 10, 0.88), inset 0 1px 0 rgba(250, 246, 239, 0.10)'
        : '0 1px 3px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.07)',
    clipSelectedShadow: isGlass
      ? '0 0 0 1.5px var(--studio-accent), 0 8px 20px -4px rgba(var(--studio-accent-rgb), 0.42), inset 0 1px 1px rgba(255, 255, 255, 0.48)'
      : isAnime
        ? '0 0 0 1.5px var(--studio-accent), 3px 3px 0 rgba(var(--studio-accent-rgb), 0.45)'
        : '0 0 0 1.5px var(--studio-accent), 0 4px 14px rgba(0, 0, 0, 0.55)',
    clipBackdropFilter: isGlass ? 'blur(14px) saturate(165%)' : 'none',
    trimHandleHoverBg: 'rgba(255, 255, 255, 0.42)',
    disabledHatchBg:
      'repeating-linear-gradient(-45deg, rgba(0, 0, 0, 0.42) 0 4px, transparent 4px 10px)',
    fadeMaskFill: 'rgba(0, 0, 0, 0.42)',
    fadeStroke: 'rgba(110, 231, 183, 0.82)',
    fadeHandleFill: '#6ee7b7',
    fadeHandleBorder: '#090b10',
    keyframeFill: '#fcd34d',
    keyframeBorder: '#090b10',
    keyframeRail: 'rgba(252, 211, 77, 0.72)',
    popoverBg: isGlass
      ? 'rgba(12, 21, 46, 0.92)'
      : isAnime
        ? 'rgba(18, 21, 33, 0.97)'
        : isGraphite
          ? 'rgba(23, 27, 36, 0.97)'
          : 'rgba(11, 12, 17, 0.97)',
    popoverBorder: isGlass
      ? 'rgba(186, 230, 253, 0.34)'
      : isAnime
        ? 'rgba(250, 246, 239, 0.24)'
        : 'rgba(255, 255, 255, 0.16)',
    popoverShadow: isAnime
      ? '6px 6px 0 rgba(4, 5, 10, 0.94)'
      : '0 20px 44px -10px rgba(0, 0, 0, 0.78)',
    trackCodeStyles: {
      visual: {
        bg: 'rgba(56, 189, 248, 0.14)',
        border: 'rgba(56, 189, 248, 0.32)',
        text: '#7dd3fc',
      },
      scene3d: {
        bg: 'rgba(167, 139, 250, 0.14)',
        border: 'rgba(167, 139, 250, 0.32)',
        text: '#c4b5fd',
      },
      audio: {
        bg: 'rgba(52, 211, 153, 0.14)',
        border: 'rgba(52, 211, 153, 0.32)',
        text: '#6ee7b7',
      },
    },
    clipPalettes: buildDarkClipPalettes(darkVariant),
  };
}

export function getTrackBadgeStyle(
  track: Track,
  tokens: TimelineThemeTokens,
): { bg: string; border: string; text: string } {
  if (track.kind === 'audio') return tokens.trackCodeStyles.audio;
  if (track.kind === 'scene3d') return tokens.trackCodeStyles.scene3d;
  return tokens.trackCodeStyles.visual;
}
