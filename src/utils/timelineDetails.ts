import type { Asset, Clip, StarEditProject, Track } from '../schema/projectSchema';
import { formatTimecode, quantizeSecondsToFrame } from '../schema/projectSchema';
import { summarizeSpeedRamp } from './speedRamp';

export interface ClipKeyframeMarker {
  timeSec: number;
  properties: string[];
}

export interface ClipDetailSummary {
  title: string;
  kindLabel: string;
  shortTag: string;
  sourceDetail: string;
  durationLabel: string;
  framesLabel: string;
  rangeLabel: string;
  activeEffects: string[];
  keyframeCount: number;
  keyframeMarkers: ClipKeyframeMarker[];
  reactiveCount: number;
  speedLabel: string | null;
  blendLabel: string | null;
  gainLabel: string | null;
  fadeLabel: string | null;
  transitionLabel: string | null;
  thumbnailUrl: string | null;
  /** Ordered concise metadata tokens for 2nd line inside timeline clip */
  inlineTokens: string[];
  /** Rich multi-part summary for the timeline bottom inspection bar */
  inspectorSegments: string[];
}

export interface TrackDetailSummary {
  code: string;
  clipCount: number;
  coverageSec: number;
  metaLine: string;
}

export interface RulerTickMark {
  sec: number;
  isMajor: boolean;
  label: string;
}

const TRANSITION_SHORT_NAMES: Record<string, string> = {
  liquid_prism_sweep: 'Prism Sweep',
  neural_warp_tunnel: 'Neural Warp',
  aurora_eclipse_bloom: 'Aurora Eclipse',
  crt_glitch_degauss: 'CRT Degauss',
  crt_beam_to_prism: 'Beam Prism',
  starlight_supernova_iris: 'Supernova Iris',
  whip_pan_blur: 'Whip Pan',
};

const PRESET_LABELS: Record<string, string> = {
  obsidian_void: 'Obsidian Void',
  liquid_glass: 'Liquid Glass',
  neural_synapse: 'Neural Synapse',
  aurora_veil: 'Aurora Veil',
  amber_crt: 'Amber CRT',
  prism_refract: 'Prism Refract',
  holo_grid: 'Holo Grid',
  orbital_torus: 'Orbital Torus',
  crystalline_monolith: 'Monolith 3D',
  particle_nebula: 'Particle Swarm',
  extruded_title_3d: '3D Extrude',
  kinetic_headline_slam: 'Kinetic Title',
  bento_feature_grid: 'Bento Grid',
  srt_karaoke_captions: 'Beat Captions',
  lower_third_editorial: 'Lower Third',
  metric_counter_callout: 'Metric Callout',
  studio_ui_walkthrough: 'App UI Tour',
  voice_dialog_subtitle: 'Voice Captions',
  capcut_captions: 'Beat Captions',
  capcut_word_captions: 'Beat Captions',
};

export function humanizeIdentifier(raw: string | undefined): string {
  if (!raw) return '';
  if (PRESET_LABELS[raw]) return PRESET_LABELS[raw];
  if (TRANSITION_SHORT_NAMES[raw]) return TRANSITION_SHORT_NAMES[raw];
  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export function formatCompactDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0.0s';
  if (sec < 10) return `${sec.toFixed(1)}s`;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${mins}m${rem.toFixed(0).padStart(2, '0')}s`;
}

export function formatGainDb(gainDb: number | undefined): string {
  const val = Number.isFinite(gainDb) ? Number(gainDb) : 0;
  if (Math.abs(val) < 0.05) return '0 dB';
  return `${val > 0 ? '+' : ''}${val.toFixed(1)} dB`;
}

export function resolveClipThumbnailUrl(clip: Clip, assetMap: Map<string, Asset>): string | null {
  if (!clip.assetId) return null;
  const asset = assetMap.get(clip.assetId);
  if (!asset) return null;
  if (asset.type === 'image' && asset.path && !asset.path.startsWith('procedural://')) {
    return asset.path;
  }
  return null;
}

/**
 * Generates standard NLE track channel codes (V1, V2, 3D1, A1, A2...) ordered by kind.
 */
export function buildTrackCodes(tracks: Track[]): Record<string, string> {
  let vIdx = 0;
  let dIdx = 0;
  let aIdx = 0;
  const map: Record<string, string> = {};
  for (const track of tracks) {
    if (track.kind === 'audio') {
      aIdx += 1;
      map[track.id] = `A${aIdx}`;
    } else if (track.kind === 'scene3d') {
      dIdx += 1;
      map[track.id] = `3D${dIdx}`;
    } else {
      vIdx += 1;
      map[track.id] = `V${vIdx}`;
    }
  }
  return map;
}

export function summarizeTrackDetails(track: Track, code: string): TrackDetailSummary {
  const clipCount = track.clips.length;
  const coverageSec = track.clips.reduce((acc, c) => acc + Math.max(0, c.durationSec), 0);
  const parts: string[] = [
    `${clipCount} ${clipCount === 1 ? 'clip' : 'clips'}`,
  ];
  if (coverageSec > 0) {
    parts.push(formatCompactDuration(coverageSec));
  }
  if (track.kind === 'audio') {
    if (track.bus) {
      parts.push(track.bus.toUpperCase());
    }
    if (Math.abs(track.gainDb ?? 0) >= 0.1) {
      parts.push(formatGainDb(track.gainDb));
    }
  }
  return {
    code,
    clipCount,
    coverageSec,
    metaLine: parts.join(' · '),
  };
}

export function summarizeClipDetails(
  clip: Clip,
  fps: number,
  assetMap: Map<string, Asset>,
  timecodeFormat: 'smpte' | 'seconds' | 'frames' = 'smpte',
): ClipDetailSummary {
  const title = clip.name ?? humanizeIdentifier(clip.templateId ?? clip.preset ?? clip.scene3dPreset) ?? clip.id;
  const asset = clip.assetId ? assetMap.get(clip.assetId) : undefined;
  const thumbnailUrl = resolveClipThumbnailUrl(clip, assetMap);

  // Collect grouped keyframes by quantized time
  const kfByTime = new Map<number, string[]>();
  let keyframeCount = 0;
  if (clip.keyframes) {
    for (const [prop, list] of Object.entries(clip.keyframes)) {
      for (const kf of list) {
        keyframeCount += 1;
        const t = Number(kf.timeSec.toFixed(2));
        const existing = kfByTime.get(t);
        if (existing) {
          if (!existing.includes(prop)) existing.push(prop);
        } else {
          kfByTime.set(t, [prop]);
        }
      }
    }
  }
  const keyframeMarkers: ClipKeyframeMarker[] = Array.from(kfByTime.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([timeSec, properties]) => ({ timeSec, properties }));

  const activeEffects = (clip.effects ?? [])
    .filter((ef) => ef.enabled !== false)
    .map((ef) => humanizeIdentifier(ef.type));

  const reactiveCount = clip.reactiveBindings?.length ?? 0;

  // Kind-specific source detail
  let kindLabel = 'Clip';
  let shortTag = 'CLIP';
  let sourceDetail = '';
  if (clip.kind === 'video') {
    kindLabel = asset?.type === 'image' ? 'Image Plate' : 'Video';
    shortTag = asset?.type === 'image' ? 'IMG' : 'VID';
    sourceDetail = asset?.name ?? (clip.preset ? humanizeIdentifier(clip.preset) : 'Media Layer');
  } else if (clip.kind === 'shader') {
    kindLabel = clip.customWgsl ? 'WGSL Shader' : clip.customGlsl ? 'GLSL Shader' : 'WebGL2 Shader';
    shortTag = clip.customWgsl ? 'WGSL' : 'GLSL';
    sourceDetail = clip.customWgsl
      ? 'Custom WGSL'
      : clip.customGlsl
        ? 'Custom GLSL'
        : humanizeIdentifier(clip.preset) || 'Shader';
  } else if (clip.kind === 'scene3d') {
    kindLabel = '3D Stage';
    shortTag = '3D';
    const presetName = humanizeIdentifier(clip.scene3dPreset) || '3D Scene';
    sourceDetail = clip.camera ? `${presetName} · ${Math.round(clip.camera.fovDeg)}° FOV` : presetName;
  } else if (clip.kind === 'template') {
    const isCaptions =
      clip.templateId === 'srt_karaoke_captions' || clip.templateId === 'voice_dialog_subtitle';
    kindLabel =
      clip.templateId === 'voice_dialog_subtitle'
        ? 'Voice Subtitles'
        : isCaptions
          ? 'SRT Captions'
          : 'Motion Template';
    shortTag =
      clip.templateId === 'voice_dialog_subtitle' ? 'SUB' : isCaptions ? 'SRT' : 'GFX';
    sourceDetail = humanizeIdentifier(clip.templateId) || 'Motion Graphic';
  } else if (clip.kind === 'audio') {
    const isVoice = Boolean(clip.voiceoverText);
    const isSfx = !isVoice && (asset?.type === 'sfx' || Boolean(asset?.sfxPreset));
    kindLabel = isVoice ? 'Voice Dialog' : isSfx ? 'Cinema SFX' : 'Audio Track';
    shortTag = isVoice ? 'VO' : isSfx ? 'SFX' : 'AUD';
    const offsetStr =
      clip.sourceOffsetSec && clip.sourceOffsetSec > 0.01
        ? `From ${String(Math.floor(clip.sourceOffsetSec / 60)).padStart(2, '0')}:${String(Math.floor(clip.sourceOffsetSec % 60)).padStart(2, '0')}`
        : null;
    sourceDetail = isVoice
      ? `"${clip.voiceoverText!.slice(0, 64)}${clip.voiceoverText!.length > 64 ? '…' : ''}"`
      : asset?.sfxPreset
        ? `SFX · ${humanizeIdentifier(asset.sfxPreset)}`
        : [asset?.name ?? 'Audio', offsetStr].filter(Boolean).join(' · ');
  }

  const rampSummary = summarizeSpeedRamp(clip.speedRamp, clip.speed ?? 1.0);
  const speedParts: string[] = [];
  if (clip.reversed) speedParts.push('Rev');
  if (rampSummary.active && rampSummary.badgeLabel) {
    speedParts.push(`Ramp ${rampSummary.badgeLabel}`);
  } else if (clip.speed && Math.abs(clip.speed - 1) > 0.01) {
    speedParts.push(`${clip.speed.toFixed(2).replace(/\.?0+$/, '')}×`);
  }
  const speedLabel = speedParts.length > 0 ? speedParts.join(' ') : null;

  const blendLabel =
    clip.blendMode && clip.blendMode !== 'normal' ? humanizeIdentifier(clip.blendMode) : null;

  const gainLabel = clip.kind === 'audio' ? formatGainDb(clip.gainDb) : null;

  const fadeParts: string[] = [];
  if (clip.fadeInSec && clip.fadeInSec > 0.01) fadeParts.push(`In ${clip.fadeInSec.toFixed(1)}s`);
  if (clip.fadeOutSec && clip.fadeOutSec > 0.01) fadeParts.push(`Out ${clip.fadeOutSec.toFixed(1)}s`);
  const fadeLabel = fadeParts.length > 0 ? fadeParts.join(' / ') : null;

  const transitionLabel = clip.transitionOut
    ? `${humanizeIdentifier(clip.transitionOut.type)} (${clip.transitionOut.durationSec.toFixed(2).replace(/0$/, '')}s)`
    : null;

  const durationLabel = formatCompactDuration(clip.durationSec);
  const framesCount = Math.max(1, quantizeSecondsToFrame(clip.durationSec, fps));
  const framesLabel = `${framesCount}f`;

  const endSec = clip.startSec + clip.durationSec;
  const rangeLabel =
    timecodeFormat === 'seconds'
      ? `${clip.startSec.toFixed(2)}s → ${endSec.toFixed(2)}s`
      : timecodeFormat === 'frames'
        ? `f${quantizeSecondsToFrame(clip.startSec, fps)} → f${quantizeSecondsToFrame(endSec, fps)}`
        : `${formatTimecode(clip.startSec, fps)} → ${formatTimecode(endSec, fps)}`;

  // Build concise inline 2nd-row metadata tokens for inside the timeline clip
  const inlineTokens: string[] = [];
  if (clip.kind === 'audio') {
    if (gainLabel) inlineTokens.push(gainLabel);
    if (fadeLabel) inlineTokens.push(fadeLabel);
    else if (asset?.sfxPreset) inlineTokens.push(humanizeIdentifier(asset.sfxPreset));
  } else {
    inlineTokens.push(sourceDetail);
    if (activeEffects.length > 0) {
      inlineTokens.push(`FX ${activeEffects.length}`);
    }
    if (keyframeCount > 0) {
      inlineTokens.push(`◆ ${keyframeCount} KF`);
    }
    if (reactiveCount > 0) {
      inlineTokens.push(`Audio-Sync`);
    }
    if (blendLabel) {
      inlineTokens.push(blendLabel);
    }
  }

  // Build rich footer inspection bar segments
  const inspectorSegments: string[] = [
    `${kindLabel}`,
    `${rangeLabel}`,
    `${durationLabel} (${framesLabel})`,
  ];
  if (sourceDetail && sourceDetail !== title) {
    inspectorSegments.push(sourceDetail);
  }
  if (speedLabel) inspectorSegments.push(`Speed ${speedLabel}`);
  if (blendLabel) inspectorSegments.push(`Blend ${blendLabel}`);
  if (gainLabel) inspectorSegments.push(`Gain ${gainLabel}`);
  if (fadeLabel) inspectorSegments.push(`Fade ${fadeLabel}`);
  if (activeEffects.length > 0) inspectorSegments.push(`FX: ${activeEffects.join(', ')}`);
  if (keyframeCount > 0) {
    inspectorSegments.push(`${keyframeCount} ${keyframeCount === 1 ? 'Keyframe' : 'Keyframes'}`);
  }
  if (reactiveCount > 0) inspectorSegments.push(`${reactiveCount} Audio-Reactive`);
  if (transitionLabel) inspectorSegments.push(`Out: ${transitionLabel}`);
  if (clip.transform && clip.kind !== 'audio') {
    const t = clip.transform;
    if (Math.abs(t.opacity - 1) > 0.01) {
      inspectorSegments.push(`Opacity ${Math.round(t.opacity * 100)}%`);
    }
    if (Math.abs(t.scale - 1) > 0.01) {
      inspectorSegments.push(`Scale ${t.scale.toFixed(2)}×`);
    }
  }

  return {
    title,
    kindLabel,
    shortTag,
    sourceDetail,
    durationLabel,
    framesLabel,
    rangeLabel,
    activeEffects,
    keyframeCount,
    keyframeMarkers,
    reactiveCount,
    speedLabel,
    blendLabel,
    gainLabel,
    fadeLabel,
    transitionLabel,
    thumbnailUrl,
    inlineTokens,
    inspectorSegments,
  };
}

export function summarizeSequenceDetails(project: StarEditProject): string {
  const totalClips = project.tracks.reduce((acc, t) => acc + t.clips.length, 0);
  const totalFrames = quantizeSecondsToFrame(project.project.durationSec, project.project.fps);
  const markerCount = project.project.markers?.length ?? 0;
  return [
    `${project.tracks.length} Tracks`,
    `${totalClips} Clips`,
    `${project.project.durationSec.toFixed(1)}s (${totalFrames}f @ ${project.project.fps}fps)`,
    `${project.project.width}×${project.project.height}`,
    `${project.project.bpm} BPM`,
    `${markerCount} Markers`,
  ].join(' · ');
}

/**
 * Computes broadcast-grade major + minor ruler ticks based on current timelineZoom (px/sec).
 */
export function computeRulerTicks(
  durationSec: number,
  timelineZoom: number,
  fps: number,
  timecodeFormat: 'smpte' | 'seconds' | 'frames' = 'smpte',
): RulerTickMark[] {
  const majorStep = timelineZoom >= 100 ? 1 : timelineZoom >= 40 ? 2 : 5;
  const subDivisions = timelineZoom >= 100 ? 4 : timelineZoom >= 52 ? 4 : 2;
  const minorStep = majorStep / subDivisions;
  const maxSec = durationSec + 1;
  const ticks: RulerTickMark[] = [];

  const totalSteps = Math.floor(maxSec / minorStep);
  for (let i = 0; i <= totalSteps; i++) {
    const sec = Number((i * minorStep).toFixed(3));
    const isMajor = i % subDivisions === 0;
    let label = '';
    if (isMajor) {
      if (timecodeFormat === 'frames') {
        label = `f${quantizeSecondsToFrame(sec, fps)}`;
      } else if (timecodeFormat === 'seconds') {
        label = `${sec}s`;
      } else {
        const mins = Math.floor(sec / 60);
        const secs = Math.floor(sec % 60);
        label = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      }
    }
    ticks.push({ sec, isMajor, label });
  }
  return ticks;
}
