import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { analyzeFrameExposure, type FrameExposureStats } from '../utils/scopeStats';

export type ScopeMode = 'parade' | 'waveform' | 'vectorscope' | 'histogram';

interface VideoScopesPanelProps {
  compact?: boolean;
  onClose?: () => void;
}

const VECTORSCOPE_TARGETS: Array<{ label: string; angleDeg: number; color: string }> = [
  { label: 'R', angleDeg: 103, color: 'rgba(244, 63, 94, 0.85)' },
  { label: 'Mg', angleDeg: 61, color: 'rgba(232, 121, 249, 0.85)' },
  { label: 'B', angleDeg: 347, color: 'rgba(56, 189, 248, 0.85)' },
  { label: 'Cy', angleDeg: 283, color: 'rgba(34, 211, 238, 0.85)' },
  { label: 'G', angleDeg: 241, color: 'rgba(52, 211, 153, 0.85)' },
  { label: 'Yl', angleDeg: 167, color: 'rgba(250, 204, 21, 0.85)' },
];

/**
 * Broadcast-grade real-time GPU/Canvas video scopes (RGB Parade, Luma Waveform,
 * Color Vectorscope, Histogram) + live Rec.709 IRE exposure telemetry sampled directly
 * from the active preview canvas.
 */
export const VideoScopesPanel: React.FC<VideoScopesPanelProps> = ({
  compact = false,
  onClose,
}) => {
  const [mode, setMode] = useState<ScopeMode>('parade');
  const [stats, setStats] = useState<FrameExposureStats | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const previewCanvasEl = useEditorStore((s) => s.previewCanvasEl);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const project = useEditorStore((s) => s.project);
  const lastRenderMetrics = useEditorStore((s) => s.lastRenderMetrics);
  const exposureAssistMode = useEditorStore((s) => s.exposureAssistMode);
  const setExposureAssistMode = useEditorStore((s) => s.setExposureAssistMode);
  const lastSampleAtRef = useRef<number>(0);
  const lastModeRef = useRef<ScopeMode>(mode);

  useEffect(() => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const modeChanged = lastModeRef.current !== mode;
    if (isPlaying && !modeChanged && now - lastSampleAtRef.current < 110) {
      return;
    }
    lastSampleAtRef.current = now;
    lastModeRef.current = mode;

    const scopeCanvas = scopeCanvasRef.current;
    if (!scopeCanvas) return;
    const ctx = scopeCanvas.getContext('2d');
    if (!ctx) return;

    const width = scopeCanvas.width;
    const height = scopeCanvas.height;

    // Clear with broadcast scope matte background + IRE graticule
    ctx.fillStyle = '#07080c';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = Math.round((height * i) / 4) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    if (!previewCanvasEl || previewCanvasEl.width === 0 || previewCanvasEl.height === 0) {
      return;
    }

    if (!sampleCanvasRef.current) {
      sampleCanvasRef.current = document.createElement('canvas');
    }
    const sampleW = 96;
    const sampleH = 54;
    const sampleCanvas = sampleCanvasRef.current;
    if (sampleCanvas.width !== sampleW || sampleCanvas.height !== sampleH) {
      sampleCanvas.width = sampleW;
      sampleCanvas.height = sampleH;
    }
    const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return;

    try {
      sCtx.drawImage(previewCanvasEl, 0, 0, sampleW, sampleH);
      const pixels = sCtx.getImageData(0, 0, sampleW, sampleH).data;
      setStats(analyzeFrameExposure(pixels));

      if (mode === 'parade') {
        const thirdW = width / 3;
        const colors = ['rgba(244,63,94,0.65)', 'rgba(16,185,129,0.65)', 'rgba(56,189,248,0.65)'];
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath();
        ctx.moveTo(thirdW, 0);
        ctx.lineTo(thirdW, height);
        ctx.moveTo(thirdW * 2, 0);
        ctx.lineTo(thirdW * 2, height);
        ctx.stroke();

        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = colors[c];
          const xOffset = c * thirdW;
          for (let x = 0; x < sampleW; x += 2) {
            const px = xOffset + (x / sampleW) * thirdW;
            for (let y = 0; y < sampleH; y += 2) {
              const val = pixels[(y * sampleW + x) * 4 + c] / 255;
              const py = height - 4 - val * (height - 8);
              ctx.fillRect(px, py, 1.8, 1.5);
            }
          }
        }
      } else if (mode === 'waveform') {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
        for (let x = 0; x < sampleW; x++) {
          const px = (x / sampleW) * width;
          for (let y = 0; y < sampleH; y += 2) {
            const idx = (y * sampleW + x) * 4;
            const luma = (0.2126 * pixels[idx] + 0.7152 * pixels[idx + 1] + 0.0722 * pixels[idx + 2]) / 255;
            const py = height - 4 - luma * (height - 8);
            ctx.fillRect(px, py, 2, 1.5);
          }
        }
      } else if (mode === 'vectorscope') {
        const cx = width / 2;
        const cy = height / 2;
        const radius = Math.min(cx, cy) - 8;

        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.55, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - radius, cy);
        ctx.lineTo(cx + radius, cy);
        ctx.moveTo(cx, cy - radius);
        ctx.lineTo(cx, cy + radius);
        ctx.stroke();

        // Skin tone I-line
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - radius * 0.52, cy - radius * 0.82);
        ctx.stroke();

        // Broadcast 75% Chroma Target labels (R, Mg, B, Cy, G, Yl)
        ctx.font = '600 8px "JetBrains Mono", monospace';
        for (const tgt of VECTORSCOPE_TARGETS) {
          const rad = (tgt.angleDeg * Math.PI) / 180;
          const tx = cx + Math.cos(rad) * radius * 0.78;
          const ty = cy - Math.sin(rad) * radius * 0.78;
          ctx.fillStyle = tgt.color;
          ctx.fillText(tgt.label, tx - 4, ty + 3);
        }

        for (let i = 0; i < pixels.length; i += 8) {
          const r = pixels[i] / 255;
          const g = pixels[i + 1] / 255;
          const b = pixels[i + 2] / 255;
          const cb = -0.1687 * r - 0.3313 * g + 0.5 * b;
          const cr = 0.5 * r - 0.4187 * g - 0.0813 * b;
          const px = cx + cb * radius * 1.9;
          const py = cy - cr * radius * 1.9;
          ctx.fillStyle = `rgba(${pixels[i]}, ${pixels[i + 1]}, ${pixels[i + 2]}, 0.72)`;
          ctx.fillRect(px, py, 2, 2);
        }
      } else {
        // RGB Histogram
        const bins = 48;
        const rHist = new Uint32Array(bins);
        const gHist = new Uint32Array(bins);
        const bHist = new Uint32Array(bins);
        let maxCount = 1;
        for (let i = 0; i < pixels.length; i += 4) {
          const rb = Math.min(bins - 1, Math.floor((pixels[i] / 256) * bins));
          const gb = Math.min(bins - 1, Math.floor((pixels[i + 1] / 256) * bins));
          const bb = Math.min(bins - 1, Math.floor((pixels[i + 2] / 256) * bins));
          rHist[rb]++;
          gHist[gb]++;
          bHist[bb]++;
          if (rHist[rb] > maxCount) maxCount = rHist[rb];
          if (gHist[gb] > maxCount) maxCount = gHist[gb];
          if (bHist[bb] > maxCount) maxCount = bHist[bb];
        }

        const drawCurve = (arr: Uint32Array, stroke: string, fill: string) => {
          ctx.beginPath();
          ctx.moveTo(0, height);
          for (let b = 0; b < bins; b++) {
            const x = (b / (bins - 1)) * width;
            const y = height - (arr[b] / maxCount) * (height - 8);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(width, height);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        };

        drawCurve(rHist, 'rgba(244,63,94,0.9)', 'rgba(244,63,94,0.18)');
        drawCurve(gHist, 'rgba(16,185,129,0.9)', 'rgba(16,185,129,0.18)');
        drawCurve(bHist, 'rgba(56,189,248,0.9)', 'rgba(56,189,248,0.18)');
      }

      // Broadcast IRE labels
      ctx.font = '500 9px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.fillText('100', 4, 11);
      ctx.fillText('50', 4, height / 2 + 3);
      ctx.fillText('0', 4, height - 4);
    } catch {
      // Skip frame if canvas is temporarily unavailable
    }
  }, [previewCanvasEl, currentTimeSec, isPlaying, project, lastRenderMetrics, mode]);

  const statusTone =
    stats?.status === 'clipped'
      ? 'text-rose-500'
      : stats?.status === 'hot'
        ? 'text-amber-500'
        : stats?.status === 'dark'
          ? 'text-sky-400'
          : 'text-emerald-500';

  const statusLabel =
    stats?.status === 'clipped'
      ? 'CLIP'
      : stats?.status === 'hot'
        ? 'HOT'
        : stats?.status === 'dark'
          ? 'LOW'
          : 'SAFE';

  return (
    <div className="space-y-1.5" data-testid="video-scopes-panel">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11px] font-medium studio-text whitespace-nowrap">
          {compact ? 'Scopes' : 'Broadcast Scopes'}
        </span>
        <div className="flex items-center gap-1">
          <div className="flex items-center gap-0.5 glass-well p-0.5 rounded-md">
            {(
              [
                { id: 'parade', label: 'RGB' },
                { id: 'waveform', label: 'Luma' },
                { id: 'vectorscope', label: 'Vec' },
                { id: 'histogram', label: 'Hist' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`scope-mode-${item.id}`}
                onClick={() => setMode(item.id)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition-colors ${
                  mode === item.id ? 'studio-accent-active border' : 'studio-ghost border border-transparent'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {onClose && (
            <button
              type="button"
              data-testid="close-monitor-scopes-btn"
              onClick={onClose}
              aria-label="Close Broadcast Scopes HUD"
              title="Close Scopes HUD"
              className="h-5 w-5 rounded studio-ghost flex items-center justify-center shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      <div className="rounded-lg overflow-hidden border studio-border bg-[#07080c]">
        <canvas
          ref={scopeCanvasRef}
          width={compact ? 220 : 254}
          height={compact ? 104 : 124}
          data-testid="video-scopes-canvas"
          className="w-full block"
        />
      </div>

      {stats && (
        <div
          data-testid="scope-telemetry-bar"
          className="flex items-center justify-between px-2 py-1 rounded-md glass-well border studio-border text-[9.5px] font-mono tabular-nums"
        >
          <span className="studio-text-muted">
            IRE <strong className="studio-text">{stats.avgIre.toFixed(0)}</strong>
          </span>
          <span className="studio-text-muted">
            PK <strong className="studio-text">{stats.peakIre.toFixed(0)}</strong>
          </span>
          <span className="studio-text-muted">
            CL{' '}
            <strong
              className={
                stats.status === 'clipped'
                  ? 'text-rose-500'
                  : stats.clippedPct > 0
                    ? 'text-amber-400'
                    : 'studio-text'
              }
            >
              {stats.clippedPct.toFixed(0)}%
            </strong>
          </span>
          <span className={`font-semibold tracking-wider ${statusTone}`}>{statusLabel}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-1" data-testid="scope-assist-toggles">
        <button
          type="button"
          data-testid="scope-assist-zebra"
          aria-pressed={exposureAssistMode === 'zebra'}
          onClick={() => setExposureAssistMode(exposureAssistMode === 'zebra' ? 'off' : 'zebra')}
          className={`h-6 px-2 rounded text-[10px] font-mono font-medium border transition-colors ${
            exposureAssistMode === 'zebra'
              ? 'studio-accent-active'
              : 'glass-well studio-border studio-text-muted hover:studio-text'
          }`}
        >
          Zebra ≥90 IRE
        </button>
        <button
          type="button"
          data-testid="scope-assist-false-color"
          aria-pressed={exposureAssistMode === 'false-color'}
          onClick={() =>
            setExposureAssistMode(exposureAssistMode === 'false-color' ? 'off' : 'false-color')
          }
          className={`h-6 px-2 rounded text-[10px] font-mono font-medium border transition-colors ${
            exposureAssistMode === 'false-color'
              ? 'studio-accent-active'
              : 'glass-well studio-border studio-text-muted hover:studio-text'
          }`}
        >
          False Color
        </button>
      </div>
    </div>
  );
};
