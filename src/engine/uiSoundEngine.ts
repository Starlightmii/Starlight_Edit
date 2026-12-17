import type { StudioThemeId, UiSoundEngineMode } from '../store/settingsStore';
import { type SoundSampleId, UI_SOUND_DATA_URIS } from './uiSoundBank';

export type UiSoundEvent =
  | 'hover'
  | 'click'
  | 'tab'
  | 'toggle'
  | 'toggleOn'
  | 'toggleOff'
  | 'sliderTick'
  | 'modalOpen'
  | 'modalClose'
  | 'play'
  | 'pause'
  | 'undo'
  | 'redo'
  | 'themeSwitch'
  | 'success'
  | 'introChime';

export interface ThemeAcousticFilter {
  type: BiquadFilterType;
  frequencyHz: number;
  q: number;
  gainDb: number;
  /** Subtle spatial micro-reflection (e.g. 0.14 on Liquid Glass) */
  reflectionWet: number;
  reflectionDelayMs: number;
}

export interface DspMaterialSpec {
  synthesisKind: 'taptic-titanium' | 'analog-console' | 'marimba-porcelain' | 'mecha-fm' | 'crystal-glass';
  /** Physical modal frequency ratios (e.g. crystal [1, 2.756, 5.404], marimba [1, 3.98, 9.2]) */
  modalRatios: number[];
  /** Relative amplitude of each modal partial */
  modalGains: number[];
  /** Decay duration (ms) for primary fundamental partial */
  bodyDecayMs: number;
  /** Micro-transient bandpass center frequency (Hz) */
  transientFreqHz: number;
  /** Micro-transient filter resonance Q */
  transientQ: number;
  /** Micro-transient burst length (ms) */
  transientMs: number;
  /** Taptic/impact pitch-drop start & end (Hz) */
  pitchDropStartHz: number;
  pitchDropEndHz: number;
  /** FM modulator ratio (0 disables FM) */
  fmModRatio: number;
  /** FM peak modulation index */
  fmIndex: number;
  /** Wet send into the procedural studio early-reflections convolver (0..0.45) */
  roomSendWet: number;
  /** Subtle shimmer detune in Hz for stereo crystal air */
  shimmerDetuneHz: number;
}

export interface ThemeSoundProfile {
  themeId: StudioThemeId;
  signatureName: string;
  sourceCredit: string;
  description: string;
  baseFreqHz: number;
  playbackRate: number;
  gainTrim: number;
  chordHz: number[];
  acousticFilter: ThemeAcousticFilter;
  dsp: DspMaterialSpec;
  samples: Record<UiSoundEvent, SoundSampleId>;
}

export interface UiSoundPlayOptions {
  /** Stereo pan from -1 (left) to +1 (right); clamped to gentle ±0.55 range */
  pan?: number;
  /** Relative pitch multiplier (e.g. from slider progress 0..1) */
  pitchMultiplier?: number;
  /** Relative gain multiplier */
  volumeScale?: number;
  /** Enable stereo spatialization (default true) */
  spatialEnabled?: boolean;
  /** Synthesis architecture: pure procedural DSP or hybrid DSP + CC0 sample transient */
  engineMode?: UiSoundEngineMode;
}

/**
 * Curated per-theme physical-modeling DSP profiles + optional CC0 Kenney hybrid transients.
 * Every theme has bespoke modal ratios, transient foley EQ, FM/Taptic dynamics, musical chords,
 * and procedural early-reflection room acoustics.
 */
export const THEME_SOUND_PROFILES: Record<StudioThemeId, ThemeSoundProfile> = {
  'pitch-black': {
    themeId: 'pitch-black',
    signatureName: 'OLED Optical Taptic',
    sourceCredit: 'Physical DSP · Modal + Taptic',
    description:
      'Surgical brushed-titanium piezo impulse, Apple-style damped Taptic pitch drop, and clean OLED harmonic confirmation',
    baseFreqHz: 246.94,
    playbackRate: 0.98,
    gainTrim: 0.78,
    chordHz: [246.94, 369.99, 493.88, 739.99],
    acousticFilter: {
      type: 'highshelf',
      frequencyHz: 4800,
      q: 0.7,
      gainDb: 2.4,
      reflectionWet: 0.06,
      reflectionDelayMs: 14,
    },
    dsp: {
      synthesisKind: 'taptic-titanium',
      modalRatios: [1.0, 2.32, 4.18],
      modalGains: [0.65, 0.24, 0.09],
      bodyDecayMs: 56,
      transientFreqHz: 3900,
      transientQ: 3.1,
      transientMs: 3.2,
      pitchDropStartHz: 265,
      pitchDropEndHz: 72,
      fmModRatio: 0,
      fmIndex: 0,
      roomSendWet: 0.08,
      shimmerDetuneHz: 0.6,
    },
    samples: {
      hover: 'tick-001',
      click: 'click-soft',
      tab: 'tick-001',
      toggle: 'switch-on',
      toggleOn: 'switch-on',
      toggleOff: 'click-soft',
      sliderTick: 'tick-001',
      modalOpen: 'open-001',
      modalClose: 'click-soft',
      play: 'switch-on',
      pause: 'tick-001',
      undo: 'click-soft',
      redo: 'tick-001',
      themeSwitch: 'confirmation-001',
      success: 'success-chime',
      introChime: 'success-chime',
    },
  },
  'studio-dark': {
    themeId: 'studio-dark',
    signatureName: 'Analog Console Switch',
    sourceCredit: 'Physical DSP · Relay + Chassis',
    description:
      'Warm anodized broadcast relay click, machined low-mid console thock, and dual-stage mechanical hardware detents',
    baseFreqHz: 196.0,
    playbackRate: 0.93,
    gainTrim: 0.84,
    chordHz: [261.63, 329.63, 392.0, 523.25],
    acousticFilter: {
      type: 'lowshelf',
      frequencyHz: 340,
      q: 0.8,
      gainDb: 3.0,
      reflectionWet: 0.08,
      reflectionDelayMs: 18,
    },
    dsp: {
      synthesisKind: 'analog-console',
      modalRatios: [1.0, 1.98, 3.42],
      modalGains: [0.74, 0.28, 0.11],
      bodyDecayMs: 74,
      transientFreqHz: 1450,
      transientQ: 1.9,
      transientMs: 5.4,
      pitchDropStartHz: 178,
      pitchDropEndHz: 58,
      fmModRatio: 0,
      fmIndex: 0,
      roomSendWet: 0.12,
      shimmerDetuneHz: 0.4,
    },
    samples: {
      hover: 'click-002',
      click: 'click-002',
      tab: 'switch-002',
      toggle: 'toggle-002',
      toggleOn: 'toggle-002',
      toggleOff: 'switch-002',
      sliderTick: 'click-002',
      modalOpen: 'maximize-003',
      modalClose: 'switch-002',
      play: 'toggle-002',
      pause: 'click-002',
      undo: 'switch-002',
      redo: 'click-002',
      themeSwitch: 'confirmation-002',
      success: 'three-tone-1',
      introChime: 'three-tone-1',
    },
  },
  'studio-light': {
    themeId: 'studio-light',
    signatureName: 'Porcelain & Wood Marimba',
    sourceCredit: 'Physical DSP · Acoustic Modal',
    description:
      'Organic rosewood & ceramic modal bar physics with soft mallet impulse and calm daylight acoustic resonance',
    baseFreqHz: 440.0,
    playbackRate: 1.02,
    gainTrim: 0.78,
    chordHz: [349.23, 440.0, 523.25, 698.46],
    acousticFilter: {
      type: 'peaking',
      frequencyHz: 1450,
      q: 1.1,
      gainDb: 2.2,
      reflectionWet: 0.12,
      reflectionDelayMs: 22,
    },
    dsp: {
      synthesisKind: 'marimba-porcelain',
      modalRatios: [1.0, 3.98, 9.2],
      modalGains: [0.82, 0.22, 0.07],
      bodyDecayMs: 118,
      transientFreqHz: 2250,
      transientQ: 2.4,
      transientMs: 4.0,
      pitchDropStartHz: 460,
      pitchDropEndHz: 390,
      fmModRatio: 0,
      fmIndex: 0,
      roomSendWet: 0.18,
      shimmerDetuneHz: 0.8,
    },
    samples: {
      hover: 'select-001',
      click: 'select-001',
      tab: 'pluck-001',
      toggle: 'toggle-001',
      toggleOn: 'toggle-001',
      toggleOff: 'select-001',
      sliderTick: 'pluck-001',
      modalOpen: 'open-003',
      modalClose: 'select-001',
      play: 'pluck-002',
      pause: 'pluck-001',
      undo: 'select-001',
      redo: 'pluck-001',
      themeSwitch: 'pluck-002',
      success: 'confirmation-003',
      introChime: 'confirmation-003',
    },
  },
  'neo-anime': {
    themeId: 'neo-anime',
    signatureName: 'Tactical Mecha HUD',
    sourceCredit: 'Physical DSP · 2-Op FM Synth',
    description:
      'Razor-crisp 2-operator FM metallic chirp, rapid Arknights/ZZZ tactical HUD snap, and kinetic harmonic telemetry',
    baseFreqHz: 587.33,
    playbackRate: 1.07,
    gainTrim: 0.7,
    chordHz: [587.33, 739.99, 880.0, 1174.66],
    acousticFilter: {
      type: 'peaking',
      frequencyHz: 3200,
      q: 1.4,
      gainDb: 3.4,
      reflectionWet: 0.11,
      reflectionDelayMs: 18,
    },
    dsp: {
      synthesisKind: 'mecha-fm',
      modalRatios: [1.0, 1.5, 2.75],
      modalGains: [0.68, 0.28, 0.16],
      bodyDecayMs: 82,
      transientFreqHz: 5400,
      transientQ: 3.6,
      transientMs: 2.8,
      pitchDropStartHz: 1120,
      pitchDropEndHz: 620,
      fmModRatio: 2.5,
      fmIndex: 2.6,
      roomSendWet: 0.15,
      shimmerDetuneHz: 1.5,
    },
    samples: {
      hover: 'click-004',
      click: 'select-005',
      tab: 'click-004',
      toggle: 'switch-006',
      toggleOn: 'switch-006',
      toggleOff: 'click-004',
      sliderTick: 'click-004',
      modalOpen: 'maximize-006',
      modalClose: 'click-004',
      play: 'switch-006',
      pause: 'select-005',
      undo: 'click-004',
      redo: 'select-005',
      themeSwitch: 'three-tone-2',
      success: 'zap-three-tone-up',
      introChime: 'three-tone-2',
    },
  },
  'liquid-glass': {
    themeId: 'liquid-glass',
    signatureName: 'Spatial Crystal Glass',
    sourceCredit: 'Physical DSP · Quartz Modal + Reverb',
    description:
      'Inharmonic quartz crystal resonator, buoyant liquid-droplet filter chirp, and lush procedural 3D glass room reflections',
    baseFreqHz: 523.25,
    playbackRate: 1.04,
    gainTrim: 0.76,
    chordHz: [392.0, 493.88, 587.33, 783.99, 1174.66],
    acousticFilter: {
      type: 'highshelf',
      frequencyHz: 4200,
      q: 0.7,
      gainDb: 3.6,
      reflectionWet: 0.24,
      reflectionDelayMs: 32,
    },
    dsp: {
      synthesisKind: 'crystal-glass',
      modalRatios: [1.0, 2.756, 5.404, 8.93],
      modalGains: [0.64, 0.34, 0.16, 0.06],
      bodyDecayMs: 175,
      transientFreqHz: 4800,
      transientQ: 4.0,
      transientMs: 2.4,
      pitchDropStartHz: 540,
      pitchDropEndHz: 1180,
      fmModRatio: 1.5,
      fmIndex: 0.75,
      roomSendWet: 0.34,
      shimmerDetuneHz: 3.4,
    },
    samples: {
      hover: 'glass-003',
      click: 'glass-001',
      tab: 'glass-003',
      toggle: 'drop-002',
      toggleOn: 'drop-002',
      toggleOff: 'glass-003',
      sliderTick: 'glass-003',
      modalOpen: 'glass-005',
      modalClose: 'glass-001',
      play: 'glass-005',
      pause: 'drop-002',
      undo: 'glass-001',
      redo: 'glass-003',
      themeSwitch: 'glass-006',
      success: 'confirmation-004',
      introChime: 'confirmation-004',
    },
  },
};

export function getThemeSoundProfile(themeId: StudioThemeId): ThemeSoundProfile {
  return THEME_SOUND_PROFILES[themeId] ?? THEME_SOUND_PROFILES['pitch-black'];
}

/**
 * Maps screen pointer X coordinate to a subtle, ergonomic stereo field (-0.52 .. +0.52)
 * so left-rail actions whisper slightly left and right-inspector controls sit slightly right.
 */
export function computeSpatialPan(clientX: number, viewportWidth: number): number {
  if (!Number.isFinite(clientX) || !Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return 0;
  }
  const normalized = (clientX / viewportWidth) * 2 - 1; // -1 .. +1
  const clamped = Math.max(-1, Math.min(1, normalized));
  return Number((clamped * 0.52).toFixed(3));
}

/**
 * Computes organic rotary-encoder pitch from a normalized slider ratio (0..1)
 * so scrubbing sliders sounds like turning a precision machined dial.
 */
export function computeSliderPitch(ratio: number): number {
  const safe = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0.5;
  return Number((0.86 + safe * 0.32).toFixed(3));
}

/**
 * Deterministic procedural stereo early-reflections Impulse Response generator.
 * Pure math function (unit-testable in Node) creating a silky 145ms studio acoustic room
 * with discrete early tap reflections + decorrelated exponentially damped air tail.
 */
export function generateStudioRoomImpulseData(
  sampleRate: number,
  durationSec = 0.145,
): { left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer>; length: number } {
  const safeRate = Math.max(8000, Math.min(96000, Math.round(sampleRate || 48000)));
  const length = Math.max(256, Math.round(safeRate * Math.max(0.04, Math.min(0.6, durationSec))));
  const left = new Float32Array(new ArrayBuffer(length * 4));
  const right = new Float32Array(new ArrayBuffer(length * 4));

  // Deterministic LCG PRNG so IR is identical and warm every session
  let seed = 0x5eed1234;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  // Smooth one-pole lowpass state for natural air absorption
  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const env = Math.pow(1 - t, 2.75) * Math.exp(-t * 3.8);
    // Progressive high-frequency air damping over time
    const alpha = 0.24 + (1 - t) * 0.42;
    lpL = lpL + alpha * (nextRand() - lpL);
    lpR = lpR + alpha * (nextRand() - lpR);
    left[i] = lpL * env * 0.36;
    right[i] = lpR * env * 0.36;
  }

  // Distinct stereo early-reflection studio wall taps (ms -> sample)
  const taps: Array<{ ms: number; gainL: number; gainR: number }> = [
    { ms: 6.5, gainL: 0.42, gainR: 0.18 },
    { ms: 11.2, gainL: 0.16, gainR: 0.38 },
    { ms: 19.4, gainL: 0.26, gainR: 0.22 },
    { ms: 29.8, gainL: 0.14, gainR: 0.2 },
    { ms: 44.5, gainL: 0.11, gainR: 0.09 },
  ];
  for (const tap of taps) {
    const idx = Math.min(length - 1, Math.round((tap.ms / 1000) * safeRate));
    left[idx] = Math.max(-1, Math.min(1, left[idx] + tap.gainL));
    right[idx] = Math.max(-1, Math.min(1, right[idx] + tap.gainR));
  }

  return { left, right, length };
}

function getEventAcousticTuning(event: UiSoundEvent): {
  pitchOffset: number;
  gainScale: number;
  minGapMs: number;
  jitterSpread: number;
} {
  switch (event) {
    case 'hover':
      return { pitchOffset: 1.18, gainScale: 0.2, minGapMs: 65, jitterSpread: 0.03 };
    case 'sliderTick':
      return { pitchOffset: 1.0, gainScale: 0.32, minGapMs: 42, jitterSpread: 0.012 };
    case 'toggleOn':
      return { pitchOffset: 1.08, gainScale: 0.92, minGapMs: 24, jitterSpread: 0.015 };
    case 'toggleOff':
      return { pitchOffset: 0.88, gainScale: 0.84, minGapMs: 24, jitterSpread: 0.015 };
    case 'modalOpen':
      return { pitchOffset: 1.04, gainScale: 0.86, minGapMs: 36, jitterSpread: 0 };
    case 'modalClose':
      return { pitchOffset: 0.86, gainScale: 0.68, minGapMs: 36, jitterSpread: 0 };
    case 'play':
      return { pitchOffset: 1.07, gainScale: 0.88, minGapMs: 30, jitterSpread: 0 };
    case 'pause':
      return { pitchOffset: 0.88, gainScale: 0.78, minGapMs: 30, jitterSpread: 0 };
    case 'undo':
      return { pitchOffset: 0.84, gainScale: 0.86, minGapMs: 32, jitterSpread: 0 };
    case 'redo':
      return { pitchOffset: 1.14, gainScale: 0.86, minGapMs: 32, jitterSpread: 0 };
    case 'themeSwitch':
    case 'success':
    case 'introChime':
      return { pitchOffset: 1.0, gainScale: 0.86, minGapMs: 18, jitterSpread: 0 };
    case 'tab':
      return { pitchOffset: 1.05, gainScale: 0.84, minGapMs: 30, jitterSpread: 0.02 };
    case 'toggle':
      return { pitchOffset: 1.0, gainScale: 0.9, minGapMs: 24, jitterSpread: 0.015 };
    case 'click':
    default:
      return { pitchOffset: 1.0, gainScale: 0.95, minGapMs: 28, jitterSpread: 0.028 };
  }
}

function decodeBase64DataUriToArrayBuffer(dataUri: string): ArrayBuffer | null {
  const commaIdx = dataUri.indexOf(',');
  if (commaIdx < 0) return null;
  const b64 = dataUri.slice(commaIdx + 1);
  if (typeof atob !== 'function') return null;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export class StudioUiSoundEngine {
  private ctx: AudioContext | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private roomConvolver: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bufferCache = new Map<SoundSampleId, AudioBuffer>();
  private decodingInflight = new Map<SoundSampleId, Promise<AudioBuffer | null>>();
  private lastEventAtMs = new Map<string, number>();

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          this.ctx = ctx;

          // Mastering bus: soft-knee studio compressor -> AnalyserNode -> speakers
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -10;
          limiter.knee.value = 14;
          limiter.ratio.value = 3.8;
          limiter.attack.value = 0.002;
          limiter.release.value = 0.085;

          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.72;

          limiter.connect(analyser);
          analyser.connect(ctx.destination);
          this.masterLimiter = limiter;
          this.analyser = analyser;

          // Procedural stereo studio room early-reflections convolver
          if (typeof ctx.createConvolver === 'function') {
            const irData = generateStudioRoomImpulseData(ctx.sampleRate, 0.145);
            const irBuf = ctx.createBuffer(2, irData.length, ctx.sampleRate);
            irBuf.copyToChannel(irData.left, 0);
            irBuf.copyToChannel(irData.right, 1);
            const convolver = ctx.createConvolver();
            convolver.buffer = irBuf;
            convolver.connect(limiter);
            this.roomConvolver = convolver;
          }

          // Pre-baked deterministic micro-transient white noise burst buffer (80ms)
          const noiseLen = Math.max(256, Math.round(ctx.sampleRate * 0.08));
          const nBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
          const ch = nBuf.getChannelData(0);
          let nSeed = 0x13579bdf;
          for (let i = 0; i < noiseLen; i++) {
            nSeed = (nSeed * 1664525 + 1013904223) >>> 0;
            ch[i] = (nSeed / 0xffffffff) * 2 - 1;
          }
          this.noiseBuffer = nBuf;
        } catch {
          return null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Reads real-time time-domain waveform samples from the master audio bus for
   * live oscilloscope rendering in the Studio Settings DSP Soundboard.
   */
  getWaveformSamples(out: Float32Array<ArrayBuffer>): boolean {
    if (!this.analyser) {
      out.fill(0);
      return false;
    }
    this.analyser.getFloatTimeDomainData(out);
    return true;
  }

  private decodeSample(ctx: AudioContext, sampleId: SoundSampleId): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(sampleId);
    if (cached) return Promise.resolve(cached);

    const existing = this.decodingInflight.get(sampleId);
    if (existing) return existing;

    const uri = UI_SOUND_DATA_URIS[sampleId];
    if (!uri) return Promise.resolve(null);

    const rawBuffer = decodeBase64DataUriToArrayBuffer(uri);
    if (!rawBuffer) return Promise.resolve(null);

    const promise = ctx
      .decodeAudioData(rawBuffer.slice(0))
      .then((audioBuf) => {
        this.bufferCache.set(sampleId, audioBuf);
        this.decodingInflight.delete(sampleId);
        return audioBuf;
      })
      .catch(() => {
        this.decodingInflight.delete(sampleId);
        return null;
      });

    this.decodingInflight.set(sampleId, promise);
    return promise;
  }

  /**
   * Pre-warms AudioContext (and optionally pre-decodes hybrid CC0 transients).
   */
  preloadTheme(themeId: StudioThemeId): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const profile = getThemeSoundProfile(themeId);
    const uniqueSamples = new Set(Object.values(profile.samples));
    for (const sampleId of uniqueSamples) {
      void this.decodeSample(ctx, sampleId);
    }
  }

  /**
   * Routes a synthesized voice through per-theme EQ, optional stereo panning,
   * and optional procedural studio room early-reflections convolver.
   */
  private createVoiceBus(
    ctx: AudioContext,
    profile: ThemeSoundProfile,
    gainLevel: number,
    pan: number,
    useSpatial: boolean,
    roomScale: number,
  ): GainNode {
    const voiceIn = ctx.createGain();
    voiceIn.gain.value = Math.max(0.0001, Math.min(1.0, gainLevel));

    const eq = ctx.createBiquadFilter();
    eq.type = profile.acousticFilter.type;
    eq.frequency.value = profile.acousticFilter.frequencyHz;
    eq.Q.value = profile.acousticFilter.q;
    eq.gain.value = profile.acousticFilter.gainDb;

    const destinationNode: AudioNode = this.masterLimiter ?? ctx.destination;
    voiceIn.connect(eq);

    if (useSpatial && Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      eq.connect(panner);
      panner.connect(destinationNode);
    } else {
      eq.connect(destinationNode);
    }

    const wetAmount = profile.dsp.roomSendWet * roomScale;
    if (this.roomConvolver && wetAmount > 0.015) {
      const send = ctx.createGain();
      send.gain.value = Math.min(0.48, wetAmount);
      eq.connect(send);
      send.connect(this.roomConvolver);
    }

    return voiceIn;
  }

  /**
   * Synthesizes a 2–6ms windowed filtered-noise micro-transient (tactile impact / mallet / switch click).
   */
  private fireNoiseTransient(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    freqHz: number,
    q: number,
    durationMs: number,
    gain: number,
  ): void {
    if (!this.noiseBuffer || gain <= 0.001) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.max(120, Math.min(12000, freqHz)), startTime);
    bp.Q.value = Math.max(0.5, q);

    const env = ctx.createGain();
    const durSec = Math.max(0.002, durationMs / 1000);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gain, startTime + 0.0008);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durSec);

    src.connect(bp);
    bp.connect(env);
    env.connect(dest);

    src.start(startTime);
    src.stop(startTime + durSec + 0.004);
  }

  /**
   * Synthesizes an Apple-style damped Taptic / mechanical switch pitch-drop body.
   */
  private firePitchDrop(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    startHz: number,
    endHz: number,
    durationMs: number,
    gain: number,
    wave: OscillatorType = 'sine',
  ): void {
    if (gain <= 0.001) return;
    const osc = ctx.createOscillator();
    osc.type = wave;
    const durSec = Math.max(0.008, durationMs / 1000);
    osc.frequency.setValueAtTime(Math.max(35, startHz), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endHz), startTime + durSec * 0.85);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gain, startTime + 0.0015);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durSec);

    osc.connect(env);
    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + durSec + 0.01);
  }

  /**
   * Synthesizes a physical-modeled modal resonator (glass, marimba, titanium, or FM mecha chime)
   * with frequency-dependent partial damping (higher overtones decay faster like real matter!).
   */
  private fireModalNote(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    fundamentalHz: number,
    dsp: DspMaterialSpec,
    decayScale: number,
    gain: number,
    pitchGlideRatio = 1.0,
  ): void {
    if (gain <= 0.001) return;
    const baseDecaySec = Math.max(0.018, (dsp.bodyDecayMs / 1000) * decayScale);

    // Optional 2-operator FM modulator for Mecha HUD & Glass shimmer
    let fmModOsc: OscillatorNode | null = null;
    let fmModGain: GainNode | null = null;
    if (dsp.fmModRatio > 0 && dsp.fmIndex > 0) {
      fmModOsc = ctx.createOscillator();
      fmModOsc.type = 'sine';
      fmModOsc.frequency.setValueAtTime(fundamentalHz * dsp.fmModRatio, startTime);

      fmModGain = ctx.createGain();
      const peakDev = fundamentalHz * dsp.fmIndex;
      fmModGain.gain.setValueAtTime(peakDev, startTime);
      fmModGain.gain.exponentialRampToValueAtTime(0.01, startTime + Math.min(0.065, baseDecaySec * 0.6));

      fmModOsc.connect(fmModGain);
      fmModOsc.start(startTime);
      fmModOsc.stop(startTime + baseDecaySec + 0.02);
    }

    const partialCount = Math.min(dsp.modalRatios.length, dsp.modalGains.length);
    for (let i = 0; i < partialCount; i++) {
      const ratio = dsp.modalRatios[i];
      const pGain = dsp.modalGains[i] * gain;
      const pFreq = fundamentalHz * ratio;
      if (pFreq > ctx.sampleRate * 0.44 || pGain <= 0.002) continue;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const detuneSign = i % 2 === 0 ? 1 : -1;
      const startFreq = pFreq + detuneSign * dsp.shimmerDetuneHz * (i > 0 ? 1 : 0);
      osc.frequency.setValueAtTime(startFreq, startTime);
      if (Math.abs(pitchGlideRatio - 1.0) > 0.005) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(40, startFreq * pitchGlideRatio),
          startTime + Math.min(0.055, baseDecaySec * 0.55),
        );
      }

      if (i === 0 && fmModGain) {
        fmModGain.connect(osc.frequency);
      }

      // Higher physical overtones damp significantly faster than the fundamental
      const partialDecay = Math.max(0.014, baseDecaySec / Math.pow(ratio, 0.72));
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(pGain, startTime + 0.0018);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + partialDecay);

      osc.connect(env);
      env.connect(dest);
      osc.start(startTime);
      osc.stop(startTime + partialDecay + 0.015);
    }
  }

  /**
   * Core real-time procedural physical-modeling DSP synthesizer for all 16 UI events.
   */
  private triggerProceduralDsp(
    ctx: AudioContext,
    profile: ThemeSoundProfile,
    event: UiSoundEvent,
    safeVol: number,
    options?: UiSoundPlayOptions,
  ): void {
    const tuning = getEventAcousticTuning(event);
    const jitter =
      tuning.jitterSpread > 0 ? 1 - tuning.jitterSpread * 0.5 + Math.random() * tuning.jitterSpread : 1.0;
    const pitchMult = Math.max(0.65, Math.min(1.6, (options?.pitchMultiplier ?? 1.0) * tuning.pitchOffset * jitter));
    const extraScale = options?.volumeScale ?? 1.0;
    const finalGain = Math.min(0.95, safeVol * profile.gainTrim * tuning.gainScale * extraScale);
    const useSpatial = options?.spatialEnabled !== false;
    const pan = Math.max(-0.55, Math.min(0.55, options?.pan ?? 0));

    const isMicroEvent = event === 'hover' || event === 'sliderTick';
    const roomScale = isMicroEvent ? 0.18 : event === 'themeSwitch' || event === 'introChime' || event === 'success' ? 1.25 : 0.85;
    const bus = this.createVoiceBus(ctx, profile, finalGain, pan, useSpatial, roomScale);
    const now = ctx.currentTime + 0.001;
    const dsp = profile.dsp;
    const baseHz = profile.baseFreqHz * pitchMult;

    switch (event) {
      case 'hover': {
        // Ultra-delicate tactile air-tick (never fatiguing)
        this.fireNoiseTransient(ctx, bus, now, dsp.transientFreqHz * 1.25, dsp.transientQ * 1.1, dsp.transientMs * 0.75, 0.32);
        this.fireModalNote(ctx, bus, now, baseHz * 1.6, dsp, 0.24, 0.22);
        break;
      }

      case 'sliderTick': {
        // Precision machined rotary encoder detent
        this.fireNoiseTransient(ctx, bus, now, dsp.transientFreqHz * pitchMult, dsp.transientQ * 1.25, 2.2, 0.42);
        this.firePitchDrop(ctx, bus, now, dsp.pitchDropStartHz * pitchMult, dsp.pitchDropEndHz * pitchMult, 14, 0.34);
        this.fireModalNote(ctx, bus, now, baseHz * 1.35, dsp, 0.2, 0.22);
        break;
      }

      case 'tab': {
        this.fireNoiseTransient(ctx, bus, now, dsp.transientFreqHz * 1.1, dsp.transientQ, dsp.transientMs, 0.44);
        this.fireModalNote(ctx, bus, now, baseHz * 1.25, dsp, 0.65, 0.56);
        break;
      }

      case 'click': {
        this.fireNoiseTransient(ctx, bus, now, dsp.transientFreqHz, dsp.transientQ, dsp.transientMs, 0.54);
        this.firePitchDrop(
          ctx,
          bus,
          now,
          dsp.pitchDropStartHz * pitchMult,
          dsp.pitchDropEndHz * pitchMult,
          dsp.synthesisKind === 'analog-console' ? 24 : 18,
          dsp.synthesisKind === 'crystal-glass' ? 0.24 : 0.48,
        );
        this.fireModalNote(ctx, bus, now, baseHz, dsp, 0.85, 0.58);
        break;
      }

      case 'toggle':
      case 'toggleOn': {
        // Two-stage upward mechanical latch / liquid droplet engage
        this.fireNoiseTransient(ctx, bus, now, dsp.transientFreqHz * 0.95, dsp.transientQ, dsp.transientMs, 0.46);
        this.fireModalNote(
          ctx,
          bus,
          now,
          baseHz * 0.92,
          dsp,
          0.55,
          0.42,
          dsp.synthesisKind === 'crystal-glass' ? 1.42 : 1.08,
        );
        this.fireNoiseTransient(ctx, bus, now + 0.022, dsp.transientFreqHz * 1.28, dsp.transientQ, dsp.transientMs * 0.85, 0.36);
        this.fireModalNote(ctx, bus, now + 0.022, baseHz * 1.38, dsp, 0.95, 0.62);
        break;
      }

      case 'toggleOff': {
        // Two-stage downward mechanical release
        this.fireNoiseTransient(ctx, bus, now, dsp.transientFreqHz * 1.05, dsp.transientQ, dsp.transientMs * 0.9, 0.42);
        this.fireModalNote(ctx, bus, now, baseHz * 1.18, dsp, 0.45, 0.38, 0.92);
        this.firePitchDrop(ctx, bus, now + 0.02, dsp.pitchDropStartHz * 0.92, dsp.pitchDropEndHz * 0.82, 24, 0.42);
        this.fireModalNote(ctx, bus, now + 0.02, baseHz * 0.78, dsp, 0.75, 0.52);
        break;
      }

      case 'play': {
        // Energetic ascending perfect-fifth transport engage
        this.fireNoiseTransient(ctx, bus, now, dsp.transientFreqHz, dsp.transientQ, dsp.transientMs, 0.4);
        this.fireModalNote(ctx, bus, now, profile.chordHz[0], dsp, 0.85, 0.48);
        this.fireModalNote(ctx, bus, now + 0.036, profile.chordHz[2] ?? profile.chordHz[0] * 1.5, dsp, 1.15, 0.62);
        break;
      }

      case 'pause': {
        // Settling descending transport brake
        this.fireNoiseTransient(ctx, bus, now, dsp.transientFreqHz * 0.85, dsp.transientQ, dsp.transientMs, 0.36);
        this.fireModalNote(ctx, bus, now, profile.chordHz[1] ?? baseHz * 1.2, dsp, 0.6, 0.44);
        this.fireModalNote(ctx, bus, now + 0.034, profile.chordHz[0] * 0.85, dsp, 0.85, 0.52);
        break;
      }

      case 'undo': {
        this.fireNoiseTransient(ctx, bus, now, dsp.transientFreqHz * 0.9, dsp.transientQ, dsp.transientMs, 0.34);
        this.fireModalNote(ctx, bus, now, baseHz * 1.16, dsp, 0.5, 0.42, 0.86);
        this.fireModalNote(ctx, bus, now + 0.032, baseHz * 0.84, dsp, 0.8, 0.48);
        break;
      }

      case 'redo': {
        this.fireNoiseTransient(ctx, bus, now, dsp.transientFreqHz * 1.12, dsp.transientQ, dsp.transientMs, 0.34);
        this.fireModalNote(ctx, bus, now, baseHz * 0.94, dsp, 0.5, 0.42, 1.12);
        this.fireModalNote(ctx, bus, now + 0.032, baseHz * 1.32, dsp, 0.85, 0.52);
        break;
      }

      case 'modalOpen': {
        const notes = profile.chordHz.slice(0, 3);
        notes.forEach((hz, idx) => {
          this.fireModalNote(ctx, bus, now + idx * 0.028, hz, dsp, 1.15, 0.38 + idx * 0.07);
        });
        break;
      }

      case 'modalClose': {
        this.fireModalNote(ctx, bus, now, profile.chordHz[1] ?? baseHz * 1.25, dsp, 0.65, 0.4);
        this.fireModalNote(ctx, bus, now + 0.028, profile.chordHz[0] * 0.9, dsp, 0.85, 0.44);
        break;
      }

      case 'themeSwitch':
      case 'success':
      case 'introChime': {
        // Signature musical material arpeggio tailored to each theme's chord & physics
        const stepSec = event === 'introChime' ? 0.056 : 0.042;
        const decayMult = event === 'introChime' ? 2.1 : 1.55;
        profile.chordHz.forEach((hz, idx) => {
          const tNote = now + idx * stepSec;
          if (idx === 0) {
            this.fireNoiseTransient(ctx, bus, tNote, dsp.transientFreqHz, dsp.transientQ, dsp.transientMs, 0.28);
          }
          this.fireModalNote(ctx, bus, tNote, hz, dsp, decayMult, 0.34 + idx * 0.04);
        });
        break;
      }
    }
  }

  /**
   * Optional hybrid layer: blends subtle CC0 Kenney transient sample attack underneath DSP body.
   */
  private triggerHybridSampleLayer(
    ctx: AudioContext,
    buffer: AudioBuffer,
    profile: ThemeSoundProfile,
    event: UiSoundEvent,
    safeVol: number,
    options?: UiSoundPlayOptions,
  ): void {
    const tuning = getEventAcousticTuning(event);
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const pitchMult = options?.pitchMultiplier ?? 1.0;
    const rate = profile.playbackRate * tuning.pitchOffset * pitchMult;
    source.playbackRate.value = Math.max(0.68, Math.min(1.55, rate));

    const extraScale = options?.volumeScale ?? 1.0;
    const finalGain = Math.min(0.45, safeVol * profile.gainTrim * tuning.gainScale * extraScale * 0.42);
    const pan = Math.max(-0.55, Math.min(0.55, options?.pan ?? 0));
    const bus = this.createVoiceBus(ctx, profile, finalGain, pan, options?.spatialEnabled !== false, 0.25);

    source.connect(bus);
    source.start(0);
  }

  play(
    event: UiSoundEvent,
    themeId: StudioThemeId,
    volume = 0.45,
    options?: UiSoundPlayOptions,
  ): boolean {
    const safeVol = Math.max(0, Math.min(1, Number(volume) || 0));
    if (safeVol <= 0.005) return false;

    const tuning = getEventAcousticTuning(event);
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const bucket = event === 'hover' || event === 'sliderTick' ? event : 'action';
    const lastMs = this.lastEventAtMs.get(bucket) ?? 0;
    if (nowMs - lastMs < tuning.minGapMs) return false;
    this.lastEventAtMs.set(bucket, nowMs);

    const ctx = this.ensureContext();
    if (!ctx) return false;

    const profile = getThemeSoundProfile(themeId);
    const mode: UiSoundEngineMode = options?.engineMode === 'hybrid' ? 'hybrid' : 'dsp-synth';

    // Always fire zero-latency procedural physical-modeling DSP synthesis immediately
    this.triggerProceduralDsp(ctx, profile, event, safeVol, options);

    // In Hybrid mode, also layer the curated CC0 Kenney studio micro-transient sample
    if (mode === 'hybrid') {
      const sampleId = profile.samples[event];
      const cached = this.bufferCache.get(sampleId);
      if (cached) {
        this.triggerHybridSampleLayer(ctx, cached, profile, event, safeVol, options);
      } else {
        void this.decodeSample(ctx, sampleId);
      }
    }

    return true;
  }

  dispose(): void {
    this.bufferCache.clear();
    this.decodingInflight.clear();
    this.lastEventAtMs.clear();
    this.masterLimiter = null;
    this.analyser = null;
    this.roomConvolver = null;
    this.noiseBuffer = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const uiSoundEngine = new StudioUiSoundEngine();
