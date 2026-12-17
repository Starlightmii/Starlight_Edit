import type { StarEditProject } from '../schema/projectSchema';
import { snapCloseGaps, validateTimeline } from '../schema/validator';
import { buildProjectSrt, buildYoutubeChapters } from './deliveryExport';
import { detectActiveEqPreset, EQ_PRESETS, isEqFlat } from './parametricEq';
import { isToneCurvesActive } from './toneCurves';

export type PreflightSeverity = 'pass' | 'warn' | 'error';
export type PreflightCategory = 'video' | 'timeline' | 'audio' | 'delivery';

export interface PreflightCheck {
  id: string;
  category: PreflightCategory;
  title: string;
  detail: string;
  severity: PreflightSeverity;
  seekTimeSec?: number;
  autoFixable?: boolean;
}

export interface PreflightReport {
  score: number;
  grade: 'Ready' | 'Review' | 'Blocked';
  passCount: number;
  warnCount: number;
  errorCount: number;
  fixableCount: number;
  checks: PreflightCheck[];
}

export interface PreflightAutoFixResult {
  project: StarEditProject;
  fixedCount: number;
  summary: string[];
}

function hasActiveClipsOnAudioRole(
  project: StarEditProject,
  role: 'bgm' | 'dialogue',
): boolean {
  return project.tracks.some(
    (track) =>
      track.kind === 'audio' &&
      !track.muted &&
      track.bus === role &&
      track.clips.some((clip) => !clip.disabled),
  );
}

/**
 * Deterministic broadcast & creator delivery sequence audit.
 * Inspects geometry, primary timeline continuity, audio loudness/sidechain,
 * muted/disabled layers, mastering state, and companion deliverables.
 */
export function runProjectPreflight(project: StarEditProject): PreflightReport {
  const checks: PreflightCheck[] = [];

  // 1. Broadcast encoder frame dimensions (YUV420p requires even width & height)
  const { width, height, fps } = project.project;
  const dimsValid = width >= 320 && height >= 320 && width % 2 === 0 && height % 2 === 0;
  checks.push(
    dimsValid
      ? {
          id: 'dimensions_even',
          category: 'video',
          title: 'Encoder Frame Geometry',
          detail: `${width}×${height} @ ${fps}fps (even YUV420p dimensions)`,
          severity: 'pass',
        }
      : {
          id: 'dimensions_even',
          category: 'video',
          title: 'Non-Standard Frame Dimensions',
          detail: `${width}×${height} must use even pixel dimensions >= 320 for H.264/MP4 delivery.`,
          severity: 'error',
          autoFixable: true,
        },
  );

  // 2. Timeline continuity & asset integrity
  const validation = validateTimeline(project);
  const missingAssets = validation.issues.filter((i) => i.code === 'MISSING_ASSET');
  const firstGapOrOverlap = validation.issues.find(
    (i) =>
      i.code === 'PRIMARY_GAP' ||
      i.code === 'LEADING_GAP' ||
      i.code === 'TRAILING_GAP' ||
      i.code === 'PRIMARY_OVERLAP',
  );

  if (validation.gapCount > 0 || validation.overlapCount > 0) {
    const parts: string[] = [];
    if (validation.gapCount > 0) {
      parts.push(`${validation.gapCount} black-frame gap${validation.gapCount === 1 ? '' : 's'}`);
    }
    if (validation.overlapCount > 0) {
      parts.push(`${validation.overlapCount} overlap${validation.overlapCount === 1 ? '' : 's'}`);
    }
    checks.push({
      id: 'timeline_continuity',
      category: 'timeline',
      title: 'Primary Track Continuity',
      detail: `Detected ${parts.join(' and ')} on primary visual track.`,
      severity: 'error',
      seekTimeSec: firstGapOrOverlap?.startSec ?? 0,
      autoFixable: true,
    });
  } else if (missingAssets.length > 0) {
    checks.push({
      id: 'timeline_continuity',
      category: 'timeline',
      title: 'Missing Asset References',
      detail: `${missingAssets.length} clip or LUT reference${missingAssets.length === 1 ? '' : 's'} cannot be resolved.`,
      severity: 'error',
      autoFixable: false,
    });
  } else {
    checks.push({
      id: 'timeline_continuity',
      category: 'timeline',
      title: 'Primary Track Continuity',
      detail: '0 black-frame gaps · 0 primary overlaps · all assets linked',
      severity: 'pass',
    });
  }

  // 3. Audio Loudness & True Peak Ceiling (EBU R128)
  const { targetLufs, truePeakDb } = project.audioMaster;
  if (truePeakDb > -1.0) {
    checks.push({
      id: 'audio_loudness_ceiling',
      category: 'audio',
      title: 'True Peak Limiter Headroom',
      detail: `True peak ceiling (${truePeakDb.toFixed(1)} dBTP) exceeds -1.0 dBTP broadcast safe limit.`,
      severity: 'error',
      autoFixable: true,
    });
  } else if (targetLufs < -24 || targetLufs > -10) {
    checks.push({
      id: 'audio_loudness_ceiling',
      category: 'audio',
      title: 'Target Loudness Range',
      detail: `Target loudness (${targetLufs} LUFS) is outside standard broadcast/web range (-24 to -10 LUFS).`,
      severity: 'warn',
      autoFixable: true,
    });
  } else {
    checks.push({
      id: 'audio_loudness_ceiling',
      category: 'audio',
      title: 'EBU R128 Loudness & Peak',
      detail: `${targetLufs.toFixed(1)} LUFS target · ${truePeakDb.toFixed(1)} dBTP limiter ceiling`,
      severity: 'pass',
    });
  }

  // 4. Dialogue vs BGM Sidechain Ducking
  const hasBgm = hasActiveClipsOnAudioRole(project, 'bgm');
  const hasDialogue = hasActiveClipsOnAudioRole(project, 'dialogue');
  const ducking = project.audioMaster.sidechainDuckBgmFromDialogue;
  if (hasBgm && hasDialogue) {
    if (!ducking.enabled) {
      checks.push({
        id: 'sidechain_ducking',
        category: 'audio',
        title: 'BGM Sidechain Ducking Off',
        detail: 'Both active music and dialogue buses exist; enable auto-ducking for speech clarity.',
        severity: 'warn',
        autoFixable: true,
      });
    } else {
      checks.push({
        id: 'sidechain_ducking',
        category: 'audio',
        title: 'Dialogue Sidechain Ducking',
        detail: `Active (${ducking.duckDb} dB BGM reduction under dialogue)`,
        severity: 'pass',
      });
    }
  } else {
    checks.push({
      id: 'sidechain_ducking',
      category: 'audio',
      title: 'Audio Bus Routing',
      detail: 'No conflicting music + dialogue bus overlap detected.',
      severity: 'pass',
    });
  }

  // 5. Muted tracks or disabled clips check
  const mutedNonEmptyTracks = project.tracks.filter((t) => t.muted && t.clips.length > 0);
  const disabledClips: Array<{ startSec: number; name: string }> = [];
  let totalClips = 0;
  for (const track of project.tracks) {
    totalClips += track.clips.length;
    for (const clip of track.clips) {
      if (clip.disabled) {
        disabledClips.push({ startSec: clip.startSec, name: clip.name || clip.id });
      }
    }
  }

  if (mutedNonEmptyTracks.length > 0 || disabledClips.length > 0) {
    const parts: string[] = [];
    if (mutedNonEmptyTracks.length > 0) {
      parts.push(
        `${mutedNonEmptyTracks.length} muted track${mutedNonEmptyTracks.length === 1 ? '' : 's'}`,
      );
    }
    if (disabledClips.length > 0) {
      parts.push(`${disabledClips.length} disabled clip${disabledClips.length === 1 ? '' : 's'}`);
    }
    const firstSeek =
      disabledClips[0]?.startSec ?? mutedNonEmptyTracks[0]?.clips[0]?.startSec ?? 0;
    checks.push({
      id: 'muted_or_disabled',
      category: 'timeline',
      title: 'Muted / Disabled Layers',
      detail: `${parts.join(' and ')} will be excluded from final render.`,
      severity: 'warn',
      seekTimeSec: firstSeek,
      autoFixable: false,
    });
  } else {
    checks.push({
      id: 'muted_or_disabled',
      category: 'timeline',
      title: 'Track & Clip Activity',
      detail: `All ${project.tracks.length} tracks and ${totalClips} clips active for export`,
      severity: 'pass',
    });
  }

  // 6. Mastering Chain Status (EQ + Tone Curves)
  const eqFlat = isEqFlat(project.audioMaster.eq);
  const eqPreset = detectActiveEqPreset(project.audioMaster.eq);
  const eqPresetLabel = eqPreset
    ? (EQ_PRESETS.find((p) => p.id === eqPreset)?.label ?? eqPreset.replace(/_/g, ' '))
    : null;
  const eqLabel = eqFlat ? 'Flat' : eqPresetLabel ?? 'Custom 4-Band';
  const curvesActive = isToneCurvesActive(project.masterGrade.curves);
  const lutActive = Boolean(project.masterGrade.lutAssetId);
  const colorLabel =
    curvesActive && lutActive
      ? 'LUT + RGB Curves'
      : curvesActive
        ? 'RGB Tone Curves'
        : lutActive
          ? '3D LUT Grade'
          : 'Primary Balance';

  checks.push({
    id: 'master_processing',
    category: 'audio',
    title: 'Mastering Pipeline',
    detail: `Master EQ: ${eqLabel} · Color: ${colorLabel}`,
    severity: 'pass',
  });

  // 7. Creator Companion Deliverables (SRT Captions & Chapters)
  const srt = buildProjectSrt(project);
  const chapters = buildYoutubeChapters(project);
  if (srt.cueCount > 0 || chapters.chapterCount > 0) {
    checks.push({
      id: 'captions_and_chapters',
      category: 'delivery',
      title: 'Companion Deliverables',
      detail: `${srt.cueCount} SRT caption cue${srt.cueCount === 1 ? '' : 's'} · ${chapters.chapterCount} YouTube chapter${chapters.chapterCount === 1 ? '' : 's'} ready`,
      severity: 'pass',
    });
  } else {
    checks.push({
      id: 'captions_and_chapters',
      category: 'delivery',
      title: 'Companion Deliverables',
      detail: 'No SRT captions or timeline chapter markers defined yet.',
      severity: 'warn',
      autoFixable: false,
    });
  }

  const passCount = checks.filter((c) => c.severity === 'pass').length;
  const warnCount = checks.filter((c) => c.severity === 'warn').length;
  const errorCount = checks.filter((c) => c.severity === 'error').length;
  const fixableCount = checks.filter(
    (c) => c.severity !== 'pass' && c.autoFixable === true,
  ).length;

  const rawScore = 100 - errorCount * 22 - warnCount * 8;
  const score = Math.max(0, Math.min(100, rawScore));
  const grade: PreflightReport['grade'] =
    errorCount > 0 ? 'Blocked' : warnCount > 0 ? 'Review' : 'Ready';

  return {
    score,
    grade,
    passCount,
    warnCount,
    errorCount,
    fixableCount,
    checks,
  };
}

/**
 * Safely auto-fixes all non-destructive pre-flight errors & warnings
 * (even dimensions, primary track gaps/overlaps, true-peak/LUFS range, sidechain ducking).
 */
export function applyPreflightAutoFixes(project: StarEditProject): PreflightAutoFixResult {
  let next: StarEditProject = structuredClone(project);
  const summary: string[] = [];

  // 1. Even frame dimensions >= 320
  const curW = next.project.width;
  const curH = next.project.height;
  const fixedW = Math.max(320, curW % 2 === 0 ? curW : curW + 1);
  const fixedH = Math.max(320, curH % 2 === 0 ? curH : curH + 1);
  if (fixedW !== curW || fixedH !== curH) {
    next.project.width = fixedW;
    next.project.height = fixedH;
    summary.push(`Aligned frame dimensions to even ${fixedW}×${fixedH}`);
  }

  // 2. Primary track gaps & overlaps
  const validation = validateTimeline(next);
  if (validation.gapCount > 0 || validation.overlapCount > 0) {
    next = snapCloseGaps(next);
    summary.push('Closed primary visual track gaps & overlaps');
  }

  // 3. True peak ceiling & LUFS broadcast range
  if (next.audioMaster.truePeakDb > -1.0) {
    next.audioMaster.truePeakDb = -1.5;
    summary.push('Clamped true peak limiter ceiling to -1.5 dBTP');
  }
  if (next.audioMaster.targetLufs < -24 || next.audioMaster.targetLufs > -10) {
    next.audioMaster.targetLufs = -14;
    summary.push('Calibrated target loudness to -14.0 LUFS');
  }

  // 4. Enable BGM sidechain ducking if both BGM + dialogue exist
  if (
    hasActiveClipsOnAudioRole(next, 'bgm') &&
    hasActiveClipsOnAudioRole(next, 'dialogue') &&
    !next.audioMaster.sidechainDuckBgmFromDialogue.enabled
  ) {
    next.audioMaster.sidechainDuckBgmFromDialogue = {
      ...next.audioMaster.sidechainDuckBgmFromDialogue,
      enabled: true,
      duckDb: Math.min(-6, next.audioMaster.sidechainDuckBgmFromDialogue.duckDb || -8),
    };
    summary.push('Enabled dialogue-triggered BGM sidechain ducking');
  }

  return {
    project: next,
    fixedCount: summary.length,
    summary,
  };
}
