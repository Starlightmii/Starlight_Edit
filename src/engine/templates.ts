import type { AspectRatioKey } from '../schema/projectSchema';
import { SAFE_ZONE_INSETS } from '../schema/projectSchema';
import { clamp, evaluateEasing } from './keyframes';
import {
  layoutBroadcastCaptionLines,
  resolveActiveCaptionWordIndex,
} from '../utils/captionSync';
import { renderCinemaShowcaseScene } from './cinemaScenes';

export interface MotionTemplateMeta {
  id: string;
  name: string;
  category: 'Typography' | 'Glass & UI' | 'Data & 3D' | 'Audio & Captions';
  description: string;
  defaultProps: Record<string, unknown>;
}

export const MOTION_TEMPLATES: MotionTemplateMeta[] = [
  {
    id: 'kinetic_headline_slam',
    name: 'Kinetic Headline Slam',
    category: 'Typography',
    description: 'Cinema keynote typography with timed spring reveal and specular light sweep.',
    defaultProps: {
      eyebrow: 'STAREDIT STUDIO · REAL-TIME GPU NLE',
      line1: 'StarEdit Studio.',
      line2: 'Create at Light Speed.',
      subtitle: '',
      slamAtSec: 1.4,
      accentColor: '#38BDF8',
    },
  },
  {
    id: 'beam_glass_bento',
    name: 'Beam Liquid-Glass Bento',
    category: 'Glass & UI',
    description: 'Safe-zone-locked frosted glass cards with subtle specular top-edge illumination.',
    defaultProps: {
      title: 'Unified GPU RenderGraph',
      subtitle: 'Declarative .staredit.json synced across human UI and MCP agents',
      cards: [
        { label: 'Preview Scrub', value: '60+ FPS', detail: 'Seconds-first deterministic timing' },
        { label: 'Export Engine', value: '< 45s', detail: 'NVENC / VAAPI hardware pipeline' },
        { label: 'MCP Surface', value: '44 Tools', detail: 'Schema-guarded visual self-QA' },
      ],
      accentColor: '#38BDF8',
    },
  },
  {
    id: 'knowledge_graph_3d',
    name: '3D Knowledge Graph',
    category: 'Data & 3D',
    description: 'Perspective-projected rotating 3D node graph with glowing synaptic links.',
    defaultProps: {
      title: 'Persistent Episodic Memory',
      subtitle: 'BLAKE3 frame cache · Semantic scene graph · Zero silent gaps',
      nodeCount: 26,
      accentColor: '#60A5FA',
    },
  },
  {
    id: 'bioluminescent_dreamer',
    name: 'Bioluminescent Constellation',
    category: 'Data & 3D',
    description: 'Orbital starlight constellation with breathing radial harmonics and clean typography.',
    defaultProps: {
      title: 'Dream-State Consolidation',
      caption: 'Every keyframe is a pure function of (timeSec, fps)',
      accentColor: '#34D399',
    },
  },
  {
    id: 'crt_code_terminal',
    name: 'CRT Code Terminal',
    category: 'Glass & UI',
    description: 'Typewriter-revealed phosphor terminal executing live MCP commands.',
    defaultProps: {
      title: 'staredit-mcp --streamable-http :3000/mcp',
      lines: [
        '$ timeline_validate({ autoFixGaps: true })',
        '-> 7 visual scenes verified · 0 silent gaps · safe-zones OK',
        '$ render_contact_sheet({ cols: 3, rows: 3 })',
        '-> 9 QA frames captured · ready for hardware export',
      ],
      accentColor: '#F59E0B',
    },
  },
  {
    id: 'voice_studio_ribbon',
    name: 'Voice Studio + Captions',
    category: 'Audio & Captions',
    description: 'Real-time oscilloscope ribbon, spectrum bars, and word-highlight captions.',
    defaultProps: {
      speaker: 'STAREDIT AUDIO MASTER · -14 LUFS',
      words: ['REAL-TIME', 'BEAT-SYNCED', 'SIDECHAIN', 'AUDIO', 'STUDIO', 'PIPELINE'],
      accentColor: '#F43F5E',
    },
  },
  {
    id: 'kpi_metric_cards',
    name: 'KPI Architecture Cards',
    category: 'Glass & UI',
    description: 'Sculptural obsidian glass benchmark monoliths with crisp tabular numerals.',
    defaultProps: {
      headline: 'Engineered for Speed',
      subheadline: 'Real-time GPU compositing · Sidechain audio · Local AI MCP control',
      metrics: [
        { label: 'Live Monitor', value: '60 FPS', delta: 'WebGPU / WebGL2' },
        { label: 'RenderGraph', value: '5-Pass', delta: '3D + Shaders + LUT' },
        { label: 'AI Agent MCP', value: '44 Tools', delta: 'Live JSON Sync' },
        { label: 'Audio Master', value: '-14 LUFS', delta: 'Auto Sidechain' },
      ],
      accentColor: '#38BDF8',
    },
  },
  {
    id: 'capcut_captions',
    name: 'CapCut Word Captions',
    category: 'Audio & Captions',
    description: 'Safe-zone locked lower-third subtitle bar with live per-word highlight.',
    defaultProps: {
      captionText: 'Welcome to StarEdit Studio GPU Engine',
      accentColor: '#38BDF8',
      fontSize: 54,
      positionY: 0.84,
    },
  },
  {
    id: 'studio_ui_walkthrough',
    name: 'App UI Showcase Walkthrough',
    category: 'Glass & UI',
    description: 'Cinema keynote showcase of StarEdit workspace, pro timeline tools, Liquid Glass themes, and 5-pass GPU architecture.',
    defaultProps: {
      mode: 'workspace_tour',
      eyebrow: '01 · STUDIO WORKSPACE',
      title: 'Import, Preview, and Refine Live',
      accentColor: '#38BDF8',
    },
  },
  {
    id: 'voice_dialog_subtitle',
    name: 'Voice Dialog Lower-Third',
    category: 'Audio & Captions',
    description: 'Broadcast voiceover subtitle strip with minimal voice meter and word-by-word highlight.',
    defaultProps: {
      speaker: 'ALEX',
      text: 'Welcome to StarEdit Studio — your real-time GPU video editor.',
      accentColor: '#38BDF8',
    },
  },
  {
    id: 'editorial_chapter_rail',
    name: 'Editorial Chapter Rail',
    category: 'Typography',
    description: 'Minimal unboxed top-edge chapter index and hairline playback progress bar.',
    defaultProps: {
      chapterLabel: '01 / 07 · MEET STAREDIT STUDIO',
      rightLabel: 'JADE HORIZON · ORIGINAL SCORE',
      chapterStartRatio: 0,
      chapterEndRatio: 0.126,
      accentColor: '#38BDF8',
    },
  },
];

export const MOTION_TEMPLATE_MAP = new Map(MOTION_TEMPLATES.map((t) => [t.id, t]));

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Refined Obsidian Liquid-Glass surface inspired by Apple Keynote & ColorOS 17.
 * Clean depth shadow, vertical obsidian sheen, crisp 1px specular top-lit hairline,
 * and restrained active accent rim (zero garish neon-pinwheel borders).
 */
function drawStudioGlassCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  scale: number,
  options: {
    accent?: string;
    active?: boolean;
    fillTop?: string;
    fillBottom?: string;
  } = {},
): void {
  const {
    accent = '#E5A952',
    active = false,
    fillTop = active ? 'rgba(20, 21, 26, 0.92)' : 'rgba(13, 14, 18, 0.88)',
    fillBottom = active ? 'rgba(10, 11, 14, 0.96)' : 'rgba(8, 9, 12, 0.94)',
  } = options;

  ctx.save();
  // Soft ambient grounding shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
  ctx.shadowBlur = (active ? 34 : 24) * scale;
  ctx.shadowOffsetY = (active ? 16 : 10) * scale;

  drawRoundedRect(ctx, x, y, w, h, r);
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, fillTop);
  bg.addColorStop(1, fillBottom);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  // Subtle inner top specular reflection strip
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.clip();
  const topSheen = ctx.createLinearGradient(x, y, x, y + Math.min(h * 0.35, 80 * scale));
  topSheen.addColorStop(0, active ? `${accent}22` : 'rgba(255, 255, 255, 0.065)');
  topSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topSheen;
  ctx.fillRect(x, y, w, Math.min(h * 0.35, 80 * scale));

  // Specular highlight hairline along top rim
  const rimGrad = ctx.createLinearGradient(x, y, x + w, y);
  rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.02)');
  rimGrad.addColorStop(0.5, active ? `${accent}CC` : 'rgba(255, 255, 255, 0.28)');
  rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(x + r * 0.5, y, w - r, Math.max(1, 1.4 * scale));
  ctx.restore();

  // Crisp outer 1px hairline border
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  const borderGrad = ctx.createLinearGradient(x, y, x, y + h);
  if (active) {
    borderGrad.addColorStop(0, `${accent}AA`);
    borderGrad.addColorStop(0.5, `${accent}44`);
    borderGrad.addColorStop(1, 'rgba(255, 255, 255, 0.08)');
  } else {
    borderGrad.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    borderGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.07)');
    borderGrad.addColorStop(1, 'rgba(255, 255, 255, 0.04)');
  }
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = (active ? 1.6 : 1.1) * scale;
  ctx.stroke();
  ctx.restore();
}

/**
 * Clean clip-level entrance/exit envelope so outgoing & incoming motion graphics
 * NEVER double-expose ghost text across transition cuts.
 */
function computeClipEnvelope(localTimeSec: number, durationSec: number, fadeIn = 0.28, fadeOut = 0.24): number {
  const inEnv = evaluateEasing(clamp(localTimeSec / Math.max(0.05, fadeIn), 0, 1), 'expo_out');
  const outEnv = evaluateEasing(clamp((durationSec - localTimeSec) / Math.max(0.05, fadeOut), 0, 1), 'cubic_in_out');
  return Math.min(inEnv, outEnv);
}

/**
 * Draws a broadcast-grade 360-degree chroma spectrum color wheel (DaVinci Resolve / Apple Color style).
 */
function drawBroadcastColorWheel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  dotAngle: number,
  dotDist: number,
  label: string,
  accent: string,
  scale: number,
): void {
  // 360-degree smooth chromatic ring built from 36 crisp arc segments
  const segs = 36;
  const ringThickness = Math.max(5, radius * 0.2);
  ctx.save();
  ctx.lineWidth = ringThickness;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1.15) / segs) * Math.PI * 2;
    const hue = (i / segs) * 360;
    ctx.strokeStyle = `hsla(${hue}, 82%, 58%, 0.85)`;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - ringThickness * 0.5, a0, a1);
    ctx.stroke();
  }

  // Dark calibrated interior well
  const innerR = radius - ringThickness - 2 * scale;
  const well = ctx.createRadialGradient(cx, cy, 0, cx, cy, innerR);
  well.addColorStop(0, 'rgba(22, 30, 46, 0.94)');
  well.addColorStop(1, 'rgba(9, 13, 22, 0.98)');
  ctx.fillStyle = well;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fill();

  // Calibrated crosshairs inside wheel
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1 * scale;
  ctx.beginPath();
  ctx.moveTo(cx - innerR * 0.78, cy);
  ctx.lineTo(cx + innerR * 0.78, cy);
  ctx.moveTo(cx, cy - innerR * 0.78);
  ctx.lineTo(cx, cy + innerR * 0.78);
  ctx.stroke();

  // Active balance puck + vector line from center
  const dx = cx + Math.cos(dotAngle) * innerR * dotDist;
  const dy = cy + Math.sin(dotAngle) * innerR * dotDist;
  ctx.strokeStyle = `${accent}AA`;
  ctx.lineWidth = 1.6 * scale;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(dx, dy);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = accent;
  ctx.shadowBlur = 10 * scale;
  ctx.beginPath();
  ctx.arc(dx, dy, 5.5 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = accent;
  ctx.lineWidth = 2 * scale;
  ctx.beginPath();
  ctx.arc(dx, dy, 8.5 * scale, 0, Math.PI * 2);
  ctx.stroke();

  // Clean tabular label + live numeric balance readout below wheel
  const offsetVal = Math.cos(dotAngle) * dotDist * 0.25;
  const valStr = `${offsetVal >= 0 ? '+' : ''}${offsetVal.toFixed(2)}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `700 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#E2E8F0';
  ctx.fillText(label, cx, cy + radius + 8 * scale);

  ctx.font = `600 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = accent;
  ctx.fillText(valStr, cx, cy + radius + 25 * scale);
  ctx.restore();
}

/**
 * Draws a crisp, tactile studio pointer cursor with optional optical click ripple.
 */
function drawStudioCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  clickProgress: number,
  accent: string,
): void {
  ctx.save();
  if (clickProgress > 0 && clickProgress < 1) {
    const rippleR = (6 + clickProgress * 26) * scale;
    ctx.strokeStyle = accent;
    ctx.globalAlpha = (1 - clickProgress) * 0.85;
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.arc(x, y, rippleR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.globalAlpha = (1 - clickProgress) * 0.22;
    ctx.beginPath();
    ctx.arc(x, y, rippleR * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 10 * scale;
  ctx.shadowOffsetY = 3 * scale;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 22 * scale);
  ctx.lineTo(5.8 * scale, 16.8 * scale);
  ctx.lineTo(10.5 * scale, 25.5 * scale);
  ctx.lineTo(14.2 * scale, 23.6 * scale);
  ctx.lineTo(9.5 * scale, 15.2 * scale);
  ctx.lineTo(17.2 * scale, 15.2 * scale);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = '#090D16';
  ctx.lineWidth = 1.6 * scale;
  ctx.stroke();
  ctx.restore();
}

export interface TemplateRenderContext {
  width: number;
  height: number;
  aspect: AspectRatioKey;
  localTimeSec: number;
  durationSec: number;
  beatPulse: number;
  bassEnergy: number;
}

export function renderMotionTemplate(
  ctx: CanvasRenderingContext2D,
  templateId: string,
  props: Record<string, unknown>,
  rc: TemplateRenderContext,
): void {
  const { width, height, aspect, localTimeSec, durationSec, beatPulse, bassEnergy } = rc;
  const safe = SAFE_ZONE_INSETS[aspect];
  const sx = width * safe.left;
  const sy = height * safe.top;
  const sw = width * (1 - safe.left - safe.right);
  const sh = height * (1 - safe.top - safe.bottom);
  const scale = Math.min(width / 1920, height / 1080);
  const accent = typeof props.accentColor === 'string' ? props.accentColor : '#38BDF8';

  ctx.save();

  switch (templateId) {
    case 'editorial_chapter_rail': {
      const chapterLabel = String(props.chapterLabel ?? '01 · Meet StarEdit Studio');
      const rightLabel = String(props.rightLabel ?? 'Jade Horizon · Original Score');
      const startRatio = clamp(Number(props.chapterStartRatio ?? 0), 0, 1);
      const endRatio = clamp(Number(props.chapterEndRatio ?? 1), startRatio, 1);
      const clipProg = clamp(localTimeSec / Math.max(0.1, durationSec), 0, 1);
      const globalRatio = startRatio + (endRatio - startRatio) * clipProg;
      const env = computeClipEnvelope(localTimeSec, durationSec, 0.24, 0.2);

      ctx.save();
      ctx.globalAlpha = 0.92 * env;
      const railY = height * 0.044;
      const leftX = sx + 8 * scale;
      const rightX = sx + sw - 8 * scale;
      const railW = rightX - leftX;

      // Measured top cinema vignette so the film-slate rail reads effortlessly on bright or dark frames
      const topScrim = ctx.createLinearGradient(0, 0, 0, height * 0.11);
      topScrim.addColorStop(0, 'rgba(6, 7, 9, 0.72)');
      topScrim.addColorStop(1, 'rgba(6, 7, 9, 0)');
      ctx.fillStyle = topScrim;
      ctx.fillRect(0, 0, width, height * 0.11);

      // Left chapter indicator: crisp 12px thin accent tick + calm editorial typography
      ctx.fillStyle = accent;
      ctx.fillRect(leftX, railY - 5.5 * scale, 2.4 * scale, 11 * scale);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.round(14.5 * scale)}px "DM Sans", "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(chapterLabel, leftX + 12 * scale, railY);

      // Right quiet editorial score/chapter metadata
      ctx.textAlign = 'right';
      ctx.font = `500 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(232, 228, 220, 0.84)';
      ctx.fillText(rightLabel, rightX, railY);

      // Ultra-refined architectural film progress hairline with subtle leading pip
      const barY = railY + 16 * scale;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(leftX, barY, railW, 2 * scale);

      const progW = Math.max(2 * scale, railW * globalRatio);
      ctx.fillStyle = accent;
      ctx.fillRect(leftX, barY, progW, 2.2 * scale);

      ctx.save();
      ctx.beginPath();
      ctx.arc(leftX + progW, barY + 1.1 * scale, 3 * scale, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = accent;
      ctx.shadowBlur = 7 * scale;
      ctx.fill();
      ctx.restore();

      // Subtle precision chapter division ticks
      const chapterNotches = [0.126, 0.267, 0.424, 0.596, 0.741, 0.88];
      for (const n of chapterNotches) {
        const nx = leftX + railW * n;
        ctx.fillStyle = n <= globalRatio ? 'rgba(8, 9, 12, 0.85)' : 'rgba(255, 255, 255, 0.34)';
        ctx.fillRect(nx, barY - 2 * scale, 1.2 * scale, 6 * scale);
      }

      ctx.restore();
      break;
    }

    case 'kinetic_headline_slam': {
      const eyebrow = String(props.eyebrow ?? 'StarEdit Studio · Real-Time Cinema NLE');
      const line1 = String(props.line1 ?? 'StarEdit Studio.');
      const line2 = String(props.line2 ?? 'Create at Light Speed.');
      const subtitle = typeof props.subtitle === 'string' ? props.subtitle : '';
      const slamAtSec = Number(props.slamAtSec ?? 1.35);
      const layoutMode = String(props.layout ?? 'cinema_center');
      const isLeftEditorial = layoutMode === 'editorial_left' && aspect !== '9:16' && aspect !== '1:1';

      const env = computeClipEnvelope(localTimeSec, durationSec, 0.36, 0.32);
      const enter1 = evaluateEasing(clamp(localTimeSec / 0.62, 0, 1), 'expo_out');
      const slamProgress = clamp((localTimeSec - slamAtSec) / 0.52, 0, 1);
      const enter2 = localTimeSec >= slamAtSec ? evaluateEasing(slamProgress, 'expo_out') : 0;

      // Measured editorial directional scrim: preserves photography brilliance while guaranteeing >14:1 text legibility
      if (isLeftEditorial) {
        const leftScrim = ctx.createLinearGradient(0, 0, width * 0.68, 0);
        leftScrim.addColorStop(0, `rgba(6, 7, 9, ${0.88 * env})`);
        leftScrim.addColorStop(0.62, `rgba(6, 7, 9, ${0.6 * env})`);
        leftScrim.addColorStop(1, 'rgba(6, 7, 9, 0)');
        ctx.fillStyle = leftScrim;
        ctx.fillRect(0, 0, width, height);

        const halo = ctx.createRadialGradient(
          sx + sw * 0.18,
          sy + sh * 0.44,
          sw * 0.02,
          sx + sw * 0.18,
          sy + sh * 0.44,
          sw * 0.34,
        );
        halo.addColorStop(0, `${accent}1A`);
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, width, height);
      } else {
        const centerScrim = ctx.createRadialGradient(
          width * 0.5,
          height * 0.45,
          sw * 0.04,
          width * 0.5,
          height * 0.45,
          sw * 0.62,
        );
        centerScrim.addColorStop(0, `rgba(6, 7, 9, ${0.76 * env})`);
        centerScrim.addColorStop(0.55, `rgba(6, 7, 9, ${0.46 * env})`);
        centerScrim.addColorStop(1, 'rgba(6, 7, 9, 0.08)');
        ctx.fillStyle = centerScrim;
        ctx.fillRect(0, 0, width, height);

        const corona = ctx.createRadialGradient(
          width * 0.5,
          sy + sh * 0.44,
          sw * 0.02,
          width * 0.5,
          sy + sh * 0.44,
          sw * 0.36,
        );
        corona.addColorStop(0, `${accent}22`);
        corona.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = corona;
        ctx.fillRect(0, 0, width, height);
      }

      // Ultra-minimal Leica optical viewfinder corner brackets (whisper-quiet 12% opacity)
      ctx.save();
      ctx.strokeStyle = `rgba(245, 243, 239, ${0.14 * env})`;
      ctx.lineWidth = 1.1 * scale;
      const tk = 14 * scale;
      const gx0 = sx + 8 * scale;
      const gx1 = sx + sw - 8 * scale;
      const gy0 = sy + sh * 0.1;
      const gy1 = sy + sh * 0.82;
      ctx.beginPath();
      ctx.moveTo(gx0, gy0 + tk); ctx.lineTo(gx0, gy0); ctx.lineTo(gx0 + tk, gy0);
      ctx.moveTo(gx1 - tk, gy0); ctx.lineTo(gx1, gy0); ctx.lineTo(gx1, gy0 + tk);
      ctx.moveTo(gx0, gy1 - tk); ctx.lineTo(gx0, gy1); ctx.lineTo(gx0 + tk, gy1);
      ctx.moveTo(gx1 - tk, gy1); ctx.lineTo(gx1, gy1); ctx.lineTo(gx1, gy1 - tk);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      const anchorX = isLeftEditorial ? sx + 22 * scale : width * 0.5;
      const maxTextW = isLeftEditorial ? sw * 0.52 : sw * 0.86;
      ctx.textAlign = isLeftEditorial ? 'left' : 'center';
      ctx.textBaseline = 'middle';

      // Refined champagne architectural accent rule + editorial kicker
      const eyeY = sy + sh * (isLeftEditorial ? 0.25 : 0.265);
      ctx.globalAlpha = enter1 * env * 0.94;
      if (isLeftEditorial) {
        const ruleW = 38 * scale * enter1;
        ctx.fillStyle = accent;
        ctx.fillRect(anchorX, eyeY - 1 * scale, ruleW, 2 * scale);
        ctx.font = `600 ${Math.round(16.5 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = '#ECE9E2';
        ctx.fillText(eyebrow, anchorX + ruleW + 14 * scale, eyeY, maxTextW - ruleW - 14 * scale);
      } else {
        ctx.font = `600 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
        const eyeW = ctx.measureText(eyebrow).width;
        ctx.fillStyle = accent;
        ctx.fillText(eyebrow, anchorX, eyeY, maxTextW);
        const hairW = 38 * scale * enter1;
        const hairGap = 18 * scale;
        ctx.strokeStyle = `${accent}66`;
        ctx.lineWidth = 1.2 * scale;
        ctx.beginPath();
        ctx.moveTo(anchorX - eyeW * 0.5 - hairGap - hairW, eyeY);
        ctx.lineTo(anchorX - eyeW * 0.5 - hairGap, eyeY);
        ctx.moveTo(anchorX + eyeW * 0.5 + hairGap, eyeY);
        ctx.lineTo(anchorX + eyeW * 0.5 + hairGap + hairW, eyeY);
        ctx.stroke();
      }

      // Line 1: True editorial baseline mask-reveal (glides smoothly out of a razor-sharp horizontal clip)
      const h1Px = Math.round((isLeftEditorial ? 92 : 102) * scale);
      const y1 = sy + sh * (isLeftEditorial ? 0.39 : 0.415);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y1 - h1Px * 0.72, width, h1Px * 1.44);
      ctx.clip();
      ctx.globalAlpha = clamp(enter1 * 1.15, 0, 1) * env;
      const revealOffset1 = (1 - enter1) * (h1Px * 0.92);
      ctx.font = `800 ${h1Px}px "Plus Jakarta Sans", sans-serif`;
      const tGrad = ctx.createLinearGradient(0, y1 - h1Px * 0.5, 0, y1 + h1Px * 0.5);
      tGrad.addColorStop(0, '#FFFFFF');
      tGrad.addColorStop(0.75, '#F5F3EF');
      tGrad.addColorStop(1, '#CFCBC4');
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 18 * scale;
      ctx.shadowOffsetY = 6 * scale;
      ctx.fillStyle = tGrad;
      ctx.fillText(line1, anchorX, y1 + revealOffset1, maxTextW);

      // Restrained metallic specular sheen passing once across line1 glyphs after reveal
      if (localTimeSec > 0.55 && localTimeSec < 2.05) {
        const glintT = (localTimeSec - 0.55) / 1.5;
        const gx = (isLeftEditorial ? anchorX - sw * 0.08 : width * 0.2) + glintT * (isLeftEditorial ? sw * 0.62 : sw * 0.6);
        const glint = ctx.createLinearGradient(gx - 90 * scale, 0, gx + 90 * scale, 0);
        glint.addColorStop(0, 'rgba(255, 255, 255, 0)');
        glint.addColorStop(0.5, 'rgba(255, 252, 240, 0.42)');
        glint.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = glint;
        ctx.fillText(line1, anchorX, y1 + revealOffset1, maxTextW);
      }
      ctx.restore();

      // Line 2: Beat-locked accent reveal with restrained anamorphic optical streak (no pre-slam ghost clip)
      const h2Px = Math.round((isLeftEditorial ? 64 : 78) * scale);
      const y2 = sy + sh * (isLeftEditorial ? 0.535 : 0.565);
      if (localTimeSec >= slamAtSec) {
        const sinceSlam = Math.max(0, localTimeSec - slamAtSec);
        if (sinceSlam < 1.1) {
          const flareEnv = Math.sin(clamp(sinceSlam / 1.1, 0, 1) * Math.PI);
          const flareW = (isLeftEditorial ? sw * 0.48 : sw * 0.62) * (0.6 + sinceSlam * 0.45);
          const flareOriginX = isLeftEditorial ? anchorX + flareW * 0.38 : width * 0.5;
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          const flGrad = ctx.createLinearGradient(
            flareOriginX - flareW * 0.5,
            y2,
            flareOriginX + flareW * 0.5,
            y2,
          );
          flGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
          flGrad.addColorStop(0.35, `${accent}77`);
          flGrad.addColorStop(0.5, `rgba(255, 250, 240, ${0.88 * flareEnv})`);
          flGrad.addColorStop(0.65, `${accent}77`);
          flGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = flGrad;
          ctx.fillRect(flareOriginX - flareW * 0.5, y2 - 1.5 * scale, flareW, 3.0 * scale);
          ctx.restore();
        }

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, y2 - h2Px * 0.72, width, h2Px * 1.44);
        ctx.clip();
        ctx.globalAlpha = clamp(sinceSlam / 0.22, 0, 1) * env;
        const revealOffset2 = (1 - enter2) * (h2Px * 0.72);
        ctx.font = `700 ${h2Px}px "Plus Jakarta Sans", sans-serif`;
        const l2Grad = ctx.createLinearGradient(
          isLeftEditorial ? anchorX : width * 0.25,
          y2,
          isLeftEditorial ? anchorX + maxTextW : width * 0.75,
          y2,
        );
        l2Grad.addColorStop(0, '#FFF8EB');
        l2Grad.addColorStop(0.5, accent);
        l2Grad.addColorStop(1, '#F3D19C');
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 14 * scale;
        ctx.fillStyle = l2Grad;
        ctx.fillText(line2, anchorX, y2 + revealOffset2, maxTextW);
        ctx.restore();
      } else {
        // Tapered optical anticipation shimmer confined to the final 0.65s lead-up before slam beat
        const anticipationWindow = 0.65;
        const anticipationStart = Math.max(0.45, slamAtSec - anticipationWindow);
        if (localTimeSec >= anticipationStart) {
          const preT = clamp((localTimeSec - anticipationStart) / Math.max(0.15, slamAtSec - anticipationStart), 0, 1);
          const preAlpha = evaluateEasing(preT, 'cubic_in_out') * env * 0.85;
          const beamW = (isLeftEditorial ? sw * 0.22 : sw * 0.26) * (0.35 + 0.65 * preT);
          const beamX = isLeftEditorial ? anchorX : anchorX - beamW * 0.5;
          ctx.save();
          ctx.globalAlpha = preAlpha;
          const beamGrad = ctx.createLinearGradient(beamX, y2, beamX + beamW, y2);
          beamGrad.addColorStop(0, isLeftEditorial ? accent : 'rgba(255, 255, 255, 0)');
          beamGrad.addColorStop(isLeftEditorial ? 0.55 : 0.5, '#FFF5DF');
          beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = beamGrad;
          ctx.fillRect(beamX, y2 - 1 * scale, beamW, 1.8 * scale);
          ctx.restore();
        }
      }

      // Quiet, confident 1-line editorial descriptor (zero neon equalizer clutter)
      if (subtitle) {
        const subEnter = evaluateEasing(clamp((localTimeSec - 0.45) / 0.55, 0, 1), 'expo_out');
        ctx.save();
        ctx.globalAlpha = subEnter * env * 0.96;
        ctx.font = `500 ${Math.round((isLeftEditorial ? 23.5 : 25) * scale)}px "DM Sans", sans-serif`;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
        ctx.shadowBlur = 16 * scale;
        ctx.shadowOffsetY = 2 * scale;
        ctx.fillStyle = '#F5F3EF';
        ctx.fillText(subtitle, anchorX, sy + sh * (isLeftEditorial ? 0.665 : 0.695), maxTextW);
        if (!isLeftEditorial) {
          const codaW = 140 * scale * subEnter;
          const codaGrad = ctx.createLinearGradient(anchorX - codaW * 0.5, 0, anchorX + codaW * 0.5, 0);
          codaGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
          codaGrad.addColorStop(0.5, `${accent}B0`);
          codaGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = codaGrad;
          ctx.fillRect(anchorX - codaW * 0.5, sy + sh * 0.745, codaW, 1.8 * scale);
        }
        ctx.restore();
      }
      ctx.restore();
      break;
    }

    case 'beam_glass_bento': {
      const title = String(props.title ?? 'Unified GPU RenderGraph');
      const subtitle = String(props.subtitle ?? 'Declarative .staredit.json synced across human UI and MCP agents');
      const cards = Array.isArray(props.cards)
        ? (props.cards as Array<{ label: string; value: string; detail: string }>)
        : [];
      const env = computeClipEnvelope(localTimeSec, durationSec);
      const enter = evaluateEasing(clamp(localTimeSec / 0.45, 0, 1), 'expo_out');

      ctx.globalAlpha = enter * env;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${Math.round(56 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(title, sx, sy + sh * 0.08 + (1 - enter) * 18 * scale, sw);

      ctx.font = `400 ${Math.round(26 * scale)}px "DM Sans", sans-serif`;
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(subtitle, sx, sy + sh * 0.19, sw);

      const cols = aspect === '9:16' ? 1 : Math.max(1, Math.min(3, cards.length));
      const gap = 28 * scale;
      const gridTop = sy + sh * 0.34;
      const cardW = (sw - gap * (cols - 1)) / cols;
      const cardH = aspect === '9:16' ? (sh * 0.52 - gap * (cards.length - 1)) / Math.max(1, cards.length) : sh * 0.46;

      cards.slice(0, 3).forEach((card, idx) => {
        const cardDelay = idx * 0.1;
        const cEnter = evaluateEasing(clamp((localTimeSec - cardDelay) / 0.4, 0, 1), 'expo_out');
        const cx = aspect === '9:16' ? sx : sx + idx * (cardW + gap);
        const cy = (aspect === '9:16' ? gridTop + idx * (cardH + gap) : gridTop) + (1 - cEnter) * 20 * scale;

        ctx.globalAlpha = cEnter * env;
        drawStudioGlassCard(ctx, cx, cy, cardW, cardH, 20 * scale, scale, { accent, active: idx === 0 });

        const pad = 34 * scale;
        ctx.font = `500 ${Math.round(22 * scale)}px "DM Sans", sans-serif`;
        ctx.fillStyle = '#94A3B8';
        ctx.fillText(card.label, cx + pad, cy + pad, cardW - pad * 2);

        ctx.font = `700 ${Math.round(62 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(card.value, cx + pad, cy + pad + 54 * scale, cardW - pad * 2);

        ctx.font = `500 ${Math.round(21 * scale)}px "DM Sans", sans-serif`;
        ctx.fillStyle = accent;
        ctx.fillText(card.detail, cx + pad, cy + cardH - pad - 28 * scale, cardW - pad * 2);
      });
      break;
    }

    case 'knowledge_graph_3d': {
      const title = String(props.title ?? 'Persistent Episodic Memory');
      const subtitle = String(props.subtitle ?? 'BLAKE3 frame cache · Semantic scene graph');
      const nodeCount = Math.min(36, Math.max(10, Number(props.nodeCount ?? 26)));

      const cx = width * 0.5;
      const cy = sy + sh * 0.56;
      const radius = Math.min(sw, sh) * 0.34;
      const nodes: Array<{ x: number; y: number; z: number; label: string }> = [];
      const labels = ['Scene', 'Shader', 'LUT', 'Beat', 'Keyframes', 'MCP', 'Audio', '3D Cam', 'SafeZone', 'OTIO'];

      for (let i = 0; i < nodeCount; i++) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / nodeCount);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i + localTimeSec * 0.55;
        const x3 = Math.sin(phi) * Math.cos(theta);
        const y3 = Math.cos(phi) * 0.78;
        const z3 = Math.sin(phi) * Math.sin(theta);
        const persp = 2.6 / (2.6 - z3);
        nodes.push({
          x: cx + x3 * radius * persp,
          y: cy + y3 * radius * persp,
          z: z3,
          label: i < labels.length ? labels[i] : '',
        });
      }

      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
          if (d < radius * 0.68) {
            const alpha = (1 - d / (radius * 0.68)) * (0.28 + beatPulse * 0.25);
            ctx.strokeStyle = `rgba(96, 165, 250, ${alpha})`;
            ctx.lineWidth = 1.4 * scale;
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.stroke();
          }
        }
      }

      const sortedNodes = [...nodes].sort((a, b) => a.z - b.z);
      for (const n of sortedNodes) {
        const r = (5 + (n.z + 1) * 4.5 + beatPulse * 2.5) * scale;
        ctx.fillStyle = n.z > 0.2 ? accent : 'rgba(148, 163, 184, 0.7)';
        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fill();
        if (n.label && n.z > 0.15) {
          ctx.font = `500 ${Math.round(18 * scale)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = '#E2E8F0';
          ctx.textAlign = 'left';
          ctx.fillText(n.label, n.x + r + 8 * scale, n.y + 5 * scale);
        }
      }

      ctx.textAlign = 'center';
      ctx.font = `700 ${Math.round(54 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(title, width * 0.5, sy + sh * 0.11, sw);

      ctx.font = `400 ${Math.round(24 * scale)}px "DM Sans", sans-serif`;
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(subtitle, width * 0.5, sy + sh * 0.19, sw);
      break;
    }

    case 'bioluminescent_dreamer': {
      const title = String(props.title ?? 'Dream-State Consolidation');
      const caption = String(props.caption ?? 'Every keyframe is a pure function of (timeSec, fps)');
      const cx = width * 0.5;
      const cy = sy + sh * 0.48;

      for (let ring = 1; ring <= 4; ring++) {
        const rad = (ring * 72 + Math.sin(localTimeSec * 1.4 + ring) * 14 + bassEnergy * 16) * scale;
        ctx.strokeStyle = `rgba(52, 211, 153, ${0.42 - ring * 0.07})`;
        ctx.lineWidth = (2.4 - ring * 0.35) * scale;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();

        const orbitA = localTimeSec * (0.45 + ring * 0.18) * (ring % 2 === 0 ? 1 : -1);
        const ox = cx + Math.cos(orbitA) * rad;
        const oy = cy + Math.sin(orbitA) * rad;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(ox, oy, 6 * scale, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(64 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(title, cx, cy - 10 * scale, sw * 0.88);

      ctx.font = `400 ${Math.round(26 * scale)}px "DM Sans", sans-serif`;
      ctx.fillStyle = '#A7F3D0';
      ctx.fillText(caption, cx, sy + sh * 0.86, sw * 0.9);
      break;
    }

    case 'crt_code_terminal': {
      const title = String(props.title ?? 'staredit-mcp --streamable-http :3000/mcp');
      const lines = Array.isArray(props.lines) ? (props.lines as string[]) : [];
      const termW = sw * 0.88;
      const termH = sh * 0.68;
      const tx = sx + (sw - termW) / 2;
      const ty = sy + (sh - termH) / 2;

      drawStudioGlassCard(ctx, tx, ty, termW, termH, 18 * scale, scale, { accent, active: true });

      ctx.fillStyle = 'rgba(245, 158, 11, 0.1)';
      ctx.fillRect(tx + 2, ty + 2, termW - 4, 52 * scale);
      ctx.font = `600 ${Math.round(21 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = accent;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, tx + 28 * scale, ty + 28 * scale, termW - 56 * scale);

      const charsPerSec = 58;
      let remainingChars = Math.floor(localTimeSec * charsPerSec);
      const lineHeight = 52 * scale;
      let yCursor = ty + 96 * scale;

      for (const rawLine of lines) {
        if (remainingChars <= 0) break;
        const shown = rawLine.slice(0, remainingChars);
        remainingChars -= rawLine.length + 6;
        ctx.font = `500 ${Math.round(24 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = rawLine.startsWith('$') ? '#FDE68A' : '#CBD5E1';
        ctx.fillText(shown, tx + 32 * scale, yCursor, termW - 64 * scale);
        yCursor += lineHeight;
      }

      if (Math.floor(localTimeSec * 2.5) % 2 === 0) {
        ctx.fillStyle = accent;
        ctx.fillRect(tx + 32 * scale, Math.min(ty + termH - 42 * scale, yCursor), 14 * scale, 26 * scale);
      }
      break;
    }

    case 'voice_studio_ribbon': {
      const speaker = String(props.speaker ?? 'STAREDIT AUDIO MASTER · -14 LUFS');
      const words = Array.isArray(props.words)
        ? (props.words as string[])
        : ['REAL-TIME', 'BEAT-SYNCED', 'AUDIO', 'STUDIO'];

      ctx.textAlign = 'center';
      ctx.font = `600 ${Math.round(22 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#FDA4AF';
      ctx.fillText(speaker, width * 0.5, sy + sh * 0.14, sw);

      const bars = 42;
      const barAreaW = sw * 0.84;
      const barStartX = width * 0.5 - barAreaW / 2;
      const barBaseY = sy + sh * 0.52;
      const barGap = barAreaW / bars;

      for (let i = 0; i < bars; i++) {
        const norm = i / bars;
        const env = Math.sin(norm * Math.PI);
        const hVal =
          (20 +
            Math.abs(Math.sin(localTimeSec * 6.5 + i * 0.52)) * 90 * env +
            beatPulse * 62 * env) *
          scale;
        ctx.fillStyle = i % 2 === 0 ? accent : 'rgba(251, 113, 133, 0.72)';
        drawRoundedRect(ctx, barStartX + i * barGap + 2, barBaseY - hVal, Math.max(4, barGap * 0.58), hVal * 2, 4 * scale);
        ctx.fill();
      }

      const activeIdx = Math.min(
        words.length - 1,
        Math.floor((localTimeSec / Math.max(0.2, durationSec)) * words.length),
      );
      const captionY = sy + sh * 0.82;
      ctx.font = `800 ${Math.round(50 * scale)}px "Plus Jakarta Sans", sans-serif`;
      const fullWidths = words.map((w) => ctx.measureText(w).width);
      const spaceW = 24 * scale;
      const rawW = fullWidths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, words.length - 1);
      const totalW = Math.min(sw * 0.94, rawW);
      const fitRatio = totalW / Math.max(1, rawW);

      let cursorX = width * 0.5 - totalW / 2;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      words.forEach((word, idx) => {
        const wScaled = fullWidths[idx] * fitRatio;
        const isActive = idx === activeIdx;
        if (isActive) {
          ctx.fillStyle = accent;
          drawRoundedRect(ctx, cursorX - 10 * scale, captionY - 32 * scale, wScaled + 20 * scale, 64 * scale, 12 * scale);
          ctx.fill();
          ctx.fillStyle = '#090B10';
        } else {
          ctx.fillStyle = idx < activeIdx ? '#F8FAFC' : 'rgba(226, 232, 240, 0.45)';
        }
        ctx.fillText(word, cursorX, captionY, wScaled);
        cursorX += wScaled + spaceW * fitRatio;
      });
      break;
    }

    case 'kpi_benchmark_cards':
    case 'kpi_metric_cards': {
      const eyebrow = String(props.eyebrow ?? 'Performance Architecture');
      const headline = String(props.headline ?? props.line1 ?? 'Engineered for Zero Lag.');
      const subheadline = String(props.subheadline ?? props.line2 ?? 'Real-time GPU compositing, automatic sidechain ducking, and one-click mixed export.');
      const metrics = Array.isArray(props.metrics)
        ? (props.metrics as Array<{ label: string; value: string; delta: string }>)
        : [];
      const env = computeClipEnvelope(localTimeSec, durationSec, 0.28, 0.24);
      const enter = evaluateEasing(clamp(localTimeSec / 0.48, 0, 1), 'expo_out');

      // Measured lower-half cinema scrim so the golden soundstage beam breathes clearly above
      const scrim = ctx.createLinearGradient(0, height * 0.06, 0, height);
      scrim.addColorStop(0, `rgba(6, 7, 9, ${0.26 * env})`);
      scrim.addColorStop(0.55, `rgba(6, 7, 9, ${0.56 * env})`);
      scrim.addColorStop(1, `rgba(6, 7, 9, ${0.82 * env})`);
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);

      const gridW = sw * 0.92;
      const gridStartX = width * 0.5 - gridW * 0.5;

      // Zone 1: Editorial Left-Aligned Headline Band
      ctx.save();
      ctx.globalAlpha = enter * env;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = accent;
      ctx.fillRect(gridStartX, sy + sh * 0.085, 34 * scale * enter, 1.8 * scale);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 10 * scale;
      ctx.font = `600 ${Math.round(14.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#EAE6DF';
      ctx.fillText(eyebrow, gridStartX + 46 * scale, sy + sh * 0.076);

      ctx.font = `800 ${Math.round(62 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
      ctx.shadowBlur = 16 * scale;
      ctx.fillText(headline, gridStartX, sy + sh * 0.125 + (1 - enter) * 14 * scale, gridW);

      ctx.font = `500 ${Math.round(21 * scale)}px "DM Sans", sans-serif`;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
      ctx.shadowBlur = 12 * scale;
      ctx.fillStyle = '#F3F1EC';
      ctx.fillText(subheadline, gridStartX, sy + sh * 0.235, gridW * 0.88);
      ctx.shadowBlur = 0;
      ctx.restore();

      // Zone 2: Unified Swiss Architectural Monolith Bar divided by razor-thin 1px vertical titanium hairlines
      const cols = aspect === '9:16' ? 2 : Math.min(4, Math.max(1, metrics.length));
      const rows = Math.ceil(metrics.length / cols);
      const topY = sy + sh * 0.36 + (1 - enter) * 18 * scale;
      const monoH = sh * (aspect === '9:16' ? 0.46 : 0.39);

      ctx.save();
      ctx.globalAlpha = enter * env;
      drawStudioGlassCard(ctx, gridStartX, topY, gridW, monoH, 16 * scale, scale, {
        accent,
        active: false,
        fillTop: 'rgba(13, 15, 20, 0.76)',
        fillBottom: 'rgba(7, 8, 12, 0.86)',
      });

      // Subtle top-edge warm specular light sweep gliding cleanly across the monolith rim
      const sweepPhase = ((localTimeSec * 0.38) % 1.6 + 1.6) % 1.6 - 0.3;
      const sweepX = gridStartX + sweepPhase * gridW;
      const sweepSpan = gridW * 0.32;
      ctx.save();
      drawRoundedRect(ctx, gridStartX + 1 * scale, topY + 1 * scale, gridW - 2 * scale, 18 * scale, 15 * scale);
      ctx.clip();
      const rimSweep = ctx.createLinearGradient(sweepX - sweepSpan * 0.5, topY, sweepX + sweepSpan * 0.5, topY);
      rimSweep.addColorStop(0, 'rgba(255, 255, 255, 0)');
      rimSweep.addColorStop(0.5, `rgba(245, 232, 206, ${(0.42 + beatPulse * 0.18).toFixed(3)})`);
      rimSweep.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = rimSweep;
      ctx.fillRect(gridStartX, topY, gridW, 2.4 * scale);
      ctx.restore();

      const cellW = gridW / cols;
      const cellH = monoH / rows;

      // Internal architectural 1px divider hairlines (no cards-within-cards!)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      for (let c = 1; c < cols; c++) {
        ctx.fillRect(gridStartX + c * cellW, topY + 24 * scale, 1 * scale, monoH - 48 * scale);
      }
      if (rows > 1) {
        ctx.fillRect(gridStartX + 24 * scale, topY + cellH, gridW - 48 * scale, 1 * scale);
      }

      const formatAnimatedMetric = (raw: string, tNorm: number): string => {
        const match = raw.match(/^(-?\d+)(.*)$/);
        if (!match) return raw;
        const target = Number(match[1]);
        const suffix = match[2];
        const startVal = target < 0 ? target - 10 : 0;
        const cur = Math.round(startVal + (target - startVal) * tNorm);
        return `${cur}${suffix}`;
      };

      metrics.forEach((m, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = gridStartX + col * cellW;
        const cy = topY + row * cellH;
        const mEnter = evaluateEasing(clamp((localTimeSec - i * 0.08) / 0.38, 0, 1), 'expo_out');
        const countProg = evaluateEasing(clamp((localTimeSec - i * 0.07) / 0.72, 0, 1), 'expo_out');

        ctx.save();
        ctx.globalAlpha = mEnter * env;
        const padX = 32 * scale;
        const padY = 28 * scale;
        const innerW = cellW - padX * 2;

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `600 ${Math.round(15.5 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
        ctx.fillText(`0${i + 1} · ${m.label}`, cx + padX, cy + padY, innerW - (i === 0 ? 18 * scale : 0));
        if (i === 0) {
          const pulse = 0.55 + 0.45 * Math.sin(localTimeSec * 5.2);
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx + cellW - padX - 4 * scale, cy + padY + 8 * scale, 4 * scale, 0, Math.PI * 2);
          ctx.fillStyle = '#34D399';
          ctx.globalAlpha = pulse * mEnter * env;
          ctx.shadowColor = '#34D399';
          ctx.shadowBlur = 8 * scale;
          ctx.fill();
          ctx.restore();
        }

        // Oversized editorial tabular numeral
        const displayVal = formatAnimatedMetric(m.value, countProg);
        ctx.font = `800 ${Math.round(54 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(displayVal, cx + padX, cy + cellH * 0.28, innerW);

        // Minimalist precision telemetry bar per column
        const vizY = cy + cellH * 0.61;
        const vizH = 22 * scale;
        if (i === 0) {
          ctx.save();
          ctx.strokeStyle = accent;
          ctx.shadowColor = accent;
          ctx.shadowBlur = 7 * scale;
          ctx.lineWidth = 2.0 * scale;
          ctx.beginPath();
          for (let s = 0; s <= 24; s++) {
            const sxPt = cx + padX + (s / 24) * innerW;
            const syPt = vizY + vizH * 0.5 + Math.sin(s * 0.75 + localTimeSec * 7.5) * 2.6 * scale - beatPulse * 2.4 * scale;
            if (s === 0) ctx.moveTo(sxPt, syPt);
            else ctx.lineTo(sxPt, syPt);
          }
          ctx.stroke();
          ctx.restore();
        } else if (i === 1) {
          const pGap = 6 * scale;
          const pW = (innerW - pGap * 4) / 5;
          const activePass = Math.floor(localTimeSec * 3.8) % 5;
          for (let p = 0; p < 5; p++) {
            drawRoundedRect(ctx, cx + padX + p * (pW + pGap), vizY + 7 * scale, pW, 6 * scale, 2 * scale);
            ctx.fillStyle = p <= activePass ? accent : 'rgba(255, 255, 255, 0.12)';
            ctx.fill();
          }
        } else if (i === 2) {
          const fillRatio = clamp(0.76 + Math.sin(localTimeSec * 6.0) * 0.05 + beatPulse * 0.07, 0.42, 0.92);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
          drawRoundedRect(ctx, cx + padX, vizY + 5 * scale, innerW, 4 * scale, 2 * scale);
          ctx.fill();
          drawRoundedRect(ctx, cx + padX, vizY + 13 * scale, innerW, 4 * scale, 2 * scale);
          ctx.fill();
          ctx.fillStyle = '#34D399';
          drawRoundedRect(ctx, cx + padX, vizY + 5 * scale, innerW * fillRatio, 4 * scale, 2 * scale);
          ctx.fill();
          drawRoundedRect(ctx, cx + padX, vizY + 13 * scale, innerW * (fillRatio * 0.95), 4 * scale, 2 * scale);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(cx + padX + innerW * 0.82, vizY + 2 * scale, 1.5 * scale, 18 * scale);
        } else {
          const prog = clamp(0.45 + ((localTimeSec * 0.24) % 0.55), 0.45, 0.98);
          const barY = vizY + 7 * scale;
          const barH = 5.5 * scale;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
          drawRoundedRect(ctx, cx + padX, barY, innerW, barH, 2.75 * scale);
          ctx.fill();
          ctx.fillStyle = accent;
          drawRoundedRect(ctx, cx + padX, barY, innerW * prog, barH, 2.75 * scale);
          ctx.fill();
          // Glowing progress head dot + subtle format milestone ticks (WebM / TSX / WAV)
          [0.33, 0.66, 1.0].forEach((stop) => {
            const tx = cx + padX + innerW * stop;
            ctx.fillStyle = stop <= prog ? '#FFFFFF' : 'rgba(255, 255, 255, 0.24)';
            ctx.fillRect(tx - 0.75 * scale, barY - 3.5 * scale, 1.5 * scale, barH + 7 * scale);
          });
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx + padX + innerW * prog, barY + barH * 0.5, 4.2 * scale, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.shadowColor = accent;
          ctx.shadowBlur = 9 * scale;
          ctx.fill();
          ctx.restore();
        }

        // Clean crisp detail caption at bottom of column
        ctx.font = `600 ${Math.round(17.5 * scale)}px "DM Sans", sans-serif`;
        ctx.fillStyle = '#F3D19C';
        ctx.fillText(m.delta, cx + padX, cy + cellH - padY - 16 * scale, innerW);
        ctx.restore();
      });
      ctx.restore();
      break;
    }

    case 'studio_ui_walkthrough': {
      renderCinemaShowcaseScene({
        ctx,
        width,
        height,
        sx,
        sy,
        sw,
        sh,
        scale,
        localTimeSec,
        durationSec,
        accent,
        props,
      });
      break;
    }

    case 'voice_dialog_subtitle': {
      const rawSpeaker = String(props.speaker ?? 'ALEX');
      const shortSpeaker = rawSpeaker.split('·')[0].trim().toUpperCase();
      const text = String(props.text ?? '').trim();
      if (!text) break;
      const captionStyle = String(props.captionStyle ?? 'apple_glass');
      const words = text.split(/\s+/).filter(Boolean);
      const enter = evaluateEasing(clamp(localTimeSec / 0.14, 0, 1), 'expo_out');
      const exit = evaluateEasing(clamp((durationSec - localTimeSec) / 0.16, 0, 1), 'cubic_in_out');
      const alpha = Math.min(enter, exit);
      const activeIdx = resolveActiveCaptionWordIndex(
        words,
        localTimeSec,
        durationSec,
        props.wordTimings,
      );

      ctx.save();
      ctx.globalAlpha = 0.98 * alpha;

      const isCompactAspect = aspect === '9:16' || aspect === '1:1';
      const anchorBottomY = sy + sh * (isCompactAspect ? 0.915 : 0.968);

      if (captionStyle === 'kinetic_bold') {
        // Viral Shorts / Reels unboxed kinetic word-pop typography with generous pop-clearance spacing
        const displayWords = words.map((w) => w.toUpperCase());
        const fontPx = Math.round((isCompactAspect ? 44 : 36) * scale);
        ctx.font = `900 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
        const spaceW = ctx.measureText(' ').width * 1.48;
        const wordWidths = displayWords.map((w) => ctx.measureText(w).width);
        const maxLineW = sw * (isCompactAspect ? 0.9 : 0.8);
        const layout = layoutBroadcastCaptionLines(wordWidths, spaceW, maxLineW);
        const lineH = fontPx * layout.fitRatio * 1.28;
        const totalBlockH = layout.lines.length * lineH;
        const topLineCenterY = anchorBottomY - totalBlockH + lineH * 0.5 - 10 * scale + (1 - enter) * 14 * scale;

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;

        layout.lines.forEach((wordIndices, lineIdx) => {
          const lineY = topLineCenterY + lineIdx * lineH;
          const activeOnLine = wordIndices.includes(activeIdx);
          const popBonus = activeOnLine ? 14 * scale : 0;
          const lineW = layout.lineWidths[lineIdx] * layout.fitRatio + popBonus;
          let cursorX = width * 0.5 - lineW * 0.5;
          wordIndices.forEach((idx) => {
            const word = displayWords[idx];
            const wScaled = wordWidths[idx] * layout.fitRatio;
            const isActive = idx === activeIdx;
            const padBefore = isActive ? 7 * scale : 0;
            const padAfter = isActive ? 7 * scale : 0;
            cursorX += padBefore;

            ctx.save();
            const wordCenterX = cursorX + wScaled * 0.5;
            ctx.translate(wordCenterX, lineY);
            if (isActive) {
              const pop = 1.1 + beatPulse * 0.03;
              ctx.scale(pop, pop);
            }
            ctx.font = `900 ${Math.round(fontPx * layout.fitRatio)}px "Plus Jakarta Sans", sans-serif`;
            ctx.textAlign = 'center';

            ctx.shadowColor = 'rgba(2, 4, 8, 0.92)';
            ctx.shadowBlur = 14 * scale;
            ctx.shadowOffsetY = 4 * scale;
            ctx.strokeStyle = 'rgba(5, 6, 9, 0.95)';
            ctx.lineWidth = 6.5 * scale;
            ctx.strokeText(word, 0, 0);

            if (isActive) {
              ctx.shadowColor = `${accent}BB`;
              ctx.shadowBlur = 18 * scale;
              ctx.shadowOffsetY = 0;
              ctx.fillStyle = accent;
              ctx.fillText(word, 0, 0);
            } else {
              ctx.fillStyle = idx < activeIdx ? '#FFFFFF' : 'rgba(226, 224, 218, 0.74)';
              ctx.fillText(word, 0, 0);
            }
            ctx.restore();
            cursorX += wScaled + padAfter + spaceW * layout.fitRatio;
          });
        });

        ctx.restore();
        break;
      }

      if (captionStyle === 'minimal_cinema') {
        // Theatrical A24 / cinema lower-third unboxed subtitle with soft feathered shadow
        const fontPx = Math.round((isCompactAspect ? 35 : 30) * scale);
        ctx.font = `500 ${fontPx}px "DM Sans", "Plus Jakarta Sans", sans-serif`;
        const spaceW = ctx.measureText(' ').width * 1.08;
        const wordWidths = words.map((w) => ctx.measureText(w).width);
        const maxLineW = sw * (isCompactAspect ? 0.88 : 0.78);
        const layout = layoutBroadcastCaptionLines(wordWidths, spaceW, maxLineW);
        const lineH = fontPx * layout.fitRatio * 1.32;
        const totalBlockH = layout.lines.length * lineH;
        const topLineCenterY = anchorBottomY - totalBlockH + lineH * 0.5 - 6 * scale + (1 - enter) * 8 * scale;

        // Subtle atmospheric bottom scrim directly behind the theatrical subtitle
        const scrimGrad = ctx.createLinearGradient(0, topLineCenterY - lineH, 0, anchorBottomY + 24 * scale);
        scrimGrad.addColorStop(0, 'rgba(3, 6, 12, 0)');
        scrimGrad.addColorStop(0.55, `rgba(3, 6, 12, ${0.42 * alpha})`);
        scrimGrad.addColorStop(1, `rgba(3, 6, 12, ${0.58 * alpha})`);
        ctx.fillStyle = scrimGrad;
        ctx.fillRect(0, topLineCenterY - lineH, width, anchorBottomY + 24 * scale - (topLineCenterY - lineH));

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.94)';
        ctx.shadowBlur = 12 * scale;
        ctx.shadowOffsetY = 2.5 * scale;

        layout.lines.forEach((wordIndices, lineIdx) => {
          const lineY = topLineCenterY + lineIdx * lineH;
          const lineW = layout.lineWidths[lineIdx] * layout.fitRatio;
          let cursorX = width * 0.5 - lineW * 0.5;
          wordIndices.forEach((idx) => {
            const word = words[idx];
            const wScaled = wordWidths[idx] * layout.fitRatio;
            const isActive = idx === activeIdx;
            ctx.font = `${isActive ? 700 : 500} ${Math.round(fontPx * layout.fitRatio)}px "DM Sans", "Plus Jakarta Sans", sans-serif`;
            ctx.fillStyle = isActive
              ? '#FFFFFF'
              : idx < activeIdx
                ? 'rgba(241, 245, 249, 0.9)'
                : 'rgba(203, 213, 225, 0.62)';
            ctx.fillText(word, cursorX, lineY, wScaled);
            cursorX += wScaled + spaceW * layout.fitRatio;
          });
        });

        ctx.restore();
        break;
      }

      if (captionStyle === 'neon_broadcast') {
        // Editorial news / broadcast lower-third bar with glowing accent left rail
        const fontPx = Math.round((isCompactAspect ? 33 : 27) * scale);
        ctx.font = `600 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
        const spaceW = ctx.measureText(' ').width * 1.12;
        const wordWidths = words.map((w) => ctx.measureText(w).width);
        const maxLineTextW = sw * (isCompactAspect ? 0.88 : 0.82) - 56 * scale;
        const layout = layoutBroadcastCaptionLines(wordWidths, spaceW, maxLineTextW);
        const lineH = fontPx * layout.fitRatio * 1.32;
        const tagH = 22 * scale;
        const barH = tagH + layout.lines.length * lineH + 22 * scale;
        const barW = Math.min(sw * 0.94, Math.max(...layout.lineWidths, 240 * scale) + 64 * scale);
        const barX = width * 0.5 - barW * 0.5;
        const barY = anchorBottomY - barH + (1 - enter) * 10 * scale;

        // Sharp slate broadcast plate
        ctx.fillStyle = 'rgba(6, 10, 19, 0.92)';
        drawRoundedRect(ctx, barX, barY, barW, barH, 8 * scale);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1 * scale;
        ctx.stroke();

        // Luminous left accent broadcast rail
        ctx.save();
        ctx.shadowColor = accent;
        ctx.shadowBlur = 12 * scale;
        ctx.fillStyle = accent;
        drawRoundedRect(ctx, barX, barY, 4.5 * scale, barH, 3 * scale);
        ctx.fill();
        ctx.restore();

        // Speaker header strip
        const contentX = barX + 20 * scale;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${Math.round(12.5 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = accent;
        ctx.fillText(`● ${shortSpeaker} · LIVE CAPTION`, contentX, barY + 15 * scale, barW - 36 * scale);

        // Words with crisp glowing underline on active spoken word
        const firstLineY = barY + tagH + 8 * scale + lineH * 0.5;
        layout.lines.forEach((wordIndices, lineIdx) => {
          const lineY = firstLineY + lineIdx * lineH;
          let cursorX = contentX;
          wordIndices.forEach((idx) => {
            const word = words[idx];
            const wScaled = wordWidths[idx] * layout.fitRatio;
            const isActive = idx === activeIdx;
            ctx.font = `${isActive ? 700 : 600} ${Math.round(fontPx * layout.fitRatio)}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillStyle = isActive ? '#FFFFFF' : idx < activeIdx ? '#E2E8F0' : 'rgba(148, 163, 184, 0.72)';
            ctx.fillText(word, cursorX, lineY, wScaled);
            if (isActive) {
              ctx.fillStyle = accent;
              drawRoundedRect(ctx, cursorX, lineY + fontPx * layout.fitRatio * 0.52, wScaled, 2.8 * scale, 1.4 * scale);
              ctx.fill();
            }
            cursorX += wScaled + spaceW * layout.fitRatio;
          });
        });

        ctx.restore();
        break;
      }

      // Default: 'apple_glass' — Apple TV+ frosted obsidian cinema subtitle dock
      const fontPx = Math.round((isCompactAspect ? 34 : 28) * scale);
      ctx.font = `600 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
      const spaceW = ctx.measureText(' ').width * 1.12;
      const wordWidths = words.map((w) => ctx.measureText(w).width);

      const badgeW = (isCompactAspect ? 116 : 136) * scale;
      const maxLineTextW = sw * (isCompactAspect ? 0.94 : 0.86) - badgeW - 56 * scale;
      const layout = layoutBroadcastCaptionLines(wordWidths, spaceW, maxLineTextW);
      const isTwoLine = layout.lines.length > 1;
      const drawWordsW = Math.max(...layout.lineWidths, 120 * scale);

      const scaledSpaceW = spaceW * layout.fitRatio;
      const fittedFontPx = Math.round(fontPx * layout.fitRatio);
      const pillPadX = Math.min(4.8 * scale, scaledSpaceW * 0.36);
      const pillClearance = 3.5 * scale;
      const lineH = fontPx * layout.fitRatio * 1.36;
      const barH = isTwoLine ? Math.max(88 * scale, lineH * 2 + 24 * scale) : 62 * scale;
      const barW = Math.min(sw * 0.96, badgeW + drawWordsW + 64 * scale);
      const barX = width * 0.5 - barW * 0.5;
      const barY = anchorBottomY - barH + (1 - enter) * 10 * scale;

      // Smoked Obsidian Cinema Broadcast Subtitle Bar
      drawStudioGlassCard(ctx, barX, barY, barW, barH, 13 * scale, scale, {
        accent,
        active: false,
        fillTop: 'rgba(13, 14, 18, 0.92)',
        fillBottom: 'rgba(7, 8, 11, 0.96)',
      });
      // Delicate specular top rim hairline tinted with current chapter accent
      const topRim = ctx.createLinearGradient(barX + 18 * scale, barY, barX + barW - 18 * scale, barY);
      topRim.addColorStop(0, 'rgba(255, 255, 255, 0)');
      topRim.addColorStop(0.5, `${accent}70`);
      topRim.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = topRim;
      ctx.fillRect(barX + 18 * scale, barY + 0.6 * scale, barW - 36 * scale, 1.2 * scale);

      // Live 5-bar organic voice activity meter + crisp speaker badge
      const eqX = barX + 18 * scale;
      const eqMidY = barY + barH * 0.5;
      for (let b = 0; b < 5; b++) {
        const taper = 1 - Math.abs(b - 2) * 0.22;
        const bh = (5 + Math.abs(Math.sin(localTimeSec * 12.5 + b * 1.35)) * 16 * taper) * scale;
        ctx.fillStyle = b === 2 ? '#FFFFFF' : accent;
        drawRoundedRect(ctx, eqX + b * 4.8 * scale, eqMidY - bh * 0.5, 2.6 * scale, bh, 1.3 * scale);
        ctx.fill();
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = accent;
      ctx.fillText(shortSpeaker, eqX + 30 * scale, eqMidY, badgeW - 38 * scale);

      // Subtle vertical hairline divider
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(barX + badgeW, barY + 14 * scale, 1.2 * scale, barH - 28 * scale);

      // Phrase-locked word-by-word karaoke highlight across 1 or 2 balanced broadcast lines
      const textAreaX = barX + badgeW + 22 * scale;
      const totalBlockH = layout.lines.length * lineH;
      const firstLineCenterY = barY + (barH - totalBlockH) * 0.5 + lineH * 0.5;

      layout.lines.forEach((wordIndices, lineIdx) => {
        const lineY = firstLineCenterY + lineIdx * lineH;
        let cursorX = textAreaX;
        wordIndices.forEach((idx, posInLine) => {
          const word = words[idx];
          const wScaled = wordWidths[idx] * layout.fitRatio;
          const isActive = idx === activeIdx;

          if (isActive && posInLine > 0) {
            cursorX += pillClearance;
          }

          if (isActive) {
            const pillH = fittedFontPx * 1.24;
            ctx.save();
            drawRoundedRect(
              ctx,
              cursorX - pillPadX,
              lineY - pillH * 0.5,
              wScaled + pillPadX * 2,
              pillH,
              6.5 * scale,
            );
            ctx.fillStyle = `${accent}2E`;
            ctx.fill();
            ctx.strokeStyle = `${accent}88`;
            ctx.lineWidth = 1.0 * scale;
            ctx.shadowColor = `${accent}55`;
            ctx.shadowBlur = 8 * scale;
            ctx.stroke();
            ctx.restore();

            ctx.font = `700 ${fittedFontPx}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillStyle = '#FFFFFF';
          } else {
            ctx.font = `600 ${fittedFontPx}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillStyle = idx < activeIdx ? '#FFFFFF' : 'rgba(220, 226, 236, 0.78)';
          }
          ctx.fillText(word, cursorX, lineY, wScaled);
          cursorX += wScaled + scaledSpaceW + (isActive ? pillClearance : 0);
        });
      });

      // Subtle spoken progress hairline along inner bottom rim of subtitle bar
      const spokenProg = clamp(localTimeSec / Math.max(0.2, durationSec), 0, 1);
      const rimPad = 16 * scale;
      const rimW = (barW - rimPad * 2) * spokenProg;
      ctx.fillStyle = `${accent}AA`;
      drawRoundedRect(ctx, barX + rimPad, barY + barH - 3.2 * scale, rimW, 2.2 * scale, 1.1 * scale);
      ctx.fill();

      ctx.restore();
      break;
    }

    case 'capcut_word_captions':
    case 'capcut_captions': {
      const fallbackCaption = [props.line1, props.line2].filter(Boolean).join(' · ');
      const captionText = String(props.captionText ?? props.title ?? (fallbackCaption || 'STAREDIT STUDIO CAPTIONS')).trim();
      if (!captionText) break;
      const words = captionText.split(/\s+/).filter(Boolean);
      const baseFontPx = typeof props.fontSize === 'number' ? props.fontSize : 54;
      const fontPx = Math.max(18, Math.round(baseFontPx * scale));
      const posYRatio = typeof props.positionY === 'number' ? clamp(props.positionY, 0.04, 0.94) : 0.84;
      const env = computeClipEnvelope(localTimeSec, durationSec, 0.2, 0.18);
      const progress = clamp(localTimeSec / Math.max(0.2, durationSec), 0, 0.999);
      const activeIdx = Math.min(words.length - 1, Math.floor(progress * words.length));

      ctx.save();
      ctx.font = `800 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      const spaceW = ctx.measureText(' ').width * 1.15;
      const wordWidths = words.map((w) => ctx.measureText(w).width);
      const rawTotalW = wordWidths.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * spaceW;
      const maxBarW = sw * 0.92;
      const fitRatio = rawTotalW > maxBarW ? maxBarW / Math.max(1, rawTotalW) : 1;
      const drawTotalW = rawTotalW * fitRatio;

      const padX = 24 * scale;
      const padY = 14 * scale;
      const barH = fontPx * fitRatio + padY * 2;
      const barW = drawTotalW + padX * 2;
      const barX = width * 0.5 - barW * 0.5;
      const barY = sy + sh * posYRatio - barH * 0.5;

      ctx.globalAlpha = 0.96 * env;
      drawStudioGlassCard(ctx, barX, barY, barW, barH, 14 * scale, scale, { accent, active: false });

      let cursorX = barX + padX;
      const textCenterY = barY + barH * 0.5 + 1 * scale;
      words.forEach((word, idx) => {
        const wScaled = wordWidths[idx] * fitRatio;
        if (idx === activeIdx) {
          const hpX = 9 * scale;
          const hpY = 5 * scale;
          drawRoundedRect(
            ctx,
            cursorX - hpX,
            textCenterY - fontPx * fitRatio * 0.55 - hpY * 0.4,
            wScaled + hpX * 2,
            fontPx * fitRatio * 1.1 + hpY * 0.8,
            8 * scale,
          );
          ctx.fillStyle = accent;
          ctx.fill();
          ctx.fillStyle = '#07090F';
        } else {
          ctx.fillStyle = idx < activeIdx ? '#FFFFFF' : 'rgba(241, 245, 249, 0.72)';
        }
        ctx.fillText(word, cursorX, textCenterY, wScaled);
        cursorX += wScaled + spaceW * fitRatio;
      });
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}
