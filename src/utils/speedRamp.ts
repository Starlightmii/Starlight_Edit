export interface SpeedRampPoint {
  /** Normalized horizontal position along clip duration (0 = clip start, 1 = clip end). */
  pos: number;
  /** Instantaneous playback speed multiplier at this node (0.1x – 4.0x). */
  speed: number;
}

export type SpeedRampPresetId =
  | 'hero_slowmo'
  | 'montage_burst'
  | 'bullet_time'
  | 'ramp_in'
  | 'ramp_out'
  | 'flash_dip';

export interface SpeedRampPreset {
  id: SpeedRampPresetId;
  name: string;
  shortLabel: string;
  description: string;
  points: SpeedRampPoint[];
}

export const SPEED_RAMP_MIN = 0.1;
export const SPEED_RAMP_MAX = 4.0;

export const SPEED_RAMP_PRESETS: SpeedRampPreset[] = [
  {
    id: 'hero_slowmo',
    name: 'Hero Slow-Mo',
    shortLabel: 'Hero Slow',
    description: 'Fast 2.4× entry plunging into dramatic 0.3× slow-motion center, then 1.8× exit.',
    points: [
      { pos: 0, speed: 2.4 },
      { pos: 0.24, speed: 0.3 },
      { pos: 0.72, speed: 0.32 },
      { pos: 1, speed: 1.8 },
    ],
  },
  {
    id: 'montage_burst',
    name: 'Montage Burst',
    shortLabel: 'Montage',
    description: 'Smooth 0.85× lead-in accelerating into a punchy 3.2× whip surge at mid-clip.',
    points: [
      { pos: 0, speed: 0.85 },
      { pos: 0.3, speed: 0.9 },
      { pos: 0.52, speed: 3.2 },
      { pos: 0.76, speed: 0.95 },
      { pos: 1, speed: 0.85 },
    ],
  },
  {
    id: 'bullet_time',
    name: 'Bullet Time',
    shortLabel: 'Bullet',
    description: 'Crisp 1.6× approach into near-frozen 0.18× time suspension and 2.2× snap exit.',
    points: [
      { pos: 0, speed: 1.6 },
      { pos: 0.28, speed: 0.18 },
      { pos: 0.68, speed: 0.18 },
      { pos: 1, speed: 2.2 },
    ],
  },
  {
    id: 'ramp_in',
    name: 'Hyper Ramp In',
    shortLabel: 'Ramp In',
    description: 'High-energy 3.0× whip entry settling smoothly down to 1.0× normal playback.',
    points: [
      { pos: 0, speed: 3.0 },
      { pos: 0.32, speed: 1.05 },
      { pos: 1, speed: 1.0 },
    ],
  },
  {
    id: 'ramp_out',
    name: 'Whip Ramp Out',
    shortLabel: 'Ramp Out',
    description: 'Steady 1.0× hold accelerating sharply to 3.2× into the next scene cut.',
    points: [
      { pos: 0, speed: 1.0 },
      { pos: 0.65, speed: 1.05 },
      { pos: 1, speed: 3.2 },
    ],
  },
  {
    id: 'flash_dip',
    name: 'Beat Flash Dip',
    shortLabel: 'Flash Dip',
    description: 'Twin 2.5× kinetic surges framing a 0.45× impact dip on the musical beat.',
    points: [
      { pos: 0, speed: 1.1 },
      { pos: 0.22, speed: 2.5 },
      { pos: 0.5, speed: 0.45 },
      { pos: 0.78, speed: 2.5 },
      { pos: 1, speed: 1.0 },
    ],
  },
];

export function clampSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1.0;
  return Number(Math.max(SPEED_RAMP_MIN, Math.min(SPEED_RAMP_MAX, speed)).toFixed(2));
}

export function clampNormPos(pos: number): number {
  if (!Number.isFinite(pos)) return 0;
  return Number(Math.max(0, Math.min(1, pos)).toFixed(3));
}

/**
 * Normalizes a speed ramp node array: clamps ranges, sorts monotonically by `pos`,
 * deduplicates near-identical timestamps, and ensures anchored endpoints at 0 and 1.
 */
export function normalizeSpeedRamp(points: SpeedRampPoint[] | undefined): SpeedRampPoint[] {
  if (!points || points.length === 0) {
    return [
      { pos: 0, speed: 1.0 },
      { pos: 1, speed: 1.0 },
    ];
  }

  const cleaned = points
    .map((pt) => ({
      pos: clampNormPos(pt.pos),
      speed: clampSpeed(pt.speed),
    }))
    .sort((a, b) => a.pos - b.pos);

  const deduped: SpeedRampPoint[] = [];
  for (const pt of cleaned) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.pos - pt.pos) < 0.015) {
      deduped[deduped.length - 1] = pt;
    } else {
      deduped.push(pt);
    }
  }

  if (deduped.length === 0) {
    return [
      { pos: 0, speed: 1.0 },
      { pos: 1, speed: 1.0 },
    ];
  }

  if (deduped[0].pos > 0) {
    deduped.unshift({ pos: 0, speed: deduped[0].speed });
  } else {
    deduped[0] = { pos: 0, speed: deduped[0].speed };
  }

  if (deduped[deduped.length - 1].pos < 1) {
    deduped.push({ pos: 1, speed: deduped[deduped.length - 1].speed });
  } else {
    deduped[deduped.length - 1] = { pos: 1, speed: deduped[deduped.length - 1].speed };
  }

  return deduped;
}

/**
 * Evaluates smooth cosine-eased instantaneous speed multiplier at normalized clip position [0, 1].
 */
export function evaluateSpeedAtNormPos(
  points: SpeedRampPoint[] | undefined,
  normPos: number,
  baseSpeed = 1.0,
): number {
  const safeBase = Number.isFinite(baseSpeed) && baseSpeed > 0 ? baseSpeed : 1.0;
  if (!points || points.length < 2) {
    return clampSpeed(safeBase);
  }
  const ramp = normalizeSpeedRamp(points);
  const p = Math.max(0, Math.min(1, normPos));

  for (let i = 0; i < ramp.length - 1; i++) {
    const a = ramp[i];
    const b = ramp[i + 1];
    if (p >= a.pos && p <= b.pos) {
      const span = Math.max(1e-5, b.pos - a.pos);
      const t = (p - a.pos) / span;
      // Smooth C1 cosine interpolation so acceleration/deceleration feels optical
      const ease = 0.5 - 0.5 * Math.cos(Math.PI * t);
      const raw = a.speed + (b.speed - a.speed) * ease;
      return clampSpeed(raw * safeBase);
    }
  }

  return clampSpeed(ramp[ramp.length - 1].speed * safeBase);
}

export interface IntegratedSpeedRampResult {
  /** Monotonically remapped local clip time in seconds. */
  remappedLocalSec: number;
  /** Instantaneous speed multiplier at `rawLocalSec`. */
  instantSpeed: number;
  /** Total remapped source duration traversed across the clip. */
  totalRemappedSec: number;
  /** Effective average speed across the entire clip. */
  averageSpeed: number;
}

/**
 * Integrates instantaneous speed along [0, rawLocalSec] using trapezoidal quadrature so
 * scrubbing and real-time playback smoothly speed up and slow down without jumps.
 */
export function integrateSpeedRampTime(
  points: SpeedRampPoint[] | undefined,
  rawLocalSec: number,
  durationSec: number,
  baseSpeed = 1.0,
  reversed = false,
): IntegratedSpeedRampResult {
  const safeDur = Math.max(0.05, durationSec);
  const safeBase = Number.isFinite(baseSpeed) && baseSpeed > 0 ? baseSpeed : 1.0;
  const clampedRaw = Math.max(0, Math.min(safeDur, rawLocalSec));

  if (!points || points.length < 2) {
    const total = safeDur * safeBase;
    const remapped = reversed ? Math.max(0, total - clampedRaw * safeBase) : clampedRaw * safeBase;
    return {
      remappedLocalSec: remapped,
      instantSpeed: safeBase,
      totalRemappedSec: total,
      averageSpeed: safeBase,
    };
  }

  const ramp = normalizeSpeedRamp(points);
  const normTarget = clampedRaw / safeDur;
  const totalSteps = 64;

  let totalIntegral = 0;
  let targetIntegral = 0;
  let prevP = 0;
  let prevV = evaluateSpeedAtNormPos(ramp, 0, safeBase);

  for (let i = 1; i <= totalSteps; i++) {
    const curP = i / totalSteps;
    const curV = evaluateSpeedAtNormPos(ramp, curP, safeBase);
    const dp = curP - prevP;
    const segArea = 0.5 * (prevV + curV) * dp;

    if (curP <= normTarget) {
      targetIntegral += segArea;
    } else if (prevP < normTarget) {
      const subDp = normTarget - prevP;
      const targetV = evaluateSpeedAtNormPos(ramp, normTarget, safeBase);
      targetIntegral += 0.5 * (prevV + targetV) * subDp;
    }

    totalIntegral += segArea;
    prevP = curP;
    prevV = curV;
  }

  const totalRemappedSec = totalIntegral * safeDur;
  const forwardRemappedSec = targetIntegral * safeDur;
  const remappedLocalSec = reversed
    ? Math.max(0, totalRemappedSec - forwardRemappedSec)
    : forwardRemappedSec;
  const instantSpeed = evaluateSpeedAtNormPos(ramp, normTarget, safeBase);

  return {
    remappedLocalSec,
    instantSpeed,
    totalRemappedSec,
    averageSpeed: Number((totalRemappedSec / safeDur).toFixed(2)),
  };
}

export function getSpeedRampPreset(presetId: SpeedRampPresetId): SpeedRampPoint[] {
  const found = SPEED_RAMP_PRESETS.find((p) => p.id === presetId);
  return found ? found.points.map((pt) => ({ ...pt })) : normalizeSpeedRamp(undefined);
}

/**
 * Updates a node position/speed while anchoring index 0 at pos=0 and last index at pos=1,
 * and constraining interior nodes between their neighbors.
 */
export function updateSpeedRampNode(
  points: SpeedRampPoint[],
  index: number,
  nextPos: number,
  nextSpeed: number,
): SpeedRampPoint[] {
  const ramp = normalizeSpeedRamp(points);
  if (index < 0 || index >= ramp.length) return ramp;

  const updated = ramp.map((pt) => ({ ...pt }));
  const isFirst = index === 0;
  const isLast = index === updated.length - 1;

  let constrainedPos = clampNormPos(nextPos);
  if (isFirst) {
    constrainedPos = 0;
  } else if (isLast) {
    constrainedPos = 1;
  } else {
    const minP = updated[index - 1].pos + 0.03;
    const maxP = updated[index + 1].pos - 0.03;
    constrainedPos = clampNormPos(Math.max(minP, Math.min(maxP, constrainedPos)));
  }

  updated[index] = {
    pos: constrainedPos,
    speed: clampSpeed(nextSpeed),
  };
  return updated;
}

export function addSpeedRampNode(
  points: SpeedRampPoint[] | undefined,
  pos: number,
  speed?: number,
): SpeedRampPoint[] {
  const ramp = normalizeSpeedRamp(points);
  const clampedPos = clampNormPos(Math.max(0.04, Math.min(0.96, pos)));
  const resolvedSpeed =
    speed !== undefined ? clampSpeed(speed) : evaluateSpeedAtNormPos(ramp, clampedPos, 1.0);
  if (ramp.length >= 8) {
    // Replace nearest interior node when at cap
    let bestIdx = 1;
    let bestDist = Infinity;
    for (let i = 1; i < ramp.length - 1; i++) {
      const dist = Math.abs(ramp[i].pos - clampedPos);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return updateSpeedRampNode(ramp, bestIdx, clampedPos, resolvedSpeed);
  }
  return normalizeSpeedRamp([...ramp, { pos: clampedPos, speed: resolvedSpeed }]);
}

export function removeSpeedRampNode(points: SpeedRampPoint[], index: number): SpeedRampPoint[] {
  const ramp = normalizeSpeedRamp(points);
  if (index <= 0 || index >= ramp.length - 1 || ramp.length <= 2) {
    return ramp;
  }
  return ramp.filter((_, i) => i !== index);
}

export interface SpeedRampSummary {
  active: boolean;
  minSpeed: number;
  maxSpeed: number;
  avgSpeed: number;
  badgeLabel: string | null;
}

export function summarizeSpeedRamp(
  points: SpeedRampPoint[] | undefined,
  baseSpeed = 1.0,
): SpeedRampSummary {
  if (!points || points.length < 2) {
    return {
      active: false,
      minSpeed: baseSpeed,
      maxSpeed: baseSpeed,
      avgSpeed: baseSpeed,
      badgeLabel: null,
    };
  }
  const ramp = normalizeSpeedRamp(points);
  const speeds = ramp.map((pt) => clampSpeed(pt.speed * baseSpeed));
  const minSpeed = Math.min(...speeds);
  const maxSpeed = Math.max(...speeds);
  const isFlatOne = Math.abs(minSpeed - 1.0) < 0.03 && Math.abs(maxSpeed - 1.0) < 0.03;
  const integrated = integrateSpeedRampTime(ramp, 1.0, 1.0, baseSpeed, false);
  return {
    active: !isFlatOne,
    minSpeed,
    maxSpeed,
    avgSpeed: integrated.averageSpeed,
    badgeLabel: isFlatOne ? null : `${minSpeed.toFixed(1)}–${maxSpeed.toFixed(1)}×`,
  };
}
