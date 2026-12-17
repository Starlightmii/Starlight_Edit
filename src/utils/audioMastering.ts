import type { StarEditProject } from '../schema/projectSchema';

export type AudioMasterPresetId =
  | 'youtube_stream'
  | 'cinema_broadcast'
  | 'voice_podcast'
  | 'music_showcase';

export interface AudioMasterPreset {
  id: AudioMasterPresetId;
  name: string;
  spec: string;
  patch: Partial<StarEditProject['audioMaster']>;
}

export const AUDIO_MASTER_PRESETS: AudioMasterPreset[] = [
  {
    id: 'youtube_stream',
    name: 'YouTube / Web',
    spec: '-14 LUFS · -8 dB duck',
    patch: {
      targetLufs: -14.0,
      truePeakDb: -1.0,
      sidechainDuckBgmFromDialogue: {
        enabled: true,
        duckDb: -8,
        attackMs: 35,
        releaseMs: 260,
      },
    },
  },
  {
    id: 'cinema_broadcast',
    name: 'Cinema EBU',
    spec: '-23 LUFS · -6 dB duck',
    patch: {
      targetLufs: -23.0,
      truePeakDb: -1.5,
      sidechainDuckBgmFromDialogue: {
        enabled: true,
        duckDb: -6,
        attackMs: 45,
        releaseMs: 340,
      },
    },
  },
  {
    id: 'voice_podcast',
    name: 'Voice-First',
    spec: '-16 LUFS · -13 dB duck',
    patch: {
      targetLufs: -16.0,
      truePeakDb: -1.0,
      sidechainDuckBgmFromDialogue: {
        enabled: true,
        duckDb: -13,
        attackMs: 20,
        releaseMs: 220,
      },
    },
  },
  {
    id: 'music_showcase',
    name: 'Music Punch',
    spec: '-11.5 LUFS · -4 dB duck',
    patch: {
      targetLufs: -11.5,
      truePeakDb: -1.0,
      sidechainDuckBgmFromDialogue: {
        enabled: true,
        duckDb: -4,
        attackMs: 60,
        releaseMs: 380,
      },
    },
  },
];

export function detectActiveAudioMasterPreset(
  master: StarEditProject['audioMaster'],
): AudioMasterPresetId | null {
  for (const preset of AUDIO_MASTER_PRESETS) {
    const p = preset.patch;
    const sc = p.sidechainDuckBgmFromDialogue;
    if (
      p.targetLufs !== undefined &&
      Math.abs(master.targetLufs - p.targetLufs) < 0.2 &&
      sc &&
      master.sidechainDuckBgmFromDialogue.enabled === sc.enabled &&
      Math.abs(master.sidechainDuckBgmFromDialogue.duckDb - sc.duckDb) <= 1
    ) {
      return preset.id;
    }
  }
  return null;
}

export type MixComplianceStatus = 'safe' | 'tight' | 'overload';

export interface MixHeadroomAudit {
  estimatedLufs: number;
  projectedPeakDb: number;
  headroomMarginDb: number;
  eqMaxBoostDb: number;
  compliance: MixComplianceStatus;
  statusLabel: 'Broadcast Safe' | 'Tight Headroom' | 'Peak Overload';
}

/**
 * Evaluates EBU R128 loudness target, True Peak ceiling, active audio bus gains,
 * and 4-band Master EQ boost to compute deterministic mix headroom compliance.
 */
export function computeMixHeadroomAudit(
  project: StarEditProject,
  livePeakDb: number | null,
  activeGainOffsetDb = 0,
): MixHeadroomAudit {
  const master = project.audioMaster;
  const audioTracks = project.tracks.filter((t) => t.kind === 'audio');
  const eq = master.eq;
  const eqMaxBoostDb =
    eq && eq.enabled
      ? Math.max(0, eq.lowDb, eq.lowMidDb, eq.presenceDb, eq.airDb)
      : 0;

  const hasSolo = audioTracks.some((t) => t.solo);
  const audibleTracks = audioTracks.filter((t) => !t.muted && (!hasSolo || t.solo));
  const avgBusGainDb =
    audibleTracks.length > 0
      ? audibleTracks.reduce((acc, t) => acc + (t.gainDb ?? 0), 0) / audibleTracks.length
      : 0;
  const maxBusGainDb =
    audibleTracks.length > 0
      ? Math.max(...audibleTracks.map((t) => t.gainDb ?? 0))
      : -48;

  const estimatedLufs = Number(
    Math.max(-36, Math.min(-4, master.targetLufs + avgBusGainDb * 0.35 + activeGainOffsetDb)).toFixed(1),
  );

  // Combine live peak (if actively playing) with static headroom projection from max track gain + EQ boost
  const staticPeakEstimate = audibleTracks.length > 0 ? -7.5 + maxBusGainDb + eqMaxBoostDb * 0.65 : -48;
  const projectedPeakDb = Number(
    Math.max(
      -48,
      Math.min(
        3,
        livePeakDb !== null && livePeakDb > -47 ? Math.max(livePeakDb, staticPeakEstimate) : staticPeakEstimate,
      ),
    ).toFixed(1),
  );

  const ceiling = master.truePeakDb ?? -1.0;
  const headroomMarginDb = Number((ceiling - projectedPeakDb).toFixed(1));

  let compliance: MixComplianceStatus = 'safe';
  let statusLabel: MixHeadroomAudit['statusLabel'] = 'Broadcast Safe';

  if (headroomMarginDb < 0 || estimatedLufs > -9.5 || ceiling > -0.3) {
    compliance = 'overload';
    statusLabel = 'Peak Overload';
  } else if (headroomMarginDb < 1.5 || estimatedLufs > -11.0) {
    compliance = 'tight';
    statusLabel = 'Tight Headroom';
  }

  return {
    estimatedLufs,
    projectedPeakDb,
    headroomMarginDb,
    eqMaxBoostDb: Number(eqMaxBoostDb.toFixed(1)),
    compliance,
    statusLabel,
  };
}

