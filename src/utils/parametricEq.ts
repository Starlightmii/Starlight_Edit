import type { MasterEq } from '../schema/projectSchema';

export type EqBandKey = 'lowDb' | 'lowMidDb' | 'presenceDb' | 'airDb';

export interface EqBandSpec {
  key: EqBandKey;
  label: string;
  shortFreq: string;
  freqHz: number;
  q: number;
  type: BiquadFilterType;
  color: string;
}

export interface EqPreset {
  id: string;
  label: string;
  description: string;
  eq: MasterEq;
}

export const EQ_BANDS: EqBandSpec[] = [
  {
    key: 'lowDb',
    label: 'Low',
    shortFreq: '90Hz',
    freqHz: 90,
    q: 0.72,
    type: 'lowshelf',
    color: '#f59e0b',
  },
  {
    key: 'lowMidDb',
    label: 'Lo-Mid',
    shortFreq: '380Hz',
    freqHz: 380,
    q: 1.05,
    type: 'peaking',
    color: '#34d399',
  },
  {
    key: 'presenceDb',
    label: 'Presence',
    shortFreq: '2.4k',
    freqHz: 2400,
    q: 1.1,
    type: 'peaking',
    color: '#38bdf8',
  },
  {
    key: 'airDb',
    label: 'Air',
    shortFreq: '10k',
    freqHz: 10000,
    q: 0.72,
    type: 'highshelf',
    color: '#c084fc',
  },
];

export const DEFAULT_MASTER_EQ: MasterEq = {
  enabled: true,
  lowDb: 0,
  lowMidDb: 0,
  presenceDb: 0,
  airDb: 0,
};

export const EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    label: 'Flat',
    description: 'Neutral 0.0 dB mastering curve',
    eq: { enabled: true, lowDb: 0, lowMidDb: 0, presenceDb: 0, airDb: 0 },
  },
  {
    id: 'voice_clarity',
    label: 'Voice Clarity',
    description: 'Cuts low-end mud and lifts speech intelligibility',
    eq: { enabled: true, lowDb: -2.5, lowMidDb: -1.5, presenceDb: 3.5, airDb: 2.0 },
  },
  {
    id: 'cinema_sub',
    label: 'Cinema Sub',
    description: 'Rich sub-bass weight with crisp trailer air',
    eq: { enabled: true, lowDb: 4.0, lowMidDb: -1.0, presenceDb: 1.5, airDb: 2.5 },
  },
  {
    id: 'broadcast_warm',
    label: 'Broadcast',
    description: 'Balanced studio warmth for commercial voice & score',
    eq: { enabled: true, lowDb: 2.5, lowMidDb: 1.0, presenceDb: 2.0, airDb: -1.0 },
  },
  {
    id: 'podcast_crisp',
    label: 'Podcast',
    description: 'Tight rumble rolloff with forward host presence',
    eq: { enabled: true, lowDb: -4.0, lowMidDb: -2.0, presenceDb: 4.0, airDb: 3.0 },
  },
  {
    id: 'lofi_tape',
    label: 'Lo-Fi Tape',
    description: 'Vintage analog midrange warmth with rolled highs',
    eq: { enabled: true, lowDb: 1.5, lowMidDb: 2.5, presenceDb: -2.0, airDb: -6.5 },
  },
];

export function normalizeMasterEq(eq?: Partial<MasterEq> | null): MasterEq {
  const clampDb = (v: unknown) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
    return Number(Math.max(-12, Math.min(12, n)).toFixed(1));
  };
  return {
    enabled: eq?.enabled ?? true,
    lowDb: clampDb(eq?.lowDb),
    lowMidDb: clampDb(eq?.lowMidDb),
    presenceDb: clampDb(eq?.presenceDb),
    airDb: clampDb(eq?.airDb),
  };
}

export function isEqFlat(eq?: Partial<MasterEq> | null): boolean {
  const n = normalizeMasterEq(eq);
  if (!n.enabled) return true;
  return (
    Math.abs(n.lowDb) < 0.05 &&
    Math.abs(n.lowMidDb) < 0.05 &&
    Math.abs(n.presenceDb) < 0.05 &&
    Math.abs(n.airDb) < 0.05
  );
}

/**
 * Exact Robert Bristow-Johnson (Audio EQ Cookbook) biquad magnitude response in dB
 * for lowshelf, peaking, and highshelf bands at sampleRate (default 48 kHz).
 */
export function evaluateBiquadMagnitudeDb(
  type: BiquadFilterType,
  freqHz: number,
  q: number,
  gainDb: number,
  probeHz: number,
  sampleRate = 48000,
): number {
  if (Math.abs(gainDb) < 1e-4) return 0;

  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * freqHz) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.1, q));
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  if (type === 'peaking') {
    b0 = 1 + alpha * A;
    b1 = -2 * cosW0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosW0;
    a2 = 1 - alpha / A;
  } else if (type === 'lowshelf') {
    b0 = A * (A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha);
    b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
    b2 = A * (A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha);
    a0 = A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha;
    a1 = -2 * (A - 1 + (A + 1) * cosW0);
    a2 = A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha;
  } else if (type === 'highshelf') {
    b0 = A * (A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha);
    b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
    b2 = A * (A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha);
    a0 = A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha;
    a1 = 2 * (A - 1 - (A + 1) * cosW0);
    a2 = A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha;
  } else {
    return 0;
  }

  // Evaluate |H(e^{jw})|^2 at probeHz
  const w = (2 * Math.PI * probeHz) / sampleRate;
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cos2W = Math.cos(2 * w);
  const sin2W = Math.sin(2 * w);

  const numRe = b0 + b1 * cosW + b2 * cos2W;
  const numIm = -(b1 * sinW + b2 * sin2W);
  const denRe = a0 + a1 * cosW + a2 * cos2W;
  const denIm = -(a1 * sinW + a2 * sin2W);

  const magSq = (numRe * numRe + numIm * numIm) / Math.max(1e-12, denRe * denRe + denIm * denIm);
  return 10 * Math.log10(Math.max(1e-12, magSq));
}

export function evaluateCompositeEqDb(eq: Partial<MasterEq> | undefined, probeHz: number): number {
  const norm = normalizeMasterEq(eq);
  if (!norm.enabled) return 0;
  let sumDb = 0;
  for (const band of EQ_BANDS) {
    sumDb += evaluateBiquadMagnitudeDb(band.type, band.freqHz, band.q, norm[band.key], probeHz);
  }
  return Math.max(-15, Math.min(15, sumDb));
}

export function detectActiveEqPreset(eq?: Partial<MasterEq> | null): string | null {
  const norm = normalizeMasterEq(eq);
  for (const preset of EQ_PRESETS) {
    if (
      Math.abs(norm.lowDb - preset.eq.lowDb) < 0.15 &&
      Math.abs(norm.lowMidDb - preset.eq.lowMidDb) < 0.15 &&
      Math.abs(norm.presenceDb - preset.eq.presenceDb) < 0.15 &&
      Math.abs(norm.airDb - preset.eq.airDb) < 0.15
    ) {
      return preset.id;
    }
  }
  return null;
}

const MIN_LOG_HZ = Math.log10(20);
const MAX_LOG_HZ = Math.log10(20000);

export function freqHzToNormX(freqHz: number): number {
  const clamped = Math.max(20, Math.min(20000, freqHz));
  return (Math.log10(clamped) - MIN_LOG_HZ) / (MAX_LOG_HZ - MIN_LOG_HZ);
}

export function normXToFreqHz(normX: number): number {
  const clamped = Math.max(0, Math.min(1, normX));
  return Math.pow(10, MIN_LOG_HZ + clamped * (MAX_LOG_HZ - MIN_LOG_HZ));
}
