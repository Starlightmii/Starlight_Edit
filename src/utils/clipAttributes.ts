import type { Clip, ClipEffect } from '../schema/projectSchema';

export interface CopiedClipAttributes {
  sourceClipName: string;
  blendMode?: Clip['blendMode'];
  transform?: Clip['transform'];
  crop?: Clip['crop'];
  effects?: ClipEffect[];
}

/**
 * Extracts reusable visual styling attributes (transform, crop, blendMode, VFX stack)
 * from a visual clip without copying clip identity, timing, media asset, or text props.
 */
export function extractClipAttributes(clip: Clip): CopiedClipAttributes | null {
  if (clip.kind === 'audio') return null;
  return {
    sourceClipName: clip.name || clip.id,
    blendMode: clip.blendMode,
    transform: clip.transform ? structuredClone(clip.transform) : undefined,
    crop: clip.crop ? structuredClone(clip.crop) : undefined,
    effects: clip.effects ? structuredClone(clip.effects) : [],
  };
}

/**
 * Applies copied visual attributes onto a destination clip (pure & immutable).
 */
export function applyClipAttributes(clip: Clip, attrs: CopiedClipAttributes): Clip {
  if (clip.kind === 'audio') return clip;
  return {
    ...clip,
    ...(attrs.blendMode ? { blendMode: attrs.blendMode } : {}),
    ...(attrs.transform ? { transform: structuredClone(attrs.transform) } : {}),
    ...(attrs.crop ? { crop: structuredClone(attrs.crop) } : {}),
    effects: attrs.effects ? structuredClone(attrs.effects) : [],
  };
}
