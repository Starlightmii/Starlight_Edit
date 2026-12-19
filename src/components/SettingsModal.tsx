import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Film,
  Keyboard,
  LayoutGrid,
  Monitor,
  Palette,
  RotateCcw,
  Sparkles,
  Terminal,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { isLocalServerOrigin } from '../utils/runtimeEnv';
import {
  ACCENT_PRESETS,
  type AccentPresetId,
  type DensityPreset,
  type MonitorBackdropStyle,
  resolveActiveThemeRuntime,
  type SafeZoneStyle,
  type SettingsSectionId,
  STUDIO_THEMES,
  type StudioThemeId,
  TERMINAL_THEMES,
  type TerminalThemeId,
  type TimecodeFormat,
  type UiSoundEngineMode,
  useSettingsStore,
  type WorkspaceLayoutId,
} from '../store/settingsStore';
import { useEditorStore } from '../store/editorStore';
import type { GpuBackendPreference } from '../engine/EngineAdapter';
import { DEFAULT_CUSTOM_WGSL } from '../engine/webgpuRenderer';
import {
  getThemeSoundProfile,
  type UiSoundEvent,
  uiSoundEngine,
} from '../engine/uiSoundEngine';
import { CustomThemeStudio } from './CustomThemeStudio';
import { DspWaveformScope } from './DspWaveformScope';
import { AiProvidersSettingsSection } from './AiProvidersSettingsSection';
import { LayoutMiniGlyph, StarEditEmblem, ThemeArtworkBanner } from './StudioIcons';
import { STUDIO_SHORTCUT_CATALOG } from '../utils/shortcutCatalog';

type SettingsSection = SettingsSectionId;

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'workspace', label: 'Workspace', icon: LayoutGrid },
  { id: 'preview', label: 'Monitor', icon: Monitor },
  { id: 'timeline', label: 'Timeline', icon: Film },
  { id: 'ai', label: 'AI Providers', icon: Sparkles },
  { id: 'gpu', label: 'GPU & Native', icon: Cpu },
  { id: 'terminal', label: 'Terminal', icon: Terminal },
  { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
];

interface HostNativeCaps {
  platform: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  totalMemoryGb: number;
  ffmpegAvailable: boolean;
  ffmpegVersion: string | null;
  availableEncoders: string[];
  recommendedEncoder: string;
  rustToolchainAvailable: boolean;
  tauriWorkspaceReady: boolean;
  nativeBinaryCratePath: string;
  rustModules?: string[];
}

const ESSENTIAL_SHORTCUTS = STUDIO_SHORTCUT_CATALOG.filter((s) =>
  [
    'play-pause',
    'step-1f',
    'step-10f',
    'split-clip',
    'exposure-assist',
    'toggle-scopes',
    'contact-sheet',
    'undo',
    'redo',
    'cmd-palette',
    'toggle-term',
    'open-settings',
  ].includes(s.id),
);

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, description, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4 py-2.5 border-b studio-border last:border-b-0">
    <div className="min-w-0">
      <div className="text-xs font-medium studio-text">{label}</div>
      <div className="text-[11px] studio-text-muted mt-0.5">{description}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`studio-switch w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 border ${
        checked ? 'border-transparent' : 'studio-btn'
      }`}
      style={checked ? { backgroundColor: 'var(--studio-accent)' } : undefined}
    >
      <span
        className={`studio-switch-thumb block w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

export const SettingsModal: React.FC = () => {
  const settingsOpen = useSettingsStore((s) => s.settingsOpen);
  const setSettingsOpen = useSettingsStore((s) => s.setSettingsOpen);
  const section = useSettingsStore((s) => s.settingsSection);
  const setSection = useSettingsStore((s) => s.setSettingsSection);
  const prefs = useSettingsStore((s) => s.prefs);
  const updatePrefs = useSettingsStore((s) => s.updatePrefs);
  const applyStylePreset = useSettingsStore((s) => s.applyStylePreset);
  const applyLayoutPreset = useSettingsStore((s) => s.applyLayoutPreset);
  const resetPrefs = useSettingsStore((s) => s.resetPrefs);
  const importPrefsJson = useSettingsStore((s) => s.importPrefsJson);

  const engine = useEditorStore((s) => s.engine);
  const gpuBackendPreference = useEditorStore((s) => s.gpuBackendPreference);
  const setGpuBackend = useEditorStore((s) => s.setGpuBackend);

  const [copiedJson, setCopiedJson] = useState(false);
  const [importDraft, setImportDraft] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [hostCaps, setHostCaps] = useState<HostNativeCaps | null>(null);
  const [wgslCheckStatus, setWgslCheckStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [activeSoundPad, setActiveSoundPad] = useState<UiSoundEvent | null>(null);
  const [soundPulseTick, setSoundPulseTick] = useState(0);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, setSettingsOpen]);

  useEffect(() => {
    if (!settingsOpen || section !== 'gpu' || !isLocalServerOrigin()) return;
    let active = true;
    fetch('/api/native/capabilities')
      .then((r) => r.json())
      .then((json: { ok?: boolean; capabilities?: HostNativeCaps }) => {
        if (active && json.ok && json.capabilities) {
          setHostCaps(json.capabilities);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [settingsOpen, section]);

  if (!settingsOpen) return null;

  const activeRuntime = resolveActiveThemeRuntime(prefs);
  const activeSoundProfile = getThemeSoundProfile(activeRuntime.soundVoice);
  const engineCaps = engine.getCapabilities();

  const handleCopySettings = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(prefs, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleImportSubmit = () => {
    const res = importPrefsJson(importDraft);
    if (res.ok) {
      setImportFeedback('Preferences imported and applied live.');
      setShowImport(false);
      setImportDraft('');
    } else {
      setImportFeedback(res.error ?? 'Invalid JSON');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Studio Settings and Customization"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4"
      onClick={() => setSettingsOpen(false)}
    >
      <div
        className="relative w-full max-w-[800px] h-[88vh] md:h-[565px] max-h-[88vh] glass-capsule studio-modal-enter rounded-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="h-12 px-3 sm:px-4 border-b studio-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <StarEditEmblem size={22} />
            <h2 className="font-display text-xs sm:text-sm font-semibold studio-text truncate">
              Studio Settings & UI Styles
            </h2>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={resetPrefs}
              className="h-7 px-2 sm:px-2.5 rounded-md studio-btn text-[11px] flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              <span className="sm:hidden">Reset</span>
              <span className="hidden sm:inline">Reset Defaults</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close settings"
              className="h-7 w-7 rounded-md studio-ghost flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Two-Pane Preferences Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Category Navigation (horizontal strip on mobile, left sidebar on md+) */}
          <nav
            aria-label="Settings Categories"
            className="w-full md:w-[172px] shrink-0 border-b md:border-b-0 md:border-r studio-border p-2 md:p-2.5 flex md:flex-col gap-1 md:gap-0 md:space-y-1 overflow-x-auto no-scrollbar glass-well border-0 border-b md:border-r"
          >
            {SECTIONS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`settings-tab-${item.id}`}
                  onClick={() => setSection(item.id)}
                  className={`shrink-0 md:w-full h-8 md:h-9 px-2.5 md:px-3 rounded-lg text-xs font-medium flex items-center gap-2 md:gap-2.5 whitespace-nowrap transition-all border ${
                    active
                      ? 'studio-accent-active'
                      : 'border-transparent studio-ghost'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Scrollable Settings Content */}
          <div className="flex-1 min-w-0 overflow-y-auto p-3.5 sm:p-5 space-y-5">
            {section === 'ai' && <AiProvidersSettingsSection />}

            {section === 'appearance' && (
              <>
                <div className="space-y-2.5">
                  <div>
                    <h3 className="font-display text-xs font-semibold studio-text">
                      Studio UI Themes ({Object.keys(STUDIO_THEMES).length})
                    </h3>
                    <p className="text-[11px] studio-text-muted mt-0.5">
                      Five handcrafted 2026 workspace themes—each paired with its own bespoke app icon and custom WebAudio UI sound effects.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" data-testid="theme-cards-grid">
                    {(Object.keys(STUDIO_THEMES) as StudioThemeId[]).map((id) => {
                      const theme = STUDIO_THEMES[id];
                      const active = !prefs.activeCustomThemeId && prefs.theme === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          data-testid={`style-card-${id}`}
                          onClick={() => applyStylePreset(id)}
                          className={`group rounded-xl border text-left transition-all overflow-hidden flex flex-col ${
                            id === 'liquid-glass' ? 'sm:col-span-2' : ''
                          } ${active ? 'studio-accent-active' : 'studio-btn'}`}
                        >
                          {/* Bespoke 16:9 Studio Theme Artwork Banner */}
                          <div className="relative w-full">
                            <ThemeArtworkBanner
                              themeId={id}
                              alt={`${theme.name} studio theme artwork`}
                              className={id === 'liquid-glass' ? 'w-full h-24' : 'w-full h-[84px]'}
                            />
                            <div className="absolute top-2 left-2.5 flex items-center gap-1.5">
                              <span
                                className="px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold tracking-wide"
                                style={{
                                  backgroundColor: 'rgba(6, 8, 12, 0.72)',
                                  color: '#f8fafc',
                                  border: '1px solid rgba(255, 255, 255, 0.16)',
                                }}
                              >
                                {theme.badge}
                              </span>
                            </div>
                            {active && (
                              <span
                                className="absolute top-2 right-2.5 h-5 px-2 rounded text-[10px] font-semibold flex items-center gap-1"
                                style={{
                                  backgroundColor: 'var(--studio-cta-bg)',
                                  color: 'var(--studio-cta-text)',
                                }}
                              >
                                <Check className="w-3 h-3" />
                                <span>Active</span>
                              </span>
                            )}
                          </div>

                          <div className="p-3 flex items-start gap-2.5">
                            <StarEditEmblem size={36} themeOverride={id} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold studio-text truncate">
                                  {theme.name}
                                </span>
                                <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                                  {theme.swatch.map((hex, si) => (
                                    <span
                                      key={si}
                                      className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/25"
                                      style={{ backgroundColor: hex }}
                                    />
                                  ))}
                                </span>
                              </div>
                              <div className="text-[10px] studio-text-muted mt-0.5 truncate">
                                {theme.tagline} · {theme.soundSignature}
                              </div>
                              <div className="text-[10.5px] studio-text-muted mt-1 line-clamp-2 leading-snug">
                                {theme.description}
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Theme Creator (Any Color, WCAG Auto-Contrast, WebGL Backdrop) */}
                <CustomThemeStudio />

                {/* Procedural DSP UI Sound Effects & Live Oscilloscope Soundboard */}
                <div className="space-y-3 pt-4 border-t studio-border" data-testid="ui-sounds-settings">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-xs font-semibold studio-text">
                        Procedural DSP UI Sound Engine &amp; Soundboard
                      </h3>
                      <p className="text-[11px] studio-text-muted mt-0.5">
                        {activeSoundProfile.signatureName} ({activeSoundProfile.sourceCredit}) — {activeSoundProfile.description}
                      </p>
                    </div>
                    <Volume2 className="w-4 h-4 studio-accent-text shrink-0 mt-0.5" />
                  </div>

                  {/* Synthesis Engine Mode + Real-Time Acoustic Oscilloscope */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-6 space-y-1">
                      <div className="text-[10.5px] font-medium studio-text-secondary">
                        Sound Generation Engine
                      </div>
                      <div className="grid grid-cols-2 glass-well p-0.5 rounded-md">
                        {(
                          [
                            { id: 'dsp-synth', label: 'Physical DSP' },
                            { id: 'hybrid', label: 'Hybrid + Foley' },
                          ] as Array<{ id: UiSoundEngineMode; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`sound-engine-${opt.id}`}
                            onClick={() => updatePrefs({ uiSoundEngineMode: opt.id })}
                            className={`py-1 rounded text-[11px] font-medium transition-all border ${
                              prefs.uiSoundEngineMode === opt.id
                                ? 'studio-accent-active'
                                : 'border-transparent studio-ghost'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="sm:col-span-6 space-y-1">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="studio-text-secondary font-medium">Live DSP Output</span>
                        <span className="font-mono text-[10px] studio-text-muted">
                          Room {Math.round(activeSoundProfile.dsp.roomSendWet * 100)}%
                        </span>
                      </div>
                      <DspWaveformScope
                        active={settingsOpen && section === 'appearance'}
                        triggerStamp={soundPulseTick}
                      />
                    </div>
                  </div>

                  {/* Interactive 8-Pad Spatial DSP Sound Test Strip */}
                  <div
                    className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
                    data-testid="acoustic-soundboard"
                  >
                    {(
                      [
                        { id: 'hover', label: 'Hover', pan: -0.45, pitch: 1.0 },
                        { id: 'click', label: 'Click', pan: -0.3, pitch: 1.0 },
                        { id: 'toggleOn', label: 'Latch On', pan: -0.15, pitch: 1.0 },
                        { id: 'toggleOff', label: 'Latch Off', pan: 0.0, pitch: 1.0 },
                        { id: 'sliderTick', label: 'Dial', pan: 0.12, pitch: 1.08 },
                        { id: 'play', label: 'Play', pan: 0.25, pitch: 1.0 },
                        { id: 'undo', label: 'Undo', pan: 0.36, pitch: 1.0 },
                        { id: 'introChime', label: 'Chime', pan: 0.45, pitch: 1.0 },
                      ] as Array<{ id: UiSoundEvent; label: string; pan: number; pitch: number }>
                    ).map((pad) => {
                      const pulsing = activeSoundPad === pad.id;
                      return (
                        <button
                          key={pad.id}
                          type="button"
                          data-ui-sound="none"
                          data-testid={
                            pad.id === 'introChime'
                              ? 'test-theme-sound-btn'
                              : `sound-pad-${pad.id}`
                          }
                          onClick={() => {
                            setActiveSoundPad(pad.id);
                            setSoundPulseTick((t) => t + 1);
                            uiSoundEngine.play(
                              pad.id,
                              activeRuntime.soundVoice,
                              Math.max(0.45, prefs.uiSoundVolume),
                              {
                                pan: prefs.uiSoundSpatialEnabled ? pad.pan : 0,
                                pitchMultiplier: pad.pitch,
                                spatialEnabled: prefs.uiSoundSpatialEnabled,
                                engineMode: prefs.uiSoundEngineMode,
                                volumeScale: pad.id === 'hover' ? 1.85 : 1.0,
                              },
                            );
                            window.setTimeout(() => {
                              setActiveSoundPad((cur) => (cur === pad.id ? null : cur));
                            }, 220);
                          }}
                          className={`h-8 px-2 rounded-lg border text-[11px] font-medium flex items-center justify-center transition-all whitespace-nowrap ${
                            pulsing ? 'studio-accent-active scale-[0.97]' : 'studio-btn studio-text'
                          }`}
                        >
                          {pad.label}
                        </button>
                      );
                    })}
                  </div>

                  <ToggleRow
                    label="Enable Procedural DSP UI Sounds"
                    description="Synthesize physical modal resonators, Taptic pitch drops, 2-op FM chirps, and stereo room acoustics per theme."
                    checked={prefs.uiSoundsEnabled}
                    onChange={(v) => updatePrefs({ uiSoundsEnabled: v })}
                  />

                  <ToggleRow
                    label="Subtle Hover Micro-Ticks"
                    description="Whisper-quiet tactile tick as you glide across studio buttons, tabs, and selectors."
                    checked={prefs.uiSoundHoverEnabled}
                    onChange={(v) => updatePrefs({ uiSoundHoverEnabled: v })}
                  />

                  <ToggleRow
                    label="Spatial Stereo Panning"
                    description="Subtly pans clicks, toggles, and rotary slider ticks left-to-right matching screen position."
                    checked={prefs.uiSoundSpatialEnabled}
                    onChange={(v) => updatePrefs({ uiSoundSpatialEnabled: v })}
                  />

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="studio-text-secondary font-medium">UI Sound Volume</span>
                      <span className="font-mono tabular-nums studio-accent-text">
                        {Math.round(prefs.uiSoundVolume * 100)}%
                      </span>
                    </div>
                    <input
                      aria-label="UI Sound Volume"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={prefs.uiSoundVolume}
                      onChange={(e) => updatePrefs({ uiSoundVolume: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>

                {/* Studio Accent Tints */}
                <div className="space-y-2.5 pt-4 border-t studio-border">
                  <h3 className="font-display text-xs font-semibold studio-text">
                    Accent Color Override
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(Object.keys(ACCENT_PRESETS) as AccentPresetId[]).map((id) => {
                      const acc = ACCENT_PRESETS[id];
                      const active = prefs.accent === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => updatePrefs({ accent: id })}
                          className={`p-2 rounded-lg border flex items-center gap-2 transition-all ${
                            active ? 'studio-accent-active' : 'studio-btn'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full shadow-sm border border-black/15 dark:border-white/30 shrink-0"
                            style={{ backgroundColor: acc.hex }}
                          />
                          <span className="text-[11px] font-medium studio-text truncate">
                            {acc.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Ambient Backdrop Shader Controls (Active Across All 5 Built-in + Custom Themes) */}
                <div className="space-y-3 pt-4 border-t studio-border" data-testid="ambient-backdrop-settings">
                  <div>
                    <h3 className="font-display text-xs font-semibold studio-text">
                      Ambient Shader Backdrop ({activeRuntime.backdropMode})
                    </h3>
                    <p className="text-[11px] studio-text-muted mt-0.5">
                      Every built-in and custom theme renders a bespoke WebGL shader stage behind crisp independent studio panels.
                    </p>
                  </div>

                  <ToggleRow
                    label="Enable Ambient WebGL Backdrop"
                    description="Render live OLED starlight, cinema key-light beams, morning sunbeams, twilight comets, crystal waves, or custom aurora."
                    checked={prefs.bioMembraneEnabled}
                    onChange={(v) => updatePrefs({ bioMembraneEnabled: v })}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="studio-text-secondary">Luminance</span>
                        <span className="font-mono tabular-nums studio-accent-text">
                          {prefs.bioBiolum.toFixed(2)}
                        </span>
                      </div>
                      <input
                        aria-label="Ambient Luminance"
                        type="range"
                        min={0.2}
                        max={2.0}
                        step={0.05}
                        value={prefs.bioBiolum}
                        onChange={(e) => updatePrefs({ bioBiolum: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="studio-text-secondary">Prism Depth</span>
                        <span className="font-mono tabular-nums studio-accent-text">
                          {prefs.bioPrism.toFixed(2)}
                        </span>
                      </div>
                      <input
                        aria-label="Prism Depth"
                        type="range"
                        min={0}
                        max={2.0}
                        step={0.05}
                        value={prefs.bioPrism}
                        onChange={(e) => updatePrefs({ bioPrism: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                  </div>
                </div>

                {/* Quick Startup Brand Intro & Pre-Loaded Demo Project */}
                <div className="space-y-2.5 pt-4 border-t studio-border">
                  <div>
                    <h3 className="font-display text-xs font-semibold studio-text">
                      Startup Intro &amp; Demo Project
                    </h3>
                    <p className="text-[11px] studio-text-muted mt-0.5">
                      Show the quick animated StarEdit icon &amp; capability intro on launch, while the 16s showcase demo project stays pre-loaded on the timeline.
                    </p>
                  </div>

                  <ToggleRow
                    label="Show Quick Brand Intro on Startup"
                    description="Play the 3.6-second animated app icon & tagline scene whenever StarEdit opens (skippable anytime)."
                    checked={prefs.showIntroOnStartup}
                    onChange={(v) => updatePrefs({ showIntroOnStartup: v })}
                  />

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      data-testid="replay-brand-intro-btn"
                      onClick={() => {
                        setSettingsOpen(false);
                        window.dispatchEvent(new CustomEvent('staredit:replay-brand-intro'));
                      }}
                      className="h-7 px-3 rounded-md studio-btn text-[11px] font-medium studio-text"
                    >
                      Replay Brand Intro
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        window.dispatchEvent(new CustomEvent('staredit:load-intro-demo'));
                      }}
                      className="h-7 px-3 rounded-md btn-luminous text-[11px] font-semibold"
                    >
                      Play Demo Project
                    </button>
                  </div>
                </div>

                <div className="space-y-4 pt-4 border-t studio-border">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="studio-text-secondary font-medium">Surface Frost Blur</span>
                      <span className="font-mono tabular-nums studio-text-muted">{prefs.glassBlurPx}px</span>
                    </div>
                    <input
                      aria-label="Surface Frost Blur"
                      type="range"
                      min={0}
                      max={32}
                      step={2}
                      value={prefs.glassBlurPx}
                      onChange={(e) => updatePrefs({ glassBlurPx: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium studio-text-secondary">Panel Corner Radius</div>
                      <div className="grid grid-cols-4 glass-well p-0.5 rounded-md">
                        {[
                          { label: 'Sharp', val: 6 },
                          { label: 'Crisp', val: 10 },
                          { label: 'Soft', val: 14 },
                          { label: 'Glass', val: 18 },
                        ].map((opt) => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => updatePrefs({ panelRadiusPx: opt.val })}
                            className={`py-1.5 rounded text-[11px] font-medium transition-all border ${
                              prefs.panelRadiusPx === opt.val
                                ? 'studio-accent-active'
                                : 'border-transparent studio-ghost'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-medium studio-text-secondary">Workspace Density</div>
                      <div className="grid grid-cols-3 glass-well p-0.5 rounded-md">
                        {(['compact', 'balanced', 'spacious'] as DensityPreset[]).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => updatePrefs({ density: d })}
                            className={`py-1.5 rounded text-[11px] font-medium capitalize transition-all border ${
                              prefs.density === d
                                ? 'studio-accent-active'
                                : 'border-transparent studio-ghost'
                            }`}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {section === 'workspace' && (
              <>
                <div className="space-y-2.5">
                  <div>
                    <h3 className="font-display text-xs font-semibold studio-text">Layout Presets</h3>
                    <p className="text-[11px] studio-text-muted mt-0.5">
                      Instantly rearrange panels for editing, color grading, terminal work, or focus review.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        {
                          id: 'editing',
                          title: 'Standard Editing',
                          desc: 'Library + Monitor + Inspector + Split Timeline & Terminal',
                        },
                        {
                          id: 'color',
                          title: 'Color Grading',
                          desc: 'Wide Monitor + DaVinci Wheels Inspector, compact timeline',
                        },
                        {
                          id: 'agent-dev',
                          title: 'Agent & Terminal',
                          desc: 'Expanded Global Terminal + Timeline + Library',
                        },
                        {
                          id: 'cinema-focus',
                          title: 'Cinema Focus',
                          desc: 'Maximum preview canvas with slim timeline only',
                        },
                      ] as Array<{ id: WorkspaceLayoutId; title: string; desc: string }>
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyLayoutPreset(preset.id)}
                        className={`p-3 rounded-lg border text-left transition-all flex items-start gap-2.5 ${
                          prefs.activeLayout === preset.id
                            ? 'studio-accent-active'
                            : 'studio-btn'
                        }`}
                      >
                        <div className="shrink-0 mt-0.5 studio-text-secondary">
                          <LayoutMiniGlyph variant={preset.id} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold studio-text">{preset.title}</div>
                          <div className="text-[11px] studio-text-muted mt-0.5">{preset.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t studio-border">
                  <ToggleRow
                    label="Left Asset & Shader Library"
                    description="Show the vertical icon rail and visual shader/template gallery."
                    checked={prefs.showLeftLibrary}
                    onChange={(v) => updatePrefs({ showLeftLibrary: v })}
                  />
                  <ToggleRow
                    label="Clip & Color Inspector"
                    description="Show properties, keyframe curves, and DaVinci color wheels."
                    checked={prefs.showRightInspector}
                    onChange={(v) => updatePrefs({ showRightInspector: v })}
                  />
                  <ToggleRow
                    label="Global Studio Terminal"
                    description="Dock the live cross-project shell alongside the multi-track timeline."
                    checked={prefs.showTerminal}
                    onChange={(v) => updatePrefs({ showTerminal: v })}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium studio-text-secondary">Inspector Side</div>
                    <div className="grid grid-cols-2 glass-well p-0.5 rounded-md">
                      {(['left', 'right'] as const).map((side) => (
                        <button
                          key={side}
                          type="button"
                          onClick={() => updatePrefs({ inspectorPosition: side })}
                          className={`py-1.5 rounded text-[11px] font-medium capitalize transition-all border ${
                            prefs.inspectorPosition === side
                              ? 'studio-accent-active'
                              : 'border-transparent studio-ghost'
                          }`}
                        >
                          {side}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="studio-text-secondary font-medium">Bottom Dock Height</span>
                      <span className="font-mono tabular-nums studio-text-muted">
                        {prefs.bottomDockHeightPx}px
                      </span>
                    </div>
                    <input
                      aria-label="Bottom Dock Height"
                      type="range"
                      min={190}
                      max={380}
                      step={4}
                      value={prefs.bottomDockHeightPx}
                      onChange={(e) => updatePrefs({ bottomDockHeightPx: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>
              </>
            )}

            {section === 'preview' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium studio-text-secondary">Preview Resolution Scale</div>
                    <div className="grid grid-cols-3 glass-well p-0.5 rounded-md">
                      {(
                        [
                          { label: '50%', val: 0.5 },
                          { label: '75%', val: 0.75 },
                          { label: '100%', val: 1 },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => updatePrefs({ previewScale: opt.val })}
                          className={`py-1.5 rounded text-[11px] font-mono transition-all border ${
                            prefs.previewScale === opt.val
                              ? 'studio-accent-active'
                              : 'border-transparent studio-ghost'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium studio-text-secondary">Monitor Backdrop</div>
                    <div className="grid grid-cols-3 glass-well p-0.5 rounded-md">
                      {(
                        [
                          { id: 'matte-black', label: 'Matte' },
                          { id: 'studio-dark', label: 'Studio' },
                          { id: 'checkerboard', label: 'Alpha' },
                        ] as Array<{ id: MonitorBackdropStyle; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePrefs({ monitorBackdrop: opt.id })}
                          className={`py-1.5 rounded text-[11px] font-medium transition-all border ${
                            prefs.monitorBackdrop === opt.id
                              ? 'studio-accent-active'
                              : 'border-transparent studio-ghost'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium studio-text-secondary">Safe Zone Guide Overlay</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 glass-well p-0.5 rounded-md">
                    {(
                      [
                        { id: 'action-title', label: 'Action/Title' },
                        { id: 'rule-of-thirds', label: 'Thirds' },
                        { id: 'crosshair', label: 'Crosshair' },
                        { id: 'off', label: 'Off' },
                      ] as Array<{ id: SafeZoneStyle; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updatePrefs({ safeZoneStyle: opt.id })}
                        className={`py-1.5 rounded text-[11px] font-medium transition-all border ${
                          prefs.safeZoneStyle === opt.id
                            ? 'studio-accent-active'
                            : 'border-transparent studio-ghost'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t studio-border">
                  <ToggleRow
                    label="Transport Control Bar"
                    description="Display the playback deck beneath the video monitor."
                    checked={prefs.showTransportPill}
                    onChange={(v) => updatePrefs({ showTransportPill: v })}
                  />
                  <ToggleRow
                    label="Monitor Metadata Header"
                    description="Show project title, timecode, resolution, and frame counter above preview."
                    checked={prefs.showMonitorHud}
                    onChange={(v) => updatePrefs({ showMonitorHud: v })}
                  />
                  <ToggleRow
                    label="Loop Playback at End"
                    description="Automatically wrap playback back to 00:00:00 when reaching timeline end."
                    checked={prefs.loopPlayback}
                    onChange={(v) => updatePrefs({ loopPlayback: v })}
                  />
                </div>
              </>
            )}

            {section === 'timeline' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium studio-text-secondary">Track Lane Height</div>
                    <div className="grid grid-cols-3 glass-well p-0.5 rounded-md">
                      {[
                        { label: 'Compact', val: 34 },
                        { label: 'Standard', val: 46 },
                        { label: 'Expanded', val: 60 },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => updatePrefs({ trackHeightPx: opt.val })}
                          className={`py-1.5 rounded text-[11px] font-medium transition-all border ${
                            prefs.trackHeightPx === opt.val
                              ? 'studio-accent-active'
                              : 'border-transparent studio-ghost'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium studio-text-secondary">Timecode Format</div>
                    <div className="grid grid-cols-3 glass-well p-0.5 rounded-md">
                      {(
                        [
                          { id: 'smpte', label: 'MM:SS:FF' },
                          { id: 'seconds', label: 'Seconds' },
                          { id: 'frames', label: 'Frames' },
                        ] as Array<{ id: TimecodeFormat; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePrefs({ timecodeFormat: opt.id })}
                          className={`py-1.5 rounded text-[11px] font-mono transition-all border ${
                            prefs.timecodeFormat === opt.id
                              ? 'studio-accent-active'
                              : 'border-transparent studio-ghost'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium studio-text-secondary">Magnetic Snap Tolerance</div>
                    <div className="grid grid-cols-3 glass-well p-0.5 rounded-md">
                      {[0.05, 0.15, 0.3].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => updatePrefs({ snapToleranceSec: val })}
                          className={`py-1.5 rounded text-[11px] font-mono transition-all border ${
                            prefs.snapToleranceSec === val
                              ? 'studio-accent-active'
                              : 'border-transparent studio-ghost'
                          }`}
                        >
                          {val}s
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium studio-text-secondary">Default New Clip Length</div>
                    <div className="grid grid-cols-4 glass-well p-0.5 rounded-md">
                      {[3, 4, 5, 8].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => updatePrefs({ defaultClipDurationSec: sec })}
                          className={`py-1.5 rounded text-[11px] font-mono transition-all border ${
                            prefs.defaultClipDurationSec === sec
                              ? 'studio-accent-active'
                              : 'border-transparent studio-ghost'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t studio-border">
                  <ToggleRow
                    label="Show Audio Waveforms"
                    description="Render live peak waveform contours inside Dialogue, BGM, and SFX clips."
                    checked={prefs.showWaveforms}
                    onChange={(v) => updatePrefs({ showWaveforms: v })}
                  />
                  <ToggleRow
                    label="Show BPM Beat Grid"
                    description="Draw subtle vertical beat markers across the timeline ruler and lanes."
                    checked={prefs.showBeatGrid}
                    onChange={(v) => updatePrefs({ showBeatGrid: v })}
                  />
                </div>
              </>
            )}

            {section === 'gpu' && (
              <div className="space-y-4" data-testid="gpu-native-settings-panel">
                <div className="space-y-2">
                  <div>
                    <h3 className="font-display text-xs font-semibold studio-text">
                      GPU Render Engine Backend
                    </h3>
                    <p className="text-[11px] studio-text-muted mt-0.5">
                      Switch the active EngineAdapter pipeline between WebGPU (WGSL), WebGL2 (GLSL), and native Rust wgpu (Tauri v2).
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        {
                          id: 'auto',
                          title: 'Auto (Recommended)',
                          desc: 'Tauri Rust wgpu on desktop · WebGPU → WebGL2 on web',
                        },
                        {
                          id: 'webgpu',
                          title: 'WebGPU (WGSL)',
                          desc: 'Hardware WGSL fragment & compute pipeline with fallback',
                        },
                        {
                          id: 'webgl2',
                          title: 'WebGL2 (GLSL 300 es)',
                          desc: 'Universal low-latency OpenGL ES 3.0 shader pipeline',
                        },
                        {
                          id: 'tauri-rust',
                          title: 'Tauri Rust wgpu',
                          desc: 'Native Vulkan/DX12/Metal wgpu + staredit-frame:// IPC',
                        },
                      ] as Array<{ id: GpuBackendPreference; title: string; desc: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setGpuBackend(opt.id)}
                        className={`p-2.5 rounded-lg border text-left transition-all ${
                          gpuBackendPreference === opt.id ? 'studio-accent-active' : 'studio-btn'
                        }`}
                      >
                        <div className="text-xs font-semibold studio-text">{opt.title}</div>
                        <div className="text-[10px] studio-text-muted mt-0.5 leading-snug">
                          {opt.desc}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Active Engine Telemetry */}
                <div className="p-3 rounded-lg glass-well space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold studio-text">Active EngineAdapter</span>
                    <span className="font-mono studio-accent-text uppercase">
                      {engineCaps.activeBackend}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
                    <div className="flex justify-between gap-2">
                      <span className="studio-text-muted">GPU Device</span>
                      <span className="studio-text truncate max-w-[160px]">{engineCaps.gpuDeviceLabel}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="studio-text-muted">WGSL / 3D LUT</span>
                      <span className="text-emerald-500">Enabled</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="studio-text-muted">WebGPU API</span>
                      <span className="studio-text">{engineCaps.webgpuSupported ? 'Available' : 'Fallback'}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="studio-text-muted">Tauri Host IPC</span>
                      <span className="studio-text">
                        {engineCaps.tauriNativeDetected ? 'Connected' : 'Browser Mode'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Host Native Rust + FFmpeg Hardware Probe */}
                <div className="p-3 rounded-lg glass-well space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold studio-text">Native Desktop & FFmpeg Host Probe</span>
                    <span className="text-[10px] font-mono text-emerald-500">
                      {hostCaps?.tauriWorkspaceReady ? 'src-tauri Ready' : 'Probing...'}
                    </span>
                  </div>
                  {hostCaps ? (
                    <div className="space-y-1.5 text-[10px] font-mono">
                      <div className="flex justify-between">
                        <span className="studio-text-muted">Host Platform</span>
                        <span className="studio-text">
                          {hostCaps.platform} ({hostCaps.arch} · {hostCaps.cpuCores} cores · {hostCaps.totalMemoryGb} GB)
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="studio-text-muted">FFmpeg Sidecar</span>
                        <span className={hostCaps.ffmpegAvailable ? 'text-emerald-500' : 'text-amber-500'}>
                          {hostCaps.ffmpegAvailable
                            ? `Ready (${hostCaps.recommendedEncoder})`
                            : 'Not installed in cloud preview'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="studio-text-muted">Hardware Encoders</span>
                        <span className="studio-text">
                          {hostCaps.availableEncoders.length > 0
                            ? hostCaps.availableEncoders.join(', ')
                            : 'NVENC / VAAPI / AMF ready in Tauri bundle'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="studio-text-muted">Rust Desktop Crate</span>
                        <span className="studio-text">{hostCaps.nativeBinaryCratePath}</span>
                      </div>
                      {hostCaps.rustModules && hostCaps.rustModules.length > 0 && (
                        <div className="pt-2 border-t studio-border space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="studio-text-muted">
                              Verified Rust Backend Modules ({hostCaps.rustModules.length})
                            </span>
                            <span className="text-emerald-500">wgpu + naga + MCP</span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {hostCaps.rustModules.map((mod) => (
                              <span
                                key={mod}
                                className="px-1.5 py-0.5 rounded studio-btn text-[9px] font-mono studio-text"
                              >
                                {mod}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-[10px] font-mono studio-text-muted">
                      Querying /api/native/capabilities...
                    </div>
                  )}

                  <div className="pt-2 border-t studio-border flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const res = engine.compileWgslShader(DEFAULT_CUSTOM_WGSL);
                        setWgslCheckStatus(
                          res.ok
                            ? { ok: true, msg: 'WGSL Pass OK (@vertex vs_main / @fragment fs_main valid)' }
                            : { ok: false, msg: res.errors[0]?.message ?? 'WGSL syntax error' },
                        );
                      }}
                      className="h-7 px-2.5 rounded-md studio-btn text-[11px] font-medium studio-text shrink-0"
                    >
                      Test WGSL Compiler
                    </button>
                    {wgslCheckStatus && (
                      <span
                        data-testid="wgsl-check-status"
                        className={`text-[10px] font-mono truncate ${
                          wgslCheckStatus.ok ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {wgslCheckStatus.msg}
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t studio-border">
                  <ToggleRow
                    label="BLAKE3 Deterministic Frame Cache"
                    description="Memoize rendered frames by project hash + quantized frame index for instant timeline scrubbing."
                    checked={prefs.enableBlake3Cache}
                    onChange={(v) => updatePrefs({ enableBlake3Cache: v })}
                  />
                </div>
              </div>
            )}

            {section === 'terminal' && (
              <>
                <div className="space-y-2.5">
                  <h3 className="font-display text-xs font-semibold studio-text">Terminal Color Theme</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(Object.keys(TERMINAL_THEMES) as TerminalThemeId[]).map((id) => {
                      const t = TERMINAL_THEMES[id];
                      const active = prefs.terminalTheme === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => updatePrefs({ terminalTheme: id })}
                          className={`p-3 rounded-lg border text-left transition-all ${
                            active
                              ? 'studio-accent-active'
                              : 'studio-btn'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-semibold studio-text">{t.name}</span>
                            <span
                              className="w-3 h-3 rounded-full border border-black/20 dark:border-white/25"
                              style={{ backgroundColor: t.promptColor }}
                            />
                          </div>
                          <div
                            className="px-2 py-1 rounded font-mono text-[10px] border border-black/15 dark:border-white/10"
                            style={{ backgroundColor: t.bg, color: t.textColor }}
                          >
                            <span style={{ color: t.promptColor }}>$</span> cd .. && opencode
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-4 pt-3 border-t studio-border">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="studio-text-secondary font-medium">Terminal Font Size</span>
                      <span className="font-mono tabular-nums studio-text-muted">
                        {prefs.terminalFontSizePx}px
                      </span>
                    </div>
                    <input
                      aria-label="Terminal Font Size"
                      type="range"
                      min={10}
                      max={15}
                      step={1}
                      value={prefs.terminalFontSizePx}
                      onChange={(e) => updatePrefs({ terminalFontSizePx: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="studio-text-secondary font-medium">Terminal Panel Width</span>
                      <span className="font-mono tabular-nums studio-text-muted">
                        {prefs.terminalWidthPct}%
                      </span>
                    </div>
                    <input
                      aria-label="Terminal Panel Width"
                      type="range"
                      min={28}
                      max={65}
                      step={1}
                      value={prefs.terminalWidthPct}
                      onChange={(e) => updatePrefs({ terminalWidthPct: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>

                  <ToggleRow
                    label="Live Two-Way Project File Sync"
                    description="Automatically sync project.staredit.json between local project files, MCP tools, and the video canvas."
                    checked={prefs.autoSyncProjectFile}
                    onChange={(v) => updatePrefs({ autoSyncProjectFile: v })}
                  />
                </div>
              </>
            )}

            {section === 'shortcuts' && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-xs font-semibold studio-text">
                      Essential Keyboard Shortcuts
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        window.dispatchEvent(new CustomEvent('staredit:open-shortcuts'));
                      }}
                      className="h-6 px-2.5 rounded-md studio-btn text-[11px] font-medium studio-accent-text"
                    >
                      Open All {STUDIO_SHORTCUT_CATALOG.length} Shortcuts (?)
                    </button>
                  </div>
                  <div className="mt-2.5 divide-y divide-black/[0.06] dark:divide-white/[0.06] rounded-lg glass-well px-3">
                    {ESSENTIAL_SHORTCUTS.map((sc) => (
                      <div key={sc.id} className="py-2 flex items-center justify-between gap-4 text-xs">
                        <span className="studio-text-secondary">{sc.action}</span>
                        <kbd className="px-2 py-0.5 rounded studio-btn font-mono text-[10px] studio-text whitespace-nowrap">
                          {sc.keys.join(` ${sc.keyJoin ?? '+'} `)}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t studio-border space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-xs font-semibold studio-text">
                        Export / Import Preferences
                      </h3>
                      <p className="text-[11px] studio-text-muted mt-0.5">
                        Back up your studio UI style, layout, and timeline customization as JSON.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopySettings()}
                        className="h-7 px-2.5 rounded-md studio-btn text-[11px] flex items-center gap-1.5"
                      >
                        {copiedJson ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedJson ? 'Copied' : 'Copy JSON'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowImport((v) => !v)}
                        className="h-7 px-2.5 rounded-md studio-btn text-[11px] flex items-center gap-1.5"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Import</span>
                      </button>
                    </div>
                  </div>

                  {showImport && (
                    <div className="space-y-2">
                      <textarea
                        aria-label="Paste preferences JSON"
                        rows={4}
                        value={importDraft}
                        onChange={(e) => setImportDraft(e.target.value)}
                        placeholder='{"theme":"studio-light","accent":"cobalt"}'
                        className="w-full p-2.5 rounded-md glass-well font-mono text-[11px] studio-text focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleImportSubmit}
                        className="h-7 px-3 rounded-md btn-luminous text-xs font-semibold"
                      >
                        Apply Preferences JSON
                      </button>
                    </div>
                  )}

                  {importFeedback && (
                    <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-300">{importFeedback}</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
