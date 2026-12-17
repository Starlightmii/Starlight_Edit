import type { SfxPreset } from '../engine/EngineAdapter';
import type { Asset, Clip, StarEditProject, Track } from '../schema/projectSchema';

export interface SfxCatalogEntry {
  id: SfxPreset;
  name: string;
  detail: string;
  category: 'transition' | 'impact' | 'ui' | 'riser';
  defaultDurationSec: number;
  preRollSec: number;
  bars: number[];
}

export const SFX_CATALOG: SfxCatalogEntry[] = [
  {
    id: 'whoosh',
    name: 'Prism Whoosh',
    detail: 'Bandpass sweep',
    category: 'transition',
    defaultDurationSec: 0.9,
    preRollSec: 0.25,
    bars: [22, 35, 58, 86, 100, 74, 52, 34, 24, 16, 12, 10],
  },
  {
    id: 'sub_drop',
    name: 'Sub-Bass Impact',
    detail: '118Hz -> 34Hz slam',
    category: 'impact',
    defaultDurationSec: 1.4,
    preRollSec: 0,
    bars: [100, 92, 76, 62, 50, 42, 34, 28, 22, 18, 14, 10],
  },
  {
    id: 'ui_tick',
    name: 'Studio UI Tick',
    detail: 'Crisp transient click',
    category: 'ui',
    defaultDurationSec: 0.4,
    preRollSec: 0,
    bars: [18, 95, 45, 20, 12, 10, 10, 12, 10, 10, 10, 10],
  },
  {
    id: 'glitch_riser',
    name: 'Glitch Riser',
    detail: 'Resonant tension lift',
    category: 'riser',
    defaultDurationSec: 1.5,
    preRollSec: 1.2,
    bars: [14, 22, 18, 34, 28, 48, 42, 64, 58, 78, 88, 100],
  },
];

export const SFX_DURATION_OPTIONS = [0.4, 0.9, 1.5, 2.5] as const;

export function findSfxTargetTrack(project: StarEditProject): Track | undefined {
  return (
    project.tracks.find((t) => t.kind === 'audio' && t.bus === 'sfx') ??
    project.tracks.find((t) => t.kind === 'audio')
  );
}

export type SfxPlacementMode = 'playhead' | 'preroll' | 'append';

export interface SfxPlacementOptions {
  mode: SfxPlacementMode;
  atTimeSec: number;
  durationSec: number;
  gainDb: number;
  fadeOutSec: number;
  idSuffix?: string;
}

export interface SfxPlacementResult {
  project: StarEditProject;
  trackId: string;
  clipId: string;
  startSec: number;
  durationSec: number;
}

function ensureProceduralSfxAsset(
  assets: Asset[],
  entry: SfxCatalogEntry,
  durationSec: number,
): { assets: Asset[]; assetId: string } {
  const canonicalId = `asset_proc_sfx_${entry.id}`;
  const existing = assets.find((a) => a.id === canonicalId);
  if (existing) {
    return { assets, assetId: canonicalId };
  }
  const newAsset: Asset = {
    id: canonicalId,
    name: entry.name,
    type: 'sfx',
    path: `procedural://sfx/${entry.id}`,
    sfxPreset: entry.id,
    durationSec,
  };
  return { assets: [...assets, newAsset], assetId: canonicalId };
}

export function buildSfxClipPlacement(
  project: StarEditProject,
  entry: SfxCatalogEntry,
  options: SfxPlacementOptions,
): SfxPlacementResult | null {
  const targetTrack = findSfxTargetTrack(project);
  if (!targetTrack) return null;

  const durationSec = Math.max(0.2, Math.min(8, Number(options.durationSec.toFixed(2))));
  const gainDb = Math.max(-24, Math.min(6, Number(options.gainDb.toFixed(1))));
  const fadeOutSec = Math.max(0, Math.min(durationSec * 0.85, Number(options.fadeOutSec.toFixed(2))));

  const trackEnd = targetTrack.clips.reduce(
    (max, c) => Math.max(max, c.startSec + c.durationSec),
    0,
  );

  let startSec: number;
  if (options.mode === 'append') {
    startSec = Number(trackEnd.toFixed(2));
  } else if (options.mode === 'preroll') {
    startSec = Math.max(0, Number((options.atTimeSec - 0.25).toFixed(2)));
  } else {
    startSec = Math.max(0, Number(options.atTimeSec.toFixed(2)));
  }

  const suffix =
    options.idSuffix ?? `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const clipId = `clip_sfx_${entry.id}_${suffix}`;

  const { assets, assetId } = ensureProceduralSfxAsset(project.assets, entry, durationSec);

  const newClip: Clip = {
    id: clipId,
    kind: 'audio',
    name: entry.name,
    assetId,
    startSec,
    durationSec,
    sourceOffsetSec: 0,
    gainDb,
    fadeInSec: 0.02,
    fadeOutSec,
    speed: 1,
    reversed: false,
    blendMode: 'normal',
    transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
    effects: [],
  };

  const nextTracks = project.tracks.map((track) =>
    track.id === targetTrack.id ? { ...track, clips: [...track.clips, newClip] } : track,
  );

  const nextDuration = Math.max(
    project.project.durationSec,
    Number((startSec + durationSec).toFixed(2)),
  );

  return {
    project: {
      ...project,
      project: { ...project.project, durationSec: nextDuration },
      assets,
      tracks: nextTracks,
    },
    trackId: targetTrack.id,
    clipId,
    startSec,
    durationSec,
  };
}

export interface SpotSfxOptions {
  durationSec: number;
  gainDb: number;
  fadeOutSec: number;
  toleranceSec?: number;
  idPrefix?: string;
}

export interface SpotSfxResult {
  project: StarEditProject;
  trackId: string;
  addedCount: number;
  firstClipId: string | null;
  firstStartSec: number | null;
}

export function spotSfxToTimelineCuts(
  project: StarEditProject,
  entry: SfxCatalogEntry,
  options: SpotSfxOptions,
): SpotSfxResult | null {
  const targetTrack = findSfxTargetTrack(project);
  if (!targetTrack) return null;

  const durationSec = Math.max(0.2, Math.min(8, Number(options.durationSec.toFixed(2))));
  const gainDb = Math.max(-24, Math.min(6, Number(options.gainDb.toFixed(1))));
  const fadeOutSec = Math.max(0, Math.min(durationSec * 0.85, Number(options.fadeOutSec.toFixed(2))));
  const tolerance = options.toleranceSec ?? 0.45;

  // Gather visual cut starts from primary visual layers (track_bg, track_plates) & markers
  const cutTimes = new Set<number>();
  for (const track of project.tracks) {
    if (track.id === 'track_bg' || track.id === 'track_plates') {
      for (const clip of track.clips) {
        if (clip.startSec > 0.2) {
          cutTimes.add(Number(clip.startSec.toFixed(2)));
        }
      }
    }
  }
  for (const marker of project.project.markers ?? []) {
    if (marker.timeSec > 0.2) {
      cutTimes.add(Number(marker.timeSec.toFixed(2)));
    }
  }

  const sortedCuts = Array.from(cutTimes).sort((a, b) => a - b);
  const existingStarts = targetTrack.clips.map((c) => c.startSec);

  const { assets, assetId } = ensureProceduralSfxAsset(project.assets, entry, durationSec);
  const addedClips: Clip[] = [];
  const prefix = options.idPrefix ?? `${Date.now().toString(36)}`;

  sortedCuts.forEach((cutSec, idx) => {
    const startSec = Math.max(0, Number((cutSec - entry.preRollSec).toFixed(2)));
    const alreadyCovered = [...existingStarts, ...addedClips.map((c) => c.startSec)].some(
      (s) => Math.abs(s - startSec) < tolerance || Math.abs(s - cutSec) < tolerance,
    );
    if (alreadyCovered) return;

    addedClips.push({
      id: `clip_spot_${entry.id}_${prefix}_${idx}`,
      kind: 'audio',
      name: `${entry.name} · Cut ${cutSec.toFixed(1)}s`,
      assetId,
      startSec,
      durationSec,
      sourceOffsetSec: 0,
      gainDb,
      fadeInSec: 0.02,
      fadeOutSec,
      speed: 1,
      reversed: false,
      blendMode: 'normal',
      transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
      effects: [],
    });
  });

  if (addedClips.length === 0) {
    return {
      project,
      trackId: targetTrack.id,
      addedCount: 0,
      firstClipId: null,
      firstStartSec: null,
    };
  }

  const nextTracks = project.tracks.map((track) =>
    track.id === targetTrack.id
      ? { ...track, clips: [...track.clips, ...addedClips] }
      : track,
  );

  const maxClipEnd = addedClips.reduce(
    (max, c) => Math.max(max, c.startSec + c.durationSec),
    project.project.durationSec,
  );

  return {
    project: {
      ...project,
      project: { ...project.project, durationSec: Number(maxClipEnd.toFixed(2)) },
      assets,
      tracks: nextTracks,
    },
    trackId: targetTrack.id,
    addedCount: addedClips.length,
    firstClipId: addedClips[0].id,
    firstStartSec: addedClips[0].startSec,
  };
}
