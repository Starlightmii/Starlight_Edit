import { parseProjectDocument, type Clip, type StarEditProject } from '../schema/projectSchema';

export interface ProjectSnapshot {
  id: string;
  projectId: string;
  label: string;
  note: string;
  createdAtIso: string;
  clipCount: number;
  trackCount: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  pinned?: boolean;
  projectJson: string;
}

export interface SnapshotDiffSummary {
  clipDelta: number;
  trackDelta: number;
  durationDeltaSec: number;
  label: string;
}

export interface SnapshotClipDiffItem {
  clipId: string;
  name: string;
  trackName: string;
  startSec: number;
  durationSec: number;
  changeTags?: string[];
}

export interface DetailedSnapshotDiff {
  summary: SnapshotDiffSummary;
  addedClips: SnapshotClipDiffItem[];
  removedClips: SnapshotClipDiffItem[];
  modifiedClips: SnapshotClipDiffItem[];
  gradeChanged: boolean;
  audioChanged: boolean;
  markersDelta: number;
  parseError?: string;
}

const MAX_SNAPSHOTS_PER_PROJECT = 18;

export function buildSnapshotStorageKey(projectId: string): string {
  const safe = (projectId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `staredit-snapshots-v1:${safe}`;
}

export function countProjectClips(project: StarEditProject): number {
  return project.tracks.reduce((sum, tr) => sum + tr.clips.length, 0);
}

export function createProjectSnapshot(
  projectId: string,
  project: StarEditProject,
  label: string,
  note = '',
  nowIso = new Date().toISOString(),
): ProjectSnapshot {
  const cleanLabel = label.trim() || `Checkpoint ${nowIso.slice(11, 19)}`;
  const cleanNote = note.trim();
  const id = `snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    projectId,
    label: cleanLabel,
    note: cleanNote,
    createdAtIso: nowIso,
    clipCount: countProjectClips(project),
    trackCount: project.tracks.length,
    durationSec: Number(project.project.durationSec.toFixed(2)),
    width: project.project.width,
    height: project.project.height,
    fps: project.project.fps,
    pinned: false,
    projectJson: JSON.stringify(project),
  };
}

/**
 * Prepends a new snapshot while keeping pinned milestone checkpoints protected from eviction.
 */
export function appendSnapshotCapped(
  existing: ProjectSnapshot[],
  next: ProjectSnapshot,
  maxItems = MAX_SNAPSHOTS_PER_PROJECT,
): ProjectSnapshot[] {
  const cap = Math.max(1, maxItems);
  const combined = [next, ...existing];
  if (combined.length <= cap) return combined;

  const pinned = combined.filter((s) => Boolean(s.pinned));
  const unpinned = combined.filter((s) => !s.pinned);
  const allowedUnpinned = Math.max(0, cap - pinned.length);
  const keptIds = new Set<string>([
    ...pinned.map((s) => s.id),
    ...unpinned.slice(0, allowedUnpinned).map((s) => s.id),
  ]);
  return combined.filter((s) => keptIds.has(s.id));
}

export function toggleSnapshotPinned(
  snapshots: ProjectSnapshot[],
  id: string,
): ProjectSnapshot[] {
  return snapshots.map((s) => (s.id === id ? { ...s, pinned: !s.pinned } : s));
}

export function filterSnapshots(
  snapshots: ProjectSnapshot[],
  query: string,
): ProjectSnapshot[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return snapshots;
  return snapshots.filter(
    (s) =>
      s.label.toLowerCase().includes(clean) ||
      s.note.toLowerCase().includes(clean) ||
      `${s.width}x${s.height}`.includes(clean),
  );
}

export function computeSnapshotDiff(
  currentProject: StarEditProject,
  snapshot: ProjectSnapshot,
): SnapshotDiffSummary {
  const clipDelta = countProjectClips(currentProject) - snapshot.clipCount;
  const trackDelta = currentProject.tracks.length - snapshot.trackCount;
  const durationDeltaSec = Number(
    (currentProject.project.durationSec - snapshot.durationSec).toFixed(1),
  );

  const parts: string[] = [];
  if (clipDelta !== 0) {
    parts.push(`${clipDelta > 0 ? '+' : ''}${clipDelta} clip${Math.abs(clipDelta) === 1 ? '' : 's'}`);
  }
  if (trackDelta !== 0) {
    parts.push(`${trackDelta > 0 ? '+' : ''}${trackDelta} track${Math.abs(trackDelta) === 1 ? '' : 's'}`);
  }
  if (Math.abs(durationDeltaSec) >= 0.1) {
    parts.push(`${durationDeltaSec > 0 ? '+' : ''}${durationDeltaSec.toFixed(1)}s`);
  }

  return {
    clipDelta,
    trackDelta,
    durationDeltaSec,
    label: parts.length > 0 ? parts.join(' · ') : 'Matches current timeline',
  };
}

function collectClipChangeTags(cur: Clip, prev: Clip, curTrackId: string, prevTrackId: string): string[] {
  const tags: string[] = [];
  if (curTrackId !== prevTrackId) tags.push('track');
  if (Math.abs(cur.startSec - prev.startSec) > 0.02) tags.push('moved');
  if (Math.abs(cur.durationSec - prev.durationSec) > 0.02) tags.push('trimmed');
  if (Math.abs((cur.speed ?? 1) - (prev.speed ?? 1)) > 0.02) tags.push('speed');
  if (Math.abs((cur.gainDb ?? 0) - (prev.gainDb ?? 0)) > 0.1) tags.push('gain');
  if (Boolean(cur.disabled) !== Boolean(prev.disabled)) tags.push(cur.disabled ? 'disabled' : 'enabled');
  if (JSON.stringify(cur.transform ?? {}) !== JSON.stringify(prev.transform ?? {})) tags.push('transform');
  if (JSON.stringify(cur.effects ?? []) !== JSON.stringify(prev.effects ?? [])) tags.push('fx');
  if (JSON.stringify(cur.props ?? {}) !== JSON.stringify(prev.props ?? {})) tags.push('props');
  if (cur.preset !== prev.preset || cur.scene3dPreset !== prev.scene3dPreset) tags.push('preset');
  return tags;
}

/**
 * Computes a structural clip-by-clip, grade, and audio diff between the active timeline
 * and a saved checkpoint snapshot.
 */
export function computeDetailedSnapshotDiff(
  currentProject: StarEditProject,
  snapshot: ProjectSnapshot,
): DetailedSnapshotDiff {
  const summary = computeSnapshotDiff(currentProject, snapshot);
  const parsed = parseSnapshotProject(snapshot);
  if (!parsed.ok) {
    return {
      summary,
      addedClips: [],
      removedClips: [],
      modifiedClips: [],
      gradeChanged: false,
      audioChanged: false,
      markersDelta: 0,
      parseError: parsed.error,
    };
  }

  const snapProj = parsed.data;
  const curMap = new Map<string, { clip: Clip; trackId: string; trackName: string }>();
  for (const tr of currentProject.tracks) {
    for (const c of tr.clips) {
      curMap.set(c.id, { clip: c, trackId: tr.id, trackName: tr.name || tr.id });
    }
  }

  const snapMap = new Map<string, { clip: Clip; trackId: string; trackName: string }>();
  for (const tr of snapProj.tracks) {
    for (const c of tr.clips) {
      snapMap.set(c.id, { clip: c, trackId: tr.id, trackName: tr.name || tr.id });
    }
  }

  const addedClips: SnapshotClipDiffItem[] = [];
  const removedClips: SnapshotClipDiffItem[] = [];
  const modifiedClips: SnapshotClipDiffItem[] = [];

  for (const [id, curEntry] of curMap) {
    const prevEntry = snapMap.get(id);
    if (!prevEntry) {
      addedClips.push({
        clipId: id,
        name: curEntry.clip.name || id,
        trackName: curEntry.trackName,
        startSec: curEntry.clip.startSec,
        durationSec: curEntry.clip.durationSec,
      });
    } else {
      const tags = collectClipChangeTags(
        curEntry.clip,
        prevEntry.clip,
        curEntry.trackId,
        prevEntry.trackId,
      );
      if (tags.length > 0) {
        modifiedClips.push({
          clipId: id,
          name: curEntry.clip.name || id,
          trackName: curEntry.trackName,
          startSec: curEntry.clip.startSec,
          durationSec: curEntry.clip.durationSec,
          changeTags: tags,
        });
      }
    }
  }

  for (const [id, prevEntry] of snapMap) {
    if (!curMap.has(id)) {
      removedClips.push({
        clipId: id,
        name: prevEntry.clip.name || id,
        trackName: prevEntry.trackName,
        startSec: prevEntry.clip.startSec,
        durationSec: prevEntry.clip.durationSec,
      });
    }
  }

  addedClips.sort((a, b) => a.startSec - b.startSec);
  removedClips.sort((a, b) => a.startSec - b.startSec);
  modifiedClips.sort((a, b) => a.startSec - b.startSec);

  const gradeChanged =
    JSON.stringify(currentProject.masterGrade) !== JSON.stringify(snapProj.masterGrade);
  const audioTrackSig = (p: StarEditProject) =>
    p.tracks
      .filter((t) => t.kind === 'audio')
      .map((t) => `${t.id}:${t.gainDb}:${Boolean(t.muted)}:${Boolean(t.solo)}`);
  const audioChanged =
    JSON.stringify(currentProject.audioMaster) !== JSON.stringify(snapProj.audioMaster) ||
    JSON.stringify(audioTrackSig(currentProject)) !== JSON.stringify(audioTrackSig(snapProj));
  const markersDelta =
    (currentProject.project.markers?.length ?? 0) - (snapProj.project.markers?.length ?? 0);

  return {
    summary,
    addedClips,
    removedClips,
    modifiedClips,
    gradeChanged,
    audioChanged,
    markersDelta,
  };
}

export function parseSnapshotProject(
  snapshot: ProjectSnapshot,
): { ok: true; data: StarEditProject } | { ok: false; error: string } {
  try {
    const raw = JSON.parse(snapshot.projectJson);
    const parsed = parseProjectDocument(raw);
    if (!parsed.ok || !parsed.data) {
      const msg = parsed.errors?.map((e) => `${e.path}: ${e.message}`).join('; ');
      return { ok: false, error: msg || 'Snapshot schema validation failed' };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Corrupted snapshot payload',
    };
  }
}

export function loadSnapshotsFromStorage(projectId: string): ProjectSnapshot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(buildSnapshotStorageKey(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ProjectSnapshot =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        typeof item.projectJson === 'string',
    );
  } catch {
    return [];
  }
}

export function saveSnapshotsToStorage(projectId: string, snapshots: ProjectSnapshot[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(buildSnapshotStorageKey(projectId), JSON.stringify(snapshots));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
