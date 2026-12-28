import type { TransitionType } from '../schema/projectSchema';
import { evaluateCubicBezier } from './keyframes';

export interface TransitionPresetMeta {
  id: TransitionType;
  name: string;
  description: string;
}

export const TRANSITION_PRESETS: TransitionPresetMeta[] = [
  {
    id: 'liquid_prism_sweep',
    name: 'Liquid Prism Sweep',
    description: 'Full-bleed refractive chromatic curtain sweeping cleanly across the cut seam.',
  },
  {
    id: 'neural_warp_tunnel',
    name: 'Neural Warp Tunnel',
    description: 'Centered radial warp burst pulling outgoing scene into incoming scene.',
  },
  {
    id: 'aurora_eclipse_bloom',
    name: 'Aurora Eclipse Bloom',
    description: 'Luminous emerald-cyan optical swell masking the cut without dipping to black.',
  },
  {
    id: 'crt_glitch_degauss',
    name: 'CRT Glitch Degauss',
    description: 'Horizontal RGB displacement bands + cathode degauss flash at seam peak.',
  },
  {
    id: 'crt_beam_to_prism',
    name: 'CRT Beam to Prism',
    description: 'Phosphor beam collapse expanding outward into a prismatic light band.',
  },
  {
    id: 'starlight_supernova_iris',
    name: 'Starlight Supernova Iris',
    description: 'Centered glowing iris pulse expanding across full-bleed incoming imagery.',
  },
  {
    id: 'whip_pan_blur',
    name: 'Whip Pan Blur',
    description: 'High-velocity horizontal directional streak bridging consecutive shots.',
  },
];

let outgoingScratchCanvas: HTMLCanvasElement | null = null;
let incomingMaskCanvas: HTMLCanvasElement | null = null;

function getScratchCanvas(
  slot: 'out' | 'mask',
  width: number,
  height: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  let c = slot === 'out' ? outgoingScratchCanvas : incomingMaskCanvas;
  if (!c) {
    c = document.createElement('canvas');
    if (slot === 'out') outgoingScratchCanvas = c;
    else incomingMaskCanvas = c;
  }
  if (c.width !== width || c.height !== height) {
    c.width = width;
    c.height = height;
  }
  return c;
}

function drawCenteredScaled(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  width: number,
  height: number,
  scale: number,
  alpha = 1,
): void {
  if (alpha <= 0.002) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(width * 0.5, height * 0.5);
  ctx.scale(scale, scale);
  ctx.drawImage(source, -width * 0.5, -height * 0.5, width, height);
  ctx.restore();
}

/**
 * Pass 4: Centered Cross-Scene Bridge Transitions.
 * `progress` runs 0 -> 1 over [cutSec - dur/2, cutSec + dur/2].
 * Peak intensity sits strictly at 0.5 (the exact cut seam) so scenes never dip to black.
 */
export function renderTransitionBridge(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  type: TransitionType,
  progress: number,
  incomingCanvas: HTMLCanvasElement,
): void {
  const p = Math.max(0, Math.min(1, progress));
  // Smooth ease-in-out
  const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  // Bell curve peaking at 1.0 on the exact cut seam (p = 0.5)
  const peak = Math.sin(p * Math.PI);

  ctx.save();

  switch (type) {
    case 'liquid_prism_sweep': {
      // Crisp angled glass-prism chromatic slice with soft feathered diagonal edge
      const sweepEase = evaluateCubicBezier(p, 0.72, 0, 0.28, 1);
      const skew = height * 0.22;
      const feather = Math.max(36, width * 0.11);
      const edgeX = sweepEase * (width + skew + feather * 2) - skew * 0.5 - feather;

      const maskCanvas = getScratchCanvas('mask', width, height);
      const mCtx = maskCanvas?.getContext('2d');
      if (maskCanvas && mCtx) {
        mCtx.save();
        mCtx.globalCompositeOperation = 'source-over';
        mCtx.clearRect(0, 0, width, height);
        mCtx.drawImage(incomingCanvas, 0, 0, width, height);
        mCtx.globalCompositeOperation = 'destination-in';
        const maskGrad = mCtx.createLinearGradient(
          edgeX - feather - skew * 0.5,
          0,
          edgeX + feather + skew * 0.5,
          height,
        );
        // Solid incoming on the left of the angled slice, softly feathered to outgoing on the right
        maskGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
        maskGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.96)');
        maskGrad.addColorStop(0.58, 'rgba(255, 255, 255, 0.12)');
        maskGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        mCtx.fillStyle = maskGrad;
        mCtx.fillRect(0, 0, width, height);
        mCtx.restore();
        ctx.drawImage(maskCanvas, 0, 0, width, height);
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(edgeX + skew * 0.5, 0);
        ctx.lineTo(edgeX - skew * 0.5, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(incomingCanvas, 0, 0, width, height);
        ctx.restore();
      }

      // Delicate cyan (#2DD4BF) + pearl + pale lavender (#D5CEE4) diagonal glass sheen
      const sheenW = Math.max(40, width * 0.12 * (0.45 + peak * 0.55));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.translate(edgeX, height * 0.5);
      ctx.rotate(Math.atan2(-skew, height));
      const sheen = ctx.createLinearGradient(-sheenW, 0, sheenW, 0);
      sheen.addColorStop(0, 'rgba(45, 212, 191, 0)');
      sheen.addColorStop(0.32, `rgba(45, 212, 191, ${0.34 * peak})`);
      sheen.addColorStop(0.5, `rgba(245, 243, 255, ${0.42 * peak})`);
      sheen.addColorStop(0.68, `rgba(213, 206, 228, ${0.32 * peak})`);
      sheen.addColorStop(1, 'rgba(213, 206, 228, 0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(-sheenW, -height * 0.85, sheenW * 2, height * 1.7);
      ctx.restore();
      break;
    }

    case 'neural_warp_tunnel': {
      // Dramatic AE optical zoom-punch warp (outgoing accelerates inward, incoming punches down)
      const outEase = evaluateCubicBezier(p, 0.7, 0, 0.84, 0);
      const inEase = evaluateCubicBezier(p, 0.16, 1, 0.3, 1);
      const outScale = 1.0 + outEase * 0.48;
      const inScale = 1.42 - inEase * 0.42;

      const outCanvas = getScratchCanvas('out', width, height);
      const oCtx = outCanvas?.getContext('2d');
      if (outCanvas && oCtx) {
        oCtx.clearRect(0, 0, width, height);
        oCtx.drawImage(ctx.canvas, 0, 0, width, height);
        ctx.fillStyle = '#06070E';
        ctx.fillRect(0, 0, width, height);
        // Subtle radial velocity echoes on outgoing zoom
        drawCenteredScaled(ctx, outCanvas, width, height, outScale * 1.08, (1 - eased) * 0.24 * peak);
        drawCenteredScaled(ctx, outCanvas, width, height, outScale, 1 - eased);
      }
      drawCenteredScaled(ctx, incomingCanvas, width, height, inScale * 1.06, eased * 0.22 * peak);
      drawCenteredScaled(ctx, incomingCanvas, width, height, inScale, eased);

      // Subtle radial cyan/lavender speed sheen at midpoint (no cartoon circle borders!)
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const outerR = Math.hypot(width, height) * 0.54;
      const speedGlow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.04,
        width * 0.5,
        height * 0.5,
        outerR,
      );
      speedGlow.addColorStop(0, `rgba(245, 243, 255, ${0.22 * peak})`);
      speedGlow.addColorStop(0.32, `rgba(213, 206, 228, ${0.12 * peak})`);
      speedGlow.addColorStop(0.68, `rgba(45, 212, 191, ${0.18 * peak})`);
      speedGlow.addColorStop(1, 'rgba(45, 212, 191, 0)');
      ctx.fillStyle = speedGlow;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      break;
    }

    case 'aurora_eclipse_bloom': {
      // Signature AE S_BlurMoCurves + gentle pale-lavender-pearl exposure flash (max alpha <= 0.42)
      const flashBell = Math.pow(peak, 1.35);
      const outScale = 1.0 + eased * 0.1;
      const inScale = 1.12 - eased * 0.12;

      const outCanvas = getScratchCanvas('out', width, height);
      const oCtx = outCanvas?.getContext('2d');
      if (outCanvas && oCtx) {
        oCtx.clearRect(0, 0, width, height);
        oCtx.drawImage(ctx.canvas, 0, 0, width, height);
        drawCenteredScaled(ctx, outCanvas, width, height, outScale, 1);
      }
      drawCenteredScaled(ctx, incomingCanvas, width, height, inScale, eased);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const bloom = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        width * 0.03,
        width * 0.5,
        height * 0.5,
        width * 0.66,
      );
      bloom.addColorStop(0, `rgba(248, 244, 255, ${0.42 * flashBell})`);
      bloom.addColorStop(0.42, `rgba(213, 206, 228, ${0.26 * flashBell})`);
      bloom.addColorStop(0.76, `rgba(166, 204, 224, ${0.11 * flashBell})`);
      bloom.addColorStop(1, 'rgba(166, 204, 224, 0)');
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, width, height);

      // Subtle horizontal optical lens flare whisper across seam
      const hFlare = ctx.createLinearGradient(0, height * 0.4, 0, height * 0.6);
      hFlare.addColorStop(0, 'rgba(245, 243, 255, 0)');
      hFlare.addColorStop(0.5, `rgba(232, 222, 248, ${0.16 * flashBell})`);
      hFlare.addColorStop(1, 'rgba(245, 243, 255, 0)');
      ctx.fillStyle = hFlare;
      ctx.fillRect(0, height * 0.4, width, height * 0.2);
      ctx.restore();
      break;
    }

    case 'crt_glitch_degauss': {
      const slices = 14;
      const sliceH = height / slices;
      for (let i = 0; i < slices; i++) {
        const y = i * sliceH;
        const hash = Math.sin(i * 41.7 + p * 23.1);
        const shift = hash * width * 0.09 * peak;
        const showIncoming = p > 0.5 || (p > 0.25 && hash > 0.35 - (p - 0.25));
        if (showIncoming) {
          ctx.drawImage(incomingCanvas, 0, y, width, sliceH, shift, y, width, sliceH);
        }
        if (Math.abs(hash) > 0.55) {
          ctx.fillStyle = hash > 0 ? `rgba(34, 211, 238, ${0.28 * peak})` : `rgba(245, 158, 11, ${0.32 * peak})`;
          ctx.fillRect(0, y, width, Math.max(2, sliceH * 0.22));
        }
      }
      break;
    }

    case 'crt_beam_to_prism': {
      if (p < 0.5) {
        const collapse = p * 2;
        const barH = Math.max(4, height * (1 - collapse * 0.92));
        ctx.fillStyle = `rgba(245, 158, 11, ${0.4 * collapse})`;
        ctx.fillRect(0, (height - barH) / 2, width, barH);
      } else {
        const expand = (p - 0.5) * 2;
        const openH = Math.max(4, height * expand);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, (height - openH) / 2, width, openH);
        ctx.clip();
        ctx.drawImage(incomingCanvas, 0, 0, width, height);
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'screen';
      const glow = ctx.createLinearGradient(0, height * 0.44, 0, height * 0.56);
      glow.addColorStop(0, 'rgba(34,211,238,0)');
      glow.addColorStop(0.5, `rgba(255,244,214,${0.9 * peak})`);
      glow.addColorStop(1, 'rgba(244,63,94,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, height * 0.42, width, height * 0.16);
      break;
    }

    case 'starlight_supernova_iris': {
      // Sleek radial light-wash zoom snap (zero harsh circular white border stroke!)
      const inEase = evaluateCubicBezier(p, 0.16, 1, 0.3, 1);
      const outScale = 1.0 + eased * 0.08;
      const inScale = 1.22 - inEase * 0.22;
      const maxR = Math.hypot(width, height) * 0.62;
      const irisR = Math.max(16, eased * maxR);

      const outCanvas = getScratchCanvas('out', width, height);
      const oCtx = outCanvas?.getContext('2d');
      if (outCanvas && oCtx) {
        oCtx.clearRect(0, 0, width, height);
        oCtx.drawImage(ctx.canvas, 0, 0, width, height);
        drawCenteredScaled(ctx, outCanvas, width, height, outScale, 1);
      }

      const maskCanvas = getScratchCanvas('mask', width, height);
      const mCtx = maskCanvas?.getContext('2d');
      if (maskCanvas && mCtx) {
        mCtx.save();
        mCtx.globalCompositeOperation = 'source-over';
        mCtx.clearRect(0, 0, width, height);
        drawCenteredScaled(mCtx, incomingCanvas, width, height, inScale, 1);
        mCtx.globalCompositeOperation = 'destination-in';
        const innerFeather = Math.max(1, irisR * 0.58);
        const outerFeather = Math.max(innerFeather + 12, irisR * 1.18);
        const rg = mCtx.createRadialGradient(
          width * 0.5,
          height * 0.5,
          innerFeather,
          width * 0.5,
          height * 0.5,
          outerFeather,
        );
        rg.addColorStop(0, 'rgba(255, 255, 255, 1)');
        rg.addColorStop(0.55, `rgba(255, 255, 255, ${Math.min(1, 0.72 + p * 0.28)})`);
        rg.addColorStop(1, 'rgba(255, 255, 255, 0)');
        mCtx.fillStyle = rg;
        mCtx.fillRect(0, 0, width, height);
        mCtx.restore();
        ctx.drawImage(maskCanvas, 0, 0, width, height);
      } else {
        drawCenteredScaled(ctx, incomingCanvas, width, height, inScale, eased);
      }

      // Soft feathered radial light-wash bloom (no hard ring border!)
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const wash = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.02,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.58,
      );
      wash.addColorStop(0, `rgba(245, 243, 255, ${0.38 * peak})`);
      wash.addColorStop(0.4, `rgba(213, 206, 228, ${0.22 * peak})`);
      wash.addColorStop(0.75, `rgba(45, 212, 191, ${0.09 * peak})`);
      wash.addColorStop(1, 'rgba(45, 212, 191, 0)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      break;
    }

    case 'whip_pan_blur': {
      // Real 5-tap directional velocity ghost smear on crisp cubic-bezier(0.85, 0, 0.15, 1) ease
      const whipEase = evaluateCubicBezier(p, 0.85, 0, 0.15, 1);
      const outX = -whipEase * width;
      const inX = (1 - whipEase) * width;
      const outCanvas = getScratchCanvas('out', width, height);
      const oCtx = outCanvas?.getContext('2d');
      if (outCanvas && oCtx) {
        oCtx.clearRect(0, 0, width, height);
        oCtx.drawImage(ctx.canvas, 0, 0, width, height);
        ctx.fillStyle = '#06070E';
        ctx.fillRect(0, 0, width, height);
      }

      const tapFracs = [-0.085, -0.05, -0.024, 0.024, 0.05];
      const tapWeights = [0.09, 0.14, 0.2, 0.14, 0.09];
      ctx.save();
      if (outCanvas) {
        for (let t = 0; t < tapFracs.length; t++) {
          ctx.globalAlpha = tapWeights[t] * peak;
          ctx.drawImage(outCanvas, outX + tapFracs[t] * width * peak, 0, width, height);
        }
        ctx.globalAlpha = 1;
        ctx.drawImage(outCanvas, outX, 0, width, height);
      }
      for (let t = 0; t < tapFracs.length; t++) {
        ctx.globalAlpha = tapWeights[t] * peak;
        ctx.drawImage(incomingCanvas, inX + tapFracs[t] * width * peak, 0, width, height);
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(incomingCanvas, inX, 0, width, height);
      ctx.restore();

      // Subtle cyan/lavender velocity edge sheen + peak speed highlight along moving seam x = inX
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const veilW = Math.max(56, width * 0.24 * (0.4 + peak * 0.6));
      const streak = ctx.createLinearGradient(inX - veilW, 0, inX + veilW, 0);
      streak.addColorStop(0, 'rgba(45, 212, 191, 0)');
      streak.addColorStop(0.28, `rgba(45, 212, 191, ${0.24 * peak})`);
      streak.addColorStop(0.5, `rgba(245, 243, 255, ${0.42 * peak})`);
      streak.addColorStop(0.72, `rgba(213, 206, 228, ${0.24 * peak})`);
      streak.addColorStop(1, 'rgba(213, 206, 228, 0)');
      ctx.fillStyle = streak;
      ctx.fillRect(inX - veilW, 0, veilW * 2, height);
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}
