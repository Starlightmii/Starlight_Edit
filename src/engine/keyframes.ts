import type { EasingSpec, KeyframePoint, ReactiveBinding } from '../schema/projectSchema';

export interface AudioReactiveState {
  beatPulse: number; // 0..1 sharp transient decay on every beat
  bassEnergy: number; // 0..1 smooth low-frequency pulse
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function cubicBezierAxis(t: number, p1: number, p2: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * t * p1 + 3 * inv * t * t * p2 + t * t * t;
}

export function evaluateCubicBezier(x: number, x1: number, y1: number, x2: number, y2: number): number {
  const clamped = clamp(x, 0, 1);
  if (clamped <= 0) return 0;
  if (clamped >= 1) return 1;

  // Binary search for parameter t matching x
  let lo = 0;
  let hi = 1;
  let t = clamped;
  for (let i = 0; i < 14; i++) {
    t = (lo + hi) * 0.5;
    const estX = cubicBezierAxis(t, x1, x2);
    if (Math.abs(estX - clamped) < 1e-4) break;
    if (estX < clamped) lo = t;
    else hi = t;
  }
  return cubicBezierAxis(t, y1, y2);
}

/**
 * Closed-form analytical damped harmonic oscillator spring in seconds.
 * 100% deterministic across 24 / 30 / 60 / 120 FPS.
 */
export function evaluateSpring(progress: number, stiffness = 220, damping = 22): number {
  const t = clamp(progress, 0, 1);
  if (t <= 0) return 0;
  if (t >= 1) return 1;

  const omega = Math.sqrt(Math.max(1, stiffness));
  const zeta = damping / (2 * omega);
  const scaledT = t * 1.1;

  let value: number;
  if (zeta < 1) {
    const omegaD = omega * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega * scaledT);
    value = 1 - decay * (Math.cos(omegaD * scaledT) + ((zeta * omega) / omegaD) * Math.sin(omegaD * scaledT));
  } else {
    const decay = Math.exp(-omega * scaledT);
    value = 1 - decay * (1 + omega * scaledT);
  }
  // Normalize tail smoothly so t=1 hits exact 1.0
  const tailBlend = t > 0.9 ? (t - 0.9) / 0.1 : 0;
  return value * (1 - tailBlend) + 1 * tailBlend;
}

export function evaluateEasing(progress: number, easing: EasingSpec, bezier?: [number, number, number, number]): number {
  const t = clamp(progress, 0, 1);
  if (bezier) {
    return evaluateCubicBezier(t, bezier[0], bezier[1], bezier[2], bezier[3]);
  }
  if (easing === 'linear') return t;
  if (easing === 'expo_out') {
    return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
  }
  if (easing === 'cubic_in_out') {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  if (easing === 'spring') {
    return evaluateSpring(t, 220, 20);
  }
  const springMatch = easing.match(/^spring\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*\)$/);
  if (springMatch) {
    return evaluateSpring(t, Number(springMatch[1]), Number(springMatch[2]));
  }
  const bezierMatch = easing.match(
    /^cubic-bezier\(\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*\)$/,
  );
  if (bezierMatch) {
    return evaluateCubicBezier(
      t,
      Number(bezierMatch[1]),
      Number(bezierMatch[2]),
      Number(bezierMatch[3]),
      Number(bezierMatch[4]),
    );
  }
  return t;
}

/**
 * Pure seconds-based keyframe evaluator. Local timeSec is relative to clip start.
 */
export function evaluateKeyframes(
  points: KeyframePoint[] | undefined,
  localTimeSec: number,
  fallbackValue: number,
): number {
  if (!points || points.length === 0) return fallbackValue;
  const sorted = [...points].sort((a, b) => a.timeSec - b.timeSec);
  if (localTimeSec <= sorted[0].timeSec) return sorted[0].value;
  if (localTimeSec >= sorted[sorted.length - 1].timeSec) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localTimeSec >= a.timeSec && localTimeSec <= b.timeSec) {
      const span = Math.max(1e-6, b.timeSec - a.timeSec);
      const linearT = (localTimeSec - a.timeSec) / span;
      const easedT = evaluateEasing(linearT, a.easing, a.bezier);
      return a.value + (b.value - a.value) * easedT;
    }
  }
  return sorted[sorted.length - 1].value;
}

/**
 * Computes deterministic beat pulse and bass energy purely from (timeSec, bpm).
 */
export function computeBeatReactiveState(timeSec: number, bpm: number): AudioReactiveState {
  const safeBpm = Math.max(40, Math.min(240, bpm || 116));
  const beatDurationSec = 60 / safeBpm;
  const phase = ((timeSec % beatDurationSec) + beatDurationSec) % beatDurationSec;
  const normalizedPhase = phase / beatDurationSec;

  // Sharp attack + exponential decay on each beat
  const beatPulse = Math.exp(-normalizedPhase * 5.2);
  // Warmer bass envelope pulsing on half-beats + bar accents
  const barPhase = ((timeSec % (beatDurationSec * 4)) + beatDurationSec * 4) % (beatDurationSec * 4);
  const barAccent = Math.exp(-(barPhase / (beatDurationSec * 4)) * 3.0);
  const bassEnergy = clamp(beatPulse * 0.65 + barAccent * 0.35, 0, 1);

  return { beatPulse, bassEnergy };
}

export function applyReactiveBindings(
  baseValue: number,
  property: string,
  bindings: ReactiveBinding[] | undefined,
  audioState: AudioReactiveState,
): number {
  if (!bindings || bindings.length === 0) return baseValue;
  let value = baseValue;
  for (const b of bindings) {
    if (b.property !== property) continue;
    const signal = b.source === 'audio.beatPulse' ? audioState.beatPulse : audioState.bassEnergy;
    value += signal * b.amount;
  }
  return value;
}
