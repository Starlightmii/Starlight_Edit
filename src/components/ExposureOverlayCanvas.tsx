import React, { useEffect, useRef } from 'react';
import { useEditorStore } from '../store/editorStore';
import {
  EXPOSURE_LEGEND_BANDS,
  renderExposureAssistRgba,
  type ExposureAssistMode,
} from '../utils/scopeStats';

/**
 * Real-time Zebra Clipping & False Color IRE exposure overlay composited directly over
 * the Cinema Monitor preview canvas. Automatically tracks scrub, playback, and color grading.
 */
export const ExposureOverlayCanvas: React.FC = () => {
  const mode = useEditorStore((s) => s.exposureAssistMode);
  const previewCanvasEl = useEditorStore((s) => s.previewCanvasEl);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const project = useEditorStore((s) => s.project);
  const lastRenderMetrics = useEditorStore((s) => s.lastRenderMetrics);

  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const sampleRef = useRef<HTMLCanvasElement | null>(null);

  const lastSampleAtRef = useRef<number>(0);
  const lastModeRef = useRef<ExposureAssistMode>(mode);
  const isPlaying = useEditorStore((s) => s.isPlaying);

  useEffect(() => {
    if (mode === 'off') return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const modeChanged = lastModeRef.current !== mode;
    if (isPlaying && !modeChanged && now - lastSampleAtRef.current < 110) {
      return;
    }
    lastSampleAtRef.current = now;
    lastModeRef.current = mode;

    const overlay = overlayRef.current;
    if (!overlay || !previewCanvasEl || previewCanvasEl.width === 0 || previewCanvasEl.height === 0) {
      return;
    }

    const w = 192;
    const h = Math.max(54, Math.round((w * previewCanvasEl.height) / previewCanvasEl.width));

    if (!sampleRef.current) {
      sampleRef.current = document.createElement('canvas');
    }
    const sampleCanvas = sampleRef.current;
    if (sampleCanvas.width !== w || sampleCanvas.height !== h) {
      sampleCanvas.width = w;
      sampleCanvas.height = h;
    }
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
    }

    const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    const oCtx = overlay.getContext('2d');
    if (!sCtx || !oCtx) return;

    try {
      sCtx.drawImage(previewCanvasEl, 0, 0, w, h);
      const src = sCtx.getImageData(0, 0, w, h).data;
      const mapped = renderExposureAssistRgba(src, w, h, mode);
      const imageData = oCtx.createImageData(w, h);
      imageData.data.set(mapped);
      oCtx.putImageData(imageData, 0, 0);
    } catch {
      // Skip frame cleanly if GPU canvas readback is temporarily busy
    }
  }, [mode, isPlaying, previewCanvasEl, currentTimeSec, project, lastRenderMetrics]);

  if (mode === 'off') return null;

  return (
    <div
      data-testid="exposure-overlay-hud"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      <canvas
        ref={overlayRef}
        data-testid="exposure-overlay-canvas"
        className="w-full h-full block"
      />

      {mode === 'false-color' ? (
        <div
          data-testid="exposure-assist-legend"
          className="absolute top-2.5 left-1/2 -translate-x-1/2 px-2 py-1 rounded-lg bg-zinc-950/88 border border-white/15 shadow-xl flex flex-wrap items-center justify-center gap-2 max-w-[92%]"
        >
          <span className="text-[9px] font-mono font-semibold uppercase tracking-wider text-white">
            False Color IRE
          </span>
          {EXPOSURE_LEGEND_BANDS.map((band) => (
            <span key={band.id} className="flex items-center gap-1 text-[8.5px] font-mono text-zinc-200 whitespace-nowrap">
              <span
                className="w-2 h-2 rounded-[2px] border border-white/25 shrink-0"
                style={{ backgroundColor: band.hex }}
              />
              <span>
                {band.ireRange} {band.label}
              </span>
            </span>
          ))}
        </div>
      ) : (
        <div
          data-testid="exposure-assist-legend"
          className="absolute top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-zinc-950/88 border border-white/15 shadow-xl flex items-center gap-2 text-[9px] font-mono text-zinc-100 whitespace-nowrap"
        >
          <span className="w-2 h-2 rounded-[2px] bg-rose-500 border border-yellow-200/80 shrink-0" />
          <span>Zebra Highlight ≥90 IRE</span>
        </div>
      )}
    </div>
  );
};
