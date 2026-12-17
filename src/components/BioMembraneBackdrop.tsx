import React, { useEffect, useRef } from 'react';
import {
  type AmbientBackdropMode,
  resolveActiveThemeRuntime,
  useSettingsStore,
} from '../store/settingsStore';

const MODE_IDS: Record<AmbientBackdropMode, number> = {
  none: 0,
  'oled-void': 1,
  'studio-graphite': 2,
  'porcelain-sunbeams': 3,
  anime: 4,
  glass: 5,
  aurora: 6,
};

const VS_SOURCE = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

/**
 * Six bespoke ambient WebGL backdrop shaders powering every built-in and custom theme:
 *  - Mode 1 (oled-void): True OLED zero-glare void with pinpoint starlight dust & subtle spectral horizon rim
 *  - Mode 2 (studio-graphite): Anodized cinema grading stage with drifting volumetric key-light beams
 *  - Mode 3 (porcelain-sunbeams): Editorial sunlit porcelain studio with diagonal window light shafts & warm caustics
 *  - Mode 4 (anime): Makoto Shinkai twilight sky, sakura-gold horizon, twinkling stars, comet streaks & skyline
 *  - Mode 5 (glass): Spatial optical silk ribbons & prismatic caustic waves designed to refract through frosted glass
 *  - Mode 6 (aurora): Flowing silk aurora curtains driven dynamically by any custom user palette
 */
const FS_SOURCE = `
  precision highp float;
  varying vec2 vUv;

  uniform vec2 uRes;
  uniform float uTime;
  uniform vec2 uMouse;
  uniform int uMode;
  uniform float uBiolum;
  uniform float uPrism;
  uniform vec3 uBgColor;
  uniform vec3 uTint;
  uniform vec3 uTint2;
  uniform float uIsLight;
  uniform float uIsCustom;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float cometStreak(vec2 p, vec2 origin, vec2 dir, float len, float width) {
    vec2 rel = p - origin;
    float proj = clamp(dot(rel, dir), 0.0, len);
    float dist = length(rel - dir * proj);
    float head = exp(-length(rel) * 32.0);
    float tail = exp(-dist * width) * (1.0 - proj / len) * smoothstep(0.0, 0.04, proj);
    return head * 0.9 + tail * 0.55;
  }

  // Mode 1: Pitch Black OLED — Deep true-black void with whisper-fine micro-starlight & precision horizon halo
  vec3 renderOledVoid(vec2 uv, vec2 p, vec2 mNorm) {
    vec3 col = uBgColor;
    float t = uTime * 0.16;

    // Ultra-subtle optical arc along upper-center and bottom horizon (preserves pure OLED darkness)
    float upperArc = exp(-length(p - vec2(0.08 * sin(t), 0.42)) * 2.4);
    float lowerArc = exp(-length(p - vec2(-0.46 + 0.06 * cos(t * 0.8), -0.44)) * 2.6);
    float rightArc = exp(-length(p - vec2(0.56, -0.18 + 0.05 * sin(t * 0.7))) * 2.8);

    col += uTint * upperArc * 0.11 * uBiolum;
    col += mix(uTint, uTint2, 0.65) * lowerArc * 0.085 * uBiolum;
    col += uTint2 * rightArc * 0.07 * uPrism;

    // Fine orbital contour wave (whisper-thin OLED precision line)
    float wave = p.y + 0.18 * sin(p.x * 2.1 + t * 0.9) + 0.05 * cos(p.x * 4.7 - t * 0.6) - 0.04;
    float hairline = exp(-abs(wave) * 18.0);
    float halo = exp(-abs(wave) * 4.2);
    col += uTint * (hairline * 0.13 + halo * 0.045) * uPrism;

    // Crisp pinpoint micro-stars twinkling in the void
    vec2 grid = vec2(74.0, 44.0);
    vec2 cell = floor(uv * grid);
    vec2 local = fract(uv * grid) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.945) {
      float d = length(local);
      float twinkle = 0.55 + 0.45 * sin(uTime * 1.4 + rnd * 62.0);
      float star = exp(-d * 22.0) * twinkle;
      vec3 starCol = rnd > 0.978 ? mix(vec3(1.0), uTint, 0.65) : vec3(0.86, 0.92, 1.0);
      col += starCol * star * 0.42 * uBiolum;
    }

    // Subtle pointer specular pool
    float mDist = length(p - mNorm);
    col += uTint * exp(-mDist * 3.4) * 0.075 * uBiolum;
    return col;
  }

  // Mode 2: Studio Dark — Anodized cinema suite with volumetric key-light beams & brushed graphite depth
  vec3 renderStudioGraphite(vec2 uv, vec2 p, vec2 mNorm) {
    vec3 baseLow = uBgColor * 0.85;
    vec3 baseHigh = uBgColor + vec3(0.032, 0.038, 0.052);
    vec3 col = mix(baseLow, baseHigh, smoothstep(0.0, 1.0, uv.y * 0.85 + 0.1));
    float t = uTime * 0.14;

    // Diagonal cinema softbox key-light shafts
    float shaftCoord1 = p.x * 0.72 + p.y * 0.68 - 0.14 * sin(t + p.y * 1.4);
    float shaftCoord2 = p.x * 0.62 - p.y * 0.78 + 0.12 * cos(t * 0.85 - p.x * 1.2);
    float beam1 = exp(-pow((shaftCoord1 + 0.18) * 3.1, 2.0));
    float beam2 = exp(-pow((shaftCoord2 - 0.24) * 3.6, 2.0));
    float beam3 = exp(-pow((shaftCoord1 - 0.44) * 4.4, 2.0));

    col += uTint * beam1 * 0.135 * uBiolum;
    col += uTint2 * beam2 * 0.115 * uPrism;
    col += mix(uTint, vec3(1.0, 0.92, 0.84), 0.45) * beam3 * 0.075 * uPrism;

    // Warm rim spotlight at top-left and cool fill bottom-right
    float keySpot = exp(-length(p - vec2(-0.52 + 0.05 * sin(t), 0.36)) * 1.7);
    float fillSpot = exp(-length(p - vec2(0.58, -0.32 + 0.06 * cos(t * 0.9))) * 1.8);
    col += uTint * keySpot * 0.14 * uBiolum;
    col += uTint2 * fillSpot * 0.11 * uBiolum;

    // Micro brushed-metal horizontal sheen
    float grain = (hash21(vec2(floor(uv.y * uRes.y * 0.5), floor(uv.x * 16.0))) - 0.5) * 0.012;
    col += vec3(grain);

    // Subtle cursor keylight tracking
    float mDist = length(p - mNorm);
    col += mix(uTint, vec3(1.0), 0.25) * exp(-mDist * 2.8) * 0.065 * uBiolum;
    return col;
  }

  // Mode 3: Daylight Light — Editorial sunlit porcelain studio with diagonal window sunbeams & warm caustics
  vec3 renderPorcelainSunbeams(vec2 uv, vec2 p, vec2 mNorm) {
    vec3 base = uIsCustom > 0.5 ? uBgColor : vec3(0.925, 0.914, 0.886);
    vec3 warmWhite = mix(base, vec3(1.0, 0.992, 0.972), 0.55);
    vec3 col = mix(base * 0.96, warmWhite, smoothstep(0.0, 1.0, uv.y * 0.7 + uv.x * 0.3));
    float t = uTime * 0.13;

    // Architectural studio window sunbeams drifting slowly across porcelain
    float diag = p.x * 0.64 - p.y * 0.76;
    float sun1 = exp(-pow((diag + 0.28 + 0.06 * sin(t)) * 3.8, 2.0));
    float sun2 = exp(-pow((diag - 0.04 + 0.05 * cos(t * 0.8)) * 4.5, 2.0));
    float sun3 = exp(-pow((diag - 0.38 - 0.04 * sin(t * 0.7)) * 4.0, 2.0));

    vec3 sunGold = mix(vec3(1.0, 0.95, 0.84), uTint2, 0.35);
    col = mix(col, min(vec3(1.0), col + vec3(0.055, 0.05, 0.038)), (sun1 * 0.72 + sun2 * 0.55 + sun3 * 0.45) * uBiolum);
    col = mix(col, sunGold, (sun1 * 0.16 + sun3 * 0.12) * uPrism);

    // Soft glass-prism sky refraction washes (subtle cobalt/accent watercolor clouds)
    float wash1 = exp(-length(p - vec2(-0.48 + 0.07 * sin(t), 0.32)) * 1.55);
    float wash2 = exp(-length(p - vec2(0.52 + 0.06 * cos(t * 0.75), -0.26)) * 1.65);
    col = mix(col, mix(col, uTint, 0.16), wash1 * 0.58 * uBiolum);
    col = mix(col, mix(col, uTint2, 0.18), wash2 * 0.52 * uPrism);

    // Delicate flowing ribbon highlight
    float silk = p.y - 0.16 * sin(p.x * 2.2 + t * 0.9) - 0.06 * cos(p.x * 4.0 - t * 0.6);
    float ribbon = exp(-abs(silk) * 5.2);
    col = mix(col, mix(vec3(1.0), uTint, 0.18), ribbon * 0.16 * uPrism);

    // Gentle sunlit cursor highlight
    float mDist = length(p - mNorm);
    col = mix(col, mix(vec3(1.0), uTint, 0.14), exp(-mDist * 2.6) * 0.18 * uBiolum);
    return clamp(col, vec3(0.0), vec3(1.0));
  }

  // Mode 4: Neo-Tokyo Anime — Makoto Shinkai twilight sky, sakura-gold horizon, twinkling stars & comets
  vec3 renderAnimeBackdrop(vec2 uv, vec2 p, vec2 mNorm) {
    vec3 zenith = uIsCustom > 0.5 ? uBgColor * 0.78 : vec3(0.032, 0.042, 0.088);
    vec3 midSky = uIsCustom > 0.5 ? mix(uBgColor, uTint2, 0.16) : vec3(0.11, 0.075, 0.165);
    vec3 duskPrimary = uIsCustom > 0.5 ? uTint : vec3(0.46, 0.12, 0.24);
    vec3 duskGold = uIsCustom > 0.5 ? uTint2 : vec3(0.95, 0.62, 0.28);

    vec3 col = mix(midSky, zenith, smoothstep(0.22, 0.92, uv.y));
    float lowHorizon = exp(-pow((uv.y - 0.24) * 4.4, 2.0));
    float goldenRim = exp(-pow((uv.y - 0.14) * 8.5, 2.0)) * (0.65 + 0.35 * cos(p.x * 1.4));
    col += duskPrimary * lowHorizon * 0.52 * uBiolum;
    col += duskGold * goldenRim * 0.36 * uBiolum;

    // Soft anime twilight cloud bands near dusk horizon
    float cloudWave = sin(p.x * 3.1 + uTime * 0.06) * 0.025 + sin(p.x * 6.8 - uTime * 0.04) * 0.012;
    float cloudBand = exp(-abs(uv.y - (0.31 + cloudWave)) * 20.0);
    col += mix(duskPrimary, duskGold, 0.5 + 0.5 * sin(p.x * 2.0)) * cloudBand * 0.26 * uPrism;

    // Crisp twinkling twilight stars in upper sky
    vec2 cell = floor(uv * vec2(66.0, 38.0));
    vec2 local = fract(uv * vec2(66.0, 38.0)) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.935 && uv.y > 0.30) {
      float d = length(local);
      float twinkle = 0.65 + 0.35 * sin(uTime * 1.8 + rnd * 42.0);
      float star = exp(-d * 20.0) * twinkle;
      vec3 starCol = rnd > 0.975 ? mix(vec3(1.0), duskGold, 0.55) : vec3(0.96, 0.95, 0.92);
      col += starCol * star * 0.72;
    }

    // Two graceful Shinkai twilight comet streaks
    vec2 cDir = normalize(vec2(-0.82, 0.57));
    float drift = fract(uTime * 0.025) * 0.22;
    float c1 = cometStreak(p, vec2(0.46 - drift, 0.24 - drift * 0.65), cDir, 0.72, 48.0);
    float c2 = cometStreak(p, vec2(-0.18 - drift * 0.7, 0.34 - drift * 0.45), cDir, 0.48, 56.0);
    col += mix(vec3(1.0, 0.93, 0.76), duskPrimary, 0.42) * c1 * 0.68 * uPrism;
    col += vec3(0.95, 0.88, 1.0) * c2 * 0.40 * uPrism;

    // Subtle Tokyo dusk skyline silhouette along lower 10%
    float bIdx = floor((p.x + 1.5) * 18.0);
    float bHeight = 0.035 + 0.075 * hash21(vec2(bIdx, 7.13));
    if (uv.y < bHeight) {
      col = mix(col, zenith * 0.65, 0.88);
    }

    // Whisper-soft cursor illumination
    float mDist = length(p - mNorm);
    col += mix(uTint, duskGold, 0.35) * exp(-mDist * 3.0) * 0.09 * uBiolum;
    return col;
  }

  // Mode 5: Liquid Glass — ColorOS 17 Living Flow Light-Field × M3 Expressive Dynamic Fluid Silk
  vec3 renderLiquidGlassBackdrop(vec2 uv, vec2 p, vec2 mNorm) {
    vec3 baseA = uIsCustom > 0.5 ? uBgColor : vec3(0.022, 0.036, 0.088);
    vec3 baseB = uIsCustom > 0.5
      ? mix(uBgColor, uTint, uIsLight > 0.5 ? 0.14 : 0.20)
      : vec3(0.055, 0.082, 0.185);
    vec3 col = mix(baseA, baseB, smoothstep(0.0, 1.0, uv.y * 0.85 + uv.x * 0.15));

    float t = uTime * 0.22;
    // Organic fluid ribbon geometry (ColorOS 17 Living Flow undulating silk membranes)
    float curve1 = p.y - 0.23 * sin(p.x * 1.85 + t) - 0.08 * cos(p.x * 3.3 - t * 0.75) - 0.12;
    float curve2 = p.y + 0.25 * cos(p.x * 1.55 - t * 0.88) + 0.07 * sin(p.x * 3.7 + t * 0.62) + 0.15;
    float curve3 = p.x * 0.46 + p.y * 0.88 - 0.20 * sin(p.x * 2.1 - p.y * 1.6 + t * 0.7);
    float curve4 = p.x * -0.42 + p.y * 0.90 + 0.16 * cos(p.x * 2.4 + p.y * 1.2 - t * 0.55);

    vec3 ribbonA = uIsCustom > 0.5 ? uTint : vec3(0.14, 0.62, 0.98);     // Aquamorphic Cerulean
    vec3 ribbonB = uIsCustom > 0.5 ? uTint2 : vec3(0.48, 0.30, 0.96);    // M3 Expressive Periwinkle-Violet
    vec3 ribbonC = uIsCustom > 0.5 ? mix(uTint, uTint2, 0.5) : vec3(0.12, 0.78, 0.72); // Luminous Mint-Aqua
    vec3 ribbonD = uIsCustom > 0.5 ? mix(uTint2, vec3(1.0, 0.7, 0.85), 0.35) : vec3(0.88, 0.36, 0.68); // Subtle Rose-Peach Light-Field Rim

    float rib1 = exp(-abs(curve1) * 3.8);
    float crest1 = exp(-abs(curve1) * 13.0);
    float rib2 = exp(-abs(curve2) * 3.4);
    float crest2 = exp(-abs(curve2) * 11.5);
    float rib3 = exp(-abs(curve3) * 3.6);
    float rib4 = exp(-abs(curve4) * 5.2);

    if (uIsLight > 0.5) {
      // Light frosted crystal mode: delicate pastel refractions that keep dark text super crisp
      col = mix(col, mix(vec3(1.0), ribbonA, 0.34), rib1 * 0.44 * uPrism);
      col = mix(col, mix(vec3(1.0), ribbonB, 0.30), rib2 * 0.40 * uPrism);
      col = mix(col, mix(vec3(1.0), ribbonC, 0.25), rib3 * 0.28 * uBiolum);
      col = mix(col, vec3(1.0), (crest1 * 0.34 + crest2 * 0.28) * uPrism);
      float mDist = length(p - mNorm);
      col = mix(col, mix(vec3(1.0), ribbonA, 0.24), exp(-mDist * 2.5) * 0.24 * uBiolum);
      return clamp(col, vec3(0.0), vec3(1.0));
    }

    // Layered luminous fluid waves with crisp specular light crests
    col += ribbonA * rib1 * 0.70 * uPrism;
    col += mix(ribbonA, vec3(0.94, 0.99, 1.0), 0.66) * crest1 * 0.34 * uPrism;

    col += ribbonB * rib2 * 0.64 * uPrism;
    col += mix(ribbonB, vec3(0.96, 0.92, 1.0), 0.56) * crest2 * 0.26 * uPrism;

    col += ribbonC * rib3 * 0.42 * uBiolum;
    col += ribbonD * rib4 * 0.20 * uPrism;

    // ColorOS 17 Living Flow luminous atmospheric spheres (soft ambient depth orbs)
    vec3 glowA = ribbonA * exp(-length(p - vec2(-0.56 + 0.10 * sin(t), 0.28)) * 1.75);
    vec3 glowB = ribbonB * exp(-length(p - vec2(0.56 + 0.09 * cos(t * 0.85), -0.22)) * 1.72);
    vec3 glowC = ribbonC * exp(-length(p - vec2(-0.12 + 0.08 * cos(t * 0.65), -0.44)) * 2.05);
    col += (glowA * 0.40 + glowB * 0.38 + glowC * 0.28) * uBiolum;

    // Interactive ColorOS 17 Light-Field cursor radiance
    float mDist = length(p - mNorm);
    float mRing = exp(-abs(mDist - 0.14) * 14.0);
    col += mix(ribbonA, vec3(0.86, 0.96, 1.0), 0.46) * exp(-mDist * 2.3) * 0.24 * uBiolum;
    col += mix(ribbonB, vec3(1.0), 0.38) * mRing * 0.11 * uPrism;

    // Smooth filmic tone-mapping keeps luminous colors vivid while ensuring crisp legibility
    col = col / (vec3(1.0) + col * 0.96);
    return col;
  }

  // Mode 6: Aurora Silk — Dynamic multi-curtain color-reactive backdrop for any custom palette
  vec3 renderAuroraBackdrop(vec2 uv, vec2 p, vec2 mNorm) {
    float t = uTime * 0.18;
    vec3 col = mix(uBgColor * (uIsLight > 0.5 ? 0.97 : 0.88), uBgColor, smoothstep(0.0, 1.0, uv.y));

    // Harmonic silk aurora curtains
    float fold1 = p.y - 0.22 * sin(p.x * 2.4 + t) - 0.09 * cos(p.x * 4.1 - t * 0.7) + 0.06;
    float fold2 = p.y + 0.19 * cos(p.x * 1.8 - t * 0.9) - 0.08 * sin(p.x * 3.5 + t * 0.5) - 0.12;
    float curtain1 = exp(-abs(fold1) * 3.5) * (0.65 + 0.35 * sin(p.x * 5.2 + t * 1.3));
    float curtain2 = exp(-abs(fold2) * 3.1) * (0.65 + 0.35 * cos(p.x * 4.4 - t * 1.1));
    float ridge1 = exp(-abs(fold1) * 13.0);

    if (uIsLight > 0.5) {
      col = mix(col, mix(vec3(1.0), uTint, 0.35), curtain1 * 0.40 * uBiolum);
      col = mix(col, mix(vec3(1.0), uTint2, 0.35), curtain2 * 0.36 * uPrism);
      col = mix(col, vec3(1.0), ridge1 * 0.28 * uPrism);
      float mDist = length(p - mNorm);
      col = mix(col, mix(vec3(1.0), uTint, 0.24), exp(-mDist * 2.6) * 0.18 * uBiolum);
      return clamp(col, vec3(0.0), vec3(1.0));
    }

    col += uTint * curtain1 * 0.44 * uBiolum;
    col += uTint2 * curtain2 * 0.40 * uPrism;
    col += mix(uTint, vec3(1.0), 0.55) * ridge1 * 0.20 * uPrism;

    // Soft atmospheric corner blooms
    col += uTint * exp(-length(p - vec2(-0.54, 0.30)) * 1.85) * 0.22 * uBiolum;
    col += uTint2 * exp(-length(p - vec2(0.54, -0.26)) * 1.85) * 0.22 * uBiolum;

    // Gentle cursor glow
    float mDist = length(p - mNorm);
    col += mix(uTint, uTint2, 0.4) * exp(-mDist * 2.8) * 0.12 * uBiolum;

    col = col / (vec3(1.0) + col * 0.95);
    return col;
  }

  void main() {
    vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
    vec2 p = (vUv - 0.5) * aspect;
    vec2 mNorm = (uMouse / max(uRes, vec2(1.0)) - 0.5) * aspect;

    vec3 col = uBgColor;
    if (uMode == 1) {
      col = renderOledVoid(vUv, p, mNorm);
    } else if (uMode == 2) {
      col = renderStudioGraphite(vUv, p, mNorm);
    } else if (uMode == 3) {
      col = renderPorcelainSunbeams(vUv, p, mNorm);
    } else if (uMode == 4) {
      col = renderAnimeBackdrop(vUv, p, mNorm);
    } else if (uMode == 5) {
      col = renderLiquidGlassBackdrop(vUv, p, mNorm);
    } else if (uMode == 6) {
      col = renderAuroraBackdrop(vUv, p, mNorm);
    }

    gl_FragColor = vec4(max(vec3(0.0), col), 1.0);
  }
`;

export const BioMembraneBackdrop: React.FC = () => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prefsRef = useRef(useSettingsStore.getState().prefs);

  const prefs = useSettingsStore((s) => s.prefs);
  prefsRef.current = prefs;

  const runtime = resolveActiveThemeRuntime(prefs);
  const active = runtime.backdropMode !== 'none' && prefs.bioMembraneEnabled;

  const drawOnceRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!active) return;

    const glCanvas = glCanvasRef.current;
    if (!glCanvas) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const gl = glCanvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
    });

    let isSoftwareGl = false;
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
        : String(gl.getParameter(gl.RENDERER) ?? '');
      isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(rendererStr);
    }

    const onDemandMode = isSoftwareGl || prefersReduced;

    let program: WebGLProgram | null = null;
    const uniforms: Record<string, WebGLUniformLocation | null> = {};

    if (gl) {
      const compile = (type: number, src: string) => {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
      };
      const vs = compile(gl.VERTEX_SHADER, VS_SOURCE);
      const fs = compile(gl.FRAGMENT_SHADER, FS_SOURCE);
      if (vs && fs) {
        program = gl.createProgram();
        if (program) {
          gl.attachShader(program, vs);
          gl.attachShader(program, fs);
          gl.linkProgram(program);
          gl.useProgram(program);

          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
            gl.STATIC_DRAW,
          );
          const aPos = gl.getAttribLocation(program, 'aPos');
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

          [
            'uRes',
            'uTime',
            'uMouse',
            'uMode',
            'uBiolum',
            'uPrism',
            'uBgColor',
            'uTint',
            'uTint2',
            'uIsLight',
            'uIsCustom',
          ].forEach((k) => {
            uniforms[k] = gl.getUniformLocation(program!, k);
          });
        }
      }
    }

    const pointer = { x: window.innerWidth * 0.52, y: window.innerHeight * 0.36 };
    const smoothMouse = { x: pointer.x, y: pointer.y };
    let shaderTime = 2.4;

    const getDpr = () => (onDemandMode ? 0.55 : Math.min(window.devicePixelRatio || 1, 1.5));

    let rafId = 0;
    let settleTimer = 0;
    let lastNow = performance.now();

    const paintScene = (dt: number) => {
      if (!prefersReduced) {
        shaderTime += dt;
      }

      smoothMouse.x += (pointer.x - smoothMouse.x) * (onDemandMode ? 1 : 0.14);
      smoothMouse.y += (pointer.y - smoothMouse.y) * (onDemandMode ? 1 : 0.14);

      const curPrefs = prefsRef.current;
      const curRuntime = resolveActiveThemeRuntime(curPrefs);
      const [br, bg, bb] = curRuntime.bgRgbNorm;
      const [tr, tg, tb] = curRuntime.primaryRgbNorm;
      const [sr, sg, sb] = curRuntime.secondaryRgbNorm;

      if (gl && program) {
        const dpr = getDpr();
        const glH = glCanvas.height;

        gl.uniform2f(uniforms.uRes, glCanvas.width, glCanvas.height);
        gl.uniform1f(uniforms.uTime, shaderTime);
        gl.uniform2f(uniforms.uMouse, smoothMouse.x * dpr, glH - smoothMouse.y * dpr);
        gl.uniform1i(uniforms.uMode, MODE_IDS[curRuntime.backdropMode] ?? 0);
        gl.uniform1f(uniforms.uBiolum, curPrefs.bioBiolum);
        gl.uniform1f(uniforms.uPrism, curPrefs.bioPrism);
        gl.uniform3f(uniforms.uBgColor, br, bg, bb);
        gl.uniform3f(uniforms.uTint, tr, tg, tb);
        gl.uniform3f(uniforms.uTint2, sr, sg, sb);
        gl.uniform1f(uniforms.uIsLight, curRuntime.isLight ? 1.0 : 0.0);
        gl.uniform1f(uniforms.uIsCustom, curRuntime.isCustom ? 1.0 : 0.0);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };

    const resize = () => {
      const dpr = getDpr();
      glCanvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      glCanvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (gl) gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      if (onDemandMode) {
        paintScene(0.016);
      }
    };
    resize();

    const onPointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    drawOnceRef.current = () => {
      if (onDemandMode) {
        paintScene(0.04);
      }
    };

    if (onDemandMode) {
      paintScene(0.016);
      settleTimer = window.setTimeout(() => paintScene(0.04), 160);
    } else {
      const renderLoop = (now: number) => {
        rafId = requestAnimationFrame(renderLoop);
        if (document.hidden) {
          lastNow = now;
          return;
        }
        const dt = Math.min(0.05, (now - lastNow) / 1000);
        lastNow = now;
        paintScene(dt);
      };
      rafId = requestAnimationFrame(renderLoop);
    }

    return () => {
      drawOnceRef.current = null;
      cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [active]);

  useEffect(() => {
    if (active) {
      drawOnceRef.current?.();
    }
  }, [
    active,
    prefs.theme,
    prefs.activeCustomThemeId,
    prefs.customThemes,
    prefs.accent,
    prefs.bioBiolum,
    prefs.bioPrism,
  ]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="ambient-theme-backdrop"
      data-backdrop-mode={runtime.backdropMode}
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
    >
      <canvas ref={glCanvasRef} className="fixed inset-0 w-screen h-screen block" />
    </div>
  );
};
