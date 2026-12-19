import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRightToLine,
  CornerDownRight,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { SHADER_PRESETS, type ShaderPresetMeta } from '../engine/shaders';
import { useEditorStore } from '../store/editorStore';
import {
  SHADER_DURATION_OPTIONS,
  SHADER_HUE_SWATCHES,
  buildShaderClipPlacement,
  filterShaderPresets,
  findActiveShaderClipAtTime,
  swapActiveShaderClipPreset,
  type ShaderMoodFilter,
} from '../utils/shaderPresetOps';
import { resolveBrowserAssetUrl } from '../utils/runtimeEnv';

const SHADER_IMAGES: Record<string, string> = {
  obsidian_void: '/src/assets/images/shader_obsidian_void_1796923511773.jpg',
  liquid_glass: '/src/assets/images/shader_liquid_glass_1796923511888.jpg',
  neural_synapse: '/src/assets/images/shader_neural_synapse_1796924935896.jpg',
  aurora_veil: '/src/assets/images/shader_aurora_veil_1796923513839.jpg',
  amber_crt: '/src/assets/images/shader_amber_crt_1796924936889.jpg',
  prism_refract: '/src/assets/images/shader_prism_refract_1796923523247.jpg',
  holo_grid: '/src/assets/images/shader_holo_grid_1796924936921.jpg',
};

const SHADER_FALLBACK_BG: Record<string, string> = {
  obsidian_void: 'radial-gradient(circle at 30% 25%, #38bdf8 0%, #1e3a5f 36%, #06080f 85%)',
  liquid_glass: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 48%, #0f172a 100%)',
  neural_synapse: 'radial-gradient(circle at 68% 35%, #818cf8 0%, #312e81 42%, #0a0918 88%)',
  aurora_veil: 'linear-gradient(145deg, #064e3b 0%, #10b981 44%, #0284c7 85%, #07131c 100%)',
  amber_crt: 'radial-gradient(circle at 50% 45%, #fbbf24 0%, #b45309 42%, #1a0c04 88%)',
  prism_refract: 'linear-gradient(135deg, #6d28d9 0%, #ec4899 52%, #fb7185 88%, #18091f 100%)',
  holo_grid: 'linear-gradient(180deg, #0b1120 0%, #0e7490 54%, #22d3ee 62%, #09090b 100%)',
};

const MOOD_TABS: Array<{ id: ShaderMoodFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'cosmic', label: 'Cosmic' },
  { id: 'energy', label: 'Energy' },
  { id: 'retro', label: 'Retro' },
];

export const ShaderLibraryPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const commitProject = useEditorStore((s) => s.commitProject);
  const selectClip = useEditorStore((s) => s.selectClip);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);

  const [mood, setMood] = useState<ShaderMoodFilter>('all');
  const [query, setQuery] = useState('');
  const [hueOverride, setHueOverride] = useState<number | null>(null);
  const [speed, setSpeed] = useState<number>(1.0);
  const [intensity, setIntensity] = useState<number>(1.0);
  const [beatReactive, setBeatReactive] = useState<boolean>(true);
  const [durationSec, setDurationSec] = useState<number>(6);
  const [insertMode, setInsertMode] = useState<'playhead' | 'append'>('playhead');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const res = filterShaderPresets(SHADER_PRESETS, mood, query);
    return {
      ...res,
      presets: [...res.presets].sort(
        (a, b) => Number(Boolean(SHADER_IMAGES[b.id])) - Number(Boolean(SHADER_IMAGES[a.id])),
      ),
    };
  }, [mood, query]);

  const activeShaderClip = useMemo(
    () => findActiveShaderClipAtTime(project, selectedClipId, currentTimeSec),
    [project, selectedClipId, currentTimeSec],
  );

  const handleInsertShader = (preset: ShaderPresetMeta) => {
    const res = buildShaderClipPlacement(project, preset, {
      durationSec,
      mode: insertMode,
      atTimeSec: currentTimeSec,
      speed,
      intensity,
      beatReactive,
      accentHue: hueOverride,
    });
    if (!res) return;
    commitProject(res.project);
    selectClip(res.trackId, res.clipId);
    setCurrentTimeSec(Number((res.startSec + 0.1).toFixed(2)));
    setStatusMsg(`Inserted ${preset.name} (${res.durationSec}s @ ${res.startSec.toFixed(1)}s)`);
  };

  const handleSwapActiveShader = (preset: ShaderPresetMeta) => {
    if (!activeShaderClip) return;
    const res = swapActiveShaderClipPreset(project, activeShaderClip.clip.id, preset, {
      speed,
      intensity,
      beatReactive,
      accentHue: hueOverride,
    });
    if (!res) return;
    commitProject(res.project);
    selectClip(res.trackId, res.clipId);
    setStatusMsg(`Swapped backdrop to ${preset.name}`);
  };

  return (
    <div data-testid="shader-library-panel" className="flex-1 flex flex-col min-h-0">
      {/* Compact Search, Mood Filter & Uniform Tuner */}
      <div className="p-2 border-b studio-border space-y-1.5 shrink-0">
        {/* Search Input */}
        <div className="flex items-center gap-1.5 h-6 px-2 rounded-md glass-well border studio-border">
          <Search className="w-3 h-3 studio-text-muted shrink-0" />
          <input
            type="text"
            data-testid="shader-search-input"
            aria-label="Filter WebGL2 shaders"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter WebGL2 shaders..."
            className="w-full bg-transparent text-[11px] studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear shader search"
              className="studio-text-muted hover:studio-text shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Mood Tabs */}
        <div className="grid grid-cols-4 gap-1" role="group" aria-label="Shader mood categories">
          {MOOD_TABS.map((tab) => {
            const active = mood === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`shader-mood-${tab.id}`}
                aria-pressed={active}
                title={`${tab.label} (${filtered.counts[tab.id]})`}
                onClick={() => setMood(tab.id)}
                className={`h-5 rounded text-[9.5px] font-medium border transition-colors ${
                  active
                    ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                    : 'glass-well studio-border studio-text-muted hover:studio-text'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Shader Uniform & Timing Controls */}
        <div className="p-1.5 rounded-lg glass-well border studio-border space-y-1.5">
          {/* Hue Swatches + Duration Pills */}
          <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-1">
            <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Shader hue swatches">
              <button
                type="button"
                data-testid="shader-hue-auto"
                aria-label="Use preset default hue"
                aria-pressed={hueOverride === null}
                title="Preset default hue"
                onClick={() => setHueOverride(null)}
                className={`h-4 px-1.5 rounded text-[9px] font-mono border leading-none flex items-center transition-colors ${
                  hueOverride === null
                    ? 'bg-[var(--studio-accent)]/20 border-[var(--studio-accent)] studio-text font-semibold'
                    : 'glass-well studio-border studio-text-muted'
                }`}
              >
                Auto
              </button>
              {SHADER_HUE_SWATCHES.map((sw) => {
                const selected = hueOverride !== null && Math.abs(hueOverride - sw.hue) < 0.02;
                return (
                  <button
                    key={sw.id}
                    type="button"
                    data-testid={`shader-hue-${sw.id}`}
                    aria-label={`Select ${sw.label} shader hue`}
                    aria-pressed={selected}
                    title={`${sw.label} hue`}
                    onClick={() => setHueOverride(sw.hue)}
                    className={`w-3 h-3 rounded-full border transition-transform ${
                      selected
                        ? 'scale-110 ring-1 ring-[var(--studio-accent)] border-white'
                        : 'border-white/25 opacity-85 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Shader insert duration">
              {SHADER_DURATION_OPTIONS.map((sec) => {
                const active = durationSec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    data-testid={`shader-dur-${sec}`}
                    aria-pressed={active}
                    onClick={() => setDurationSec(sec)}
                    className={`h-5 px-1 rounded text-[8.5px] font-mono tabular-nums transition-colors ${
                      active ? 'studio-accent-active' : 'studio-ghost'
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>
          </div>

          {/* Speed & Intensity Compact Sliders */}
          <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
            <label className="space-y-0.5">
              <div className="flex items-center justify-between studio-text-muted">
                <span>Speed</span>
                <span className="font-mono tabular-nums">{speed.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                data-testid="shader-speed-slider"
                aria-label="Shader animation speed"
                min={0.4}
                max={2.2}
                step={0.1}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="w-full h-1 accent-[var(--studio-accent)] cursor-pointer block"
              />
            </label>
            <label className="space-y-0.5">
              <div className="flex items-center justify-between studio-text-muted">
                <span>Glow</span>
                <span className="font-mono tabular-nums">{intensity.toFixed(1)}</span>
              </div>
              <input
                type="range"
                data-testid="shader-intensity-slider"
                aria-label="Shader glow intensity"
                min={0.4}
                max={1.8}
                step={0.1}
                value={intensity}
                onChange={(e) => setIntensity(Number(e.target.value))}
                className="w-full h-1 accent-[var(--studio-accent)] cursor-pointer block"
              />
            </label>
          </div>

          {/* Placement + Beat Sync Row */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="shader-mode-playhead"
              aria-pressed={insertMode === 'playhead'}
              onClick={() => setInsertMode('playhead')}
              className={`flex-1 h-5 px-1 rounded text-[9px] font-medium flex items-center justify-center gap-0.5 border transition-colors ${
                insertMode === 'playhead'
                  ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                  : 'glass-well studio-border studio-text-muted'
              }`}
            >
              <CornerDownRight className="w-2.5 h-2.5 shrink-0" />
              <span>@ Play</span>
            </button>
            <button
              type="button"
              data-testid="shader-mode-append"
              aria-pressed={insertMode === 'append'}
              onClick={() => setInsertMode('append')}
              className={`flex-1 h-5 px-1 rounded text-[9px] font-medium flex items-center justify-center gap-0.5 border transition-colors ${
                insertMode === 'append'
                  ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                  : 'glass-well studio-border studio-text-muted'
              }`}
            >
              <ArrowRightToLine className="w-2.5 h-2.5 shrink-0" />
              <span>End</span>
            </button>
            <button
              type="button"
              data-testid="shader-beat-toggle"
              aria-pressed={beatReactive}
              title="Pulse shader luminescence with project audio beat"
              onClick={() => setBeatReactive((v) => !v)}
              className={`h-5 px-1.5 rounded text-[9px] font-medium flex items-center gap-0.5 border shrink-0 transition-colors ${
                beatReactive
                  ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-accent-text font-semibold'
                  : 'glass-well studio-border studio-text-muted'
              }`}
            >
              <Activity className="w-2.5 h-2.5 shrink-0" />
              <span>Beat</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            data-testid="shader-status-msg"
            className="text-[10px] font-mono px-2 py-0.5 rounded glass-well border studio-border studio-accent-text truncate"
          >
            {statusMsg}
          </div>
        )}
      </div>

      {/* Shader Cards List */}
      <div
        data-testid="shader-library-list"
        className="flex-1 overflow-y-auto p-2 space-y-2"
      >
        {filtered.presets.length === 0 ? (
          <div className="py-8 text-center text-[11px] studio-text-muted">
            No shaders match &ldquo;{query}&rdquo;.
          </div>
        ) : (
          filtered.presets.map((shader) => {
            const imgSrc = SHADER_IMAGES[shader.id];
            const fallbackBg = SHADER_FALLBACK_BG[shader.id] ?? shader.accentHex;
            const isCurrentBackdrop = activeShaderClip?.clip.preset === shader.id;
            return (
              <div
                key={shader.id}
                data-testid={`shader-card-${shader.id}`}
                className={`group rounded-lg overflow-hidden studio-btn transition-all ${
                  isCurrentBackdrop ? 'ring-1 ring-[var(--studio-accent)]/70' : ''
                }`}
              >
                <div
                  className="h-[72px] w-full relative overflow-hidden bg-black"
                  style={{ background: fallbackBg }}
                >
                  {resolveBrowserAssetUrl(imgSrc) && (
                    <img
                      src={resolveBrowserAssetUrl(imgSrc)!}
                      alt={`${shader.name} shader preview`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent"
                  />
                  <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 border border-white/15 text-[8.5px] font-mono text-white/90 uppercase">
                    {isCurrentBackdrop ? 'Active' : 'WebGL2'}
                  </div>
                  <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                    {activeShaderClip && (
                      <button
                        type="button"
                        data-testid={`shader-swap-${shader.id}`}
                        onClick={() => handleSwapActiveShader(shader)}
                        aria-label={`Swap active backdrop to ${shader.name}`}
                        title="Swap active backdrop clip in place"
                        className="h-5 px-1.5 rounded bg-black/75 hover:bg-black/95 border border-white/25 text-white text-[9.5px] font-semibold flex items-center gap-0.5 transition-colors"
                      >
                        <RefreshCw className="w-2.5 h-2.5" />
                        <span>Swap</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`shader-add-${shader.id}`}
                      onClick={() => handleInsertShader(shader)}
                      aria-label={`Insert ${shader.name} shader`}
                      className="h-5 px-1.5 rounded bg-black/80 hover:bg-[var(--studio-accent)] border border-white/20 hover:border-transparent text-white hover:text-[var(--studio-cta-text)] text-[9.5px] font-semibold flex items-center gap-0.5 transition-colors"
                    >
                      <Plus className="w-2.5 h-2.5" />
                      <span>{insertMode === 'playhead' ? 'Insert' : 'Append'}</span>
                    </button>
                  </div>
                </div>
                <div className="px-2.5 py-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="text-xs font-semibold studio-text truncate">{shader.name}</div>
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0 border border-white/25"
                      style={{ backgroundColor: shader.accentHex }}
                    />
                  </div>
                  <div className="text-[10px] studio-text-muted line-clamp-2 leading-snug mt-0.5">
                    {shader.description}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
