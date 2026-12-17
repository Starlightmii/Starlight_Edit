import type { Clip, StarEditProject } from '../schema/projectSchema';

export interface TimelineCaptionCue {
  clipId: string;
  trackId: string;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  text: string;
  speaker: string;
  charsPerSec: number;
  isFast: boolean;
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

export function isCaptionClip(clip: Clip, trackId?: string): boolean {
  if (clip.kind !== 'template') return false;
  if (clip.templateId === 'kinetic_captions' || clip.templateId === 'voice_dialog_subtitle') {
    return true;
  }
  if (typeof clip.props?.captionText === 'string') return true;
  if (trackId === 'track_captions') return true;
  return false;
}

export function getClipCaptionText(clip: Clip): string {
  const raw =
    clip.props?.captionText ??
    clip.props?.text ??
    clip.props?.caption ??
    clip.props?.title ??
    clip.name ??
    '';
  return String(raw).trim();
}

function buildUpdatedCaptionProps(clip: Clip, nextText: string): Record<string, unknown> {
  const nextProps: Record<string, unknown> = { ...(clip.props ?? {}) };
  const usesTextProp =
    clip.templateId === 'voice_dialog_subtitle' ||
    (typeof clip.props?.text === 'string' && typeof clip.props?.captionText !== 'string');
  if (usesTextProp) {
    nextProps.text = nextText;
    // Clear pre-baked word timings so the renderer re-syncs word highlights to the edited text
    delete nextProps.wordTimings;
  } else {
    nextProps.captionText = nextText;
  }
  return nextProps;
}

function buildCaptionClipName(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'SUB · Caption';
  return `SUB · ${clean.length > 28 ? `${clean.slice(0, 27)}…` : clean}`;
}

export function formatCueClock(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = clamped - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

/**
 * Extracts all caption clips chronologically across the project with broadcast
 * reading-speed telemetry (characters per second, flagging > 21 cps as fast).
 */
export function extractTimelineCaptionCues(project: StarEditProject): TimelineCaptionCue[] {
  const raw: Array<Omit<TimelineCaptionCue, 'index'>> = [];

  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (!isCaptionClip(clip, track.id)) continue;
      const text = getClipCaptionText(clip);
      const durationSec = Math.max(0.1, round3(clip.durationSec));
      const charsPerSec = Number((text.length / durationSec).toFixed(1));
      raw.push({
        clipId: clip.id,
        trackId: track.id,
        startSec: round3(clip.startSec),
        endSec: round3(clip.startSec + durationSec),
        durationSec,
        text,
        speaker: String(clip.props?.speaker ?? ''),
        charsPerSec,
        isFast: charsPerSec > 21,
      });
    }
  }

  raw.sort((a, b) => a.startSec - b.startSec || a.clipId.localeCompare(b.clipId));
  return raw.map((item, idx) => ({ ...item, index: idx + 1 }));
}

export function updateCaptionCueText(
  project: StarEditProject,
  clipId: string,
  nextText: string,
): StarEditProject {
  const normalized = nextText.replace(/\r\n/g, '\n').trim();
  return {
    ...project,
    tracks: project.tracks.map((track) => ({
      ...track,
      clips: track.clips.map((clip) => {
        if (clip.id !== clipId) return clip;
        return {
          ...clip,
          name: buildCaptionClipName(normalized),
          props: buildUpdatedCaptionProps(clip, normalized),
        };
      }),
    })),
  };
}

export function nudgeCaptionCueTiming(
  project: StarEditProject,
  clipId: string,
  deltaSec: number,
): StarEditProject {
  const maxDur = project.project.durationSec;
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      if (!track.clips.some((c) => c.id === clipId)) return track;
      const nextClips = track.clips
        .map((clip) => {
          if (clip.id !== clipId) return clip;
          const nextStart = Math.max(
            0,
            Math.min(Math.max(0, maxDur - clip.durationSec), round3(clip.startSec + deltaSec)),
          );
          return { ...clip, startSec: nextStart };
        })
        .sort((a, b) => a.startSec - b.startSec);
      return { ...track, clips: nextClips };
    }),
  };
}

export function shiftAllCaptions(project: StarEditProject, deltaSec: number): StarEditProject {
  const maxDur = project.project.durationSec;
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      const hasCaption = track.clips.some((c) => isCaptionClip(c, track.id));
      if (!hasCaption) return track;
      const nextClips = track.clips
        .map((clip) => {
          if (!isCaptionClip(clip, track.id)) return clip;
          const nextStart = Math.max(
            0,
            Math.min(Math.max(0, maxDur - clip.durationSec), round3(clip.startSec + deltaSec)),
          );
          return { ...clip, startSec: nextStart };
        })
        .sort((a, b) => a.startSec - b.startSec);
      return { ...track, clips: nextClips };
    }),
  };
}

export interface CaptionSplitResult {
  project: StarEditProject;
  didSplit: boolean;
  secondClipId: string | null;
}

/**
 * Splits a caption cue cleanly in half at the nearest word boundary, dividing
 * duration proportionally to word counts while preserving caption styling.
 */
export function splitCaptionCue(
  project: StarEditProject,
  clipId: string,
  idSuffix?: string,
): CaptionSplitResult {
  let didSplit = false;
  let secondClipId: string | null = null;
  const suffix = idSuffix ?? Date.now().toString(36).slice(-5);

  const nextTracks = project.tracks.map((track) => {
    const idx = track.clips.findIndex((c) => c.id === clipId);
    if (idx === -1) return track;

    const clip = track.clips[idx];
    if (clip.durationSec < 0.6) return track;

    const text = getClipCaptionText(clip);
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length < 2) return track;

    const splitWordIdx = Math.max(1, Math.min(words.length - 1, Math.ceil(words.length / 2)));
    const textA = words.slice(0, splitWordIdx).join(' ');
    const textB = words.slice(splitWordIdx).join(' ');

    const ratio = Math.max(0.25, Math.min(0.75, textA.length / Math.max(1, textA.length + textB.length)));
    const durA = Math.max(0.25, round3(clip.durationSec * ratio));
    const durB = Math.max(0.25, round3(clip.durationSec - durA));

    const firstClip: Clip = {
      ...JSON.parse(JSON.stringify(clip)),
      durationSec: durA,
      name: buildCaptionClipName(textA),
      props: buildUpdatedCaptionProps(clip, textA),
    };

    const newId = `${clip.id}_sp_${suffix}`;
    secondClipId = newId;
    const secondClip: Clip = {
      ...JSON.parse(JSON.stringify(clip)),
      id: newId,
      startSec: round3(clip.startSec + durA),
      durationSec: durB,
      name: buildCaptionClipName(textB),
      props: buildUpdatedCaptionProps(clip, textB),
    };

    didSplit = true;
    const nextClips = [...track.clips];
    nextClips.splice(idx, 1, firstClip, secondClip);
    nextClips.sort((a, b) => a.startSec - b.startSec);
    return { ...track, clips: nextClips };
  });

  return {
    project: didSplit ? { ...project, tracks: nextTracks } : project,
    didSplit,
    secondClipId,
  };
}

export interface CaptionMergeResult {
  project: StarEditProject;
  merged: boolean;
}

/**
 * Merges a caption cue with the immediately following caption cue on the same track,
 * spanning from the first cue's start to the second cue's end.
 */
export function mergeCaptionCueWithNext(
  project: StarEditProject,
  clipId: string,
): CaptionMergeResult {
  let merged = false;

  const nextTracks = project.tracks.map((track) => {
    const sorted = [...track.clips].sort((a, b) => a.startSec - b.startSec);
    const idx = sorted.findIndex((c) => c.id === clipId);
    if (idx === -1) return track;

    const first = sorted[idx];
    const second = sorted.slice(idx + 1).find((c) => isCaptionClip(c, track.id));
    if (!second) return track;

    const combinedText = `${getClipCaptionText(first)} ${getClipCaptionText(second)}`.replace(/\s+/g, ' ').trim();
    const mergedEnd = Math.max(first.startSec + first.durationSec, second.startSec + second.durationSec);
    const mergedDur = Math.max(0.2, round3(mergedEnd - first.startSec));

    const mergedClip: Clip = {
      ...JSON.parse(JSON.stringify(first)),
      durationSec: mergedDur,
      name: buildCaptionClipName(combinedText),
      props: buildUpdatedCaptionProps(first, combinedText),
    };

    merged = true;
    const nextClips = sorted
      .filter((c) => c.id !== second.id)
      .map((c) => (c.id === first.id ? mergedClip : c));
    return { ...track, clips: nextClips };
  });

  return {
    project: merged ? { ...project, tracks: nextTracks } : project,
    merged,
  };
}

export function deleteCaptionCue(project: StarEditProject, clipId: string): StarEditProject {
  return {
    ...project,
    tracks: project.tracks.map((track) => ({
      ...track,
      clips: track.clips.filter((c) => c.id !== clipId),
    })),
  };
}

export interface CaptionBatchReplaceResult {
  project: StarEditProject;
  matchCount: number;
  clipsUpdated: number;
}

/**
 * Performs case-insensitive (or case-sensitive) find & replace across every caption cue
 * on the timeline, updating both caption text and timeline clip titles.
 */
export function findAndReplaceCaptionText(
  project: StarEditProject,
  searchQuery: string,
  replaceWith: string,
  caseSensitive = false,
): CaptionBatchReplaceResult {
  const trimmedSearch = searchQuery.trim();
  if (!trimmedSearch) {
    return { project, matchCount: 0, clipsUpdated: 0 };
  }

  const escaped = trimmedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, caseSensitive ? 'g' : 'gi');

  let matchCount = 0;
  let clipsUpdated = 0;

  const nextTracks = project.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => {
      if (!isCaptionClip(clip, track.id)) return clip;
      const text = getClipCaptionText(clip);
      const matches = text.match(regex);
      if (!matches || matches.length === 0) return clip;

      matchCount += matches.length;
      clipsUpdated += 1;
      const updatedText = text.replace(regex, replaceWith).replace(/\s+/g, ' ').trim();
      return {
        ...clip,
        name: buildCaptionClipName(updatedText),
        props: buildUpdatedCaptionProps(clip, updatedText),
      };
    }),
  }));

  return {
    project: clipsUpdated > 0 ? { ...project, tracks: nextTracks } : project,
    matchCount,
    clipsUpdated,
  };
}
