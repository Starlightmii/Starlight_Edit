import type { Asset } from '../schema/projectSchema';
import type { SfxPreset } from './EngineAdapter';
import {
  type MusicThemePreset,
  synthesizeSfxWav,
  synthesizeStudioMusicWav,
} from './audioEngine';

export type ImageStylePreset =
  | 'optical_prism'
  | 'abyssal_reef'
  | 'cinema_stage'
  | 'crystal_horizon'
  | 'obsidian_geo';

export type VideoMotionPreset =
  | 'caustic_waves'
  | 'starfield_warp'
  | 'prism_ribbons'
  | 'pulse_rings';

export const IMAGE_STYLE_OPTIONS: Array<{
  id: ImageStylePreset;
  name: string;
  palette: [string, string, string, string];
}> = [
  { id: 'optical_prism', name: 'Optical Prism', palette: ['#02060d', '#00f2fe', '#00ffaa', '#8b5cf6'] },
  { id: 'abyssal_reef', name: 'Abyssal Caustics', palette: ['#010a16', '#00c6ff', '#0072ff', '#38ef7d'] },
  { id: 'cinema_stage', name: 'Cinema Laser Stage', palette: ['#05060b', '#00f2fe', '#ec4899', '#f59e0b'] },
  { id: 'crystal_horizon', name: 'Crystal Horizon', palette: ['#040712', '#22d3ee', '#a855f7', '#fb7185'] },
  { id: 'obsidian_geo', name: 'Obsidian Monolith', palette: ['#050507', '#ff5526', '#fbbf24', '#38bdf8'] },
];

export const VIDEO_MOTION_OPTIONS: Array<{
  id: VideoMotionPreset;
  name: string;
  detail: string;
}> = [
  { id: 'caustic_waves', name: 'Optical Caustic Waves', detail: 'Refractive cyan fluid flow' },
  { id: 'starfield_warp', name: 'Hyperspace Starfield', detail: 'Parallax cosmic light streaks' },
  { id: 'prism_ribbons', name: 'Laser Prism Ribbons', detail: 'Sweeping anamorphic light arcs' },
  { id: 'pulse_rings', name: 'Harmonic Pulse Rings', detail: 'Beat-synced radial resonance' },
];

export const MUSIC_THEME_OPTIONS: Array<{
  id: MusicThemePreset;
  name: string;
  detail: string;
  defaultBpm: number;
}> = [
  { id: 'optical_synthwave', name: 'Optical Synthwave', detail: 'Dm9 cinema pads + punchy kick & arp', defaultBpm: 120 },
  { id: 'neo_tokyo_cyber', name: 'Neo-Tokyo Cyber', detail: 'Anime Em9 hyper-synth drive & arp', defaultBpm: 134 },
  { id: 'liquid_glass_ambient', name: 'Liquid Glass Harp', detail: 'Spatial Gmaj9 translucent crystal drift', defaultBpm: 96 },
  { id: 'deep_trench_ambient', name: 'Deep Trench Ambient', detail: 'Atmospheric underwater harmonic swell', defaultBpm: 92 },
  { id: 'kinetic_pulse', name: 'Kinetic Pulse', detail: 'Driving 128 BPM tech-house energy', defaultBpm: 128 },
  { id: 'crystal_horizon', name: 'Crystal Horizon', detail: 'Uplifting major-9 cinematic shimmer', defaultBpm: 112 },
];

export function hashPromptSeed(prompt: string): number {
  let h = 2166136261;
  const clean = prompt.trim().toLowerCase() || 'staredit-optical';
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makePrng(seed: number) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/**
 * Generates a high-resolution 1280×720 bespoke cinema image plate locally (zero API key required).
 */
export function generateStudioImagePlate(
  prompt: string,
  style: ImageStylePreset,
  width = 1280,
  height = 720,
): { asset: Asset; dataUrl: string } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const spec = IMAGE_STYLE_OPTIONS.find((s) => s.id === style) ?? IMAGE_STYLE_OPTIONS[0];
  const [bg, c1, c2, c3] = spec.palette;
  const rand = makePrng(hashPromptSeed(`${style}:${prompt}`));

  // Deep cinema void gradient
  const bgGrad = ctx.createRadialGradient(
    width * (0.35 + rand() * 0.3),
    height * (0.28 + rand() * 0.3),
    40,
    width * 0.5,
    height * 0.5,
    width * 0.85,
  );
  bgGrad.addColorStop(0, `${c1}38`);
  bgGrad.addColorStop(0.45, `${c3}24`);
  bgGrad.addColorStop(1, bg);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Volumetric atmospheric orbs
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 6; i++) {
    const cx = width * (0.1 + rand() * 0.8);
    const cy = height * (0.15 + rand() * 0.7);
    const r = width * (0.14 + rand() * 0.24);
    const color = i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, `${color}66`);
    g.addColorStop(0.5, `${color}1e`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Style-specific hero geometry & light ribbons
  if (style === 'optical_prism' || style === 'obsidian_geo') {
    const cx = width * 0.5;
    const cy = height * 0.5;
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.translate(cx + (rand() - 0.5) * 140, cy + (rand() - 0.5) * 80);
      ctx.rotate((rand() - 0.5) * 1.1);
      const sz = 110 + rand() * 190;
      const polyGrad = ctx.createLinearGradient(-sz, -sz, sz, sz);
      polyGrad.addColorStop(0, `${c1}75`);
      polyGrad.addColorStop(0.5, `${c2}35`);
      polyGrad.addColorStop(1, `${c3}60`);
      ctx.fillStyle = polyGrad;
      ctx.strokeStyle = `${c1}cc`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const sides = style === 'optical_prism' ? 3 : 6;
      for (let s = 0; s < sides; s++) {
        const ang = (s / sides) * Math.PI * 2 - Math.PI / 2;
        const px = Math.cos(ang) * sz;
        const py = Math.sin(ang) * sz;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Sweeping refractive ribbons / horizon waves
    for (let w = 0; w < 9; w++) {
      ctx.beginPath();
      const yBase = height * (0.28 + w * 0.065);
      const amp = 28 + rand() * 75;
      const freq = 0.002 + rand() * 0.004;
      const phase = rand() * Math.PI * 2;
      for (let x = 0; x <= width; x += 24) {
        const y = yBase + Math.sin(x * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const strokeGrad = ctx.createLinearGradient(0, yBase, width, yBase);
      strokeGrad.addColorStop(0, 'rgba(0,0,0,0)');
      strokeGrad.addColorStop(0.3, `${c1}aa`);
      strokeGrad.addColorStop(0.7, `${c2}bb`);
      strokeGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.strokeStyle = strokeGrad;
      ctx.lineWidth = 2.5 + rand() * 5;
      ctx.stroke();
    }
  }

  // Anamorphic horizontal lens flare & fine specular starlight
  const flareY = height * (0.42 + (rand() - 0.5) * 0.16);
  const flare = ctx.createLinearGradient(0, flareY, width, flareY);
  flare.addColorStop(0, 'rgba(0,0,0,0)');
  flare.addColorStop(0.5, `${c1}aa`);
  flare.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = flare;
  ctx.fillRect(0, flareY - 2, width, 4);

  for (let s = 0; s < 140; s++) {
    const sx = rand() * width;
    const sy = rand() * height;
    const sr = 0.7 + rand() * 2.2;
    ctx.fillStyle = s % 4 === 0 ? `${c1}dd` : 'rgba(240, 250, 255, 0.75)';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Subtle cinematic vignette
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    width * 0.25,
    width * 0.5,
    height * 0.5,
    width * 0.72,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.58)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/png');
  const label = prompt.trim()
    ? `${spec.name} · ${prompt.trim().slice(0, 24)}`
    : `${spec.name} Plate`;
  const id = `gen_img_${Date.now().toString(36)}`;
  const asset: Asset = {
    id,
    name: label,
    type: 'image',
    path: dataUrl,
    durationSec: 4.5,
  };
  return { asset, dataUrl };
}

function drawMotionVideoFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  durationSec: number,
  preset: VideoMotionPreset,
  seed: number,
): void {
  const phase = (t / Math.max(0.5, durationSec)) * Math.PI * 2;
  ctx.fillStyle = '#03060d';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  if (preset === 'caustic_waves') {
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      const base = height * (0.2 + i * 0.1);
      for (let x = 0; x <= width; x += 16) {
        const y =
          base +
          Math.sin(x * 0.012 + phase * 2 + i * 0.9) * 30 +
          Math.cos(x * 0.007 - phase + i) * 18;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(0, 242, 254, 0.55)' : 'rgba(0, 255, 170, 0.45)';
      ctx.lineWidth = 4 + (i % 3) * 2;
      ctx.stroke();
    }
  } else if (preset === 'starfield_warp') {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const rand = makePrng(seed);
    for (let i = 0; i < 120; i++) {
      const ang = rand() * Math.PI * 2;
      const offset = rand();
      const depth = ((offset + t / durationSec) % 1) + 0.04;
      const r1 = depth * width * 0.65;
      const r0 = Math.max(0, r1 - depth * 44);
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(0, 242, 254, 0.85)' : 'rgba(179, 102, 255, 0.75)';
      ctx.lineWidth = 1 + depth * 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }
  } else if (preset === 'prism_ribbons') {
    const cx = width * 0.5;
    const cy = height * 0.5;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(phase * (i % 2 === 0 ? 1 : -1) + i * 0.52);
      const grad = ctx.createLinearGradient(-width * 0.45, 0, width * 0.45, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, i % 2 === 0 ? 'rgba(0,242,254,0.65)' : 'rgba(179,102,255,0.65)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(-width * 0.45, -14 - i * 2, width * 0.9, 28);
      ctx.restore();
    }
  } else {
    // pulse_rings
    const cx = width * 0.5;
    const cy = height * 0.5;
    for (let i = 0; i < 8; i++) {
      const u = ((t / durationSec) * 2 + i / 8) % 1;
      const r = u * width * 0.58;
      ctx.strokeStyle = i % 2 === 0 ? `rgba(0, 242, 254, ${(1 - u) * 0.85})` : `rgba(0, 255, 170, ${(1 - u) * 0.75})`;
      ctx.lineWidth = 3 + (1 - u) * 5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Generates a real playable animated WebM video loop locally via Canvas + MediaRecorder
 * (zero API key required; gracefully falls back to a crisp PNG plate if MediaRecorder is unavailable).
 */
export async function generateStudioVideoClip(
  prompt: string,
  preset: VideoMotionPreset,
  durationSec = 3.0,
): Promise<{ asset: Asset; previewUrl: string; isVideo: boolean }> {
  const safeDur = Math.max(2, Math.min(6, durationSec));
  const width = 640;
  const height = 360;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const seed = hashPromptSeed(`${preset}:${prompt}`);
  const spec = VIDEO_MOTION_OPTIONS.find((v) => v.id === preset) ?? VIDEO_MOTION_OPTIONS[0];
  const label = prompt.trim()
    ? `${spec.name} · ${prompt.trim().slice(0, 20)}`
    : `${spec.name} (${safeDur}s)`;

  const canRecord =
    typeof MediaRecorder !== 'undefined' && typeof canvas.captureStream === 'function';

  if (!canRecord) {
    drawMotionVideoFrame(ctx, width, height, safeDur * 0.35, safeDur, preset, seed);
    const dataUrl = canvas.toDataURL('image/png');
    return {
      asset: {
        id: `gen_vid_${Date.now().toString(36)}`,
        name: label,
        type: 'image',
        path: dataUrl,
        durationSec: safeDur,
      },
      previewUrl: dataUrl,
      isVideo: false,
    };
  }

  const stream = canvas.captureStream(30);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : 'video/webm';

  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const recordedBlob = await new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: 'video/webm' }));
    };
    recorder.start(100);
    const startMs = performance.now();
    const step = () => {
      const elapsed = (performance.now() - startMs) / 1000;
      drawMotionVideoFrame(ctx, width, height, Math.min(elapsed, safeDur), safeDur, preset, seed);
      if (elapsed < safeDur) {
        requestAnimationFrame(step);
      } else {
        if (recorder.state !== 'inactive') recorder.stop();
      }
    };
    requestAnimationFrame(step);
  });

  stream.getTracks().forEach((tr) => tr.stop());
  const blobUrl = URL.createObjectURL(recordedBlob);
  return {
    asset: {
      id: `gen_vid_${Date.now().toString(36)}`,
      name: label,
      type: 'video',
      path: blobUrl,
      durationSec: safeDur,
    },
    previewUrl: blobUrl,
    isVideo: true,
  };
}

/**
 * Generates a real playable .wav music soundtrack asset locally.
 */
export function generateStudioMusicAsset(
  theme: MusicThemePreset,
  durationSec = 8,
  bpm = 120,
): { asset: Asset; dataUrl: string } {
  const synth = synthesizeStudioMusicWav(theme, durationSec, bpm);
  const spec = MUSIC_THEME_OPTIONS.find((m) => m.id === theme) ?? MUSIC_THEME_OPTIONS[0];
  const asset: Asset = {
    id: `gen_bgm_${Date.now().toString(36)}`,
    name: `${spec.name} · ${bpm} BPM`,
    type: 'audio',
    path: synth.dataUrl,
    durationSec: synth.durationSec,
  };
  return { asset, dataUrl: synth.dataUrl };
}

/**
 * Generates a real playable .wav SFX asset locally.
 */
export function generateStudioSfxAsset(
  preset: SfxPreset,
  durationSec = 1.0,
): { asset: Asset; dataUrl: string } {
  const synth = synthesizeSfxWav(preset, durationSec);
  const labels: Record<SfxPreset, string> = {
    sub_drop: 'Cinema Sub-Drop WAV',
    whoosh: 'Optical Prism Whoosh WAV',
    ui_tick: 'Crystal UI Tick WAV',
    glitch_riser: 'Tension Glitch Riser WAV',
  };
  const asset: Asset = {
    id: `gen_sfx_${Date.now().toString(36)}`,
    name: labels[preset],
    type: 'sfx',
    path: synth.dataUrl,
    sfxPreset: preset,
    durationSec: synth.durationSec,
  };
  return { asset, dataUrl: synth.dataUrl };
}
