import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import type { Clip, EasingSpec, KeyframePoint } from '../schema/projectSchema';
import { evaluateKeyframes } from '../engine/keyframes';
import { useEditorStore } from '../store/editorStore';
import {
  MOTION_CURVE_PRESETS,
  applyMotionPresetToKeyframes,
  clearPropertyKeyframes,
  type MotionPresetId,
} from '../utils/motionPresets';
import {
  applyEasingToAllKeyframes,
  insertKeyframeAtGraphPos,
  moveKeyframePoint,
  reversePropertyKeyframes,
  updateKeyframeEasing,
} from '../utils/keyframeGraphOps';

interface KeyframeCurveEditorProps {
  clip: Clip;
}

const KEYFRAME_PROPERTIES = [
  { id: 'transform.scale', label: 'Scale', min: 0.2, max: 2.0, step: 0.02, defaultVal: 1.0 },
  { id: 'transform.opacity', label: 'Opacity', min: 0.0, max: 1.0, step: 0.05, defaultVal: 1.0 },
  { id: 'transform.x', label: 'Position X', min: -500, max: 500, step: 10, defaultVal: 0 },
  { id: 'transform.y', label: 'Position Y', min: -300, max: 300, step: 10, defaultVal: 0 },
  { id: 'transform.rotationDeg', label: 'Rotation', min: -90, max: 90, step: 1, defaultVal: 0 },
];

const EASING_OPTIONS: Array<{ value: EasingSpec; label: string }> = [
  { value: 'linear', label: 'Linear' },
  { value: 'expo_out', label: 'Expo Out' },
  { value: 'cubic_in_out', label: 'Cubic In-Out' },
  { value: 'spring(240, 18)', label: 'Spring (Snappy)' },
  { value: 'spring(150, 14)', label: 'Spring (Bouncy)' },
];

export const KeyframeCurveEditor: React.FC<KeyframeCurveEditorProps> = ({ clip }) => {
  const [property, setProperty] = useState(KEYFRAME_PROPERTIES[0].id);
  const [newValue, setNewValue] = useState(1.05);
  const [newEasing, setNewEasing] = useState<EasingSpec>('expo_out');
  const [lastPresetId, setLastPresetId] = useState<MotionPresetId | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragMovedRef = useRef(false);

  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const setKeyframe = useEditorStore((s) => s.setKeyframe);
  const removeKeyframe = useEditorStore((s) => s.removeKeyframe);
  const updateClip = useEditorStore((s) => s.updateClip);

  const meta = KEYFRAME_PROPERTIES.find((p) => p.id === property) ?? KEYFRAME_PROPERTIES[0];
  const points = useMemo(() => clip.keyframes?.[property] ?? [], [clip.keyframes, property]);
  const localTimeSec = Math.max(0, Math.min(clip.durationSec, currentTimeSec - clip.startSec));

  const safeSelectedIdx =
    selectedIdx !== null && selectedIdx >= 0 && selectedIdx < points.length ? selectedIdx : null;
  const selectedPoint = safeSelectedIdx !== null ? points[safeSelectedIdx] : null;

  const svgW = 264;
  const svgH = 136;
  const padLeft = 36;
  const padRight = 12;
  const padY = 14;
  const plotW = svgW - padLeft - padRight;
  const plotH = svgH - padY * 2;

  const valToY = (v: number) => {
    const norm = (v - meta.min) / Math.max(1e-4, meta.max - meta.min);
    return padY + plotH * (1 - Math.max(0, Math.min(1, norm)));
  };
  const timeToX = (t: number) =>
    padLeft + (Math.max(0, Math.min(clip.durationSec, t)) / Math.max(0.1, clip.durationSec)) * plotW;

  const clientToGraph = (clientX: number, clientY: number): { timeSec: number; value: number } | null => {
    const el = svgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const svgX = ((clientX - rect.left) / rect.width) * svgW;
    const svgY = ((clientY - rect.top) / rect.height) * svgH;
    const normT = Math.max(0, Math.min(1, (svgX - padLeft) / plotW));
    const normV = Math.max(0, Math.min(1, 1 - (svgY - padY) / plotH));
    return {
      timeSec: normT * clip.durationSec,
      value: meta.min + normV * (meta.max - meta.min),
    };
  };

  const commitPropertyPoints = (nextPoints: KeyframePoint[]) => {
    updateClip(clip.id, (c) => ({
      ...c,
      keyframes: {
        ...(c.keyframes ?? {}),
        [property]: nextPoints,
      },
    }));
  };

  const handleApplyPreset = (presetId: MotionPresetId) => {
    const applied = applyMotionPresetToKeyframes(clip.keyframes, presetId, clip.durationSec);
    updateClip(clip.id, (c) => ({
      ...c,
      keyframes: applied.keyframes,
    }));
    setProperty(applied.primaryProperty);
    setLastPresetId(presetId);
    setSelectedIdx(0);
    const nextMeta = KEYFRAME_PROPERTIES.find((p) => p.id === applied.primaryProperty);
    if (nextMeta) setNewValue(nextMeta.defaultVal);
  };

  const handleClearProperty = () => {
    updateClip(clip.id, (c) => ({
      ...c,
      keyframes: clearPropertyKeyframes(c.keyframes, property),
    }));
    setLastPresetId(null);
    setSelectedIdx(null);
  };

  const handleReverseKeyframes = () => {
    if (points.length < 2) return;
    const reversed = reversePropertyKeyframes(points, clip.durationSec);
    commitPropertyPoints(reversed);
    setLastPresetId(null);
    setSelectedIdx(0);
  };

  const handleApplyEasingAll = () => {
    if (points.length === 0) return;
    const targetEasing = selectedPoint?.easing ?? newEasing;
    commitPropertyPoints(applyEasingToAllKeyframes(points, targetEasing));
  };

  const handleGraphClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (dragMovedRef.current) {
      dragMovedRef.current = false;
      return;
    }
    const pos = clientToGraph(e.clientX, e.clientY);
    if (!pos) return;
    setCurrentTimeSec(Number((clip.startSec + pos.timeSec).toFixed(2)));
  };

  const handleGraphDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const pos = clientToGraph(e.clientX, e.clientY);
    if (!pos) return;
    const res = insertKeyframeAtGraphPos(points, pos.timeSec, pos.value, newEasing, {
      durationSec: clip.durationSec,
      min: meta.min,
      max: meta.max,
      step: meta.step,
    });
    commitPropertyPoints(res.points);
    setSelectedIdx(res.activeIndex);
    setLastPresetId(null);
    const pt = res.points[res.activeIndex];
    if (pt) {
      setNewValue(pt.value);
      setCurrentTimeSec(Number((clip.startSec + pt.timeSec).toFixed(2)));
    }
  };

  const handleDiamondPointerDown = (e: React.PointerEvent<SVGRectElement>, idx: number) => {
    e.stopPropagation();
    e.preventDefault();
    dragMovedRef.current = false;
    setSelectedIdx(idx);
    setDraggingIdx(idx);
    const pt = points[idx];
    if (pt) {
      setNewValue(pt.value);
      setNewEasing(pt.easing);
      setCurrentTimeSec(Number((clip.startSec + pt.timeSec).toFixed(2)));
    }
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdx === null) return;
    const pos = clientToGraph(e.clientX, e.clientY);
    if (!pos) return;
    dragMovedRef.current = true;
    const res = moveKeyframePoint(points, draggingIdx, pos.timeSec, pos.value, {
      durationSec: clip.durationSec,
      min: meta.min,
      max: meta.max,
      step: meta.step,
    });
    commitPropertyPoints(res.points);
    setDraggingIdx(res.activeIndex);
    setSelectedIdx(res.activeIndex);
    setLastPresetId(null);
    const activePt = res.points[res.activeIndex];
    if (activePt) {
      setNewValue(activePt.value);
      setCurrentTimeSec(Number((clip.startSec + activePt.timeSec).toFixed(2)));
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdx === null) return;
    setDraggingIdx(null);
    try {
      svgRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const samples: string[] = [];
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * clip.durationSec;
    const v = evaluateKeyframes(points, t, meta.defaultVal);
    samples.push(`${i === 0 ? 'M' : 'L'} ${timeToX(t).toFixed(1)} ${valToY(v).toFixed(1)}`);
  }
  const linePath = samples.join(' ');
  const areaPath = `${linePath} L ${timeToX(clip.durationSec).toFixed(1)} ${(svgH - padY).toFixed(1)} L ${timeToX(0).toFixed(1)} ${(svgH - padY).toFixed(1)} Z`;

  const formatTick = (v: number) => (meta.step < 1 ? v.toFixed(1) : `${Math.round(v)}`);
  const midVal = (meta.min + meta.max) / 2;

  return (
    <div className="space-y-3.5" data-testid="keyframe-curve-editor">
      {/* One-Click Cinema Motion Presets */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-display font-semibold studio-text">
            <Sparkles className="w-3 h-3 studio-accent-text" />
            <span>Motion Presets</span>
          </div>
          <div className="flex items-center gap-2">
            {points.length >= 2 && (
              <button
                type="button"
                data-testid="reverse-keyframes-btn"
                onClick={handleReverseKeyframes}
                className="text-[10px] studio-text-muted hover:studio-text transition-colors flex items-center gap-1"
                title="Mirror keyframe timing across clip duration"
              >
                <ArrowLeftRight className="w-2.5 h-2.5" />
                <span>Reverse</span>
              </button>
            )}
            {points.length > 0 && (
              <button
                type="button"
                data-testid="clear-property-keyframes"
                onClick={handleClearProperty}
                className="text-[10px] studio-text-muted hover:text-rose-500 transition-colors flex items-center gap-1"
                title={`Clear all ${meta.label} keyframes`}
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1" data-testid="motion-presets-grid">
          {MOTION_CURVE_PRESETS.map((preset) => {
            const active = lastPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`motion-preset-${preset.id}`}
                onClick={() => handleApplyPreset(preset.id)}
                title={preset.description}
                className={`h-6 px-1.5 rounded-md text-[10px] font-medium border transition-all truncate ${
                  active
                    ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text'
                    : 'glass-well studio-border studio-text-secondary hover:studio-text'
                }`}
              >
                {preset.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <label htmlFor="kf-prop-select" className="font-display text-xs font-semibold studio-text">
          Animated Property
        </label>
        <select
          id="kf-prop-select"
          value={property}
          onChange={(e) => {
            const nextProp = e.target.value;
            setProperty(nextProp);
            setSelectedIdx(null);
            const nextMeta = KEYFRAME_PROPERTIES.find((p) => p.id === nextProp);
            if (nextMeta) setNewValue(nextMeta.defaultVal);
          }}
          className="h-7 glass-well rounded-md px-2 text-xs studio-text focus:outline-none"
        >
          {KEYFRAME_PROPERTIES.map((p) => {
            const count = clip.keyframes?.[p.id]?.length ?? 0;
            return (
              <option key={p.id} value={p.id}>
                {count > 0 ? `${p.label} (${count})` : p.label}
              </option>
            );
          })}
        </select>
      </div>

      {/* Interactive 2D Direct-Manipulation Spline Graph */}
      <div className="rounded-lg glass-well p-1.5 border studio-border space-y-1">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgW} ${svgH}`}
          onClick={handleGraphClick}
          onDoubleClick={handleGraphDoubleClick}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={handleSvgPointerUp}
          data-testid="keyframe-curve-svg"
          className="w-full h-32 block cursor-crosshair select-none touch-none"
        >
          <title>Drag diamonds in 2D to retime/adjust · Double-click to insert keyframe</title>
          <defs>
            <linearGradient id="curve-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--studio-accent)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--studio-accent)" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal grid lines + Y-axis labels */}
          {[
            { r: 0, label: formatTick(meta.max) },
            { r: 0.5, label: formatTick(midVal) },
            { r: 1, label: formatTick(meta.min) },
          ].map((tick) => {
            const y = padY + plotH * tick.r;
            return (
              <g key={tick.r}>
                <line
                  x1={padLeft}
                  x2={svgW - padRight}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity="0.12"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 10}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="7.5"
                  fontFamily="JetBrains Mono, monospace"
                  fill="var(--studio-text-muted)"
                >
                  {tick.label}
                </text>
              </g>
            );
          })}

          <path d={areaPath} fill="url(#curve-area)" />
          <line
            x1={timeToX(localTimeSec)}
            x2={timeToX(localTimeSec)}
            y1={padY}
            y2={svgH - padY}
            stroke="#f43f5e"
            strokeWidth="1.2"
            strokeDasharray="3 2"
          />
          <path d={linePath} fill="none" stroke="var(--studio-accent)" strokeWidth="2.2" strokeLinecap="round" />

          {points.map((pt, idx) => {
            const cx = timeToX(pt.timeSec);
            const cy = valToY(pt.value);
            const isSelected = safeSelectedIdx === idx;
            const isDragging = draggingIdx === idx;
            return (
              <g key={`${pt.timeSec}-${idx}`}>
                {isSelected && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isDragging ? 9 : 7}
                    fill="var(--studio-accent)"
                    fillOpacity="0.22"
                  />
                )}
                <rect
                  data-testid={`keyframe-node-${idx}`}
                  x={cx - 4.5}
                  y={cy - 4.5}
                  width="9"
                  height="9"
                  transform={`rotate(45 ${cx} ${cy})`}
                  fill={isSelected ? 'var(--studio-accent)' : 'var(--studio-panel-bg)'}
                  stroke={isSelected ? '#ffffff' : 'var(--studio-accent)'}
                  strokeWidth="1.8"
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => handleDiamondPointerDown(e, idx)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedIdx(idx);
                    setCurrentTimeSec(Number((clip.startSec + pt.timeSec).toFixed(2)));
                  }}
                />
              </g>
            );
          })}
        </svg>

        <div className="flex items-center justify-between px-1 text-[9.5px] font-mono tabular-nums studio-text-muted">
          <span className="truncate">
            {selectedPoint
              ? `Node #${(safeSelectedIdx ?? 0) + 1}: ${selectedPoint.timeSec.toFixed(2)}s · ${selectedPoint.value.toFixed(2)}`
              : 'Drag nodes 2D · Dbl-click to add'}
          </span>
          <span className="shrink-0 whitespace-nowrap">{points.length} kf</span>
        </div>
      </div>

      {/* Inline Selected Keyframe Easing Bar */}
      {selectedPoint && safeSelectedIdx !== null && (
        <div
          data-testid="selected-keyframe-bar"
          className="px-2 py-1.5 rounded-md glass-well border studio-border flex items-center justify-between gap-1.5"
        >
          <span className="text-[10px] font-mono studio-accent-text shrink-0 whitespace-nowrap">
            @{selectedPoint.timeSec.toFixed(2)}s
          </span>
          <select
            aria-label="Selected keyframe easing"
            data-testid="selected-keyframe-easing"
            value={selectedPoint.easing}
            onChange={(e) => {
              const nextEase = e.target.value as EasingSpec;
              commitPropertyPoints(updateKeyframeEasing(points, safeSelectedIdx, nextEase));
              setNewEasing(nextEase);
            }}
            className="flex-1 min-w-0 h-6 glass-well rounded px-1.5 text-[10.5px] studio-text focus:outline-none"
          >
            {EASING_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {points.length >= 2 && (
            <button
              type="button"
              data-testid="apply-easing-all-btn"
              onClick={handleApplyEasingAll}
              title="Apply this easing to all keyframes on this property"
              className="h-6 px-1.5 rounded studio-btn text-[9.5px] font-medium whitespace-nowrap shrink-0"
            >
              All
            </button>
          )}
        </div>
      )}

      {/* Add Keyframe Control */}
      <div className="space-y-2 pt-0.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="studio-text-muted">Local Playhead</span>
          <span className="font-mono tabular-nums studio-accent-text">{localTimeSec.toFixed(2)}s</span>
        </div>

        <div className="flex items-center gap-2">
          <input
            aria-label="Keyframe value"
            type="number"
            step={meta.step}
            min={meta.min}
            max={meta.max}
            value={newValue}
            onChange={(e) => setNewValue(Number(e.target.value))}
            className="w-20 h-7 glass-well rounded-md px-2 text-xs font-mono studio-text focus:outline-none"
          />
          <select
            aria-label="Keyframe easing"
            value={newEasing}
            onChange={(e) => setNewEasing(e.target.value as EasingSpec)}
            className="flex-1 h-7 glass-well rounded-md px-2 text-xs studio-text focus:outline-none"
          >
            {EASING_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() =>
            setKeyframe(clip.id, property, {
              timeSec: Number(localTimeSec.toFixed(2)),
              value: newValue,
              easing: newEasing,
            })
          }
          className="w-full py-1.5 rounded-md btn-luminous text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Set Keyframe at {localTimeSec.toFixed(2)}s</span>
        </button>
      </div>

      {/* Clickable Keyframe List */}
      <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06] border-t studio-border" data-testid="keyframe-list">
        {points.length === 0 ? (
          <div className="text-[11px] studio-text-muted text-center py-4">
            No keyframes on {meta.label}. Double-click the graph or pick a preset above.
          </div>
        ) : (
          points.map((pt, idx) => {
            const isSelected = safeSelectedIdx === idx;
            return (
              <div
                key={`${pt.timeSec}-${idx}`}
                className={`flex items-center justify-between py-1.5 text-[11px] font-mono tabular-nums rounded px-0.5 ${
                  isSelected ? 'bg-[var(--studio-accent)]/10' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIdx(idx);
                    setNewValue(pt.value);
                    setNewEasing(pt.easing);
                    setCurrentTimeSec(Number((clip.startSec + pt.timeSec).toFixed(2)));
                  }}
                  title={`Select & jump playhead to ${pt.timeSec.toFixed(2)}s`}
                  className="flex items-center gap-3 flex-1 text-left rounded px-1 py-0.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <span className="studio-accent-text">{pt.timeSec.toFixed(2)}s</span>
                  <span className="studio-text">{pt.value.toFixed(2)}</span>
                  <span className="studio-text-muted truncate max-w-[90px]">{pt.easing}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    removeKeyframe(clip.id, property, idx);
                    if (safeSelectedIdx === idx) setSelectedIdx(null);
                  }}
                  aria-label={`Remove keyframe at ${pt.timeSec}s`}
                  className="p-1 studio-text-muted hover:text-rose-500 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
