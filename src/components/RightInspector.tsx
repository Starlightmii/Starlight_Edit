import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Code2,
  Layers,
  Loader2,
  Palette,
  Pipette,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Volume2,
  Zap,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import type { Clip, ClipEffect, ColorWheel, TransitionType } from '../schema/projectSchema';
import { TRANSITION_PRESETS } from '../engine/transitions';
import type { ShaderCompileResult } from '../engine/EngineAdapter';
import { BUILTIN_LUTS } from '../engine/lutParser';
import { DEFAULT_CUSTOM_WGSL } from '../engine/webgpuRenderer';
import { KeyframeCurveEditor } from './KeyframeCurveEditor';
import { MultiClipBatchPanel } from './MultiClipBatchPanel';
import { SpeedRampEditor } from './SpeedRampEditor';
import { ToneCurvesEditor } from './ToneCurvesEditor';
import { ReferenceStillsPanel } from './ReferenceStillsPanel';
import { VideoScopesPanel } from './VideoScopesPanel';
import { AudioMixerPanel } from './AudioMixerPanel';
import { useWindowStore } from '../store/windowStore';
import { AI_VOICE_PRESETS, useSettingsStore } from '../store/settingsStore';
import { EjectPanelIcon } from './StudioIcons';
import { summarizeSpeedRamp } from '../utils/speedRamp';
import { CINEMA_COLOR_LOOKS, buildResetColorGrade } from '../utils/colorLooks';
import {
  applyClipAttributes,
  extractClipAttributes,
  type CopiedClipAttributes,
} from '../utils/clipAttributes';
import { resolveActiveClipAtPlayhead } from '../utils/sceneStoryboard';
import { formatEffectDisplayName, formatTemplatePropLabel } from '../utils/inspectorLabels';

type InspectorTab = 'clip' | 'curves' | 'color' | 'audio';

const EFFECT_CATALOG: Array<{ type: ClipEffect['type']; label: string; defaultIntensity: number }> = [
  { type: 'optical_bloom', label: 'Optical Bloom', defaultIntensity: 0.65 },
  { type: 'chromatic_glitch', label: 'Chromatic Glitch', defaultIntensity: 0.45 },
  { type: 'crt_phosphor', label: 'CRT Scanlines', defaultIntensity: 0.55 },
  { type: 'film_grain', label: 'Film Grain', defaultIntensity: 0.25 },
  { type: 'dual_kawase_blur', label: 'Dual-Kawase Blur', defaultIntensity: 1.5 },
  { type: 'bayer_dither', label: 'Bayer 1-Bit Dither', defaultIntensity: 0.4 },
];

const DEFAULT_CUSTOM_GLSL = `#version 300 es
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_beat;
uniform float u_speed;
uniform float u_intensity;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution;
  float wave = sin(uv.x * 12.0 + u_time * 2.0 * u_speed) * 0.5 + 0.5;
  vec3 col = mix(vec3(0.04, 0.04, 0.08), vec3(0.95, 0.35, 0.16), wave * 0.48 * u_intensity);
  col += vec3(0.10, 0.12, 0.16) * u_beat;
  outColor = vec4(col, 1.0);
}`;

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  accent?: string;
  keyframeState?: 'none' | 'has-other' | 'at-playhead';
  keyframeTestId?: string;
  onToggleKeyframe?: () => void;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  accent = 'var(--studio-accent)',
  keyframeState,
  keyframeTestId,
  onToggleKeyframe,
  onChange,
}) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(1e-6, max - min)) * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-1.5">
          {onToggleKeyframe && (
            <button
              type="button"
              data-testid={keyframeTestId}
              onClick={onToggleKeyframe}
              aria-label={`Toggle keyframe for ${label}`}
              title={
                keyframeState === 'at-playhead'
                  ? `Remove ${label} keyframe at playhead`
                  : `Add ${label} keyframe at playhead`
              }
              className={`w-4 h-4 rounded flex items-center justify-center transition-all ${
                keyframeState === 'at-playhead'
                  ? 'studio-accent-text scale-110'
                  : keyframeState === 'has-other'
                    ? 'text-amber-400 hover:scale-110'
                    : 'studio-text-muted hover:studio-text opacity-60 hover:opacity-100'
              }`}
            >
              <span
                className={`block w-2 h-2 rotate-45 border transition-colors ${
                  keyframeState === 'at-playhead'
                    ? 'bg-[var(--studio-accent)] border-[var(--studio-accent)]'
                    : keyframeState === 'has-other'
                      ? 'bg-amber-400/30 border-amber-400'
                      : 'border-current'
                }`}
              />
            </button>
          )}
          <span className="studio-text-muted">{label}</span>
        </div>
        <span className="font-mono tabular-nums studio-text text-[11px]">
          {value.toFixed(step >= 1 ? 0 : step >= 0.1 ? 1 : 2)}
          {suffix}
        </span>
      </div>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          background: `linear-gradient(to right, ${accent} 0%, ${accent} ${pct}%, var(--studio-border-strong) ${pct}%, var(--studio-border-strong) 100%)`,
        }}
        className="w-full"
      />
    </div>
  );
};

interface InteractiveColorWheelProps {
  title: string;
  value: ColorWheel;
  onChange: (next: ColorWheel) => void;
}

const InteractiveColorWheel: React.FC<InteractiveColorWheelProps> = ({ title, value, onChange }) => {
  const wheelRef = useRef<HTMLDivElement | null>(null);

  const dx = Math.max(-1, Math.min(1, (value.r - (value.g + value.b) * 0.5) * 1.8));
  const dy = Math.max(-1, Math.min(1, (value.b - value.g) * 0.866 * 1.8));

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;
    let nx = (clientX - cx) / radius;
    let ny = (clientY - cy) / radius;
    const dist = Math.hypot(nx, ny);
    if (dist > 1) {
      nx /= dist;
      ny /= dist;
    }
    const r = Number((nx * 0.42).toFixed(2));
    const g = Number(((-nx * 0.5 - ny * 0.866) * 0.42).toFixed(2));
    const b = Number(((-nx * 0.5 + ny * 0.866) * 0.42).toFixed(2));
    onChange({ r, g, b });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        ref={wheelRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onDoubleClick={() => onChange({ r: 0, g: 0, b: 0 })}
        title={`Drag ${title} wheel · Double-click to reset`}
        className="w-[82px] h-[82px] rounded-full relative cursor-crosshair ring-1 ring-black/20 dark:ring-white/20 shadow-inner select-none"
        style={{
          background:
            'radial-gradient(circle, rgba(16,16,20,0.92) 0%, rgba(16,16,20,0.52) 56%, rgba(16,16,20,0.04) 76%, rgba(16,16,20,0.12) 100%), conic-gradient(from 90deg, #f43f5e, #f59e0b, #10b981, #06b6d4, #6366f1, #ec4899, #f43f5e)',
        }}
      >
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-full h-px bg-white/15" />
        </div>
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="h-full w-px bg-white/15" />
        </div>
        <div
          style={{
            left: `${50 + dx * 38}%`,
            top: `${50 + dy * 38}%`,
          }}
          className="absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white border-2 border-zinc-950 shadow-sm pointer-events-none"
        />
      </div>
      <span className="text-[11px] font-medium studio-text capitalize">{title}</span>
      <span className="text-[9px] font-mono tabular-nums studio-text-muted">
        {value.r.toFixed(2)} {value.g.toFixed(2)} {value.b.toFixed(2)}
      </span>
    </div>
  );
};

export const RightInspector: React.FC<{ isFloating?: boolean }> = ({ isFloating = false }) => {
  const [tab, setTab] = useState<InspectorTab>('clip');
  const ejectPanel = useWindowStore((s) => s.ejectPanel);
  const [showCustomShader, setShowCustomShader] = useState(false);
  const [shaderLang, setShaderLang] = useState<'glsl' | 'wgsl'>('glsl');
  const [shaderDraft, setShaderDraft] = useState(DEFAULT_CUSTOM_GLSL);
  const [shaderDiag, setShaderDiag] = useState<ShaderCompileResult | null>(null);
  const [newEffectType, setNewEffectType] = useState<ClipEffect['type']>('optical_bloom');
  const [ttsGenerating, setTtsGenerating] = useState(false);
  const [ttsNotice, setTtsNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const project = useEditorStore((s) => s.project);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const selectClip = useEditorStore((s) => s.selectClip);
  const selectTrackClips = useEditorStore((s) => s.selectTrackClips);
  const engine = useEditorStore((s) => s.engine);
  const updateClip = useEditorStore((s) => s.updateClip);
  const toggleKeyframeAtPlayhead = useEditorStore((s) => s.toggleKeyframeAtPlayhead);
  const setClipTransition = useEditorStore((s) => s.setClipTransition);
  const addEffectToClip = useEditorStore((s) => s.addEffectToClip);
  const toggleClipEffect = useEditorStore((s) => s.toggleClipEffect);
  const removeClipEffect = useEditorStore((s) => s.removeClipEffect);
  const updateMasterGrade = useEditorStore((s) => s.updateMasterGrade);
  const [copiedAttrs, setCopiedAttrs] = useState<CopiedClipAttributes | null>(null);
  const [attrFlash, setAttrFlash] = useState<'copied' | 'pasted' | null>(null);
  const [curveMode, setCurveMode] = useState<'motion' | 'speed'>('motion');

  const selectedContext = useMemo(() => {
    if (!selectedClipId) return null;
    for (const track of project.tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) return { track, clip };
    }
    return null;
  }, [project.tracks, selectedClipId]);

  const clip: Clip | null = selectedContext?.clip ?? null;
  const activeAtPlayhead = useMemo(
    () => resolveActiveClipAtPlayhead(project, currentTimeSec),
    [project, currentTimeSec],
  );
  const selectedIsOffPlayhead = Boolean(
    clip &&
      (currentTimeSec < clip.startSec - 0.02 || currentTimeSec >= clip.startSec + clip.durationSec),
  );
  const lutAssets = useMemo(
    () => project.assets.filter((a) => a.type === 'lut3d'),
    [project.assets],
  );

  const handleCompileCustomShader = () => {
    if (!clip) return;
    if (shaderLang === 'wgsl') {
      const result = engine.compileWgslShader(shaderDraft);
      setShaderDiag(result);
      if (result.ok) {
        updateClip(clip.id, (c) => ({ ...c, customWgsl: shaderDraft }));
      }
      return;
    }
    const result = engine.compileCustomShader(shaderDraft);
    setShaderDiag(result);
    if (result.ok) {
      updateClip(clip.id, (c) => ({ ...c, customGlsl: shaderDraft }));
    }
  };

  const handleClearCustomShader = () => {
    if (!clip) return;
    setShaderDiag(null);
    updateClip(clip.id, (c) => ({
      ...c,
      customGlsl: shaderLang === 'glsl' ? undefined : c.customGlsl,
      customWgsl: shaderLang === 'wgsl' ? undefined : c.customWgsl,
    }));
  };

  const updateTemplateProp = (key: string, value: unknown) => {
    if (!clip) return;
    updateClip(clip.id, (c) => ({
      ...c,
      props: { ...(c.props ?? {}), [key]: value },
    }));
  };

  const updateUniform = (key: string, value: number | boolean | string) => {
    if (!clip) return;
    updateClip(clip.id, (c) => ({
      ...c,
      uniforms: { ...(c.uniforms ?? {}), [key]: value },
    }));
  };

  const updateTransform = (patch: Partial<NonNullable<Clip['transform']>>) => {
    if (!clip) return;
    updateClip(clip.id, (c) => ({
      ...c,
      transform: {
        x: c.transform?.x ?? 0,
        y: c.transform?.y ?? 0,
        scale: c.transform?.scale ?? 1,
        rotationDeg: c.transform?.rotationDeg ?? 0,
        opacity: c.transform?.opacity ?? 1,
        ...patch,
      },
    }));
  };

  const updateCamera = (patch: Partial<NonNullable<Clip['camera']>>) => {
    if (!clip) return;
    updateClip(clip.id, (c) => ({
      ...c,
      camera: {
        distance: c.camera?.distance ?? 5.5,
        orbitSpeed: c.camera?.orbitSpeed ?? 0.45,
        elevation: c.camera?.elevation ?? 0.35,
        fovDeg: c.camera?.fovDeg ?? 50,
        ...patch,
      },
    }));
  };

  return (
    <aside
      aria-label="Inspector Panel"
      className={`${
        isFloating
          ? 'flex-1 min-w-0 h-full'
          : 'order-3 md:order-none w-full md:w-[286px] max-h-[360px] md:max-h-none shrink-0'
      } glass-island flex flex-col min-h-0 overflow-hidden select-none`}
    >
      {/* Segmented Switcher + Eject Control */}
      <div className="p-2 border-b studio-border shrink-0 flex items-center gap-1.5">
        <div className="flex-1 grid grid-cols-4 glass-well p-0.5 rounded-md">
          {[
            { id: 'clip' as const, label: 'Clip', icon: Sliders },
            { id: 'curves' as const, label: 'Curves', icon: Activity },
            { id: 'color' as const, label: 'Color', icon: Palette },
            { id: 'audio' as const, label: 'Audio', icon: Volume2 },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`py-1.5 text-[10px] font-medium rounded flex items-center justify-center gap-1 transition-all border ${
                  active
                    ? 'studio-accent-active'
                    : 'border-transparent studio-ghost'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {!isFloating && (
          <button
            type="button"
            onClick={() => ejectPanel('inspector')}
            aria-label="Eject Inspector"
            title="Eject Inspector into floating window"
            className="h-7 w-7 shrink-0 rounded-md studio-ghost flex items-center justify-center transition-colors"
          >
            <EjectPanelIcon size={14} />
          </button>
        )}
      </div>

      {/* Scrollable Architectural Inspector Body */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-4">
        {tab === 'clip' && (
          <>
            {selectedClipIds.length > 1 ? (
              <MultiClipBatchPanel />
            ) : !clip ? (
              <div className="text-xs studio-text-muted text-center py-12 px-4 leading-relaxed">
                Select any clip on the timeline to inspect timing, typography, shaders, 3D camera, transitions, or effects.
              </div>
            ) : (
              <>
                {selectedIsOffPlayhead &&
                  activeAtPlayhead &&
                  activeAtPlayhead.clipId !== clip.id && (
                    <div
                      data-testid="inspector-playhead-sync"
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md glass-well border studio-border text-[10.5px]"
                    >
                      <span className="truncate studio-text-muted" title={activeAtPlayhead.clipName}>
                        At playhead:{' '}
                        <strong className="studio-text font-medium">{activeAtPlayhead.clipName}</strong>
                      </span>
                      <button
                        type="button"
                        data-testid="inspector-sync-playhead-btn"
                        onClick={() => selectClip(activeAtPlayhead.trackId, activeAtPlayhead.clipId)}
                        className="h-5 px-2 rounded studio-accent-active text-[10px] font-medium whitespace-nowrap shrink-0"
                      >
                        Inspect
                      </button>
                    </div>
                  )}

                {/* Clip Identity & Timing */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold studio-text whitespace-nowrap">
                      {clip.kind === 'template'
                        ? 'Template'
                        : clip.kind === 'scene3d'
                          ? '3D Stage'
                          : clip.kind === 'shader'
                            ? 'Shader'
                            : clip.kind === 'audio'
                              ? 'Audio'
                              : clip.kind === 'video'
                                ? 'Video'
                                : clip.kind === 'image'
                                  ? 'Image'
                                  : 'Clip'}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {selectedContext && selectedContext.track.clips.length > 1 && (
                        <button
                          type="button"
                          data-testid="select-track-clips-btn"
                          onClick={() => selectTrackClips(selectedContext.track.id)}
                          title={`Select all ${selectedContext.track.clips.length} clips on ${selectedContext.track.name} for batch editing`}
                          className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-medium flex items-center gap-1 whitespace-nowrap"
                        >
                          <Layers className="w-2.5 h-2.5 studio-accent-text" />
                          <span>Track ({selectedContext.track.clips.length})</span>
                        </button>
                      )}
                      {clip.kind !== 'audio' && (
                        <>
                          <button
                            type="button"
                            data-testid="copy-clip-attrs-btn"
                            onClick={() => {
                              const attrs = extractClipAttributes(clip);
                              if (attrs) {
                                setCopiedAttrs(attrs);
                                setAttrFlash('copied');
                                window.setTimeout(() => setAttrFlash(null), 1400);
                              }
                            }}
                            title="Copy Transform, Crop, Blend Mode & VFX Stack"
                            className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-medium flex items-center gap-1 whitespace-nowrap"
                          >
                            {attrFlash === 'copied' ? (
                              <Check className="w-2.5 h-2.5 text-emerald-500" />
                            ) : (
                              <ClipboardCopy className="w-2.5 h-2.5" />
                            )}
                            <span>{attrFlash === 'copied' ? 'Copied' : 'Copy FX'}</span>
                          </button>
                          {copiedAttrs && (
                            <button
                              type="button"
                              data-testid="paste-clip-attrs-btn"
                              onClick={() => {
                                updateClip(clip.id, (c) => applyClipAttributes(c, copiedAttrs));
                                setAttrFlash('pasted');
                                window.setTimeout(() => setAttrFlash(null), 1400);
                              }}
                              title={`Paste attributes from ${copiedAttrs.sourceClipName}`}
                              className="h-5 px-1.5 rounded studio-accent-active text-[9.5px] font-medium flex items-center gap-1 whitespace-nowrap"
                            >
                              {attrFlash === 'pasted' ? (
                                <Check className="w-2.5 h-2.5" />
                              ) : (
                                <ClipboardPaste className="w-2.5 h-2.5" />
                              )}
                              <span>{attrFlash === 'pasted' ? 'Pasted' : 'Paste'}</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-[62px_1fr] items-center gap-2">
                    <label htmlFor="clip-name-input" className="text-[11px] studio-text-muted">
                      Label
                    </label>
                    <input
                      id="clip-name-input"
                      type="text"
                      value={clip.name ?? clip.id}
                      onChange={(e) => updateClip(clip.id, (c) => ({ ...c, name: e.target.value }))}
                      className="h-7 px-2.5 rounded-md glass-well text-xs studio-text focus:outline-none transition-colors"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label htmlFor="clip-start-sec" className="block text-[11px] studio-text-muted">
                        Start (s)
                      </label>
                      <input
                        id="clip-start-sec"
                        type="number"
                        step="0.1"
                        min="0"
                        value={Number(clip.startSec.toFixed(2))}
                        onChange={(e) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            startSec: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full h-7 px-2.5 rounded-md glass-well text-xs font-mono tabular-nums studio-text focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="clip-dur-sec" className="block text-[11px] studio-text-muted">
                        Duration (s)
                      </label>
                      <input
                        id="clip-dur-sec"
                        type="number"
                        step="0.1"
                        min="0.2"
                        value={Number(clip.durationSec.toFixed(2))}
                        onChange={(e) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            durationSec: Math.max(0.2, Number(e.target.value) || 0.2),
                          }))
                        }
                        className="w-full h-7 px-2.5 rounded-md glass-well text-xs font-mono tabular-nums studio-text focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Speed, Reverse & Blend Mode */}
                  {clip.kind !== 'audio' && (
                    <div className="pt-1 space-y-2">
                      <SliderRow
                        label="Playback Speed"
                        value={clip.speed ?? 1}
                        min={0.25}
                        max={4.0}
                        step={0.05}
                        suffix="x"
                        onChange={(v) => updateClip(clip.id, (c) => ({ ...c, speed: v }))}
                      />
                      <div className="grid grid-cols-5 gap-1" data-testid="clip-speed-presets">
                        {[0.5, 1, 1.5, 2].map((spd) => {
                          const isCurrent = Math.abs((clip.speed ?? 1) - spd) < 0.02;
                          return (
                            <button
                              key={spd}
                              type="button"
                              data-testid={`speed-preset-${spd}`}
                              onClick={() => updateClip(clip.id, (c) => ({ ...c, speed: spd }))}
                              className={`h-5 rounded text-[10px] font-mono tabular-nums border transition-all ${
                                isCurrent
                                  ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                                  : 'studio-btn border-transparent studio-text-muted'
                              }`}
                            >
                              {spd}×
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          data-testid="open-speed-ramp-btn"
                          onClick={() => {
                            setCurveMode('speed');
                            setTab('curves');
                          }}
                          title="Open interactive Speed Ramp velocity curve editor"
                          className={`h-5 rounded text-[10px] font-mono border transition-all flex items-center justify-center gap-0.5 ${
                            summarizeSpeedRamp(clip.speedRamp, clip.speed ?? 1).active
                              ? 'studio-accent-active font-semibold'
                              : 'studio-btn border-transparent studio-text-secondary hover:studio-text'
                          }`}
                        >
                          <Zap className="w-2.5 h-2.5" />
                          <span>Ramp</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2 items-center">
                        <div className="space-y-1">
                          <label htmlFor="clip-blend-mode" className="block text-[11px] studio-text-muted">
                            Blend Mode
                          </label>
                          <select
                            id="clip-blend-mode"
                            value={clip.blendMode ?? 'normal'}
                            onChange={(e) =>
                              updateClip(clip.id, (c) => ({
                                ...c,
                                blendMode: e.target.value as Clip['blendMode'],
                              }))
                            }
                            className="w-full h-7 px-2 rounded-md glass-well text-xs studio-text focus:outline-none capitalize"
                          >
                            <option value="normal">Normal</option>
                            <option value="screen">Screen</option>
                            <option value="add">Linear Dodge (Add)</option>
                            <option value="multiply">Multiply</option>
                            <option value="overlay">Overlay</option>
                          </select>
                        </div>
                        <label className="flex items-center justify-between px-2.5 h-7 mt-4 rounded-md glass-well text-[11px] studio-text-secondary cursor-pointer">
                          <span>Reverse</span>
                          <input
                            type="checkbox"
                            checked={Boolean(clip.reversed)}
                            onChange={(e) =>
                              updateClip(clip.id, (c) => ({ ...c, reversed: e.target.checked }))
                            }
                            style={{ accentColor: 'var(--studio-accent)' }}
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </section>

                {/* Template Content */}
                {clip.kind === 'template' && (
                  <section className="pt-3.5 border-t studio-border space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-xs font-semibold studio-text">Content</span>
                      <span className="text-[10px] font-mono studio-text-muted truncate max-w-[140px]">
                        {clip.templateId}
                      </span>
                    </div>

                    {(
                      [
                        'captionText',
                        'eyebrow',
                        'title',
                        'subtitle',
                        'line1',
                        'line2',
                        'headline',
                        'subheadline',
                        'speaker',
                        'caption',
                      ] as const
                    ).map((field) => {
                      const val = clip.props?.[field];
                      if (typeof val !== 'string' && field !== 'title' && field !== 'line1') {
                        return null;
                      }
                      if (
                        field === 'title' &&
                        typeof clip.props?.line1 === 'string' &&
                        typeof val !== 'string'
                      ) {
                        return null;
                      }
                      if (
                        field === 'line1' &&
                        typeof clip.props?.title === 'string' &&
                        typeof val !== 'string'
                      ) {
                        return null;
                      }
                      return (
                        <div key={field} className="grid grid-cols-[68px_1fr] items-center gap-2">
                          <label
                            htmlFor={`prop-${field}`}
                            className="text-[11px] studio-text-muted truncate"
                            title={formatTemplatePropLabel(field)}
                          >
                            {formatTemplatePropLabel(field)}
                          </label>
                          <input
                            id={`prop-${field}`}
                            type="text"
                            value={typeof val === 'string' ? val : ''}
                            onChange={(e) => updateTemplateProp(field, e.target.value)}
                            className="h-7 px-2.5 rounded-md glass-well text-xs studio-text focus:outline-none"
                          />
                        </div>
                      );
                    })}

                    {typeof clip.props?.slamAtSec === 'number' && (
                      <div className="pt-1">
                        <SliderRow
                          label="Kinetic Slam Time"
                          value={clip.props.slamAtSec}
                          min={0.1}
                          max={Math.max(0.5, clip.durationSec - 0.1)}
                          step={0.05}
                          suffix="s"
                          onChange={(v) => updateTemplateProp('slamAtSec', v)}
                        />
                      </div>
                    )}

                    {typeof clip.props?.accentColor === 'string' && (
                      <div className="flex items-center justify-between pt-0.5">
                        <label htmlFor="prop-accent-color" className="text-[11px] studio-text-muted">
                          Accent Color
                        </label>
                        <div className="flex items-center gap-2 px-2 py-1 rounded-md glass-well">
                          <input
                            id="prop-accent-color"
                            type="color"
                            value={clip.props.accentColor}
                            onChange={(e) => updateTemplateProp('accentColor', e.target.value)}
                            className="w-4 h-4 rounded bg-transparent border-0 cursor-pointer"
                          />
                          <span className="text-[11px] font-mono studio-text-secondary">
                            {clip.props.accentColor}
                          </span>
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {/* Shader Uniforms & Custom GLSL Hot-Compile */}
                {clip.kind === 'shader' && (
                  <section className="pt-3.5 border-t studio-border space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-xs font-semibold studio-text">
                        Shader Parameters
                      </span>
                      <span className="text-[10px] font-mono studio-accent-text">
                        {clip.customGlsl ? 'custom_glsl' : clip.preset}
                      </span>
                    </div>

                    <SliderRow
                      label="Speed"
                      value={typeof clip.uniforms?.speed === 'number' ? clip.uniforms.speed : 1.0}
                      min={0.1}
                      max={3.0}
                      step={0.05}
                      suffix="x"
                      onChange={(v) => updateUniform('speed', v)}
                    />
                    <SliderRow
                      label="Intensity"
                      value={
                        typeof clip.uniforms?.intensity === 'number' ? clip.uniforms.intensity : 1.0
                      }
                      min={0.2}
                      max={2.2}
                      step={0.05}
                      onChange={(v) => updateUniform('intensity', v)}
                    />
                    <SliderRow
                      label="Accent Hue"
                      value={
                        typeof clip.uniforms?.accentHue === 'number'
                          ? clip.uniforms.accentHue
                          : 0.54
                      }
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(v) => updateUniform('accentHue', v)}
                    />

                    <label className="flex items-center justify-between text-xs studio-text-secondary pt-0.5 cursor-pointer">
                      <span>Beat Reactive Pulse</span>
                      <input
                        type="checkbox"
                        checked={clip.uniforms?.beatReactive !== false}
                        onChange={(e) => updateUniform('beatReactive', e.target.checked)}
                        style={{ accentColor: 'var(--studio-accent)' }}
                      />
                    </label>

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (!showCustomShader) {
                            if (shaderLang === 'wgsl') {
                              setShaderDraft(clip.customWgsl ?? DEFAULT_CUSTOM_WGSL);
                            } else {
                              setShaderDraft(clip.customGlsl ?? DEFAULT_CUSTOM_GLSL);
                            }
                          }
                          setShowCustomShader((v) => !v);
                        }}
                        className="w-full py-1.5 px-2.5 rounded-md studio-btn text-xs flex items-center justify-between"
                      >
                        <span className="flex items-center gap-1.5">
                          <Code2 className="w-3.5 h-3.5 studio-accent-text" />
                          <span>Custom GLSL / WGSL Shader</span>
                        </span>
                        <span className="text-[10px] font-mono studio-text-muted">
                          {showCustomShader ? 'Hide' : 'Edit'}
                        </span>
                      </button>

                      {showCustomShader && (
                        <div className="mt-2 space-y-2">
                          <div className="grid grid-cols-2 glass-well p-0.5 rounded-md">
                            {(['glsl', 'wgsl'] as const).map((lang) => (
                              <button
                                key={lang}
                                type="button"
                                onClick={() => {
                                  setShaderLang(lang);
                                  setShaderDiag(null);
                                  setShaderDraft(
                                    lang === 'wgsl'
                                      ? clip.customWgsl ?? DEFAULT_CUSTOM_WGSL
                                      : clip.customGlsl ?? DEFAULT_CUSTOM_GLSL,
                                  );
                                }}
                                className={`py-1 rounded text-[10px] font-mono uppercase border ${
                                  shaderLang === lang
                                    ? 'studio-accent-active'
                                    : 'border-transparent studio-ghost'
                                }`}
                              >
                                {lang === 'wgsl' ? 'WGSL (WebGPU/wgpu)' : 'GLSL (WebGL2)'}
                              </button>
                            ))}
                          </div>
                          <textarea
                            aria-label="Custom fragment shader source"
                            rows={8}
                            value={shaderDraft}
                            onChange={(e) => setShaderDraft(e.target.value)}
                            spellCheck={false}
                            className="w-full p-2.5 rounded-md glass-well text-[10px] font-mono studio-text leading-relaxed focus:outline-none"
                          />
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={handleCompileCustomShader}
                              className="flex-1 py-1.5 rounded-md btn-luminous text-xs font-semibold"
                            >
                              Compile {shaderLang.toUpperCase()} & Apply
                            </button>
                            {(shaderLang === 'glsl' ? clip.customGlsl : clip.customWgsl) && (
                              <button
                                type="button"
                                onClick={handleClearCustomShader}
                                className="px-2.5 py-1.5 rounded-md studio-btn text-xs hover:text-rose-500"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                          {shaderDiag && (
                            <div
                              className={`p-2 rounded-md border text-[10px] font-mono ${
                                shaderDiag.ok
                                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-600 dark:text-emerald-300'
                                  : 'bg-rose-500/10 border-rose-500/35 text-rose-600 dark:text-rose-300'
                              }`}
                            >
                              {shaderDiag.ok ? (
                                <span>
                                  Compiled cleanly via{' '}
                                  {shaderLang === 'wgsl' ? 'WGSL (WebGPU / Naga)' : 'WebGL2 GPU'} pass.
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  {shaderDiag.errors.map((err, i) => (
                                    <div key={i}>
                                      L{err.line}:C{err.column} — {err.message}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* 3D Stage Camera */}
                {clip.kind === 'scene3d' && (
                  <section className="pt-3.5 border-t studio-border space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-xs font-semibold studio-text">
                        3D Camera
                      </span>
                      <span className="text-[10px] font-mono studio-text-muted">
                        {clip.scene3dPreset}
                      </span>
                    </div>
                    <SliderRow
                      label="Distance"
                      value={clip.camera?.distance ?? 5.5}
                      min={2}
                      max={14}
                      step={0.2}
                      onChange={(v) => updateCamera({ distance: v })}
                    />
                    <SliderRow
                      label="Orbit Speed"
                      value={clip.camera?.orbitSpeed ?? 0.45}
                      min={-2.5}
                      max={2.5}
                      step={0.05}
                      suffix=" rad/s"
                      onChange={(v) => updateCamera({ orbitSpeed: v })}
                    />
                    <SliderRow
                      label="Elevation"
                      value={clip.camera?.elevation ?? 0.35}
                      min={-1.2}
                      max={1.2}
                      step={0.05}
                      onChange={(v) => updateCamera({ elevation: v })}
                    />
                    <SliderRow
                      label="Field of View"
                      value={clip.camera?.fovDeg ?? 50}
                      min={24}
                      max={95}
                      step={1}
                      suffix="°"
                      onChange={(v) => updateCamera({ fovDeg: v })}
                    />
                  </section>
                )}

                {/* Vocal Dialog & AI TTS Synthesis */}
                {clip.kind === 'audio' &&
                  (clip.voiceoverText !== undefined || selectedContext?.track.bus === 'dialogue') && (() => {
                    const clipAsset = clip.assetId
                      ? project.assets.find((a) => a.id === clip.assetId)
                      : undefined;
                    const hasAudioAsset = Boolean(clipAsset?.path.startsWith('/api/assets/file/'));
                    const defaultVoice = /nova|design/i.test(clip.voiceSpeaker ?? '') ? 'nova' : 'alloy';
                    const rawVoice = clip.voiceName ?? defaultVoice;
                    const inferredVoice = AI_VOICE_PRESETS.some((v) => v.id === rawVoice)
                      ? rawVoice
                      : defaultVoice;

                    return (
                      <section className="pt-3.5 border-t studio-border space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-xs font-semibold studio-text flex items-center gap-1.5">
                            <Volume2 className="w-3.5 h-3.5 text-rose-400" />
                            <span>Vocal Dialog &amp; AI TTS</span>
                          </span>
                          <span
                            className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                              hasAudioAsset
                                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {hasAudioAsset ? `AI TTS · ${inferredVoice}` : 'Browser TTS'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <label className="block space-y-1">
                            <span className="text-[11px] studio-text-muted">Speaker Tag</span>
                            <input
                              type="text"
                              value={clip.voiceSpeaker ?? 'ALEX · HOST'}
                              onChange={(e) => {
                                const speaker = e.target.value;
                                updateClip(clip.id, (c) => ({ ...c, voiceSpeaker: speaker }));
                              }}
                              className="w-full h-7 px-2 rounded-md glass-well studio-text text-xs font-mono outline-none"
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="text-[11px] studio-text-muted">AI Voice</span>
                            <select
                              aria-label="Clip AI voice"
                              value={inferredVoice}
                              onChange={(e) => {
                                const v = e.target.value;
                                updateClip(clip.id, (c) => ({ ...c, voiceName: v }));
                              }}
                              className="w-full h-7 px-2 rounded-md glass-well studio-text text-xs font-mono outline-none"
                            >
                              {AI_VOICE_PRESETS.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <label className="block space-y-1">
                          <span className="text-[11px] studio-text-muted">Spoken Vocal Script</span>
                          <textarea
                            rows={3}
                            value={clip.voiceoverText ?? ''}
                            onChange={(e) => {
                              const text = e.target.value;
                              updateClip(clip.id, (c) => ({ ...c, voiceoverText: text }));
                            }}
                            placeholder="Type vocal dialog spoken during playback..."
                            className="w-full px-2 py-1.5 rounded-md glass-well studio-text text-xs leading-relaxed outline-none resize-none"
                          />
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] studio-text-muted">Voice Direction Style</span>
                          <input
                            type="text"
                            value={clip.voiceStyle ?? ''}
                            onChange={(e) => {
                              const style = e.target.value;
                              updateClip(clip.id, (c) => ({ ...c, voiceStyle: style }));
                            }}
                            placeholder="e.g. Warm upbeat product showcase narrator"
                            className="w-full h-7 px-2 rounded-md glass-well studio-text text-[11px] outline-none"
                          />
                        </label>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              useEditorStore
                                .getState()
                                .previewVoiceover(
                                  clip.voiceoverText || clip.name || '',
                                  clip.voiceSpeaker || 'ALEX · HOST',
                                  clip.voiceRate ?? 1.04,
                                  clip.voicePitch ?? 1.0,
                                  clipAsset?.path,
                                )
                            }
                            className="h-7 px-2.5 rounded-md studio-btn text-[11px] font-medium studio-text flex items-center gap-1"
                          >
                            <Volume2 className="w-3 h-3" />
                            <span>Audition</span>
                          </button>
                          <button
                            type="button"
                            data-testid="inspector-ai-tts-btn"
                            disabled={ttsGenerating || !(clip.voiceoverText || '').trim()}
                            onClick={async () => {
                              setTtsGenerating(true);
                              setTtsNotice(null);
                              const res = await useEditorStore
                                .getState()
                                .synthesizeAiSpeechLine({
                                  clipId: clip.id,
                                  text: clip.voiceoverText || clip.name || '',
                                  speaker: clip.voiceSpeaker || 'ALEX · HOST',
                                  voiceName: inferredVoice,
                                  style: clip.voiceStyle,
                                });
                              setTtsGenerating(false);
                              if (res.ok) {
                                setTtsNotice({
                                  ok: true,
                                  text: `Saved AI TTS audio (${res.voiceName}) to project assets!`,
                                });
                              } else {
                                setTtsNotice({
                                  ok: false,
                                  text: res.error ?? 'AI TTS failed.',
                                });
                              }
                            }}
                            className="flex-1 h-7 px-2.5 rounded-md btn-luminous text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-60"
                          >
                            {ttsGenerating ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Sparkles className="w-3 h-3" />
                            )}
                            <span>AI TTS</span>
                          </button>
                        </div>

                        {ttsNotice && (
                          <div
                            role="status"
                            className={`px-2 py-1.5 rounded-md border text-[10px] leading-snug space-y-1 ${
                              ttsNotice.ok
                                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            <div>{ttsNotice.text}</div>
                            {!ttsNotice.ok && (
                              <button
                                type="button"
                                onClick={() => useSettingsStore.getState().openSettingsSection('ai')}
                                className="underline font-semibold"
                              >
                                Open Settings → AI Providers
                              </button>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                          <SliderRow
                            label="Speed"
                            value={clip.voiceRate ?? 1.04}
                            min={0.75}
                            max={1.35}
                            step={0.02}
                            suffix="x"
                            accent="#fb7185"
                            onChange={(v) => updateClip(clip.id, (c) => ({ ...c, voiceRate: v }))}
                          />
                          <SliderRow
                            label="Pitch"
                            value={clip.voicePitch ?? 1.0}
                            min={0.7}
                            max={1.3}
                            step={0.02}
                            suffix=""
                            accent="#fb7185"
                            onChange={(v) => updateClip(clip.id, (c) => ({ ...c, voicePitch: v }))}
                          />
                        </div>
                      </section>
                    );
                  })()}

                {/* Audio Gain & Fades */}
                {clip.kind === 'audio' && (
                  <section className="pt-3.5 border-t studio-border space-y-2.5">
                    <span className="font-display text-xs font-semibold studio-text block">
                      Audio Gain & Fades
                    </span>
                    <SliderRow
                      label="Clip Gain"
                      value={clip.gainDb ?? 0}
                      min={-36}
                      max={12}
                      step={0.5}
                      suffix=" dB"
                      accent="#10b981"
                      onChange={(v) => updateClip(clip.id, (c) => ({ ...c, gainDb: v }))}
                    />
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                      <SliderRow
                        label="Fade In"
                        value={clip.fadeInSec ?? 0}
                        min={0}
                        max={Math.min(4, Number((clip.durationSec * 0.5).toFixed(1)))}
                        step={0.1}
                        suffix="s"
                        accent="#10b981"
                        onChange={(v) => updateClip(clip.id, (c) => ({ ...c, fadeInSec: v }))}
                      />
                      <SliderRow
                        label="Fade Out"
                        value={clip.fadeOutSec ?? 0}
                        min={0}
                        max={Math.min(4, Number((clip.durationSec * 0.5).toFixed(1)))}
                        step={0.1}
                        suffix="s"
                        accent="#10b981"
                        onChange={(v) => updateClip(clip.id, (c) => ({ ...c, fadeOutSec: v }))}
                      />
                    </div>
                  </section>
                )}

                {/* Transform Controls + Premiere/CapCut Keyframe Diamonds */}
                {clip.kind !== 'audio' && (() => {
                  const toggleKf = toggleKeyframeAtPlayhead;
                  const localTime = Math.max(
                    0,
                    Math.min(clip.durationSec, Number((currentTimeSec - clip.startSec).toFixed(2))),
                  );
                  const getKfState = (
                    prop: string,
                  ): 'none' | 'has-other' | 'at-playhead' => {
                    const list = clip.keyframes?.[prop];
                    if (!list || list.length === 0) return 'none';
                    if (list.some((k) => Math.abs(k.timeSec - localTime) < 0.08)) {
                      return 'at-playhead';
                    }
                    return 'has-other';
                  };
                  return (
                    <section className="pt-3.5 border-t studio-border space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-xs font-semibold studio-text">
                          Transform
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateClip(clip.id, (c) => ({
                              ...c,
                              transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
                            }))
                          }
                          className="text-[10px] studio-ghost px-1.5 py-0.5 rounded flex items-center gap-1"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>Reset</span>
                        </button>
                      </div>
                      <SliderRow
                        label="Position X"
                        value={clip.transform?.x ?? 0}
                        min={-720}
                        max={720}
                        step={4}
                        suffix="px"
                        keyframeState={getKfState('transform.x')}
                        keyframeTestId="kf-diamond-x"
                        onToggleKeyframe={() =>
                          toggleKf(clip.id, 'transform.x', clip.transform?.x ?? 0)
                        }
                        onChange={(v) => updateTransform({ x: v })}
                      />
                      <SliderRow
                        label="Position Y"
                        value={clip.transform?.y ?? 0}
                        min={-480}
                        max={480}
                        step={4}
                        suffix="px"
                        keyframeState={getKfState('transform.y')}
                        keyframeTestId="kf-diamond-y"
                        onToggleKeyframe={() =>
                          toggleKf(clip.id, 'transform.y', clip.transform?.y ?? 0)
                        }
                        onChange={(v) => updateTransform({ y: v })}
                      />
                      <SliderRow
                        label="Scale"
                        value={clip.transform?.scale ?? 1}
                        min={0.2}
                        max={2.5}
                        step={0.02}
                        suffix="x"
                        keyframeState={getKfState('transform.scale')}
                        keyframeTestId="kf-diamond-scale"
                        onToggleKeyframe={() =>
                          toggleKf(clip.id, 'transform.scale', clip.transform?.scale ?? 1)
                        }
                        onChange={(v) => updateTransform({ scale: v })}
                      />
                      <SliderRow
                        label="Rotation"
                        value={clip.transform?.rotationDeg ?? 0}
                        min={-180}
                        max={180}
                        step={1}
                        suffix="°"
                        keyframeState={getKfState('transform.rotationDeg')}
                        keyframeTestId="kf-diamond-rotation"
                        onToggleKeyframe={() =>
                          toggleKf(
                            clip.id,
                            'transform.rotationDeg',
                            clip.transform?.rotationDeg ?? 0,
                          )
                        }
                        onChange={(v) => updateTransform({ rotationDeg: v })}
                      />
                      <SliderRow
                        label="Opacity"
                        value={clip.transform?.opacity ?? 1}
                        min={0}
                        max={1}
                        step={0.02}
                        keyframeState={getKfState('transform.opacity')}
                        keyframeTestId="kf-diamond-opacity"
                        onToggleKeyframe={() =>
                          toggleKf(clip.id, 'transform.opacity', clip.transform?.opacity ?? 1)
                        }
                        onChange={(v) => updateTransform({ opacity: v })}
                      />
                    </section>
                  );
                })()}

                {/* Crop & Chroma Key (Green/Blue Screen) */}
                {clip.kind !== 'audio' && (
                  <section className="pt-3.5 border-t studio-border space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-xs font-semibold studio-text">
                        Crop & Chroma Key
                      </span>
                      {(clip.crop || clip.chromaKey?.enabled) && (
                        <button
                          type="button"
                          onClick={() =>
                            updateClip(clip.id, (c) => ({
                              ...c,
                              crop: undefined,
                              chromaKey: undefined,
                            }))
                          }
                          className="text-[10px] studio-ghost px-1.5 py-0.5 rounded"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                      <SliderRow
                        label="Crop Top"
                        value={clip.crop?.top ?? 0}
                        min={0}
                        max={45}
                        step={1}
                        suffix="%"
                        onChange={(v) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            crop: {
                              top: v,
                              right: c.crop?.right ?? 0,
                              bottom: c.crop?.bottom ?? 0,
                              left: c.crop?.left ?? 0,
                              radius: c.crop?.radius ?? 0,
                            },
                          }))
                        }
                      />
                      <SliderRow
                        label="Crop Bottom"
                        value={clip.crop?.bottom ?? 0}
                        min={0}
                        max={45}
                        step={1}
                        suffix="%"
                        onChange={(v) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            crop: {
                              top: c.crop?.top ?? 0,
                              right: c.crop?.right ?? 0,
                              bottom: v,
                              left: c.crop?.left ?? 0,
                              radius: c.crop?.radius ?? 0,
                            },
                          }))
                        }
                      />
                      <SliderRow
                        label="Crop Left"
                        value={clip.crop?.left ?? 0}
                        min={0}
                        max={45}
                        step={1}
                        suffix="%"
                        onChange={(v) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            crop: {
                              top: c.crop?.top ?? 0,
                              right: c.crop?.right ?? 0,
                              bottom: c.crop?.bottom ?? 0,
                              left: v,
                              radius: c.crop?.radius ?? 0,
                            },
                          }))
                        }
                      />
                      <SliderRow
                        label="Crop Right"
                        value={clip.crop?.right ?? 0}
                        min={0}
                        max={45}
                        step={1}
                        suffix="%"
                        onChange={(v) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            crop: {
                              top: c.crop?.top ?? 0,
                              right: v,
                              bottom: c.crop?.bottom ?? 0,
                              left: c.crop?.left ?? 0,
                              radius: c.crop?.radius ?? 0,
                            },
                          }))
                        }
                      />
                    </div>

                    <SliderRow
                      label="Corner Radius"
                      value={clip.crop?.radius ?? 0}
                      min={0}
                      max={50}
                      step={1}
                      suffix="%"
                      onChange={(v) =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          crop: {
                            top: c.crop?.top ?? 0,
                            right: c.crop?.right ?? 0,
                            bottom: c.crop?.bottom ?? 0,
                            left: c.crop?.left ?? 0,
                            radius: v,
                          },
                        }))
                      }
                    />

                    {(clip.kind === 'shader' || clip.kind === 'video') && (
                      <div className="pt-1.5 space-y-2 border-t studio-border">
                        <div className="flex items-center justify-between">
                          <label className="flex items-center gap-2 text-[11px] studio-text-secondary cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(clip.chromaKey?.enabled)}
                              onChange={(e) =>
                                updateClip(clip.id, (c) => ({
                                  ...c,
                                  chromaKey: {
                                    enabled: e.target.checked,
                                    colorHex: c.chromaKey?.colorHex ?? '#00d048',
                                    similarity: c.chromaKey?.similarity ?? 0.35,
                                  },
                                }))
                              }
                              style={{ accentColor: 'var(--studio-accent)' }}
                            />
                            <span>Chroma Key Screen</span>
                          </label>
                          <div className="flex items-center gap-1.5 px-1.5 py-0.5 rounded glass-well">
                            <input
                              aria-label="Chroma Key Color"
                              type="color"
                              value={clip.chromaKey?.colorHex ?? '#00d048'}
                              onChange={(e) =>
                                updateClip(clip.id, (c) => ({
                                  ...c,
                                  chromaKey: {
                                    enabled: c.chromaKey?.enabled ?? true,
                                    colorHex: e.target.value,
                                    similarity: c.chromaKey?.similarity ?? 0.35,
                                  },
                                }))
                              }
                              className="w-3.5 h-3.5 bg-transparent border-0 cursor-pointer"
                            />
                            <span className="text-[10px] font-mono studio-text-muted">
                              {clip.chromaKey?.colorHex ?? '#00d048'}
                            </span>
                          </div>
                        </div>

                        {clip.chromaKey?.enabled && (
                          <SliderRow
                            label="Key Similarity"
                            value={clip.chromaKey.similarity}
                            min={0.05}
                            max={0.85}
                            step={0.02}
                            accent="#10b981"
                            onChange={(v) =>
                              updateClip(clip.id, (c) => ({
                                ...c,
                                chromaKey: {
                                  enabled: true,
                                  colorHex: c.chromaKey?.colorHex ?? '#00d048',
                                  similarity: v,
                                },
                              }))
                            }
                          />
                        )}
                      </div>
                    )}
                  </section>
                )}

                {/* Cross-Scene Bridge Transition */}
                {clip.kind === 'shader' && (
                  <section className="pt-3.5 border-t studio-border space-y-2.5">
                    <span className="font-display text-xs font-semibold studio-text block">
                      Bridge Transition
                    </span>
                    <select
                      aria-label="Transition Out Type"
                      value={clip.transitionOut?.type ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setClipTransition(
                          clip.id,
                          val ? (val as TransitionType) : null,
                          clip.transitionOut?.durationSec ?? 0.8,
                        );
                      }}
                      className="w-full h-7 px-2 rounded-md glass-well text-xs studio-text focus:outline-none"
                    >
                      <option value="">Hard Cut (No Bridge)</option>
                      {TRANSITION_PRESETS.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.name}
                        </option>
                      ))}
                    </select>
                    {clip.transitionOut && (
                      <SliderRow
                        label="Bridge Duration"
                        value={clip.transitionOut.durationSec}
                        min={0.2}
                        max={2.0}
                        step={0.05}
                        suffix="s"
                        onChange={(v) => setClipTransition(clip.id, clip.transitionOut!.type, v)}
                      />
                    )}
                  </section>
                )}

                {/* Clip Effects Stack */}
                {clip.kind !== 'audio' && (
                  <section className="pt-3.5 border-t studio-border space-y-2.5">
                    <span className="font-display text-xs font-semibold studio-text block">
                      Effects
                    </span>
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Add VFX effect"
                        value={newEffectType}
                        onChange={(e) => setNewEffectType(e.target.value as ClipEffect['type'])}
                        className="flex-1 h-7 px-2 rounded-md glass-well text-xs studio-text focus:outline-none"
                      >
                        {EFFECT_CATALOG.map((ef) => (
                          <option key={ef.type} value={ef.type}>
                            {ef.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const meta = EFFECT_CATALOG.find((e) => e.type === newEffectType);
                          addEffectToClip(clip.id, {
                            type: newEffectType,
                            intensity: meta?.defaultIntensity ?? 0.5,
                            enabled: true,
                          });
                        }}
                        aria-label="Add selected VFX effect"
                        className="px-2 h-7 rounded-md btn-luminous flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {(clip.effects ?? []).length > 0 && (
                      <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06] border-t studio-border">
                        {(clip.effects ?? []).map((ef, idx) => (
                          <div key={`${ef.type}-${idx}`} className="py-2 space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={ef.enabled}
                                  onChange={() => toggleClipEffect(clip.id, idx)}
                                  style={{ accentColor: 'var(--studio-accent)' }}
                                />
                                <span className="font-sans text-[11px] font-medium studio-text">
                                  {formatEffectDisplayName(ef.type)}
                                </span>
                              </label>
                              <button
                                type="button"
                                onClick={() => removeClipEffect(clip.id, idx)}
                                aria-label={`Remove ${ef.type}`}
                                className="studio-text-muted hover:text-rose-500 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <input
                              aria-label={`${ef.type} intensity`}
                              type="range"
                              min={0}
                              max={ef.type === 'dual_kawase_blur' ? 8 : 2}
                              step={0.05}
                              value={ef.intensity}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                updateClip(clip.id, (c) => {
                                  const nextFx = [...(c.effects ?? [])];
                                  if (nextFx[idx]) {
                                    nextFx[idx] = { ...nextFx[idx], intensity: val };
                                  }
                                  return { ...c, effects: nextFx };
                                });
                              }}
                              className="w-full"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </>
        )}

        {tab === 'curves' && (
          <>
            {!clip ? (
              <div className="text-xs studio-text-muted text-center py-12 px-4">
                Select a visual or 3D clip to edit keyframe curves and optical speed ramps.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg glass-well border studio-border">
                  <button
                    type="button"
                    data-testid="curves-mode-motion"
                    onClick={() => setCurveMode('motion')}
                    className={`h-7 rounded-md text-[11px] font-medium border transition-all ${
                      curveMode === 'motion'
                        ? 'studio-accent-active'
                        : 'border-transparent studio-ghost'
                    }`}
                  >
                    Motion Curves
                  </button>
                  <button
                    type="button"
                    data-testid="curves-mode-speed"
                    onClick={() => setCurveMode('speed')}
                    className={`h-7 rounded-md text-[11px] font-medium border transition-all flex items-center justify-center gap-1 ${
                      curveMode === 'speed'
                        ? 'studio-accent-active'
                        : 'border-transparent studio-ghost'
                    }`}
                  >
                    <Zap className="w-3 h-3" />
                    <span>Speed Ramp</span>
                    {summarizeSpeedRamp(clip.speedRamp, clip.speed ?? 1).active && (
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: 'var(--studio-accent)' }}
                      />
                    )}
                  </button>
                </div>

                {curveMode === 'motion' ? (
                  <KeyframeCurveEditor clip={clip} />
                ) : (
                  <SpeedRampEditor clip={clip} />
                )}
              </div>
            )}
          </>
        )}

        {tab === 'color' && (
          <div className="space-y-4">
            {/* Live Broadcast Video Scopes (RGB Parade / Waveform / Vectorscope / Histogram) */}
            <VideoScopesPanel />

            {/* One-Click Cinema Color Looks Gallery */}
            <div className="space-y-2 pt-2 border-t studio-border">
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-display text-xs font-semibold studio-text whitespace-nowrap">
                  Color Looks
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    data-testid="color-tab-eyedropper-btn"
                    onClick={() => window.dispatchEvent(new CustomEvent('staredit:toggle-eyedropper'))}
                    title="Pick a neutral pixel on the Cinema Monitor for Auto White Balance"
                    className="h-6 text-[10.5px] studio-btn px-2 rounded flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Pipette className="w-3 h-3 studio-accent-text shrink-0" />
                    <span>WB Pick</span>
                  </button>
                  <button
                    type="button"
                    data-testid="reset-master-grade-btn"
                    onClick={() => updateMasterGrade(buildResetColorGrade())}
                    className="h-6 text-[10.5px] studio-ghost px-1.5 rounded flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3 shrink-0" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5" data-testid="cinema-color-looks-grid">
                {CINEMA_COLOR_LOOKS.map((look) => {
                  const isLookActive =
                    project.masterGrade.lutAssetId === look.grade.lutAssetId &&
                    Math.abs(project.masterGrade.contrast - look.grade.contrast) < 0.005 &&
                    Math.abs(project.masterGrade.saturation - look.grade.saturation) < 0.005;
                  return (
                    <button
                      key={look.id}
                      type="button"
                      data-testid={`color-look-${look.id}`}
                      onClick={() => updateMasterGrade(look.grade)}
                      title={`${look.name} — ${look.tagline}`}
                      className={`text-left rounded-lg overflow-hidden border transition-all group ${
                        isLookActive
                          ? 'studio-accent-active ring-1 ring-[var(--studio-accent)]'
                          : 'glass-well studio-border hover:border-[var(--studio-accent)]/50'
                      }`}
                    >
                      <div
                        className="h-4 w-full relative"
                        style={{ background: look.swatchGradient }}
                      >
                        <span
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full border border-white/60 shadow-sm"
                          style={{ backgroundColor: look.accentHex }}
                        />
                      </div>
                      <div className="px-2 py-1.5">
                        <div className="text-[11px] font-semibold studio-text leading-tight truncate">
                          {look.name}
                        </div>
                        <div className="text-[9.5px] studio-text-muted leading-tight truncate mt-0.5">
                          {look.tagline}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Reference Stills Gallery & Cross-Scene Shot-Match Wipe */}
            <ReferenceStillsPanel />

            {/* Interactive RGB & Luma Tone Curves Studio */}
            <ToneCurvesEditor />

            <div className="flex items-center justify-between pt-2 border-t studio-border">
              <span className="font-display text-xs font-semibold studio-text">
                Primary Color Grade
              </span>
              <span className="text-[10px] font-mono studio-text-muted">Lift · Gamma · Gain</span>
            </div>

            {/* Interactive Lift / Gamma / Gain Visual Color Wheels */}
            <div className="flex flex-col items-center gap-3.5 py-3.5 px-3 rounded-lg glass-well">
              <InteractiveColorWheel
                title="lift"
                value={project.masterGrade.lift}
                onChange={(next) => updateMasterGrade({ lift: next })}
              />
              <div className="flex items-center justify-center gap-6 w-full">
                <InteractiveColorWheel
                  title="gamma"
                  value={project.masterGrade.gamma}
                  onChange={(next) => updateMasterGrade({ gamma: next })}
                />
                <InteractiveColorWheel
                  title="gain"
                  value={project.masterGrade.gain}
                  onChange={(next) => updateMasterGrade({ gain: next })}
                />
              </div>
            </div>

            {/* 3D LUT Selector (Built-in Cinema .cube LUTs + Uploaded Project .cube Assets) */}
            <div className="space-y-1">
              <label htmlFor="lut-select" className="block text-[11px] studio-text-muted">
                3D LUT (.cube Trilinear)
              </label>
              <select
                id="lut-select"
                value={project.masterGrade.lutAssetId ?? ''}
                onChange={(e) =>
                  updateMasterGrade({ lutAssetId: e.target.value ? e.target.value : null })
                }
                className="w-full h-7 px-2 rounded-md glass-well text-xs studio-text focus:outline-none"
              >
                <option value="">None (Neutral Rec.709)</option>
                <optgroup label="Built-in Cinema 3D LUTs">
                  {BUILTIN_LUTS.map((lut) => (
                    <option key={lut.id} value={lut.id}>
                      {lut.name}
                    </option>
                  ))}
                </optgroup>
                {lutAssets.length > 0 && (
                  <optgroup label="Project .cube LUT Assets">
                    {lutAssets.map((lut) => (
                      <option key={lut.id} value={lut.id}>
                        {lut.name ?? lut.id}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            {/* Master Primary Sliders */}
            <div className="space-y-3 pt-1">
              <SliderRow
                label="Exposure"
                value={project.masterGrade.exposure}
                min={-1.5}
                max={1.5}
                step={0.05}
                suffix=" EV"
                onChange={(v) => updateMasterGrade({ exposure: v })}
              />
              <SliderRow
                label="Contrast"
                value={project.masterGrade.contrast}
                min={0.6}
                max={1.6}
                step={0.02}
                onChange={(v) => updateMasterGrade({ contrast: v })}
              />
              <SliderRow
                label="Saturation"
                value={project.masterGrade.saturation}
                min={0}
                max={1.9}
                step={0.02}
                onChange={(v) => updateMasterGrade({ saturation: v })}
              />
              <SliderRow
                label="Vignette"
                value={project.masterGrade.vignette}
                min={0}
                max={0.85}
                step={0.02}
                onChange={(v) => updateMasterGrade({ vignette: v })}
              />
            </div>

            {/* Fine RGB Channel Trim */}
            <div className="pt-3 border-t studio-border space-y-3">
              <span className="font-display text-xs font-semibold studio-text block">
                Fine RGB Balance
              </span>
              {(['lift', 'gamma', 'gain'] as const).map((wheel) => {
                const vals = project.masterGrade[wheel];
                return (
                  <div key={wheel} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="studio-text-muted capitalize">{wheel}</span>
                      <span className="text-[10px] font-mono tabular-nums studio-text-muted">
                        {vals.r.toFixed(2)} / {vals.g.toFixed(2)} / {vals.b.toFixed(2)}
                      </span>
                    </div>
                    {(['r', 'g', 'b'] as const).map((ch) => (
                      <div key={ch} className="flex items-center gap-2">
                        <span
                          className={`w-3 text-[10px] font-mono uppercase ${
                            ch === 'r'
                              ? 'text-rose-500'
                              : ch === 'g'
                                ? 'text-emerald-500'
                                : 'text-sky-500'
                          }`}
                        >
                          {ch}
                        </span>
                        <input
                          aria-label={`${wheel} ${ch.toUpperCase()}`}
                          type="range"
                          min={-0.5}
                          max={0.5}
                          step={0.02}
                          value={vals[ch]}
                          onChange={(e) =>
                            updateMasterGrade({
                              [wheel]: { ...vals, [ch]: Number(e.target.value) },
                            })
                          }
                          className="flex-1"
                        />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'audio' && <AudioMixerPanel />}
      </div>
    </aside>
  );
};
