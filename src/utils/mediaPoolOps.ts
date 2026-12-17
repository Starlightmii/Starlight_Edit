import type { Asset, StarEditProject } from '../schema/projectSchema';
import { buildMediaBinSummary, type MediaBinEntry, type MediaBinUsageRef } from './mediaBin';

export type MediaSortMode = 'timeline' | 'name' | 'type' | 'usage';

export function sortAndFilterMediaEntries(
  entries: MediaBinEntry[],
  sortMode: MediaSortMode,
  unusedOnly = false,
): MediaBinEntry[] {
  const base = unusedOnly ? entries.filter((e) => e.usageCount === 0) : [...entries];
  if (sortMode === 'timeline') {
    return base.sort((a, b) => {
      const aTime = a.firstUse?.startSec ?? Number.POSITIVE_INFINITY;
      const bTime = b.firstUse?.startSec ?? Number.POSITIVE_INFINITY;
      if (aTime !== bTime) return aTime - bTime;
      return (a.asset.name || a.asset.id).localeCompare(b.asset.name || b.asset.id);
    });
  }
  if (sortMode === 'name') {
    return base.sort((a, b) =>
      (a.asset.name || a.asset.id).localeCompare(b.asset.name || b.asset.id),
    );
  }
  if (sortMode === 'type') {
    return base.sort((a, b) => {
      if (a.asset.type !== b.asset.type) return a.asset.type.localeCompare(b.asset.type);
      return (a.asset.name || a.asset.id).localeCompare(b.asset.name || b.asset.id);
    });
  }
  // 'usage'
  return base.sort((a, b) => {
    if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
    return (a.asset.name || a.asset.id).localeCompare(b.asset.name || b.asset.id);
  });
}

export function collectAssetTimelineUses(
  project: StarEditProject,
  assetId: string,
): MediaBinUsageRef[] {
  const uses: MediaBinUsageRef[] = [];
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.assetId === assetId || clip.props?.imageAssetId === assetId) {
        uses.push({
          trackId: track.id,
          clipId: clip.id,
          startSec: clip.startSec,
        });
      }
    }
  }
  return uses.sort((a, b) => a.startSec - b.startSec);
}

export function isAssetCompatibleWithClip(
  asset: Asset,
  clipKind: string | undefined,
): boolean {
  if (!clipKind) return false;
  if (asset.type === 'lut3d') return true;
  if (asset.type === 'audio' || asset.type === 'sfx') return clipKind === 'audio';
  if (asset.type === 'image' || asset.type === 'video') {
    return clipKind === 'video' || clipKind === 'shader' || clipKind === 'template';
  }
  if (asset.type === 'gltf') return clipKind === 'scene3d';
  return false;
}

export function swapSelectedClipAsset(
  project: StarEditProject,
  selectedClipId: string | null,
  asset: Asset,
): { project: StarEditProject; ok: boolean; message: string } {
  if (asset.type === 'lut3d') {
    const next = structuredClone(project);
    next.masterGrade.lutAssetId = asset.id;
    return {
      project: next,
      ok: true,
      message: `Applied ${asset.name || asset.id} as master 3D LUT.`,
    };
  }

  if (!selectedClipId) {
    return {
      project,
      ok: false,
      message: 'Select a timeline clip first to swap its source asset.',
    };
  }

  const next = structuredClone(project);
  for (const track of next.tracks) {
    const idx = track.clips.findIndex((c) => c.id === selectedClipId);
    if (idx < 0) continue;
    const clip = track.clips[idx];
    if (!isAssetCompatibleWithClip(asset, clip.kind)) {
      return {
        project,
        ok: false,
        message: `Cannot swap ${asset.type} asset onto ${clip.kind} clip.`,
      };
    }

    if (asset.type === 'audio' || asset.type === 'sfx') {
      clip.assetId = asset.id;
    } else if (asset.type === 'gltf') {
      clip.assetId = asset.id;
    } else if (clip.kind === 'template') {
      clip.props = { ...(clip.props ?? {}), imageAssetId: asset.id };
    } else {
      clip.kind = 'video';
      clip.assetId = asset.id;
    }
    return {
      project: next,
      ok: true,
      message: `Swapped "${clip.name || clip.id}" → ${asset.name || asset.id}.`,
    };
  }

  return {
    project,
    ok: false,
    message: 'Selected clip could not be found on timeline.',
  };
}

export function purgeUnusedAssets(project: StarEditProject): {
  project: StarEditProject;
  removedCount: number;
} {
  const summary = buildMediaBinSummary(project, 'all', '');
  const unusedIds = new Set(
    summary.entries.filter((e) => e.usageCount === 0).map((e) => e.asset.id),
  );
  if (unusedIds.size === 0) {
    return { project, removedCount: 0 };
  }
  const next = structuredClone(project);
  next.assets = next.assets.filter((a) => !unusedIds.has(a.id));
  return { project: next, removedCount: unusedIds.size };
}
