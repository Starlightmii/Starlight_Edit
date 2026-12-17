import type { Asset, StarEditProject } from '../schema/projectSchema';

export interface SourceTrimRange {
  inSec: number;
  outSec: number;
  playheadSec: number;
  totalDurationSec: number;
}

export function formatSourceClock(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
}

export function isNonBrowserProceduralPath(path?: string | null): boolean {
  return typeof path === 'string' && path.trim().toLowerCase().startsWith('procedural://');
}

export function resolveProceduralSfxPreset(
  asset: Pick<Asset, 'path' | 'sfxPreset'>,
): 'whoosh' | 'sub_drop' | 'ui_tick' | 'glitch_riser' | null {
  if (asset.sfxPreset) return asset.sfxPreset;
  const raw = (asset.path ?? '').trim().toLowerCase();
  if (!raw.startsWith('procedural://sfx/')) return null;
  const slug = raw.slice('procedural://sfx/'.length);
  if (slug === 'whoosh' || slug === 'sub_drop' || slug === 'ui_tick' || slug === 'glitch_riser') {
    return slug;
  }
  return null;
}

export function resolveAssetSourceDuration(asset: Asset): number {
  if (typeof asset.durationSec === 'number' && Number.isFinite(asset.durationSec) && asset.durationSec > 0.2) {
    return Number(asset.durationSec.toFixed(2));
  }
  switch (asset.type) {
    case 'image':
      return 12;
    case 'sfx':
      return 2;
    case 'audio':
      return 30;
    case 'video':
      return 12;
    default:
      return 5;
  }
}

export function clampSourceRange(
  totalDurationSec: number,
  inSec: number,
  outSec: number,
  minSpanSec = 0.4,
): { inSec: number; outSec: number; durationSec: number } {
  const total = Math.max(minSpanSec, Number.isFinite(totalDurationSec) ? totalDurationSec : 5);
  const clampedIn = Math.max(0, Math.min(total - minSpanSec, Number.isFinite(inSec) ? inSec : 0));
  const clampedOut = Math.max(
    clampedIn + minSpanSec,
    Math.min(total, Number.isFinite(outSec) ? outSec : total),
  );
  return {
    inSec: Number(clampedIn.toFixed(2)),
    outSec: Number(clampedOut.toFixed(2)),
    durationSec: Number((clampedOut - clampedIn).toFixed(2)),
  };
}

export function markSourceIn(range: SourceTrimRange, atSec: number, minSpanSec = 0.4): SourceTrimRange {
  const safeAt = Math.max(0, Math.min(range.totalDurationSec - minSpanSec, atSec));
  const nextOut = Math.max(range.outSec, safeAt + minSpanSec);
  const clamped = clampSourceRange(range.totalDurationSec, safeAt, nextOut, minSpanSec);
  return {
    ...range,
    inSec: clamped.inSec,
    outSec: clamped.outSec,
    playheadSec: Math.max(clamped.inSec, Math.min(clamped.outSec, range.playheadSec)),
  };
}

export function markSourceOut(range: SourceTrimRange, atSec: number, minSpanSec = 0.4): SourceTrimRange {
  const safeAt = Math.max(minSpanSec, Math.min(range.totalDurationSec, atSec));
  const nextIn = Math.min(range.inSec, safeAt - minSpanSec);
  const clamped = clampSourceRange(range.totalDurationSec, nextIn, safeAt, minSpanSec);
  return {
    ...range,
    inSec: clamped.inSec,
    outSec: clamped.outSec,
    playheadSec: Math.max(clamped.inSec, Math.min(clamped.outSec, range.playheadSec)),
  };
}

export function generateDeterministicWaveformBars(seed: string, count = 36): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i += 1) {
    h ^= i * 2654435761;
    h = Math.imul(h, 16777619);
    const norm = ((h >>> 0) % 1000) / 1000;
    const envelope = Math.sin(((i + 0.5) / count) * Math.PI);
    const val = 0.18 + (0.25 + 0.75 * envelope) * (0.28 + norm * 0.72);
    bars.push(Number(Math.min(1, Math.max(0.16, val)).toFixed(3)));
  }
  return bars;
}

export interface SubclipInsertResult {
  project: StarEditProject;
  clipId: string;
  trackId: string;
  label: string;
  startSec: number;
  durationSec: number;
}

export function buildSubclipPlacement(
  project: StarEditProject,
  asset: Asset,
  opts: {
    inSec: number;
    outSec: number;
    atTimeSec: number;
    mode: 'playhead' | 'append';
    idSuffix?: string;
  },
): SubclipInsertResult | null {
  if (asset.type === 'lut3d') {
    const next = structuredClone(project);
    if (!next.assets.some((a) => a.id === asset.id)) {
      next.assets.push(asset);
    }
    next.masterGrade.lutAssetId = asset.id;
    return {
      project: next,
      clipId: asset.id,
      trackId: '',
      label: asset.name ?? asset.id,
      startSec: opts.atTimeSec,
      durationSec: 0,
    };
  }

  const next = structuredClone(project);
  if (!next.assets.some((a) => a.id === asset.id)) {
    next.assets.push(asset);
  }

  const totalDur = resolveAssetSourceDuration(asset);
  const range = clampSourceRange(totalDur, opts.inSec, opts.outSec);
  const isTrimmed = asset.type !== 'image' && (range.inSec > 0.05 || range.outSec < totalDur - 0.05);
  const baseName = asset.name ?? asset.id;
  const label = isTrimmed
    ? `${baseName} (${formatSourceClock(range.inSec)}→${formatSourceClock(range.outSec)})`
    : baseName;
  const clipId = `sub_${opts.idSuffix ?? `${Date.now().toString(36).slice(-5)}_${Math.random().toString(36).slice(2, 5)}`}`;

  if (asset.type === 'audio' || asset.type === 'sfx') {
    const lower = `${asset.id} ${baseName}`.toLowerCase();
    const preferredBus =
      asset.type === 'sfx'
        ? 'sfx'
        : lower.includes('vo_') || lower.includes('voice') || lower.includes('dialog')
          ? 'dialogue'
          : 'bgm';
    const track =
      next.tracks.find((t) => t.kind === 'audio' && t.bus === preferredBus) ??
      next.tracks.find((t) => t.kind === 'audio');
    if (!track) return null;

    const endSec = track.clips.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0);
    const startSec = Number(
      Math.max(0, opts.mode === 'append' ? endSec : opts.atTimeSec).toFixed(3),
    );
    track.clips.push({
      id: clipId,
      name: label,
      kind: 'audio',
      assetId: asset.id,
      startSec,
      durationSec: range.durationSec,
      sourceOffsetSec: range.inSec,
      gainDb: preferredBus === 'dialogue' ? 0.5 : -2,
    });
    next.project.durationSec = Number(
      Math.max(next.project.durationSec, startSec + range.durationSec).toFixed(3),
    );
    return {
      project: next,
      clipId,
      trackId: track.id,
      label,
      startSec,
      durationSec: range.durationSec,
    };
  }

  // Visual (image / video)
  const track =
    (asset.type === 'image' ? next.tracks.find((t) => t.id === 'track_plates') : undefined) ??
    next.tracks.find((t) => t.id === 'track_bg') ??
    next.tracks.find((t) => t.kind === 'visual');
  if (!track) return null;

  const endSec = track.clips.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0);
  const startSec = Number(
    Math.max(0, opts.mode === 'append' ? endSec : opts.atTimeSec).toFixed(3),
  );
  track.clips.push({
    id: clipId,
    name: label,
    kind: 'video',
    assetId: asset.id,
    preset: 'obsidian_void',
    startSec,
    durationSec: range.durationSec,
    sourceOffsetSec: asset.type === 'video' ? range.inSec : undefined,
    transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
  });
  next.project.durationSec = Number(
    Math.max(next.project.durationSec, startSec + range.durationSec).toFixed(3),
  );
  return {
    project: next,
    clipId,
    trackId: track.id,
    label,
    startSec,
    durationSec: range.durationSec,
  };
}
