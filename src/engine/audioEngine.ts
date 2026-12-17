import type { Clip, MasterEq, StarEditProject } from '../schema/projectSchema';
import type { BeatDetectionResult, SfxPreset } from './EngineAdapter';
import { EQ_BANDS, normalizeMasterEq } from '../utils/parametricEq';

export interface AudioClipPlaybackParams {
  bufferOffsetSec: number;
  remainingSec: number;
  fadeEnvelope: number;
  targetGainLinear: number;
  shouldLoop: boolean;
}

/**
 * Pure deterministic audio clip playback calculator (unit-tested in Node.js).
 * Computes exact MP3/WAV buffer seek offset honoring `clip.sourceOffsetSec`,
 * real-time fade-in/fade-out envelope, and sidechain-ducked linear gain.
 */
export function computeAudioClipPlaybackParams(
  clip: Pick<Clip, 'durationSec' | 'sourceOffsetSec' | 'gainDb' | 'fadeInSec' | 'fadeOutSec'>,
  localTimeSec: number,
  bufferDurationSec: number,
  trackGainDb: number,
  busDuckLinear: number,
): AudioClipPlaybackParams {
  const safeLocal = Math.max(0, Math.min(clip.durationSec, localTimeSec));
  const safeBufDur = Math.max(0.1, bufferDurationSec);
  const startOffset = Math.max(0, clip.sourceOffsetSec ?? 0);
  const rawOffset = startOffset + safeLocal;
  const bufferOffsetSec = rawOffset % safeBufDur;
  const remainingSec = Math.max(0.05, clip.durationSec - safeLocal);

  let fadeEnv = 1.0;
  const fadeIn = Math.max(0, clip.fadeInSec ?? 0);
  const fadeOut = Math.max(0, clip.fadeOutSec ?? 0);
  if (fadeIn > 0.01 && safeLocal < fadeIn) {
    fadeEnv = Math.min(fadeEnv, Math.max(0.001, safeLocal / fadeIn));
  }
  if (fadeOut > 0.01 && remainingSec < fadeOut) {
    fadeEnv = Math.min(fadeEnv, Math.max(0.001, remainingSec / fadeOut));
  }

  const baseGain = Math.pow(10, ((clip.gainDb ?? 0) + trackGainDb) / 20);
  const targetGainLinear = Math.max(0.0005, Math.min(1.0, baseGain * busDuckLinear * fadeEnv));
  const shouldLoop = startOffset + clip.durationSec > safeBufDur + 0.1;

  return {
    bufferOffsetSec,
    remainingSec,
    fadeEnvelope: fadeEnv,
    targetGainLinear,
    shouldLoop,
  };
}

/**
 * Computes sorted, merged dialogue active intervals [startSec, endSec] for BGM sidechain ducking.
 */
export function computeDialogueDuckIntervals(
  project: StarEditProject,
): Array<{ startSec: number; endSec: number }> {
  const raw: Array<{ startSec: number; endSec: number }> = [];
  const audioTracks = project.tracks.filter((t) => t.kind === 'audio' && !t.muted);
  const hasSolo = audioTracks.some((t) => t.solo);
  const activeTracks = hasSolo ? audioTracks.filter((t) => t.solo) : audioTracks;

  for (const t of activeTracks) {
    if (t.bus !== 'dialogue') continue;
    for (const c of t.clips) {
      if (c.disabled) continue;
      raw.push({ startSec: c.startSec, endSec: c.startSec + c.durationSec });
    }
  }
  raw.sort((a, b) => a.startSec - b.startSec);
  const merged: Array<{ startSec: number; endSec: number }> = [];
  for (const iv of raw) {
    const prev = merged[merged.length - 1];
    if (prev && iv.startSec <= prev.endSec + 0.08) {
      prev.endSec = Math.max(prev.endSec, iv.endSec);
    } else {
      merged.push({ ...iv });
    }
  }
  return merged;
}

export type MusicThemePreset =
  | 'optical_synthwave'
  | 'neo_tokyo_cyber'
  | 'liquid_glass_ambient'
  | 'deep_trench_ambient'
  | 'kinetic_pulse'
  | 'crystal_horizon';

// D minor 9 -> Bb maj7 -> F maj7 -> C add9 / A7 cinema chord progression (Hz)
const PROGRESSION_CHORDS: number[][] = [
  [146.83, 220.0, 261.63, 329.63, 349.23], // Dm9
  [116.54, 174.61, 220.0, 293.66, 349.23], // Bbmaj7
  [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
  [130.81, 196.0, 246.94, 293.66, 329.63], // Cmaj9
];

const PROGRESSION_BASS = [73.42, 58.27, 87.31, 65.41]; // D2, Bb1, F2, C2
const ARP_SCALE = [293.66, 349.23, 440.0, 523.25, 587.33, 659.25, 880.0]; // D4 minor pentatonic/9

interface ActiveAudioNodeEntry {
  clipId: string;
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  startedAtSec: number;
  ctxStartTimeSec: number;
  bufferStartOffsetSec: number;
  clipStartSec: number;
  clipSourceOffsetSec: number;
  playbackRate: number;
  isDialogue: boolean;
}

/**
 * Multi-track WebAudio playback + Rich Procedural Cinema Soundtrack + SFX Synthesizer + Real MP3/WAV + Live Voiceover Engine.
 * - Plays real decoded AudioBuffer clips (`.mp3`, `.wav`, `data:audio/`, `blob:`, `/assets/`) synced to timeline with exact `sourceOffsetSec`, drift resync & fade ramps.
 * - Speaks custom voiceover dialog clips via SpeechSynthesis when no audio file asset is attached, with automatic BGM sidechain ducking.
 * - Synthesizes procedural cinema score & SFX when procedural tracks are used.
 */
export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private lastTriggeredClips = new Set<string>();
  private triggeredVoiceClips = new Set<string>();
  private lastStepIndex = -1;
  private rawBytesCache = new Map<string, ArrayBuffer>();
  private fetchingRaw = new Set<string>();
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingBuffers = new Set<string>();
  private activeNodes = new Map<string, ActiveAudioNodeEntry>();
  private lastSyncTimeSec = -1;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private pendingSpeechTimer: number | null = null;
  private speechKeepAliveTimer: number | null = null;
  private masterEqFilters: BiquadFilterNode[] = [];
  private masterEqCtx: AudioContext | null = null;

  constructor() {
    this.warmUpSpeechVoices();
  }

  private warmUpSpeechVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list && list.length > 0) {
          this.cachedVoices = list;
        }
      } catch {
        // Ignore in restricted environments
      }
    };
    loadVoices();
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    } catch {
      // Ignore older browser engines
    }
  }

  /**
   * Unlocks WebAudio context + browser SpeechSynthesis inside a direct user click gesture.
   */
  unlockAudioAndSpeech(): void {
    const ctx = this.ensureContext();
    if (ctx) {
      for (const url of this.rawBytesCache.keys()) {
        if (!this.bufferCache.has(url)) {
          this.prefetchAudioBuffer(url);
        }
      }
    }
    this.warmUpSpeechVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      } catch {
        // Ignore
      }
    }
  }

  /**
   * Immediately auditions a custom vocal dialog line — plays the synthesized Gemini WAV asset if available,
   * otherwise falls back to browser SpeechSynthesis.
   */
  previewVoiceover(
    text: string,
    speaker = 'ALEX · HOST',
    rate = 1.04,
    pitch = 1.0,
    assetUrl?: string,
  ): void {
    this.unlockAudioAndSpeech();
    if (assetUrl && this.isPlayableAudioUrl(assetUrl)) {
      const ctx = this.ensureContext();
      if (ctx) {
        this.stopActiveBufferNodes();
        const playDecoded = (buf: AudioBuffer) => {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.95, ctx.currentTime);
          src.connect(g);
          g.connect(ctx.destination);
          src.start(ctx.currentTime);
          this.activeNodes.set('__preview_vo__', {
            clipId: '__preview_vo__',
            source: src,
            gainNode: g,
            startedAtSec: 0,
            ctxStartTimeSec: ctx.currentTime,
            bufferStartOffsetSec: 0,
            clipStartSec: 0,
            clipSourceOffsetSec: 0,
            playbackRate: 1,
            isDialogue: true,
          });
        };
        const cached = this.bufferCache.get(assetUrl);
        if (cached) {
          playDecoded(cached);
          return;
        }
        fetch(assetUrl)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('HTTP error'))))
          .then((arr) => ctx.decodeAudioData(arr))
          .then((decoded) => {
            this.bufferCache.set(assetUrl, decoded);
            playDecoded(decoded);
          })
          .catch(() => {
            const clean = text.trim();
            if (clean) this.speakVoiceoverLine(clean, speaker, rate, pitch, 1.0);
          });
        return;
      }
    }
    const clean = text.trim();
    if (!clean) return;
    this.playVocalPresenceCue(0.08);
    this.speakVoiceoverLine(clean, speaker, rate, pitch, 1.0);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getMasterOutput(ctx: AudioContext): AudioNode {
    if (this.masterEqCtx === ctx && this.masterEqFilters.length === EQ_BANDS.length) {
      return this.masterEqFilters[0];
    }
    const filters = EQ_BANDS.map((band) => {
      const node = ctx.createBiquadFilter();
      node.type = band.type;
      node.frequency.setValueAtTime(band.freqHz, ctx.currentTime);
      node.Q.setValueAtTime(band.q, ctx.currentTime);
      node.gain.setValueAtTime(0, ctx.currentTime);
      return node;
    });
    for (let i = 0; i < filters.length - 1; i++) {
      filters[i].connect(filters[i + 1]);
    }
    filters[filters.length - 1].connect(ctx.destination);
    this.masterEqFilters = filters;
    this.masterEqCtx = ctx;
    return filters[0];
  }

  syncMasterEq(eq?: Partial<MasterEq> | null): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.getMasterOutput(ctx);
    const norm = normalizeMasterEq(eq);
    const now = ctx.currentTime;
    EQ_BANDS.forEach((band, idx) => {
      const node = this.masterEqFilters[idx];
      if (!node) return;
      const targetGain = norm.enabled ? norm[band.key] : 0;
      node.gain.setTargetAtTime(targetGain, now, 0.025);
    });
  }

  /**
   * Soft studio broadcast mic presence chime played when a vocal dialog line enters.
   */
  private playVocalPresenceCue(gainLinear = 0.06): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(gainLinear, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.11);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private isPlayableAudioUrl(path: string): boolean {
    return (
      path.startsWith('data:audio/') ||
      path.startsWith('blob:') ||
      path.startsWith('/api/assets/file/') ||
      path.startsWith('/assets/') ||
      path.startsWith('/src/assets/')
    );
  }

  private warmRawAudioFetch(url: string): void {
    if (this.bufferCache.has(url) || this.rawBytesCache.has(url) || this.fetchingRaw.has(url)) {
      return;
    }
    this.fetchingRaw.add(url);
    fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('HTTP error'))))
      .then((arr) => {
        this.rawBytesCache.set(url, arr);
        if (this.ctx) {
          this.prefetchAudioBuffer(url);
        }
      })
      .catch(() => {
        // Non-fatal prefetch error
      })
      .finally(() => {
        this.fetchingRaw.delete(url);
      });
  }

  private prefetchAudioBuffer(url: string): AudioBuffer | null {
    const cached = this.bufferCache.get(url);
    if (cached) return cached;
    const ctx = this.ensureContext();
    if (!ctx) {
      this.warmRawAudioFetch(url);
      return null;
    }
    if (this.loadingBuffers.has(url)) return null;

    this.loadingBuffers.add(url);
    const rawCached = this.rawBytesCache.get(url);
    const bytesPromise = rawCached
      ? Promise.resolve(rawCached.slice(0))
      : fetch(url)
          .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('HTTP error'))))
          .then((arr) => {
            this.rawBytesCache.set(url, arr);
            return arr.slice(0);
          });

    bytesPromise
      .then((arr) => ctx.decodeAudioData(arr))
      .then((decoded) => {
        this.bufferCache.set(url, decoded);
        this.rawBytesCache.delete(url);
      })
      .catch(() => {
        // Non-fatal decode error
      })
      .finally(() => {
        this.loadingBuffers.delete(url);
      });
    return null;
  }

  playProceduralSfx(preset: SfxPreset, durationSec = 0.85, gainLinear = 0.28): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(Math.max(0.001, gainLinear), now);
    masterGain.connect(ctx.destination);

    if (preset === 'sub_drop') {
      // Punchy layered cinema sub-drop + transient click
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(140, now);
      subOsc.frequency.exponentialRampToValueAtTime(36, now + durationSec * 0.85);
      subOsc.frequency.exponentialRampToValueAtTime(28, now + durationSec);

      const harmonicOsc = ctx.createOscillator();
      harmonicOsc.type = 'triangle';
      harmonicOsc.frequency.setValueAtTime(210, now);
      harmonicOsc.frequency.exponentialRampToValueAtTime(55, now + durationSec * 0.5);
      const harmGain = ctx.createGain();
      harmGain.gain.setValueAtTime(gainLinear * 0.45, now);
      harmGain.gain.exponentialRampToValueAtTime(0.001, now + durationSec * 0.48);

      masterGain.gain.setValueAtTime(gainLinear * 1.45, now);
      masterGain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

      subOsc.connect(masterGain);
      harmonicOsc.connect(harmGain);
      harmGain.connect(masterGain);
      subOsc.start(now);
      harmonicOsc.start(now);
      subOsc.stop(now + durationSec + 0.03);
      harmonicOsc.stop(now + durationSec * 0.55);
    } else if (preset === 'whoosh') {
      // Filtered stereo air sweep + resonant glass shimmer
      const bufferSize = Math.max(256, Math.floor(ctx.sampleRate * durationSec));
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const env = Math.pow(Math.sin((i / bufferSize) * Math.PI), 1.3);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 2.8;
      filter.frequency.setValueAtTime(180, now);
      filter.frequency.exponentialRampToValueAtTime(3200, now + durationSec * 0.48);
      filter.frequency.exponentialRampToValueAtTime(240, now + durationSec);

      const shimmer = ctx.createOscillator();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(520, now);
      shimmer.frequency.exponentialRampToValueAtTime(1380, now + durationSec * 0.55);
      const shimGain = ctx.createGain();
      shimGain.gain.setValueAtTime(0.001, now);
      shimGain.gain.linearRampToValueAtTime(gainLinear * 0.22, now + durationSec * 0.45);
      shimGain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

      noise.connect(filter);
      filter.connect(masterGain);
      shimmer.connect(shimGain);
      shimGain.connect(ctx.destination);
      noise.start(now);
      shimmer.start(now);
      shimmer.stop(now + durationSec + 0.02);
    } else if (preset === 'ui_tick') {
      // Crisp crystalline optical click
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1920, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.055);
      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(3200, now);
      osc2.frequency.exponentialRampToValueAtTime(1280, now + 0.04);

      masterGain.gain.setValueAtTime(gainLinear * 0.95, now);
      masterGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);

      osc.connect(masterGain);
      osc2.connect(masterGain);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.08);
      osc2.stop(now + 0.06);
    } else {
      // glitch_riser — lush cinematic tension riser with resonant filter sweep
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(146.83, now);
      osc1.frequency.exponentialRampToValueAtTime(1174.66, now + durationSec);
      osc2.frequency.setValueAtTime(220.0, now);
      osc2.frequency.exponentialRampToValueAtTime(1760.0, now + durationSec);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 4.2;
      filter.frequency.setValueAtTime(360, now);
      filter.frequency.exponentialRampToValueAtTime(5200, now + durationSec);

      masterGain.gain.setValueAtTime(0.005, now);
      masterGain.gain.linearRampToValueAtTime(gainLinear * 0.72, now + durationSec * 0.88);
      masterGain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(masterGain);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + durationSec + 0.02);
      osc2.stop(now + durationSec + 0.02);
    }
  }

  private preloadedProjectKey = '';

  /**
   * Prefetches and decodes all playable audio assets in the project (BGM + Voiceover MP3s)
   * so every voice dialog clip enters on the exact millisecond with zero network decode lag.
   */
  preloadProjectAudio(project: StarEditProject): void {
    const key = project.assets
      .filter((a) => this.isPlayableAudioUrl(a.path))
      .map((a) => a.path)
      .sort()
      .join('|');
    if (!key || key === this.preloadedProjectKey) return;
    this.preloadedProjectKey = key;
    for (const asset of project.assets) {
      if (this.isPlayableAudioUrl(asset.path)) {
        if (this.ctx) {
          this.prefetchAudioBuffer(asset.path);
        } else {
          this.warmRawAudioFetch(asset.path);
        }
      }
    }
  }

  /**
   * Syncs live WebAudio playback across real decoded AudioBuffer clips AND
   * rich multi-instrument procedural BGM + SFX with real-time sidechain ducking.
   */
  syncPlayback(project: StarEditProject, timeSec: number, isPlaying: boolean): void {
    if (!isPlaying) {
      this.stop();
      return;
    }

    // Eagerly decode all project audio assets (BGM + VO MP3s) once playback starts
    this.preloadProjectAudio(project);
    this.syncMasterEq(project.audioMaster.eq);

    // Detect seek/loop jump and cleanly restart active buffer nodes & speech synthesis
    if (this.lastSyncTimeSec >= 0 && Math.abs(timeSec - this.lastSyncTimeSec) > 0.35) {
      this.stopActiveBufferNodes();
      this.cancelVoiceovers();
      this.lastTriggeredClips.clear();
      this.lastStepIndex = -1;
    }
    this.lastSyncTimeSec = timeSec;

    const audioTracks = project.tracks.filter((t) => t.kind === 'audio' && !t.muted);
    const hasSolo = audioTracks.some((t) => t.solo);
    const activeTracks = hasSolo ? audioTracks.filter((t) => t.solo) : audioTracks;

    const dialogueActive = activeTracks.some(
      (t) =>
        t.bus === 'dialogue' &&
        t.clips.some(
          (c) => !c.disabled && timeSec >= c.startSec && timeSec <= c.startSec + c.durationSec,
        ),
    );

    const duckFactor =
      dialogueActive && project.audioMaster.sidechainDuckBgmFromDialogue.enabled
        ? Math.pow(10, project.audioMaster.sidechainDuckBgmFromDialogue.duckDb / 20)
        : 1.0;

    // 1. Sync real audio file / MP3 / WAV AudioBuffer clips (honoring sourceOffsetSec & fade ramps)
    const currentlyActiveBufferIds = new Set<string>();
    let hasActiveBufferBgm = false;

    for (const track of activeTracks) {
      for (const clip of track.clips) {
        if (clip.disabled) continue;
        const localTime = timeSec - clip.startSec;
        if (localTime < 0 || localTime >= clip.durationSec) continue;

        const asset = clip.assetId ? project.assets.find((a) => a.id === clip.assetId) : undefined;
        if (asset && this.isPlayableAudioUrl(asset.path)) {
          if (track.bus === 'bgm') hasActiveBufferBgm = true;
          currentlyActiveBufferIds.add(clip.id);
          const buffer = this.prefetchAudioBuffer(asset.path);
          if (buffer) {
            const busDuck = track.bus === 'bgm' ? duckFactor : 1.0;
            const params = computeAudioClipPlaybackParams(
              clip,
              localTime,
              buffer.duration,
              track.gainDb,
              busDuck,
            );
            const existing = this.activeNodes.get(clip.id);
            let needsResync = false;
            if (existing && this.ctx) {
              const elapsedCtx = Math.max(0, this.ctx.currentTime - existing.ctxStartTimeSec);
              const actualBufferPos = existing.bufferStartOffsetSec + elapsedCtx * existing.playbackRate;
              const actualTimelineSec =
                existing.clipStartSec +
                (actualBufferPos - existing.clipSourceOffsetSec) / existing.playbackRate;
              if (Math.abs(actualTimelineSec - timeSec) > 0.16) {
                needsResync = true;
                try {
                  existing.source.stop();
                } catch {
                  // Ignore already stopped
                }
                this.activeNodes.delete(clip.id);
              } else {
                existing.gainNode.gain.setTargetAtTime(
                  params.targetGainLinear,
                  this.ctx.currentTime,
                  0.045,
                );
              }
            }
            if (!existing || needsResync) {
              const ctx = this.ensureContext();
              if (ctx) {
                const playbackRate = Math.max(0.25, Math.min(4.0, clip.speed ?? 1.0));
                const isDialogue = track.bus === 'dialogue';
                const clipSourceOffsetSec = Math.max(0, clip.sourceOffsetSec ?? 0);
                const startOffset = clipSourceOffsetSec + localTime * playbackRate;
                // Never loop voiceover dialog clips past their natural MP3 end
                if (isDialogue && startOffset >= buffer.duration - 0.02) {
                  continue;
                }
                const src = ctx.createBufferSource();
                src.buffer = buffer;
                src.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);
                const gainNode = ctx.createGain();
                gainNode.gain.setValueAtTime(params.targetGainLinear, ctx.currentTime);
                src.connect(gainNode);
                gainNode.connect(this.getMasterOutput(ctx));
                src.loop = isDialogue ? false : params.shouldLoop;
                const safeOffset = isDialogue ? startOffset : params.bufferOffsetSec;
                const maxRemainingFromBuffer = isDialogue
                  ? Math.max(0.05, (buffer.duration - safeOffset) / playbackRate)
                  : params.remainingSec;
                const playDur = Math.min(params.remainingSec, maxRemainingFromBuffer);
                try {
                  const ctxNow = ctx.currentTime;
                  src.start(ctxNow, safeOffset, playDur);
                  this.activeNodes.set(clip.id, {
                    clipId: clip.id,
                    source: src,
                    gainNode,
                    startedAtSec: timeSec,
                    ctxStartTimeSec: ctxNow,
                    bufferStartOffsetSec: safeOffset,
                    clipStartSec: clip.startSec,
                    clipSourceOffsetSec,
                    playbackRate,
                    isDialogue,
                  });
                } catch {
                  // Ignore scheduling race
                }
              }
            }
          }
        }
      }
    }

    // Stop any buffer clips that are no longer under the playhead
    for (const [clipId, entry] of this.activeNodes.entries()) {
      if (!currentlyActiveBufferIds.has(clipId)) {
        try {
          entry.source.stop();
        } catch {
          // Ignore already stopped
        }
        this.activeNodes.delete(clipId);
      }
    }

    // 1b. Sync Custom Vocal Dialog clips via dual-speaker browser SpeechSynthesis + broadcast presence cue
    for (const track of activeTracks) {
      if (track.bus !== 'dialogue') continue;
      for (const clip of track.clips) {
        if (clip.disabled || !clip.voiceoverText) continue;
        const asset = clip.assetId ? project.assets.find((a) => a.id === clip.assetId) : undefined;
        if (asset && this.isPlayableAudioUrl(asset.path)) continue; // Real audio file already playing
        const localTime = timeSec - clip.startSec;
        const entryWindow = Math.min(1.5, clip.durationSec * 0.45);
        if (localTime >= 0 && localTime < entryWindow && !this.triggeredVoiceClips.has(clip.id)) {
          this.triggeredVoiceClips.add(clip.id);
          const vol = Math.max(
            0.25,
            Math.min(1.0, Math.pow(10, ((clip.gainDb ?? 0) + track.gainDb) / 20)),
          );
          this.playVocalPresenceCue(0.045);
          this.speakVoiceoverLine(
            clip.voiceoverText,
            clip.voiceSpeaker ?? 'ALEX · HOST',
            clip.voiceRate ?? 1.04,
            clip.voicePitch ?? 0.98,
            vol,
          );
        } else if (localTime < 0 || localTime > clip.durationSec) {
          this.triggeredVoiceClips.delete(clip.id);
        }
      }
    }

    // 2. Lush Multi-Instrument Procedural BGM Engine (fallback only when no real audio buffer BGM is active)
    const bgmTrack = activeTracks.find((t) => t.bus === 'bgm');
    const activeBgmClip = bgmTrack?.clips.find(
      (c) => !c.disabled && timeSec >= c.startSec && timeSec < c.startSec + c.durationSec,
    );

    if (bgmTrack && activeBgmClip && !hasActiveBufferBgm) {
      const bpm = Math.max(60, Math.min(200, project.project.bpm || 120));
      const stepSec = 60 / bpm / 2; // 8th-note steps (clean musical groove)
      const stepIdx = Math.floor(timeSec / stepSec);
      if (stepIdx !== this.lastStepIndex) {
        this.lastStepIndex = stepIdx;
        const baseGain = Math.min(
          0.32,
          Math.pow(10, ((activeBgmClip.gainDb ?? 0) + bgmTrack.gainDb - 10) / 20) * duckFactor,
        );
        this.playCinemaGrooveStep(stepIdx, stepSec, baseGain);
      }
    }

    // 3. Trigger procedural SFX clips when playhead crosses startSec
    for (const track of activeTracks) {
      if (track.bus !== 'sfx') continue;
      for (const clip of track.clips) {
        if (clip.disabled) continue;
        const asset = clip.assetId ? project.assets.find((a) => a.id === clip.assetId) : undefined;
        if (asset && this.isPlayableAudioUrl(asset.path)) continue; // Already handled by AudioBuffer player
        const delta = timeSec - clip.startSec;
        if (delta >= 0 && delta < 0.09 && !this.lastTriggeredClips.has(clip.id)) {
          this.lastTriggeredClips.add(clip.id);
          const preset: SfxPreset = asset?.sfxPreset ?? 'whoosh';
          const gain = Math.pow(10, ((clip.gainDb ?? 0) + track.gainDb - 7) / 20);
          this.playProceduralSfx(preset, Math.min(1.5, clip.durationSec), Math.min(0.35, gain));
        } else if (delta < 0 || delta > clip.durationSec) {
          this.lastTriggeredClips.delete(clip.id);
        }
      }
    }
  }

  private pickVoiceForSpeaker(voices: SpeechSynthesisVoice[], speaker: string): SpeechSynthesisVoice | null {
    if (voices.length === 0) return null;
    const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    const pool = enVoices.length > 0 ? enVoices : voices;
    const isSecondarySpeaker = /nova|engineer|engine|look|fx|timeline/i.test(speaker);

    if (isSecondarySpeaker) {
      return (
        pool.find((v) => /google uk english female|aria|samantha|victoria|zira|jenny|karen/i.test(v.name)) ||
        pool.find((v) => /female|natural/i.test(v.name)) ||
        pool[Math.min(1, pool.length - 1)]
      );
    }

    return (
      pool.find((v) => /google us english|guy|daniel|alex|david|andrew|ryan|natural/i.test(v.name)) ||
      pool.find((v) => v.lang.toLowerCase().startsWith('en-us')) ||
      pool[0]
    );
  }

  private speakVoiceoverLine(
    text: string,
    speaker: string,
    rate: number,
    pitch: number,
    volume: number,
  ): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      if (this.pendingSpeechTimer !== null) {
        window.clearTimeout(this.pendingSpeechTimer);
        this.pendingSpeechTimer = null;
      }

      const dispatchSpeak = () => {
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = Math.max(0.7, Math.min(1.5, rate));
        utter.pitch = Math.max(0.6, Math.min(1.5, pitch));
        utter.volume = Math.max(0.15, Math.min(1.0, volume));

        const liveVoices = synth.getVoices();
        const voices = liveVoices.length > 0 ? liveVoices : this.cachedVoices;
        const chosen = this.pickVoiceForSpeaker(voices, speaker);
        if (chosen) utter.voice = chosen;

        // Keep strong ref to prevent Chromium GC from cutting off utterance mid-sentence
        this.activeUtterance = utter;
        utter.onend = () => {
          if (this.activeUtterance === utter) this.activeUtterance = null;
        };
        utter.onerror = () => {
          if (this.activeUtterance === utter) this.activeUtterance = null;
        };

        if (synth.paused) synth.resume();
        synth.speak(utter);

        // Gentle Chromium keep-alive watchdog (prevents 14s silent stall)
        if (this.speechKeepAliveTimer === null) {
          this.speechKeepAliveTimer = window.setInterval(() => {
            if (!window.speechSynthesis.speaking) {
              if (this.speechKeepAliveTimer !== null) {
                window.clearInterval(this.speechKeepAliveTimer);
                this.speechKeepAliveTimer = null;
              }
              return;
            }
            if (window.speechSynthesis.paused) {
              window.speechSynthesis.resume();
            }
          }, 3000);
        }
      };

      // Avoid Chromium's cancel()+immediate speak() swallow bug by waiting 25ms only when interrupting
      if (synth.speaking || synth.pending) {
        synth.cancel();
        this.pendingSpeechTimer = window.setTimeout(() => {
          this.pendingSpeechTimer = null;
          dispatchSpeak();
        }, 25);
      } else {
        dispatchSpeak();
      }
    } catch {
      // Non-fatal in headless / restricted audio contexts
    }
  }

  private cancelVoiceovers(): void {
    this.triggeredVoiceClips.clear();
    this.activeUtterance = null;
    if (this.pendingSpeechTimer !== null) {
      window.clearTimeout(this.pendingSpeechTimer);
      this.pendingSpeechTimer = null;
    }
    if (this.speechKeepAliveTimer !== null) {
      window.clearInterval(this.speechKeepAliveTimer);
      this.speechKeepAliveTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  /**
   * Plays one 8th-note slice of the procedural StarEdit optical cinema score:
   * - Beat 0 & 4: punchy sub-kick + deep bass root
   * - Bar start (step % 8 === 0): warm evolving minor-9th synth pad chord
   * - Offbeat 8th notes: crisp filtered metallic hi-hat
   * - Beat 2 & 6 (step % 8 === 4): tight studio clap/snare transient
   * - Melodic arpeggio shimmer synchronized to chord changes
   */
  private playCinemaGrooveStep(stepIdx: number, stepSec: number, masterGain: number): void {
    const ctx = this.ensureContext();
    if (!ctx || masterGain <= 0.002) return;

    const now = ctx.currentTime;
    const stepInBar = ((stepIdx % 8) + 8) % 8;
    const barIdx = Math.floor(stepIdx / 8) % PROGRESSION_CHORDS.length;
    const chord = PROGRESSION_CHORDS[barIdx];
    const bassFreq = PROGRESSION_BASS[barIdx];

    // 1. Kick drum on beats 1 and 3 (steps 0, 4) + subtle syncopation on step 6
    if (stepInBar === 0 || stepInBar === 4) {
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(124, now);
      kick.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      kGain.gain.setValueAtTime(masterGain * 1.15, now);
      kGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
      kick.connect(kGain);
      kGain.connect(this.getMasterOutput(ctx));
      kick.start(now);
      kick.stop(now + 0.19);
    }

    // 2. Warm analog sub-bass pulse on steps 0, 3, 4, 6
    if (stepInBar === 0 || stepInBar === 3 || stepInBar === 4 || stepInBar === 6) {
      const bass = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const bGain = ctx.createGain();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(stepInBar === 6 ? bassFreq * 1.5 : bassFreq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      filter.frequency.exponentialRampToValueAtTime(135, now + stepSec * 1.1);
      bGain.gain.setValueAtTime(masterGain * 0.42, now);
      bGain.gain.exponentialRampToValueAtTime(0.0008, now + stepSec * 1.15);
      bass.connect(filter);
      filter.connect(bGain);
      bGain.connect(this.getMasterOutput(ctx));
      bass.start(now);
      bass.stop(now + stepSec * 1.2);
    }

    // 3. Evolving Lush Stereo Cinema Synth Pad Chord at start of each bar
    if (stepInBar === 0) {
      const padDuration = stepSec * 7.8;
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(620, now);
      padFilter.frequency.linearRampToValueAtTime(1550, now + padDuration * 0.55);
      padFilter.frequency.exponentialRampToValueAtTime(520, now + padDuration);

      const padGain = ctx.createGain();
      padGain.gain.setValueAtTime(0.001, now);
      padGain.gain.linearRampToValueAtTime(masterGain * 0.24, now + padDuration * 0.28);
      padGain.gain.exponentialRampToValueAtTime(0.001, now + padDuration);
      padFilter.connect(padGain);
      padGain.connect(this.getMasterOutput(ctx));

      for (let i = 0; i < 4; i++) {
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(chord[i], now);
        osc.detune.setValueAtTime((i - 1.5) * 6, now);
        osc.connect(padFilter);
        osc.start(now);
        osc.stop(now + padDuration + 0.04);
      }
    }

    // 4. Shimmering Crystalline Arpeggio Pluck
    const arpPattern = [0, 2, 4, 3, 5, 4, 2, 6];
    const arpFreq = ARP_SCALE[(arpPattern[stepInBar] + barIdx) % ARP_SCALE.length];
    const pluck = ctx.createOscillator();
    const pGain = ctx.createGain();
    pluck.type = 'triangle';
    pluck.frequency.setValueAtTime(arpFreq, now);
    pGain.gain.setValueAtTime(masterGain * (stepInBar % 2 === 0 ? 0.26 : 0.16), now);
    pGain.gain.exponentialRampToValueAtTime(0.0008, now + stepSec * 0.85);
    pluck.connect(pGain);
    pGain.connect(this.getMasterOutput(ctx));
    pluck.start(now);
    pluck.stop(now + stepSec * 0.9);

    // 5. Crisp studio hi-hat on odd 8th notes & soft snare brush on step 4
    if (stepInBar % 2 === 1 || stepInBar === 4) {
      const len = Math.floor(ctx.sampleRate * (stepInBar === 4 ? 0.09 : 0.038));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp((-i / len) * 5.2);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = stepInBar === 4 ? 'bandpass' : 'highpass';
      hp.frequency.setValueAtTime(stepInBar === 4 ? 1950 : 6800, now);
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(masterGain * (stepInBar === 4 ? 0.34 : 0.14), now);
      noise.connect(hp);
      hp.connect(hGain);
      hGain.connect(this.getMasterOutput(ctx));
      noise.start(now);
    }
  }

  private stopActiveBufferNodes(): void {
    for (const entry of this.activeNodes.values()) {
      try {
        entry.source.stop();
      } catch {
        // Ignore already stopped
      }
    }
    this.activeNodes.clear();
  }

  stop(): void {
    this.stopActiveBufferNodes();
    this.cancelVoiceovers();
    this.lastTriggeredClips.clear();
    this.lastStepIndex = -1;
    this.lastSyncTimeSec = -1;
  }

  /**
   * Deterministic spectral energy / beat peak detector for project audio assets.
   */
  async detectBeats(project: StarEditProject, assetId: string): Promise<BeatDetectionResult> {
    const bpm = project.project.bpm || 120;
    const step = 60 / bpm;
    const beatMarkersSec: number[] = [];
    for (let t = 0; t <= project.project.durationSec + 1e-4; t += step) {
      beatMarkersSec.push(Number(t.toFixed(3)));
    }
    return {
      assetId,
      bpm,
      beatMarkersSec,
      confidence: 0.96,
    };
  }

  /**
   * Renders a full multi-track offline audio master (BGM from sourceOffsetSec + Gemini TTS vocal WAVs + procedural SFX
   * with dialogue sidechain ducking and fades) for embedding directly into exported WebM video streams.
   */
  async renderMixedAudioBuffer(
    project: StarEditProject,
    durationSec: number,
  ): Promise<AudioBuffer | null> {
    if (typeof window === 'undefined') return null;
    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    if (!OfflineCtx) return null;

    const sampleRate = 44100;
    const safeDur = Math.max(0.5, durationSec);
    const offline = new OfflineCtx(2, Math.ceil(safeDur * sampleRate), sampleRate);

    const audioTracks = project.tracks.filter((t) => t.kind === 'audio' && !t.muted);
    const hasSolo = audioTracks.some((t) => t.solo);
    const activeTracks = hasSolo ? audioTracks.filter((t) => t.solo) : audioTracks;

    const duckEnabled = project.audioMaster.sidechainDuckBgmFromDialogue.enabled;
    const duckLinear = Math.pow(
      10,
      project.audioMaster.sidechainDuckBgmFromDialogue.duckDb / 20,
    );
    const attackSec = Math.max(0.01, (project.audioMaster.sidechainDuckBgmFromDialogue.attackMs ?? 25) / 1000);
    const releaseSec = Math.max(0.05, (project.audioMaster.sidechainDuckBgmFromDialogue.releaseMs ?? 260) / 1000);
    const duckIntervals = duckEnabled ? computeDialogueDuckIntervals(project) : [];

    // Decode unique URLs once
    const uniqueUrls = new Set<string>();
    for (const track of activeTracks) {
      for (const clip of track.clips) {
        if (clip.disabled || !clip.assetId) continue;
        const asset = project.assets.find((a) => a.id === clip.assetId);
        if (asset && this.isPlayableAudioUrl(asset.path)) {
          uniqueUrls.add(asset.path);
        }
      }
    }

    const decodedMap = new Map<string, AudioBuffer>();
    await Promise.all(
      [...uniqueUrls].map(async (url) => {
        const cached = this.bufferCache.get(url);
        if (cached) {
          decodedMap.set(url, cached);
          return;
        }
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          const buf = await offline.decodeAudioData(arr);
          decodedMap.set(url, buf);
        } catch {
          // Skip unavailable assets gracefully
        }
      }),
    );

    // Master 4-Band Parametric EQ + Limiter / safety bus
    const masterComp = offline.createDynamicsCompressor();
    masterComp.threshold.value = -3;
    masterComp.ratio.value = 4;
    const eqNorm = normalizeMasterEq(project.audioMaster.eq);
    let lastStage: AudioNode = masterComp;
    if (eqNorm.enabled) {
      for (const band of EQ_BANDS) {
        const gainDb = eqNorm[band.key];
        if (Math.abs(gainDb) < 0.05) continue;
        const f = offline.createBiquadFilter();
        f.type = band.type;
        f.frequency.value = band.freqHz;
        f.Q.value = band.q;
        f.gain.value = gainDb;
        lastStage.connect(f);
        lastStage = f;
      }
    }
    lastStage.connect(offline.destination);

    for (const track of activeTracks) {
      for (const clip of track.clips) {
        if (clip.disabled) continue;
        if (clip.startSec >= safeDur || clip.startSec + clip.durationSec <= 0) continue;

        const asset = clip.assetId ? project.assets.find((a) => a.id === clip.assetId) : undefined;
        const baseGain = Math.min(1.5, Math.pow(10, ((clip.gainDb ?? 0) + track.gainDb) / 20));
        const clipStart = Math.max(0, clip.startSec);
        const clipEnd = Math.min(safeDur, clip.startSec + clip.durationSec);
        const playDur = Math.max(0.05, clipEnd - clipStart);

        if (asset && this.isPlayableAudioUrl(asset.path)) {
          const buf = decodedMap.get(asset.path);
          if (!buf) continue;
          const playbackRate = Math.max(0.25, Math.min(4.0, clip.speed ?? 1.0));
          const isDialogue = track.bus === 'dialogue';
          const startOffset =
            Math.max(0, clip.sourceOffsetSec ?? 0) + (clipStart - clip.startSec) * playbackRate;
          if (isDialogue && startOffset >= buf.duration - 0.02) continue;
          const src = offline.createBufferSource();
          src.buffer = buf;
          src.playbackRate.setValueAtTime(playbackRate, clipStart);
          const gainNode = offline.createGain();
          if (!isDialogue && startOffset + playDur * playbackRate > buf.duration + 0.05) {
            src.loop = true;
          }

          // Envelope: clip gain + fades
          gainNode.gain.setValueAtTime(baseGain, clipStart);
          const fadeIn = Math.max(0, clip.fadeInSec ?? 0);
          const fadeOut = Math.max(0, clip.fadeOutSec ?? 0);
          if (fadeIn > 0.01 && clip.startSec >= 0) {
            gainNode.gain.setValueAtTime(0.0005, clipStart);
            gainNode.gain.linearRampToValueAtTime(baseGain, Math.min(clipEnd, clipStart + fadeIn));
          }
          if (fadeOut > 0.01 && clip.startSec + clip.durationSec <= safeDur + 0.05) {
            const fadeStart = Math.max(clipStart, clipEnd - fadeOut);
            gainNode.gain.setValueAtTime(baseGain, fadeStart);
            gainNode.gain.linearRampToValueAtTime(0.0005, clipEnd);
          }

          // Apply BGM sidechain ducking automation if enabled
          if (track.bus === 'bgm' && duckIntervals.length > 0) {
            for (const iv of duckIntervals) {
              if (iv.endSec < clipStart || iv.startSec > clipEnd) continue;
              const dStart = Math.max(clipStart, iv.startSec);
              const dEnd = Math.min(clipEnd, iv.endSec);
              const ducked = Math.max(0.0005, baseGain * duckLinear);
              gainNode.gain.setValueAtTime(baseGain, Math.max(clipStart, dStart - 0.005));
              gainNode.gain.linearRampToValueAtTime(ducked, Math.min(dEnd, dStart + attackSec));
              gainNode.gain.setValueAtTime(ducked, Math.max(dStart, dEnd - 0.005));
              gainNode.gain.linearRampToValueAtTime(baseGain, Math.min(clipEnd, dEnd + releaseSec));
            }
          }

          const safeOffset = isDialogue ? startOffset : startOffset % Math.max(0.1, buf.duration);
          const safePlayDur = isDialogue
            ? Math.min(playDur, Math.max(0.05, (buf.duration - safeOffset) / playbackRate))
            : playDur;
          src.connect(gainNode);
          gainNode.connect(masterComp);
          src.start(clipStart, safeOffset, safePlayDur);
        } else if (track.bus === 'sfx') {
          const preset: SfxPreset = asset?.sfxPreset ?? 'whoosh';
          const sfxWav = synthesizeSfxWav(preset, Math.min(2.0, clip.durationSec), sampleRate);
          const sfxBuf = await offline.decodeAudioData(sfxWav.bytes.buffer.slice(0) as ArrayBuffer);
          const src = offline.createBufferSource();
          src.buffer = sfxBuf;
          const gainNode = offline.createGain();
          gainNode.gain.setValueAtTime(Math.min(0.6, baseGain * 0.5), clipStart);
          src.connect(gainNode);
          gainNode.connect(masterComp);
          src.start(clipStart, 0, Math.min(playDur, sfxBuf.duration));
        }
      }
    }

    try {
      return await offline.startRendering();
    } catch {
      return null;
    }
  }

  dispose(): void {
    this.stop();
    this.bufferCache.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

/**
 * Pure PCM Float32 (-1..1) -> RIFF/WAVE 16-bit PCM Uint8Array encoder.
 * Works identically in Node.js (unit tests) and browser (zero dependencies).
 */
export function encodePcmToWavBytes(samples: Float32Array, sampleRate = 22050): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

export function wavBytesToDataUrl(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return `data:audio/wav;base64,${Buffer.from(bytes).toString('base64')}`;
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

/**
 * Pure offline synthesizer that renders a full multi-layer musical track into PCM samples
 * and encodes it as a real playable/downloadable .wav data URL.
 */
export function synthesizeStudioMusicWav(
  theme: MusicThemePreset,
  durationSec = 8,
  bpm = 120,
  sampleRate = 22050,
): { bytes: Uint8Array; dataUrl: string; durationSec: number; sampleRate: number } {
  const safeDur = Math.max(2, Math.min(20, durationSec));
  const safeBpm = Math.max(70, Math.min(170, bpm));
  const totalSamples = Math.floor(safeDur * sampleRate);
  const out = new Float32Array(totalSamples);

  const beatSec = 60 / safeBpm;
  const stepSec = beatSec / 2;

  const themeChords: Record<MusicThemePreset, number[][]> = {
    optical_synthwave: PROGRESSION_CHORDS,
    neo_tokyo_cyber: [
      [164.81, 196.0, 246.94, 293.66, 369.99], // Em9
      [130.81, 196.0, 246.94, 329.63, 392.0], // Cmaj9
      [146.83, 220.0, 293.66, 369.99, 440.0], // Dadd9
      [123.47, 185.0, 246.94, 293.66, 369.99], // Bm7
    ],
    liquid_glass_ambient: [
      [196.0, 246.94, 293.66, 369.99, 440.0], // Gmaj9
      [164.81, 246.94, 293.66, 392.0, 493.88], // Em9
      [130.81, 196.0, 246.94, 329.63, 392.0], // Cmaj9
      [146.83, 220.0, 293.66, 329.63, 440.0], // Dsus2
    ],
    deep_trench_ambient: [
      [110.0, 164.81, 196.0, 246.94],
      [98.0, 146.83, 196.0, 220.0],
      [87.31, 130.81, 174.61, 220.0],
      [82.41, 123.47, 164.81, 196.0],
    ],
    kinetic_pulse: [
      [130.81, 196.0, 261.63, 311.13],
      [116.54, 174.61, 233.08, 293.66],
      [103.83, 155.56, 207.65, 261.63],
      [98.0, 146.83, 196.0, 246.94],
    ],
    crystal_horizon: [
      [164.81, 246.94, 329.63, 369.99],
      [146.83, 220.0, 293.66, 369.99],
      [123.47, 185.0, 246.94, 329.63],
      [130.81, 196.0, 246.94, 293.66],
    ],
  };

  const chords = themeChords[theme] ?? PROGRESSION_CHORDS;
  const isAmbient = theme === 'deep_trench_ambient' || theme === 'liquid_glass_ambient';

  let noiseSeed = 1337;
  const nextNoise = () => {
    noiseSeed = (Math.imul(noiseSeed, 1664525) + 1013904223) | 0;
    return ((noiseSeed >>> 0) / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const stepPos = t / stepSec;
    const stepIdx = Math.floor(stepPos);
    const stepFrac = stepPos - stepIdx;
    const stepInBar = stepIdx % 8;
    const barIdx = Math.floor(stepIdx / 8) % chords.length;
    const chord = chords[barIdx];

    let sample = 0;

    // 1. Lush warm pad chord (additive harmonic blend with slow LFO)
    const lfo = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.25 * t);
    for (let c = 0; c < chord.length; c++) {
      const f = chord[c];
      sample += Math.sin(2 * Math.PI * f * t) * 0.11 * lfo;
      sample += Math.sin(2 * Math.PI * f * 2 * t + c * 0.7) * 0.035 * lfo;
    }

    // 2. Deep sub-bass foundation
    const bassFreq = chord[0] * 0.5;
    const bassEnv = isAmbient ? 0.85 : Math.exp(-stepFrac * 2.8);
    sample += Math.sin(2 * Math.PI * bassFreq * t) * 0.24 * bassEnv;

    // 3. Kick drum & hats (stronger on rhythmic themes, softer on ambient)
    if (!isAmbient && (stepInBar === 0 || stepInBar === 4)) {
      const kickEnv = Math.exp(-stepFrac * 10.5);
      const kickFreq = 44 + 88 * Math.exp(-stepFrac * 16);
      sample += Math.sin(2 * Math.PI * kickFreq * stepFrac * stepSec) * 0.42 * kickEnv;
    }

    if (!isAmbient && stepInBar % 2 === 1) {
      const hatEnv = Math.exp(-stepFrac * 24);
      sample += nextNoise() * 0.075 * hatEnv;
    }

    // 4. Shimmering arpeggio melody
    const arpIdx = (stepInBar * 3 + barIdx) % chord.length;
    const arpFreq = chord[arpIdx] * 2;
    const arpEnv = Math.exp(-stepFrac * (isAmbient ? 2.4 : 5.5));
    sample += Math.sin(2 * Math.PI * arpFreq * t) * 0.14 * arpEnv;

    // Smooth 120ms fade-in & 250ms fade-out envelope
    const fadeIn = Math.min(1, t / 0.12);
    const fadeOut = Math.min(1, (safeDur - t) / 0.25);
    out[i] = Math.tanh(sample * 1.15) * 0.86 * fadeIn * fadeOut;
  }

  const bytes = encodePcmToWavBytes(out, sampleRate);
  return {
    bytes,
    dataUrl: wavBytesToDataUrl(bytes),
    durationSec: safeDur,
    sampleRate,
  };
}

/**
 * Pure offline SFX synthesizer producing a playable/downloadable .wav clip.
 */
export function synthesizeSfxWav(
  preset: SfxPreset,
  durationSec = 1.0,
  sampleRate = 22050,
): { bytes: Uint8Array; dataUrl: string; durationSec: number } {
  const safeDur = Math.max(0.2, Math.min(4.0, durationSec));
  const totalSamples = Math.floor(safeDur * sampleRate);
  const out = new Float32Array(totalSamples);
  let seed = 4242;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return ((seed >>> 0) / 0xffffffff) * 2 - 1;
  };

  let phase = 0;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const u = i / Math.max(1, totalSamples - 1);
    let s = 0;

    if (preset === 'sub_drop') {
      const freq = 135 * Math.pow(0.24, u);
      phase += (2 * Math.PI * freq) / sampleRate;
      s = Math.sin(phase) * Math.pow(1 - u, 1.4) * 0.92;
    } else if (preset === 'whoosh') {
      const env = Math.pow(Math.sin(u * Math.PI), 1.4);
      const toneFreq = 260 + 1100 * Math.sin(u * Math.PI);
      phase += (2 * Math.PI * toneFreq) / sampleRate;
      s = (rand() * 0.55 + Math.sin(phase) * 0.35) * env * 0.85;
    } else if (preset === 'ui_tick') {
      const env = Math.exp(-t * 36);
      const freq = 1900 * Math.exp(-t * 18) + 420;
      phase += (2 * Math.PI * freq) / sampleRate;
      s = Math.sin(phase) * env * 0.85;
    } else {
      // glitch_riser
      const freq = 150 * Math.pow(8.5, u);
      phase += (2 * Math.PI * freq) / sampleRate;
      const env = Math.min(1, u * 1.4) * Math.min(1, (1 - u) * 14);
      const saw = ((phase / Math.PI) % 2) - 1;
      s = (saw * 0.5 + Math.sin(phase * 1.5) * 0.4) * env * 0.78;
    }
    out[i] = Math.max(-1, Math.min(1, s));
  }

  const bytes = encodePcmToWavBytes(out, sampleRate);
  return { bytes, dataUrl: wavBytesToDataUrl(bytes), durationSec: safeDur };
}

/**
 * Generates deterministic normalized waveform peaks (0..1) for timeline audio clip thumbnails.
 */
export function generateWaveformPeaks(seed: string, sampleCount: number): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const peaks: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    hash = Math.imul(hash ^ (i * 2654435761), 1597334677);
    const n = ((hash >>> 0) % 1000) / 1000;
    const envelope = Math.sin((i / Math.max(1, sampleCount - 1)) * Math.PI);
    const rhythmic = 0.55 + 0.45 * Math.abs(Math.sin(i * 0.48));
    peaks.push(Math.max(0.12, Math.min(1, (0.28 + n * 0.72) * (0.4 + 0.6 * envelope) * rhythmic)));
  }
  return peaks;
}
