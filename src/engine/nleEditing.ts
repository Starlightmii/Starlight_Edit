import type { Clip, StarEditProject } from '../schema/projectSchema';

export type TimelineToolMode = 'select' | 'ripple' | 'stretch' | 'razor';
export type ViewportZoomPreset = 'fit' | '0.5' | '0.75' | '1' | '1.5';

export interface MagneticSnapResult {
  snappedSec: number;
  snapGuideSec: number | null;
  source: 'none' | 'playhead' | 'clip_edge' | 'marker' | 'beat' | 'zero';
}

export interface CanvasTransformValue {
  x: number;
  y: number;
  scale: number;
  rotationDeg: number;
  opacity: number;
}

export interface CanvasDragResult {
  transform: CanvasTransformValue;
  snapCenterX: boolean;
  snapCenterY: boolean;
}

/**
 * Computes magnetic timeline snapping across playhead, all clip edges on all tracks,
 * chapter markers, beat grid, and timeline origin (0s).
 */
export function computeMagneticSnap(
  candidateSec: number,
  project: StarEditProject,
  options: {
    excludeClipId?: string;
    playheadSec: number;
    thresholdSec: number;
    snapEnabled: boolean;
    clipDurationSec?: number;
  },
): MagneticSnapResult {
  const clamped = Math.max(0, candidateSec);
  if (!options.snapEnabled) {
    return { snappedSec: Number(clamped.toFixed(3)), snapGuideSec: null, source: 'none' };
  }

  const anchors: Array<{ sec: number; source: MagneticSnapResult['source'] }> = [
    { sec: 0, source: 'zero' },
    { sec: options.playheadSec, source: 'playhead' },
  ];

  for (const marker of project.project.markers ?? []) {
    anchors.push({ sec: marker.timeSec, source: 'marker' });
  }

  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.id === options.excludeClipId) continue;
      anchors.push({ sec: clip.startSec, source: 'clip_edge' });
      anchors.push({ sec: Number((clip.startSec + clip.durationSec).toFixed(3)), source: 'clip_edge' });
    }
  }

  for (const beat of project.project.beatMarkersSec ?? []) {
    anchors.push({ sec: beat, source: 'beat' });
  }

  let bestDelta = options.thresholdSec;
  let bestResult: MagneticSnapResult = {
    snappedSec: Number(clamped.toFixed(3)),
    snapGuideSec: null,
    source: 'none',
  };

  const checkEdge = (edgeSec: number, offsetFromStart: number) => {
    for (const anchor of anchors) {
      const delta = Math.abs(edgeSec - anchor.sec);
      if (delta <= bestDelta) {
        bestDelta = delta;
        const adjustedStart = Math.max(0, anchor.sec - offsetFromStart);
        bestResult = {
          snappedSec: Number(adjustedStart.toFixed(3)),
          snapGuideSec: Number(anchor.sec.toFixed(3)),
          source: anchor.source,
        };
      }
    }
  };

  // Check leading edge
  checkEdge(clamped, 0);

  // Also check trailing edge if moving a clip of known duration
  if (options.clipDurationSec && options.clipDurationSec > 0) {
    checkEdge(clamped + options.clipDurationSec, options.clipDurationSec);
  }

  return bestResult;
}

/**
 * Premiere Pro / DaVinci Resolve J / K / L shuttle speed progression:
 *  - 'l': 0 -> 1 -> 2 -> 4 (or if reversing, steps back toward 0 -> 1)
 *  - 'j': 0 -> -1 -> -2 -> -4 (or if playing forward, steps back toward 0 -> -1)
 *  - 'k': immediate pause (0)
 */
export function computeShuttleRate(currentRate: number, isPlaying: boolean, key: 'j' | 'k' | 'l'): {
  isPlaying: boolean;
  playbackRate: number;
} {
  if (key === 'k') {
    return { isPlaying: false, playbackRate: 1 };
  }

  const effective = isPlaying ? currentRate : 0;

  if (key === 'l') {
    if (effective <= 0) return { isPlaying: true, playbackRate: 1 };
    if (effective < 2) return { isPlaying: true, playbackRate: 2 };
    return { isPlaying: true, playbackRate: 4 };
  }

  // key === 'j'
  if (effective >= 0) return { isPlaying: true, playbackRate: -1 };
  if (effective > -2) return { isPlaying: true, playbackRate: -2 };
  return { isPlaying: true, playbackRate: -4 };
}

/**
 * Computes direct on-canvas move, corner-scale, and rotation drag updates in project coordinate space
 * with automatic center magnetic snapping (like CapCut & Premiere Pro Program Monitor).
 */
export function computeCanvasTransformDrag(
  orig: CanvasTransformValue,
  params: {
    mode: 'move' | 'scale' | 'rotate';
    deltaClientX: number;
    deltaClientY: number;
    displayWidth: number;
    displayHeight: number;
    projectWidth: number;
    projectHeight: number;
    corner?: 'nw' | 'ne' | 'sw' | 'se';
    centerClientX?: number;
    centerClientY?: number;
    pointerClientX?: number;
    pointerClientY?: number;
    snapToCenter?: boolean;
  },
): CanvasDragResult {
  const safeDispW = Math.max(1, params.displayWidth);
  const safeDispH = Math.max(1, params.displayHeight);
  const scaleX = params.projectWidth / safeDispW;
  const scaleY = params.projectHeight / safeDispH;

  if (params.mode === 'move') {
    let nextX = Math.round(orig.x + params.deltaClientX * scaleX);
    let nextY = Math.round(orig.y + params.deltaClientY * scaleY);
    let snapCenterX = false;
    let snapCenterY = false;

    if (params.snapToCenter !== false) {
      if (Math.abs(nextX) <= 18) {
        nextX = 0;
        snapCenterX = true;
      }
      if (Math.abs(nextY) <= 18) {
        nextY = 0;
        snapCenterY = true;
      }
    }

    nextX = Math.max(-720, Math.min(720, nextX));
    nextY = Math.max(-480, Math.min(480, nextY));

    return {
      transform: { ...orig, x: nextX, y: nextY },
      snapCenterX,
      snapCenterY,
    };
  }

  if (params.mode === 'scale') {
    const signX = params.corner === 'nw' || params.corner === 'sw' ? -1 : 1;
    const signY = params.corner === 'nw' || params.corner === 'ne' ? -1 : 1;
    const avgDelta = (params.deltaClientX * signX + params.deltaClientY * signY) * 0.5;
    const scaleDelta = avgDelta / Math.max(120, safeDispW * 0.35);
    const nextScale = Number(Math.max(0.2, Math.min(2.5, orig.scale + scaleDelta)).toFixed(2));
    return {
      transform: { ...orig, scale: nextScale },
      snapCenterX: false,
      snapCenterY: false,
    };
  }

  // Rotate mode
  if (
    params.centerClientX !== undefined &&
    params.centerClientY !== undefined &&
    params.pointerClientX !== undefined &&
    params.pointerClientY !== undefined
  ) {
    const rad = Math.atan2(
      params.pointerClientY - params.centerClientY,
      params.pointerClientX - params.centerClientX,
    );
    let deg = Math.round((rad * 180) / Math.PI + 90);
    if (deg > 180) deg -= 360;
    if (deg < -180) deg += 360;
    if (Math.abs(deg) <= 4) deg = 0;
    deg = Math.max(-180, Math.min(180, deg));
    return {
      transform: { ...orig, rotationDeg: deg },
      snapCenterX: false,
      snapCenterY: false,
    };
  }

  return { transform: orig, snapCenterX: false, snapCenterY: false };
}

/**
 * Pure helper to build a CapCut/Premiere-style 2s Freeze Frame clip cloned from a source clip
 * at the given playhead timestamp.
 */
export function buildFreezeFrameClip(sourceClip: Clip, atTimeSec: number, holdDurationSec = 2.0): Clip {
  const safeDur = Math.max(0.5, Math.min(10, Number(holdDurationSec.toFixed(2))));
  const freezeId = `${sourceClip.id}_freeze_${Date.now().toString(36).slice(-4)}`;
  const clone: Clip = structuredClone(sourceClip);
  return {
    ...clone,
    id: freezeId,
    name: `${sourceClip.name ?? sourceClip.id} [Freeze]`,
    startSec: Number(Math.max(0, atTimeSec).toFixed(3)),
    durationSec: safeDur,
    speed: 0.25,
    uniforms: clone.uniforms ? { ...clone.uniforms, speed: 0.02 } : undefined,
    transitionOut: undefined,
  };
}

/**
 * Computes optimal timeline zoom (px/sec) to fit the entire sequence cleanly inside the visible lane width.
 */
export function computeFitTimelineZoom(durationSec: number, viewportWidthPx: number): number {
  const safeDur = Math.max(2, durationSec + 1.5);
  const safeWidth = Math.max(320, viewportWidthPx - 28);
  const raw = Math.floor(safeWidth / safeDur);
  return Math.max(16, Math.min(180, raw));
}
