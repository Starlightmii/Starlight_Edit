/**
 * Real Adobe .cube 3D LUT Parser & Trilinear Sampler for Pass 5 Color Grading.
 * Supports both built-in studio cinema 3D LUTs and user-uploaded .cube files.
 */

export interface ParsedLut3D {
  title: string;
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  table: Float32Array; // size^3 * 3 RGB floats in [0, 1]
}

export interface BuiltInLutPreset {
  id: string;
  name: string;
  description: string;
  cubeText: string;
}

function buildProceduralCubeText(
  title: string,
  size: number,
  transform: (r: number, g: number, b: number) => [number, number, number],
): string {
  const lines = [`TITLE "${title}"`, `LUT_3D_SIZE ${size}`, 'DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MAX 1.0 1.0 1.0'];
  const denom = Math.max(1, size - 1);
  for (let bi = 0; bi < size; bi++) {
    for (let gi = 0; gi < size; gi++) {
      for (let ri = 0; ri < size; ri++) {
        const [or, og, ob] = transform(ri / denom, gi / denom, bi / denom);
        lines.push(
          `${clamp01(or).toFixed(5)} ${clamp01(og).toFixed(5)} ${clamp01(ob).toFixed(5)}`,
        );
      }
    }
  }
  return lines.join('\n');
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export const BUILTIN_LUTS: BuiltInLutPreset[] = [
  {
    id: 'builtin_teal_orange',
    name: 'Teal & Orange Cinema',
    description: 'Cool cyan-teal shadows with warm tungsten highlights',
    cubeText: buildProceduralCubeText('Teal & Orange Cinema', 5, (r, g, b) => {
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const shadowWeight = 1 - luma;
      const hiWeight = luma;
      return [
        r * (1 + hiWeight * 0.14) - shadowWeight * 0.06,
        g * (1 + shadowWeight * 0.04 + hiWeight * 0.02),
        b * (1 + shadowWeight * 0.18) - hiWeight * 0.08,
      ];
    }),
  },
  {
    id: 'builtin_kodak_2383',
    name: 'Kodak 2383 Print',
    description: 'Rich filmic contrast S-curve with golden skin tones',
    cubeText: buildProceduralCubeText('Kodak 2383 Print', 5, (r, g, b) => {
      const sCurve = (x: number) => x * x * (3 - 2 * x) * 0.35 + x * 0.65;
      const rr = sCurve(r) * 1.05;
      const gg = sCurve(g) * 0.99;
      const bb = sCurve(b) * 0.92 + 0.03 * (1 - b);
      return [rr, gg, bb];
    }),
  },
  {
    id: 'builtin_fuji_eterna',
    name: 'Fuji Eterna Soft',
    description: 'Low-contrast emerald midtones and velvety highlights',
    cubeText: buildProceduralCubeText('Fuji Eterna Soft', 5, (r, g, b) => {
      const lift = 0.03;
      return [
        lift + r * 0.92,
        lift + g * 0.96 + 0.02 * (1 - r),
        lift + b * 0.95 + 0.02,
      ];
    }),
  },
  {
    id: 'builtin_noir_mono',
    name: 'Silver Noir Monochrome',
    description: 'High-contrast silver-gelatin B&W with cool selenium tint',
    cubeText: buildProceduralCubeText('Silver Noir Monochrome', 5, (r, g, b) => {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const contrast = clamp01((lum - 0.5) * 1.28 + 0.5);
      return [contrast * 0.96, contrast * 0.98, contrast * 1.03];
    }),
  },
];

const parsedCache = new Map<string, ParsedLut3D>();

export function parseCubeLut(cubeText: string): ParsedLut3D {
  const lines = cubeText.split(/\r?\n/);
  let title = 'Custom 3D LUT';
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const entries: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('TITLE')) {
      const m = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (m) title = m[1].trim();
      continue;
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      const parts = line.split(/\s+/);
      size = Number.parseInt(parts[1] ?? '0', 10);
      continue;
    }
    if (line.startsWith('DOMAIN_MIN')) {
      const p = line.split(/\s+/).slice(1).map(Number);
      if (p.length === 3 && p.every(Number.isFinite)) {
        domainMin = [p[0], p[1], p[2]];
      }
      continue;
    }
    if (line.startsWith('DOMAIN_MAX')) {
      const p = line.split(/\s+/).slice(1).map(Number);
      if (p.length === 3 && p.every(Number.isFinite)) {
        domainMax = [p[0], p[1], p[2]];
      }
      continue;
    }
    if (/^[A-Z_]+/i.test(line)) continue;

    const nums = line.split(/\s+/).map(Number);
    if (nums.length >= 3 && nums.slice(0, 3).every(Number.isFinite)) {
      entries.push(nums[0], nums[1], nums[2]);
    }
  }

  if (!Number.isInteger(size) || size < 2 || size > 65) {
    throw new Error(`Invalid LUT_3D_SIZE (${size}) in .cube file`);
  }
  const expected = size * size * size * 3;
  if (entries.length < expected) {
    throw new Error(`Incomplete .cube LUT table: expected ${expected / 3} triplets, got ${entries.length / 3}`);
  }

  return {
    title,
    size,
    domainMin,
    domainMax,
    table: new Float32Array(entries.slice(0, expected)),
  };
}

export function getOrParseLut(cacheKey: string, cubeText: string): ParsedLut3D {
  const existing = parsedCache.get(cacheKey);
  if (existing) return existing;
  const parsed = parseCubeLut(cubeText);
  parsedCache.set(cacheKey, parsed);
  return parsed;
}

export function getBuiltInLut(id: string): ParsedLut3D | null {
  const preset = BUILTIN_LUTS.find((l) => l.id === id);
  if (!preset) return null;
  return getOrParseLut(preset.id, preset.cubeText);
}

/**
 * Exact trilinear 3D LUT interpolation (Red fastest-changing axis per Adobe .cube spec).
 */
export function sampleLut3D(
  lut: ParsedLut3D,
  rIn: number,
  gIn: number,
  bIn: number,
): [number, number, number] {
  const s = lut.size;
  const maxIdx = s - 1;
  const rNorm = clamp01((rIn - lut.domainMin[0]) / Math.max(1e-5, lut.domainMax[0] - lut.domainMin[0])) * maxIdx;
  const gNorm = clamp01((gIn - lut.domainMin[1]) / Math.max(1e-5, lut.domainMax[1] - lut.domainMin[1])) * maxIdx;
  const bNorm = clamp01((bIn - lut.domainMin[2]) / Math.max(1e-5, lut.domainMax[2] - lut.domainMin[2])) * maxIdx;

  const r0 = Math.floor(rNorm);
  const g0 = Math.floor(gNorm);
  const b0 = Math.floor(bNorm);
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  const fr = rNorm - r0;
  const fg = gNorm - g0;
  const fb = bNorm - b0;

  const idx = (ri: number, gi: number, bi: number) => (bi * s * s + gi * s + ri) * 3;
  const t = lut.table;

  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const c000 = t[idx(r0, g0, b0) + c];
    const c100 = t[idx(r1, g0, b0) + c];
    const c010 = t[idx(r0, g1, b0) + c];
    const c110 = t[idx(r1, g1, b0) + c];
    const c001 = t[idx(r0, g0, b1) + c];
    const c101 = t[idx(r1, g0, b1) + c];
    const c011 = t[idx(r0, g1, b1) + c];
    const c111 = t[idx(r1, g1, b1) + c];

    const c00 = c000 * (1 - fr) + c100 * fr;
    const c10 = c010 * (1 - fr) + c110 * fr;
    const c01 = c001 * (1 - fr) + c101 * fr;
    const c11 = c011 * (1 - fr) + c111 * fr;

    const c0 = c00 * (1 - fg) + c10 * fg;
    const c1 = c01 * (1 - fg) + c11 * fg;

    out[c] = clamp01(c0 * (1 - fb) + c1 * fb);
  }
  return out;
}

/**
 * Applies a parsed 3D LUT directly to a 2D canvas frame buffer with inlined,
 * zero-allocation trilinear Float32Array indexing over the full .cube table.
 */
export function applyLut3DToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lut: ParsedLut3D,
  strength = 0.9,
): void {
  if (width <= 0 || height <= 0 || strength <= 0.001) return;
  try {
    const img = ctx.getImageData(0, 0, width, height);
    const data = img.data;
    const table = lut.table;
    const size = lut.size;
    const sizeM1 = size - 1;
    const strideG = size * 3;
    const strideB = size * size * 3;
    const minR = lut.domainMin[0];
    const minG = lut.domainMin[1];
    const minB = lut.domainMin[2];
    const invRangeR = sizeM1 / Math.max(1e-5, lut.domainMax[0] - minR);
    const invRangeG = sizeM1 / Math.max(1e-5, lut.domainMax[1] - minG);
    const invRangeB = sizeM1 / Math.max(1e-5, lut.domainMax[2] - minB);
    const inv255 = 1 / 255;
    const mix = clamp01(strength);
    const invMix = 1 - mix;
    const mix255 = mix * 255;

    for (let i = 0; i < data.length; i += 4) {
      const rIn = data[i];
      const gIn = data[i + 1];
      const bIn = data[i + 2];

      let rn = (rIn * inv255 - minR) * invRangeR;
      if (rn < 0) rn = 0;
      else if (rn > sizeM1) rn = sizeM1;
      let gn = (gIn * inv255 - minG) * invRangeG;
      if (gn < 0) gn = 0;
      else if (gn > sizeM1) gn = sizeM1;
      let bn = (bIn * inv255 - minB) * invRangeB;
      if (bn < 0) bn = 0;
      else if (bn > sizeM1) bn = sizeM1;

      const r0 = rn | 0;
      const g0 = gn | 0;
      const b0 = bn | 0;
      const dr = r0 < sizeM1 ? 3 : 0;
      const dg = g0 < sizeM1 ? strideG : 0;
      const db = b0 < sizeM1 ? strideB : 0;

      const fr = rn - r0;
      const fg = gn - g0;
      const fb = bn - b0;
      const ifr = 1 - fr;
      const ifg = 1 - fg;
      const ifb = 1 - fb;

      const i000 = b0 * strideB + g0 * strideG + r0 * 3;
      const i100 = i000 + dr;
      const i010 = i000 + dg;
      const i110 = i010 + dr;
      const i001 = i000 + db;
      const i101 = i001 + dr;
      const i011 = i001 + dg;
      const i111 = i011 + dr;

      let c00 = table[i000] * ifr + table[i100] * fr;
      let c10 = table[i010] * ifr + table[i110] * fr;
      let c01 = table[i001] * ifr + table[i101] * fr;
      let c11 = table[i011] * ifr + table[i111] * fr;
      let out = (c00 * ifg + c10 * fg) * ifb + (c01 * ifg + c11 * fg) * fb;
      if (out < 0) out = 0;
      else if (out > 1) out = 1;
      data[i] = (rIn * invMix + out * mix255 + 0.5) | 0;

      c00 = table[i000 + 1] * ifr + table[i100 + 1] * fr;
      c10 = table[i010 + 1] * ifr + table[i110 + 1] * fr;
      c01 = table[i001 + 1] * ifr + table[i101 + 1] * fr;
      c11 = table[i011 + 1] * ifr + table[i111 + 1] * fr;
      out = (c00 * ifg + c10 * fg) * ifb + (c01 * ifg + c11 * fg) * fb;
      if (out < 0) out = 0;
      else if (out > 1) out = 1;
      data[i + 1] = (gIn * invMix + out * mix255 + 0.5) | 0;

      c00 = table[i000 + 2] * ifr + table[i100 + 2] * fr;
      c10 = table[i010 + 2] * ifr + table[i110 + 2] * fr;
      c01 = table[i001 + 2] * ifr + table[i101 + 2] * fr;
      c11 = table[i011 + 2] * ifr + table[i111 + 2] * fr;
      out = (c00 * ifg + c10 * fg) * ifb + (c01 * ifg + c11 * fg) * fb;
      if (out < 0) out = 0;
      else if (out > 1) out = 1;
      data[i + 2] = (bIn * invMix + out * mix255 + 0.5) | 0;
    }
    ctx.putImageData(img, 0, 0);
  } catch {
    // Tainted canvas fallback ignored cleanly
  }
}
