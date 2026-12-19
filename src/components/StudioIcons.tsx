import React, { useState } from 'react';
import { type StudioThemeId, useSettingsStore } from '../store/settingsStore';
import { getThemeVisualAsset, THEME_VISUAL_ASSETS } from '../utils/themeAssets';
import { resolveBrowserAssetUrl } from '../utils/runtimeEnv';

export const THEME_APP_ICONS: Record<
  StudioThemeId,
  { src: string; scaleClass: string; borderClass: string; glowStyle: string; bannerSrc: string }
> = {
  'pitch-black': {
    src: THEME_VISUAL_ASSETS['pitch-black'].iconSrc,
    scaleClass: THEME_VISUAL_ASSETS['pitch-black'].iconScaleClass,
    borderClass: THEME_VISUAL_ASSETS['pitch-black'].iconBorderClass,
    glowStyle: THEME_VISUAL_ASSETS['pitch-black'].iconGlowStyle,
    bannerSrc: THEME_VISUAL_ASSETS['pitch-black'].bannerSrc,
  },
  'studio-dark': {
    src: THEME_VISUAL_ASSETS['studio-dark'].iconSrc,
    scaleClass: THEME_VISUAL_ASSETS['studio-dark'].iconScaleClass,
    borderClass: THEME_VISUAL_ASSETS['studio-dark'].iconBorderClass,
    glowStyle: THEME_VISUAL_ASSETS['studio-dark'].iconGlowStyle,
    bannerSrc: THEME_VISUAL_ASSETS['studio-dark'].bannerSrc,
  },
  'studio-light': {
    src: THEME_VISUAL_ASSETS['studio-light'].iconSrc,
    scaleClass: THEME_VISUAL_ASSETS['studio-light'].iconScaleClass,
    borderClass: THEME_VISUAL_ASSETS['studio-light'].iconBorderClass,
    glowStyle: THEME_VISUAL_ASSETS['studio-light'].iconGlowStyle,
    bannerSrc: THEME_VISUAL_ASSETS['studio-light'].bannerSrc,
  },
  'neo-anime': {
    src: THEME_VISUAL_ASSETS['neo-anime'].iconSrc,
    scaleClass: THEME_VISUAL_ASSETS['neo-anime'].iconScaleClass,
    borderClass: THEME_VISUAL_ASSETS['neo-anime'].iconBorderClass,
    glowStyle: THEME_VISUAL_ASSETS['neo-anime'].iconGlowStyle,
    bannerSrc: THEME_VISUAL_ASSETS['neo-anime'].bannerSrc,
  },
  'liquid-glass': {
    src: THEME_VISUAL_ASSETS['liquid-glass'].iconSrc,
    scaleClass: THEME_VISUAL_ASSETS['liquid-glass'].iconScaleClass,
    borderClass: THEME_VISUAL_ASSETS['liquid-glass'].iconBorderClass,
    glowStyle: THEME_VISUAL_ASSETS['liquid-glass'].iconGlowStyle,
    bannerSrc: THEME_VISUAL_ASSETS['liquid-glass'].bannerSrc,
  },
};

export const STAREDIT_ICON_SRC = THEME_APP_ICONS['pitch-black'].src;

export const StarEditEmblem: React.FC<{
  size?: number;
  className?: string;
  themeOverride?: StudioThemeId;
}> = ({ size = 26, className = '', themeOverride }) => {
  const activeTheme = useSettingsStore((s) => s.prefs.theme);
  const resolvedTheme = themeOverride ?? activeTheme;
  const spec = THEME_APP_ICONS[resolvedTheme] ?? THEME_APP_ICONS['pitch-black'];
  const iconSrc = resolveBrowserAssetUrl(spec.src);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const imgFailed = !iconSrc || failedSrc === iconSrc;

  const radius = size >= 64 ? 'rounded-2xl' : size >= 36 ? 'rounded-xl' : 'rounded-lg';

  return (
    <div
      style={{ width: size, height: size, boxShadow: spec.glowStyle }}
      className={`${radius} overflow-hidden border shrink-0 relative flex items-center justify-center ${spec.borderClass} ${className}`}
    >
      {!imgFailed ? (
        <img
          src={iconSrc}
          alt="StarEdit Studio app icon"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(iconSrc)}
          className={`w-full h-full object-cover transition-transform duration-300 ${spec.scaleClass}`}
        />
      ) : (
        <svg viewBox="0 0 64 64" fill="none" className="w-[74%] h-[74%]" aria-hidden="true">
          <path
            d="M32 4L39.5 24.5L60 32L39.5 39.5L32 60L24.5 39.5L4 32L24.5 24.5L32 4Z"
            fill="var(--studio-accent)"
            fillOpacity="0.92"
          />
          <path
            d="M32 14L36.2 27.8L50 32L36.2 36.2L32 50L27.8 36.2L14 32L27.8 27.8L32 14Z"
            fill="#ffffff"
            fillOpacity="0.82"
          />
        </svg>
      )}
    </div>
  );
};

export const ThemeArtworkBanner: React.FC<{
  themeId: StudioThemeId;
  className?: string;
  alt?: string;
  showScrim?: boolean;
}> = ({ themeId, className = 'w-full h-20', alt, showScrim = true }) => {
  const asset = getThemeVisualAsset(themeId);
  const bannerSrc = resolveBrowserAssetUrl(asset.bannerSrc);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const isBroken = !bannerSrc || failedSrc === bannerSrc;

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{ background: asset.bannerFallbackGradient }}
    >
      {!isBroken && (
        <img
          src={bannerSrc}
          alt={alt ?? `${asset.surfaceLabel} theme artwork`}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(bannerSrc)}
          style={{ objectPosition: asset.bannerPosition }}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
        />
      )}
      {showScrim && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{ background: asset.bannerScrim }}
        />
      )}
    </div>
  );
};

// ============================================================================
// CUSTOM DUAL-TONE PRO NLE VECTOR ICON SUITE (Theme-Adaptive Precision SVGs)
// ============================================================================

export interface StudioIconProps {
  size?: number;
  className?: string;
}

export const AiSkillsStudioIcon: React.FC<StudioIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path
      d="M10 2.2L12.1 7.9L17.8 10L12.1 12.1L10 17.8L7.9 12.1L2.2 10L7.9 7.9L10 2.2Z"
      fill="var(--studio-accent)"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinejoin="round"
    />
    <circle cx="10" cy="10" r="1.65" fill="currentColor" />
    <path d="M15.4 3.4V5.6M14.3 4.5H16.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
  </svg>
);

export const CreatePlateIcon: React.FC<StudioIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <rect
      x="2.25"
      y="3.5"
      width="15.5"
      height="13"
      rx="2.5"
      fill="var(--studio-accent)"
      fillOpacity="0.12"
      stroke="currentColor"
      strokeWidth="1.45"
    />
    <path d="M6.2 13L9.1 9.6L11.4 11.9L13.5 9.1L15.6 13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="6.5" cy="7.2" r="1.1" fill="currentColor" />
  </svg>
);

export const ShaderPrismIcon: React.FC<StudioIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.45" />
    <path
      d="M10 3.2L14.5 10L10 16.8L5.5 10L10 3.2Z"
      fill="var(--studio-accent)"
      fillOpacity="0.22"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <circle cx="10" cy="10" r="1.7" fill="currentColor" />
  </svg>
);

export const MotionTitleIcon: React.FC<StudioIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path
      d="M3 6.2L10 2.6L17 6.2L10 9.8L3 6.2Z"
      fill="var(--studio-accent)"
      fillOpacity="0.22"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path d="M3.2 10.2L10 13.7L16.8 10.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M3.2 13.8L10 17.2L16.8 13.8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" opacity="0.72" />
  </svg>
);

export const CaptionsSyncIcon: React.FC<StudioIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <rect
      x="2.25"
      y="4"
      width="15.5"
      height="12"
      rx="2.5"
      fill="var(--studio-accent)"
      fillOpacity="0.12"
      stroke="currentColor"
      strokeWidth="1.45"
    />
    <path d="M5.5 9.2H9.2M11.3 9.2H14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M5.5 12.6H12.2M14 12.6H14.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.8" />
  </svg>
);

export const TransitionBridgeIcon: React.FC<StudioIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path
      d="M2.5 5.2L9.4 10L2.5 14.8V5.2Z"
      fill="var(--studio-accent)"
      fillOpacity="0.24"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path
      d="M17.5 5.2L10.6 10L17.5 14.8V5.2Z"
      fill="currentColor"
      fillOpacity="0.12"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <line x1="10" y1="3" x2="10" y2="17" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="2 2" />
  </svg>
);

export const Stage3DCubeIcon: React.FC<StudioIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path
      d="M10 2.4L16.8 6.2V13.8L10 17.6L3.2 13.8V6.2L10 2.4Z"
      fill="var(--studio-accent)"
      fillOpacity="0.14"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinejoin="round"
    />
    <path d="M10 10V17.4M10 10L16.6 6.3M10 10L3.4 6.3" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
  </svg>
);

export const AudioConsoleIcon: React.FC<StudioIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M3 10.5V9.5M6 13.8V6.2M9.5 16V4M13 13V7M16.5 11.2V8.8" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    <circle cx="9.5" cy="10" r="1.5" fill="var(--studio-accent)" />
  </svg>
);

export const MediaVaultIcon: React.FC<StudioIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path
      d="M2.5 6.2C2.5 5.1 3.4 4.2 4.5 4.2H8.1L9.8 6H15.5C16.6 6 17.5 6.9 17.5 8V14.2C17.5 15.3 16.6 16.2 15.5 16.2H4.5C3.4 16.2 2.5 15.3 2.5 14.2V6.2Z"
      fill="var(--studio-accent)"
      fillOpacity="0.15"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinejoin="round"
    />
    <path d="M8.5 9.2L12.3 11.2L8.5 13.2V9.2Z" fill="currentColor" />
  </svg>
);

export const McpAgentIcon: React.FC<StudioIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <rect
      x="2.5"
      y="3.2"
      width="15"
      height="13.6"
      rx="2.5"
      fill="var(--studio-accent)"
      fillOpacity="0.12"
      stroke="currentColor"
      strokeWidth="1.45"
    />
    <path d="M5.8 8L8.4 10L5.8 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M10.4 12.2H14.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

// Pro Timeline Tool Icons (V, B, R, C)
export const SelectArrowIcon: React.FC<StudioIconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path
      d="M3.2 2.2L12.6 8.2L8.3 9.2L6.5 13.6L3.2 2.2Z"
      fill="var(--studio-accent)"
      fillOpacity="0.2"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
  </svg>
);

export const RippleTrimIcon: React.FC<StudioIconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <line x1="8" y1="2.2" x2="8" y2="13.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M5.5 5.3L2.8 8L5.5 10.7" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M10.5 5.3L13.2 8L10.5 10.7" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const RateStretchIcon: React.FC<StudioIconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <circle cx="8" cy="8.5" r="5.3" stroke="currentColor" strokeWidth="1.35" fill="var(--studio-accent)" fillOpacity="0.14" />
    <path d="M8 8.5L10.8 6.1" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
    <path d="M6.2 2H9.8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
  </svg>
);

export const RazorBladeIcon: React.FC<StudioIconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path
      d="M3.2 12.8L11.8 3.2L13.4 4.8L6.4 12.8H3.2Z"
      fill="var(--studio-accent)"
      fillOpacity="0.22"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
    <line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" strokeWidth="1.15" strokeDasharray="2 2" opacity="0.65" />
  </svg>
);

export const SnapshotHistoryIcon: React.FC<StudioIconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path
      d="M3.2 8A4.8 4.8 0 1 1 4.6 11.4"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <path d="M2.2 5.2V8.2H5.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 5.4V8.2L10.1 9.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SocialCropIcon: React.FC<StudioIconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <rect x="1.8" y="3.2" width="12.4" height="9.6" rx="1.6" stroke="currentColor" strokeWidth="1.2" opacity="0.48" />
    <rect
      x="5.4"
      y="2.2"
      width="5.2"
      height="11.6"
      rx="1.2"
      fill="var(--studio-accent)"
      fillOpacity="0.22"
      stroke="currentColor"
      strokeWidth="1.35"
    />
  </svg>
);

export const EjectPanelIcon: React.FC<{ size?: number; className?: string }> = ({
  size,
  className = 'w-3.5 h-3.5',
}) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    width={size}
    height={size}
    className={size ? undefined : className}
    aria-hidden="true"
  >
    <rect x="2" y="4.5" width="9.5" height="9.5" rx="2" stroke="currentColor" strokeWidth="1.35" opacity="0.6" />
    <path d="M8.5 2H14V7.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M13.5 2.5L7.5 8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const MultiWindowIcon: React.FC<{ size?: number; className?: string }> = ({
  size,
  className = 'w-3.5 h-3.5',
}) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    width={size}
    height={size}
    className={size ? undefined : className}
    aria-hidden="true"
  >
    <rect x="1.75" y="4.75" width="9.5" height="8.5" rx="1.75" stroke="currentColor" strokeWidth="1.3" />
    <path d="M4.75 4.75V3.5C4.75 2.53 5.53 1.75 6.5 1.75H12.5C13.47 1.75 14.25 2.53 14.25 3.5V9.5C14.25 10.47 13.47 11.25 12.5 11.25H11.25" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    <line x1="2" y1="7.5" x2="11" y2="7.5" stroke="currentColor" strokeWidth="1.1" opacity="0.55" />
  </svg>
);

export const LayoutMiniGlyph: React.FC<{ variant: 'editing' | 'color' | 'agent-dev' | 'cinema-focus' }> = ({
  variant,
}) => {
  if (variant === 'editing') {
    return (
      <svg viewBox="0 0 40 24" fill="none" className="w-10 h-6 shrink-0" aria-hidden="true">
        <rect x="1" y="1" width="7" height="14" rx="2" fill="currentColor" opacity="0.32" />
        <rect x="10" y="1" width="19" height="14" rx="2" fill="currentColor" opacity="0.72" />
        <rect x="31" y="1" width="8" height="14" rx="2" fill="currentColor" opacity="0.32" />
        <rect x="1" y="17" width="22" height="6" rx="1.5" fill="currentColor" opacity="0.45" />
        <rect x="25" y="17" width="14" height="6" rx="1.5" fill="currentColor" opacity="0.6" />
      </svg>
    );
  }
  if (variant === 'color') {
    return (
      <svg viewBox="0 0 40 24" fill="none" className="w-10 h-6 shrink-0" aria-hidden="true">
        <rect x="1" y="1" width="26" height="15" rx="2" fill="currentColor" opacity="0.72" />
        <rect x="29" y="1" width="10" height="15" rx="2" fill="currentColor" opacity="0.52" />
        <rect x="1" y="18" width="38" height="5" rx="1.5" fill="currentColor" opacity="0.35" />
      </svg>
    );
  }
  if (variant === 'agent-dev') {
    return (
      <svg viewBox="0 0 40 24" fill="none" className="w-10 h-6 shrink-0" aria-hidden="true">
        <rect x="1" y="1" width="8" height="11" rx="2" fill="currentColor" opacity="0.35" />
        <rect x="11" y="1" width="28" height="11" rx="2" fill="currentColor" opacity="0.65" />
        <rect x="1" y="14" width="16" height="9" rx="1.5" fill="currentColor" opacity="0.42" />
        <rect x="19" y="14" width="20" height="9" rx="1.5" fill="currentColor" opacity="0.82" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 24" fill="none" className="w-10 h-6 shrink-0" aria-hidden="true">
      <rect x="1" y="1" width="38" height="17" rx="2" fill="currentColor" opacity="0.8" />
      <rect x="1" y="20" width="38" height="3" rx="1" fill="currentColor" opacity="0.35" />
    </svg>
  );
};

// ============================================================================
// MINIATURE VISUAL PREVIEWS FOR MOTION TEMPLATES & TRANSITION BRIDGES
// ============================================================================

export const MotionTemplateArtwork: React.FC<{ templateId: string }> = ({ templateId }) => {
  return (
    <div
      aria-hidden="true"
      className="h-[58px] w-full relative overflow-hidden bg-[#080a0f] border-b studio-border flex items-center justify-center"
    >
      <div
        className="absolute inset-0 opacity-35"
        style={{
          background:
            'radial-gradient(ellipse 80% 70% at 30% 30%, rgba(var(--studio-accent-rgb), 0.35), transparent 72%)',
        }}
      />
      {templateId === 'kinetic_headline_slam' && (
        <svg viewBox="0 0 200 58" className="w-full h-full relative z-10">
          <rect x="22" y="13" width="22" height="2" rx="1" fill="var(--studio-accent)" />
          <rect x="22" y="20" width="108" height="9" rx="2" fill="#ffffff" fillOpacity="0.92" />
          <rect x="22" y="33" width="136" height="9" rx="2" fill="var(--studio-accent)" fillOpacity="0.88" />
          <rect x="22" y="46" width="84" height="3" rx="1.5" fill="#cbd5e1" fillOpacity="0.45" />
        </svg>
      )}
      {templateId === 'studio_ui_walkthrough' && (
        <svg viewBox="0 0 200 58" className="w-full h-full relative z-10">
          <rect x="14" y="12" width="66" height="34" rx="5" fill="#ffffff" fillOpacity="0.08" stroke="#ffffff" strokeOpacity="0.18" />
          <rect x="20" y="19" width="34" height="4" rx="1" fill="#ffffff" fillOpacity="0.85" />
          <rect x="20" y="27" width="48" height="3" rx="1" fill="var(--studio-accent)" />
          <rect x="88" y="10" width="98" height="38" rx="6" fill="#0d111a" stroke="var(--studio-accent)" strokeOpacity="0.55" />
          <rect x="96" y="18" width="82" height="6" rx="2" fill="var(--studio-accent)" fillOpacity="0.26" />
          <rect x="96" y="28" width="62" height="5" rx="2" fill="#ffffff" fillOpacity="0.16" />
          <rect x="96" y="37" width="74" height="4" rx="2" fill="#ffffff" fillOpacity="0.12" />
        </svg>
      )}
      {templateId === 'metric_pulse_card' && (
        <svg viewBox="0 0 200 58" className="w-full h-full relative z-10">
          <rect x="16" y="12" width="52" height="34" rx="5" fill="#0f141e" stroke="#ffffff" strokeOpacity="0.16" />
          <rect x="74" y="12" width="52" height="34" rx="5" fill="#0f141e" stroke="var(--studio-accent)" strokeOpacity="0.7" />
          <rect x="132" y="12" width="52" height="34" rx="5" fill="#0f141e" stroke="#ffffff" strokeOpacity="0.16" />
          <text x="42" y="32" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="700" fontFamily="monospace">60</text>
          <text x="100" y="32" textAnchor="middle" fill="var(--studio-accent)" fontSize="12" fontWeight="700" fontFamily="monospace">5×GPU</text>
          <text x="158" y="32" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="700" fontFamily="monospace">100%</text>
        </svg>
      )}
      {templateId === 'caption_karaoke' && (
        <svg viewBox="0 0 200 58" className="w-full h-full relative z-10">
          <rect x="24" y="18" width="152" height="24" rx="6" fill="#0b0d14" stroke="#ffffff" strokeOpacity="0.2" />
          <rect x="34" y="27" width="28" height="5" rx="2" fill="#ffffff" fillOpacity="0.7" />
          <rect x="66" y="24" width="38" height="11" rx="3" fill="var(--studio-accent)" fillOpacity="0.32" stroke="var(--studio-accent)" strokeWidth="0.9" />
          <rect x="71" y="27" width="28" height="5" rx="2" fill="#ffffff" />
          <rect x="110" y="27" width="54" height="5" rx="2" fill="#94a3b8" fillOpacity="0.55" />
        </svg>
      )}
      {templateId !== 'kinetic_headline_slam' &&
        templateId !== 'studio_ui_walkthrough' &&
        templateId !== 'metric_pulse_card' &&
        templateId !== 'caption_karaoke' && (
          <svg viewBox="0 0 200 58" className="w-full h-full relative z-10">
            <rect x="18" y="12" width="164" height="34" rx="6" fill="#0d111a" stroke="#ffffff" strokeOpacity="0.18" />
            <line x1="28" y1="22" x2="88" y2="22" stroke="var(--studio-accent)" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="28" y1="32" x2="152" y2="32" stroke="#ffffff" strokeOpacity="0.72" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="28" y1="40" x2="112" y2="40" stroke="#94a3b8" strokeOpacity="0.45" strokeWidth="2" strokeLinecap="round" />
          </svg>
        )}
    </div>
  );
};

export const TransitionBridgeArtwork: React.FC<{ transitionId: string; gradient: string }> = ({
  transitionId,
  gradient,
}) => (
  <div
    aria-hidden="true"
    className="h-9 w-full rounded-md relative overflow-hidden border border-black/20 dark:border-white/12 flex items-center"
    style={{ background: '#07090f' }}
  >
    <div className="w-1/2 h-full bg-gradient-to-r from-white/[0.06] to-transparent flex items-center pl-2">
      <span className="text-[9px] font-mono text-white/60 tracking-wider">CLIP A</span>
    </div>
    <div className="w-1/2 h-full bg-gradient-to-l from-white/[0.06] to-transparent flex items-center justify-end pr-2">
      <span className="text-[9px] font-mono text-white/60 tracking-wider">CLIP B</span>
    </div>
    <div
      className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[58%] opacity-90"
      style={{
        background: gradient,
        maskImage: 'linear-gradient(90deg, transparent 0%, black 28%, black 72%, transparent 100%)',
        WebkitMaskImage:
          'linear-gradient(90deg, transparent 0%, black 28%, black 72%, transparent 100%)',
      }}
    />
    <div
      className="absolute inset-y-1.5 left-1/2 -translate-x-1/2 w-[1.5px] bg-white/85"
      title={transitionId}
    />
  </div>
);

/** Custom Dual-Tone Visual Scene Storyboard Strip Icon */
export const StoryboardStripIcon: React.FC<{ className?: string }> = ({
  className = 'w-3.5 h-3.5',
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="2.5"
      y="5"
      width="19"
      height="14"
      rx="2.5"
      fill="currentColor"
      fillOpacity="0.14"
      stroke="currentColor"
      strokeWidth="1.65"
    />
    <path d="M8.5 5v14M15.5 5v14" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.7" />
    <path d="M2.5 9h19M2.5 15h19" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.35" />
  </svg>
);

