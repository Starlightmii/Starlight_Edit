import React, { useEffect, useRef } from 'react';
import { uiSoundEngine } from '../engine/uiSoundEngine';

interface DspWaveformScopeProps {
  active: boolean;
  /** Incremented whenever a soundboard pad fires to wake the 650ms oscilloscope trace */
  triggerStamp: number;
}

/**
 * Energy-efficient live acoustic oscilloscope reading directly from the StudioUiSoundEngine
 * master AnalyserNode. Draws a crisp resting baseline when idle and animates smoothly for
 * 650ms whenever a DSP sound fires (zero idle CPU/GPU overhead).
 */
export const DspWaveformScope: React.FC<DspWaveformScopeProps> = ({ active, triggerStamp }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;

    const samples = new Float32Array(new ArrayBuffer(128 * 4));
    const accent =
      getComputedStyle(document.documentElement).getPropertyValue('--studio-accent').trim() ||
      '#00e5ff';

    const paintFrame = (elapsedMs: number, isAnimating: boolean) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx2d.clearRect(0, 0, w, h);

      // Subtle center graticule
      ctx2d.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.moveTo(0, h / 2);
      ctx2d.lineTo(w, h / 2);
      ctx2d.stroke();

      const hasAudio = isAnimating && uiSoundEngine.getWaveformSamples(samples);
      let peak = 0;
      if (hasAudio) {
        for (let i = 0; i < samples.length; i++) {
          const a = Math.abs(samples[i]);
          if (a > peak) peak = a;
        }
      }

      ctx2d.strokeStyle = accent;
      ctx2d.lineWidth = 1.75;
      ctx2d.lineCap = 'round';
      ctx2d.lineJoin = 'round';
      ctx2d.beginPath();

      for (let i = 0; i < samples.length; i++) {
        const u = i / (samples.length - 1);
        const x = u * w;
        let amp = 0;
        if (hasAudio && peak > 0.002) {
          amp = samples[i] * 2.6;
        } else if (isAnimating && triggerStamp > 0 && elapsedMs < 520) {
          // Graceful damped modal preview trace if OS/headless audio sink is muted
          const env = Math.exp(-elapsedMs / 160) * Math.sin(u * Math.PI);
          amp =
            env *
            (Math.sin(u * Math.PI * 10 + elapsedMs * 0.045) * 0.55 +
              Math.sin(u * Math.PI * 23 - elapsedMs * 0.03) * 0.24);
        }
        const clamped = Math.max(-0.9, Math.min(0.9, amp));
        const y = h / 2 - clamped * (h * 0.44);
        if (i === 0) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
      }
      ctx2d.stroke();
    };

    if (triggerStamp === 0) {
      paintFrame(0, false);
      return;
    }

    const startedAt = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startedAt;
      if (elapsed <= 650) {
        paintFrame(elapsed, true);
        rafId = requestAnimationFrame(tick);
      } else {
        paintFrame(elapsed, false);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, triggerStamp]);

  return (
    <canvas
      ref={canvasRef}
      width={220}
      height={34}
      aria-label="Live DSP acoustic waveform monitor"
      data-testid="dsp-waveform-scope"
      className="w-full h-[34px] rounded-lg glass-well block"
    />
  );
};
