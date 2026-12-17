import React, { useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import {
  DEFAULT_MASTER_EQ,
  EQ_BANDS,
  EQ_PRESETS,
  detectActiveEqPreset,
  evaluateCompositeEqDb,
  freqHzToNormX,
  normXToFreqHz,
  normalizeMasterEq,
  type EqBandKey,
} from '../utils/parametricEq';

const SVG_W = 240;
const SVG_H = 126;
const PAD_X = 12;
const PAD_Y = 12;
const INNER_W = SVG_W - PAD_X * 2;
const INNER_H = SVG_H - PAD_Y * 2;
const MAX_DB = 12;

function toSvgX(freqHz: number): number {
  return PAD_X + freqHzToNormX(freqHz) * INNER_W;
}

function toSvgY(db: number): number {
  const clamped = Math.max(-MAX_DB, Math.min(MAX_DB, db));
  return PAD_Y + ((MAX_DB - clamped) / (MAX_DB * 2)) * INNER_H;
}

const FREQ_GRID = [
  { hz: 100, label: '100' },
  { hz: 1000, label: '1k' },
  { hz: 10000, label: '10k' },
];

export const ParametricEqEditor: React.FC = () => {
  const rawEq = useEditorStore((s) => s.project.audioMaster.eq);
  const updateAudioMaster = useEditorStore((s) => s.updateAudioMaster);
  const eq = useMemo(() => normalizeMasterEq(rawEq), [rawEq]);
  const activePresetId = detectActiveEqPreset(eq);

  const [draggingKey, setDraggingKey] = useState<EqBandKey | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const updateBand = (key: EqBandKey, db: number) => {
    const snapped = Math.round(Math.max(-MAX_DB, Math.min(MAX_DB, db)) * 2) / 2;
    updateAudioMaster({
      eq: {
        ...eq,
        enabled: true,
        [key]: snapped,
      },
    });
  };

  const clientYToDb = (clientY: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    if (rect.height <= 0) return 0;
    const svgY = ((clientY - rect.top) / rect.height) * SVG_H;
    const norm = Math.max(0, Math.min(1, (svgY - PAD_Y) / INNER_H));
    return MAX_DB - norm * (MAX_DB * 2);
  };

  const { linePath, areaPath } = useMemo(() => {
    const samples = 64;
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= samples; i++) {
      const normX = i / samples;
      const hz = normXToFreqHz(normX);
      const db = evaluateCompositeEqDb(eq, hz);
      pts.push({ x: PAD_X + normX * INNER_W, y: toSvgY(db) });
    }
    const line = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const zeroY = toSvgY(0).toFixed(1);
    const area = `${line} L ${(PAD_X + INNER_W).toFixed(1)} ${zeroY} L ${PAD_X.toFixed(1)} ${zeroY} Z`;
    return { linePath: line, areaPath: area };
  }, [eq]);

  return (
    <section
      className="space-y-2 pt-3 border-t studio-border"
      data-testid="parametric-eq-editor"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-xs font-semibold studio-text">
          4-Band Master EQ
        </span>
        <div className="flex items-center gap-1.5">
          <label className="flex items-center gap-1 text-[10px] studio-text-muted cursor-pointer">
            <input
              type="checkbox"
              aria-label="Enable 4-Band Master EQ"
              checked={eq.enabled}
              onChange={(e) =>
                updateAudioMaster({
                  eq: { ...eq, enabled: e.target.checked },
                })
              }
              style={{ accentColor: 'var(--studio-accent)' }}
            />
            <span>On</span>
          </label>
          <button
            type="button"
            data-testid="eq-reset-btn"
            onClick={() => updateAudioMaster({ eq: { ...DEFAULT_MASTER_EQ } })}
            title="Reset all 4 EQ bands to 0.0 dB"
            className="text-[10px] studio-ghost px-1.5 py-0.5 rounded flex items-center gap-1"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Flat</span>
          </button>
        </div>
      </div>

      {/* Interactive Log-Frequency Biquad Response Graph */}
      <div className="rounded-lg overflow-hidden border studio-border bg-[#07080c] select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          data-testid="parametric-eq-svg"
          onPointerMove={(e) => {
            if (!draggingKey) return;
            updateBand(draggingKey, clientYToDb(e.clientY));
          }}
          onPointerUp={(e) => {
            if (!draggingKey) return;
            setDraggingKey(null);
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore if already released
            }
          }}
          onPointerCancel={() => setDraggingKey(null)}
          className="w-full block touch-none"
        >
          {/* Horizontal dB Grid (+6, 0, -6) */}
          {[6, 0, -6].map((db) => (
            <line
              key={db}
              x1={PAD_X}
              y1={toSvgY(db)}
              x2={SVG_W - PAD_X}
              y2={toSvgY(db)}
              stroke={db === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)'}
              strokeWidth="1"
              strokeDasharray={db === 0 ? undefined : '2 3'}
            />
          ))}

          {/* Vertical Log Frequency Lines */}
          {FREQ_GRID.map((g) => (
            <g key={g.hz}>
              <line
                x1={toSvgX(g.hz)}
                y1={PAD_Y}
                x2={toSvgX(g.hz)}
                y2={SVG_H - PAD_Y}
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1"
              />
              <text
                x={toSvgX(g.hz) + 2}
                y={SVG_H - PAD_Y - 2}
                fill="rgba(255,255,255,0.34)"
                fontSize="7.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {g.label}
              </text>
            </g>
          ))}

          {/* dB Scale Annotations */}
          <text
            x={PAD_X + 2}
            y={PAD_Y + 7}
            fill="rgba(255,255,255,0.34)"
            fontSize="7"
            fontFamily="JetBrains Mono, monospace"
          >
            +12
          </text>
          <text
            x={PAD_X + 2}
            y={SVG_H - PAD_Y - 2}
            fill="rgba(255,255,255,0.34)"
            fontSize="7"
            fontFamily="JetBrains Mono, monospace"
          >
            -12
          </text>

          {/* Outer Frame */}
          <rect
            x={PAD_X}
            y={PAD_Y}
            width={INNER_W}
            height={INNER_H}
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1"
          />

          {/* Shaded EQ Response Area + Crisp Line */}
          <path
            d={areaPath}
            fill={eq.enabled ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.08)'}
          />
          <path
            d={linePath}
            fill="none"
            stroke={eq.enabled ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)'}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* 4 Directly Draggable Band Nodes */}
          {EQ_BANDS.map((band) => {
            const cx = toSvgX(band.freqHz);
            const valDb = eq.enabled ? eq[band.key] : 0;
            const cy = toSvgY(valDb);
            const isDragging = draggingKey === band.key;
            return (
              <g
                key={band.key}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDraggingKey(band.key);
                  svgRef.current?.setPointerCapture(e.pointerId);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  updateBand(band.key, 0);
                }}
                className="cursor-ns-resize"
              >
                <line
                  x1={cx}
                  y1={toSvgY(0)}
                  x2={cx}
                  y2={cy}
                  stroke={band.color}
                  strokeOpacity="0.4"
                  strokeWidth="1.2"
                />
                <circle cx={cx} cy={cy} r={10} fill="transparent" />
                <circle
                  cx={cx}
                  cy={cy}
                  r={isDragging ? 5.2 : 4.2}
                  fill="#07080c"
                  stroke={band.color}
                  strokeWidth={isDragging ? 2.4 : 1.9}
                />
              </g>
            );
          })}
        </svg>

        {/* Compact 4-Band Readout Strip */}
        <div className="grid grid-cols-4 border-t border-white/10 divide-x divide-white/10 text-center">
          {EQ_BANDS.map((band) => {
            const val = eq[band.key];
            return (
              <button
                key={band.key}
                type="button"
                data-testid={`eq-band-${band.key}`}
                onClick={() => updateBand(band.key, 0)}
                title={`${band.label} (${band.shortFreq}) · Drag node vertically · Click to zero`}
                className="py-1 px-0.5 hover:bg-white/5 transition-colors"
              >
                <div className="text-[8.5px] font-mono text-zinc-400 flex items-center justify-center gap-1">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: band.color }}
                  />
                  <span>{band.shortFreq}</span>
                </div>
                <div className="text-[9.5px] font-mono tabular-nums text-zinc-100 font-semibold">
                  {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 6 One-Click Studio EQ Presets */}
      <div className="grid grid-cols-3 gap-1" data-testid="eq-presets-grid">
        {EQ_PRESETS.map((preset) => {
          const isCurrent = eq.enabled && activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`eq-preset-${preset.id}`}
              title={preset.description}
              onClick={() => updateAudioMaster({ eq: { ...preset.eq } })}
              className={`h-6 px-1.5 rounded text-[10px] font-medium border transition-all truncate ${
                isCurrent ? 'studio-accent-active' : 'studio-btn'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </section>
  );
};
