import type { Asset, StarEditProject } from '../schema/projectSchema';

export type MediaBinFilter = 'all' | 'visual' | 'audio' | 'lut';

export interface MediaBinUsageRef {
  trackId: string;
  clipId: string;
  startSec: number;
}

export interface MediaBinEntry {
  asset: Asset;
  category: Exclude<MediaBinFilter, 'all'>;
  previewImageUrl: string | null;
  usageCount: number;
  firstUse: MediaBinUsageRef | null;
}

export interface MediaBinSummary {
  counts: Record<MediaBinFilter, number>;
  entries: MediaBinEntry[];
}

export function classifyAssetCategory(asset: Asset): Exclude<MediaBinFilter, 'all'> {
  if (asset.type === 'audio' || asset.type === 'sfx') return 'audio';
  if (asset.type === 'lut3d' || asset.type === 'gltf' || asset.type === 'font') return 'lut';
  return 'visual';
}

export function resolveAssetPreviewImage(asset: Asset): string | null {
  if (asset.type === 'image') return asset.path;
  if (/\.(png|jpe?g|webp|gif|avif)(\?.*)?$/i.test(asset.path)) return asset.path;
  return null;
}

/**
 * Indexes all project assets with live timeline usage counts, jump-to-clip coordinates,
 * category counts, and instant text/category filtering for the Media Pool bin.
 */
export function buildMediaBinSummary(
  project: StarEditProject,
  filter: MediaBinFilter = 'all',
  rawQuery = '',
): MediaBinSummary {
  const usageMap = new Map<string, { count: number; firstUse: MediaBinUsageRef | null }>();

  for (const track of project.tracks) {
    for (const clip of track.clips) {
      const ids = new Set<string>();
      if (clip.assetId) ids.add(clip.assetId);
      if (typeof clip.props?.imageAssetId === 'string' && clip.props.imageAssetId) {
        ids.add(clip.props.imageAssetId);
      }
      for (const id of ids) {
        const cur = usageMap.get(id) ?? { count: 0, firstUse: null };
        cur.count += 1;
        if (!cur.firstUse || clip.startSec < cur.firstUse.startSec) {
          cur.firstUse = { trackId: track.id, clipId: clip.id, startSec: clip.startSec };
        }
        usageMap.set(id, cur);
      }
    }
  }

  // Also count Master Grade LUT usage
  if (project.masterGrade?.lutAssetId) {
    const id = project.masterGrade.lutAssetId;
    const cur = usageMap.get(id) ?? { count: 0, firstUse: null };
    cur.count += 1;
    usageMap.set(id, cur);
  }

  const counts: Record<MediaBinFilter, number> = {
    all: project.assets.length,
    visual: 0,
    audio: 0,
    lut: 0,
  };

  const query = rawQuery.trim().toLowerCase();
  const entries: MediaBinEntry[] = [];

  for (const asset of project.assets) {
    const category = classifyAssetCategory(asset);
    counts[category] += 1;

    if (filter !== 'all' && category !== filter) continue;
    if (query) {
      const hay = `${asset.name ?? ''} ${asset.id} ${asset.path} ${asset.type}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }

    const usage = usageMap.get(asset.id);
    entries.push({
      asset,
      category,
      previewImageUrl: resolveAssetPreviewImage(asset),
      usageCount: usage?.count ?? 0,
      firstUse: usage?.firstUse ?? null,
    });
  }

  return { counts, entries };
}
