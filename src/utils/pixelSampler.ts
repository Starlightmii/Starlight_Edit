export interface PixelColorSample {
  r: number;
  g: number;
  b: number;
  hex: string;
  hsl: { h: number; s: number; l: number };
  lumaIre: number;
  zoneLabel: 'Crushed' | 'Shadows' | 'Midtones' | 'Highlights' | 'Near Clip';
  x: number;
  y: number;
}

export interface RgbWheelValue {
  r: number;
  g: number;
  b: number;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const rr = clampByte(r).toString(16).padStart(2, '0');
  const gg = clampByte(g).toString(16).padStart(2, '0');
  const bb = clampByte(b).toString(16).padStart(2, '0');
  return `#${rr}${gg}${bb}`.toUpperCase();
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = clampByte(r) / 255;
  const gn = clampByte(g) / 255;
  const bn = clampByte(b) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l: Math.round(l * 100) };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  h /= 6;

  return {
    h: Math.round(h * 360) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/**
 * Computes broadcast Rec.709 luma (0–100 IRE) and full color telemetry for a sampled frame pixel.
 */
export function buildPixelSample(
  r: number,
  g: number,
  b: number,
  x: number,
  y: number,
): PixelColorSample {
  const cr = clampByte(r);
  const cg = clampByte(g);
  const cb = clampByte(b);
  const lumaIre = Number((((0.2126 * cr + 0.7152 * cg + 0.0722 * cb) / 255) * 100).toFixed(1));

  let zoneLabel: PixelColorSample['zoneLabel'] = 'Midtones';
  if (lumaIre <= 5) zoneLabel = 'Crushed';
  else if (lumaIre < 25) zoneLabel = 'Shadows';
  else if (lumaIre >= 95) zoneLabel = 'Near Clip';
  else if (lumaIre >= 72) zoneLabel = 'Highlights';

  return {
    r: cr,
    g: cg,
    b: cb,
    hex: rgbToHex(cr, cg, cb),
    hsl: rgbToHsl(cr, cg, cb),
    lumaIre,
    zoneLabel,
    x: Math.max(0, Math.round(x)),
    y: Math.max(0, Math.round(y)),
  };
}

/**
 * Computes a neutral D65 Auto White Balance gain adjustment (each channel in [-0.5, 0.5])
 * that counteracts the color cast of the sampled pixel while preserving overall luminance.
 * Returns null if the sampled pixel is too dark to estimate white balance reliably.
 */
export function computeAutoWhiteBalanceGain(
  sample: Pick<PixelColorSample, 'r' | 'g' | 'b'>,
  currentGain: RgbWheelValue = { r: 0, g: 0, b: 0 },
): RgbWheelValue | null {
  const r = clampByte(sample.r);
  const g = clampByte(sample.g);
  const b = clampByte(sample.b);
  const maxCh = Math.max(r, g, b);
  if (maxCh < 18) {
    return null;
  }

  const mean = (r + g + b) / 3;
  // Soft reciprocal neutralization so we remove cast cleanly without harsh clipping
  const safeR = Math.max(12, r);
  const safeG = Math.max(12, g);
  const safeB = Math.max(12, b);

  const rawDr = (mean / safeR - 1) * 0.45;
  const rawDg = (mean / safeG - 1) * 0.45;
  const rawDb = (mean / safeB - 1) * 0.45;

  // Keep mean gain shift zero-centered so overall exposure stays balanced
  const avgDelta = (rawDr + rawDg + rawDb) / 3;
  const dr = rawDr - avgDelta;
  const dg = rawDg - avgDelta;
  const db = rawDb - avgDelta;

  return {
    r: Number(clamp(currentGain.r + dr, -0.5, 0.5).toFixed(2)),
    g: Number(clamp(currentGain.g + dg, -0.5, 0.5).toFixed(2)),
    b: Number(clamp(currentGain.b + db, -0.5, 0.5).toFixed(2)),
  };
}
