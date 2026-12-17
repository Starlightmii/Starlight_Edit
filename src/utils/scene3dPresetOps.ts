import type { Scene3DPresetMeta } from '../engine/scene3d';
import type { Clip, StarEditProject } from '../schema/projectSchema';

export const SCENE3D_DURATION_OPTIONS = [4, 6, 8, 12] as const;

export type CameraRigId = 'hero' | 'macro' | 'orbit' | 'low';

export interface CameraRigPreset {
  id: CameraRigId;
  label: string;
  distance: number;
  orbitSpeed: number;
  elevation: number;
  fovDeg: number;
}

export const CAMERA_RIG_PRESETS: CameraRigPreset[] = [
  { id: 'hero', label: 'Hero', distance: 5.4, orbitSpeed: 0.45, elevation: 0.35, fovDeg: 50 },
  { id: 'macro', label: 'Macro', distance: 3.4, orbitSpeed: 0.28, elevation: 0.12, fovDeg: 38 },
  { id: 'orbit', label: 'Fast', distance: 5.8, orbitSpeed: 1.15, elevation: 0.45, fovDeg: 56 },
  { id: 'low', label: 'Low', distance: 4.8, orbitSpeed: -0.35, elevation: -0.45, fovDeg: 64 },
];

export type Scene3DCameraSettings = {
  distance: number;
  orbitSpeed: number;
  elevation: number;
  fovDeg: number;
};

export function resolveScene3DCamera(
  overrides: Partial<Scene3DCameraSettings> = {},
): Scene3DCameraSettings {
  const clamp = (val: number, min: number, max: number) =>
    Math.max(min, Math.min(max, val));

  const distance =
    typeof overrides.distance === 'number' && Number.isFinite(overrides.distance)
      ? Number(clamp(overrides.distance, 2, 14).toFixed(2))
      : 5.4;
  const orbitSpeed =
    typeof overrides.orbitSpeed === 'number' && Number.isFinite(overrides.orbitSpeed)
      ? Number(clamp(overrides.orbitSpeed, -2.5, 2.5).toFixed(2))
      : 0.45;
  const elevation =
    typeof overrides.elevation === 'number' && Number.isFinite(overrides.elevation)
      ? Number(clamp(overrides.elevation, -1.2, 1.2).toFixed(2))
      : 0.35;
  const fovDeg =
    typeof overrides.fovDeg === 'number' && Number.isFinite(overrides.fovDeg)
      ? Math.round(clamp(overrides.fovDeg, 24, 95))
      : 50;

  return { distance, orbitSpeed, elevation, fovDeg };
}

export function findActiveScene3DClipAtTime(
  project: StarEditProject,
  selectedClipId: string | null,
  atTimeSec: number,
): { trackId: string; clip: Clip } | null {
  if (selectedClipId) {
    for (const track of project.tracks) {
      if (track.kind !== 'scene3d') continue;
      const found = track.clips.find((c) => c.id === selectedClipId && c.kind === 'scene3d');
      if (found) return { trackId: track.id, clip: found };
    }
  }

  for (const track of project.tracks) {
    if (track.kind !== 'scene3d') continue;
    const hit = track.clips.find(
      (c) =>
        c.kind === 'scene3d' &&
        atTimeSec >= c.startSec - 0.001 &&
        atTimeSec < c.startSec + c.durationSec + 0.001,
    );
    if (hit) return { trackId: track.id, clip: hit };
  }

  return null;
}

export interface Scene3DPlacementOptions {
  durationSec: number;
  mode: 'playhead' | 'append';
  atTimeSec: number;
  blendMode?: 'screen' | 'normal' | 'add';
  camera?: Partial<Scene3DCameraSettings>;
  idSuffix?: string;
}

export interface Scene3DPlacementResult {
  project: StarEditProject;
  trackId: string;
  clipId: string;
  startSec: number;
  durationSec: number;
}

export function buildScene3DClipPlacement(
  project: StarEditProject,
  preset: Scene3DPresetMeta,
  options: Scene3DPlacementOptions,
): Scene3DPlacementResult | null {
  const targetTrack =
    project.tracks.find((t) => t.id === 'track_3d') ??
    project.tracks.find((t) => t.kind === 'scene3d');
  if (!targetTrack) return null;

  const durationSec = Math.max(0.5, Number(options.durationSec.toFixed(2)));
  const trackEnd = targetTrack.clips.reduce(
    (max, c) => Math.max(max, c.startSec + c.durationSec),
    0,
  );
  const startSec =
    options.mode === 'append'
      ? Number(trackEnd.toFixed(2))
      : Math.max(0, Number(options.atTimeSec.toFixed(2)));

  const suffix =
    options.idSuffix ?? `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const clipId = `clip_3d_${preset.id}_${suffix}`;
  const camera = resolveScene3DCamera(options.camera);

  const newClip: Clip = {
    id: clipId,
    kind: 'scene3d',
    name: preset.name,
    startSec,
    durationSec,
    sourceOffsetSec: 0,
    scene3dPreset: preset.id,
    camera,
    speed: 1,
    reversed: false,
    blendMode: options.blendMode ?? 'screen',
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
      tracks: nextTracks,
    },
    trackId: targetTrack.id,
    clipId,
    startSec,
    durationSec,
  };
}

export function swapActiveScene3DClipPreset(
  project: StarEditProject,
  clipId: string,
  preset: Scene3DPresetMeta,
  options: {
    blendMode?: 'screen' | 'normal' | 'add';
    camera?: Partial<Scene3DCameraSettings>;
  } = {},
): { project: StarEditProject; trackId: string; clipId: string; clipName: string } | null {
  let matchedTrackId: string | null = null;
  let updatedClipName = preset.name;
  const camera = resolveScene3DCamera(options.camera);

  const nextTracks = project.tracks.map((track) => {
    const idx = track.clips.findIndex((c) => c.id === clipId && c.kind === 'scene3d');
    if (idx === -1) return track;
    matchedTrackId = track.id;
    const prev = track.clips[idx];
    const nextClip: Clip = {
      ...prev,
      name: preset.name,
      scene3dPreset: preset.id,
      blendMode: options.blendMode ?? prev.blendMode ?? 'screen',
      camera,
    };
    updatedClipName = nextClip.name ?? preset.name;
    const nextClips = [...track.clips];
    nextClips[idx] = nextClip;
    return { ...track, clips: nextClips };
  });

  if (!matchedTrackId) return null;

  return {
    project: {
      ...project,
      tracks: nextTracks,
    },
    trackId: matchedTrackId,
    clipId,
    clipName: updatedClipName,
  };
}
