import React, { useMemo, useRef, useState } from 'react';
import { Gauge, Plus, RotateCcw, Trash2, Zap } from 'lucide-react';
import type { Clip } from '../schema/projectSchema';
import { useEditorStore } from '../store/editorStore';
import {
  SPEED_RAMP_MAX,
  SPEED_RAMP_MIN,
  SPEED_RAMP_PRESETS,
  type SpeedRampPoint,
  type SpeedRampPresetId,
  addSpeedRampNode,
  evaluateSpeedAtNormPos,
  getSpeedRampPreset,
  integrateSpeedRampTime,
  normalizeSpeedRamp,
  removeSpeedRampNode,
  summarizeSpeedRamp,
  updateSpeedRampNode,
} from '../utils/speedRamp';

interface SpeedRampEditorProps {
  clip: Clip;
}

const SVG_W = 264;
const SVG_H = 132;
const PAD_X = 14;
const PAD_Y = 14;
const PLOT_W = SVG_W - PAD_X * 2;
const PLOT_H = SVG_H - PAD_Y * 2;

function speedToY(speed: number): number {
  const norm = (speed - SPEED_RAMP_MIN) / (SPEED_RAMP_MAX - SPEED_RAMP_MIN);
  return PAD_Y + PLOT_H * (1 - Math.max(0, Math.min(1, norm)));
}

function yToSpeed(y: number): number {
  const norm = 1 - (y - PAD_Y) / PLOT_H;
  return SPEED_RAMP_MIN + Math.max(0, Math.min(1, norm)) * (SPEED_RAMP_MAX - SPEED_RAMP_MIN);
}

function posToX(pos: number): number {
  return PAD_X + Math.max(0, Math.min(1, pos)) * PLOT_W;
}

function xToPos(x: number): number {
  return Math.max(0, Math.min(1, (x - PAD_X) / PLOT_W));
}

export const SpeedRampEditor: React.FC<SpeedRampEditorProps> = ({ clip }) => {
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const updateClip = useEditorStore((s) => s.updateClip);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number>(1);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [activePreset, setActivePreset] = useState<SpeedRampPresetId | null>(null);

  const baseSpeed = clip.speed ?? 1.0;
  const points = useMemo(() => normalizeSpeedRamp(clip.speedRamp), [clip.speedRamp]);
  const summary = useMemo(
    () => summarizeSpeedRamp(clip.speedRamp, baseSpeed),
    [clip.speedRamp, baseSpeed],
  );

  const rawLocal = Math.max(0, Math.min(clip.durationSec, currentTimeSec - clip.startSec));
  const normPlayhead = clip.durationSec > 0 ? rawLocal / clip.durationSec : 0;
  const evalState = useMemo(
    () =>
      integrateSpeedRampTime(
        clip.speedRamp,
        rawLocal,
        clip.durationSec,
        baseSpeed,
        Boolean(clip.reversed),
      ),
    [clip.speedRamp, rawLocal, clip.durationSec, baseSpeed, clip.reversed],
  );

  const safeSelectedIdx = Math.max(0, Math.min(points.length - 1, selectedIdx));
  const selectedNode = points[safeSelectedIdx];

  const commitRamp = (nextPoints: SpeedRampPoint[], presetId: SpeedRampPresetId | null = null) => {
    setActivePreset(presetId);
    updateClip(clip.id, (c) => ({
      ...c,
      speedRamp: nextPoints,
    }));
  };

  const handleApplyPreset = (presetId: SpeedRampPresetId) => {
    const next = getSpeedRampPreset(presetId);
    commitRamp(next, presetId);
    setSelectedIdx(Math.min(1, next.length - 1));
  };

  const handleReset = () => {
    setActivePreset(null);
    updateClip(clip.id, (c) => {
      const copy = { ...c };
      delete copy.speedRamp;
      return copy;
    });
    setSelectedIdx(0);
  };

  const handleAddAtPlayhead = () => {
    const targetPos = normPlayhead > 0.05 && normPlayhead < 0.95 ? normPlayhead : 0.5;
    const next = addSpeedRampNode(points, targetPos);
    commitRamp(next, null);
    const addedIdx = next.findIndex((pt) => Math.abs(pt.pos - targetPos) < 0.03);
    if (addedIdx >= 0) setSelectedIdx(addedIdx);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdx === null) return;
    const el = svgRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const relY = ((e.clientY - rect.top) / rect.height) * SVG_H;
    const nextPos = xToPos(relX);
    const nextSpeed = yToSpeed(relY);
    const updated = updateSpeedRampNode(points, draggingIdx, nextPos, nextSpeed);
    commitRamp(updated, null);
  };

  const handleGraphClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (draggingIdx !== null) return;
    const el = svgRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const pos = xToPos(relX);
    setCurrentTimeSec(Number((clip.startSec + pos * clip.durationSec).toFixed(2)));
  };

  // Sample smooth velocity curve
  const { linePath, areaPath } = useMemo(() => {
    const segs: string[] = [];
    const samples = 56;
    for (let i = 0; i <= samples; i++) {
      const p = i / samples;
      const spd = evaluateSpeedAtNormPos(points, p, 1.0);
      segs.push(`${i === 0 ? 'M' : 'L'} ${posToX(p).toFixed(1)} ${speedToY(spd).toFixed(1)}`);
    }
    const line = segs.join(' ');
    const area = `${line} L ${posToX(1).toFixed(1)} ${(SVG_H - PAD_Y).toFixed(1)} L ${posToX(0).toFixed(1)} ${(SVG_H - PAD_Y).toFixed(1)} Z`;
    return { linePath: line, areaPath: area };
  }, [points]);

  const unityY = speedToY(1.0);
  const playheadX = posToX(normPlayhead);
  const playheadSpeed = evaluateSpeedAtNormPos(points, normPlayhead, 1.0);
  const playheadY = speedToY(playheadSpeed);

  return (
    <div className="space-y-3" data-testid="speed-ramp-editor">
      {/* Header & Presets */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-display font-semibold studio-text">
            <Zap className="w-3 h-3 studio-accent-text" />
            <span>Optical Speed Ramps</span>
          </div>
          {summary.active && (
            <button
              type="button"
              data-testid="speed-ramp-reset"
              onClick={handleReset}
              className="text-[10px] studio-text-muted hover:text-rose-500 transition-colors flex items-center gap-1"
              title="Reset speed ramp to flat 1.0×"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Reset 1×</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1" data-testid="speed-ramp-presets-grid">
          {SPEED_RAMP_PRESETS.map((preset) => {
            const isActive = activePreset === preset.id && summary.active;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`speed-ramp-preset-${preset.id}`}
                onClick={() => handleApplyPreset(preset.id)}
                title={preset.description}
                className={`h-6 px-1.5 rounded-md text-[10px] font-medium border transition-all truncate ${
                  isActive
                    ? 'studio-accent-active'
                    : 'glass-well studio-border studio-text-secondary hover:studio-text'
                }`}
              >
                {preset.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Telemetry Row */}
      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="px-1.5 py-1.5 rounded-md glass-well border studio-border">
          <div className="text-[9px] studio-text-muted uppercase tracking-wide">Live Speed</div>
          <div
            data-testid="speed-ramp-live-readout"
            className="text-[11px] font-mono font-semibold studio-accent-text tabular-nums"
          >
            {evalState.instantSpeed.toFixed(2)}×
          </div>
        </div>
        <div className="px-1.5 py-1.5 rounded-md glass-well border studio-border">
          <div className="text-[9px] studio-text-muted uppercase tracking-wide">Avg Speed</div>
          <div className="text-[11px] font-mono font-semibold studio-text tabular-nums">
            {evalState.averageSpeed.toFixed(2)}×
          </div>
        </div>
        <div className="px-1.5 py-1.5 rounded-md glass-well border studio-border">
          <div className="text-[9px] studio-text-muted uppercase tracking-wide">Remapped</div>
          <div className="text-[11px] font-mono font-semibold studio-text tabular-nums">
            {evalState.remappedLocalSec.toFixed(2)}s
          </div>
        </div>
      </div>

      {/* Interactive Velocity Curve SVG */}
      <div className="rounded-lg glass-well border studio-border p-1.5 space-y-1.5">
        <div className="flex items-center justify-between px-1 text-[9.5px] font-mono studio-text-muted">
          <span className="flex items-center gap-1">
            <Gauge className="w-3 h-3 studio-accent-text" />
            <span>Velocity Curve (0.1× – 4.0×)</span>
          </span>
          <button
            type="button"
            data-testid="speed-ramp-add-node"
            onClick={handleAddAtPlayhead}
            className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-medium studio-text flex items-center gap-0.5"
            title="Insert a velocity control node at the current playhead"
          >
            <Plus className="w-2.5 h-2.5" />
            <span>Node</span>
          </button>
        </div>

        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-[132px] select-none touch-none cursor-crosshair"
          data-testid="speed-ramp-svg"
          onClick={handleGraphClick}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDraggingIdx(null)}
          onPointerCancel={() => setDraggingIdx(null)}
        >
          <defs>
            <linearGradient id="speedRampFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--studio-accent)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--studio-accent)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Reference speed lines: 4x, 2x, 1x (unity), 0.25x */}
          {[4.0, 2.0, 1.0, 0.25].map((refSpd) => {
            const y = speedToY(refSpd);
            const isUnity = refSpd === 1.0;
            return (
              <g key={refSpd}>
                <line
                  x1={PAD_X}
                  x2={SVG_W - PAD_X}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={isUnity ? 0.3 : 0.1}
                  strokeDasharray={isUnity ? '4 3' : '2 3'}
                  strokeWidth={isUnity ? 1 : 0.75}
                />
                <text
                  x={SVG_W - PAD_X - 2}
                  y={y - 2}
                  textAnchor="end"
                  fontSize="7.5"
                  fill="currentColor"
                  fillOpacity={isUnity ? 0.65 : 0.4}
                  className="font-mono"
                >
                  {refSpd === 0.25 ? '0.25×' : `${refSpd.toFixed(0)}×`}
                </text>
              </g>
            );
          })}

          {/* Shaded area + smooth velocity path */}
          <path d={areaPath} fill="url(#speedRampFill)" />
          <path
            d={linePath}
            fill="none"
            stroke="var(--studio-accent)"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Live playhead vertical line + velocity dot */}
          <line
            x1={playheadX}
            x2={playheadX}
            y1={PAD_Y}
            y2={SVG_H - PAD_Y}
            stroke="#f59e0b"
            strokeOpacity="0.8"
            strokeWidth="1.2"
          />
          <circle
            cx={playheadX}
            cy={playheadY}
            r="3"
            fill="#f59e0b"
            stroke="#000"
            strokeOpacity="0.45"
            strokeWidth="1"
          />

          {/* Unity marker label on left */}
          <circle cx={PAD_X} cy={unityY} r="1.5" fill="currentColor" fillOpacity="0.35" />

          {/* Draggable speed control nodes */}
          {points.map((pt, idx) => {
            const cx = posToX(pt.pos);
            const cy = speedToY(pt.speed);
            const isSel = idx === safeSelectedIdx;
            return (
              <g
                key={idx}
                data-testid={`speed-ramp-node-${idx}`}
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.currentTarget as unknown as Element).setPointerCapture?.(e.pointerId);
                  setSelectedIdx(idx);
                  setDraggingIdx(idx);
                }}
              >
                <circle cx={cx} cy={cy} r="9" fill="transparent" />
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSel ? 5 : 4}
                  fill={isSel ? 'var(--studio-accent)' : 'var(--studio-panel-bg)'}
                  stroke={isSel ? '#ffffff' : 'var(--studio-accent)'}
                  strokeWidth={isSel ? 1.8 : 1.6}
                />
              </g>
            );
          })}
        </svg>

        <div className="px-1 text-[9.5px] studio-text-muted">
          Drag nodes vertically to slow down or speed up. Click curve to scrub playhead.
        </div>
      </div>

      {/* Selected Node Fine Controls */}
      {selectedNode && (
        <div className="p-2.5 rounded-lg glass-well border studio-border space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-mono font-semibold studio-text">
              Node {safeSelectedIdx + 1}/{points.length} ·{' '}
              {Math.round(selectedNode.pos * 100)}% ({(selectedNode.pos * clip.durationSec).toFixed(2)}s)
            </span>
            {safeSelectedIdx > 0 && safeSelectedIdx < points.length - 1 && (
              <button
                type="button"
                data-testid="speed-ramp-delete-node"
                onClick={() => {
                  const next = removeSpeedRampNode(points, safeSelectedIdx);
                  commitRamp(next, null);
                  setSelectedIdx(Math.max(0, safeSelectedIdx - 1));
                }}
                aria-label="Remove selected speed ramp node"
                className="h-5 px-1.5 rounded studio-ghost hover:text-rose-500 text-[10px] flex items-center gap-0.5"
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove</span>
              </button>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="studio-text-muted">Node Speed Multiplier</span>
              <span className="font-mono font-semibold studio-accent-text tabular-nums">
                {selectedNode.speed.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              aria-label="Selected speed ramp node speed"
              data-testid="speed-ramp-node-slider"
              min={SPEED_RAMP_MIN}
              max={SPEED_RAMP_MAX}
              step={0.05}
              value={selectedNode.speed}
              onChange={(e) => {
                const next = updateSpeedRampNode(
                  points,
                  safeSelectedIdx,
                  selectedNode.pos,
                  Number(e.target.value),
                );
                commitRamp(next, null);
              }}
              className="w-full"
            />
            <div className="flex items-center justify-between gap-1 pt-0.5">
              {[0.25, 0.5, 1.0, 2.0, 3.5].map((presetSpd) => (
                <button
                  key={presetSpd}
                  type="button"
                  onClick={() => {
                    const next = updateSpeedRampNode(
                      points,
                      safeSelectedIdx,
                      selectedNode.pos,
                      presetSpd,
                    );
                    commitRamp(next, null);
                  }}
                  className={`flex-1 h-5 rounded text-[9.5px] font-mono border ${
                    Math.abs(selectedNode.speed - presetSpd) < 0.04
                      ? 'studio-accent-active'
                      : 'studio-btn studio-text-secondary'
                  }`}
                >
                  {presetSpd}×
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
