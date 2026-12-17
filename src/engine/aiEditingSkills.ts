import {
  ASPECT_RATIO_DIMENSIONS,
  inferAspectRatio,
  type AspectRatioKey,
  type Clip,
  type MasterGrade,
  type StarEditProject,
  type TimelineMarker,
} from '../schema/projectSchema';
import { snapCloseGaps, validateTimeline } from '../schema/validator';
import { buildPhraseSyncedWordTimings } from '../utils/captionSync';

// ---------------------------------------------------------------------------
// 1. Real PCM Audio Beat & Drop Detection DSP (Pure, Deterministic, Browser+Node)
// ---------------------------------------------------------------------------

export interface AudioBeatAnalysis {
  bpm: number;
  confidence: number;
  beatMarkersSec: number[];
  onsetPeaksSec: number[];
  dropSec: number;
  durationSec: number;
}

/**
 * Analyzes mono PCM samples using windowed energy flux & local adaptive peak picking
 * to estimate musical tempo (BPM), aligned beat markers, and peak drop timestamp.
 */
export function detectAudioBeatsFromSamples(
  samples: Float32Array,
  sampleRate: number,
  options?: { minBpm?: number; maxBpm?: number; fallbackBpm?: number },
): AudioBeatAnalysis {
  const minBpm = options?.minBpm ?? 84;
  const maxBpm = options?.maxBpm ?? 168;
  const fallbackBpm = options?.fallbackBpm ?? 124;

  const safeRate = Math.max(8000, Math.round(sampleRate || 44100));
  const durationSec = Number((samples.length / safeRate).toFixed(3));
  if (samples.length < safeRate * 0.5) {
    const step = 60 / fallbackBpm;
    const markers: number[] = [];
    for (let t = 0; t <= Math.max(0.5, durationSec); t += step) {
      markers.push(Number(t.toFixed(3)));
    }
    return {
      bpm: fallbackBpm,
      confidence: 0,
      beatMarkersSec: markers,
      onsetPeaksSec: [],
      dropSec: Number((durationSec * 0.5).toFixed(2)),
      durationSec,
    };
  }

  // 20ms analysis hop (~50 frames/sec) with 40ms RMS window
  const hopSize = Math.max(128, Math.round(safeRate * 0.02));
  const winSize = hopSize * 2;
  const frameCount = Math.max(1, Math.floor((samples.length - winSize) / hopSize));
  const energies = new Float32Array(frameCount);

  // Simple 1-pole low-pass emphasis to lock onto kick/sub-bass transients (~220Hz)
  const lpAlpha = Math.min(0.35, (2 * Math.PI * 220) / safeRate);
  let lp = 0;
  const lowPassed = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    lp += lpAlpha * (samples[i] - lp);
    lowPassed[i] = lp * 0.72 + samples[i] * 0.28;
  }

  for (let f = 0; f < frameCount; f++) {
    const offset = f * hopSize;
    let sumSq = 0;
    for (let j = 0; j < winSize; j++) {
      const v = lowPassed[offset + j];
      sumSq += v * v;
    }
    energies[f] = Math.sqrt(sumSq / winSize);
  }

  // Positive spectral/energy flux (half-wave rectified first difference)
  const flux = new Float32Array(frameCount);
  for (let f = 1; f < frameCount; f++) {
    const diff = energies[f] - energies[f - 1];
    flux[f] = diff > 0 ? diff : 0;
  }

  // Adaptive local threshold peak picking
  const localRadius = 12; // ±240ms
  const minPeakGapFrames = Math.max(6, Math.round((60 / maxBpm) * (safeRate / hopSize) * 0.65));
  const onsetPeaksSec: number[] = [];
  let lastPeakFrame = -minPeakGapFrames;

  for (let f = 2; f < frameCount - 2; f++) {
    if (f - lastPeakFrame < minPeakGapFrames) continue;
    const val = flux[f];
    if (val <= 1e-4) continue;
    if (val < flux[f - 1] || val < flux[f + 1]) continue;

    const start = Math.max(0, f - localRadius);
    const end = Math.min(frameCount - 1, f + localRadius);
    let mean = 0;
    for (let k = start; k <= end; k++) mean += flux[k];
    mean /= end - start + 1;

    if (val > mean * 1.48) {
      onsetPeaksSec.push(Number(((f * hopSize) / safeRate).toFixed(3)));
      lastPeakFrame = f;
    }
  }

  // Inter-onset-interval (IOI) histogram in 1-BPM bins
  const binCounts = new Map<number, number>();
  for (let i = 0; i < onsetPeaksSec.length; i++) {
    for (let j = i + 1; j < Math.min(onsetPeaksSec.length, i + 7); j++) {
      const dt = onsetPeaksSec[j] - onsetPeaksSec[i];
      if (dt < 0.22 || dt > 1.8) continue;
      let candidateBpm = 60 / dt;
      while (candidateBpm < minBpm) candidateBpm *= 2;
      while (candidateBpm > maxBpm) candidateBpm /= 2;
      const rounded = Math.round(candidateBpm);
      if (rounded >= minBpm && rounded <= maxBpm) {
        const weight = j === i + 1 ? 2.0 : 1.0;
        binCounts.set(rounded, (binCounts.get(rounded) ?? 0) + weight);
        // Smooth ±1 BPM neighbors to absorb tiny timing jitter
        binCounts.set(rounded - 1, (binCounts.get(rounded - 1) ?? 0) + weight * 0.35);
        binCounts.set(rounded + 1, (binCounts.get(rounded + 1) ?? 0) + weight * 0.35);
      }
    }
  }

  let bestBpm = fallbackBpm;
  let bestScore = 0;
  let totalScore = 0;
  for (const [bpm, score] of binCounts.entries()) {
    totalScore += score;
    if (bpm >= minBpm && bpm <= maxBpm && score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
    }
  }

  const confidence =
    totalScore > 0 ? Number(Math.min(1, (bestScore / Math.max(1, totalScore)) * 4.5).toFixed(2)) : 0;

  // Phase-align beat grid to strongest early onset peak
  const stepSec = 60 / bestBpm;
  let phaseOffset = 0;
  if (onsetPeaksSec.length > 0) {
    let bestPhase = 0;
    let bestPhaseHits = -1;
    for (let p = 0; p < 16; p++) {
      const candidatePhase = (p / 16) * stepSec;
      let hits = 0;
      for (const peak of onsetPeaksSec) {
        const mod = (((peak - candidatePhase) % stepSec) + stepSec) % stepSec;
        const dist = Math.min(mod, stepSec - mod);
        if (dist < 0.045) hits++;
      }
      if (hits > bestPhaseHits) {
        bestPhaseHits = hits;
        bestPhase = candidatePhase;
      }
    }
    phaseOffset = bestPhase;
  }

  const beatMarkersSec: number[] = [];
  for (let t = phaseOffset; t <= durationSec + 1e-4; t += stepSec) {
    beatMarkersSec.push(Number(t.toFixed(3)));
  }

  // Locate peak musical drop (highest 2-second sustained energy jump after first 15% of track)
  const dropWinFrames = Math.max(10, Math.round((2.0 * safeRate) / hopSize));
  const minDropFrame = Math.floor(frameCount * 0.15);
  const maxDropFrame = Math.max(minDropFrame + 1, frameCount - dropWinFrames);
  let bestDropFrame = Math.floor(frameCount * 0.5);
  let bestDropScore = -Infinity;

  for (let f = minDropFrame; f < maxDropFrame; f += 4) {
    let postSum = 0;
    let preSum = 0;
    const preStart = Math.max(0, f - dropWinFrames);
    for (let k = 0; k < dropWinFrames; k++) {
      postSum += energies[f + k];
    }
    for (let k = preStart; k < f; k++) {
      preSum += energies[k];
    }
    const postAvg = postSum / dropWinFrames;
    const preAvg = preSum / Math.max(1, f - preStart);
    const score = postAvg * 1.35 + (postAvg - preAvg) * 1.1;
    if (score > bestDropScore) {
      bestDropScore = score;
      bestDropFrame = f;
    }
  }

  const dropSec = Number(((bestDropFrame * hopSize) / safeRate).toFixed(2));

  return {
    bpm: bestBpm,
    confidence,
    beatMarkersSec,
    onsetPeaksSec: onsetPeaksSec.slice(0, 240),
    dropSec,
    durationSec,
  };
}

export function applyBeatAnalysisToProject(
  project: StarEditProject,
  analysis: AudioBeatAnalysis,
  addDropMarker = true,
): { project: StarEditProject; summary: string } {
  const next = structuredClone(project);
  next.project.bpm = Math.max(40, Math.min(240, Math.round(analysis.bpm)));
  next.project.beatMarkersSec = analysis.beatMarkersSec.filter(
    (t) => t >= 0 && t <= next.project.durationSec + 0.05,
  );

  if (addDropMarker && analysis.dropSec > 1 && analysis.dropSec < next.project.durationSec - 1) {
    const existingMarkers: TimelineMarker[] = [...(next.project.markers ?? [])].filter(
      (m) => m.id !== 'm_ai_audio_drop',
    );
    existingMarkers.push({
      id: 'm_ai_audio_drop',
      timeSec: analysis.dropSec,
      label: `Peak Drop · ${next.project.bpm} BPM`,
      color: '#F43F5E',
    });
    existingMarkers.sort((a, b) => a.timeSec - b.timeSec);
    next.project.markers = existingMarkers;
  }

  return {
    project: next,
    summary: `Detected ${next.project.bpm} BPM (${next.project.beatMarkersSec.length} beats, peak drop at ${analysis.dropSec.toFixed(1)}s).`,
  };
}

// ---------------------------------------------------------------------------
// 2. Smart Auto-Reframe (16:9 <-> 9:16 Reels/Shorts <-> 1:1 <-> 21:9 Cinema)
// ---------------------------------------------------------------------------

export function applySmartAutoReframe(
  project: StarEditProject,
  targetAspect: AspectRatioKey,
): { project: StarEditProject; summary: string } {
  const next = structuredClone(project);
  const prevAspect = inferAspectRatio(next.project.width, next.project.height);
  const dims = ASPECT_RATIO_DIMENSIONS[targetAspect];
  next.project.width = dims.width;
  next.project.height = dims.height;

  const isPortrait = targetAspect === '9:16';
  const isSquare = targetAspect === '1:1';
  const isCinema = targetAspect === '21:9';

  let adaptedClips = 0;

  for (const track of next.tracks) {
    for (const clip of track.clips) {
      if (clip.kind === 'video') {
        // Ensure full-bleed cover framing with centered subject anchor
        const baseScale = isPortrait ? 1.48 : isSquare ? 1.24 : isCinema ? 1.18 : 1.06;
        const curScale = clip.transform?.scale ?? 1;
        clip.transform = {
          x: 0,
          y: 0,
          scale: Number(Math.max(baseScale, prevAspect === targetAspect ? curScale : baseScale).toFixed(2)),
          rotationDeg: clip.transform?.rotationDeg ?? 0,
          opacity: clip.transform?.opacity ?? 1,
        };
        adaptedClips++;
      } else if (clip.kind === 'scene3d' && clip.camera) {
        // Pull back 3D camera slightly in portrait/square so hero geometry never clips horizontally
        clip.camera = {
          ...clip.camera,
          distance: Number(
            (isPortrait ? Math.max(clip.camera.distance, 6.8) : isSquare ? Math.max(clip.camera.distance, 5.8) : Math.min(clip.camera.distance, 5.6)).toFixed(2),
          ),
          fovDeg: isPortrait ? 58 : isCinema ? 44 : 50,
        };
        adaptedClips++;
      } else if (clip.kind === 'template' && clip.templateId === 'voice_dialog_subtitle') {
        clip.props = {
          ...(clip.props ?? {}),
          reframeAspect: targetAspect,
        };
        adaptedClips++;
      }
    }
  }

  return {
    project: next,
    summary: `Smart Auto-Reframed canvas to ${dims.label} (${dims.width}×${dims.height}) across ${adaptedClips} layer(s).`,
  };
}

// ---------------------------------------------------------------------------
// 3. Descript-Style Text-Based Transcript Editing (Synced A2 Audio + V5 Subtitles)
// ---------------------------------------------------------------------------

export interface TranscriptLineItem {
  clipId: string;
  captionClipId: string | null;
  speaker: string;
  text: string;
  startSec: number;
  durationSec: number;
  endSec: number;
  wordCount: number;
  hasStudioAudio: boolean;
  accentColor: string;
}

export function extractTranscriptLines(project: StarEditProject): TranscriptLineItem[] {
  const voiceTrack =
    project.tracks.find((t) => t.id === 'track_voice') ??
    project.tracks.find((t) => t.kind === 'audio' && t.bus === 'dialogue');
  const captionTrack = project.tracks.find((t) => t.id === 'track_captions');

  const lines: TranscriptLineItem[] = [];

  if (voiceTrack && voiceTrack.clips.length > 0) {
    const sorted = [...voiceTrack.clips]
      .filter((c) => !c.disabled && (c.voiceoverText?.trim() || c.name))
      .sort((a, b) => a.startSec - b.startSec);

    for (const clip of sorted) {
      const cap =
        captionTrack?.clips.find((c) => c.id === `sub_${clip.id}`) ??
        captionTrack?.clips.find((c) => Math.abs(c.startSec - clip.startSec) < 0.35);
      const rawText =
        clip.voiceoverText?.trim() ||
        (typeof cap?.props?.text === 'string' ? cap.props.text.trim() : '') ||
        clip.name ||
        clip.id;
      const speaker =
        clip.voiceSpeaker ||
        (typeof cap?.props?.speaker === 'string' ? cap.props.speaker : 'HOST');
      const accentColor =
        typeof cap?.props?.accentColor === 'string' ? cap.props.accentColor : '#38BDF8';

      lines.push({
        clipId: clip.id,
        captionClipId: cap?.id ?? null,
        speaker,
        text: rawText,
        startSec: Number(clip.startSec.toFixed(2)),
        durationSec: Number(clip.durationSec.toFixed(2)),
        endSec: Number((clip.startSec + clip.durationSec).toFixed(2)),
        wordCount: rawText.split(/\s+/).filter(Boolean).length,
        hasStudioAudio: Boolean(clip.assetId),
        accentColor,
      });
    }
    return lines;
  }

  // Fallback: read directly from captions track if no dialogue audio track exists
  if (captionTrack) {
    const sortedCaps = [...captionTrack.clips]
      .filter((c) => !c.disabled && typeof c.props?.text === 'string' && c.props.text.trim().length > 0)
      .sort((a, b) => a.startSec - b.startSec);
    for (const cap of sortedCaps) {
      const rawText = String(cap.props?.text ?? '').trim();
      lines.push({
        clipId: cap.id,
        captionClipId: cap.id,
        speaker: typeof cap.props?.speaker === 'string' ? cap.props.speaker : 'CAPTIONS',
        text: rawText,
        startSec: Number(cap.startSec.toFixed(2)),
        durationSec: Number(cap.durationSec.toFixed(2)),
        endSec: Number((cap.startSec + cap.durationSec).toFixed(2)),
        wordCount: rawText.split(/\s+/).filter(Boolean).length,
        hasStudioAudio: false,
        accentColor: typeof cap.props?.accentColor === 'string' ? cap.props.accentColor : '#38BDF8',
      });
    }
  }

  return lines;
}

/**
 * Rewrites a spoken line across both dialogue audio metadata and synced subtitle clip,
 * automatically recalculating character-weighted phrase wordTimings for smooth karaoke highlight.
 */
export function updateTranscriptLineText(
  project: StarEditProject,
  clipId: string,
  newText: string,
): { project: StarEditProject; updated: boolean; summary: string } {
  const cleanText = newText.trim();
  if (!cleanText) {
    return { project, updated: false, summary: 'Transcript text cannot be empty.' };
  }

  const next = structuredClone(project);
  let matchedDuration = 4.0;
  let updated = false;

  for (const track of next.tracks) {
    for (const clip of track.clips) {
      if (clip.id === clipId) {
        matchedDuration = clip.durationSec;
        if (clip.kind === 'audio') {
          clip.voiceoverText = cleanText;
        } else if (clip.kind === 'template') {
          const { wordTimings } = buildPhraseSyncedWordTimings([
            { text: cleanText, startSec: 0, endSec: Math.max(0.4, clip.durationSec - 0.15) },
          ]);
          clip.props = {
            ...(clip.props ?? {}),
            text: cleanText,
            wordTimings,
          };
        }
        updated = true;
      }
    }
  }

  // Sync companion subtitle clip (`sub_<clipId>`)
  const capTrack = next.tracks.find((t) => t.id === 'track_captions');
  const companion = capTrack?.clips.find((c) => c.id === `sub_${clipId}`);
  if (companion) {
    const { wordTimings } = buildPhraseSyncedWordTimings([
      { text: cleanText, startSec: 0, endSec: Math.max(0.4, matchedDuration - 0.15) },
    ]);
    companion.props = {
      ...(companion.props ?? {}),
      text: cleanText,
      wordTimings,
    };
    updated = true;
  }

  return {
    project: next,
    updated,
    summary: updated
      ? `Updated transcript line "${clipId}" & synced word timings.`
      : `Transcript clip "${clipId}" not found.`,
  };
}

/**
 * Removes a spoken transcript line and its companion caption clip.
 * When `ripple` is true, shifts later dialogue & caption clips earlier to close the pause cleanly.
 */
export function removeTranscriptLineAndRipple(
  project: StarEditProject,
  clipId: string,
  ripple = false,
): { project: StarEditProject; removed: boolean; summary: string } {
  const next = structuredClone(project);
  let removedClip: Clip | null = null;

  for (const track of next.tracks) {
    const idx = track.clips.findIndex((c) => c.id === clipId);
    if (idx >= 0) {
      removedClip = track.clips[idx];
      track.clips.splice(idx, 1);
      break;
    }
  }

  if (!removedClip) {
    return { project, removed: false, summary: `Clip "${clipId}" not found.` };
  }

  const capTrack = next.tracks.find((t) => t.id === 'track_captions');
  if (capTrack) {
    const capIdx = capTrack.clips.findIndex((c) => c.id === `sub_${clipId}`);
    if (capIdx >= 0) {
      capTrack.clips.splice(capIdx, 1);
    }
  }

  if (ripple) {
    const shift = Number((removedClip.durationSec + 0.15).toFixed(2));
    const pivot = removedClip.startSec;
    for (const track of next.tracks) {
      if (track.id === 'track_voice' || track.bus === 'dialogue' || track.id === 'track_captions') {
        for (const clip of track.clips) {
          if (clip.startSec > pivot) {
            clip.startSec = Number(Math.max(0, clip.startSec - shift).toFixed(2));
          }
        }
      }
    }
  }

  return {
    project: next,
    removed: true,
    summary: ripple
      ? `Deleted line "${clipId}" + caption and ripple-closed ${removedClip.durationSec.toFixed(1)}s.`
      : `Deleted line "${clipId}" and synced caption.`,
  };
}

// ---------------------------------------------------------------------------
// 4. Pro NLE Editing Skills (Cinema Color Grades, Audio Mastering, Beat Cuts)
// ---------------------------------------------------------------------------

export type CinemaGradePresetId =
  | 'jade_cinema'
  | 'teal_amber'
  | 'obsidian_noir'
  | 'daylight_porcelain'
  | 'anamorphic_gold';

export interface CinemaGradePresetMeta {
  id: CinemaGradePresetId;
  name: string;
  detail: string;
  swatches: [string, string, string];
  grade: Partial<MasterGrade>;
}

export const CINEMA_GRADE_PRESETS: CinemaGradePresetMeta[] = [
  {
    id: 'jade_cinema',
    name: 'Jade Horizon',
    detail: 'Balanced emerald highlights, deep ink shadows',
    swatches: ['#07131C', '#10B981', '#38BDF8'],
    grade: {
      exposure: 0.04,
      contrast: 1.08,
      saturation: 1.09,
      vignette: 0.18,
      lift: { r: -0.02, g: 0.01, b: 0.02 },
      gamma: { r: -0.01, g: 0.02, b: 0.01 },
      gain: { r: 0.01, g: 0.04, b: 0.03 },
    },
  },
  {
    id: 'teal_amber',
    name: 'Teal & Amber',
    detail: 'Blockbuster cyan shadows with warm skin highlights',
    swatches: ['#0B2535', '#0EA5E9', '#F59E0B'],
    grade: {
      exposure: 0.06,
      contrast: 1.16,
      saturation: 1.15,
      vignette: 0.24,
      lift: { r: -0.05, g: 0.01, b: 0.06 },
      gamma: { r: 0.01, g: 0.0, b: -0.01 },
      gain: { r: 0.08, g: 0.03, b: -0.05 },
    },
  },
  {
    id: 'obsidian_noir',
    name: 'Obsidian Noir',
    detail: 'High-contrast silver monochrome with deep vignette',
    swatches: ['#09090B', '#52525B', '#E4E4E7'],
    grade: {
      exposure: -0.04,
      contrast: 1.32,
      saturation: 0.22,
      vignette: 0.42,
      lift: { r: -0.04, g: -0.04, b: -0.03 },
      gamma: { r: 0.0, g: 0.0, b: 0.01 },
      gain: { r: 0.05, g: 0.05, b: 0.06 },
    },
  },
  {
    id: 'daylight_porcelain',
    name: 'Daylight Clean',
    detail: 'Airy commercial finish with crisp neutral whites',
    swatches: ['#F8FAFC', '#93C5FD', '#3B82F6'],
    grade: {
      exposure: 0.14,
      contrast: 1.02,
      saturation: 1.04,
      vignette: 0.06,
      lift: { r: 0.02, g: 0.02, b: 0.03 },
      gamma: { r: 0.02, g: 0.02, b: 0.02 },
      gain: { r: 0.03, g: 0.03, b: 0.04 },
    },
  },
  {
    id: 'anamorphic_gold',
    name: 'Anamorphic Gold',
    detail: 'Warm tungsten film stock with soft violet lows',
    swatches: ['#1E102B', '#D97706', '#FDE68A'],
    grade: {
      exposure: 0.05,
      contrast: 1.12,
      saturation: 1.14,
      vignette: 0.26,
      lift: { r: 0.02, g: -0.02, b: 0.05 },
      gamma: { r: 0.04, g: 0.02, b: -0.02 },
      gain: { r: 0.09, g: 0.05, b: -0.04 },
    },
  },
];

export function applyCinemaGradePreset(
  project: StarEditProject,
  presetId: CinemaGradePresetId,
): { project: StarEditProject; summary: string } {
  const preset = CINEMA_GRADE_PRESETS.find((p) => p.id === presetId) ?? CINEMA_GRADE_PRESETS[0];
  const next = structuredClone(project);
  next.masterGrade = {
    ...next.masterGrade,
    ...preset.grade,
  };
  return {
    project: next,
    summary: `Applied "${preset.name}" cinema color grade (contrast ${next.masterGrade.contrast.toFixed(2)}, sat ${next.masterGrade.saturation.toFixed(2)}).`,
  };
}

export type AudioMasterProfileId = 'streaming_broadcast' | 'podcast_voice' | 'social_punch';

export function applyAutoSidechainMaster(
  project: StarEditProject,
  profile: AudioMasterProfileId = 'streaming_broadcast',
): { project: StarEditProject; summary: string } {
  const next = structuredClone(project);
  const profiles: Record<
    AudioMasterProfileId,
    { label: string; targetLufs: number; truePeakDb: number; duckDb: number; attackMs: number; releaseMs: number; bgmGainDb: number; voGainDb: number }
  > = {
    streaming_broadcast: {
      label: 'YouTube / Broadcast (-14 LUFS)',
      targetLufs: -14,
      truePeakDb: -1.5,
      duckDb: -8.5,
      attackMs: 25,
      releaseMs: 280,
      bgmGainDb: -1.5,
      voGainDb: 1.5,
    },
    podcast_voice: {
      label: 'Voice-First Clarity (-16 LUFS)',
      targetLufs: -16,
      truePeakDb: -1.5,
      duckDb: -13.0,
      attackMs: 18,
      releaseMs: 360,
      bgmGainDb: -3.5,
      voGainDb: 2.5,
    },
    social_punch: {
      label: 'Reels / Shorts Punch (-11 LUFS)',
      targetLufs: -11,
      truePeakDb: -1.0,
      duckDb: -6.5,
      attackMs: 15,
      releaseMs: 220,
      bgmGainDb: -0.5,
      voGainDb: 2.0,
    },
  };

  const cfg = profiles[profile];
  next.audioMaster = {
    targetLufs: cfg.targetLufs,
    truePeakDb: cfg.truePeakDb,
    sidechainDuckBgmFromDialogue: {
      enabled: true,
      duckDb: cfg.duckDb,
      attackMs: cfg.attackMs,
      releaseMs: cfg.releaseMs,
    },
  };

  for (const track of next.tracks) {
    if (track.kind === 'audio' && track.bus === 'bgm') {
      track.gainDb = cfg.bgmGainDb;
    } else if (track.kind === 'audio' && track.bus === 'dialogue') {
      track.gainDb = cfg.voGainDb;
    }
  }

  return {
    project: next,
    summary: `Mastered audio bus to ${cfg.label} with ${cfg.duckDb}dB auto-sidechain ducking.`,
  };
}

export function applyBeatSyncedTransitions(
  project: StarEditProject,
): { project: StarEditProject; summary: string } {
  const next = structuredClone(project);
  const beatDur = 60 / Math.max(40, next.project.bpm || 120);
  // Quantize transition durations cleanly to 1.5 beats (typically ~0.72s at 124 BPM)
  const targetTransDur = Number(Math.max(0.35, Math.min(1.5, beatDur * 1.5)).toFixed(2));
  let updatedCount = 0;

  for (const track of next.tracks) {
    if (track.kind !== 'visual') continue;
    for (const clip of track.clips) {
      if (clip.transitionOut) {
        clip.transitionOut.durationSec = targetTransDur;
        updatedCount++;
      }
    }
  }

  return {
    project: next,
    summary: `Synced ${updatedCount} scene bridge transition(s) to ${targetTransDur}s (1.5 beats @ ${next.project.bpm} BPM).`,
  };
}

export function healTimelineGapsSkill(
  project: StarEditProject,
): { project: StarEditProject; fixedCount: number; summary: string } {
  const beforeGaps = validateTimeline(project).gapCount;
  const healed = snapCloseGaps(project);
  const afterGaps = validateTimeline(healed).gapCount;
  const fixedCount = Math.max(0, beforeGaps - afterGaps);
  return {
    project: healed,
    fixedCount,
    summary:
      fixedCount > 0
        ? `Healed ${fixedCount} micro-gap(s) across primary visual tracks.`
        : 'Timeline verified clean — 0 silent gaps detected.',
  };
}

// ---------------------------------------------------------------------------
// 4B. Broadcast Caption Styles, Smart Pacing & A/B Raw Compare Reference
// ---------------------------------------------------------------------------

export type CaptionVisualStyleId =
  | 'apple_glass'
  | 'kinetic_bold'
  | 'minimal_cinema'
  | 'neon_broadcast';

export interface CaptionStylePresetMeta {
  id: CaptionVisualStyleId;
  name: string;
  detail: string;
}

export const CAPTION_STYLE_PRESETS: CaptionStylePresetMeta[] = [
  { id: 'apple_glass', name: 'Apple Glass', detail: 'Frosted cinema dock + karaoke pill' },
  { id: 'kinetic_bold', name: 'Viral Kinetic', detail: 'Unboxed bold pop captions for Reels' },
  { id: 'minimal_cinema', name: 'Cinema Minimal', detail: 'A24 clean shadowed theatrical text' },
  { id: 'neon_broadcast', name: 'Broadcast Bar', detail: 'Editorial ticker bar + accent rail' },
];

export function applyCaptionStylePreset(
  project: StarEditProject,
  styleId: CaptionVisualStyleId,
): { project: StarEditProject; count: number; summary: string } {
  const next = structuredClone(project);
  let count = 0;
  for (const track of next.tracks) {
    for (const clip of track.clips) {
      if (clip.kind === 'template' && clip.templateId === 'voice_dialog_subtitle') {
        clip.props = {
          ...(clip.props ?? {}),
          captionStyle: styleId,
        };
        count++;
      }
    }
  }
  const meta = CAPTION_STYLE_PRESETS.find((c) => c.id === styleId);
  return {
    project: next,
    count,
    summary: `Applied "${meta?.name ?? styleId}" caption look across ${count} subtitle clip(s).`,
  };
}

/**
 * Produces a zero-grade reference copy of the project for real-time A/B Split-Screen
 * Color Grade comparison (Before: Raw vs After: Master Grade + LUT).
 */
export function buildUnGradedReferenceProject(project: StarEditProject): StarEditProject {
  return {
    ...project,
    masterGrade: {
      lutAssetId: null,
      exposure: 0,
      contrast: 1,
      saturation: 1,
      vignette: 0,
      lift: { r: 0, g: 0, b: 0 },
      gamma: { r: 0, g: 0, b: 0 },
      gain: { r: 0, g: 0, b: 0 },
    },
  };
}

/**
 * Tightens dead-air pauses longer than `maxPauseSec` between spoken dialogue lines
 * and moves their companion subtitle clips by the exact same delta.
 */
export function tightenDialoguePacingSkill(
  project: StarEditProject,
  maxPauseSec = 0.22,
): { project: StarEditProject; savedSec: number; tightenedCount: number; summary: string } {
  const next = structuredClone(project);
  const voiceTrack =
    next.tracks.find((t) => t.id === 'track_voice') ??
    next.tracks.find((t) => t.kind === 'audio' && t.bus === 'dialogue');
  if (!voiceTrack || voiceTrack.clips.length < 2) {
    return {
      project: next,
      savedSec: 0,
      tightenedCount: 0,
      summary: 'Need at least 2 dialogue clips to tighten pauses.',
    };
  }

  const capTrack = next.tracks.find((t) => t.id === 'track_captions');
  const sorted = [...voiceTrack.clips].sort((a, b) => a.startSec - b.startSec);

  let cumulativeShift = 0;
  let tightenedCount = 0;
  let prevEnd = sorted[0].startSec + sorted[0].durationSec;

  for (let i = 1; i < sorted.length; i++) {
    const clip = sorted[i];
    const shiftedStart = clip.startSec - cumulativeShift;
    const gap = shiftedStart - prevEnd;
    if (gap > maxPauseSec + 0.04) {
      const trimGap = gap - maxPauseSec;
      cumulativeShift += trimGap;
      tightenedCount++;
    }
    const finalStart = Number(Math.max(0, clip.startSec - cumulativeShift).toFixed(2));
    const appliedDelta = clip.startSec - finalStart;
    if (appliedDelta > 0.001) {
      clip.startSec = finalStart;
      const sub = capTrack?.clips.find((c) => c.id === `sub_${clip.id}`);
      if (sub) {
        sub.startSec = finalStart;
      }
    }
    prevEnd = clip.startSec + clip.durationSec;
  }

  const savedSec = Number(cumulativeShift.toFixed(2));
  return {
    project: next,
    savedSec,
    tightenedCount,
    summary:
      tightenedCount > 0
        ? `Tightened ${tightenedCount} dialogue pause(s), saving ${savedSec.toFixed(2)}s of dead air.`
        : 'Dialogue pacing is already tight — no excess pauses found.',
  };
}

/**
 * Computes an optimal Work Area [inSec, outSec] highlight teaser window anchored on
 * the peak musical drop or climax chapter marker.
 */
export function computeHighlightReelWindow(
  project: StarEditProject,
  targetDurationSec = 17.5,
): { inSec: number; outSec: number; label: string } {
  const total = project.project.durationSec;
  const dur = Math.min(total, Math.max(5, targetDurationSec));
  const markers = project.project.markers ?? [];

  const dropMarker =
    markers.find((m) => /drop|climax|peak|finale/i.test(m.label)) ??
    markers[Math.max(0, markers.length - 2)];

  if (dropMarker) {
    const inSec = Number(Math.max(0, Math.min(total - dur, dropMarker.timeSec)).toFixed(2));
    const outSec = Number(Math.min(total, inSec + dur).toFixed(2));
    return { inSec, outSec, label: dropMarker.label };
  }

  const inSec = Number(Math.max(0, (total - dur) * 0.5).toFixed(2));
  const outSec = Number(Math.min(total, inSec + dur).toFixed(2));
  return { inSec, outSec, label: 'Auto Highlight Window' };
}

/**
 * One-click Viral Shorts / Reels Producer:
 * Reframes to 9:16, applies Viral Kinetic captions, boosts audio to -11 LUFS Shorts Punch,
 * syncs transitions to the beat, and returns a highlight [inSec, outSec] work area!
 */
export function applyViralShortsPreset(project: StarEditProject): {
  project: StarEditProject;
  workArea: { inSec: number; outSec: number };
  summary: string;
} {
  let current = applySmartAutoReframe(project, '9:16').project;
  current = applyCaptionStylePreset(current, 'kinetic_bold').project;
  current = applyAutoSidechainMaster(current, 'social_punch').project;
  current = applyBeatSyncedTransitions(current).project;
  const win = computeHighlightReelWindow(current, 17.5);
  return {
    project: current,
    workArea: { inSec: win.inSec, outSec: win.outSec },
    summary: `Built 9:16 Viral Shorts cut (${win.inSec.toFixed(1)}s–${win.outSec.toFixed(1)}s) with Kinetic captions & -11 LUFS punch.`,
  };
}

// ---------------------------------------------------------------------------
// 5. Programmatic TypeScript / Remotion-Style Video Composition Compiler
// ---------------------------------------------------------------------------

export function generateTypeScriptCompositionCode(project: StarEditProject): string {
  const fps = project.project.fps;
  const totalFrames = Math.max(1, Math.round(project.project.durationSec * fps));
  const chapters = (project.project.markers ?? []).map((m) => ({
    label: m.label,
    fromFrame: Math.round(m.timeSec * fps),
    timeSec: m.timeSec,
    color: m.color,
  }));

  const voiceLines = extractTranscriptLines(project).map((v) => ({
    id: v.clipId,
    speaker: v.speaker,
    fromFrame: Math.round(v.startSec * fps),
    durationInFrames: Math.max(1, Math.round(v.durationSec * fps)),
    text: v.text,
  }));

  const shaderClips = project.tracks
    .filter((t) => t.kind === 'visual')
    .flatMap((t) => t.clips)
    .filter((c) => c.kind === 'shader' && !c.disabled)
    .sort((a, b) => a.startSec - b.startSec)
    .map((c) => ({
      id: c.id,
      preset: c.preset ?? 'obsidian_void',
      fromFrame: Math.round(c.startSec * fps),
      durationInFrames: Math.max(1, Math.round(c.durationSec * fps)),
      transitionOut: c.transitionOut?.type ?? null,
    }));

  const safeComponentName =
    project.project.title
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join('') || 'StarEditComposition';

  return `/**
 * Programmatic TypeScript Video Composition
 * Exported from StarEdit Studio v2.0 — "${project.project.title}"
 * Deterministic Frame Function: Frame(f) = Render(f / ${fps}, bpm = ${project.project.bpm})
 * Compatible with Remotion / Motion Canvas / StarEdit Headless CLI
 */
import React from 'react';
import { AbsoluteFill, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export const COMPOSITION_CONFIG = ${JSON.stringify(
    {
      id: project.project.id,
      title: project.project.title,
      width: project.project.width,
      height: project.project.height,
      fps,
      durationInFrames: totalFrames,
      durationSec: project.project.durationSec,
      bpm: project.project.bpm,
      masterGrade: project.masterGrade,
      audioMaster: project.audioMaster,
    },
    null,
    2,
  )} as const;

export const TIMELINE_CHAPTERS = ${JSON.stringify(chapters, null, 2)} as const;

export const SHADER_SCENES = ${JSON.stringify(shaderClips, null, 2)} as const;

export const VOICEOVER_CUES = ${JSON.stringify(voiceLines, null, 2)} as const;

export const ${safeComponentName}: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timeSec = frame / fps;
  const beatPhase = (timeSec * (COMPOSITION_CONFIG.bpm / 60)) % 1;
  const beatPulse = Math.pow(1 - beatPhase, 3);

  return (
    <AbsoluteFill style={{ backgroundColor: '#05070C', color: '#F8FAFC', fontFamily: 'Plus Jakarta Sans, sans-serif' }}>
      {/* Pass 1: WebGL2 Shader & Cinema Plates */}
      {SHADER_SCENES.map((scene) => (
        <Sequence key={scene.id} from={scene.fromFrame} durationInFrames={scene.durationInFrames}>
          <AbsoluteFill
            data-shader={scene.preset}
            data-transition-out={scene.transitionOut ?? 'none'}
            style={{
              opacity: interpolate(frame - scene.fromFrame, [0, 12], [0, 1], { extrapolateRight: 'clamp' }),
              transform: \`scale(\${(1 + beatPulse * 0.012).toFixed(4)})\`,
            }}
          />
        </Sequence>
      ))}

      {/* Pass 2: Synced Dialogue & Broadcast Karaoke Captions */}
      {VOICEOVER_CUES.map((cue) => {
        const localFrame = frame - cue.fromFrame;
        const enter = spring({ frame: Math.max(0, localFrame), fps, config: { stiffness: 220, damping: 22 } });
        return (
          <Sequence key={cue.id} from={cue.fromFrame} durationInFrames={cue.durationInFrames}>
            <div
              style={{
                position: 'absolute',
                left: '8%',
                right: '8%',
                bottom: '7%',
                textAlign: 'center',
                opacity: enter,
                transform: \`translateY(\${((1 - enter) * 18).toFixed(1)}px)\`,
              }}
            >
              <div style={{ fontSize: 16, letterSpacing: '0.14em', opacity: 0.72 }}>{cue.speaker}</div>
              <div style={{ fontSize: 38, fontWeight: 700, marginTop: 6 }}>{cue.text}</div>
            </div>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
`;
}

// ---------------------------------------------------------------------------
// 6. Structured AI Director Plan Applier (Server Gemini -> Deterministic Store Edit)
// ---------------------------------------------------------------------------

export interface AiDirectorPlan {
  summary: string;
  reframeAspect?: AspectRatioKey | null;
  gradePreset?: CinemaGradePresetId | null;
  audioProfile?: AudioMasterProfileId | null;
  bpm?: number | null;
  syncTransitionsToBeat?: boolean;
  healGaps?: boolean;
  headlineUpdate?: {
    eyebrow?: string;
    line1?: string;
    line2?: string;
    subtitle?: string;
  } | null;
  addMarkers?: Array<{
    timeSec: number;
    label: string;
    color?: string;
  }>;
  transcriptUpdates?: Array<{
    clipId: string;
    text: string;
  }>;
}

export function applyAiDirectorPlan(
  project: StarEditProject,
  plan: AiDirectorPlan,
): { project: StarEditProject; appliedSteps: string[] } {
  let current = structuredClone(project);
  const appliedSteps: string[] = [];

  if (plan.reframeAspect && ['16:9', '9:16', '1:1', '21:9'].includes(plan.reframeAspect)) {
    const res = applySmartAutoReframe(current, plan.reframeAspect);
    current = res.project;
    appliedSteps.push(res.summary);
  }

  if (plan.gradePreset) {
    const res = applyCinemaGradePreset(current, plan.gradePreset);
    current = res.project;
    appliedSteps.push(res.summary);
  }

  if (plan.audioProfile) {
    const res = applyAutoSidechainMaster(current, plan.audioProfile);
    current = res.project;
    appliedSteps.push(res.summary);
  }

  if (typeof plan.bpm === 'number' && Number.isFinite(plan.bpm)) {
    const clampedBpm = Math.max(40, Math.min(240, Math.round(plan.bpm)));
    current.project.bpm = clampedBpm;
    const step = 60 / clampedBpm;
    const beats: number[] = [];
    for (let t = 0; t <= current.project.durationSec + 1e-4; t += step) {
      beats.push(Number(t.toFixed(3)));
    }
    current.project.beatMarkersSec = beats;
    appliedSteps.push(`Updated project tempo to ${clampedBpm} BPM.`);
  }

  if (plan.syncTransitionsToBeat) {
    const res = applyBeatSyncedTransitions(current);
    current = res.project;
    appliedSteps.push(res.summary);
  }

  if (plan.headlineUpdate) {
    const titleClip = current.tracks
      .flatMap((t) => t.clips)
      .find((c) => c.kind === 'template' && c.templateId === 'kinetic_headline_slam');
    if (titleClip) {
      titleClip.props = {
        ...(titleClip.props ?? {}),
        ...(plan.headlineUpdate.eyebrow ? { eyebrow: plan.headlineUpdate.eyebrow } : {}),
        ...(plan.headlineUpdate.line1 ? { line1: plan.headlineUpdate.line1 } : {}),
        ...(plan.headlineUpdate.line2 ? { line2: plan.headlineUpdate.line2 } : {}),
        ...(plan.headlineUpdate.subtitle ? { subtitle: plan.headlineUpdate.subtitle } : {}),
      };
      appliedSteps.push(`Updated opening kinetic title "${titleClip.id}".`);
    }
  }

  if (Array.isArray(plan.transcriptUpdates) && plan.transcriptUpdates.length > 0) {
    for (const upd of plan.transcriptUpdates) {
      if (upd.clipId && upd.text?.trim()) {
        const res = updateTranscriptLineText(current, upd.clipId, upd.text);
        if (res.updated) {
          current = res.project;
          appliedSteps.push(`Updated dialogue "${upd.clipId}".`);
        }
      }
    }
  }

  if (Array.isArray(plan.addMarkers) && plan.addMarkers.length > 0) {
    const markers = [...(current.project.markers ?? [])];
    for (let i = 0; i < plan.addMarkers.length; i++) {
      const m = plan.addMarkers[i];
      if (!m || typeof m.timeSec !== 'number' || !m.label?.trim()) continue;
      const clampedT = Number(Math.max(0, Math.min(current.project.durationSec, m.timeSec)).toFixed(2));
      markers.push({
        id: `m_dir_${Date.now().toString(36)}_${i}`,
        timeSec: clampedT,
        label: m.label.trim().slice(0, 60),
        color: m.color && /^#[0-9a-fA-F]{6}$/.test(m.color) ? m.color : '#38BDF8',
      });
    }
    markers.sort((a, b) => a.timeSec - b.timeSec);
    current.project.markers = markers;
    appliedSteps.push(`Added ${plan.addMarkers.length} director marker(s).`);
  }

  if (plan.healGaps) {
    const res = healTimelineGapsSkill(current);
    current = res.project;
    appliedSteps.push(res.summary);
  }

  return { project: current, appliedSteps };
}
