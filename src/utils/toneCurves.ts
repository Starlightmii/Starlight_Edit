import type { ToneCurvePoint, ToneCurves } from '../schema/projectSchema';

export type ToneCurveChannel = 'master' | 'r' | 'g' | 'b';

export interface ToneCurvePreset {
  id: string;
  label: string;
  description: string;
  curves: ToneCurves;
}

export interface CompiledToneCurveLuts {
  isIdentity: boolean;
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
}

export const DEFAULT_LINEAR_CURVE: ToneCurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];

export const TONE_CURVE_PRESETS: ToneCurvePreset[] = [
  {
    id: 'linear',
    label: 'Linear',
    description: 'Neutral 1:1 tone response',
    curves: {},
  },
  {
    id: 'cinema_s',
    label: 'S-Curve',
    description: 'Rich cinema contrast with crisp midtone separation',
    curves: {
      master: [
        { x: 0, y: 0 },
        { x: 0.24, y: 0.17 },
        { x: 0.5, y: 0.5 },
        { x: 0.76, y: 0.84 },
        { x: 1, y: 1 },
      ],
    },
  },
  {
    id: 'matte_fade',
    label: 'Matte Film',
    description: 'Lifted analog black floor with soft rolled highlights',
    curves: {
      master: [
        { x: 0, y: 0.09 },
        { x: 0.25, y: 0.22 },
        { x: 0.55, y: 0.56 },
        { x: 0.82, y: 0.83 },
        { x: 1, y: 0.94 },
      ],
    },
  },
  {
    id: 'kodak_warm',
    label: 'Warm Print',
    description: 'Golden print highlights paired with cool shadow toe',
    curves: {
      master: [
        { x: 0, y: 0.02 },
        { x: 0.25, y: 0.2 },
        { x: 0.75, y: 0.81 },
        { x: 1, y: 0.99 },
      ],
      r: [
        { x: 0, y: 0 },
        { x: 0.5, y: 0.54 },
        { x: 1, y: 1 },
      ],
      b: [
        { x: 0, y: 0.04 },
        { x: 0.45, y: 0.43 },
        { x: 1, y: 0.91 },
      ],
    },
  },
  {
    id: 'cross_process',
    label: 'Cross Proc',
    description: 'Teal shadows and amber-emerald stylized print curve',
    curves: {
      r: [
        { x: 0, y: 0 },
        { x: 0.3, y: 0.21 },
        { x: 0.72, y: 0.82 },
        { x: 1, y: 1 },
      ],
      g: [
        { x: 0, y: 0 },
        { x: 0.5, y: 0.54 },
        { x: 1, y: 1 },
      ],
      b: [
        { x: 0, y: 0.08 },
        { x: 0.35, y: 0.41 },
        { x: 0.75, y: 0.68 },
        { x: 1, y: 0.88 },
      ],
    },
  },
  {
    id: 'high_key',
    label: 'High Key',
    description: 'Lifted editorial midtones for airy daylight frames',
    curves: {
      master: [
        { x: 0, y: 0.03 },
        { x: 0.32, y: 0.42 },
        { x: 0.68, y: 0.78 },
        { x: 1, y: 1 },
      ],
    },
  },
];

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function round3(v: number): number {
  return Number(clamp01(v).toFixed(3));
}

/**
 * Normalizes a channel's control points so x is strictly increasing in [0, 1]
 * and endpoints at x=0 and x=1 are always anchored.
 */
export function normalizeToneCurvePoints(points?: ToneCurvePoint[]): ToneCurvePoint[] {
  if (!points || points.length === 0) {
    return DEFAULT_LINEAR_CURVE.map((p) => ({ ...p }));
  }

  const sorted = points
    .map((p) => ({ x: round3(p.x), y: round3(p.y) }))
    .sort((a, b) => a.x - b.x);

  const deduped: ToneCurvePoint[] = [];
  for (const pt of sorted) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(pt.x - prev.x) < 0.015) {
      prev.y = pt.y;
    } else {
      deduped.push({ ...pt });
    }
  }

  if (deduped.length === 0) {
    return DEFAULT_LINEAR_CURVE.map((p) => ({ ...p }));
  }

  if (deduped[0].x > 0.001) {
    deduped.unshift({ x: 0, y: deduped[0].y });
  } else {
    deduped[0].x = 0;
  }

  const last = deduped[deduped.length - 1];
  if (last.x < 0.999) {
    deduped.push({ x: 1, y: last.y });
  } else {
    last.x = 1;
  }

  return deduped;
}

export function isCurveLinear(points?: ToneCurvePoint[]): boolean {
  if (!points || points.length === 0) return true;
  const norm = normalizeToneCurvePoints(points);
  for (const pt of norm) {
    if (Math.abs(pt.y - pt.x) > 0.006) return false;
  }
  return true;
}

export function isToneCurvesActive(curves?: ToneCurves): boolean {
  if (!curves) return false;
  return (
    !isCurveLinear(curves.master) ||
    !isCurveLinear(curves.r) ||
    !isCurveLinear(curves.g) ||
    !isCurveLinear(curves.b)
  );
}

/**
 * Evaluates a monotone cubic Hermite spline (Fritsch-Carlson) so RGB tone curves
 * remain silky smooth without unnatural overshoot/ringing between control nodes.
 */
export function evaluateToneCurve(points: ToneCurvePoint[] | undefined, xRaw: number): number {
  const x = clamp01(xRaw);
  const pts = normalizeToneCurvePoints(points);
  const n = pts.length;
  if (n < 2) return x;
  if (x <= pts[0].x) return pts[0].y;
  if (x >= pts[n - 1].x) return pts[n - 1].y;

  const dx: number[] = new Array(n - 1);
  const secant: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(1e-5, pts[i + 1].x - pts[i].x);
    secant[i] = (pts[i + 1].y - pts[i].y) / dx[i];
  }

  const m: number[] = new Array(n);
  m[0] = secant[0];
  m[n - 1] = secant[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (secant[i - 1] * secant[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (secant[i - 1] + secant[i]) * 0.5;
    }
  }

  // Fritsch-Carlson monotonicity limiter
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(secant[i]) < 1e-6) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / secant[i];
      const b = m[i + 1] / secant[i];
      const mag = Math.hypot(a, b);
      if (mag > 3) {
        const tau = 3 / mag;
        m[i] = tau * a * secant[i];
        m[i + 1] = tau * b * secant[i];
      }
    }
  }

  let seg = 0;
  for (let i = 0; i < n - 1; i++) {
    if (x >= pts[i].x && x <= pts[i + 1].x) {
      seg = i;
      break;
    }
  }

  const h = dx[seg];
  const t = (x - pts[seg].x) / h;
  const t2 = t * t;
  const t3 = t2 * t;

  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const y = h00 * pts[seg].y + h10 * h * m[seg] + h01 * pts[seg + 1].y + h11 * h * m[seg + 1];
  return clamp01(y);
}

/**
 * Compiles 256-entry RGB lookup tables combining the Master Luma curve with
 * individual R, G, B channel curves: out_c = channelCurve(masterCurve(in_c)).
 */
export function buildToneCurveLuts(curves?: ToneCurves): CompiledToneCurveLuts {
  const identity = new Uint8Array(256);
  for (let i = 0; i < 256; i++) identity[i] = i;

  if (!isToneCurvesActive(curves)) {
    return { isIdentity: true, r: identity, g: identity, b: identity };
  }

  const masterPts = normalizeToneCurvePoints(curves?.master);
  const rPts = normalizeToneCurvePoints(curves?.r);
  const gPts = normalizeToneCurvePoints(curves?.g);
  const bPts = normalizeToneCurvePoints(curves?.b);

  const r = new Uint8Array(256);
  const g = new Uint8Array(256);
  const b = new Uint8Array(256);

  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    const mVal = evaluateToneCurve(masterPts, x);
    r[i] = Math.round(evaluateToneCurve(rPts, mVal) * 255);
    g[i] = Math.round(evaluateToneCurve(gPts, mVal) * 255);
    b[i] = Math.round(evaluateToneCurve(bPts, mVal) * 255);
  }

  return { isIdentity: false, r, g, b };
}

export function updateToneCurvePoint(
  points: ToneCurvePoint[] | undefined,
  index: number,
  nextX: number,
  nextY: number,
): ToneCurvePoint[] {
  const norm = normalizeToneCurvePoints(points);
  if (index < 0 || index >= norm.length) return norm;
  const next = norm.map((p) => ({ ...p }));
  const yClamped = round3(nextY);

  if (index === 0) {
    next[0] = { x: 0, y: yClamped };
  } else if (index === next.length - 1) {
    next[next.length - 1] = { x: 1, y: yClamped };
  } else {
    const minX = next[index - 1].x + 0.03;
    const maxX = next[index + 1].x - 0.03;
    next[index] = {
      x: round3(Math.max(minX, Math.min(maxX, nextX))),
      y: yClamped,
    };
  }
  return next;
}

export function addToneCurvePoint(
  points: ToneCurvePoint[] | undefined,
  x: number,
  y: number,
): { points: ToneCurvePoint[]; insertedIndex: number } {
  const norm = normalizeToneCurvePoints(points);
  if (norm.length >= 10) {
    return { points: norm, insertedIndex: -1 };
  }
  const safeX = round3(Math.max(0.04, Math.min(0.96, x)));
  const safeY = round3(y);
  // If near an existing point, snap-update it instead of duplicating
  const existingIdx = norm.findIndex((p) => Math.abs(p.x - safeX) < 0.04);
  if (existingIdx !== -1) {
    const updated = updateToneCurvePoint(norm, existingIdx, safeX, safeY);
    return { points: updated, insertedIndex: existingIdx };
  }

  const combined = [...norm, { x: safeX, y: safeY }].sort((a, b) => a.x - b.x);
  const insertedIndex = combined.findIndex((p) => p.x === safeX && p.y === safeY);
  return { points: combined, insertedIndex };
}

export function removeToneCurvePoint(
  points: ToneCurvePoint[] | undefined,
  index: number,
): ToneCurvePoint[] {
  const norm = normalizeToneCurvePoints(points);
  // Keep start and end anchors intact
  if (index <= 0 || index >= norm.length - 1) return norm;
  return norm.filter((_, i) => i !== index);
}

/**
 * Applies compiled 256-entry RGB Tone Curve LUTs directly to a 2D canvas context.
 */
export function applyToneCurvesToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  curves?: ToneCurves,
): void {
  const luts = buildToneCurveLuts(curves);
  if (luts.isIdentity) return;

  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  const rLut = luts.r;
  const gLut = luts.g;
  const bLut = luts.b;

  for (let i = 0; i < data.length; i += 4) {
    data[i] = rLut[data[i]];
    data[i + 1] = gLut[data[i + 1]];
    data[i + 2] = bLut[data[i + 2]];
  }
  ctx.putImageData(img, 0, 0);
}
