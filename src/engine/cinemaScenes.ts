import { evaluateEasing } from './keyframes';

export interface CinemaSceneRenderArgs {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  scale: number;
  localTimeSec: number;
  durationSec: number;
  accent: string;
  props: Record<string, unknown>;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function computeEnvelope(localTimeSec: number, durationSec: number, inSec = 0.32, outSec = 0.24): number {
  const fadeIn = evaluateEasing(clamp(localTimeSec / Math.max(0.05, inSec), 0, 1), 'expo_out');
  const fadeOut = evaluateEasing(
    clamp((durationSec - localTimeSec) / Math.max(0.05, outSec), 0, 1),
    'cubic_in_out',
  );
  return fadeIn * fadeOut;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawObsidianSlab(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  scale: number,
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
  ctx.shadowBlur = 28 * scale;
  ctx.shadowOffsetY = 10 * scale;
  drawRoundedRect(ctx, x, y, w, h, radius);
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, 'rgba(11, 12, 16, 0.90)');
  bg.addColorStop(1, 'rgba(6, 7, 10, 0.96)');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
  ctx.lineWidth = 1.1 * scale;
  ctx.stroke();

  // Subtle brushed aluminum top specular hairline
  const rim = ctx.createLinearGradient(x + radius, y, x + w - radius, y);
  rim.addColorStop(0, 'rgba(255, 255, 255, 0)');
  rim.addColorStop(0.5, 'rgba(255, 255, 255, 0.24)');
  rim.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = rim;
  ctx.fillRect(x + radius, y + 0.5 * scale, w - radius * 2, 1 * scale);
}

/**
 * Bespoke luxury cinema motion graphics for StarEdit Studio Showcase Scenes 02, 03, 04, and 05.
 * Each scene uses a distinct architectural composition over its dedicated 16:9 cinema plate,
 * bound to a strict Obsidian + Warm Champagne (#E5A952) + Brushed Titanium visual grammar.
 */
export function renderCinemaShowcaseScene(args: CinemaSceneRenderArgs): void {
  const { ctx, width, height, sx, sy, sw, sh, scale, localTimeSec, durationSec, props } = args;
  const mode = String(props.mode ?? 'workspace_tour');
  const eyebrow = String(props.eyebrow ?? '02 · Studio Workspace');
  const title = String(props.title ?? 'Three Panels. Sixty Frames.');
  const env = computeEnvelope(localTimeSec, durationSec, 0.32, 0.24);
  const enter = evaluateEasing(clamp(localTimeSec / 0.48, 0, 1), 'expo_out');
  const progress = clamp(localTimeSec / Math.max(0.2, durationSec), 0, 1);

  const champagne = '#E5A952';
  const champagneBright = '#F4CA86';

  ctx.save();

  if (mode === 'workspace_tour') {
    // =========================================================================
    // SCENE 02: STUDIO WORKSPACE — Asymmetric Split-Rail over Edit Suite Plate
    // Left 54% breathes with the warm smoked-walnut Color Grading Suite photo;
    // Right 39% houses one sleek smoked-obsidian vertical workflow monolith.
    // =========================================================================
    const rightScrim = ctx.createLinearGradient(width * 0.28, 0, width, 0);
    rightScrim.addColorStop(0, `rgba(6, 7, 10, ${0.14 * env})`);
    rightScrim.addColorStop(0.45, `rgba(6, 7, 10, ${0.58 * env})`);
    rightScrim.addColorStop(1, `rgba(6, 7, 10, ${0.88 * env})`);
    ctx.fillStyle = rightScrim;
    ctx.fillRect(0, 0, width, height);

    const bottomLeftScrim = ctx.createLinearGradient(0, height * 0.42, 0, height);
    bottomLeftScrim.addColorStop(0, 'rgba(6, 7, 10, 0)');
    bottomLeftScrim.addColorStop(0.55, `rgba(6, 7, 10, ${0.64 * env})`);
    bottomLeftScrim.addColorStop(1, `rgba(6, 7, 10, ${0.9 * env})`);
    ctx.fillStyle = bottomLeftScrim;
    ctx.fillRect(0, 0, width * 0.62, height);

    ctx.globalAlpha = enter * env;

    // Subtle optical 2.39:1 viewfinder L-brackets framing the studio desk monitor (upper-left)
    const vfX = sx + sw * 0.02;
    const vfY = sy + sh * 0.12;
    const vfW = sw * 0.48;
    const arm = 18 * scale;
    ctx.strokeStyle = `rgba(229, 169, 82, ${0.42 * enter})`;
    ctx.lineWidth = 1.4 * scale;
    ctx.beginPath();
    ctx.moveTo(vfX, vfY + arm);
    ctx.lineTo(vfX, vfY);
    ctx.lineTo(vfX + arm, vfY);
    ctx.moveTo(vfX + vfW - arm, vfY);
    ctx.lineTo(vfX + vfW, vfY);
    ctx.lineTo(vfX + vfW, vfY + arm);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `500 ${Math.round(12.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = 'rgba(232, 228, 220, 0.72)';
    ctx.fillText('60.00 FPS  ·  REC.709  ·  ZERO PROXY', vfX + 14 * scale, vfY + 10 * scale);

    // Left Editorial Hero Lockup (unboxed, anchored in lower-mid-left negative space)
    const lx = sx + sw * 0.02;
    const leftMaxW = sw * 0.48;
    const ly = sy + sh * 0.46 + (1 - enter) * 16 * scale;

    ctx.fillStyle = champagne;
    ctx.fillRect(lx, ly, 34 * scale * enter, 1.8 * scale);
    ctx.font = `500 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#D6D3CD';
    ctx.fillText(eyebrow, lx + 46 * scale, ly - 6 * scale, leftMaxW - 46 * scale);

    ctx.font = `800 ${Math.round(62 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 18 * scale;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('Three Panels.', lx, ly + 26 * scale, leftMaxW);

    const line2Grad = ctx.createLinearGradient(lx, ly + 94 * scale, lx + leftMaxW * 0.8, ly + 150 * scale);
    line2Grad.addColorStop(0, champagneBright);
    line2Grad.addColorStop(1, champagne);
    ctx.fillStyle = line2Grad;
    ctx.fillText('Sixty Frames.', lx, ly + 96 * scale, leftMaxW);
    ctx.shadowBlur = 0;

    ctx.font = `400 ${Math.round(19.5 * scale)}px "DM Sans", sans-serif`;
    ctx.fillStyle = '#E2DED6';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
    ctx.shadowBlur = 12 * scale;
    ctx.fillText(
      'Media library, real-time GPU monitor, and live inspector in lockstep.',
      lx,
      ly + 178 * scale,
      leftMaxW,
    );
    ctx.shadowBlur = 0;

    // Right Architectural Workflow Monolith (Single smoked-obsidian slab, 3 sequential bands)
    const railW = sw * 0.39;
    const railH = sh * 0.64;
    const railX = sx + sw - railW - sw * 0.015;
    const railY = sy + sh * 0.12 + (1 - enter) * 14 * scale;

    drawObsidianSlab(ctx, railX, railY, railW, railH, 16 * scale, scale);

    // Sequenced in lockstep with NOVA's voiceover phrases:
    // 0.0–3.0s: "Drop media or shaders on the left,"
    // 3.0–5.8s: "preview at sixty frames per second,"
    // 5.8–9.2s: "and fine-tune every layer live."
    const activeStage = localTimeSec < 3.0 ? 0 : localTimeSec < 5.8 ? 1 : 2;
    const bandH = railH / 3;
    const stages = [
      {
        num: '01',
        heading: 'Media & Shaders',
        desc: 'Drop plates, WebGL2 shaders, and studio MP3 audio.',
        tag: 'Left Drawer',
      },
      {
        num: '02',
        heading: '60 FPS Reference Monitor',
        desc: 'Instant GPU compositing with zero render cache lag.',
        tag: '16.6 ms Frame Budget',
      },
      {
        num: '03',
        heading: 'Live Layer Inspector',
        desc: 'Sculpt transform, optical bloom, and sidechain gain.',
        tag: 'Real-Time Curves',
      },
    ];

    stages.forEach((st, idx) => {
      const by = railY + idx * bandH;
      const isCur = idx === activeStage;

      if (idx > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
        ctx.fillRect(railX + 24 * scale, by, railW - 48 * scale, 1 * scale);
      }

      if (isCur) {
        const bandGlow = ctx.createLinearGradient(railX, by, railX + railW, by);
        bandGlow.addColorStop(0, 'rgba(229, 169, 82, 0.14)');
        bandGlow.addColorStop(0.65, 'rgba(229, 169, 82, 0.04)');
        bandGlow.addColorStop(1, 'rgba(229, 169, 82, 0)');
        ctx.fillStyle = bandGlow;
        ctx.fillRect(railX + 1 * scale, by + 1 * scale, railW - 2 * scale, bandH - 2 * scale);

        ctx.fillStyle = champagne;
        ctx.fillRect(railX + 24 * scale, by + 22 * scale, 22 * scale, 2 * scale);
      }

      const padX = railX + 24 * scale;
      const innerW = railW - 48 * scale;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `600 ${Math.round(12.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = isCur ? champagne : 'rgba(148, 163, 184, 0.65)';
      ctx.fillText(
        `${st.num}  ·  ${st.tag}`,
        padX + (isCur ? 30 * scale : 0),
        by + 16 * scale,
        innerW - 30 * scale,
      );

      ctx.font = `700 ${Math.round(23 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = isCur ? '#FFFFFF' : 'rgba(241, 245, 249, 0.62)';
      ctx.fillText(st.heading, padX, by + 40 * scale, innerW);

      ctx.font = `400 ${Math.round(14.5 * scale)}px "DM Sans", sans-serif`;
      ctx.fillStyle = isCur ? '#D6D3CD' : 'rgba(148, 163, 184, 0.56)';
      ctx.fillText(st.desc, padX, by + 72 * scale, innerW);

      // Minimal micro-visual cue per band (zero cluttered mockups)
      const vizY = by + bandH - 36 * scale;
      if (idx === 0) {
        const tokens = ['65mm_Lens.jpg', 'Obsidian_Void.glsl', 'Jade_Horizon.mp3'];
        let tx = padX;
        ctx.font = `500 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
        tokens.forEach((tok, ti) => {
          const tw = ctx.measureText(tok).width;
          if (tx + tw > railX + railW - 24 * scale) return;
          ctx.fillStyle =
            isCur && ti === Math.floor(localTimeSec * 1.1) % 3
              ? champagneBright
              : 'rgba(203, 213, 225, 0.52)';
          ctx.fillText(tok, tx, vizY + 2 * scale);
          tx += tw + 18 * scale;
        });
      } else if (idx === 1) {
        ctx.beginPath();
        const pts = 42;
        for (let p = 0; p <= pts; p++) {
          const frac = p / pts;
          const px = padX + frac * innerW;
          const py =
            vizY +
            10 * scale +
            Math.sin(frac * 18 - localTimeSec * 7.2) *
              (isCur ? 5.5 : 2.2) *
              scale *
              (0.4 + 0.6 * Math.sin(frac * Math.PI));
          if (p === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = isCur ? champagne : 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = (isCur ? 1.8 : 1.1) * scale;
        ctx.stroke();
      } else {
        const faderProg = isCur
          ? 0.35 + 0.45 * evaluateEasing(clamp((localTimeSec - 5.9) / 2.6, 0, 1), 'cubic_in_out')
          : 0.48;
        const trackY = vizY + 10 * scale;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.fillRect(padX, trackY, innerW - 62 * scale, 2 * scale);
        const fillW = (innerW - 62 * scale) * faderProg;
        ctx.fillStyle = isCur ? champagne : 'rgba(203, 213, 225, 0.45)';
        ctx.fillRect(padX, trackY, fillW, 2 * scale);
        ctx.beginPath();
        ctx.arc(padX + fillW, trackY + 1 * scale, 4.8 * scale, 0, Math.PI * 2);
        ctx.fillStyle = isCur ? '#FFFFFF' : '#94A3B8';
        ctx.fill();

        ctx.textAlign = 'right';
        ctx.font = `600 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = isCur ? champagneBright : 'rgba(148, 163, 184, 0.55)';
        ctx.fillText(`${(faderProg * 1.2).toFixed(2)}×`, railX + railW - 24 * scale, vizY + 3 * scale);
      }
    });
  } else if (mode === 'timeline_tools') {
    // =========================================================================
    // SCENE 03: PRO TIMELINE TOOLS — Hardware Console Left + Kinetic Ribbon Right
    // Lets the brushed-titanium motorized fader plate gleam on the upper-left,
    // while editorial header & minimalist 3-lane kinetic cut ribbon anchor right.
    // =========================================================================
    const rightScrim = ctx.createLinearGradient(width * 0.22, 0, width * 0.72, 0);
    rightScrim.addColorStop(0, `rgba(6, 7, 10, ${0.12 * env})`);
    rightScrim.addColorStop(0.55, `rgba(6, 7, 10, ${0.68 * env})`);
    rightScrim.addColorStop(1, `rgba(6, 7, 10, ${0.88 * env})`);
    ctx.fillStyle = rightScrim;
    ctx.fillRect(0, 0, width, height);

    const bottomScrim = ctx.createLinearGradient(0, height * 0.34, 0, height);
    bottomScrim.addColorStop(0, 'rgba(6, 7, 10, 0)');
    bottomScrim.addColorStop(0.55, `rgba(6, 7, 10, ${0.58 * env})`);
    bottomScrim.addColorStop(1, `rgba(6, 7, 10, ${0.88 * env})`);
    ctx.fillStyle = bottomScrim;
    ctx.fillRect(0, 0, width, height);

    ctx.globalAlpha = enter * env;

    // Locked directly to ALEX's MP3 phrases:
    // 0.0–2.2s: "Slice with Razor C,"
    // 2.2–4.2s: "ripple trim with B,"
    // 4.2–6.8s: "and drag keyframe diamonds"
    // 6.8–10.2s: "or audio gain straight on the timeline."
    const activeToolIdx =
      localTimeSec < 2.2 ? 0 : localTimeSec < 4.2 ? 1 : localTimeSec < 6.8 ? 2 : 3;

    // Top-Right Editorial Header (resting cleanly in the obsidian slate negative space above the ribbon)
    const hx = sx + sw * 0.44;
    const hw = sw * 0.54;
    const hy = sy + sh * 0.1 + (1 - enter) * 12 * scale;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = champagne;
    ctx.fillRect(hx, hy + 6 * scale, 30 * scale * enter, 1.8 * scale);
    ctx.font = `500 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#D6D3CD';
    ctx.fillText('03 · Precision Editing', hx + 42 * scale, hy, hw - 42 * scale);

    ctx.font = `800 ${Math.round(48 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 14 * scale;
    ctx.fillText('Cut, Ripple & Sculpt.', hx, hy + 28 * scale, hw);
    ctx.shadowBlur = 0;

    // Unboxed Tactile Shortcut Index Strip (hairline active underline)
    const toolSpecs = [
      { key: 'C', label: 'Razor' },
      { key: 'B', label: 'Ripple' },
      { key: '◆', label: 'Keyframes' },
      { key: 'dB', label: 'Gain' },
    ];
    const stripY = hy + 94 * scale;
    let toolCursorX = hx;
    toolSpecs.forEach((t, ti) => {
      const isAct = ti === activeToolIdx;
      ctx.font = `700 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
      const keyLabel = `[${t.key}]`;
      const kw = ctx.measureText(keyLabel).width;
      ctx.fillStyle = isAct ? champagneBright : 'rgba(148, 163, 184, 0.55)';
      ctx.fillText(keyLabel, toolCursorX, stripY);

      ctx.font = `${isAct ? '700' : '500'} ${Math.round(14.5 * scale)}px "Plus Jakarta Sans", sans-serif`;
      const lw = ctx.measureText(t.label).width;
      ctx.fillStyle = isAct ? '#FFFFFF' : 'rgba(203, 213, 225, 0.56)';
      ctx.fillText(t.label, toolCursorX + kw + 7 * scale, stripY - 1.5 * scale);

      if (isAct) {
        ctx.fillStyle = champagne;
        ctx.fillRect(toolCursorX, stripY + 21 * scale, kw + 7 * scale + lw, 1.8 * scale);
      }

      toolCursorX += kw + lw + 34 * scale;
    });

    // Precision 3-Lane Kinetic Timeline Ribbon (anchored bottom-right/center, leaving fader visible top-left!)
    const deckX = sx + sw * 0.30;
    const deckW = sw * 0.68;
    const deckY = sy + sh * 0.34 + (1 - enter) * 14 * scale;
    const deckH = sh * 0.42;

    drawObsidianSlab(ctx, deckX, deckY, deckW, deckH, 14 * scale, scale);

    const labelColW = 104 * scale;
    const laneLeft = deckX + labelColW + 14 * scale;
    const laneW = deckW - labelColW - 34 * scale;

    // Etched Broadcast Timecode Ruler
    const rulerY = deckY + 14 * scale;
    const rulerH = 26 * scale;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(deckX + 16 * scale, rulerY + rulerH, deckW - 32 * scale, 1 * scale);

    const majorTicks = 6;
    for (let m = 0; m <= majorTicks; m++) {
      const tx = laneLeft + (m / majorTicks) * laneW;
      ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
      ctx.fillRect(tx, rulerY + rulerH - 8 * scale, 1 * scale, 8 * scale);
      if (m < majorTicks) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `500 ${Math.round(11 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        ctx.fillText(`00:${String(18 + m * 2).padStart(2, '0')}`, tx + 5 * scale, rulerY + 2 * scale);
      }
    }

    const cutRatio = 0.46;
    const cutTriggered = localTimeSec >= 1.35;
    const cutFlash = cutTriggered ? Math.max(0, 1 - (localTimeSec - 1.35) / 0.55) : 0;
    const rippleProgress = evaluateEasing(clamp((localTimeSec - 2.35) / 1.45, 0, 1), 'cubic_in_out');
    const kfLift = evaluateEasing(clamp((localTimeSec - 4.4) / 1.4, 0, 1), 'cubic_in_out');
    const gainDip = evaluateEasing(clamp((localTimeSec - 7.0) / 1.2, 0, 1), 'cubic_in_out');
    const playheadRatio = clamp(0.12 + progress * 0.78, 0.1, 0.92);
    const playheadX = laneLeft + laneW * playheadRatio;

    const laneTopStart = rulerY + rulerH + 14 * scale;
    const laneGap = 11 * scale;
    const laneH = (deckH - (laneTopStart - deckY) - 18 * scale - laneGap * 2) / 3;

    // --- LANE 1: V1 VIDEO CUT & RIPPLE TRIM ---
    const l1Y = laneTopStart;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = activeToolIdx <= 1 ? champagneBright : 'rgba(148, 163, 184, 0.65)';
    ctx.fillText('V1  PLATE', deckX + 18 * scale, l1Y + laneH * 0.5);

    const gapW = cutTriggered ? (1 - rippleProgress) * 28 * scale + 3 * scale : 0;
    const leftClipW = laneW * cutRatio - gapW * 0.5;
    const rightClipStart = laneLeft + laneW * cutRatio + gapW * 0.5 - rippleProgress * 18 * scale;
    const rightClipW = Math.max(40 * scale, laneLeft + laneW - rightClipStart);

    if (!cutTriggered) {
      drawRoundedRect(ctx, laneLeft, l1Y, laneW, laneH, 7 * scale);
      ctx.fillStyle = 'rgba(229, 169, 82, 0.13)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(229, 169, 82, 0.42)';
      ctx.lineWidth = 1.1 * scale;
      ctx.stroke();
      ctx.font = `600 ${Math.round(13.5 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText('Anamorphic 65mm Master Take', laneLeft + 14 * scale, l1Y + laneH * 0.5);
    } else {
      drawRoundedRect(ctx, laneLeft, l1Y, leftClipW, laneH, 7 * scale);
      ctx.fillStyle = 'rgba(229, 169, 82, 0.15)';
      ctx.fill();
      ctx.strokeStyle = activeToolIdx === 0 ? champagne : 'rgba(229, 169, 82, 0.42)';
      ctx.lineWidth = 1.2 * scale;
      ctx.stroke();
      ctx.font = `600 ${Math.round(13 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText('Master Take · A', laneLeft + 14 * scale, l1Y + laneH * 0.5, leftClipW - 24 * scale);

      drawRoundedRect(ctx, rightClipStart, l1Y, rightClipW, laneH, 7 * scale);
      ctx.fillStyle = activeToolIdx === 1 ? 'rgba(229, 169, 82, 0.22)' : 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
      ctx.strokeStyle = activeToolIdx === 1 ? champagneBright : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.2 * scale;
      ctx.stroke();
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(
        activeToolIdx === 1 ? 'Master Take · B  (Ripple -1.4s)' : 'Master Take · B',
        rightClipStart + 14 * scale,
        l1Y + laneH * 0.5,
        rightClipW - 24 * scale,
      );

      if (cutFlash > 0.01) {
        const cutX = laneLeft + laneW * cutRatio;
        ctx.save();
        ctx.strokeStyle = `rgba(244, 202, 134, ${cutFlash})`;
        ctx.lineWidth = 2.2 * scale;
        ctx.shadowColor = champagne;
        ctx.shadowBlur = 12 * scale;
        ctx.beginPath();
        ctx.moveTo(cutX, l1Y - 6 * scale);
        ctx.lineTo(cutX, l1Y + laneH + 6 * scale);
        ctx.stroke();
        ctx.restore();
      }
    }

    // --- LANE 2: V3 BEZIER KEYFRAME MOTION CURVE ---
    const l2Y = l1Y + laneH + laneGap;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = activeToolIdx === 2 ? champagneBright : 'rgba(148, 163, 184, 0.65)';
    ctx.fillText('V3  CURVE', deckX + 18 * scale, l2Y + laneH * 0.5);

    drawRoundedRect(ctx, laneLeft, l2Y, laneW, laneH, 7 * scale);
    ctx.fillStyle = activeToolIdx === 2 ? 'rgba(229, 169, 82, 0.11)' : 'rgba(255, 255, 255, 0.035)';
    ctx.fill();
    ctx.strokeStyle = activeToolIdx === 2 ? 'rgba(229, 169, 82, 0.52)' : 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = 1.0 * scale;
    ctx.stroke();

    const k0x = laneLeft + laneW * 0.1;
    const k0y = l2Y + laneH * 0.74;
    const k1x = laneLeft + laneW * 0.52;
    const k1y = l2Y + laneH * (0.64 - kfLift * 0.42);
    const k2x = laneLeft + laneW * 0.9;
    const k2y = l2Y + laneH * 0.7;

    ctx.beginPath();
    ctx.moveTo(k0x, k0y);
    ctx.bezierCurveTo(k0x + laneW * 0.18, k0y, k1x - laneW * 0.16, k1y, k1x, k1y);
    ctx.bezierCurveTo(k1x + laneW * 0.16, k1y, k2x - laneW * 0.18, k2y, k2x, k2y);
    ctx.strokeStyle = activeToolIdx === 2 ? champagneBright : 'rgba(229, 169, 82, 0.68)';
    ctx.lineWidth = (activeToolIdx === 2 ? 2.2 : 1.5) * scale;
    ctx.stroke();

    [
      { x: k0x, y: k0y, hi: false },
      { x: k1x, y: k1y, hi: activeToolIdx === 2 },
      { x: k2x, y: k2y, hi: false },
    ].forEach((kf) => {
      ctx.save();
      ctx.translate(kf.x, kf.y);
      ctx.rotate(Math.PI / 4);
      const sz = (kf.hi ? 6.5 : 4.5) * scale;
      ctx.fillStyle = kf.hi ? '#FFFFFF' : champagne;
      ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
      ctx.restore();
    });

    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = `600 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = activeToolIdx === 2 ? champagneBright : 'rgba(203, 213, 225, 0.55)';
    ctx.fillText(`SCALE ${(1.0 + kfLift * 0.14).toFixed(2)}×`, laneLeft + laneW - 12 * scale, l2Y + 8 * scale);

    // --- LANE 3: A1 AUDIO WAVEFORM + SIDECHAIN GAIN ENVELOPE ---
    const l3Y = l2Y + laneH + laneGap;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = activeToolIdx === 3 ? champagneBright : 'rgba(148, 163, 184, 0.65)';
    ctx.fillText('A1  AUDIO', deckX + 18 * scale, l3Y + laneH * 0.5);

    drawRoundedRect(ctx, laneLeft, l3Y, laneW, laneH, 7 * scale);
    ctx.fillStyle = activeToolIdx === 3 ? 'rgba(229, 169, 82, 0.10)' : 'rgba(255, 255, 255, 0.035)';
    ctx.fill();
    ctx.strokeStyle = activeToolIdx === 3 ? 'rgba(229, 169, 82, 0.52)' : 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = 1.0 * scale;
    ctx.stroke();

    const bars = 56;
    for (let b = 0; b < bars; b++) {
      const frac = b / (bars - 1);
      const bx = laneLeft + 12 * scale + frac * (laneW - 24 * scale);
      const inDuckZone = frac > 0.28 && frac < 0.78;
      const duckAtten = inDuckZone ? 1 - gainDip * 0.42 : 1;
      const amp =
        (0.24 + 0.68 * Math.abs(Math.sin(b * 0.72 + 1.1) * Math.cos(b * 0.27))) *
        (laneH * 0.36) *
        duckAtten;
      ctx.fillStyle = inDuckZone && activeToolIdx === 3 ? 'rgba(229, 169, 82, 0.78)' : 'rgba(203, 213, 225, 0.44)';
      ctx.fillRect(bx, l3Y + laneH * 0.5 - amp, 2 * scale, amp * 2);
    }

    const baseGainY = l3Y + laneH * 0.32;
    const duckedGainY = l3Y + laneH * (0.32 + gainDip * 0.34);
    ctx.beginPath();
    ctx.moveTo(laneLeft + 10 * scale, baseGainY);
    ctx.lineTo(laneLeft + laneW * 0.24, baseGainY);
    ctx.lineTo(laneLeft + laneW * 0.30, duckedGainY);
    ctx.lineTo(laneLeft + laneW * 0.76, duckedGainY);
    ctx.lineTo(laneLeft + laneW * 0.82, baseGainY);
    ctx.lineTo(laneLeft + laneW - 10 * scale, baseGainY);
    ctx.strokeStyle = activeToolIdx === 3 ? '#FFFFFF' : 'rgba(241, 245, 249, 0.6)';
    ctx.lineWidth = 1.6 * scale;
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = `600 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = activeToolIdx === 3 ? champagneBright : 'rgba(203, 213, 225, 0.55)';
    ctx.fillText(`GAIN -${(1.5 + gainDip * 3.0).toFixed(1)} dB`, laneLeft + laneW - 12 * scale, l3Y + 8 * scale);

    // Razor-crisp vertical broadcast playhead line
    ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.fillRect(playheadX, rulerY + rulerH, 1.4 * scale, deckH - (rulerY + rulerH - deckY) - 12 * scale);
    ctx.beginPath();
    ctx.moveTo(playheadX - 5 * scale, rulerY + rulerH - 7 * scale);
    ctx.lineTo(playheadX + 5 * scale, rulerY + rulerH - 7 * scale);
    ctx.lineTo(playheadX, rulerY + rulerH);
    ctx.closePath();
    ctx.fillStyle = champagneBright;
    ctx.fill();
  } else if (mode === 'themes_and_fx') {
    // =========================================================================
    // SCENE 04: SURFACES, SHADERS & 3D — Tactile Editorial Index + Optical Viewport
    // Left 40%: Unboxed architectural palette index over soft CNC dial backdrop;
    // Right 51%: Single hero optical viewport morphing from Live Material Wipe
    // (0–5.8s) into an Isometric 3-Layer WebGL/3D/LUT Stack + 3-Way Wheels (5.8–11.2s).
    // =========================================================================
    const fullScrim = ctx.createLinearGradient(0, 0, width, 0);
    fullScrim.addColorStop(0, `rgba(6, 7, 10, ${0.90 * env})`);
    fullScrim.addColorStop(0.45, `rgba(6, 7, 10, ${0.78 * env})`);
    fullScrim.addColorStop(1, `rgba(6, 7, 10, ${0.80 * env})`);
    ctx.fillStyle = fullScrim;
    ctx.fillRect(0, 0, width, height);

    ctx.globalAlpha = enter * env;

    const lx = sx + sw * 0.02;
    const leftW = sw * 0.40;
    const topY = sy + sh * 0.11 + (1 - enter) * 14 * scale;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = champagne;
    ctx.fillRect(lx, topY + 6 * scale, 30 * scale * enter, 1.8 * scale);
    ctx.font = `500 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#D6D3CD';
    ctx.fillText('04 · Surfaces & Color Science', lx + 42 * scale, topY, leftW - 42 * scale);

    ctx.font = `800 ${Math.round(52 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 16 * scale;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('Five Surfaces.', lx, topY + 30 * scale, leftW);

    const subGrad = ctx.createLinearGradient(lx, topY + 92 * scale, lx + leftW * 0.85, topY + 140 * scale);
    subGrad.addColorStop(0, champagneBright);
    subGrad.addColorStop(1, champagne);
    ctx.fillStyle = subGrad;
    ctx.fillText('Infinite Shaders.', lx, topY + 90 * scale, leftW);
    ctx.shadowBlur = 0;

    // Unboxed Typographic Studio Surface Index (no blinding white rectangles!)
    const surfaceList = [
      { num: '01', name: 'Pitch Black', note: 'True OLED Contrast', swatch: '#0B0D12', rim: '#475569' },
      { num: '02', name: 'Liquid Glass', note: 'Specular Refraction', swatch: '#1C2E4A', rim: '#60A5FA' },
      { num: '03', name: 'Daylight Porcelain', note: 'Editorial Studio Paper', swatch: '#E2E8F0', rim: '#94A3B8' },
      { num: '04', name: 'Neo-Tokyo', note: 'High-Contrast Cinema', swatch: '#2A1228', rim: '#F43F5E' },
      { num: '05', name: 'Custom RGB', note: 'Live Accent Engine', swatch: '#2E2212', rim: '#E5A952' },
    ];
    const activeThemeIdx =
      localTimeSec < 1.6 ? 0 : localTimeSec < 3.2 ? 1 : localTimeSec < 4.5 ? 2 : 4;
    const listStartY = topY + 178 * scale;
    const rowH = 54 * scale;

    surfaceList.forEach((item, idx) => {
      const ry = listStartY + idx * rowH;
      const hi = (localTimeSec < 6.0 && idx === activeThemeIdx) || (localTimeSec >= 6.0 && idx === 1);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(lx, ry, leftW - 14 * scale, 1 * scale);

      if (hi) {
        ctx.fillStyle = champagne;
        ctx.fillRect(lx, ry, 44 * scale, 1.6 * scale);
      }

      drawRoundedRect(ctx, lx + 2 * scale, ry + 19 * scale, 16 * scale, 16 * scale, 4 * scale);
      ctx.fillStyle = item.swatch;
      ctx.fill();
      ctx.strokeStyle = hi ? champagneBright : item.rim;
      ctx.lineWidth = 1.2 * scale;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = hi ? champagne : 'rgba(186, 198, 214, 0.72)';
      ctx.fillText(item.num, lx + 28 * scale, ry + 27 * scale);

      ctx.font = `${hi ? '700' : '500'} ${Math.round(18 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = hi ? '#FFFFFF' : 'rgba(235, 240, 248, 0.78)';
      ctx.fillText(item.name, lx + 60 * scale, ry + 27 * scale);

      ctx.textAlign = 'right';
      ctx.font = `400 ${Math.round(13 * scale)}px "DM Sans", sans-serif`;
      ctx.fillStyle = hi ? '#F1F5F9' : 'rgba(212, 220, 232, 0.70)';
      ctx.fillText(item.note, lx + leftW - 16 * scale, ry + 27 * scale);
    });

    // Right 51% — ONE Hero Dual-Phase Optical Aperture Showcase Card
    const vpW = sw * 0.51;
    const vpH = sh * 0.64;
    const vpX = sx + sw - vpW - sw * 0.015;
    const vpY = sy + sh * 0.11 + (1 - enter) * 14 * scale;

    drawObsidianSlab(ctx, vpX, vpY, vpW, vpH, 16 * scale, scale);

    const stackBlend = evaluateEasing(clamp((localTimeSec - 5.6) / 0.8, 0, 1), 'cubic_in_out');
    const wipeBlend = 1 - stackBlend;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `600 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = champagne;
    ctx.fillText(
      stackBlend < 0.5 ? 'LIVE SURFACE FINISH  ·  MATERIAL WIPE' : 'COMPOSITOR STACK  ·  WEBGL2 + 3D + LUT',
      vpX + 24 * scale,
      vpY + 20 * scale,
    );

    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(vpX + 24 * scale, vpY + 46 * scale, vpW - 48 * scale, 1 * scale);

    const innerX = vpX + 24 * scale;
    const innerY = vpY + 62 * scale;
    const innerW = vpW - 48 * scale;
    const innerH = vpH - 178 * scale;

    // PHASE A: Tactile Material Surface Split Wipe (0.0s – 5.8s)
    if (wipeBlend > 0.01) {
      ctx.save();
      ctx.globalAlpha = enter * env * wipeBlend;
      const wipeRatio = 0.28 + 0.44 * (0.5 + 0.5 * Math.sin(localTimeSec * 0.95 - 0.8));
      const splitX = innerX + innerW * wipeRatio;

      ctx.save();
      drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 12 * scale);
      ctx.clip();

      const leftBg = ctx.createLinearGradient(innerX, innerY, innerX + innerW, innerY + innerH);
      leftBg.addColorStop(0, '#07080B');
      leftBg.addColorStop(1, '#101218');
      ctx.fillStyle = leftBg;
      ctx.fillRect(innerX, innerY, innerW, innerH);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1 * scale;
      for (let g = 1; g < 6; g++) {
        ctx.beginPath();
        ctx.moveTo(innerX + (innerW / 6) * g, innerY);
        ctx.lineTo(innerX + (innerW / 6) * g, innerY + innerH);
        ctx.stroke();
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, innerY, innerX + innerW - splitX, innerH);
      ctx.clip();

      const glassBg = ctx.createLinearGradient(innerX, innerY, innerX + innerW, innerY + innerH);
      glassBg.addColorStop(0, '#16243B');
      glassBg.addColorStop(0.55, '#1D293B');
      glassBg.addColorStop(1, '#261F18');
      ctx.fillStyle = glassBg;
      ctx.fillRect(innerX, innerY, innerW, innerH);

      const sheen = ctx.createLinearGradient(splitX - 30 * scale, innerY, splitX + 180 * scale, innerY + innerH);
      sheen.addColorStop(0, 'rgba(244, 202, 134, 0.24)');
      sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.08)');
      sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(innerX, innerY, innerW, innerH);
      ctx.restore();

      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const f = i / 60;
        const px = innerX + 28 * scale + f * (innerW - 56 * scale);
        const py =
          innerY +
          innerH * 0.54 +
          Math.sin(f * 10 + localTimeSec * 2.4) * 26 * scale * Math.sin(f * Math.PI);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = champagneBright;
      ctx.lineWidth = 2.2 * scale;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(splitX - 1 * scale, innerY, 2 * scale, innerH);
      ctx.beginPath();
      ctx.arc(splitX, innerY + innerH * 0.5, 11 * scale, 0, Math.PI * 2);
      ctx.fillStyle = '#0D0E12';
      ctx.fill();
      ctx.strokeStyle = champagneBright;
      ctx.lineWidth = 1.6 * scale;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `600 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
      ctx.fillText('PITCH BLACK', innerX + 16 * scale, innerY + 14 * scale);

      ctx.textAlign = 'right';
      ctx.fillStyle = champagneBright;
      ctx.fillText('LIQUID GLASS', innerX + innerW - 16 * scale, innerY + 14 * scale);
      ctx.restore();

      drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 12 * scale);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1 * scale;
      ctx.stroke();
      ctx.restore();
    }

    // PHASE B: Isometric 3-Layer Optical Shader & 3D Compositor Stack (5.8s – 11.2s)
    if (stackBlend > 0.01) {
      ctx.save();
      ctx.globalAlpha = enter * env * stackBlend;
      const layers = [
        { tag: 'LAYER 01', label: 'Animated WebGL2 Shader', dy: 72 * scale },
        { tag: 'LAYER 02', label: '3D Optical Stage', dy: 0 },
        { tag: 'LAYER 03', label: '3-Way Grade & .cube LUT', dy: -72 * scale },
      ];
      const cx = innerX + innerW * 0.27;
      const cy = innerY + innerH * 0.52;
      const planeW = innerW * 0.36;
      const planeH = 46 * scale;

      layers.forEach((lyItem, li) => {
        const floatY = Math.sin(localTimeSec * 2.2 + li * 1.1) * 3.5 * scale;
        const py = cy + lyItem.dy + floatY;
        ctx.save();
        ctx.translate(cx, py);
        ctx.transform(1, -0.14, 0.42, 0.78, 0, 0);
        drawRoundedRect(ctx, -planeW * 0.5, -planeH * 0.5, planeW, planeH, 9 * scale);
        ctx.fillStyle =
          li === 2
            ? 'rgba(229, 169, 82, 0.16)'
            : li === 1
              ? 'rgba(248, 250, 252, 0.09)'
              : 'rgba(18, 22, 32, 0.85)';
        ctx.fill();
        ctx.strokeStyle = li === 2 ? champagneBright : 'rgba(255, 255, 255, 0.24)';
        ctx.lineWidth = 1.3 * scale;
        ctx.stroke();
        ctx.restore();

        const labelX = innerX + innerW * 0.60;
        ctx.strokeStyle = 'rgba(229, 169, 82, 0.48)';
        ctx.lineWidth = 1 * scale;
        ctx.beginPath();
        ctx.moveTo(cx + planeW * 0.52, py);
        ctx.lineTo(labelX - 12 * scale, py);
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${Math.round(10.5 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = champagne;
        ctx.fillText(lyItem.tag, labelX, py - 10 * scale);
        ctx.font = `700 ${Math.round(15 * scale)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(lyItem.label, labelX, py + 8 * scale, innerX + innerW - labelX - 6 * scale);
      });
      ctx.restore();
    }

    // Integrated Bottom Footer Strip: 3-Way Primary Wheels (minimal obsidian + thin champagne rings)
    const footY = innerY + innerH + 18 * scale;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(innerX, footY, innerW, 1 * scale);

    const wheelMeta = [
      { name: 'LIFT', val: '+0.02', ox: 3, oy: -2 },
      { name: 'GAMMA', val: '+0.05', ox: -2, oy: 3 },
      { name: 'GAIN', val: '+0.08', ox: 4, oy: 1 },
    ];
    const wheelR = 23 * scale;
    wheelMeta.forEach((wm, wi) => {
      const wcx = innerX + 32 * scale + wi * 134 * scale;
      const wcy = footY + 46 * scale;

      ctx.beginPath();
      ctx.arc(wcx, wcy, wheelR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(229, 169, 82, 0.55)';
      ctx.lineWidth = 2.0 * scale;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1 * scale;
      ctx.beginPath();
      ctx.moveTo(wcx - wheelR + 4 * scale, wcy);
      ctx.lineTo(wcx + wheelR - 4 * scale, wcy);
      ctx.moveTo(wcx, wcy - wheelR + 4 * scale);
      ctx.lineTo(wcx, wcy + wheelR - 4 * scale);
      ctx.stroke();

      const dx = Math.cos(localTimeSec * 1.1 + wi * 1.7) * 5 * scale + wm.ox * scale;
      const dy = Math.sin(localTimeSec * 0.9 + wi * 2.1) * 4 * scale + wm.oy * scale;
      ctx.beginPath();
      ctx.arc(wcx + dx, wcy + dy, 3.6 * scale, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.round(11 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#D6D3CD';
      ctx.fillText(wm.name, wcx + wheelR + 12 * scale, wcy - 8 * scale);
      ctx.fillStyle = champagneBright;
      ctx.fillText(wm.val, wcx + wheelR + 12 * scale, wcy + 10 * scale);
    });

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `500 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
    ctx.fillText('16-BIT LINEAR  ·  .CUBE LUT', innerX + innerW, footY + 46 * scale);
  } else {
    // =========================================================================
    // SCENE 05: 5-PASS GPU PIPELINE & AI SKILLS — Unified Obsidian Hardware Monolith
    // Lets the bespoke gold-etched silicon GPU wafer & optical prism gleam above;
    // Anchors one unified 4-stage architectural monolith across the lower center.
    // =========================================================================
    const bandScrim = ctx.createLinearGradient(0, 0, 0, height);
    bandScrim.addColorStop(0, `rgba(6, 7, 10, ${0.76 * env})`);
    bandScrim.addColorStop(0.32, `rgba(6, 7, 10, ${0.18 * env})`);
    bandScrim.addColorStop(0.56, `rgba(6, 7, 10, ${0.72 * env})`);
    bandScrim.addColorStop(1, `rgba(6, 7, 10, ${0.92 * env})`);
    ctx.fillStyle = bandScrim;
    ctx.fillRect(0, 0, width, height);

    ctx.globalAlpha = enter * env;

    const mx = sx + sw * 0.04;
    const mw = sw * 0.92;
    const topY = sy + sh * 0.095 + (1 - enter) * 12 * scale;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = champagne;
    ctx.fillRect(mx, topY + 6 * scale, 32 * scale * enter, 1.8 * scale);
    ctx.font = `500 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#D6D3CD';
    ctx.fillText(eyebrow, mx + 44 * scale, topY, mw - 44 * scale);

    ctx.font = `800 ${Math.round(52 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 16 * scale;
    ctx.fillText(title, mx, topY + 28 * scale, mw);
    ctx.shadowBlur = 0;

    // Single unified 4-stage smoked-obsidian pipeline monolith (lower center, GPU silicon shines above!)
    const monoY = sy + sh * 0.44 + (1 - enter) * 14 * scale;
    const monoH = sh * 0.32;

    drawObsidianSlab(ctx, mx, monoY, mw, monoH, 16 * scale, scale);

    // Continuous champagne optical signal rail along top inner edge
    const railY = monoY + 1.5 * scale;
    const sweepW = mw * clamp(progress * 1.15, 0.08, 1);
    const railGrad = ctx.createLinearGradient(mx, railY, mx + sweepW, railY);
    railGrad.addColorStop(0, 'rgba(229, 169, 82, 0.15)');
    railGrad.addColorStop(0.85, champagne);
    railGrad.addColorStop(1, '#FFFFFF');
    ctx.fillStyle = railGrad;
    ctx.fillRect(mx + 14 * scale, railY, Math.max(0, sweepW - 28 * scale), 2 * scale);

    const passes = [
      {
        idx: '01',
        name: 'Ingest & Voice',
        spec: 'MP3 · Cinema Plates · Synced VO',
        foot: 'Zero-Latency Decode',
      },
      {
        idx: '02',
        name: '5-Pass GPU Graph',
        spec: 'WebGL2 Shaders · 3D · 3-Way LUT',
        foot: 'Deterministic Frame Cache',
      },
      {
        idx: '03',
        name: 'AI Editing Skills',
        spec: 'Auto-Reframe · PCM Beat Detect',
        foot: 'Script & MCP Tooling',
      },
      {
        idx: '04',
        name: 'Studio Master Export',
        spec: '60 FPS WebM · TypeScript .tsx',
        foot: '-14 LUFS Mixed Audio',
      },
    ];

    const activePass = Math.min(3, Math.floor(progress * 4.1));
    const colW = mw / 4;

    passes.forEach((ps, i) => {
      const cx = mx + i * colW;
      const isCur = i === activePass;
      const pad = 28 * scale;

      if (i > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
        ctx.fillRect(cx, monoY + 24 * scale, 1 * scale, monoH - 48 * scale);
      }

      if (isCur) {
        const hl = ctx.createLinearGradient(cx, monoY, cx, monoY + monoH);
        hl.addColorStop(0, 'rgba(229, 169, 82, 0.12)');
        hl.addColorStop(1, 'rgba(229, 169, 82, 0.01)');
        ctx.fillStyle = hl;
        ctx.fillRect(cx + 1 * scale, monoY + 3 * scale, colW - 2 * scale, monoH - 6 * scale);
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `600 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = isCur ? champagneBright : 'rgba(148, 163, 184, 0.62)';
      ctx.fillText(`PASS ${ps.idx}`, cx + pad, monoY + 26 * scale);

      ctx.font = `700 ${Math.round(23.5 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = isCur ? '#FFFFFF' : 'rgba(241, 245, 249, 0.72)';
      ctx.fillText(ps.name, cx + pad, monoY + 56 * scale, colW - pad * 2);

      ctx.font = `400 ${Math.round(14.5 * scale)}px "DM Sans", sans-serif`;
      ctx.fillStyle = isCur ? '#F1F5F9' : 'rgba(203, 213, 225, 0.78)';
      ctx.fillText(ps.spec, cx + pad, monoY + 94 * scale, colW - pad * 2);

      const footLineY = monoY + monoH - 46 * scale;
      ctx.fillStyle = isCur ? champagne : 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(cx + pad, footLineY, isCur ? 38 * scale : 20 * scale, 1.8 * scale);

      ctx.font = `500 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = isCur ? champagneBright : 'rgba(195, 205, 220, 0.72)';
      ctx.fillText(ps.foot, cx + pad, footLineY + 12 * scale, colW - pad * 2);
    });
  }

  ctx.restore();
}
