import type { StarEditProject } from '../schema/projectSchema';

export interface StereoMeterState {
  leftDb: number;
  rightDb: number;
  leftNorm: number;
  rightNorm: number;
  peakDb: number;
  isDucking: boolean;
  duckDb: number;
  clipWarning: boolean;
  activeVoices: number;
}

export type AudioBusStatus = 'soloed' | 'muted' | 'solo-dim' | 'ducked' | 'active' | 'idle';

export interface AudioBusTelemetry {
  trackId: string;
  name: string;
  bus: 'dialogue' | 'bgm' | 'sfx' | 'master';
  gainDb: number;
  muted: boolean;
  solo: boolean;
  suppressedBySolo: boolean;
  audible: boolean;
  activeAtPlayhead: boolean;
  isDucked: boolean;
  duckDb: number;
  levelDb: number;
  meterPct: number;
  status: AudioBusStatus;
}

export interface AudioBusSnapshot {
  buses: AudioBusTelemetry[];
  hasSolo: boolean;
  soloCount: number;
  mutedCount: number;
  audibleDialogueActive: boolean;
  duckingActive: boolean;
  duckDb: number;
}

const FLOOR_DB = -48;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDb(lin: number): number {
  if (lin <= 0.0001) return FLOOR_DB;
  return clamp(20 * Math.log10(lin), FLOOR_DB, 0);
}

function dbToNorm(db: number): number {
  return clamp((db - FLOOR_DB) / Math.abs(FLOOR_DB), 0, 1);
}

function getEqMaxBoostDb(project: StarEditProject): number {
  const eq = project.audioMaster.eq;
  if (!eq || !eq.enabled) return 0;
  return Math.max(0, eq.lowDb, eq.lowMidDb, eq.presenceDb, eq.airDb);
}

function computeClipEnvelope(
  bus: string | undefined,
  localSec: number,
  timeSec: number,
  beatPhase: number,
): { envL: number; envR: number } {
  if (bus === 'dialogue') {
    const syllable = 0.56 + 0.44 * Math.abs(Math.sin(localSec * 9.4) * Math.cos(localSec * 3.7));
    return {
      envL: syllable * (0.96 + 0.04 * Math.sin(timeSec * 5.1)),
      envR: syllable * (0.96 + 0.04 * Math.cos(timeSec * 4.7)),
    };
  }
  if (bus === 'sfx') {
    const transient = Math.exp(-localSec * 3.4);
    return {
      envL: 0.45 + 0.85 * transient,
      envR: 0.42 + 0.88 * transient,
    };
  }
  // Musical BGM groove synced to project BPM with subtle L/R stereo width
  const kick = Math.pow(Math.max(0, 1 - (beatPhase % 1) * 2.4), 1.6);
  const swellL = 0.62 + 0.34 * kick + 0.14 * Math.sin(timeSec * 2.9);
  const swellR = 0.62 + 0.34 * kick + 0.14 * Math.cos(timeSec * 3.3 + 0.7);
  return {
    envL: clamp(swellL, 0.25, 1.18),
    envR: clamp(swellR, 0.25, 1.18),
  };
}

/**
 * Computes solo-aware per-bus audio telemetry (audible state, sidechain ducking, dBFS level,
 * and meter fill %) aligned with the project's configured sidechain & EQ mastering state.
 */
export function computeAudioBusStates(
  project: StarEditProject,
  timeSec: number,
  isPlaying: boolean,
  masterMuted: boolean,
): AudioBusSnapshot {
  const audioTracks = project.tracks.filter((t) => t.kind === 'audio');
  const soloCount = audioTracks.filter((t) => t.solo).length;
  const mutedCount = audioTracks.filter((t) => t.muted).length;
  const hasSolo = soloCount > 0;
  const bpm = Math.max(60, project.project.bpm || 120);
  const beatPhase = (timeSec * bpm) / 60;
  const sidechain = project.audioMaster.sidechainDuckBgmFromDialogue;
  const configuredDuckDb = clamp(sidechain.duckDb ?? -8, -24, 0);
  const eqBoostOffsetDb = getEqMaxBoostDb(project) * 0.25;

  const audibleDialogueActive =
    !masterMuted &&
    audioTracks.some(
      (t) =>
        t.bus === 'dialogue' &&
        !t.muted &&
        (!hasSolo || t.solo) &&
        t.clips.some(
          (c) =>
            !c.disabled && timeSec >= c.startSec && timeSec < c.startSec + c.durationSec,
        ),
    );

  const canDuckBgm =
    sidechain.enabled && configuredDuckDb < 0 && audibleDialogueActive;

  let bgmActuallyDucked = false;

  const buses: AudioBusTelemetry[] = audioTracks.map((track) => {
    const suppressedBySolo = hasSolo && !track.solo;
    const audible = !masterMuted && !track.muted && !suppressedBySolo;
    const activeClips = track.clips.filter(
      (c) => !c.disabled && timeSec >= c.startSec && timeSec < c.startSec + c.durationSec,
    );
    const activeAtPlayhead = activeClips.length > 0;
    const isDucked = canDuckBgm && track.bus === 'bgm' && audible && activeAtPlayhead;
    if (isDucked) bgmActuallyDucked = true;

    const trackDuckDb = isDucked ? configuredDuckDb : 0;
    let busEnergy = 0;

    if (audible && activeAtPlayhead) {
      const trackGainDb = track.gainDb ?? 0;
      const baseDb =
        track.bus === 'dialogue'
          ? -11.5
          : track.bus === 'sfx'
            ? -8.5
            : -13.5;

      for (const clip of activeClips) {
        const localSec = timeSec - clip.startSec;
        const remainSec = clip.durationSec - localSec;
        const fadeIn =
          clip.fadeInSec && clip.fadeInSec > 0 ? clamp(localSec / clip.fadeInSec, 0, 1) : 1;
        const fadeOut =
          clip.fadeOutSec && clip.fadeOutSec > 0 ? clamp(remainSec / clip.fadeOutSec, 0, 1) : 1;
        const fadeEnv = Math.min(fadeIn, fadeOut);
        const playGainFactor = isPlaying ? 1 : 0.42;

        const totalDb = baseDb + trackGainDb + (clip.gainDb ?? 0) + trackDuckDb + eqBoostOffsetDb;
        const baseLin = dbToLinear(totalDb) * fadeEnv * playGainFactor;
        const { envL, envR } = computeClipEnvelope(track.bus, localSec, timeSec, beatPhase);
        busEnergy += baseLin * Math.max(envL, envR);
      }
    }

    const levelDb = audible && activeAtPlayhead ? Number(linearToDb(busEnergy).toFixed(1)) : FLOOR_DB;
    const meterPct =
      audible && activeAtPlayhead
        ? clamp(Math.round(dbToNorm(levelDb) * 100), 4, 98)
        : 3;

    let status: AudioBusStatus = 'idle';
    if (track.muted) status = 'muted';
    else if (suppressedBySolo) status = 'solo-dim';
    else if (track.solo) status = 'soloed';
    else if (isDucked) status = 'ducked';
    else if (activeAtPlayhead) status = 'active';

    return {
      trackId: track.id,
      name: track.name ?? track.id,
      bus: track.bus ?? 'master',
      gainDb: track.gainDb ?? 0,
      muted: track.muted,
      solo: track.solo,
      suppressedBySolo,
      audible,
      activeAtPlayhead,
      isDucked,
      duckDb: trackDuckDb,
      levelDb,
      meterPct,
      status,
    };
  });

  return {
    buses,
    hasSolo,
    soloCount,
    mutedCount,
    audibleDialogueActive,
    duckingActive: bgmActuallyDucked,
    duckDb: bgmActuallyDucked ? configuredDuckDb : 0,
  };
}

/**
 * Deterministic, frame-accurate stereo L/R audio VU meter & sidechain ducking estimator.
 * Reads active dialogue, BGM, and SFX clips across non-muted/solo-permitted audio tracks,
 * evaluates fades, Master EQ gain offset, and configured sidechain ducking attenuation,
 * producing realistic L/R dBFS telemetry during playback.
 */
export function computeStereoMeterLevels(
  project: StarEditProject,
  timeSec: number,
  isPlaying: boolean,
  masterMuted: boolean,
): StereoMeterState {
  if (!isPlaying || masterMuted) {
    return {
      leftDb: FLOOR_DB,
      rightDb: FLOOR_DB,
      leftNorm: 0,
      rightNorm: 0,
      peakDb: FLOOR_DB,
      isDucking: false,
      duckDb: 0,
      clipWarning: false,
      activeVoices: 0,
    };
  }

  const audioTracks = project.tracks.filter((t) => t.kind === 'audio');
  const hasSolo = audioTracks.some((t) => t.solo);
  const bpm = Math.max(60, project.project.bpm || 120);
  const beatPhase = (timeSec * bpm) / 60;
  const sidechain = project.audioMaster.sidechainDuckBgmFromDialogue;
  const configuredDuckDb = clamp(sidechain.duckDb ?? -8, -24, 0);
  const eqBoostOffsetDb = getEqMaxBoostDb(project) * 0.25;

  // Detect active dialogue for automatic sidechain ducking on BGM tracks
  let dialogueActive = false;
  for (const track of audioTracks) {
    if (track.muted || (hasSolo && !track.solo)) continue;
    if (track.bus !== 'dialogue') continue;
    for (const clip of track.clips) {
      if (!clip.disabled && timeSec >= clip.startSec && timeSec < clip.startSec + clip.durationSec) {
        dialogueActive = true;
        break;
      }
    }
    if (dialogueActive) break;
  }

  const sidechainEngaged = sidechain.enabled && dialogueActive && configuredDuckDb < 0;
  const duckDb = sidechainEngaged ? configuredDuckDb : 0;
  let leftEnergy = 0;
  let rightEnergy = 0;
  let activeVoices = 0;
  let duckedBgmActive = false;

  for (const track of audioTracks) {
    if (track.muted || (hasSolo && !track.solo)) continue;
    const trackGainDb = track.gainDb ?? 0;

    for (const clip of track.clips) {
      if (clip.disabled || timeSec < clip.startSec || timeSec >= clip.startSec + clip.durationSec) {
        continue;
      }
      activeVoices++;
      if (track.bus === 'bgm' && sidechainEngaged) {
        duckedBgmActive = true;
      }

      const localSec = timeSec - clip.startSec;
      const remainSec = clip.durationSec - localSec;
      const fadeIn =
        clip.fadeInSec && clip.fadeInSec > 0 ? clamp(localSec / clip.fadeInSec, 0, 1) : 1;
      const fadeOut =
        clip.fadeOutSec && clip.fadeOutSec > 0 ? clamp(remainSec / clip.fadeOutSec, 0, 1) : 1;
      const fadeEnv = Math.min(fadeIn, fadeOut);

      const busDuck = track.bus === 'bgm' ? duckDb : 0;
      const baseDb =
        track.bus === 'dialogue'
          ? -11.5
          : track.bus === 'sfx'
            ? -8.5
            : -13.5;

      const totalDb = baseDb + trackGainDb + (clip.gainDb ?? 0) + busDuck + eqBoostOffsetDb;
      const baseLin = dbToLinear(totalDb) * fadeEnv;
      const { envL, envR } = computeClipEnvelope(track.bus, localSec, timeSec, beatPhase);

      leftEnergy += baseLin * envL;
      rightEnergy += baseLin * envR;
    }
  }

  const leftDb = Number(linearToDb(leftEnergy).toFixed(1));
  const rightDb = Number(linearToDb(rightEnergy).toFixed(1));
  const peakDb = Number(Math.max(leftDb, rightDb).toFixed(1));

  return {
    leftDb,
    rightDb,
    leftNorm: Number(dbToNorm(leftDb).toFixed(3)),
    rightNorm: Number(dbToNorm(rightDb).toFixed(3)),
    peakDb,
    isDucking: duckedBgmActive,
    duckDb: duckedBgmActive ? duckDb : 0,
    clipWarning: peakDb >= (project.audioMaster.truePeakDb ?? -1.0),
    activeVoices,
  };
}
