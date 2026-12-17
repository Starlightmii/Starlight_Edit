import type { ShaderPresetMeta } from '../engine/shaders';
import type { Clip, StarEditProject } from '../schema/projectSchema';

export type ShaderMoodFilter = 'all' | 'cosmic' | 'energy' | 'retro';

export const SHADER_DURATION_OPTIONS = [4, 6, 8, 12] as const;

export interface ShaderHueSwatch {
  id: string;
  label: string;
  hex: string;
  hue: number;
}

export const SHADER_HUE_SWATCHES: ShaderHueSwatch[] = [
  { id: 'cyan', label: 'Cyan', hex: '#22D3EE', hue: 0.54 },
  { id: 'sapphire', label: 'Sapphire', hex: '#38BDF8', hue: 0.58 },
  { id: 'emerald', label: 'Emerald', hex: '#34D399', hue: 0.45 },
  { id: 'violet', label: 'Violet', hex: '#A855F7', hue: 0.78 },
  { id: 'amber', label: 'Amber', hex: '#F59E0B', hue: 0.1 },
  { id: 'rose', label: 'Rose', hex: '#F43F5E', hue: 0.96 },
];

const SHADER_MOOD_MAP: Record<string, Exclude<ShaderMoodFilter, 'all'>> = {
  obsidian_void: 'cosmic',
  liquid_glass: 'cosmic',
  aurora_veil: 'cosmic',
  neural_synapse: 'energy',
  prism_refract: 'energy',
  amber_crt: 'retro',
  holo_grid: 'retro',
};

export function getShaderMood(presetId: string): Exclude<ShaderMoodFilter, 'all'> {
  return SHADER_MOOD_MAP[presetId] ?? 'cosmic';
}

export interface FilteredShaderResult {
  presets: ShaderPresetMeta[];
  counts: Record<ShaderMoodFilter, number>;
}

export function filterShaderPresets(
  presets: ShaderPresetMeta[],
  mood: ShaderMoodFilter,
  rawQuery: string,
): FilteredShaderResult {
  const q = rawQuery.trim().toLowerCase();
  const matchesQuery = (p: ShaderPresetMeta) =>
    !q ||
    p.name.toLowerCase().includes(q) ||
    p.description.toLowerCase().includes(q) ||
    p.id.toLowerCase().includes(q);

  const counts: Record<ShaderMoodFilter, number> = {
    all: 0,
    cosmic: 0,
    energy: 0,
    retro: 0,
  };

  for (const preset of presets) {
    if (!matchesQuery(preset)) continue;
    counts.all += 1;
    counts[getShaderMood(preset.id)] += 1;
  }

  const filtered = presets.filter((preset) => {
    if (!matchesQuery(preset)) return false;
    if (mood === 'all') return true;
    return getShaderMood(preset.id) === mood;
  });

  return { presets: filtered, counts };
}

export interface ShaderUniformOverrides {
  speed?: number;
  intensity?: number;
  beatReactive?: boolean;
  accentHue?: number | null;
}

export function resolveShaderUniforms(
  preset: ShaderPresetMeta,
  overrides: ShaderUniformOverrides = {},
): Record<string, number | boolean> {
  const defSpeed =
    typeof preset.defaultUniforms.speed === 'number' ? preset.defaultUniforms.speed : 1.0;
  const defIntensity =
    typeof preset.defaultUniforms.intensity === 'number' ? preset.defaultUniforms.intensity : 1.0;
  const defBeat =
    typeof preset.defaultUniforms.beatReactive === 'boolean'
      ? preset.defaultUniforms.beatReactive
      : true;
  const defHue =
    typeof preset.defaultUniforms.accentHue === 'number'
      ? preset.defaultUniforms.accentHue
      : 0.54;

  const speed =
    typeof overrides.speed === 'number' && Number.isFinite(overrides.speed)
      ? Math.max(0.2, Math.min(3, Number(overrides.speed.toFixed(2))))
      : defSpeed;
  const intensity =
    typeof overrides.intensity === 'number' && Number.isFinite(overrides.intensity)
      ? Math.max(0.2, Math.min(2.5, Number(overrides.intensity.toFixed(2))))
      : defIntensity;
  const accentHue =
    typeof overrides.accentHue === 'number' && Number.isFinite(overrides.accentHue)
      ? Math.max(0, Math.min(1, Number(overrides.accentHue.toFixed(2))))
      : defHue;
  const beatReactive =
    typeof overrides.beatReactive === 'boolean' ? overrides.beatReactive : defBeat;

  return {
    speed,
    intensity,
    beatReactive,
    accentHue,
  };
}

export function findActiveShaderClipAtTime(
  project: StarEditProject,
  selectedClipId: string | null,
  atTimeSec: number,
): { trackId: string; clip: Clip } | null {
  if (selectedClipId) {
    for (const track of project.tracks) {
      if (track.kind !== 'visual') continue;
      const found = track.clips.find((c) => c.id === selectedClipId && c.kind === 'shader');
      if (found) return { trackId: track.id, clip: found };
    }
  }

  for (const track of project.tracks) {
    if (track.kind !== 'visual') continue;
    const hit = track.clips.find(
      (c) =>
        c.kind === 'shader' &&
        atTimeSec >= c.startSec - 0.001 &&
        atTimeSec < c.startSec + c.durationSec + 0.001,
    );
    if (hit) return { trackId: track.id, clip: hit };
  }

  return null;
}

export interface ShaderPlacementOptions extends ShaderUniformOverrides {
  durationSec: number;
  mode: 'playhead' | 'append';
  atTimeSec: number;
  idSuffix?: string;
}

export interface ShaderPlacementResult {
  project: StarEditProject;
  trackId: string;
  clipId: string;
  startSec: number;
  durationSec: number;
}

export function buildShaderClipPlacement(
  project: StarEditProject,
  preset: ShaderPresetMeta,
  options: ShaderPlacementOptions,
): ShaderPlacementResult | null {
  const targetTrack =
    project.tracks.find((t) => t.id === 'track_bg') ??
    project.tracks.find((t) => t.kind === 'visual');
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
  const clipId = `clip_shader_${preset.id}_${suffix}`;

  const uniforms = resolveShaderUniforms(preset, options);

  const newClip: Clip = {
    id: clipId,
    kind: 'shader',
    name: preset.name,
    startSec,
    durationSec,
    sourceOffsetSec: 0,
    preset: preset.id,
    uniforms,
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
      tracks: nextTracks,
    },
    trackId: targetTrack.id,
    clipId,
    startSec,
    durationSec,
  };
}

export function swapActiveShaderClipPreset(
  project: StarEditProject,
  clipId: string,
  preset: ShaderPresetMeta,
  overrides: ShaderUniformOverrides = {},
): { project: StarEditProject; trackId: string; clipId: string; clipName: string } | null {
  let matchedTrackId: string | null = null;
  let updatedClipName = preset.name;

  const uniforms = resolveShaderUniforms(preset, overrides);

  const nextTracks = project.tracks.map((track) => {
    const idx = track.clips.findIndex((c) => c.id === clipId && c.kind === 'shader');
    if (idx === -1) return track;
    matchedTrackId = track.id;
    const prev = track.clips[idx];
    const nextClip: Clip = {
      ...prev,
      name: preset.name,
      preset: preset.id,
      customGlsl: undefined,
      uniforms,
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
