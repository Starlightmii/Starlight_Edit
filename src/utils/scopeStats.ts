export type ExposureStatus = 'safe' | 'dark' | 'hot' | 'clipped';
export type ExposureAssistMode = 'off' | 'zebra' | 'false-color';

export interface FrameExposureStats {
  avgIre: number;
  peakIre: number;
  crushedPct: number;
  clippedPct: number;
  avgR: number;
  avgG: number;
  avgB: number;
  status: ExposureStatus;
}

export interface ExposureLegendBand {
  id: string;
  label: string;
  ireRange: string;
  hex: string;
  rgb: readonly [number, number, number];
}

export const EXPOSURE_LEGEND_BANDS: ExposureLegendBand[] = [
  { id: 'crush', label: 'Crush', ireRange: '0–5', hex: '#7c3aed', rgb: [124, 58, 237] },
  { id: 'shadow', label: 'Shadow', ireRange: '5–20', hex: '#2563eb', rgb: [37, 99, 235] },
  { id: 'lowmid', label: 'Low', ireRange: '20–40', hex: '#06b6d4', rgb: [6, 182, 212] },
  { id: 'midgray', label: 'Mid 45%', ireRange: '40–55', hex: '#10b981', rgb: [16, 185, 129] },
  { id: 'skin', label: 'Skin', ireRange: '55–70', hex: '#f472b6', rgb: [244, 114, 182] },
  { id: 'high', label: 'High', ireRange: '70–90', hex: '#eab308', rgb: [234, 179, 8] },
  { id: 'clip', label: 'Clip', ireRange: '90+', hex: '#ef4444', rgb: [239, 68, 68] },
];

export function nextExposureAssistMode(current: ExposureAssistMode): ExposureAssistMode {
  if (current === 'off') return 'zebra';
  if (current === 'zebra') return 'false-color';
  return 'off';
}

/**
 * Computes Rec.709 broadcast IRE (0..100) from 8-bit RGB channels.
 */
export function rgbToRec709Ire(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) * (100 / 255);
}

/**
 * Maps a Rec.709 IRE value (0..100) to broadcast False Color RGBA colorist bands.
 */
export function mapIreToFalseColorRgba(ire: number, alpha = 220): [number, number, number, number] {
  if (ire < 5) return [124, 58, 237, alpha];
  if (ire < 20) return [37, 99, 235, alpha];
  if (ire < 40) return [6, 182, 212, alpha];
  if (ire < 55) return [16, 185, 129, alpha];
  if (ire < 70) return [244, 114, 182, alpha];
  if (ire < 90) return [234, 179, 8, alpha];
  return [239, 68, 68, alpha];
}

/**
 * Generates an overlay RGBA pixel buffer for Zebra exposure warnings or False Color IRE mapping.
 */
export function renderExposureAssistRgba(
  sourceRgba: ArrayLike<number>,
  width: number,
  height: number,
  mode: Exclude<ExposureAssistMode, 'off'>,
  zebraThresholdIre = 90,
  crushThresholdIre = -1,
): Uint8ClampedArray {
  const totalPixels = Math.max(0, Math.floor(width) * Math.floor(height));
  const out = new Uint8ClampedArray(totalPixels * 4);
  if (totalPixels === 0 || sourceRgba.length < totalPixels * 4) return out;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const ire = rgbToRec709Ire(sourceRgba[idx], sourceRgba[idx + 1], sourceRgba[idx + 2]);

      if (mode === 'false-color') {
        const [r, g, b, a] = mapIreToFalseColorRgba(ire, 218);
        out[idx] = r;
        out[idx + 1] = g;
        out[idx + 2] = b;
        out[idx + 3] = a;
      } else {
        // Zebra diagonal warning stripes for hot/clipped highlights & deep shadow crush
        const stripe = (x + y) % 6 < 3;
        if (ire >= zebraThresholdIre) {
          if (stripe) {
            out[idx] = 244;
            out[idx + 1] = 63;
            out[idx + 2] = 94;
            out[idx + 3] = 225;
          } else {
            out[idx] = 254;
            out[idx + 1] = 240;
            out[idx + 2] = 138;
            out[idx + 3] = 165;
          }
        } else if (ire <= crushThresholdIre && stripe) {
          out[idx] = 139;
          out[idx + 1] = 92;
          out[idx + 2] = 246;
          out[idx + 3] = 165;
        }
      }
    }
  }

  return out;
}

/**
 * Computes broadcast Rec.709 IRE exposure telemetry from an RGBA pixel buffer.
 * Pure & deterministic so it can be unit-tested and rendered in live scopes.
 */
export function analyzeFrameExposure(rgba: ArrayLike<number>): FrameExposureStats {
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount <= 0) {
    return {
      avgIre: 0,
      peakIre: 0,
      crushedPct: 0,
      clippedPct: 0,
      avgR: 0,
      avgG: 0,
      avgB: 0,
      status: 'dark',
    };
  }

  let lumaSum = 0;
  let peakIre = 0;
  let crushed = 0;
  let clipped = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;

  for (let i = 0; i < pixelCount * 4; i += 4) {
    const r = rgba[i] / 255;
    const g = rgba[i + 1] / 255;
    const b = rgba[i + 2] / 255;
    const ire = (0.2126 * r + 0.7152 * g + 0.0722 * b) * 100;
    lumaSum += ire;
    if (ire > peakIre) peakIre = ire;
    if (ire < 5) crushed++;
    if (ire > 95) clipped++;
    rSum += r * 100;
    gSum += g * 100;
    bSum += b * 100;
  }

  const avgIre = Number((lumaSum / pixelCount).toFixed(1));
  const peak = Number(peakIre.toFixed(1));
  const crushedPct = Number(((crushed / pixelCount) * 100).toFixed(1));
  const clippedPct = Number(((clipped / pixelCount) * 100).toFixed(1));

  let status: ExposureStatus = 'safe';
  if (clippedPct >= 3 || (clippedPct >= 1.8 && peak >= 99.5)) {
    status = 'clipped';
  } else if ((peak >= 94 && avgIre >= 22) || avgIre >= 74) {
    status = 'hot';
  } else if (avgIre < 10 && crushedPct > 70) {
    status = 'dark';
  }

  return {
    avgIre,
    peakIre: peak,
    crushedPct,
    clippedPct,
    avgR: Number((rSum / pixelCount).toFixed(0)),
    avgG: Number((gSum / pixelCount).toFixed(0)),
    avgB: Number((bSum / pixelCount).toFixed(0)),
    status,
  };
}
