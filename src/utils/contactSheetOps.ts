import type { StarEditProject } from '../schema/projectSchema';
import { formatTimecode } from '../schema/projectSchema';
import { findPrimaryVisualTrack } from '../schema/validator';
import type { ExposureStatus } from './scopeStats';

export type ContactSheetSampleMode = 'full' | 'work-area' | 'chapters';
export type ContactSheetThemeTone = 'dark' | 'light';

export interface ContactSheetOptions {
  mode?: ContactSheetSampleMode;
  inSec?: number;
  outSec?: number;
  showSafeZones?: boolean;
  includeHeader?: boolean;
  themeTone?: ContactSheetThemeTone;
}

export interface ContactSheetTimestampSample {
  timeSec: number;
  sourceHint?: string;
}

export interface ContactSheetHeaderMeta {
  title: string;
  specLine: string;
  rangeLine: string;
}

export interface ContactSheetExposureSummary {
  safeCount: number;
  darkCount: number;
  hotCount: number;
  clippedCount: number;
  avgPeakIre: number;
}

function clampTime(t: number, maxDur: number): number {
  const safeMax = Math.max(0.08, maxDur - 0.06);
  return Number(Math.max(0.04, Math.min(safeMax, t)).toFixed(2));
}

function buildEvenSamples(
  startSec: number,
  endSec: number,
  count: number,
  sourceHint?: string,
): ContactSheetTimestampSample[] {
  const safeCount = Math.max(1, count);
  const span = Math.max(0.05, endSec - startSec);
  const samples: ContactSheetTimestampSample[] = [];
  for (let i = 0; i < safeCount; i++) {
    const ratio = safeCount === 1 ? 0.5 : i / (safeCount - 1);
    const t = startSec + ratio * span;
    samples.push({
      timeSec: Number(t.toFixed(2)),
      ...(sourceHint ? { sourceHint } : {}),
    });
  }
  return samples;
}

/**
 * Deterministically selects contact-sheet sample timestamps based on sampling mode:
 * - 'full': evenly distributed across the full project duration
 * - 'work-area': evenly distributed within the In..Out range when valid
 * - 'chapters': prioritizes timeline markers & visual scene cuts
 */
export function computeContactSheetTimestamps(
  project: StarEditProject,
  totalCells: number,
  options: ContactSheetOptions = {},
): {
  samples: ContactSheetTimestampSample[];
  rangeLabel: string;
  activeMode: ContactSheetSampleMode;
} {
  const safeCount = Math.max(1, Math.min(25, Math.floor(totalCells)));
  const dur = Math.max(0.15, project.project.durationSec);
  const requestedMode: ContactSheetSampleMode = options.mode ?? 'full';

  if (
    requestedMode === 'work-area' &&
    typeof options.inSec === 'number' &&
    typeof options.outSec === 'number' &&
    options.outSec > options.inSec + 0.05
  ) {
    const start = Math.max(0.02, Math.min(dur - 0.12, options.inSec + 0.02));
    const end = Math.max(start + 0.06, Math.min(dur - 0.05, options.outSec - 0.02));
    return {
      samples: buildEvenSamples(start, end, safeCount),
      rangeLabel: `Work Area ${options.inSec.toFixed(1)}s–${options.outSec.toFixed(1)}s`,
      activeMode: 'work-area',
    };
  }

  if (requestedMode === 'chapters') {
    const chosen: ContactSheetTimestampSample[] = [];
    const pushIfDistinct = (timeSec: number, hint?: string, minGapSec = 0.35) => {
      const clamped = clampTime(timeSec, dur);
      if (chosen.some((item) => Math.abs(item.timeSec - clamped) < minGapSec)) return;
      chosen.push({ timeSec: clamped, ...(hint ? { sourceHint: hint } : {}) });
    };

    const markers = [...(project.project.markers ?? [])].sort((a, b) => a.timeSec - b.timeSec);
    for (const marker of markers) {
      if (chosen.length >= safeCount) break;
      pushIfDistinct(marker.timeSec + 0.05, marker.label, 0.3);
    }

    const primary = findPrimaryVisualTrack(project);
    const clips = [...(primary?.clips ?? [])].sort((a, b) => a.startSec - b.startSec);
    for (const clip of clips) {
      if (chosen.length >= safeCount) break;
      const offset = Math.min(0.45, clip.durationSec * 0.25);
      pushIfDistinct(clip.startSec + offset, clip.name ?? clip.preset ?? 'Scene', 0.35);
    }

    // Backfill remaining slots with evenly spaced samples if fewer chapters than cells
    if (chosen.length < safeCount) {
      const fillers = buildEvenSamples(0.05, Math.max(0.15, dur - 0.08), safeCount * 2);
      for (const filler of fillers) {
        if (chosen.length >= safeCount) break;
        pushIfDistinct(filler.timeSec, undefined, 0.2);
      }
    }

    // If timeline is very short and still missing cells, pad evenly
    while (chosen.length < safeCount) {
      const ratio = safeCount === 1 ? 0.5 : chosen.length / Math.max(1, safeCount - 1);
      chosen.push({ timeSec: clampTime(ratio * dur, dur) });
    }

    chosen.sort((a, b) => a.timeSec - b.timeSec);
    return {
      samples: chosen.slice(0, safeCount),
      rangeLabel: markers.length > 0 ? 'Chapters & Markers' : 'Scene Cuts',
      activeMode: 'chapters',
    };
  }

  return {
    samples: buildEvenSamples(0.05, Math.max(0.15, dur - 0.08), safeCount),
    rangeLabel: `Full Sequence (0.0s–${dur.toFixed(1)}s)`,
    activeMode: 'full',
  };
}

/**
 * Builds crisp studio slate metadata rendered in the top bar of the contact sheet PNG.
 */
export function buildContactSheetHeaderMeta(
  project: StarEditProject,
  rangeLabel: string,
  cols: number,
  rows: number,
): ContactSheetHeaderMeta {
  const clipCount = project.tracks.reduce((acc, tr) => acc + tr.clips.length, 0);
  const title = (project.project.title || project.project.id || 'StarEdit Sequence').trim();
  const cs = (project.project.colorSpace || 'rec709').toUpperCase();
  return {
    title,
    specLine: `${project.project.width}×${project.project.height} · ${project.project.fps} fps · ${cs} · ${cols}×${rows}`,
    rangeLine: `${rangeLabel} · ${clipCount} clips`,
  };
}

/**
 * Summarizes per-cell Rec.709 exposure telemetry across a rendered contact sheet.
 */
export function summarizeSheetExposure(
  frames: Array<{
    exposure?: { avgIre: number; peakIre: number; status: ExposureStatus };
  }>,
): ContactSheetExposureSummary {
  let safeCount = 0;
  let darkCount = 0;
  let hotCount = 0;
  let clippedCount = 0;
  let peakSum = 0;
  let measured = 0;

  for (const frame of frames) {
    if (!frame.exposure) continue;
    measured++;
    peakSum += frame.exposure.peakIre;
    switch (frame.exposure.status) {
      case 'clipped':
        clippedCount++;
        break;
      case 'hot':
        hotCount++;
        break;
      case 'dark':
        darkCount++;
        break;
      default:
        safeCount++;
        break;
    }
  }

  return {
    safeCount,
    darkCount,
    hotCount,
    clippedCount,
    avgPeakIre: measured > 0 ? Number((peakSum / measured).toFixed(1)) : 0,
  };
}

/**
 * Formats contact-sheet frames into clean copyable QA timecode notes.
 */
export function formatContactSheetTimestampsCopy(
  frames: Array<{
    timeSec: number;
    frame: number;
    label: string;
    exposure?: { avgIre: number; peakIre: number; status: ExposureStatus };
  }>,
  fps: number,
): string {
  return frames
    .map((f, idx) => {
      const tc = formatTimecode(f.timeSec, fps);
      const exp = f.exposure
        ? ` · ${Math.round(f.exposure.peakIre)} IRE (${f.exposure.status.toUpperCase()})`
        : '';
      return `#${idx + 1} [${tc}] ${f.label}${exp}`;
    })
    .join('\n');
}
