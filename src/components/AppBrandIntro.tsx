import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { resolveActiveThemeRuntime, STUDIO_THEMES, useSettingsStore } from '../store/settingsStore';
import { uiSoundEngine } from '../engine/uiSoundEngine';
import { StarEditEmblem, ThemeArtworkBanner } from './StudioIcons';

interface AppBrandIntroProps {
  open: boolean;
  onDismiss: () => void;
}

const INTRO_BEATS: Array<{ headline: string; detail: string }> = [
  {
    headline: 'Real-Time GPU Video & Motion',
    detail: 'Shaders, 3D stages, color wheels & live multi-track timeline',
  },
  {
    headline: 'Connect Local AI Agents via MCP',
    detail: '44 native tools ready for OpenCode, Claude, Gemini & Cursor',
  },
  {
    headline: 'Offline Media & Music Studio',
    detail: 'Generate visuals, soundtracks & portable exports with zero setup',
  },
];

const INTRO_DURATION_MS = 3600;

export const AppBrandIntro: React.FC<AppBrandIntroProps> = ({ open, onDismiss }) => {
  const prefs = useSettingsStore((s) => s.prefs);
  const runtime = resolveActiveThemeRuntime(prefs);

  const [beatIndex, setBeatIndex] = useState(0);
  const [progressPct, setProgressPct] = useState(0);

  useEffect(() => {
    if (!open) {
      setBeatIndex(0);
      setProgressPct(0);
      return;
    }

    const startedAt = performance.now();
    const interval = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const pct = Math.min(100, (elapsed / INTRO_DURATION_MS) * 100);
      setProgressPct(pct);
      const nextBeat = Math.min(
        INTRO_BEATS.length - 1,
        Math.floor((elapsed / INTRO_DURATION_MS) * INTRO_BEATS.length),
      );
      setBeatIndex(nextBeat);
      if (elapsed >= INTRO_DURATION_MS) {
        window.clearInterval(interval);
        onDismiss();
      }
    }, 50);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        if (prefs.uiSoundsEnabled) {
          uiSoundEngine.play('introChime', runtime.soundVoice, prefs.uiSoundVolume, {
            spatialEnabled: prefs.uiSoundSpatialEnabled,
            engineMode: prefs.uiSoundEngineMode,
          });
        }
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    open,
    onDismiss,
    runtime.soundVoice,
    prefs.uiSoundsEnabled,
    prefs.uiSoundVolume,
    prefs.uiSoundSpatialEnabled,
    prefs.uiSoundEngineMode,
  ]);

  if (!open) return null;

  const voiceSpec = STUDIO_THEMES[runtime.soundVoice] ?? STUDIO_THEMES['pitch-black'];
  const currentBeat = INTRO_BEATS[beatIndex] ?? INTRO_BEATS[0];

  const handleEnter = () => {
    if (prefs.uiSoundsEnabled) {
      uiSoundEngine.play('introChime', runtime.soundVoice, prefs.uiSoundVolume, {
        spatialEnabled: prefs.uiSoundSpatialEnabled,
        engineMode: prefs.uiSoundEngineMode,
      });
    }
    onDismiss();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="StarEdit Studio Quick Intro"
      data-testid="app-brand-intro"
      onClick={handleEnter}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 backdrop-blur-xl transition-opacity duration-200 cursor-pointer"
      style={{
        backgroundColor: runtime.isLight
          ? 'rgba(236, 233, 226, 0.90)'
          : 'rgba(3, 5, 10, 0.88)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] glass-capsule rounded-2xl overflow-hidden flex flex-col items-center text-center cursor-default"
      >
        <div className="w-full relative">
          <ThemeArtworkBanner
            themeId={runtime.soundVoice}
            className="w-full h-[132px]"
            alt={`${runtime.displayName} studio atmosphere`}
          />
          <div className="absolute -bottom-10 left-1/2 -translate-x-1/2 staredit-intro-icon">
            <StarEditEmblem size={84} themeOverride={runtime.soundVoice} />
          </div>
        </div>

        <div className="w-full px-5 sm:px-8 pt-12 pb-6 sm:pb-8 flex flex-col items-center space-y-5">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold tracking-tight studio-text">
              StarEdit Studio
            </h1>
            <p className="text-xs studio-text-muted">
              {runtime.displayName} · {voiceSpec.soundSignature}
            </p>
          </div>

        <div
          key={beatIndex}
          className="staredit-intro-beat min-h-[54px] flex flex-col items-center justify-center space-y-1 px-2"
        >
          <div className="text-sm font-semibold studio-accent-text">
            {currentBeat.headline}
          </div>
          <p className="text-xs studio-text-secondary leading-relaxed max-w-[360px]">
            {currentBeat.detail}
          </p>
        </div>

        {/* Step dots + slim progress bar */}
        <div className="w-full max-w-[280px] space-y-2.5 pt-1">
          <div className="h-1 w-full rounded-full overflow-hidden glass-well border-0">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${progressPct}%`,
                backgroundColor: 'var(--studio-accent)',
              }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] studio-text-muted">
            <span>Demo project ready on timeline</span>
            <span className="font-mono tabular-nums">
              {beatIndex + 1}/{INTRO_BEATS.length}
            </span>
          </div>
        </div>

        <div className="pt-1 flex items-center gap-2.5">
          <button
            type="button"
            data-testid="skip-brand-intro-btn"
            onClick={handleEnter}
            className="h-8 px-4 rounded-lg btn-luminous text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>Enter Studio</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        </div>
      </div>
    </div>
  );
};
