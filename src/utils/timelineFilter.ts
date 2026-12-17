import type { Clip, StarEditProject } from '../schema/projectSchema';

export type TimelineSearchKindFilter = 'all' | 'visual' | 'audio' | 'captions' | 'scene3d';

export interface TimelineSearchMatch {
  clipId: string;
  trackId: string;
  trackName: string;
  startSec: number;
  durationSec: number;
  kind: Clip['kind'];
  label: string;
  detail: string;
  unlocked: boolean;
}

export function isCaptionClip(clip: Clip): boolean {
  return (
    clip.templateId === 'subtitle_pop_captions' ||
    (clip.name?.toUpperCase().startsWith('SUB ·') ?? false)
  );
}

export function matchesTimelineKindFilter(
  clip: Clip,
  kindFilter: TimelineSearchKindFilter,
): boolean {
  switch (kindFilter) {
    case 'captions':
      return isCaptionClip(clip);
    case 'audio':
      return clip.kind === 'audio';
    case 'scene3d':
      return clip.kind === 'scene3d';
    case 'visual':
      return (
        clip.kind === 'shader' ||
        clip.kind === 'video' ||
        (clip.kind === 'template' && !isCaptionClip(clip))
      );
    default:
      return true;
  }
}

/**
 * Searches across all tracks and clips in a StarEditProject by clip name, id, kind,
 * shader/3D/template preset, spoken dialogue text, caption text, or linked asset name,
 * with optional category filtering. Returns matches sorted chronologically by startSec.
 */
export function findMatchingTimelineClips(
  project: StarEditProject,
  rawQuery: string,
  kindFilter: TimelineSearchKindFilter = 'all',
): { matches: TimelineSearchMatch[]; matchIds: Set<string> } {
  const query = rawQuery.trim().toLowerCase();
  if (!query && kindFilter === 'all') {
    return { matches: [], matchIds: new Set<string>() };
  }

  const assetNameById = new Map(project.assets.map((a) => [a.id, (a.name ?? a.id).toLowerCase()]));
  const matches: TimelineSearchMatch[] = [];

  for (const track of project.tracks) {
    const trackLabel = track.name ?? track.id;
    for (const clip of track.clips) {
      if (!matchesTimelineKindFilter(clip, kindFilter)) continue;

      const haystackParts: string[] = [
        clip.id,
        clip.name ?? '',
        clip.kind,
        clip.templateId ?? '',
        clip.preset ?? '',
        clip.scene3dPreset ?? '',
        clip.voiceoverText ?? '',
        clip.voiceSpeaker ?? '',
        trackLabel,
      ];
      if (clip.assetId) {
        const assetName = assetNameById.get(clip.assetId);
        if (assetName) haystackParts.push(assetName);
      }
      let propSummary = '';
      if (clip.props && typeof clip.props === 'object') {
        const textVal = (clip.props as Record<string, unknown>).text;
        const line1Val = (clip.props as Record<string, unknown>).line1;
        const line2Val = (clip.props as Record<string, unknown>).line2;
        if (typeof textVal === 'string') {
          haystackParts.push(textVal);
          propSummary = textVal;
        }
        if (typeof line1Val === 'string') {
          haystackParts.push(line1Val);
          if (!propSummary) propSummary = line1Val;
        }
        if (typeof line2Val === 'string') haystackParts.push(line2Val);
      }

      const combined = haystackParts.join(' ').toLowerCase();
      if (!query || combined.includes(query)) {
        const detail =
          clip.voiceoverText?.trim() ||
          propSummary.trim() ||
          clip.preset ||
          clip.scene3dPreset ||
          clip.templateId ||
          clip.kind;
        matches.push({
          clipId: clip.id,
          trackId: track.id,
          trackName: trackLabel,
          startSec: clip.startSec,
          durationSec: clip.durationSec,
          kind: clip.kind,
          label: clip.name ?? clip.id,
          detail,
          unlocked: !track.locked,
        });
      }
    }
  }

  matches.sort((a, b) => a.startSec - b.startSec || a.trackId.localeCompare(b.trackId));
  return {
    matches,
    matchIds: new Set(matches.map((m) => m.clipId)),
  };
}

export function collectUnlockedMatchIds(matches: TimelineSearchMatch[]): string[] {
  return matches.filter((m) => m.unlocked).map((m) => m.clipId);
}
