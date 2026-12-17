import type { TransitionType } from '../schema/projectSchema';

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
      const wipeX = eased * width;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, wipeX, height);
      ctx.clip();
      ctx.drawImage(incomingCanvas, 0, 0, width, height);
      ctx.restore();

      // Refractive chromatic prism band along the moving edge
      const bandW = Math.max(24, width * 0.14 * (0.4 + peak * 0.6));
      const grad = ctx.createLinearGradient(wipeX - bandW, 0, wipeX + bandW, 0);
      grad.addColorStop(0, 'rgba(34, 211, 238, 0)');
      grad.addColorStop(0.35, `rgba(56, 189, 248, ${0.55 * peak})`);
      grad.addColorStop(0.5, `rgba(255, 255, 255, ${0.88 * peak})`);
      grad.addColorStop(0.68, `rgba(244, 63, 94, ${0.52 * peak})`);
      grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = grad;
      ctx.fillRect(wipeX - bandW, 0, bandW * 2, height);
      break;
    }

    case 'neural_warp_tunnel': {
      ctx.globalAlpha = eased;
      const scale = 1 + peak * 0.14;
      ctx.translate(width / 2, height / 2);
      ctx.scale(scale, scale);
      ctx.translate(-width / 2, -height / 2);
      ctx.drawImage(incomingCanvas, 0, 0, width, height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 4; i++) {
        const radius = ((p * 1.4 + i * 0.22) % 1.2) * Math.hypot(width, height) * 0.55;
        ctx.strokeStyle = `rgba(96, 165, 250, ${0.42 * peak})`;
        ctx.lineWidth = 3 + i * 2;
        ctx.beginPath();
        ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case 'aurora_eclipse_bloom': {
      ctx.globalAlpha = eased;
      ctx.drawImage(incomingCanvas, 0, 0, width, height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'screen';
      const bloom = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        width * 0.04,
        width * 0.5,
        height * 0.5,
        width * 0.68,
      );
      bloom.addColorStop(0, `rgba(220, 255, 245, ${0.72 * peak})`);
      bloom.addColorStop(0.45, `rgba(52, 211, 153, ${0.45 * peak})`);
      bloom.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, width, height);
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
      const maxR = Math.hypot(width, height) * 0.55;
      ctx.save();
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, Math.max(1, eased * maxR), 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(incomingCanvas, 0, 0, width, height);
      ctx.restore();

      ctx.globalCompositeOperation = 'screen';
      ctx.strokeStyle = `rgba(224, 242, 254, ${0.85 * peak})`;
      ctx.lineWidth = 10 * peak + 2;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, Math.max(1, eased * maxR), 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'whip_pan_blur': {
      const offset = (1 - eased) * width;
      // Subtle horizontal motion-blur trailing echoes across the moving seam
      ctx.save();
      ctx.globalAlpha = 0.22 * peak;
      ctx.drawImage(incomingCanvas, offset - width * 0.035 * peak, 0, width, height);
      ctx.globalAlpha = 0.14 * peak;
      ctx.drawImage(incomingCanvas, offset - width * 0.07 * peak, 0, width, height);
      ctx.restore();

      ctx.drawImage(incomingCanvas, offset, 0, width, height);

      // Feathered optical light veil tracking directly along the cut seam x = offset
      ctx.globalCompositeOperation = 'screen';
      const veilW = Math.max(48, width * 0.22 * (0.45 + peak * 0.55));
      const streak = ctx.createLinearGradient(offset - veilW, 0, offset + veilW, 0);
      streak.addColorStop(0, 'rgba(34,211,238,0)');
      streak.addColorStop(0.32, `rgba(56,189,248,${0.32 * peak})`);
      streak.addColorStop(0.5, `rgba(224,242,254,${0.72 * peak})`);
      streak.addColorStop(0.68, `rgba(99,102,241,${0.28 * peak})`);
      streak.addColorStop(1, 'rgba(34,211,238,0)');
      ctx.fillStyle = streak;
      ctx.fillRect(offset - veilW, 0, veilW * 2, height);
      break;
    }
  }

  ctx.restore();
}
