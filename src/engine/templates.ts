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
      ctx.fillRect(leftX, railY - 4.5 * scale, 2 * scale, 9 * scale);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.round(13.5 * scale)}px "DM Sans", "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#F5F3EF';
      ctx.fillText(chapterLabel, leftX + 11 * scale, railY);

      // Right quiet editorial score/chapter metadata
      ctx.textAlign = 'right';
      ctx.font = `500 ${Math.round(12.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(214, 211, 205, 0.72)';
      ctx.fillText(rightLabel, rightX, railY);

      // Ultra-refined 1.5px architectural film progress hairline
      const barY = railY + 15 * scale;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(leftX, barY, railW, 1.5 * scale);

      const progW = Math.max(2 * scale, railW * globalRatio);
      ctx.fillStyle = accent;
      ctx.fillRect(leftX, barY, progW, 1.8 * scale);

      // Subtle precision chapter division ticks (zero glowing neon dots)
      const chapterNotches = [0.126, 0.267, 0.424, 0.596, 0.741, 0.88];
      for (const n of chapterNotches) {
        const nx = leftX + railW * n;
        ctx.fillStyle = n <= globalRatio ? 'rgba(8, 9, 12, 0.8)' : 'rgba(255, 255, 255, 0.24)';
        ctx.fillRect(nx, barY - 1.5 * scale, 1 * scale, 4.5 * scale);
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
        const leftScrim = ctx.createLinearGradient(0, 0, width * 0.66, 0);
        leftScrim.addColorStop(0, `rgba(6, 7, 9, ${0.86 * env})`);
        leftScrim.addColorStop(0.62, `rgba(6, 7, 9, ${0.56 * env})`);
        leftScrim.addColorStop(1, 'rgba(6, 7, 9, 0)');
        ctx.fillStyle = leftScrim;
        ctx.fillRect(0, 0, width * 0.68, height);
      } else {
        const centerScrim = ctx.createRadialGradient(
          width * 0.5,
          height * 0.45,
          sw * 0.04,
          width * 0.5,
          height * 0.45,
          sw * 0.62,
        );
        centerScrim.addColorStop(0, `rgba(6, 7, 9, ${0.74 * env})`);
        centerScrim.addColorStop(0.55, `rgba(6, 7, 9, ${0.44 * env})`);
        centerScrim.addColorStop(1, 'rgba(6, 7, 9, 0.08)');
        ctx.fillStyle = centerScrim;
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
        const ruleW = 36 * scale * enter1;
        ctx.fillStyle = accent;
        ctx.fillRect(anchorX, eyeY - 1 * scale, ruleW, 1.8 * scale);
        ctx.font = `600 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = '#D6D3CD';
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
      ctx.restore();

      // Line 2: Beat-locked champagne reveal with restrained anamorphic warm optical streak
      const h2Px = Math.round((isLeftEditorial ? 64 : 78) * scale);
      const y2 = sy + sh * (isLeftEditorial ? 0.535 : 0.565);
      if (localTimeSec >= slamAtSec - 0.04) {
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
        ctx.globalAlpha = clamp((localTimeSec - slamAtSec + 0.04) / 0.24, 0, 1) * env;
        const revealOffset2 = (1 - enter2) * (h2Px * 0.85);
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
        // Ultra-minimal precision anticipation hairline expanding smoothly until slam beat
        const maxBarW = (isLeftEditorial ? sw * 0.16 : sw * 0.18);
        const barW = maxBarW * evaluateEasing(clamp(localTimeSec / Math.max(0.2, slamAtSec), 0, 1), 'cubic_in_out');
        ctx.globalAlpha = env * 0.82;
        ctx.fillStyle = accent;
        ctx.fillRect(isLeftEditorial ? anchorX : anchorX - barW * 0.5, y2, barW, 2 * scale);
      }

      // Quiet, confident 1-line editorial descriptor (zero neon equalizer clutter)
      if (subtitle) {
        const subEnter = evaluateEasing(clamp((localTimeSec - 0.45) / 0.55, 0, 1), 'expo_out');
        ctx.save();
        ctx.globalAlpha = subEnter * env * 0.92;
        ctx.font = `400 ${Math.round((isLeftEditorial ? 22 : 23) * scale)}px "DM Sans", sans-serif`;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
        ctx.shadowBlur = 14 * scale;
        ctx.shadowOffsetY = 2 * scale;
        ctx.fillStyle = '#EAE6DF';
        ctx.fillText(subtitle, anchorX, sy + sh * (isLeftEditorial ? 0.665 : 0.695), maxTextW);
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
      const headline = String(props.headline ?? props.line1 ?? 'Engineered for Zero Lag.');
      const subheadline = String(props.subheadline ?? props.line2 ?? 'Real-time GPU compositing, automatic sidechain ducking, and one-click mixed export.');
      const metrics = Array.isArray(props.metrics)
        ? (props.metrics as Array<{ label: string; value: string; delta: string }>)
        : [];
      const env = computeClipEnvelope(localTimeSec, durationSec, 0.28, 0.24);
      const enter = evaluateEasing(clamp(localTimeSec / 0.48, 0, 1), 'expo_out');

      // Measured lower-half cinema scrim so the Crystal Prism refraction breathes freely above
      const scrim = ctx.createLinearGradient(0, height * 0.08, 0, height);
      scrim.addColorStop(0, `rgba(6, 7, 9, ${0.42 * env})`);
      scrim.addColorStop(0.55, `rgba(6, 7, 9, ${0.68 * env})`);
      scrim.addColorStop(1, `rgba(6, 7, 9, ${0.86 * env})`);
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
      ctx.font = `600 ${Math.round(14.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#D6D3CD';
      ctx.fillText('Performance Architecture', gridStartX + 46 * scale, sy + sh * 0.076);

      ctx.font = `800 ${Math.round(62 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 16 * scale;
      ctx.fillText(headline, gridStartX, sy + sh * 0.125 + (1 - enter) * 14 * scale, gridW);
      ctx.shadowBlur = 0;

      ctx.font = `400 ${Math.round(21 * scale)}px "DM Sans", sans-serif`;
      ctx.fillStyle = '#D6D3CD';
      ctx.fillText(subheadline, gridStartX, sy + sh * 0.235, gridW * 0.88);
      ctx.restore();

      // Zone 2: Unified Swiss Architectural Monolith Bar divided by razor-thin 1px vertical titanium hairlines
      const cols = aspect === '9:16' ? 2 : Math.min(4, Math.max(1, metrics.length));
      const rows = Math.ceil(metrics.length / cols);
      const topY = sy + sh * 0.34 + (1 - enter) * 18 * scale;
      const monoH = sh * (aspect === '9:16' ? 0.48 : 0.41);

      ctx.save();
      ctx.globalAlpha = enter * env;
      drawStudioGlassCard(ctx, gridStartX, topY, gridW, monoH, 16 * scale, scale, {
        accent,
        active: false,
        fillTop: 'rgba(13, 14, 18, 0.88)',
        fillBottom: 'rgba(7, 8, 11, 0.94)',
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
        ctx.font = `500 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = 'rgba(214, 211, 205, 0.78)';
        ctx.fillText(`0${i + 1} · ${m.label}`, cx + padX, cy + padY, innerW);

        // Oversized editorial tabular numeral
        const displayVal = formatAnimatedMetric(m.value, countProg);
        ctx.font = `800 ${Math.round(52 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(displayVal, cx + padX, cy + cellH * 0.29, innerW);

        // Minimalist precision telemetry bar per column
        const vizY = cy + cellH * 0.61;
        const vizH = 22 * scale;
        if (i === 0) {
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.8 * scale;
          ctx.beginPath();
          for (let s = 0; s <= 24; s++) {
            const sxPt = cx + padX + (s / 24) * innerW;
            const syPt = vizY + vizH * 0.5 + Math.sin(s * 0.75 + localTimeSec * 7.5) * 2.2 * scale - beatPulse * 2.2 * scale;
            if (s === 0) ctx.moveTo(sxPt, syPt);
            else ctx.lineTo(sxPt, syPt);
          }
          ctx.stroke();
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
          const prog = clamp(0.35 + ((localTimeSec * 0.25) % 0.65), 0.35, 1);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
          drawRoundedRect(ctx, cx + padX, vizY + 8 * scale, innerW, 4.5 * scale, 2.2 * scale);
          ctx.fill();
          ctx.fillStyle = accent;
          drawRoundedRect(ctx, cx + padX, vizY + 8 * scale, innerW * prog, 4.5 * scale, 2.2 * scale);
          ctx.fill();
        }

        // Clean quiet detail caption at bottom of column
        ctx.font = `500 ${Math.round(16 * scale)}px "DM Sans", sans-serif`;
        ctx.fillStyle = accent;
        ctx.fillText(m.delta, cx + padX, cy + cellH - padY - 14 * scale, innerW);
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
      const mode = String(props.mode ?? 'workspace_tour');
      const eyebrow = String(props.eyebrow ?? '01 · STUDIO WORKSPACE');
      const title = String(props.title ?? 'Import, Preview, and Refine Live');
      const env = computeClipEnvelope(localTimeSec, durationSec, 0.3, 0.24);
      const enter = evaluateEasing(clamp(localTimeSec / 0.44, 0, 1), 'expo_out');
      const progress = clamp(localTimeSec / Math.max(0.2, durationSec), 0, 1);

      // Measured obsidian architectural scrim: preserves warm photography at perimeter while giving crisp UI contrast
      const veil = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        sw * 0.08,
        width * 0.5,
        height * 0.5,
        sw * 0.72,
      );
      veil.addColorStop(0, `rgba(7, 8, 11, ${0.72 * env})`);
      veil.addColorStop(0.68, `rgba(7, 8, 11, ${0.56 * env})`);
      veil.addColorStop(1, `rgba(7, 8, 11, ${0.28 * env})`);
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, width, height);

      // Zone 1: Editorial Left-Aligned Header Band (clean Swiss hierarchy, aligned with UI deck)
      const frameW = sw * 0.92;
      const frameH = sh * 0.55;
      const fx = width * 0.5 - frameW * 0.5;
      const fy = sy + sh * 0.23 + (1 - enter) * 14 * scale;

      ctx.save();
      ctx.globalAlpha = enter * env;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = accent;
      ctx.fillRect(fx, sy + sh * 0.072, 32 * scale * enter, 1.8 * scale);
      ctx.font = `600 ${Math.round(14.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#D6D3CD';
      ctx.fillText(eyebrow, fx + 44 * scale, sy + sh * 0.064, frameW - 44 * scale);

      ctx.font = `800 ${Math.round(48 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 12 * scale;
      ctx.fillText(title, fx, sy + sh * 0.112 + (1 - enter) * 12 * scale, frameW);
      ctx.shadowBlur = 0;

      if (mode === 'workspace_tour') {
        // Asymmetric 3-Column Bento Studio Showcase (Left 27% | Center 46% | Right 27%) + Slim Timeline Rail
        const gap = 18 * scale;
        const topRowH = frameH * 0.76;
        const tlRowY = fy + topRowH + 14 * scale;
        const tlRowH = frameH - topRowH - 14 * scale;

        const leftW = (frameW - gap * 2) * 0.27;
        const rightW = (frameW - gap * 2) * 0.27;
        const midW = frameW - leftW - rightW - gap * 2;
        const leftX = fx;
        const midX = leftX + leftW + gap;
        const rightX = midX + midW + gap;

        const activeStep = progress < 0.34 ? 0 : progress < 0.68 ? 1 : 2;
        // Live bloom slider driven directly by the animated cursor in step 3
        const bloomDrag = activeStep === 2 ? evaluateEasing(clamp((progress - 0.72) / 0.24, 0, 1), 'cubic_in_out') : 0;
        const liveBloomVal = 0.42 + bloomDrag * 0.46;

        // 1. Left Card: Media, Shaders & AI Create with animated live preview thumbnails
        drawStudioGlassCard(ctx, leftX, fy, leftW, topRowH, 18 * scale, scale, {
          accent,
          active: activeStep === 0,
        });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `700 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = activeStep === 0 ? accent : '#94A3B8';
        ctx.fillText('01 · MEDIA & SHADERS', leftX + 22 * scale, fy + 20 * scale);

        const items = [
          { name: 'Jade_Horizon.mp3', badge: 'BGM', col: '#34D399' },
          { name: 'Liquid_Glass.glsl', badge: 'GPU', col: '#38BDF8' },
          { name: 'Orbital_Torus.glb', badge: '3D', col: '#A78BFA' },
          { name: 'VO_01_Welcome.mp3', badge: 'VO', col: '#F43F5E' },
        ];
        const rowStep = (topRowH - 68 * scale) / items.length;
        let shaderRowCenter = { x: leftX + leftW * 0.55, y: fy + 100 * scale };
        items.forEach((it, idx) => {
          const ry = fy + 54 * scale + idx * rowStep;
          const rh = rowStep - 10 * scale;
          const isHl = activeStep === 0 && idx === 1;
          if (idx === 1) {
            shaderRowCenter = { x: leftX + leftW * 0.56, y: ry + rh * 0.5 };
          }
          drawRoundedRect(ctx, leftX + 18 * scale, ry, leftW - 36 * scale, rh, 10 * scale);
          ctx.fillStyle = isHl ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255, 255, 255, 0.04)';
          ctx.fill();
          if (isHl) {
            ctx.strokeStyle = `${accent}88`;
            ctx.lineWidth = 1.2 * scale;
            ctx.stroke();
          }

          // Live animated miniature preview swatch for each media item
          const swX = leftX + 26 * scale;
          const swY = ry + rh * 0.2;
          const swS = rh * 0.6;
          drawRoundedRect(ctx, swX, swY, swS, swS, 6 * scale);
          ctx.fillStyle = `${it.col}22`;
          ctx.fill();
          ctx.strokeStyle = `${it.col}88`;
          ctx.lineWidth = 1 * scale;
          ctx.stroke();

          if (idx === 0 || idx === 3) {
            // Animated mini waveform bars inside audio/VO swatch
            for (let b = 0; b < 4; b++) {
              const bh = (0.28 + Math.abs(Math.sin(localTimeSec * 6.5 + b * 1.1 + idx)) * 0.5) * swS;
              ctx.fillStyle = it.col;
              ctx.fillRect(swX + swS * (0.16 + b * 0.2), swY + (swS - bh) * 0.5, swS * 0.12, bh);
            }
          } else if (idx === 1) {
            // Animated shader caustic wave inside GPU swatch
            const g = ctx.createRadialGradient(
              swX + swS * (0.5 + Math.sin(localTimeSec * 2.5) * 0.2),
              swY + swS * 0.5,
              1,
              swX + swS * 0.5,
              swY + swS * 0.5,
              swS * 0.6,
            );
            g.addColorStop(0, '#E0F2FE');
            g.addColorStop(0.6, it.col);
            g.addColorStop(1, 'rgba(15, 23, 42, 0.2)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(swX + swS * 0.5, swY + swS * 0.5, swS * 0.34, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Rotating 3D wireframe ellipse inside GLB swatch
            ctx.save();
            ctx.translate(swX + swS * 0.5, swY + swS * 0.5);
            ctx.rotate(localTimeSec * 1.4);
            ctx.strokeStyle = it.col;
            ctx.lineWidth = 1.4 * scale;
            ctx.beginPath();
            ctx.ellipse(0, 0, swS * 0.34, swS * 0.16, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = `600 ${Math.round(15.5 * scale)}px "DM Sans", sans-serif`;
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText(it.name, swX + swS + 12 * scale, ry + rh * 0.5, leftW - swS - 110 * scale);

          ctx.textAlign = 'right';
          ctx.font = `700 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = it.col;
          ctx.fillText(it.badge, leftX + leftW - 28 * scale, ry + rh * 0.5);
        });

        // 2. Center Hero Card: Live 60 FPS Cinema Monitor with Stereo dB VU Meters
        drawStudioGlassCard(ctx, midX, fy, midW, topRowH, 18 * scale, scale, {
          accent,
          active: activeStep === 1,
        });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `700 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = activeStep === 1 ? accent : '#94A3B8';
        ctx.fillText('02 · LIVE 60 FPS MONITOR', midX + 24 * scale, fy + 20 * scale);

        const monSec = 4.5 + progress * 5.5;
        ctx.textAlign = 'right';
        ctx.fillStyle = '#34D399';
        ctx.fillText(`00:${monSec.toFixed(2).padStart(5, '0')} · REC.709`, midX + midW - 24 * scale, fy + 20 * scale);

        // Sleek cinema viewport well inside center card
        const vwX = midX + 22 * scale;
        const vwY = fy + 50 * scale;
        const vwW = midW - 44 * scale;
        const vwH = topRowH - 72 * scale;
        drawRoundedRect(ctx, vwX, vwY, vwW, vwH, 12 * scale);
        const vpBg = ctx.createRadialGradient(
          vwX + vwW * 0.5,
          vwY + vwH * 0.48,
          10 * scale,
          vwX + vwW * 0.5,
          vwY + vwH * 0.5,
          vwW * 0.58,
        );
        vpBg.addColorStop(0, '#13284A');
        vpBg.addColorStop(0.55, '#0A1324');
        vpBg.addColorStop(1, '#050810');
        ctx.fillStyle = vpBg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1 * scale;
        ctx.stroke();

        // Sculpted refractive crystal orb preview inside monitor (reacts live to Inspector bloom drag!)
        const mcx = vwX + vwW * 0.48;
        const mcy = vwY + vwH * 0.48;
        const orbR = Math.min(vwW, vwH) * (0.28 + beatPulse * 0.025 + bloomDrag * 0.035);
        const orbHalo = ctx.createRadialGradient(mcx, mcy, orbR * 0.1, mcx, mcy, orbR * (1.85 + bloomDrag * 0.45));
        orbHalo.addColorStop(0, `rgba(56, 189, 248, ${0.32 + bloomDrag * 0.24})`);
        orbHalo.addColorStop(0.5, `rgba(129, 140, 248, ${0.14 + bloomDrag * 0.14})`);
        orbHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = orbHalo;
        ctx.beginPath();
        ctx.arc(mcx, mcy, orbR * (1.85 + bloomDrag * 0.45), 0, Math.PI * 2);
        ctx.fill();

        // Rotating precision glass rings inside monitor
        for (let r = 0; r < 3; r++) {
          ctx.save();
          ctx.translate(mcx, mcy);
          ctx.rotate(localTimeSec * (0.6 + r * 0.32) * (r % 2 === 0 ? 1 : -1));
          ctx.scale(1, 0.44 + r * 0.16);
          ctx.strokeStyle =
            r === 0 ? 'rgba(224, 242, 254, 0.88)' : r === 1 ? 'rgba(56, 189, 248, 0.65)' : 'rgba(52, 211, 153, 0.5)';
          ctx.lineWidth = (2.4 - r * 0.4) * scale;
          ctx.beginPath();
          ctx.arc(0, 0, orbR * (0.72 + r * 0.32), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Core specular sphere
        const sphereGrad = ctx.createRadialGradient(
          mcx - orbR * 0.25,
          mcy - orbR * 0.25,
          orbR * 0.08,
          mcx,
          mcy,
          orbR * 0.56,
        );
        sphereGrad.addColorStop(0, '#FFFFFF');
        sphereGrad.addColorStop(0.35, '#7DD3FC');
        sphereGrad.addColorStop(0.78, '#1E3A8A');
        sphereGrad.addColorStop(1, '#090F1E');
        ctx.fillStyle = sphereGrad;
        ctx.beginPath();
        ctx.arc(mcx, mcy, orbR * 0.56, 0, Math.PI * 2);
        ctx.fill();

        // Live Stereo L/R dB VU Meter docked cleanly on right interior edge of Monitor
        const vuX = vwX + vwW - 26 * scale;
        const vuTop = vwY + 22 * scale;
        const vuH = vwH - 54 * scale;
        const vuSegs = 10;
        const segGap = 3 * scale;
        const segH = (vuH - segGap * (vuSegs - 1)) / vuSegs;
        for (let ch = 0; ch < 2; ch++) {
          const level = clamp(0.55 + Math.sin(localTimeSec * (7.2 + ch * 1.7)) * 0.18 + beatPulse * 0.22, 0.2, 0.96);
          const litCount = Math.round(level * vuSegs);
          for (let s = 0; s < vuSegs; s++) {
            const idxFromBot = vuSegs - 1 - s;
            const isLit = idxFromBot < litCount;
            ctx.fillStyle = !isLit
              ? 'rgba(255, 255, 255, 0.08)'
              : idxFromBot >= 8
                ? '#F43F5E'
                : idxFromBot >= 6
                  ? '#F59E0B'
                  : '#34D399';
            drawRoundedRect(ctx, vuX + ch * 8 * scale, vuTop + s * (segH + segGap), 5 * scale, segH, 1.5 * scale);
            ctx.fill();
          }
        }

        // Minimal playhead scrubber bar at bottom of mini monitor
        const scY = vwY + vwH - 18 * scale;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        drawRoundedRect(ctx, vwX + 20 * scale, scY, vwW - 40 * scale, 4 * scale, 2 * scale);
        ctx.fill();
        ctx.fillStyle = accent;
        drawRoundedRect(ctx, vwX + 20 * scale, scY, (vwW - 40 * scale) * progress, 4 * scale, 2 * scale);
        ctx.fill();

        // 3. Right Card: Live Inspector & Keyframes (Optical Bloom slider visibly moves with cursor!)
        drawStudioGlassCard(ctx, rightX, fy, rightW, topRowH, 18 * scale, scale, {
          accent,
          active: activeStep === 2,
        });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `700 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = activeStep === 2 ? accent : '#94A3B8';
        ctx.fillText('03 · INSPECTOR & FX', rightX + 22 * scale, fy + 20 * scale);

        const scaleAnim = 1.0 + Math.sin(localTimeSec * 1.9) * 0.08;
        const sliders = [
          { name: 'Transform Scale', val: 0.56 + Math.sin(localTimeSec * 1.9) * 0.14, txt: `${scaleAnim.toFixed(2)}×` },
          { name: 'Optical Bloom', val: liveBloomVal, txt: liveBloomVal.toFixed(2) },
          { name: '3D Orbit FOV', val: 0.54, txt: '50°' },
          { name: 'Sidechain Duck', val: 0.72, txt: '-8.0 dB' },
        ];
        const slStep = (topRowH - 70 * scale) / sliders.length;
        let bloomThumbPos = { x: rightX + rightW * 0.6, y: fy + 130 * scale };
        sliders.forEach((sl, idx) => {
          const syRow = fy + 58 * scale + idx * slStep;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = `600 ${Math.round(15 * scale)}px "DM Sans", sans-serif`;
          ctx.fillStyle = '#E2E8F0';
          ctx.fillText(sl.name, rightX + 22 * scale, syRow);

          ctx.textAlign = 'right';
          ctx.font = `700 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = accent;
          ctx.fillText(sl.txt, rightX + rightW - 22 * scale, syRow);

          const trY = syRow + 26 * scale;
          const trW = rightW - 44 * scale;
          const fillW = trW * clamp(sl.val, 0.12, 0.96);
          if (idx === 1) {
            bloomThumbPos = { x: rightX + 22 * scale + fillW, y: trY + 3 * scale };
          }
          drawRoundedRect(ctx, rightX + 22 * scale, trY, trW, 6 * scale, 3 * scale);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
          ctx.fill();
          drawRoundedRect(ctx, rightX + 22 * scale, trY, fillW, 6 * scale, 3 * scale);
          ctx.fillStyle = accent;
          ctx.fill();

          // Crisp tactile thumb dot
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(rightX + 22 * scale + fillW, trY + 3 * scale, (idx === 1 && activeStep === 2 ? 7.5 : 6) * scale, 0, Math.PI * 2);
          ctx.fill();
        });

        // 4. Unified Slim Multi-Track Timeline Bar beneath the 3 panels
        drawStudioGlassCard(ctx, fx, tlRowY, frameW, tlRowH, 14 * scale, scale, { accent, active: false });
        const lanes = [
          { code: 'V1', col: '#38BDF8', segs: [[0.0, 0.28], [0.295, 0.62], [0.635, 0.98]] },
          { code: '3D', col: '#A78BFA', segs: [[0.0, 0.48], [0.5, 0.96]] },
          { code: 'VO', col: '#F43F5E', segs: [[0.04, 0.34], [0.38, 0.68], [0.72, 0.95]] },
        ];
        const lStart = fx + 78 * scale;
        const lWidth = frameW - 104 * scale;
        const lStep = (tlRowH - 20 * scale) / lanes.length;
        lanes.forEach((ln, li) => {
          const ly = tlRowY + 12 * scale + li * lStep;
          const lh = Math.max(10 * scale, lStep - 7 * scale);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = ln.col;
          ctx.fillText(ln.code, fx + 24 * scale, ly + lh * 0.5);

          ln.segs.forEach(([a, b]) => {
            drawRoundedRect(ctx, lStart + a * lWidth, ly, (b - a) * lWidth, lh, 5 * scale);
            ctx.fillStyle = `${ln.col}2C`;
            ctx.fill();
            ctx.strokeStyle = `${ln.col}99`;
            ctx.lineWidth = 1.1 * scale;
            ctx.stroke();
          });
        });

        // Sleek moving playhead across bottom timeline
        const phX = lStart + progress * lWidth;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.moveTo(phX, tlRowY + 6 * scale);
        ctx.lineTo(phX, tlRowY + tlRowH - 6 * scale);
        ctx.stroke();

        // Live Interactive Studio Cursor guiding the viewer through Media -> Monitor -> Optical Bloom Slider
        let curX = shaderRowCenter.x;
        let curY = shaderRowCenter.y;
        let clickProg = 0;
        if (progress < 0.34) {
          const t = evaluateEasing(clamp(progress / 0.16, 0, 1), 'expo_out');
          curX = leftX + 20 * scale + (shaderRowCenter.x - (leftX + 20 * scale)) * t;
          curY = fy + topRowH * 0.8 + (shaderRowCenter.y - (fy + topRowH * 0.8)) * t;
          clickProg = clamp((progress - 0.15) / 0.14, 0, 1);
        } else if (progress < 0.68) {
          const t = evaluateEasing(clamp((progress - 0.34) / 0.16, 0, 1), 'cubic_in_out');
          curX = shaderRowCenter.x + (mcx + 36 * scale - shaderRowCenter.x) * t;
          curY = shaderRowCenter.y + (mcy + 22 * scale - shaderRowCenter.y) * t;
          clickProg = clamp((progress - 0.48) / 0.14, 0, 1);
        } else {
          const t = evaluateEasing(clamp((progress - 0.68) / 0.1, 0, 1), 'cubic_in_out');
          curX = (mcx + 36 * scale) + (bloomThumbPos.x - (mcx + 36 * scale)) * t;
          curY = (mcy + 22 * scale) + (bloomThumbPos.y - (mcy + 22 * scale)) * t;
          clickProg = clamp((progress - 0.72) / 0.12, 0, 1);
        }
        drawStudioCursor(ctx, curX, curY, scale, clickProg, accent);
      } else if (mode === 'timeline_tools') {
        // Cinema Macro Multi-Track Timeline inside Liquid Glass Deck
        drawStudioGlassCard(ctx, fx, fy, frameW, frameH, 20 * scale, scale, { accent, active: true });

        // Top Tool Strip: Clean keycaps with subtle active highlight
        const tools = [
          { key: 'V', label: 'Select', col: '#38BDF8' },
          { key: 'B', label: 'Ripple Trim', col: '#F59E0B' },
          { key: 'R', label: 'Rate Stretch', col: '#A78BFA' },
          { key: 'C', label: 'Razor Blade', col: '#F43F5E' },
        ];
        const activeToolIdx = progress < 0.2 ? 0 : progress < 0.56 ? 3 : progress < 0.78 ? 1 : 2;
        const barY = fy + 20 * scale;
        const toolGap = 14 * scale;
        const toolW = 198 * scale;
        const toolStartX = fx + 28 * scale;

        tools.forEach((t, i) => {
          const tx = toolStartX + i * (toolW + toolGap);
          const isAct = i === activeToolIdx;
          drawRoundedRect(ctx, tx, barY, toolW, 42 * scale, 10 * scale);
          ctx.fillStyle = isAct ? `${t.col}22` : 'rgba(255, 255, 255, 0.04)';
          ctx.fill();
          ctx.strokeStyle = isAct ? `${t.col}CC` : 'rgba(255, 255, 255, 0.09)';
          ctx.lineWidth = (isAct ? 1.6 : 1) * scale;
          ctx.stroke();

          // Keycap
          drawRoundedRect(ctx, tx + 10 * scale, barY + 8 * scale, 26 * scale, 26 * scale, 6 * scale);
          ctx.fillStyle = isAct ? t.col : 'rgba(255, 255, 255, 0.12)';
          ctx.fill();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `800 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = isAct ? '#07090F' : '#F8FAFC';
          ctx.fillText(t.key, tx + 23 * scale, barY + 21 * scale);

          ctx.textAlign = 'left';
          ctx.font = `600 ${Math.round(15 * scale)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillStyle = isAct ? '#FFFFFF' : '#94A3B8';
          ctx.fillText(t.label, tx + 46 * scale, barY + 21 * scale);
        });

        // Right-aligned live timecode readout
        const tcSec = 10.0 + progress * 5.5;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText(`00:${tcSec.toFixed(2).padStart(5, '0')} · 124 BPM SNAP`, fx + frameW - 28 * scale, barY + 21 * scale);

        // 4 Macro Tracks
        const tlTop = fy + 82 * scale;
        const trackH = (frameH - 102 * scale) / 4;
        const headerW = 152 * scale;
        const laneX = fx + headerW + 24 * scale;
        const laneW = frameW - headerW - 52 * scale;

        const cutHappened = progress >= 0.34;
        const splitGap = cutHappened ? evaluateEasing(clamp((progress - 0.34) / 0.14, 0, 1), 'expo_out') * 16 * scale : 0;
        const rippleActive = progress >= 0.58;
        const rippleShift = rippleActive ? evaluateEasing(clamp((progress - 0.58) / 0.22, 0, 1), 'cubic_in_out') * (laneW * 0.11) : 0;
        const phX = laneX + progress * (laneW * 0.98);
        const phOverVo =
          (progress > 0.04 && progress < 0.31) ||
          (progress > 0.35 && progress < 0.63) ||
          (progress > 0.67 && progress < 0.94);

        const proTracks = [
          { code: 'V1', name: 'Video Plates', col: '#38BDF8', bg: 'rgba(20, 34, 54, 0.88)' },
          { code: 'V2', name: 'Motion GFX', col: '#F59E0B', bg: 'rgba(42, 30, 18, 0.88)' },
          { code: 'A1', name: 'Jade Horizon', col: '#34D399', bg: 'rgba(14, 38, 32, 0.88)' },
          { code: 'VO', name: 'Studio MP3 VO', col: '#F43F5E', bg: 'rgba(44, 18, 30, 0.88)' },
        ];

        proTracks.forEach((tr, ti) => {
          const ty = tlTop + ti * trackH;
          const ch = trackH - 14 * scale;
          const cy = ty + 6 * scale;

          // Subtle track row divider
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(fx + 24 * scale, ty);
          ctx.lineTo(fx + frameW - 24 * scale, ty);
          ctx.stroke();

          // Track badge + title
          drawRoundedRect(ctx, fx + 26 * scale, cy + ch * 0.5 - 14 * scale, 40 * scale, 28 * scale, 6 * scale);
          ctx.fillStyle = `${tr.col}22`;
          ctx.fill();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = tr.col;
          ctx.fillText(tr.code, fx + 46 * scale, cy + ch * 0.5);

          ctx.textAlign = 'left';
          ctx.font = `600 ${Math.round(15 * scale)}px "DM Sans", sans-serif`;
          ctx.fillStyle = '#CBD5E1';
          ctx.fillText(tr.name, fx + 76 * scale, cy + ch * 0.5, headerW - 56 * scale);

          if (ti === 0) {
            const cutX = laneW * 0.44;
            const drawVClip = (x: number, w: number, label: string, highlightRightEdge = false) => {
              drawRoundedRect(ctx, laneX + x, cy, w, ch, 8 * scale);
              ctx.fillStyle = tr.bg;
              ctx.fill();
              ctx.strokeStyle = highlightRightEdge ? '#F59E0B' : `${tr.col}77`;
              ctx.lineWidth = (highlightRightEdge ? 1.8 : 1.4) * scale;
              ctx.stroke();
              ctx.fillStyle = highlightRightEdge ? '#F59E0B' : tr.col;
              ctx.fillRect(laneX + x + 6 * scale, cy, w - 12 * scale, 2.5 * scale);
              if (highlightRightEdge) {
                // Amber Ripple-Trim [B] bracket handle on trimmed right edge
                drawRoundedRect(ctx, laneX + x + w - 7 * scale, cy + 8 * scale, 4 * scale, ch - 16 * scale, 2 * scale);
                ctx.fillStyle = '#F59E0B';
                ctx.fill();
              }
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.font = `600 ${Math.round(16 * scale)}px "Plus Jakarta Sans", sans-serif`;
              ctx.fillStyle = '#F8FAFC';
              ctx.fillText(label, laneX + x + 18 * scale, cy + ch * 0.52, w - 34 * scale);
            };
            if (!cutHappened) {
              drawVClip(0, laneW * 0.98, '01 Optical Prism Sequence · 4K 60fps');
            } else {
              const partAW = Math.max(laneW * 0.24, cutX - splitGap * 0.5 - rippleShift);
              const partBX = partAW + (rippleActive ? 6 * scale : splitGap);
              const partBW = Math.max(laneW * 0.25, laneW * 0.98 - partBX - (rippleActive ? rippleShift * 0.45 : 0));
              drawVClip(0, partAW, rippleActive ? '01 Optical Prism · Ripple Trim [B]' : '01 Optical Prism (Part A)', rippleActive);
              drawVClip(partBX, partBW, '01 Optical Prism (Part B) · Razor [C]');
            }
          } else if (ti === 1) {
            drawRoundedRect(ctx, laneX + laneW * 0.05, cy, laneW * 0.88, ch, 8 * scale);
            ctx.fillStyle = tr.bg;
            ctx.fill();
            ctx.strokeStyle = `${tr.col}77`;
            ctx.lineWidth = 1.4 * scale;
            ctx.stroke();
            ctx.fillStyle = tr.col;
            ctx.fillRect(laneX + laneW * 0.05 + 6 * scale, cy, laneW * 0.88 - 12 * scale, 2.5 * scale);

            // Smooth animated golden bezier curve + 3 diamonds + live tracking ring & value
            const kfY0 = cy + ch - 13 * scale;
            const kfPeakH = 20 * scale;
            const kf1 = laneX + laneW * 0.14;
            const kf2 = laneX + laneW * (0.46 + Math.sin(localTimeSec * 1.6) * 0.05);
            const kf3 = laneX + laneW * 0.84;
            ctx.strokeStyle = '#FCD34D';
            ctx.lineWidth = 2.2 * scale;
            ctx.beginPath();
            ctx.moveTo(kf1, kfY0);
            ctx.bezierCurveTo(kf1 + 80 * scale, kfY0, kf2 - 80 * scale, kfY0 - kfPeakH, kf2, kfY0 - kfPeakH);
            ctx.bezierCurveTo(kf2 + 80 * scale, kfY0 - kfPeakH, kf3 - 80 * scale, kfY0, kf3, kfY0);
            ctx.stroke();

            // Live Bezier value tracer directly at playhead X
            const bzT = clamp((phX - kf1) / Math.max(1, kf3 - kf1), 0, 1);
            const bzBell = Math.sin(bzT * Math.PI);
            const liveScaleVal = 1.0 + bzBell * 0.18;
            if (phX >= kf1 && phX <= kf3) {
              const traceY = kfY0 - bzBell * kfPeakH;
              ctx.fillStyle = '#FFFFFF';
              ctx.shadowColor = '#F59E0B';
              ctx.shadowBlur = 10 * scale;
              ctx.beginPath();
              ctx.arc(phX, traceY, 4.8 * scale, 0, Math.PI * 2);
              ctx.fill();
              ctx.shadowBlur = 0;
            }

            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.font = `600 ${Math.round(15 * scale)}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillStyle = '#F8FAFC';
            ctx.fillText('Keyframe Bezier Curve · Scale & Opacity', laneX + laneW * 0.05 + 18 * scale, cy + 9 * scale);

            ctx.textAlign = 'right';
            ctx.font = `700 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
            ctx.fillStyle = '#FDE68A';
            ctx.fillText(`SCALE ${liveScaleVal.toFixed(2)}×`, laneX + laneW * 0.93 - 16 * scale, cy + 10 * scale);

            [
              { x: kf1, y: kfY0 },
              { x: kf2, y: kfY0 - kfPeakH },
              { x: kf3, y: kfY0 },
            ].forEach((kp) => {
              ctx.save();
              ctx.translate(kp.x, kp.y);
              ctx.rotate(Math.PI / 4);
              ctx.fillStyle = '#FDE68A';
              ctx.fillRect(-5.5 * scale, -5.5 * scale, 11 * scale, 11 * scale);
              ctx.restore();
            });
          } else if (ti === 2) {
            drawRoundedRect(ctx, laneX, cy, laneW * 0.98, ch, 8 * scale);
            ctx.fillStyle = tr.bg;
            ctx.fill();
            ctx.strokeStyle = `${tr.col}77`;
            ctx.lineWidth = 1.4 * scale;
            ctx.stroke();
            ctx.fillStyle = tr.col;
            ctx.fillRect(laneX + 6 * scale, cy, laneW * 0.98 - 12 * scale, 2.5 * scale);

            // Clean stereo waveform bars (illuminated bright behind playhead)
            const bars = 76;
            const bStep = (laneW * 0.94) / bars;
            for (let b = 0; b < bars; b++) {
              const norm = b / bars;
              const bx = laneX + 16 * scale + b * bStep;
              const passed = bx <= phX;
              const ducked = (norm > 0.05 && norm < 0.3) || (norm > 0.36 && norm < 0.62) || (norm > 0.68 && norm < 0.92);
              const amp = ducked ? 0.44 : 0.92;
              const bh = (6 + Math.abs(Math.sin(b * 0.72 + localTimeSec * 2.4)) * (ch * 0.46) * amp + beatPulse * 6) * scale;
              ctx.fillStyle = ducked
                ? passed
                  ? 'rgba(52, 211, 153, 0.54)'
                  : 'rgba(52, 211, 153, 0.3)'
                : passed
                  ? 'rgba(52, 211, 153, 0.9)'
                  : 'rgba(52, 211, 153, 0.5)';
              drawRoundedRect(ctx, bx, cy + ch * 0.64 - bh * 0.5, Math.max(2, bStep * 0.55), bh, 2 * scale);
              ctx.fill();
            }

            // Smooth sidechain auto-ducking rubberband curve visually dipping over dialogue
            ctx.strokeStyle = '#A7F3D0';
            ctx.lineWidth = 2.2 * scale;
            ctx.beginPath();
            const steps = 60;
            for (let s = 0; s <= steps; s++) {
              const n = s / steps;
              const dip =
                Math.exp(-Math.pow((n - 0.175) / 0.11, 4)) +
                Math.exp(-Math.pow((n - 0.49) / 0.11, 4)) +
                Math.exp(-Math.pow((n - 0.8) / 0.11, 4));
              const gx = laneX + 12 * scale + n * (laneW * 0.95);
              const gy = cy + ch * (0.38 + Math.min(1, dip) * 0.34);
              if (s === 0) ctx.moveTo(gx, gy);
              else ctx.lineTo(gx, gy);
            }
            ctx.stroke();

            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.font = `600 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
            ctx.fillStyle = '#A7F3D0';
            ctx.fillText('Jade Horizon (01:03) · Auto Sidechain', laneX + 16 * scale, cy + 8 * scale);

            // Live Sidechain Gain Reduction readout pulsing down over VO blocks
            ctx.textAlign = 'right';
            ctx.fillStyle = phOverVo ? '#34D399' : '#94A3B8';
            ctx.fillText(phOverVo ? 'DUCKING -8.0 dB' : 'GAIN 0.0 dB', laneX + laneW * 0.98 - 16 * scale, cy + 8 * scale);
          } else {
            const voBlocks = [
              { s: 0.04, w: 0.27, txt: 'VO 01 · Welcome to StarEdit' },
              { s: 0.35, w: 0.28, txt: 'VO 02 · Razor & Ripple Trim' },
              { s: 0.67, w: 0.27, txt: 'VO 03 · 60 FPS Mixed Export' },
            ];
            voBlocks.forEach((vb) => {
              const isActiveVo = progress >= vb.s && progress <= vb.s + vb.w;
              drawRoundedRect(ctx, laneX + laneW * vb.s, cy, laneW * vb.w, ch, 8 * scale);
              ctx.fillStyle = isActiveVo ? 'rgba(244, 63, 94, 0.24)' : tr.bg;
              ctx.fill();
              ctx.strokeStyle = isActiveVo ? '#FDA4AF' : `${tr.col}88`;
              ctx.lineWidth = (isActiveVo ? 1.8 : 1.4) * scale;
              ctx.stroke();
              ctx.fillStyle = tr.col;
              ctx.fillRect(laneX + laneW * vb.s + 6 * scale, cy, laneW * vb.w - 12 * scale, 2.5 * scale);
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.font = `600 ${Math.round(15 * scale)}px "DM Sans", sans-serif`;
              ctx.fillStyle = '#FFE4E6';
              ctx.fillText(vb.txt, laneX + laneW * vb.s + 16 * scale, cy + ch * 0.52, laneW * vb.w - 28 * scale);
            });
          }
        });

        // Crimson Razor Blade Laser + Optical Cut Flash Spark on V1 slice moment
        if (progress >= 0.2 && progress <= 0.58) {
          const rx = laneX + laneW * 0.44;
          const flashWindow = clamp(1 - Math.abs(progress - 0.36) / 0.1, 0, 1);
          ctx.save();
          ctx.strokeStyle = '#F43F5E';
          ctx.lineWidth = (2.6 + flashWindow * 2.2) * scale;
          ctx.shadowColor = '#F43F5E';
          ctx.shadowBlur = (14 + flashWindow * 18) * scale;
          ctx.beginPath();
          ctx.moveTo(rx, tlTop - 4 * scale);
          ctx.lineTo(rx, tlTop + trackH * 1.12);
          ctx.stroke();

          if (flashWindow > 0.05) {
            const spGrad = ctx.createRadialGradient(rx, tlTop + trackH * 0.5, 0, rx, tlTop + trackH * 0.5, 34 * scale);
            spGrad.addColorStop(0, `rgba(255, 255, 255, ${0.95 * flashWindow})`);
            spGrad.addColorStop(0.4, `rgba(244, 63, 94, ${0.65 * flashWindow})`);
            spGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
            ctx.fillStyle = spGrad;
            ctx.beginPath();
            ctx.arc(rx, tlTop + trackH * 0.5, 34 * scale, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Clean sweeping studio playhead
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.moveTo(phX, tlTop - 4 * scale);
        ctx.lineTo(phX, tlTop + trackH * 4 - 8 * scale);
        ctx.stroke();

        // Subtle interactive cursor guiding the Razor cut on V1
        if (progress >= 0.12 && progress <= 0.56) {
          const rx = laneX + laneW * 0.44;
          const moveT = evaluateEasing(clamp((progress - 0.12) / 0.18, 0, 1), 'expo_out');
          const cStartX = toolStartX + 3 * (toolW + toolGap) + toolW * 0.5;
          const cStartY = barY + 22 * scale;
          const cx = cStartX + (rx + 6 * scale - cStartX) * moveT;
          const cy = cStartY + (tlTop + trackH * 0.52 - cStartY) * moveT;
          const cClick = clamp((progress - 0.34) / 0.12, 0, 1);
          drawStudioCursor(ctx, cx, cy, scale, cClick, '#F43F5E');
        }
      } else if (mode === 'themes_and_fx') {
        // Top Row: All 5 Authentic StarEdit Studio Themes (including Daylight Light!)
        const themes = [
          { name: 'Pitch Black', accent: '#38BDF8', surface: '#070A12', chrome: '#111827', tag: 'OLED True Contrast', isLight: false },
          { name: 'Daylight', accent: '#0284C7', surface: '#F1F5F9', chrome: '#FFFFFF', tag: 'Porcelain Studio', isLight: true },
          { name: 'Liquid Glass', accent: '#60A5FA', surface: '#12223C', chrome: '#1E3459', tag: 'Specular Fluid UI', isLight: false },
          { name: 'Neo-Tokyo', accent: '#F43F5E', surface: '#190E24', chrome: '#2A163B', tag: 'High-Energy Editorial', isLight: false },
          { name: 'Custom RGB', accent: '#34D399', surface: '#0B1E1A', chrome: '#14332C', tag: 'Any Accent & SFX', isLight: false },
        ];
        const activeTheme = Math.floor(progress * themes.length) % themes.length;
        const cardGap = 16 * scale;
        const cardW = (frameW - cardGap * (themes.length - 1)) / themes.length;
        const topRowH = frameH * 0.47;

        themes.forEach((th, i) => {
          const cx = fx + i * (cardW + cardGap);
          const isAct = i === activeTheme;
          const lift = isAct ? -8 * scale : 0;

          drawStudioGlassCard(ctx, cx, fy + lift, cardW, topRowH, 16 * scale, scale, {
            accent: th.accent,
            active: isAct,
            fillTop: th.chrome,
            fillBottom: th.surface,
          });

          // Authentic miniature NLE silhouette inside each theme card
          const pX = cx + 14 * scale;
          const pY = fy + lift + 14 * scale;
          const pW = cardW - 28 * scale;
          const pH = topRowH * 0.45;
          drawRoundedRect(ctx, pX, pY, pW, pH, 9 * scale);
          ctx.fillStyle = th.isLight ? '#E2E8F0' : th.surface;
          ctx.fill();
          ctx.strokeStyle = th.isLight ? 'rgba(15, 23, 42, 0.14)' : `${th.accent}55`;
          ctx.lineWidth = 1 * scale;
          ctx.stroke();

          // Mini sidebar + monitor + timeline blocks inside preview
          ctx.fillStyle = th.isLight ? 'rgba(255, 255, 255, 0.9)' : `${th.accent}24`;
          drawRoundedRect(ctx, pX + 7 * scale, pY + 7 * scale, pW * 0.24, pH - 14 * scale, 4 * scale);
          ctx.fill();
          ctx.fillStyle = th.isLight ? '#0F172A' : `${th.accent}44`;
          drawRoundedRect(ctx, pX + pW * 0.24 + 12 * scale, pY + 7 * scale, pW * 0.76 - 19 * scale, pH * 0.56 - 7 * scale, 4 * scale);
          ctx.fill();
          ctx.fillStyle = th.accent;
          drawRoundedRect(ctx, pX + pW * 0.24 + 12 * scale, pY + pH * 0.65, pW * 0.46, pH * 0.22, 3.5 * scale);
          ctx.fill();

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = `700 ${Math.round(20 * scale)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillStyle = th.isLight ? '#0F172A' : '#FFFFFF';
          ctx.fillText(th.name, cx + 16 * scale, fy + lift + topRowH * 0.59, cardW - 32 * scale);

          ctx.font = `600 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = th.accent;
          ctx.fillText(th.tag, cx + 16 * scale, fy + lift + topRowH * 0.78, cardW - 32 * scale);
        });

        // Bottom Deck: Broadcast 3-Way Color Wheels + Live Animated RGB Parade Scope + Specs
        const botY = fy + topRowH + 22 * scale;
        const botH = frameH - topRowH - 22 * scale;
        const curAccent = themes[activeTheme].accent;
        drawStudioGlassCard(ctx, fx, botY, frameW, botH, 20 * scale, scale, {
          accent: curAccent,
          active: true,
        });

        const wheelR = Math.min(botH * 0.31, 54 * scale);
        const wheels = [
          { label: 'LIFT', col: '#38BDF8', angle: localTimeSec * 1.15, dist: 0.38 },
          { label: 'GAMMA', col: '#A78BFA', angle: localTimeSec * 0.9 + 2.1, dist: 0.32 },
          { label: 'GAIN', col: '#34D399', angle: localTimeSec * 1.25 + 4.0, dist: 0.44 },
        ];
        wheels.forEach((w, idx) => {
          const wcx = fx + (116 + idx * 168) * scale;
          const wcy = botY + botH * 0.4;
          drawBroadcastColorWheel(ctx, wcx, wcy, wheelR, w.angle, w.dist, w.label, w.col, scale);
        });

        // Vertical hairline divider 1 (between Wheels and Live RGB Parade Scope)
        const divX1 = fx + 556 * scale;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fillRect(divX1, botY + 24 * scale, 1.2 * scale, botH - 48 * scale);

        // Live Broadcast 3-Channel RGB Parade Scope reacting to wheel vectors
        const scopeX = divX1 + 26 * scale;
        const scopeY = botY + 24 * scale;
        const scopeW = 310 * scale;
        const scopeH = botH - 48 * scale;
        drawRoundedRect(ctx, scopeX, scopeY, scopeW, scopeH, 12 * scale);
        ctx.fillStyle = 'rgba(5, 8, 16, 0.92)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1 * scale;
        ctx.stroke();

        // Scope IRE horizontal graticules (25 / 50 / 75 IRE)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        for (let g = 1; g <= 3; g++) {
          const gy = scopeY + (scopeH * g) / 4;
          ctx.beginPath();
          ctx.moveTo(scopeX + 8 * scale, gy);
          ctx.lineTo(scopeX + scopeW - 8 * scale, gy);
          ctx.stroke();
        }

        const rgbChannels = [
          { col: 'rgba(248, 113, 113, 0.85)', fill: 'rgba(248, 113, 113, 0.18)', phase: wheels[0].angle, label: 'R' },
          { col: 'rgba(74, 222, 128, 0.85)', fill: 'rgba(74, 222, 128, 0.18)', phase: wheels[1].angle, label: 'G' },
          { col: 'rgba(96, 165, 250, 0.9)', fill: 'rgba(96, 165, 250, 0.2)', phase: wheels[2].angle, label: 'B' },
        ];
        const chW = (scopeW - 28 * scale) / 3;
        rgbChannels.forEach((ch, ci) => {
          const bx = scopeX + 10 * scale + ci * (chW + 4 * scale);
          ctx.save();
          ctx.beginPath();
          const pts = 22;
          for (let p = 0; p <= pts; p++) {
            const t = p / pts;
            const px = bx + t * chW;
            const wave =
              0.46 +
              Math.sin(t * Math.PI * 2.5 + ch.phase) * 0.18 +
              Math.cos(t * Math.PI * 5 + localTimeSec * 2.2 + ci) * 0.1 +
              beatPulse * 0.06;
            const py = scopeY + scopeH * clamp(1 - wave, 0.16, 0.86);
            if (p === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = ch.col;
          ctx.lineWidth = 2 * scale;
          ctx.stroke();
          ctx.lineTo(bx + chW, scopeY + scopeH - 8 * scale);
          ctx.lineTo(bx, scopeY + scopeH - 8 * scale);
          ctx.closePath();
          ctx.fillStyle = ch.fill;
          ctx.fill();
          ctx.restore();

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = `700 ${Math.round(11 * scale)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = ch.col;
          ctx.fillText(ch.label, bx + 4 * scale, scopeY + 8 * scale);
        });

        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.font = `600 ${Math.round(11 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
        ctx.fillText('RGB PARADE · LIVE', scopeX + scopeW - 10 * scale, scopeY + 8 * scale);

        // Right editorial spec block neatly positioned beside RGB Parade
        const specX = scopeX + scopeW + 28 * scale;
        const specW = fx + frameW - specX - 28 * scale;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `600 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = curAccent;
        ctx.fillText('COLOR GRADE · SHADERS · 3D', specX, botY + botH * 0.17, specW);

        ctx.font = `700 ${Math.round(25 * scale)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText('WebGL2, 3D & .cube LUTs', specX, botY + botH * 0.35, specW);

        ctx.font = `500 ${Math.round(17.5 * scale)}px "DM Sans", sans-serif`;
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText('Real-time scopes & live theme palettes synced at 60 FPS.', specX, botY + botH * 0.62, specW);
      } else {
        // 'workflow_pipeline' — Architectural 4-Stage GPU Pipeline with Cascading Glow + Micro-Visuals
        const stages = [
          { num: '01', title: 'Ingest & Voice', sub: 'MP3 · Plates · AI TTS', col: '#38BDF8' },
          { num: '02', title: 'Multi-Track', sub: 'Razor · Keyframes · Duck', col: '#F59E0B' },
          { num: '03', title: '5-Pass GPU', sub: 'WebGL2 · 3D · Color Grade', col: '#A78BFA' },
          { num: '04', title: 'Export & MCP', sub: '60 FPS Mix · 44 AI Tools', col: '#34D399' },
        ];
        const gap = 36 * scale;
        const nodeW = (frameW - gap * 3) / 4;
        const nodeH = frameH * 0.62;
        const ny = fy + 8 * scale;
        const activeStageIdx = Math.min(3, Math.floor(progress * 4));

        // Clean optical fiber-optic signal beams between monolith cards
        for (let i = 0; i < 3; i++) {
          const x1 = fx + i * (nodeW + gap) + nodeW;
          const x2 = x1 + gap;
          const my = ny + nodeH * 0.5;

          const beamGrad = ctx.createLinearGradient(x1, my, x2, my);
          beamGrad.addColorStop(0, `${stages[i].col}66`);
          beamGrad.addColorStop(1, `${stages[i + 1].col}66`);
          ctx.strokeStyle = beamGrad;
          ctx.lineWidth = 2.2 * scale;
          ctx.beginPath();
          ctx.moveTo(x1, my);
          ctx.lineTo(x2, my);
          ctx.stroke();

          // Dual traveling light packets per bridge
          for (let pk = 0; pk < 2; pk++) {
            const pulseT = (((localTimeSec * 1.45 - i * 0.22 + pk * 0.5) % 1) + 1) % 1;
            const px = x1 + pulseT * gap;
            ctx.save();
            ctx.fillStyle = pk === 0 ? '#FFFFFF' : stages[i].col;
            ctx.shadowColor = stages[i].col;
            ctx.shadowBlur = 12 * scale;
            ctx.beginPath();
            ctx.arc(px, my, (pk === 0 ? 4.5 : 3.2) * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        stages.forEach((st, i) => {
          const nx = fx + i * (nodeW + gap);
          const sEnter = evaluateEasing(clamp((localTimeSec - i * 0.08) / 0.34, 0, 1), 'expo_out');
          const isAct = i === activeStageIdx;
          ctx.save();
          ctx.globalAlpha = sEnter * env;
          const liftY = (1 - sEnter) * 18 * scale + (isAct ? -5 * scale : 0);
          drawStudioGlassCard(ctx, nx, ny + liftY, nodeW, nodeH, 20 * scale, scale, {
            accent: st.col,
            active: isAct,
          });

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = `800 ${Math.round(44 * scale)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = st.col;
          ctx.fillText(st.num, nx + 26 * scale, ny + liftY + 24 * scale);

          // Bespoke animated micro-visual icon in top-right corner of each monolith card
          const vx = nx + nodeW - 76 * scale;
          const vy = ny + liftY + 26 * scale;
          if (i === 0) {
            // Audio/voice equalizer bars
            for (let b = 0; b < 5; b++) {
              const bh = (8 + Math.abs(Math.sin(localTimeSec * 6.5 + b * 0.9)) * 24) * scale;
              ctx.fillStyle = st.col;
              drawRoundedRect(ctx, vx + b * 10 * scale, vy + (34 * scale - bh) * 0.5, 5.5 * scale, bh, 2.5 * scale);
              ctx.fill();
            }
          } else if (i === 1) {
            // Miniature staggered multi-track bars + sweeping playhead
            const barSpecs = [
              { x: 0, w: 32, y: 4 },
              { x: 10, w: 38, y: 15 },
              { x: 4, w: 28, y: 26 },
            ];
            barSpecs.forEach((bs) => {
              drawRoundedRect(ctx, vx + bs.x * scale, vy + bs.y * scale, bs.w * scale, 7 * scale, 3 * scale);
              ctx.fillStyle = `${st.col}66`;
              ctx.fill();
            });
            const mpX = vx + (((localTimeSec * 0.9) % 1) * 48) * scale;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(mpX, vy + 1 * scale, 1.8 * scale, 34 * scale);
          } else if (i === 2) {
            // 5 stacked isometric translucent GPU shader planes breathing vertically
            for (let pl = 4; pl >= 0; pl--) {
              const py = vy + 6 * scale + pl * 6.2 * scale + Math.sin(localTimeSec * 3.2 + pl * 0.5) * 1.4 * scale;
              ctx.beginPath();
              ctx.moveTo(vx + 24 * scale, py);
              ctx.lineTo(vx + 46 * scale, py + 6 * scale);
              ctx.lineTo(vx + 24 * scale, py + 12 * scale);
              ctx.lineTo(vx + 2 * scale, py + 6 * scale);
              ctx.closePath();
              ctx.fillStyle = pl === 0 ? `${st.col}AA` : `${st.col}33`;
              ctx.fill();
              ctx.strokeStyle = `${st.col}CC`;
              ctx.lineWidth = 1 * scale;
              ctx.stroke();
            }
          } else {
            // Animated 60fps circular radial export ring
            const rcx = vx + 24 * scale;
            const rcy = vy + 18 * scale;
            const rr = 16 * scale;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 3.2 * scale;
            ctx.beginPath();
            ctx.arc(rcx, rcy, rr, 0, Math.PI * 2);
            ctx.stroke();

            ctx.strokeStyle = st.col;
            ctx.lineWidth = 3.2 * scale;
            ctx.beginPath();
            ctx.arc(rcx, rcy, rr, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * clamp(0.25 + progress * 0.75, 0.25, 1));
            ctx.stroke();

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `700 ${Math.round(10 * scale)}px "JetBrains Mono", monospace`;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText('60', rcx, rcy);
          }

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = `800 ${Math.round(28 * scale)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(st.title, nx + 26 * scale, ny + liftY + nodeH * 0.44, nodeW - 52 * scale);

          ctx.font = `500 ${Math.round(19 * scale)}px "DM Sans", sans-serif`;
          ctx.fillStyle = '#E2E8F0';
          ctx.fillText(st.sub, nx + 26 * scale, ny + liftY + nodeH - 54 * scale, nodeW - 52 * scale);
          ctx.restore();
        });

        // Clean UNBOXED editorial ecosystem strip below (hairline dividers only — zero visual clutter!)
        const stripY = ny + nodeH + 34 * scale;
        const caps = [
          { tag: 'AI SKILLS & DSP', label: 'Auto-Reframe · PCM Beats', col: '#38BDF8' },
          { tag: 'SCRIPT EDITING', label: 'Text-Synced Voice & Subs', col: '#A78BFA' },
          { tag: 'PRO COLOR & 3D', label: '3-Way Wheels · RGB Parade', col: '#F59E0B' },
          { tag: 'CODE & VIDEO', label: '60 FPS WebM · TypeScript .tsx', col: '#34D399' },
        ];
        const colW = frameW / 4;
        caps.forEach((cap, idx) => {
          const cx = fx + idx * colW;
          if (idx > 0) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.fillRect(cx, stripY + 4 * scale, 1.2 * scale, 46 * scale);
          }
          const padX = idx === 0 ? 6 * scale : 24 * scale;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = `700 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = cap.col;
          ctx.fillText(cap.tag, cx + padX, stripY + 2 * scale, colW - 34 * scale);

          ctx.font = `600 ${Math.round(18 * scale)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillStyle = '#F1F5F9';
          ctx.fillText(cap.label, cx + padX, stripY + 24 * scale, colW - 34 * scale);
        });
      }
      ctx.restore();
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

      const lineH = fontPx * layout.fitRatio * 1.36;
      const barH = isTwoLine ? Math.max(88 * scale, lineH * 2 + 24 * scale) : 62 * scale;
      const barW = Math.min(sw * 0.96, badgeW + drawWordsW + 58 * scale);
      const barX = width * 0.5 - barW * 0.5;
      const barY = anchorBottomY - barH + (1 - enter) * 10 * scale;

      // Smoked Obsidian Cinema Broadcast Subtitle Bar
      drawStudioGlassCard(ctx, barX, barY, barW, barH, 13 * scale, scale, {
        accent,
        active: false,
        fillTop: 'rgba(13, 14, 18, 0.90)',
        fillBottom: 'rgba(7, 8, 11, 0.95)',
      });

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
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(barX + badgeW, barY + 14 * scale, 1.2 * scale, barH - 28 * scale);

      // Phrase-locked word-by-word karaoke highlight across 1 or 2 balanced broadcast lines
      const textAreaX = barX + badgeW + 22 * scale;
      const totalBlockH = layout.lines.length * lineH;
      const firstLineCenterY = barY + (barH - totalBlockH) * 0.5 + lineH * 0.5;

      layout.lines.forEach((wordIndices, lineIdx) => {
        const lineY = firstLineCenterY + lineIdx * lineH;
        let cursorX = textAreaX;
        wordIndices.forEach((idx) => {
          const word = words[idx];
          const wScaled = wordWidths[idx] * layout.fitRatio;
          const isActive = idx === activeIdx;

          if (isActive) {
            const pillPadX = 4.5 * scale;
            const pillH = fontPx * layout.fitRatio * 1.16;
            drawRoundedRect(
              ctx,
              cursorX - pillPadX,
              lineY - pillH * 0.5,
              wScaled + pillPadX * 2,
              pillH,
              5.5 * scale,
            );
            ctx.fillStyle = `${accent}26`;
            ctx.fill();
            ctx.strokeStyle = `${accent}88`;
            ctx.lineWidth = 1.0 * scale;
            ctx.stroke();

            ctx.font = `700 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillStyle = '#FFFFFF';
          } else {
            ctx.font = `600 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillStyle = idx < activeIdx ? '#F8FAFC' : 'rgba(203, 213, 225, 0.66)';
          }
          ctx.fillText(word, cursorX, lineY, wScaled);
          cursorX += wScaled + spaceW * layout.fitRatio;
        });
      });

      // Subtle spoken progress hairline along inner bottom rim of subtitle bar
      const spokenProg = clamp(localTimeSec / Math.max(0.2, durationSec), 0, 1);
      const rimPad = 16 * scale;
      ctx.fillStyle = `${accent}88`;
      drawRoundedRect(ctx, barX + rimPad, barY + barH - 3 * scale, (barW - rimPad * 2) * spokenProg, 2 * scale, 1 * scale);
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
