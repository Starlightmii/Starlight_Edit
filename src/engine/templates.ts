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
  category: 'Typography' | 'Glass & UI' | 'Data & 3D' | 'Audio & Captions' | 'Framing';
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
  {
    id: 'cinema_title',
    name: 'Cinema Title Card',
    category: 'Typography',
    description: 'Clean unboxed film title card with Cormorant/Cinzel/Plus Jakarta typography, optional sigil, and descender-safe hairline.',
    defaultProps: {
      eyebrow: 'A FILM BY',
      line1: 'starlight',
      line2: '',
      subtitle: '',
      creditsLine: '',
      sigil: '✦',
      fontStyle: 'editorial',
      accentColor: '#D5CEE4',
      textColor: '#F5F3FF',
      showDivider: false,
      scrimOpacity: 0.35,
      yRatio: 0.5,
      align: 'center',
      sizeScale: 1.0,
    },
  },
  {
    id: 'cinema_lyric',
    name: 'Cinema Kinetic Lyric',
    category: 'Audio & Captions',
    description: 'Unboxed AE-style word-synced lyric choreography (no pill, no waveform) with ghost echo and smooth mask/spring motion.',
    defaultProps: {
      eyebrow: '',
      text: 'I am levitating',
      wordTimings: [],
      ghostWord: '',
      accentColor: '#2DD4BF',
      textColor: '#F5F3FF',
      fontStyle: 'editorial',
      animation: 'mask_rise',
      yRatio: 0.54,
      align: 'center',
      sizeScale: 1.0,
      showEcho: false,
      scrimOpacity: 0.25,
    },
  },
  {
    id: 'amv_kinetic_card',
    name: 'AMV Kinetic Card',
    category: 'Typography',
    description: 'Swiss × anime AMV kinetic card with clip-mask slice reveal, monumental hollow outline echo, optical cyan/lavender snap, optional ring pulse & corner brackets.',
    defaultProps: {
      kicker: 'I AM',
      text: 'LEVITATING',
      subtext: '',
      outlineEcho: true,
      fontStyle: 'monumental',
      align: 'center',
      yRatio: 0.5,
      sizeScale: 1.0,
      accentColor: '#2DD4BF',
      textColor: '#F5F3FF',
      ringPulse: false,
      showBrackets: false,
      scrimOpacity: 0.24,
    },
  },
  {
    id: 'cinema_scope',
    name: 'Cinema Scope Gate',
    category: 'Framing',
    description: 'Anamorphic widescreen letterbox bars with whisper-thin hairline edge that snaps sharply open on the drop.',
    defaultProps: {
      barRatio: 0.068,
      openAtSec: 3.2,
      openDurSec: 0.26,
      color: '#04050A',
      edgeTint: '#D5CEE4',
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
function computeClipEnvelope(
  localTimeSec: number,
  durationSec: number,
  fadeIn = 0.28,
  fadeOut = 0.24,
  enterEasing: 'expo_out' | `cubic-bezier(${string})` = 'expo_out',
  exitEasing: 'cubic_in_out' | `cubic-bezier(${string})` = 'cubic_in_out',
): number {
  const inEnv = evaluateEasing(clamp(localTimeSec / Math.max(0.05, fadeIn), 0, 1), enterEasing);
  const outEnv = evaluateEasing(clamp((durationSec - localTimeSec) / Math.max(0.05, fadeOut), 0, 1), exitEasing);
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

const TEXT_WIDTH_CACHE = new Map<string, number>();

function measureTextCached(
  ctx: CanvasRenderingContext2D,
  fontSpec: string,
  trackKey: string,
  text: string,
): number {
  const key = `${fontSpec}|${trackKey}|${text}`;
  const hit = TEXT_WIDTH_CACHE.get(key);
  if (hit !== undefined) return hit;
  const w = ctx.measureText(text).width;
  if (TEXT_WIDTH_CACHE.size > 2048) {
    TEXT_WIDTH_CACHE.clear();
  }
  TEXT_WIDTH_CACHE.set(key, w);
  return w;
}

function normalizeWordToken(word: string): string {
  return word.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function drawDiagonalGlintOnText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  textW: number,
  fontPx: number,
  progress01: number,
  accentHex: string,
  maxAlpha: number,
): void {
  const t = clamp(progress01, 0, 1);
  if (t <= 0 || t >= 1 || textW <= 1) return;
  const gEnv = Math.sin(t * Math.PI);
  const halfBand = Math.max(24, textW * 0.28);
  const gx = centerX - textW * 0.5 - halfBand + t * (textW + halfBand * 2);
  const tiltY = fontPx * 0.45;
  const grad = ctx.createLinearGradient(gx - halfBand, y - tiltY, gx + halfBand, y + tiltY);
  grad.addColorStop(0, 'rgba(255, 253, 248, 0)');
  grad.addColorStop(0.38, accentHex);
  grad.addColorStop(0.5, '#FFFDF8');
  grad.addColorStop(0.62, accentHex);
  grad.addColorStop(1, 'rgba(255, 253, 248, 0)');
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.globalAlpha = ctx.globalAlpha * maxAlpha * gEnv;
  ctx.fillStyle = grad;
  ctx.fillText(text, centerX, y);
  ctx.restore();
}

function fillTextCrisp(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fillStyle: string | CanvasGradient,
  isPlaying: boolean,
  shadowColor: string,
  shadowBlurPx: number,
  shadowOffsetYPx: number,
  maxWidth?: number,
): void {
  if (isPlaying) {
    // Fast hardware drop-shadow substitute during live playback (avoids CPU Gaussian shadowBlur stalls in Gecko/Skia)
    const prevAlpha = ctx.globalAlpha;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
    ctx.globalAlpha = prevAlpha * 0.82;
    const dy = Math.max(1.5, shadowOffsetYPx);
    if (maxWidth !== undefined) {
      ctx.fillText(text, x, y + dy, maxWidth);
    } else {
      ctx.fillText(text, x, y + dy);
    }
    ctx.globalAlpha = prevAlpha;
    ctx.fillStyle = fillStyle;
    if (maxWidth !== undefined) {
      ctx.fillText(text, x, y, maxWidth);
    } else {
      ctx.fillText(text, x, y);
    }
  } else {
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur = shadowBlurPx;
    ctx.shadowOffsetY = shadowOffsetYPx;
    ctx.fillStyle = fillStyle;
    if (maxWidth !== undefined) {
      ctx.fillText(text, x, y, maxWidth);
    } else {
      ctx.fillText(text, x, y);
    }
  }
}

export interface TemplateRenderContext {
  width: number;
  height: number;
  aspect: AspectRatioKey;
  localTimeSec: number;
  durationSec: number;
  beatPulse: number;
  bassEnergy: number;
  isPlaying?: boolean;
}

export function renderMotionTemplate(
  ctx: CanvasRenderingContext2D,
  templateId: string,
  props: Record<string, unknown>,
  rc: TemplateRenderContext,
): void {
  const { width, height, aspect, localTimeSec, durationSec, beatPulse, bassEnergy } = rc;
  const isPlaying = Boolean(rc.isPlaying);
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
        const showBeam = props.showDivider === true;
        if (showBeam && sinceSlam < 1.1) {
          const flareEnv = Math.sin(clamp(sinceSlam / 1.1, 0, 1) * Math.PI);
          const flareW = (isLeftEditorial ? sw * 0.48 : sw * 0.62) * (0.6 + sinceSlam * 0.45);
          const flareOriginX = isLeftEditorial ? anchorX + flareW * 0.38 : width * 0.5;
          const beamY = y2 + h2Px * 0.64; // Strictly below text descenders, never across glyphs!
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          const flGrad = ctx.createLinearGradient(
            flareOriginX - flareW * 0.5,
            beamY,
            flareOriginX + flareW * 0.5,
            beamY,
          );
          flGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
          flGrad.addColorStop(0.35, `${accent}77`);
          flGrad.addColorStop(0.5, `rgba(255, 250, 240, ${0.88 * flareEnv})`);
          flGrad.addColorStop(0.65, `${accent}77`);
          flGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = flGrad;
          ctx.fillRect(flareOriginX - flareW * 0.5, beamY - 1.5 * scale, flareW, 3.0 * scale);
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

    case 'cinema_title': {
      const eyebrow = String(props.eyebrow ?? '').trim();
      const line1 = String(props.line1 ?? 'starlight').trim();
      const line2 = String(props.line2 ?? '').trim();
      const subtitle = String(props.subtitle ?? '').trim();
      const creditsLine = String(props.creditsLine ?? '').trim();
      const sigil = String(props.sigil ?? '').trim();
      const fontStyle = String(props.fontStyle ?? 'editorial');
      const textColor = String(props.textColor ?? '#F5F3FF');
      const showDivider = Boolean(props.showDivider);
      const scrimOpacity = typeof props.scrimOpacity === 'number' ? clamp(props.scrimOpacity, 0, 0.85) : 0.3;
      const yRatio = typeof props.yRatio === 'number' ? clamp(props.yRatio, 0.12, 0.9) : 0.5;
      const align = props.align === 'left' ? 'left' : props.align === 'right' ? 'right' : 'center';
      const minSizeScale =
        typeof props.minSizeScale === 'number' && Number.isFinite(props.minSizeScale)
          ? clamp(props.minSizeScale, 0.2, 1.0)
          : 0.26;
      const sz = typeof props.sizeScale === 'number' ? clamp(props.sizeScale, minSizeScale, 2.2) : 1.0;

      const env = computeClipEnvelope(
        localTimeSec,
        durationSec,
        0.55,
        0.6,
        'cubic-bezier(0.16, 1, 0.3, 1)',
        'cubic-bezier(0.7, 0, 0.84, 0)',
      );
      const enter = evaluateEasing(
        clamp(localTimeSec / Math.min(1.1, Math.max(0.4, durationSec * 0.35)), 0, 1),
        'cubic-bezier(0.16, 1, 0.3, 1)',
      );
      const anchorX = align === 'left' ? sx + sw * 0.04 : align === 'right' ? sx + sw * 0.96 : width * 0.5;
      const centerY = height * yRatio;
      const displayFamily =
        fontStyle === 'monumental'
          ? '"Cinzel", "Cormorant Garamond", Georgia, serif'
          : fontStyle === 'modern'
            ? '"Plus Jakarta Sans", "DM Sans", sans-serif'
            : '"Cormorant Garamond", "Cinzel", Georgia, serif';

      ctx.save();
      ctx.globalAlpha = env;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';

      // Soft radial legibility feather (never a box or hard edge!)
      if (scrimOpacity > 0.02) {
        const sc = ctx.createRadialGradient(
          anchorX,
          centerY,
          Math.min(width, height) * 0.04,
          anchorX,
          centerY,
          Math.max(width, height) * 0.34,
        );
        sc.addColorStop(0, `rgba(6, 7, 14, ${scrimOpacity * env})`);
        sc.addColorStop(1, 'rgba(6, 7, 14, 0)');
        ctx.fillStyle = sc;
        ctx.fillRect(0, 0, width, height);
      }

      const h1Px = Math.round(108 * scale * sz);
      if (sigil) {
        const sigY = centerY - h1Px * (eyebrow ? 0.96 : 0.72);
        const breath = 0.5 + 0.5 * Math.sin(localTimeSec * 2.1);
        const pulse = 0.86 + 0.14 * breath + beatPulse * 0.22;
        const haloR = 46 * scale * sz * pulse;
        ctx.save();
        const halo = ctx.createRadialGradient(anchorX, sigY, 1, anchorX, sigY, haloR);
        halo.addColorStop(0, `${accent}94`);
        halo.addColorStop(0.42, `${accent}26`);
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(anchorX, sigY, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Delicate diagonal hairline diamond sparkle confined strictly above text
        const maxSafeRay = Math.min(28 * scale * sz * (0.88 + 0.16 * breath), Math.max(8, h1Px * 0.26));
        const diagRay = maxSafeRay * 0.82;
        const innerOff = Math.max(3, 6 * scale * sz);
        const sparkleAlpha = clamp(env * enter * (0.34 + 0.26 * breath + beatPulse * 0.14), 0, 0.72);
        ctx.save();
        ctx.translate(anchorX, sigY);
        ctx.rotate(Math.sin(localTimeSec * 0.65) * 0.08);
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(0.75, 1.0 * scale * sz);
        for (let k = 0; k < 4; k++) {
          ctx.save();
          ctx.rotate(Math.PI / 4 + k * (Math.PI / 2));
          const rayGrad = ctx.createLinearGradient(innerOff, 0, innerOff + diagRay, 0);
          rayGrad.addColorStop(0, '#FFFDF8');
          rayGrad.addColorStop(0.48, accent);
          rayGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.globalAlpha = sparkleAlpha;
          ctx.strokeStyle = rayGrad;
          ctx.beginPath();
          ctx.moveTo(innerOff, 0);
          ctx.lineTo(innerOff + diagRay, 0);
          ctx.stroke();
          ctx.restore();
        }
        const dRad = (15 + 3.5 * breath) * scale * sz;
        ctx.globalAlpha = env * enter * (0.18 + 0.14 * breath);
        ctx.strokeStyle = accent;
        ctx.lineWidth = Math.max(0.7, 0.85 * scale * sz);
        ctx.beginPath();
        ctx.moveTo(0, -dRad);
        ctx.lineTo(dRad, 0);
        ctx.lineTo(0, dRad);
        ctx.lineTo(-dRad, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();

        ctx.font = `400 ${Math.round(30 * scale * sz)}px "Cinzel", "Noto Sans Symbols 2", serif`;
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = env * enter;
        ctx.fillText(sigil, anchorX, sigY);
        ctx.restore();
      }

      if (eyebrow) {
        ctx.save();
        ctx.font = `500 ${Math.round(16 * scale * sz)}px "Plus Jakarta Sans", "DM Sans", sans-serif`;
        ctx.fillStyle = `${accent}E6`;
        ctx.globalAlpha = env * enter * 0.92;
        if ('letterSpacing' in ctx) {
          (ctx as unknown as { letterSpacing: string }).letterSpacing = `${(6 * scale * sz).toFixed(1)}px`;
        }
        ctx.fillText(eyebrow.toUpperCase(), anchorX, centerY - h1Px * 0.62 - (1 - enter) * 12 * scale);
        ctx.restore();
      }

      if (line1) {
        const isGoldHero = textColor.trim().toLowerCase() === '#f3ddb5';
        if (isGoldHero) {
          ctx.save();
          ctx.font = `${fontStyle === 'modern' ? '600' : '500'} ${h1Px}px ${displayFamily}`;
          if ('letterSpacing' in ctx) {
            const baseTrack = fontStyle === 'monumental' ? 14 : fontStyle === 'modern' ? 6 : 8;
            (ctx as unknown as { letterSpacing: string }).letterSpacing = `${(baseTrack * scale * sz).toFixed(1)}px`;
          }
          const haloW = Math.min(sw * 0.92, ctx.measureText(line1).width);
          const haloRx = Math.max(120 * scale * sz, haloW * 0.72);
          const haloAlpha = (isPlaying ? 0.11 : 0.18) * env * enter;
          ctx.translate(
            align === 'left'
              ? anchorX + haloW * 0.5
              : align === 'right'
                ? anchorX - haloW * 0.5
                : anchorX,
            centerY,
          );
          ctx.scale(1, 0.42);
          const gHalo = ctx.createRadialGradient(0, 0, 1, 0, 0, haloRx);
          gHalo.addColorStop(0, `rgba(243, 221, 181, ${haloAlpha})`);
          gHalo.addColorStop(0.5, `rgba(243, 221, 181, ${haloAlpha * 0.42})`);
          gHalo.addColorStop(1, 'rgba(243, 221, 181, 0)');
          ctx.fillStyle = gHalo;
          ctx.beginPath();
          ctx.arc(0, 0, haloRx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, centerY - h1Px * 0.78, width, h1Px * 1.62);
        ctx.clip();
        ctx.font = `${fontStyle === 'modern' ? '600' : '500'} ${h1Px}px ${displayFamily}`;
        if ('letterSpacing' in ctx) {
          const baseTrack = fontStyle === 'monumental' ? 14 : fontStyle === 'modern' ? 6 : 8;
          const trackSettle = isPlaying ? 1 : evaluateEasing(clamp(localTimeSec / 0.68, 0, 1), 'expo_out');
          const trackPx = Math.round(baseTrack * scale * sz + h1Px * 0.26 * (1 - trackSettle));
          (ctx as unknown as { letterSpacing: string }).letterSpacing = `${trackPx}px`;
        }
        const slide = (1 - enter) * h1Px * 0.55;
        fillTextCrisp(
          ctx,
          line1,
          anchorX,
          centerY + slide,
          textColor,
          isPlaying,
          'rgba(0, 0, 0, 0.72)',
          24 * scale,
          Math.max(2, 6 * Math.min(1, sz)) * scale,
          sw * 0.92,
        );

        // Restrained metallic specular light-sweep glint across line1 glyphs (0.65s -> 2.15s)
        if (localTimeSec > 0.65 && localTimeSec < 2.15) {
          const glintRaw = clamp((localTimeSec - 0.65) / 1.5, 0, 1);
          const glintT = evaluateEasing(glintRaw, 'cubic_in_out');
          const glintEnv = Math.sin(glintRaw * Math.PI);
          const measuredLineW = Math.min(ctx.measureText(line1).width, sw * 0.92);
          const lineStartX =
            align === 'left'
              ? anchorX
              : align === 'right'
                ? anchorX - measuredLineW
                : anchorX - measuredLineW * 0.5;
          const bandHalfW = Math.max(48 * scale * sz, Math.min(180 * scale, measuredLineW * 0.28));
          const gx = lineStartX - bandHalfW + glintT * (measuredLineW + bandHalfW * 2);
          const tiltY = h1Px * 0.45;
          const glintGrad = ctx.createLinearGradient(
            gx - bandHalfW,
            centerY - tiltY,
            gx + bandHalfW,
            centerY + tiltY,
          );
          glintGrad.addColorStop(0, 'rgba(255, 253, 248, 0)');
          glintGrad.addColorStop(0.38, accent);
          glintGrad.addColorStop(0.5, '#FFFDF8');
          glintGrad.addColorStop(0.62, accent);
          glintGrad.addColorStop(1, 'rgba(255, 253, 248, 0)');
          ctx.save();
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.globalAlpha = env * 0.38 * glintEnv;
          ctx.fillStyle = glintGrad;
          ctx.fillText(line1, anchorX, centerY + slide, sw * 0.92);
          ctx.restore();
        }
        ctx.restore();
      }

      let cursorY = centerY + h1Px * 0.68; // Clears 'g'/'y'/'p' descenders generously!
      if (line2) {
        const h2Px = Math.round(52 * scale * sz);
        ctx.save();
        ctx.font = `italic 500 ${h2Px}px "Cormorant Garamond", Georgia, serif`;
        ctx.globalAlpha = env * clamp((localTimeSec - 0.18) / 0.65, 0, 1);
        fillTextCrisp(
          ctx,
          line2,
          anchorX,
          cursorY + h2Px * 0.25 + (1 - enter) * 16 * scale,
          accent,
          isPlaying,
          'rgba(0, 0, 0, 0.65)',
          16 * scale,
          2 * scale,
          sw * 0.9,
        );
        ctx.restore();
        cursorY += h2Px * 0.95;
      }

      if (showDivider) {
        const divProg = evaluateEasing(
          clamp((localTimeSec - 0.25) / 0.7, 0, 1),
          'cubic-bezier(0.16, 1, 0.3, 1)',
        );
        const fullW = 200 * scale * sz;
        const lineW = fullW * divProg;
        const centerDivX =
          align === 'left'
            ? anchorX + fullW * 0.5
            : align === 'right'
              ? anchorX - fullW * 0.5
              : anchorX;
        const divY = cursorY + 10 * scale;
        if (lineW > 1) {
          const lx = centerDivX - lineW * 0.5;
          const grad = ctx.createLinearGradient(lx, 0, lx + lineW, 0);
          grad.addColorStop(0, 'rgba(255,255,255,0)');
          grad.addColorStop(0.5, `${accent}D9`);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(lx, divY, lineW, Math.max(1, 1.4 * scale));

          // Tiny crisp diamond glint at divider center (strictly below descenders!)
          const dR = Math.max(2.2, 4.0 * scale * sz) * divProg;
          const dMidY = divY + Math.max(1, 1.4 * scale) * 0.5;
          ctx.save();
          ctx.globalAlpha = env * divProg * 0.92;
          ctx.fillStyle = '#FFFDF8';
          ctx.beginPath();
          ctx.moveTo(centerDivX, dMidY - dR);
          ctx.lineTo(centerDivX + dR, dMidY);
          ctx.lineTo(centerDivX, dMidY + dR);
          ctx.lineTo(centerDivX - dR, dMidY);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        cursorY += 28 * scale;
      }

      if (subtitle) {
        ctx.save();
        const subPx = Math.round(Math.max(12 * scale, 18 * scale * sz));
        ctx.font = `500 ${subPx}px "Plus Jakarta Sans", "DM Sans", sans-serif`;
        if ('letterSpacing' in ctx) {
          (ctx as unknown as { letterSpacing: string }).letterSpacing = `${(Math.max(2.2, 5 * sz) * scale).toFixed(1)}px`;
        }
        fillTextCrisp(
          ctx,
          subtitle.toUpperCase(),
          anchorX,
          cursorY + 14 * scale,
          'rgba(245, 243, 255, 0.94)',
          isPlaying,
          'rgba(0, 0, 0, 0.92)',
          14 * scale,
          2 * scale,
          sw * 0.9,
        );
        ctx.restore();
        cursorY += 34 * scale;
      }

      if (creditsLine) {
        ctx.save();
        const credPx = Math.round(Math.max(11 * scale, 13.5 * scale * sz));
        ctx.font = `400 ${credPx}px "Plus Jakarta Sans", "DM Sans", sans-serif`;
        if ('letterSpacing' in ctx) {
          (ctx as unknown as { letterSpacing: string }).letterSpacing = `${(Math.max(2.0, 4.5 * sz) * scale).toFixed(1)}px`;
        }
        const creditsFill = /^#[0-9a-fA-F]{6}$/.test(accent)
          ? `${accent}E6`
          : 'rgba(245, 243, 255, 0.94)';
        fillTextCrisp(
          ctx,
          creditsLine.toUpperCase(),
          anchorX,
          Math.min(height - 34 * scale, cursorY + 14 * scale),
          creditsFill,
          isPlaying,
          'rgba(0, 0, 0, 0.92)',
          14 * scale,
          2 * scale,
          sw * 0.94,
        );
        ctx.restore();
      }
      ctx.restore();
      break;
    }

    case 'cinema_lyric': {
      const rawText = String(props.text ?? props.line1 ?? '').trim();
      const eyebrow = String(props.eyebrow ?? '').trim();
      const ghostWord = String(props.ghostWord ?? '').trim();
      const fontStyle = String(props.fontStyle ?? 'editorial');
      const animation = String(props.animation ?? 'mask_rise');
      const layout =
        props.layout === 'stacked'
          ? 'stacked'
          : props.layout === 'editorial_split'
            ? 'editorial_split'
            : 'single';
      const showUnderline = Boolean(props.showUnderline);
      const heroSet = new Set<string>(
        Array.isArray(props.heroWords)
          ? props.heroWords
              .map((w) => normalizeWordToken(String(w ?? '')))
              .filter(Boolean)
          : [],
      );
      const textColor = String(props.textColor ?? '#F5F3FF');
      const safeAccent = /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : '#2DD4BF';
      const yRatio = typeof props.yRatio === 'number' ? clamp(props.yRatio, 0.14, 0.92) : 0.54;
      const align = props.align === 'left' ? 'left' : props.align === 'right' ? 'right' : 'center';
      const sz = typeof props.sizeScale === 'number' ? clamp(props.sizeScale, 0.4, 2.1) : 1.0;
      const showEcho = Boolean(props.showEcho);
      const scrimOpacity = typeof props.scrimOpacity === 'number' ? clamp(props.scrimOpacity, 0, 0.75) : 0.28;
      if (!rawText) break;

      const explicitLines = rawText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const allWords = explicitLines.flatMap((line) => line.split(/\s+/).filter(Boolean));
      if (allWords.length === 0) break;

      const timings = Array.isArray(props.wordTimings)
        ? props.wordTimings.map((n) => (typeof n === 'number' && Number.isFinite(n) ? n : 0))
        : [];
      const env = computeClipEnvelope(
        localTimeSec,
        durationSec,
        0.22,
        0.28,
        'cubic-bezier(0.16, 1, 0.3, 1)',
        'cubic-bezier(0.7, 0, 0.84, 0)',
      );
      const anchorX = align === 'left' ? sx + sw * 0.05 : align === 'right' ? sx + sw * 0.95 : width * 0.5;
      const cy = height * yRatio;
      const basePx = Math.round(
        (fontStyle === 'monumental' ? 76 : fontStyle === 'modern' ? 60 : 72) * scale * sz,
      );
      const family =
        fontStyle === 'monumental'
          ? '"Cinzel", "Cormorant Garamond", Georgia, serif'
          : fontStyle === 'modern'
            ? '"Plus Jakarta Sans", "DM Sans", sans-serif'
            : '"Cormorant Garamond", "Cinzel", Georgia, serif';
      const baseWeight =
        fontStyle === 'editorial' ? 'italic 500' : fontStyle === 'modern' ? '600' : '500';
      const heroFamily =
        fontStyle === 'editorial'
          ? '"Cinzel", "Cormorant Garamond", Georgia, serif'
          : '"Cormorant Garamond", "Cinzel", Georgia, serif';
      const heroWeight = fontStyle === 'editorial' ? '600' : 'italic 600';

      // Build rows honoring explicit \n breaks, 'stacked', and 'editorial_split'
      interface LyricRow {
        words: string[];
        isLeadIn: boolean;
        px: number;
        indentX: number;
        yOffset: number;
      }
      const rowTexts: string[][] = [];
      if (explicitLines.length >= 2) {
        for (const ln of explicitLines) {
          const ws = ln.split(/\s+/).filter(Boolean);
          if (ws.length > 0) rowTexts.push(ws);
        }
      } else if (layout === 'stacked' && allWords.length >= 2) {
        const mid = Math.ceil(allWords.length / 2);
        rowTexts.push(allWords.slice(0, mid));
        rowTexts.push(allWords.slice(mid));
      } else if (layout === 'editorial_split' && allWords.length >= 2) {
        const splitAt = allWords.length >= 4 ? Math.floor(allWords.length / 2) : allWords.length - 1;
        rowTexts.push(allWords.slice(0, splitAt));
        rowTexts.push(allWords.slice(splitAt));
      } else {
        rowTexts.push(allWords);
      }

      const rows: LyricRow[] = rowTexts.map((ws, rIdx) => {
        const isLeadIn = layout === 'editorial_split' && rIdx === 0 && rowTexts.length >= 2;
        const isSplitHero = layout === 'editorial_split' && rIdx > 0;
        const px = isLeadIn
          ? Math.max(15 * scale, Math.round(basePx * 0.38))
          : isSplitHero
            ? Math.round(basePx * 1.24)
            : basePx;
        const indentX =
          layout === 'stacked' && rowTexts.length >= 2 && align === 'center'
            ? (rIdx % 2 === 0 ? -18 : 18) * scale
            : 0;
        return { words: ws, isLeadIn, px, indentX, yOffset: 0 };
      });

      // Tight vertical stacking centered around cy (1.08x leading for stacked, airy lead-in for editorial_split)
      if (rows.length > 1) {
        const gaps: number[] = [];
        let totalSpan = 0;
        for (let r = 0; r < rows.length - 1; r++) {
          const gap =
            layout === 'editorial_split' && r === 0
              ? rows[r].px * 0.95 + rows[r + 1].px * 0.68
              : Math.max(rows[r].px, rows[r + 1].px) * 1.08;
          gaps.push(gap);
          totalSpan += gap;
        }
        let acc = -totalSpan * 0.5;
        rows.forEach((row, r) => {
          row.yOffset = acc;
          if (r < gaps.length) acc += gaps[r];
        });
      }

      ctx.save();
      ctx.globalAlpha = env;

      if (scrimOpacity > 0.02) {
        const sc = ctx.createRadialGradient(
          anchorX,
          cy,
          Math.min(width, height) * 0.03,
          anchorX,
          cy,
          Math.max(width, height) * 0.36,
        );
        sc.addColorStop(0, `rgba(6, 7, 14, ${scrimOpacity * env})`);
        sc.addColorStop(1, 'rgba(6, 7, 14, 0)');
        ctx.fillStyle = sc;
        ctx.fillRect(0, 0, width, height);
      }

      // Optional monumental low-opacity ghost word behind lyric
      if (showEcho && (ghostWord || allWords.length > 0)) {
        const echoLabel = (ghostWord || allWords[allWords.length - 1]).toUpperCase();
        const echoPx = Math.round(basePx * 2.45);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `500 ${echoPx}px "Cinzel", "Cormorant Garamond", Georgia, serif`;
        if ('letterSpacing' in ctx) {
          (ctx as unknown as { letterSpacing: string }).letterSpacing = `${(18 * scale).toFixed(1)}px`;
        }
        ctx.fillStyle = `${safeAccent}18`;
        ctx.fillText(echoLabel, width * 0.5, cy - 8 * scale, width * 0.94);
        ctx.restore();
      }

      if (eyebrow) {
        ctx.save();
        const topRowY = cy + rows[0].yOffset;
        const eyeY = topRowY - rows[0].px * 0.9;
        const eyeText = eyebrow.toUpperCase();
        const eyePx = Math.max(18 * scale, Math.round(22 * scale * sz));
        ctx.font = `700 ${eyePx}px "Plus Jakarta Sans", "DM Sans", sans-serif`;
        if ('letterSpacing' in ctx) {
          (ctx as unknown as { letterSpacing: string }).letterSpacing = `${(6 * scale).toFixed(1)}px`;
        }
        const eyeW = ctx.measureText(eyeText).width;
        const eyeCenterX =
          align === 'left'
            ? anchorX + eyeW * 0.5
            : align === 'right'
              ? anchorX - eyeW * 0.5
              : anchorX;
        const featherR = Math.max(eyeW * 0.95 + 32 * scale, 68 * scale * sz);
        ctx.save();
        ctx.translate(eyeCenterX, eyeY);
        ctx.scale(1, 0.58);
        const eyeFeather = ctx.createRadialGradient(0, 0, 1, 0, 0, featherR);
        eyeFeather.addColorStop(0, 'rgba(4, 5, 11, 0.80)');
        eyeFeather.addColorStop(0.55, 'rgba(4, 5, 11, 0.38)');
        eyeFeather.addColorStop(1, 'rgba(4, 5, 11, 0)');
        ctx.fillStyle = eyeFeather;
        ctx.beginPath();
        ctx.arc(0, 0, featherR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(4, 5, 11, 0.72)';
        ctx.lineWidth = Math.max(2.0 * scale, 3.0 * scale * sz);
        ctx.strokeText(eyeText, anchorX, eyeY);
        fillTextCrisp(
          ctx,
          eyeText,
          anchorX,
          eyeY,
          '#FFFFFF',
          isPlaying,
          'rgba(0, 0, 0, 0.95)',
          18 * scale,
          2 * scale,
        );
        ctx.restore();
      }

      // Pre-measure every word per row with heroWord contrasting typography + fit strictly to sw * 0.90
      interface MeasuredWord {
        displayText: string;
        globalIdx: number;
        isHero: boolean;
        isLeadIn: boolean;
        fontSpec: string;
        trackPx: number;
        px: number;
        width: number;
      }
      interface MeasuredRow {
        row: LyricRow;
        items: MeasuredWord[];
        spaceW: number;
        rawW: number;
      }

      const maxW = sw * 0.9;
      let gCounter = 0;
      const measuredRows: MeasuredRow[] = rows.map((row) => {
        const items: MeasuredWord[] = row.words.map((rawWord) => {
          const globalIdx = gCounter++;
          const isHero = !row.isLeadIn && heroSet.has(normalizeWordToken(rawWord));
          const displayText = row.isLeadIn ? rawWord.toUpperCase() : rawWord;
          const px = isHero ? Math.round(row.px * 1.34) : row.px;
          const fontSpec = row.isLeadIn
            ? `600 ${px}px "Plus Jakarta Sans", "DM Sans", sans-serif`
            : isHero
              ? `${heroWeight} ${px}px ${heroFamily}`
              : `${baseWeight} ${px}px ${family}`;
          const baseTrack = row.isLeadIn
            ? px * 0.34
            : animation === 'tracking_expand'
              ? (0.04 + 0.14 * clamp(localTimeSec / Math.max(0.4, durationSec), 0, 1)) * px
              : fontStyle === 'monumental' || (isHero && fontStyle === 'editorial')
                ? px * 0.1
                : px * 0.03;
          ctx.font = fontSpec;
          const baseTrackKey = `${Math.round(baseTrack)}`;
          if ('letterSpacing' in ctx) {
            (ctx as unknown as { letterSpacing: string }).letterSpacing = `${baseTrackKey}px`;
          }
          const w = measureTextCached(ctx, fontSpec, baseTrackKey, displayText);
          return {
            displayText,
            globalIdx,
            isHero,
            isLeadIn: row.isLeadIn,
            fontSpec,
            trackPx: baseTrack,
            px,
            width: w,
          };
        });
        ctx.font = row.isLeadIn
          ? `600 ${row.px}px "Plus Jakarta Sans", "DM Sans", sans-serif`
          : `${baseWeight} ${row.px}px ${family}`;
        const spaceW = ctx.measureText(' ').width + row.px * (row.isLeadIn ? 0.36 : 0.16);
        const rawW =
          items.reduce((acc, it) => acc + it.width, 0) +
          Math.max(0, items.length - 1) * spaceW;
        return { row, items, spaceW, rawW };
      });

      const widestRow = Math.max(1, ...measuredRows.map((mr) => mr.rawW));
      const fit = widestRow > maxW ? maxW / widestRow : 1;

      const totalWordCount = allWords.length;
      const isSpringSlam = animation === 'spring_slam';
      const isLantern = animation === 'lantern_rise';
      const isMaskRise = animation === 'mask_rise';
      const isSlashWipe = animation === 'slash_wipe';
      const isLetterCascade = animation === 'letter_cascade';
      const isEditorialFocus = animation === 'editorial_focus';
      const isSplitDrift = animation === 'split_drift';

      let lastRowBottomY = cy + rows[rows.length - 1].yOffset;
      let widestDrawW = widestRow * fit;

      measuredRows.forEach((mr) => {
        const { row, items, spaceW, rawW } = mr;
        const rowDrawW = rawW * fit;
        const rowY = cy + row.yOffset;
        const maxRowPx = Math.max(row.px, ...items.map((it) => it.px)) * fit;
        lastRowBottomY = Math.max(lastRowBottomY, rowY + maxRowPx * 0.56);
        widestDrawW = Math.max(widestDrawW, rowDrawW);

        let cursorX =
          (align === 'left'
            ? anchorX
            : align === 'right'
              ? anchorX - rowDrawW
              : anchorX - rowDrawW * 0.5) + row.indentX;

        ctx.save();
        // TRUE baseline clip-masking for mask_rise & lantern_rise (descender-safe g/y/p/j/q!)
        if (isMaskRise || isLantern) {
          const clipPx = Math.max(row.px, ...items.map((it) => it.px)) * fit;
          ctx.beginPath();
          ctx.rect(0, rowY - clipPx * 0.88, width, clipPx * 1.56);
          ctx.clip();
        }

        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';

        items.forEach((item) => {
          const wScaled = item.width * fit;
          const i = item.globalIdx;
          const trig =
            i < timings.length
              ? timings[i]
              : isLantern
                ? Math.min(i * 0.032, Math.max(0, durationSec * 0.28))
                : (i / Math.max(1, totalWordCount)) * Math.max(0.3, durationSec * 0.65);
          const dt = localTimeSec - trig;
          const enterDur = isSpringSlam ? 0.233 : isLantern ? 0.52 : isSlashWipe ? 0.3 : 0.34;
          const wEnter = evaluateEasing(
            clamp(dt / enterDur, 0, 1),
            isSpringSlam ? 'spring(324, 24)' : 'cubic-bezier(0.16, 1, 0.3, 1)',
          );
          // Stardust-dissolve staggered exit curve
          const exitStartLag = (totalWordCount - 1 - i) * 0.028;
          const exitRem = (durationSec - localTimeSec - exitStartLag) / 0.32;
          const wExit = evaluateEasing(clamp(exitRem, 0, 1), 'cubic-bezier(0.7, 0, 0.84, 0)');
          const nextTrig = i + 1 < timings.length ? timings[i + 1] : trig + 0.55;
          const isCurrent = dt >= -0.02 && localTimeSec < nextTrig + 0.12;
          const isPostSung = !isCurrent && dt > 0;
          const isPreWhisper = dt < 0 && (isSplitDrift || isEditorialFocus);

          const lanternDriftX = isLantern
            ? Math.sin(localTimeSec * 1.45 + i * 1.37) * 4.5 * scale
            : 0;
          const activeLiftY = isCurrent ? -beatPulse * 2.5 * scale : 0;
          const exitLiftY = (1 - wExit) * 9 * scale;
          const offsetY =
            (isSpringSlam
              ? (1 - wEnter) * 24 * scale
              : isLantern
                ? (1 - wEnter) * 40 * scale
                : isSplitDrift
                  ? (i % 2 === 0 ? -1 : 1) * (1 - wEnter) * 20 * scale
                  : isMaskRise
                    ? (1 - wEnter) * item.px * 0.72 * fit
                    : isEditorialFocus || isSlashWipe || isLetterCascade
                      ? 0
                      : (1 - wEnter) * 26 * scale) -
            exitLiftY +
            activeLiftY;

          const heroPunch =
            item.isHero && dt >= 0 && dt <= 0.36
              ? Math.sin((dt / 0.36) * Math.PI) * 0.07
              : 0;
          const wordScale =
            (isSpringSlam
              ? 1.18 - 0.18 * wEnter + (isCurrent ? beatPulse * 0.045 : 0)
              : isEditorialFocus
                ? 1.14 - 0.14 * wEnter + (isCurrent ? beatPulse * 0.025 : 0)
                : isLantern
                  ? 0.94 + 0.06 * wEnter + (isCurrent ? beatPulse * 0.028 : 0)
                  : 1.0 + (isCurrent ? beatPulse * 0.025 : 0)) + heroPunch;

          const wordCenterX = cursorX + wScaled * 0.5 + lanternDriftX;
          const wordY = rowY + offsetY;
          const baseAlpha = isPreWhisper
            ? 0.22
            : isCurrent
              ? 1.0
              : isPostSung
                ? 0.8
                : clamp((dt + 0.14) / 0.2, 0, 1);
          const wordAlpha = env * wExit * baseAlpha;

          if (dt >= -0.14 || isPreWhisper) {
            ctx.save();
            ctx.font = item.fontSpec;
            const cascadeExtra =
              !isPlaying && isLetterCascade && dt >= 0
                ? item.px * 0.24 * (1 - evaluateEasing(clamp(dt / 0.3, 0, 1), 'expo_out'))
                : 0;
            const trackStr = `${Math.round(item.trackPx + cascadeExtra)}`;
            if ('letterSpacing' in ctx) {
              (ctx as unknown as { letterSpacing: string }).letterSpacing = `${trackStr}px`;
            }

            // Subtle feathered accent tint halo behind hero word when paused (zero shadowBlur during playback!)
            if (item.isHero && !isPlaying && wordAlpha > 0.05) {
              ctx.save();
              ctx.translate(wordCenterX, wordY);
              ctx.scale(1, 0.52);
              const hR = Math.max(wScaled * 0.72 + 24 * scale, item.px * 0.95);
              const hh = ctx.createRadialGradient(0, 0, 1, 0, 0, hR);
              hh.addColorStop(0, `${safeAccent}38`);
              hh.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.globalAlpha = wordAlpha * (isCurrent ? 0.9 : 0.45);
              ctx.fillStyle = hh;
              ctx.beginPath();
              ctx.arc(0, 0, hR, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }

            ctx.translate(wordCenterX, wordY);
            ctx.scale(wordScale * fit, wordScale * fit);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            const wordFill = item.isLeadIn
              ? '#EAE6F5'
              : item.isHero || isCurrent
                ? '#FFFFFF'
                : isPostSung
                  ? '#EAE6F5'
                  : textColor;

            if (isLetterCascade) {
              // Per-character staggered emergence inside ONE outer baseline clip rect (zero per-char clip thrash!)
              const chars = Array.from(item.displayText);
              const charWs = chars.map((ch) => measureTextCached(ctx, item.fontSpec, trackStr, ch));
              const fullCW = charWs.reduce((a, b) => a + b, 0);
              let chX = -fullCW * 0.5;
              const clipH = item.px * 1.56;
              ctx.save();
              ctx.beginPath();
              ctx.rect(-fullCW * 0.5 - 6, -item.px * 0.88, fullCW + 12, clipH);
              ctx.clip();
              for (let c = 0; c < chars.length; c++) {
                const cDt = dt - c * 0.026;
                const cProg = evaluateEasing(
                  clamp(cDt / 0.28, 0, 1),
                  'cubic-bezier(0.16, 1, 0.3, 1)',
                );
                const cW = charWs[c];
                if (cProg > 0.01) {
                  ctx.globalAlpha = wordAlpha * clamp(cProg * 1.25, 0, 1);
                  const cOffY = (1 - cProg) * item.px * 0.62;
                  fillTextCrisp(
                    ctx,
                    chars[c],
                    chX + cW * 0.5,
                    cOffY,
                    wordFill,
                    isPlaying,
                    isCurrent || item.isHero ? `${safeAccent}88` : 'rgba(0, 0, 0, 0.82)',
                    (isCurrent ? 20 : 14) * scale,
                    2 * scale,
                  );
                }
                chX += cW;
              }
              ctx.restore();
            } else if (isSlashWipe) {
              // Angled -14 deg diagonal clip-matte sweep left -> right + luminous wipe-front sheen
              const wipeP = evaluateEasing(
                clamp(dt / 0.3, 0, 1),
                'cubic-bezier(0.16, 1, 0.3, 1)',
              );
              const halfW = item.width * 0.5 + 14 * scale;
              const halfH = item.px * 0.82;
              const skew = Math.tan((14 * Math.PI) / 180) * halfH;
              const edgeX = -halfW + wipeP * (halfW * 2 + skew * 2) - skew;
              if (wipeP > 0.01) {
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(-halfW - skew * 2, -halfH);
                ctx.lineTo(edgeX + skew, -halfH);
                ctx.lineTo(edgeX - skew, halfH);
                ctx.lineTo(-halfW - skew * 2, halfH);
                ctx.closePath();
                ctx.clip();
                ctx.globalAlpha = wordAlpha;
                fillTextCrisp(
                  ctx,
                  item.displayText,
                  0,
                  0,
                  wordFill,
                  isPlaying,
                  isCurrent || item.isHero ? `${safeAccent}88` : 'rgba(0, 0, 0, 0.82)',
                  (isCurrent ? 20 : 16) * scale,
                  2 * scale,
                );
                ctx.restore();

                // Thin luminous wipe-front sheen along the moving -14 deg diagonal
                if (wipeP > 0.02 && wipeP < 0.96) {
                  ctx.save();
                  ctx.strokeStyle = '#FFFDF8';
                  ctx.lineWidth = Math.max(1.4, 2.8 * scale);
                  ctx.globalAlpha = wordAlpha * Math.sin(wipeP * Math.PI) * 0.72;
                  ctx.beginPath();
                  ctx.moveTo(edgeX + skew, -halfH * 0.85);
                  ctx.lineTo(edgeX - skew, halfH * 0.85);
                  ctx.stroke();
                  ctx.restore();
                }
              }
            } else {
              // Dual-pass feathered optical ghost trail for editorial_focus (alpha <= 0.22, converges in 0.26s)
              if (isEditorialFocus && dt >= 0 && dt < 0.26) {
                const gf = 1 - dt / 0.26;
                const gOff = 7 * scale * gf;
                ctx.save();
                ctx.shadowBlur = 0;
                ctx.shadowOffsetY = 0;
                ctx.fillStyle = '#2DD4BF';
                ctx.globalAlpha = wordAlpha * 0.22 * gf;
                ctx.fillText(item.displayText, -gOff, -gOff * 0.35);
                ctx.fillStyle = '#D5CEE4';
                ctx.globalAlpha = wordAlpha * 0.22 * gf;
                ctx.fillText(item.displayText, gOff, gOff * 0.35);
                ctx.restore();
              }

              // Split-channel optical prism echo during the 14f (0.233s) spring slam
              if (isSpringSlam && dt >= 0 && dt < 0.233) {
                const echoFade = 1 - dt / 0.233;
                const dx = 6 * scale * echoFade;
                const dy = (1 - wEnter) * 14 * scale + 2.5 * scale * echoFade;
                ctx.save();
                ctx.shadowBlur = 0;
                ctx.shadowOffsetY = 0;
                ctx.fillStyle = '#2DD4BF';
                ctx.globalAlpha = wordAlpha * 0.28 * echoFade;
                ctx.fillText(item.displayText, -dx, -dy);
                ctx.fillStyle = '#D5CEE4';
                ctx.globalAlpha = wordAlpha * 0.28 * echoFade;
                ctx.fillText(item.displayText, dx, dy);
                ctx.restore();
              }

              ctx.globalAlpha = wordAlpha;
              fillTextCrisp(
                ctx,
                item.displayText,
                0,
                0,
                wordFill,
                isPlaying,
                isCurrent || isLantern || item.isHero ? `${safeAccent}99` : 'rgba(0, 0, 0, 0.80)',
                (isCurrent || item.isHero ? 22 : isLantern ? 18 : 16) * scale,
                isPlaying ? 2 * scale : 4 * scale,
              );
            }

            // Diagonal specular glint sweep on active or hero word (dt in 0..0.36s, zero shadowBlur!)
            if ((isCurrent || item.isHero) && dt >= 0 && dt < 0.36 && wordAlpha > 0.1) {
              ctx.globalAlpha = wordAlpha;
              drawDiagonalGlintOnText(
                ctx,
                item.displayText,
                0,
                0,
                item.width,
                item.px,
                dt / 0.36,
                safeAccent,
                0.42,
              );
            }

            ctx.restore();

            // Deterministic zero-allocation exit stardust motes (4 tiny dots/word when wExit < 0.90)
            if (wExit < 0.9 && wExit > 0.02) {
              const moteProg = 1 - wExit;
              ctx.save();
              ctx.shadowBlur = 0;
              ctx.shadowOffsetY = 0;
              for (let m = 0; m < 4; m++) {
                const seed = i * 17.3 + m * 31.7;
                const mx = wordCenterX + (Math.sin(seed) * 0.42) * wScaled + Math.cos(seed * 1.9) * moteProg * 14 * scale;
                const my = wordY - moteProg * (16 + (m % 3) * 10) * scale + Math.cos(seed) * 6 * scale;
                const mr = (1.1 + (m & 1) * 0.7) * scale * (1 - moteProg * 0.4);
                ctx.globalAlpha = env * Math.sin(moteProg * Math.PI) * 0.55;
                ctx.fillStyle = m % 2 === 0 ? '#FFFFFF' : safeAccent;
                ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
              }
              ctx.restore();
            }
          }

          cursorX += wScaled + spaceW * fit;
        });

        ctx.restore();
      });

      // Optional thin 1.6px gradient accent underline sweeping left -> right with vocal progress
      if (showUnderline && widestDrawW > 8) {
        const ulProg = clamp(localTimeSec / Math.max(0.2, durationSec * 0.85), 0, 1);
        const ulW = widestDrawW * evaluateEasing(ulProg, 'cubic-bezier(0.16, 1, 0.3, 1)');
        const ulStartX =
          align === 'left'
            ? anchorX
            : align === 'right'
              ? anchorX - widestDrawW
              : anchorX - widestDrawW * 0.5;
        const ulY = lastRowBottomY + 8 * scale;
        ctx.save();
        ctx.globalAlpha = env * 0.88;
        const ulGrad = ctx.createLinearGradient(ulStartX, 0, ulStartX + widestDrawW, 0);
        ulGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        ulGrad.addColorStop(0.25, safeAccent);
        ulGrad.addColorStop(0.5, '#FFFDF8');
        ulGrad.addColorStop(0.75, safeAccent);
        ulGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = ulGrad;
        ctx.fillRect(ulStartX, ulY, ulW, Math.max(1.2, 1.6 * scale));
        ctx.restore();
      }

      // Delicate cinema-optics hairline corner L-brackets (optional, default false)
      if (props.showFrameBrackets === true && localTimeSec < 1.35) {
        const bIn = evaluateEasing(
          clamp(localTimeSec / 0.36, 0, 1),
          'cubic-bezier(0.16, 1, 0.3, 1)',
        );
        const bFadeOut =
          1 -
          evaluateEasing(
            clamp((localTimeSec - 0.55) / 0.8, 0, 1),
            'cubic-bezier(0.7, 0, 0.84, 0)',
          );
        const bAlpha = 0.42 * env * bIn * bFadeOut;
        if (bAlpha > 0.01) {
          const centerBracketX =
            align === 'left'
              ? anchorX + widestDrawW * 0.5
              : align === 'right'
                ? anchorX - widestDrawW * 0.5
                : anchorX;
          const targetHalfW = widestDrawW * 0.5 + 34 * scale * sz;
          const targetHalfH = basePx * 0.62 + 18 * scale * sz;
          const halfW = targetHalfW * (0.48 + 0.52 * bIn);
          const halfH = targetHalfH * (0.48 + 0.52 * bIn);
          const arm = Math.min(28 * scale * sz, Math.max(14 * scale, Math.min(halfW, halfH) * 0.42));
          const x0 = centerBracketX - halfW;
          const x1 = centerBracketX + halfW;
          const y0 = cy - halfH;
          const y1 = cy + halfH;
          ctx.save();
          ctx.globalAlpha = bAlpha;
          ctx.strokeStyle = safeAccent;
          ctx.lineWidth = Math.max(1.0, 1.2 * scale);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(x0, y0 + arm); ctx.lineTo(x0, y0); ctx.lineTo(x0 + arm, y0);
          ctx.moveTo(x1 - arm, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + arm);
          ctx.moveTo(x0, y1 - arm); ctx.lineTo(x0, y1); ctx.lineTo(x0 + arm, y1);
          ctx.moveTo(x1 - arm, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - arm);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
      break;
    }

    case 'amv_kinetic_card': {
      const kicker = String(props.kicker ?? '').trim();
      const text = String(props.text ?? props.line1 ?? '').trim();
      const subtext = String(props.subtext ?? props.line2 ?? '').trim();
      if (!text) break;

      const outlineEcho = Boolean(props.outlineEcho);
      const fontStyle =
        props.fontStyle === 'editorial'
          ? 'editorial'
          : props.fontStyle === 'modern'
            ? 'modern'
            : 'monumental';
      const align = props.align === 'left' ? 'left' : props.align === 'right' ? 'right' : 'center';
      const yRatio = typeof props.yRatio === 'number' ? clamp(props.yRatio, 0.14, 0.9) : 0.5;
      const sz = typeof props.sizeScale === 'number' ? clamp(props.sizeScale, 0.35, 2.2) : 1.0;
      const textColor =
        typeof props.textColor === 'string' && props.textColor.trim()
          ? props.textColor.trim()
          : '#F5F3FF';
      const safeAccent = /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : '#2DD4BF';
      const ringPulse = Boolean(props.ringPulse);
      const showBrackets = Boolean(props.showBrackets);
      const staggerLetters = Boolean(props.staggerLetters);
      const trackingSnap =
        typeof props.trackingSnap === 'boolean' ? props.trackingSnap : staggerLetters;
      const accentBar = Boolean(props.accentBar);
      const lightSweep =
        typeof props.lightSweep === 'boolean' ? props.lightSweep : staggerLetters;
      const scrimOpacity =
        typeof props.scrimOpacity === 'number' ? clamp(props.scrimOpacity, 0, 0.6) : 0.24;

      // Motion physics: sharp clip-mask slice reveal + optical snap + clean upward stardust exit
      const enterDur = Math.min(0.3, Math.max(0.14, durationSec * 0.32));
      const exitDur = Math.min(0.28, Math.max(0.12, durationSec * 0.28));
      const enter = evaluateEasing(
        clamp(localTimeSec / enterDur, 0, 1),
        'cubic-bezier(0.16, 1, 0.3, 1)',
      );
      const exit = evaluateEasing(
        clamp((durationSec - localTimeSec) / exitDur, 0, 1),
        'cubic-bezier(0.7, 0, 0.84, 0)',
      );
      const env = Math.min(clamp(localTimeSec / 0.12, 0, 1), exit);
      if (env <= 0.002) break;

      const anchorX =
        align === 'left' ? sx + sw * 0.05 : align === 'right' ? sx + sw * 0.95 : width * 0.5;
      const cy = height * yRatio;
      const mainPx = Math.round(
        (fontStyle === 'monumental' ? 92 : fontStyle === 'modern' ? 84 : 90) * scale * sz,
      );
      const displayFamily =
        fontStyle === 'monumental'
          ? '"Cinzel", "Cormorant Garamond", Georgia, serif'
          : fontStyle === 'modern'
            ? '"Plus Jakarta Sans", "DM Sans", sans-serif'
            : '"Cormorant Garamond", "Cinzel", Georgia, serif';
      const mainWeight =
        fontStyle === 'modern' ? '700' : fontStyle === 'editorial' ? 'italic 500' : '600';
      const trackPx =
        fontStyle === 'monumental'
          ? mainPx * 0.11
          : fontStyle === 'modern'
            ? mainPx * 0.04
            : mainPx * 0.025;

      ctx.save();
      ctx.font = `${mainWeight} ${mainPx}px ${displayFamily}`;
      if ('letterSpacing' in ctx) {
        (ctx as unknown as { letterSpacing: string }).letterSpacing = `${trackPx.toFixed(1)}px`;
      }
      const rawMainW = ctx.measureText(text).width;
      const maxMainW = sw * 0.9;
      const fit = rawMainW > maxMainW ? maxMainW / Math.max(1, rawMainW) : 1;
      const drawW = rawMainW * fit;
      const visualCenterX =
        align === 'left'
          ? anchorX + drawW * 0.5
          : align === 'right'
            ? anchorX - drawW * 0.5
            : anchorX;

      // Subtle pill-free elliptical radial scrim strictly behind typography
      if (scrimOpacity > 0.02) {
        ctx.save();
        ctx.translate(visualCenterX, cy);
        ctx.scale(1, 0.58);
        const scR = Math.max(drawW * 0.72 + 80 * scale, Math.min(width, height) * 0.34);
        const sc = ctx.createRadialGradient(0, 0, Math.max(1, scR * 0.08), 0, 0, scR);
        sc.addColorStop(0, `rgba(5, 6, 12, ${scrimOpacity * env})`);
        sc.addColorStop(1, 'rgba(5, 6, 12, 0)');
        ctx.fillStyle = sc;
        ctx.beginPath();
        ctx.arc(0, 0, scR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Delicate expanding syllable hairline ring pulse during first 0.45s (zero filled flash!)
      if (ringPulse && localTimeSec >= 0 && localTimeSec < 0.45) {
        const rpRaw = clamp(localTimeSec / 0.45, 0, 1);
        const rp = evaluateEasing(rpRaw, 'cubic-bezier(0.16, 1, 0.3, 1)');
        const rpAlpha = (1 - rpRaw) * env * 0.62;
        if (rpAlpha > 0.01) {
          const rStart = mainPx * 0.52;
          const rEnd = Math.max(drawW * 0.64, mainPx * 1.95);
          const rNow = rStart + (rEnd - rStart) * rp;
          ctx.save();
          ctx.strokeStyle = safeAccent;
          ctx.lineWidth = Math.max(1.0, 1.5 * scale);
          ctx.globalAlpha = rpAlpha;
          ctx.beginPath();
          ctx.arc(visualCenterX, cy, rNow, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = rpAlpha * 0.32;
          ctx.lineWidth = Math.max(0.75, 1.0 * scale);
          ctx.beginPath();
          ctx.arc(visualCenterX, cy, rNow * 1.24, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Monumental counter-drifting hollow-outlined strokeText echo anchored cleanly around visualCenterX
      if (outlineEcho) {
        const echoPx = Math.round(mainPx * 1.85);
        const echoDir = align === 'left' ? 1 : align === 'right' ? -1 : 1;
        const driftNorm = localTimeSec / Math.max(0.4, durationSec) - 0.5;
        const echoDriftX = echoDir * driftNorm * 44 * scale * sz;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${fontStyle === 'modern' ? '700' : '500'} ${echoPx}px ${displayFamily}`;
        if ('letterSpacing' in ctx) {
          (ctx as unknown as { letterSpacing: string }).letterSpacing = `${(echoPx * 0.08).toFixed(1)}px`;
        }
        ctx.globalAlpha = env * 0.96;
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(1.0, 1.4 * scale);
        ctx.strokeStyle = 'rgba(213, 206, 228, 0.28)';
        ctx.strokeText(text, visualCenterX + echoDriftX, cy - 4 * scale, width * 0.96);
        ctx.restore();
      }

      // Tiny wide-tracked uppercase kicker above main word with opposing horizontal lead-in
      if (kicker) {
        const kickerPx = Math.round(Math.max(14 * scale, 18 * scale * sz));
        const kickerLeadX = (align === 'right' ? 26 : -26) * scale * (1 - enter);
        const kickerY = cy - mainPx * 0.94 - (1 - enter) * 14 * scale - (1 - exit) * 10 * scale;
        const kickerText = kicker.toUpperCase();
        ctx.save();
        ctx.font = `700 ${kickerPx}px "Plus Jakarta Sans", "DM Sans", sans-serif`;
        if ('letterSpacing' in ctx) {
          (ctx as unknown as { letterSpacing: string }).letterSpacing = `${(Math.max(4, 6.5 * sz) * scale).toFixed(1)}px`;
        }
        const kW = ctx.measureText(kickerText).width;
        const kCx =
          (align === 'left'
            ? anchorX + kW * 0.5
            : align === 'right'
              ? anchorX - kW * 0.5
              : anchorX) + kickerLeadX;
        const kFeatherR = Math.max(kW * 0.85 + 24 * scale, 56 * scale * sz);
        ctx.save();
        ctx.translate(kCx, kickerY);
        ctx.scale(1, 0.52);
        const kf = ctx.createRadialGradient(0, 0, 1, 0, 0, kFeatherR);
        kf.addColorStop(0, `rgba(4, 5, 11, ${0.58 * env})`);
        kf.addColorStop(1, 'rgba(4, 5, 11, 0)');
        ctx.fillStyle = kf;
        ctx.beginPath();
        ctx.arc(0, 0, kFeatherR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = env * clamp((localTimeSec + 0.04) / 0.22, 0, 1);
        fillTextCrisp(
          ctx,
          kickerText,
          anchorX + kickerLeadX,
          kickerY,
          '#FFFFFF',
          isPlaying,
          'rgba(0, 0, 0, 0.92)',
          16 * scale,
          2 * scale,
          sw * 0.9,
        );
        ctx.restore();
      }

      // Invisible horizontal clip-mask slice reveal + 1.28 -> 1.0 velocity settle + trackingSnap + staggerLetters
      const mainScale = 1.28 - 0.28 * enter + beatPulse * 0.025;
      const sliceOffsetY = (1 - enter) * mainPx * 0.95 - (1 - exit) * mainPx * 0.72;
      const snapExtraTrack =
        !isPlaying && trackingSnap
          ? mainPx * 0.3 * (1 - evaluateEasing(clamp(localTimeSec / 0.24, 0, 1), 'expo_out'))
          : 0;
      const activeTrackPx = Math.round(trackPx + snapExtraTrack);
      const activeTrackKey = `${activeTrackPx}`;
      const mainFontSpec = `${mainWeight} ${mainPx}px ${displayFamily}`;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, cy - mainPx * 1.02, width, mainPx * 2.04);
      ctx.clip();
      ctx.font = mainFontSpec;
      if ('letterSpacing' in ctx) {
        (ctx as unknown as { letterSpacing: string }).letterSpacing = `${activeTrackKey}px`;
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.translate(visualCenterX, cy + (staggerLetters ? -(1 - exit) * mainPx * 0.72 : sliceOffsetY));
      const dynamicMainW = measureTextCached(ctx, mainFontSpec, activeTrackKey, text);
      const activeFit = dynamicMainW > maxMainW ? maxMainW / Math.max(1, dynamicMainW) : fit;
      ctx.scale((staggerLetters ? 1 + beatPulse * 0.025 : mainScale) * activeFit, (staggerLetters ? 1 + beatPulse * 0.025 : mainScale) * activeFit);

      const fgFill = localTimeSec < 0.18 ? '#FFFFFF' : textColor;

      if (staggerLetters) {
        const chars = Array.from(text);
        const charWs = chars.map((ch) => measureTextCached(ctx, mainFontSpec, activeTrackKey, ch));
        const totalCW = charWs.reduce((a, b) => a + b, 0);
        let chX = -totalCW * 0.5;
        for (let c = 0; c < chars.length; c++) {
          const cW = charWs[c];
          const cDt = localTimeSec - c * 0.02;
          const cEnter = evaluateEasing(
            clamp(cDt / 0.24, 0, 1),
            'cubic-bezier(0.16, 1, 0.3, 1)',
          );
          if (cEnter > 0.01) {
            const cOffY = (1 - cEnter) * mainPx * 0.78;
            ctx.globalAlpha = env * clamp(cEnter * 1.25, 0, 1);
            if (isPlaying) {
              ctx.fillStyle = 'rgba(3, 4, 10, 0.90)';
              ctx.fillText(chars[c], chX + cW * 0.5, cOffY + 2.5 * scale);
              ctx.fillStyle = cDt < 0.18 ? '#FFFFFF' : textColor;
              ctx.fillText(chars[c], chX + cW * 0.5, cOffY);
            } else {
              ctx.save();
              ctx.shadowColor = 'rgba(3, 4, 10, 0.90)';
              ctx.shadowBlur = 22 * scale;
              ctx.shadowOffsetY = 3 * scale;
              ctx.fillStyle = 'rgba(3, 4, 10, 0.90)';
              ctx.fillText(chars[c], chX + cW * 0.5, cOffY);
              ctx.restore();
              ctx.save();
              ctx.shadowColor = `${safeAccent}44`;
              ctx.shadowBlur = 14 * scale;
              ctx.shadowOffsetY = 0;
              ctx.fillStyle = cDt < 0.18 ? '#FFFFFF' : textColor;
              ctx.fillText(chars[c], chX + cW * 0.5, cOffY);
              ctx.restore();
            }
          }
          chX += cW;
        }
      } else {
        if (localTimeSec >= 0 && localTimeSec < 0.18) {
          const snapFade = 1 - localTimeSec / 0.18;
          const dx = 5 * scale * snapFade;
          const dy = 1.6 * scale * snapFade;
          ctx.save();
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = '#2DD4BF';
          ctx.globalAlpha = env * 0.34 * snapFade;
          ctx.fillText(text, -dx, -dy);
          ctx.fillStyle = '#D5CEE4';
          ctx.globalAlpha = env * 0.34 * snapFade;
          ctx.fillText(text, dx, dy);
          ctx.restore();
        }

        ctx.globalAlpha = env;
        if (isPlaying) {
          ctx.fillStyle = 'rgba(3, 4, 10, 0.90)';
          ctx.fillText(text, 0, 2.5 * scale);
          ctx.fillStyle = fgFill;
          ctx.fillText(text, 0, 0);
        } else {
          ctx.save();
          ctx.shadowColor = 'rgba(3, 4, 10, 0.90)';
          ctx.shadowBlur = 24 * scale;
          ctx.shadowOffsetY = 3 * scale;
          ctx.fillStyle = 'rgba(3, 4, 10, 0.90)';
          ctx.fillText(text, 0, 0);
          ctx.restore();
          ctx.save();
          ctx.shadowColor = `${safeAccent}44`;
          ctx.shadowBlur = 16 * scale;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = fgFill;
          ctx.fillText(text, 0, 0);
          ctx.restore();
        }
      }

      // Optional diagonal specular light sweep (0.10 -> 0.62s, zero shadowBlur!)
      if (lightSweep && localTimeSec >= 0.1 && localTimeSec <= 0.62) {
        ctx.globalAlpha = env;
        drawDiagonalGlintOnText(
          ctx,
          text,
          0,
          0,
          dynamicMainW,
          mainPx,
          (localTimeSec - 0.1) / 0.52,
          safeAccent,
          0.42,
        );
      }
      ctx.restore();

      // Optional thin 2px gradient accent bar shooting beneath text at cy + mainPx * 0.62
      if (accentBar && drawW > 8) {
        const barProg = evaluateEasing(
          clamp((localTimeSec - 0.06) / 0.34, 0, 1),
          'cubic-bezier(0.16, 1, 0.3, 1)',
        );
        const barFullW = Math.min(sw * 0.86, drawW + 28 * scale * sz);
        const barW = barFullW * barProg;
        const barStartX =
          align === 'left'
            ? anchorX
            : align === 'right'
              ? anchorX - barFullW
              : visualCenterX - barFullW * 0.5;
        const barY = cy + mainPx * 0.62;
        ctx.save();
        ctx.globalAlpha = env * 0.92;
        const barGrad = ctx.createLinearGradient(barStartX, 0, barStartX + barFullW, 0);
        barGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        barGrad.addColorStop(0.2, safeAccent);
        barGrad.addColorStop(0.5, '#FFFDF8');
        barGrad.addColorStop(0.8, safeAccent);
        barGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = barGrad;
        ctx.fillRect(barStartX, barY, barW, Math.max(1.5, 2.0 * scale));
        ctx.restore();
      }

      // Optional compact italic secondary word below
      if (subtext) {
        const subEnter = evaluateEasing(
          clamp((localTimeSec - 0.08) / 0.32, 0, 1),
          'cubic-bezier(0.16, 1, 0.3, 1)',
        );
        const subPx = Math.round(Math.max(18 * scale, 34 * scale * sz));
        const subY = cy + mainPx * 0.7 + (1 - subEnter) * 14 * scale - (1 - exit) * 8 * scale;
        ctx.save();
        ctx.font = `italic 500 ${subPx}px "Cormorant Garamond", Georgia, serif`;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = env * subEnter * 0.96;
        fillTextCrisp(
          ctx,
          subtext,
          anchorX,
          subY,
          safeAccent,
          isPlaying,
          'rgba(0, 0, 0, 0.88)',
          14 * scale,
          2 * scale,
          sw * 0.9,
        );
        ctx.restore();
      }

      // Optional delicate corner L-brackets opening outward on entry
      if (showBrackets && localTimeSec < 1.35) {
        const bIn = evaluateEasing(
          clamp(localTimeSec / 0.36, 0, 1),
          'cubic-bezier(0.16, 1, 0.3, 1)',
        );
        const bFadeOut =
          1 -
          evaluateEasing(
            clamp((localTimeSec - 0.55) / 0.8, 0, 1),
            'cubic-bezier(0.7, 0, 0.84, 0)',
          );
        const bAlpha = 0.42 * env * bIn * bFadeOut;
        if (bAlpha > 0.01) {
          const targetHalfW = drawW * 0.5 + 36 * scale * sz;
          const targetHalfH = mainPx * 0.64 + 18 * scale * sz;
          const halfW = targetHalfW * (0.48 + 0.52 * bIn);
          const halfH = targetHalfH * (0.48 + 0.52 * bIn);
          const arm = Math.min(28 * scale * sz, Math.max(14 * scale, Math.min(halfW, halfH) * 0.42));
          const x0 = visualCenterX - halfW;
          const x1 = visualCenterX + halfW;
          const y0 = cy - halfH;
          const y1 = cy + halfH;
          ctx.save();
          ctx.globalAlpha = bAlpha;
          ctx.strokeStyle = safeAccent;
          ctx.lineWidth = Math.max(1.0, 1.2 * scale);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(x0, y0 + arm); ctx.lineTo(x0, y0); ctx.lineTo(x0 + arm, y0);
          ctx.moveTo(x1 - arm, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + arm);
          ctx.moveTo(x0, y1 - arm); ctx.lineTo(x0, y1); ctx.lineTo(x0 + arm, y1);
          ctx.moveTo(x1 - arm, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - arm);
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();
      break;
    }

    case 'cinema_scope': {
      const barRatio =
        typeof props.barRatio === 'number' ? clamp(props.barRatio, 0, 0.25) : 0.068;
      const openAtSec =
        typeof props.openAtSec === 'number' && Number.isFinite(props.openAtSec)
          ? props.openAtSec
          : Math.max(0, durationSec - 0.3);
      const openDurSec =
        typeof props.openDurSec === 'number' && props.openDurSec > 0.01
          ? props.openDurSec
          : 0.26;
      const color = typeof props.color === 'string' && props.color.trim() ? props.color.trim() : '#04050A';
      const edgeTint =
        typeof props.edgeTint === 'string' && props.edgeTint.trim()
          ? props.edgeTint.trim()
          : '#D5CEE4';

      const openProg =
        localTimeSec >= openAtSec
          ? evaluateEasing(clamp((localTimeSec - openAtSec) / openDurSec, 0, 1), 'expo_out')
          : 0;
      const barH = Math.round(height * barRatio * (1 - openProg));
      if (barH <= 0) break;

      ctx.save();
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, width, barH);
      ctx.fillRect(0, height - barH, width, barH);

      const lineAlpha = 0.22 * (1 - openProg);
      if (lineAlpha > 0.005) {
        ctx.globalAlpha = lineAlpha;
        ctx.fillStyle = edgeTint;
        const lh = Math.max(1, scale);
        ctx.fillRect(0, barH - lh, width, lh);
        ctx.fillRect(0, height - barH, width, lh);
      }
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}
