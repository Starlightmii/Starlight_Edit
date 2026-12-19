import type { StarEditProject } from '../schema/projectSchema';

export const DEFAULT_SHOW_CANVAS_TRANSFORM = false;

export interface StoryboardSceneItem {
  id: string;
  index: number;
  code: string;
  label: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  accentColor: string;
  bannerSrc: string | null;
  bannerTitle: string;
}

/**
 * Extracts a visual storyboard of scenes from any StarEditProject by pairing
 * each chapter marker with the active visual plate image (or fallback asset)
 * spanning that chapter's timestamp.
 */
export function buildProjectStoryboardScenes(project: StarEditProject): StoryboardSceneItem[] {
  const markers = [...(project.project.markers ?? [])].sort((a, b) => a.timeSec - b.timeSec);
  if (markers.length === 0) return [];

  const assetById = new Map(project.assets.map((a) => [a.id, a]));
  const totalDur = project.project.durationSec;

  // Prefer visual image/video plate tracks sorted by zIndex descending so top plates win
  const visualTracks = project.tracks
    .filter((t) => t.kind === 'visual' && !t.muted)
    .sort((a, b) => b.zIndex - a.zIndex);

  return markers.map((marker, idx) => {
    const nextStart = markers[idx + 1]?.timeSec ?? totalDur;
    const endSec = Math.max(marker.timeSec + 0.1, Math.min(totalDur, nextStart));
    const probeSec = Math.min(endSec - 0.05, marker.timeSec + Math.min(0.6, (endSec - marker.timeSec) * 0.25));

    let bannerSrc: string | null = null;
    let bannerTitle = marker.label;

    for (const track of visualTracks) {
      for (const clip of track.clips) {
        if (probeSec >= clip.startSec - 0.02 && probeSec < clip.startSec + clip.durationSec) {
          if (clip.assetId) {
            const asset = assetById.get(clip.assetId);
            if (asset && asset.type === 'image' && asset.path) {
              bannerSrc = asset.path;
              bannerTitle = clip.name ?? marker.label;
              break;
            }
          }
        }
      }
      if (bannerSrc) break;
    }

    const cleanLabel = marker.label.replace(/^\d+\s*[·.\-:]?\s*/, '').trim() || marker.label;
    return {
      id: marker.id,
      index: idx,
      code: String(idx + 1).padStart(2, '0'),
      label: cleanLabel,
      startSec: marker.timeSec,
      endSec,
      durationSec: Number((endSec - marker.timeSec).toFixed(1)),
      accentColor: marker.color || '#E5A952',
      bannerSrc,
      bannerTitle,
    };
  });
}

export function resolveActiveStoryboardSceneId(
  scenes: StoryboardSceneItem[],
  currentTimeSec: number,
): string | null {
  if (scenes.length === 0) return null;
  let active = scenes[0];
  for (const scene of scenes) {
    if (currentTimeSec >= scene.startSec - 0.05) {
      active = scene;
    } else {
      break;
    }
  }
  return active.id;
}

export function computeMonitorScrubTime(
  clientX: number,
  barLeft: number,
  barWidth: number,
  durationSec: number,
): number {
  if (barWidth <= 0 || durationSec <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, (clientX - barLeft) / barWidth));
  return Number((ratio * Math.max(0.05, durationSec - 0.02)).toFixed(3));
}

/**
 * Computes a crisp settled hero-frame seek timestamp for a storyboard scene card
 * so jumping to any scene lands cleanly past outgoing transition bridges (~0.5s).
 */
export function computeStoryboardSeekSec(
  scene: Pick<StoryboardSceneItem, 'index' | 'startSec' | 'endSec'>,
): number {
  const offset = scene.index === 0 ? 0.4 : 0.55;
  const maxSafe = Math.max(scene.startSec, scene.endSec - 0.15);
  return Number(Math.min(maxSafe, scene.startSec + offset).toFixed(3));
}

export interface PlayheadActiveClipMatch {
  trackId: string;
  clipId: string;
  clipName: string;
  kind: string;
}

/**
 * Finds the highest-priority visible hero clip spanning `currentTimeSec`
 * (ignoring ambient rail/subtitle overlays unless no visual/audio plate spans it).
 */
export function resolveActiveClipAtPlayhead(
  project: StarEditProject,
  currentTimeSec: number,
): PlayheadActiveClipMatch | null {
  const tracksDesc = [...project.tracks]
    .filter((t) => !t.muted)
    .sort((a, b) => b.zIndex - a.zIndex);

  const isOverlayChrome = (templateId?: string) =>
    templateId === 'editorial_chapter_rail' || templateId === 'voice_dialog_subtitle';

  let fallback: PlayheadActiveClipMatch | null = null;
  for (const track of tracksDesc) {
    if (track.kind === 'audio') continue;
    for (const clip of track.clips) {
      if (
        currentTimeSec >= clip.startSec - 0.005 &&
        currentTimeSec < clip.startSec + clip.durationSec
      ) {
        const match: PlayheadActiveClipMatch = {
          trackId: track.id,
          clipId: clip.id,
          clipName: clip.name ?? clip.id,
          kind: clip.kind,
        };
        if (!isOverlayChrome(clip.templateId)) {
          return match;
        }
        if (!fallback) fallback = match;
      }
    }
  }
  return fallback;
}
