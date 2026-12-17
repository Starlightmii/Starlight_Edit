import React, { useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import type { ToneCurvePoint, ToneCurves } from '../schema/projectSchema';
import {
  TONE_CURVE_PRESETS,
  addToneCurvePoint,
  evaluateToneCurve,
  isCurveLinear,
  normalizeToneCurvePoints,
  removeToneCurvePoint,
  updateToneCurvePoint,
  type ToneCurveChannel,
} from '../utils/toneCurves';

const SVG_W = 240;
const SVG_H = 152;
const PAD = 12;
const INNER_W = SVG_W - PAD * 2;
const INNER_H = SVG_H - PAD * 2;

const CHANNELS: Array<{
  id: ToneCurveChannel;
  label: string;
  stroke: string;
  dotClass: string;
}> = [
  { id: 'master', label: 'Luma', stroke: '#f8fafc', dotClass: 'bg-[var(--studio-text)]' },
  { id: 'r', label: 'R', stroke: '#fb7185', dotClass: 'bg-rose-400' },
  { id: 'g', label: 'G', stroke: '#34d399', dotClass: 'bg-emerald-400' },
  { id: 'b', label: 'B', stroke: '#38bdf8', dotClass: 'bg-sky-400' },
];

function toSvgX(normX: number): number {
  return PAD + normX * INNER_W;
}

function toSvgY(normY: number): number {
  return PAD + (1 - normY) * INNER_H;
}

function buildSplineSvgPath(points?: ToneCurvePoint[]): string {
  const samples = 48;
  const parts: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const x = i / samples;
    const y = evaluateToneCurve(points, x);
    parts.push(`${i === 0 ? 'M' : 'L'} ${toSvgX(x).toFixed(1)} ${toSvgY(y).toFixed(1)}`);
  }
  return parts.join(' ');
}

function curvesRoughlyMatch(a: ToneCurves | undefined, b: ToneCurves): boolean {
  const keys: ToneCurveChannel[] = ['master', 'r', 'g', 'b'];
  for (const k of keys) {
    const ptsA = normalizeToneCurvePoints(a?.[k]);
    const ptsB = normalizeToneCurvePoints(b[k]);
    if (ptsA.length !== ptsB.length) return false;
    for (let i = 0; i < ptsA.length; i++) {
      if (Math.abs(ptsA[i].x - ptsB[i].x) > 0.015 || Math.abs(ptsA[i].y - ptsB[i].y) > 0.015) {
        return false;
      }
    }
  }
  return true;
}

export const ToneCurvesEditor: React.FC = () => {
  const curves = useEditorStore((s) => s.project.masterGrade.curves);
  const updateMasterGrade = useEditorStore((s) => s.updateMasterGrade);

  const [channel, setChannel] = useState<ToneCurveChannel>('master');
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const activePoints = useMemo(() => normalizeToneCurvePoints(curves?.[channel]), [curves, channel]);
  const activeMeta = CHANNELS.find((c) => c.id === channel)!;

  const commitChannelPoints = (nextPoints: ToneCurvePoint[]) => {
    const nextCurves: ToneCurves = {
      ...(curves ?? {}),
      [channel]: isCurveLinear(nextPoints) ? undefined : nextPoints,
    };
    const hasAny =
      !isCurveLinear(nextCurves.master) ||
      !isCurveLinear(nextCurves.r) ||
      !isCurveLinear(nextCurves.g) ||
      !isCurveLinear(nextCurves.b);
    updateMasterGrade({ curves: hasAny ? nextCurves : undefined });
  };

  const clientToNorm = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const svgX = ((clientX - rect.left) / rect.width) * SVG_W;
    const svgY = ((clientY - rect.top) / rect.height) * SVG_H;
    const x = Math.max(0, Math.min(1, (svgX - PAD) / INNER_W));
    const y = Math.max(0, Math.min(1, 1 - (svgY - PAD) / INNER_H));
    return { x, y };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    // Only add a node when clicking the canvas background directly (nodes stop propagation)
    const pt = clientToNorm(e.clientX, e.clientY);
    if (!pt) return;
    const { points: nextPoints, insertedIndex } = addToneCurvePoint(activePoints, pt.x, pt.y);
    commitChannelPoints(nextPoints);
    if (insertedIndex !== -1) {
      setSelectedIdx(insertedIndex);
      setDraggingIdx(insertedIndex);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdx === null) return;
    const pt = clientToNorm(e.clientX, e.clientY);
    if (!pt) return;
    const nextPoints = updateToneCurvePoint(activePoints, draggingIdx, pt.x, pt.y);
    commitChannelPoints(nextPoints);
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdx !== null) {
      setDraggingIdx(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
    }
  };

  const activePath = useMemo(() => buildSplineSvgPath(activePoints), [activePoints]);
  const activeNode = selectedIdx !== null ? activePoints[selectedIdx] ?? null : null;

  return (
    <div className="space-y-2 pt-2 border-t studio-border" data-testid="tone-curves-editor">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-xs font-semibold studio-text">RGB Tone Curves</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="curve-reset-channel-btn"
            onClick={() => {
              commitChannelPoints([
                { x: 0, y: 0 },
                { x: 1, y: 1 },
              ]);
              setSelectedIdx(null);
            }}
            title={`Reset ${activeMeta.label} curve`}
            className="text-[10px] studio-ghost px-1.5 py-0.5 rounded flex items-center gap-1"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Reset {activeMeta.label}</span>
          </button>
        </div>
      </div>

      {/* Channel Tabs (Luma / R / G / B) */}
      <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg glass-well border studio-border">
        {CHANNELS.map((ch) => {
          const isModified = !isCurveLinear(curves?.[ch.id]);
          const isCurrent = channel === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              data-testid={`curve-channel-${ch.id}`}
              onClick={() => {
                setChannel(ch.id);
                setSelectedIdx(null);
              }}
              className={`h-6 rounded-md text-[10.5px] font-medium border flex items-center justify-center gap-1.5 transition-all ${
                isCurrent ? 'studio-accent-active' : 'border-transparent studio-ghost'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${ch.dotClass}`} />
              <span>{ch.label}</span>
              {isModified && (
                <span
                  aria-hidden
                  className="w-1 h-1 rounded-full shrink-0"
                  style={{ backgroundColor: ch.stroke }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Interactive Broadcast Tone Curve Graph */}
      <div className="rounded-lg overflow-hidden border studio-border bg-[#07080c] relative select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          data-testid="tone-curves-svg"
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className="w-full block cursor-crosshair touch-none"
        >
          {/* 4x4 Broadcast IRE Grid */}
          {[0.25, 0.5, 0.75].map((step) => (
            <g key={step}>
              <line
                x1={toSvgX(step)}
                y1={PAD}
                x2={toSvgX(step)}
                y2={SVG_H - PAD}
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1"
              />
              <line
                x1={PAD}
                y1={toSvgY(step)}
                x2={SVG_W - PAD}
                y2={toSvgY(step)}
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1"
              />
            </g>
          ))}

          {/* Outer frame */}
          <rect
            x={PAD}
            y={PAD}
            width={INNER_W}
            height={INNER_H}
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1"
          />

          {/* Neutral 1:1 Reference Diagonal */}
          <line
            x1={toSvgX(0)}
            y1={toSvgY(0)}
            x2={toSvgX(1)}
            y2={toSvgY(1)}
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {/* Ghost Curves for Inactive Channels */}
          {CHANNELS.filter((c) => c.id !== channel).map((other) => {
            const pts = curves?.[other.id];
            if (isCurveLinear(pts)) return null;
            return (
              <path
                key={other.id}
                d={buildSplineSvgPath(pts)}
                fill="none"
                stroke={other.stroke}
                strokeOpacity="0.38"
                strokeWidth="1.25"
              />
            );
          })}

          {/* Active Channel Spline Curve */}
          <path
            d={activePath}
            fill="none"
            stroke={activeMeta.stroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Draggable Control Nodes */}
          {activePoints.map((pt, idx) => {
            const cx = toSvgX(pt.x);
            const cy = toSvgY(pt.y);
            const isSelected = selectedIdx === idx || draggingIdx === idx;
            const isEndpoint = idx === 0 || idx === activePoints.length - 1;
            return (
              <g
                key={`${idx}-${pt.x}`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedIdx(idx);
                  setDraggingIdx(idx);
                  svgRef.current?.setPointerCapture(e.pointerId);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!isEndpoint) {
                    commitChannelPoints(removeToneCurvePoint(activePoints, idx));
                    setSelectedIdx(null);
                  }
                }}
                className="cursor-grab active:cursor-grabbing"
              >
                <circle cx={cx} cy={cy} r={9} fill="transparent" />
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 4.8 : 3.8}
                  fill="#07080c"
                  stroke={activeMeta.stroke}
                  strokeWidth={isSelected ? 2.4 : 1.8}
                />
              </g>
            );
          })}
        </svg>

        <div className="flex items-center justify-between gap-2 px-2 py-1 border-t border-white/10 text-[9.5px] font-mono text-zinc-400">
          <span className="truncate">
            {activeNode
              ? `IN ${Math.round(activeNode.x * 100)}% → OUT ${Math.round(activeNode.y * 100)}%`
              : 'Click to add · Dbl-click to remove'}
          </span>
          <span className="text-zinc-300 tabular-nums whitespace-nowrap shrink-0">
            {activePoints.length} pts
          </span>
        </div>
      </div>

      {/* Film Curve Presets (3x2 Grid) */}
      <div className="grid grid-cols-3 gap-1" data-testid="tone-curve-presets-grid">
        {TONE_CURVE_PRESETS.map((preset) => {
          const isCurrent = curvesRoughlyMatch(curves, preset.curves);
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`curve-preset-${preset.id}`}
              title={preset.description}
              onClick={() => {
                const hasAny = Object.keys(preset.curves).length > 0;
                updateMasterGrade({
                  curves: hasAny ? structuredClone(preset.curves) : undefined,
                });
                setSelectedIdx(null);
              }}
              className={`h-6 px-1.5 rounded text-[10px] font-medium border transition-all truncate ${
                isCurrent ? 'studio-accent-active' : 'studio-btn'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
