import type { KeyframePoint } from '../schema/projectSchema';

export type MotionPresetId =
  | 'ken_burns'
  | 'pull_out'
  | 'fade_in_out'
  | 'pop_in'
  | 'slide_left';

export interface MotionPreset {
  id: MotionPresetId;
  label: string;
  shortLabel: string;
  description: string;
  primaryProperty: string;
  build: (durationSec: number) => Record<string, KeyframePoint[]>;
}

const r2 = (n: number) => Number(n.toFixed(2));

export const MOTION_CURVE_PRESETS: MotionPreset[] = [
  {
    id: 'ken_burns',
    label: 'Ken Burns Push',
    shortLabel: 'Ken Burns',
    description: 'Slow cinematic dolly-in from 1.00× to 1.16× over the full clip',
    primaryProperty: 'transform.scale',
    build: (durationSec) => {
      const dur = Math.max(0.4, durationSec);
      return {
        'transform.scale': [
          { timeSec: 0, value: 1.0, easing: 'cubic_in_out' },
          { timeSec: r2(dur), value: 1.16, easing: 'cubic_in_out' },
        ],
      };
    },
  },
  {
    id: 'pull_out',
    label: 'Cinematic Pull-Out',
    shortLabel: 'Pull-Out',
    description: 'Reframed wide reveal pulling smoothly from 1.18× back to 1.00×',
    primaryProperty: 'transform.scale',
    build: (durationSec) => {
      const dur = Math.max(0.4, durationSec);
      return {
        'transform.scale': [
          { timeSec: 0, value: 1.18, easing: 'expo_out' },
          { timeSec: r2(dur), value: 1.0, easing: 'cubic_in_out' },
        ],
      };
    },
  },
  {
    id: 'fade_in_out',
    label: 'Fade In & Out',
    shortLabel: 'Fade I/O',
    description: 'Clean broadcast opacity dissolve in at head and fade out at tail',
    primaryProperty: 'transform.opacity',
    build: (durationSec) => {
      const dur = Math.max(0.6, durationSec);
      const fade = Math.min(0.65, dur * 0.25);
      return {
        'transform.opacity': [
          { timeSec: 0, value: 0, easing: 'cubic_in_out' },
          { timeSec: r2(fade), value: 1, easing: 'cubic_in_out' },
          { timeSec: r2(Math.max(fade + 0.1, dur - fade)), value: 1, easing: 'cubic_in_out' },
          { timeSec: r2(dur), value: 0, easing: 'cubic_in_out' },
        ],
      };
    },
  },
  {
    id: 'pop_in',
    label: 'Elastic Pop-In',
    shortLabel: 'Pop-In',
    description: 'Snappy spring scale punch-in with clean opacity intro',
    primaryProperty: 'transform.scale',
    build: (durationSec) => {
      const dur = Math.max(0.5, durationSec);
      const hit = Math.min(0.55, dur * 0.3);
      return {
        'transform.scale': [
          { timeSec: 0, value: 0.72, easing: 'spring(240, 18)' },
          { timeSec: r2(hit), value: 1.0, easing: 'spring(240, 18)' },
        ],
        'transform.opacity': [
          { timeSec: 0, value: 0, easing: 'expo_out' },
          { timeSec: r2(Math.min(0.28, hit)), value: 1, easing: 'expo_out' },
        ],
      };
    },
  },
  {
    id: 'slide_left',
    label: 'Slide In Left',
    shortLabel: 'Slide In',
    description: 'Editorial horizontal whip-slide from -180px to center lock',
    primaryProperty: 'transform.x',
    build: (durationSec) => {
      const dur = Math.max(0.5, durationSec);
      const settle = Math.min(0.7, dur * 0.32);
      return {
        'transform.x': [
          { timeSec: 0, value: -180, easing: 'expo_out' },
          { timeSec: r2(settle), value: 0, easing: 'expo_out' },
        ],
        'transform.opacity': [
          { timeSec: 0, value: 0, easing: 'expo_out' },
          { timeSec: r2(Math.min(0.35, settle)), value: 1, easing: 'expo_out' },
        ],
      };
    },
  },
];

export function applyMotionPresetToKeyframes(
  existing: Record<string, KeyframePoint[]> | undefined,
  presetId: MotionPresetId,
  durationSec: number,
): { keyframes: Record<string, KeyframePoint[]>; primaryProperty: string } {
  const preset = MOTION_CURVE_PRESETS.find((p) => p.id === presetId) ?? MOTION_CURVE_PRESETS[0];
  const built = preset.build(durationSec);
  return {
    keyframes: {
      ...(existing ?? {}),
      ...built,
    },
    primaryProperty: preset.primaryProperty,
  };
}

export function clearPropertyKeyframes(
  existing: Record<string, KeyframePoint[]> | undefined,
  property: string,
): Record<string, KeyframePoint[]> | undefined {
  if (!existing) return undefined;
  const next = { ...existing };
  delete next[property];
  return Object.keys(next).length > 0 ? next : undefined;
}
