import type { StarEditProject } from '../schema/projectSchema';

export interface ExportTimeRange {
  inSec: number;
  outSec: number;
}

function isSubtitleTemplateClip(clip: { kind: string; templateId?: string }): boolean {
  return (
    clip.kind === 'template' &&
    (clip.templateId === 'voice_dialog_subtitle' || clip.templateId === 'karaoke_caption')
  );
}

function normalizeRange(
  project: StarEditProject,
  range?: ExportTimeRange | null,
): { inSec: number; outSec: number; isTrimmed: boolean } {
  const total = Math.max(0.2, project.project.durationSec);
  if (!range) {
    return { inSec: 0, outSec: total, isTrimmed: false };
  }
  const inSec = Math.max(0, Math.min(total - 0.1, Number(range.inSec) || 0));
  const outSec = Math.max(inSec + 0.1, Math.min(total, Number(range.outSec) || total));
  const isTrimmed = inSec > 0.01 || outSec < total - 0.01;
  return { inSec, outSec, isTrimmed };
}

function csvCell(value: string | number | undefined): string {
  const raw = value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/**
 * Formats seconds as SubRip (.srt) timestamp: HH:MM:SS,mmm
 */
export function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalMs = Math.round(clamped * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(ms)}`;
}

/**
 * Formats seconds as YouTube / Vimeo chapter timestamp: MM:SS (or H:MM:SS if >= 1 hour).
 */
export function formatChapterTimestamp(sec: number, includeHours = false): string {
  const clamped = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const s = clamped % 60;
  const totalMin = Math.floor(clamped / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  if (includeHours || h > 0) {
    return `${h}:${pad2(m)}:${pad2(s)}`;
  }
  return `${pad2(m)}:${pad2(s)}`;
}

export interface ProjectSrtExport {
  srtText: string;
  cueCount: number;
}

/**
 * Compiles all enabled subtitle clips on non-muted tracks into a standards-compliant
 * SubRip (.srt) document sorted chronologically. Honors optional In/Out Work Area trim range.
 */
export function buildProjectSrt(
  project: StarEditProject,
  range?: ExportTimeRange | null,
): ProjectSrtExport {
  const bounds = normalizeRange(project, range);
  const cues: Array<{ startSec: number; endSec: number; text: string }> = [];

  for (const track of project.tracks) {
    if (track.muted) continue;
    for (const clip of track.clips) {
      if (clip.disabled || !isSubtitleTemplateClip(clip)) continue;
      const rawText = typeof clip.props?.text === 'string' ? clip.props.text.trim() : '';
      if (!rawText) continue;
      const rawStart = Math.max(0, clip.startSec);
      const rawEnd = Math.max(rawStart + 0.1, rawStart + clip.durationSec);
      if (rawEnd <= bounds.inSec + 0.02 || rawStart >= bounds.outSec - 0.02) continue;

      const startSec = Math.max(0, rawStart - bounds.inSec);
      const endSec = Math.max(startSec + 0.1, Math.min(bounds.outSec, rawEnd) - bounds.inSec);
      cues.push({ startSec, endSec, text: rawText });
    }
  }

  cues.sort((a, b) => a.startSec - b.startSec);

  const srtText = cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${cue.text}`,
    )
    .join('\n\n');

  return {
    srtText: srtText ? `${srtText}\n` : '',
    cueCount: cues.length,
  };
}

export interface YoutubeChaptersExport {
  text: string;
  chapterCount: number;
}

/**
 * Builds YouTube-ready description chapter timestamps from project markers.
 * Ensures timestamps are sorted, deduplicated per second, and offset cleanly for In/Out ranges.
 */
export function buildYoutubeChapters(
  project: StarEditProject,
  range?: ExportTimeRange | null,
): YoutubeChaptersExport {
  const bounds = normalizeRange(project, range);
  const markers = [...(project.project.markers ?? [])].sort((a, b) => a.timeSec - b.timeSec);
  const spanSec = bounds.outSec - bounds.inSec;
  const includeHours = spanSec >= 3600;
  const seenSeconds = new Set<number>();
  const lines: string[] = [];

  for (const marker of markers) {
    if (marker.timeSec < bounds.inSec - 0.5 || marker.timeSec >= bounds.outSec - 0.05) {
      continue;
    }
    const secKey = Math.max(0, Math.floor(marker.timeSec - bounds.inSec));
    if (seenSeconds.has(secKey)) continue;
    seenSeconds.add(secKey);
    const label = (marker.label || `Chapter ${lines.length + 1}`).trim();
    lines.push(`${formatChapterTimestamp(secKey, includeHours)} ${label}`);
  }

  return {
    text: lines.join('\n'),
    chapterCount: lines.length,
  };
}

export interface CutSheetRow {
  index: number;
  trackName: string;
  bus: string;
  kind: string;
  clipName: string;
  assetId: string;
  recIn: string;
  recOut: string;
  durationSec: number;
  speed: number;
  gainDb: number;
  notes: string;
}

export interface ProjectCutSheetExport {
  csvText: string;
  rows: CutSheetRow[];
  clipCount: number;
}

/**
 * Compiles a timecode-accurate CSV Cut Sheet / Edit Decision List (EDL) for post-house review
 * and creator delivery handoff. Skips muted tracks and disabled clips.
 */
export function buildProjectCutSheetCsv(
  project: StarEditProject,
  range?: ExportTimeRange | null,
): ProjectCutSheetExport {
  const bounds = normalizeRange(project, range);
  const rawEntries: Array<{
    startSec: number;
    endSec: number;
    trackName: string;
    bus: string;
    kind: string;
    clipName: string;
    assetId: string;
    speed: number;
    gainDb: number;
    notes: string;
  }> = [];

  for (const track of project.tracks) {
    if (track.muted) continue;
    for (const clip of track.clips) {
      if (clip.disabled) continue;
      const rawStart = Math.max(0, clip.startSec);
      const rawEnd = Math.max(rawStart + 0.05, rawStart + clip.durationSec);
      if (rawEnd <= bounds.inSec + 0.02 || rawStart >= bounds.outSec - 0.02) continue;

      const startSec = Math.max(0, rawStart - bounds.inSec);
      const endSec = Math.max(startSec + 0.05, Math.min(bounds.outSec, rawEnd) - bounds.inSec);
      const detailNotes: string[] = [];
      if (clip.preset) detailNotes.push(`shader:${clip.preset}`);
      if (clip.templateId) detailNotes.push(`tpl:${clip.templateId}`);
      if (clip.scene3dPreset) detailNotes.push(`3d:${clip.scene3dPreset}`);
      if (clip.transitionOut) detailNotes.push(`tx:${clip.transitionOut.type}`);

      rawEntries.push({
        startSec,
        endSec,
        trackName: track.name || track.id,
        bus: track.bus || track.kind,
        kind: clip.kind,
        clipName: clip.name || clip.id,
        assetId: clip.assetId || '-',
        speed: Number((clip.speed ?? 1).toFixed(2)),
        gainDb: Number((clip.gainDb ?? 0).toFixed(1)),
        notes: detailNotes.join(' · '),
      });
    }
  }

  rawEntries.sort((a, b) => a.startSec - b.startSec || a.trackName.localeCompare(b.trackName));

  const rows: CutSheetRow[] = rawEntries.map((entry, idx) => ({
    index: idx + 1,
    trackName: entry.trackName,
    bus: entry.bus,
    kind: entry.kind,
    clipName: entry.clipName,
    assetId: entry.assetId,
    recIn: formatSrtTimestamp(entry.startSec).replace(',', '.'),
    recOut: formatSrtTimestamp(entry.endSec).replace(',', '.'),
    durationSec: Number((entry.endSec - entry.startSec).toFixed(2)),
    speed: entry.speed,
    gainDb: entry.gainDb,
    notes: entry.notes,
  }));

  const header = [
    '#',
    'Track',
    'Bus',
    'Kind',
    'Clip Name',
    'Asset ID',
    'Rec In',
    'Rec Out',
    'Duration (s)',
    'Speed',
    'Gain (dB)',
    'Notes',
  ].join(',');

  const body = rows.map((r) =>
    [
      r.index,
      r.trackName,
      r.bus,
      r.kind,
      r.clipName,
      r.assetId,
      r.recIn,
      r.recOut,
      r.durationSec.toFixed(2),
      `${r.speed}x`,
      `${r.gainDb}dB`,
      r.notes,
    ]
      .map(csvCell)
      .join(','),
  );

  const csvText = `${[header, ...body].join('\n')}\n`;
  return {
    csvText,
    rows,
    clipCount: rows.length,
  };
}

/**
 * Pure interleaved multi-channel PCM Float32 -> 16-bit RIFF/WAVE Uint8Array encoder.
 * Works identically in Node.js unit tests and browsers with zero external dependencies.
 */
export function encodeChannelsToWavBytes(
  channels: Float32Array[],
  sampleRate = 44100,
): Uint8Array {
  const numChannels = Math.max(1, Math.min(2, channels.length));
  const frameCount = channels[0]?.length ?? 0;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = frameCount * blockAlign;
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
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = channels[ch]?.[i] ?? 0;
      const clamped = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0));
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }
  }

  return new Uint8Array(buffer);
}

/**
 * Resolves the effective hardware or software encoder when "auto" is chosen,
 * falling back safely to ubiquitous CPU libx264 when host GPU detection is unavailable.
 */
export function resolveEncoderSelection(
  selectedEncoder: string,
  recommendedEncoder?: string | null,
): string {
  const cleanSelected = (selectedEncoder || '').trim();
  if (cleanSelected && cleanSelected !== 'auto') {
    return cleanSelected;
  }
  const cleanRec = (recommendedEncoder || '').trim();
  return cleanRec || 'libx264';
}

/**
 * Builds the FFmpeg CLI command honoring optional Work Area trim bounds (-ss / -t)
 * alongside EBU R128 loudness normalization and hardware encoder selection.
 */
export function buildRangeAwareFfmpegCommand(opts: {
  projectId: string;
  width: number;
  height: number;
  fps: number;
  encoder: string;
  videoBitrateMbps: number;
  targetLufs: number;
  truePeakDb: number;
  range?: ExportTimeRange | null;
}): string {
  const outFile = `${opts.projectId}_${opts.width}x${opts.height}_${opts.fps}fps.mp4`;
  const rangeArgs =
    opts.range && opts.range.outSec > opts.range.inSec
      ? `-ss ${opts.range.inSec.toFixed(2)} -t ${(opts.range.outSec - opts.range.inSec).toFixed(2)} `
      : '';
  const presetFlag =
    opts.encoder === 'h264_nvenc'
      ? ' -preset p5'
      : opts.encoder === 'libx264'
        ? ' -preset medium'
        : '';
  return `ffmpeg -y ${rangeArgs}-f rawvideo -pix_fmt rgba -s ${opts.width}x${opts.height} -r ${opts.fps} -i pipe:0 -af "loudnorm=I=${opts.targetLufs}:TP=${opts.truePeakDb}:LRA=11" -c:v ${opts.encoder} -b:v ${opts.videoBitrateMbps}M${presetFlag} -pix_fmt yuv420p -movflags +faststart "${outFile}"`;
}
