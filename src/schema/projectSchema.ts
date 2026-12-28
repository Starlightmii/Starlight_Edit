import { z } from 'zod';

export const AspectRatioKeySchema = z.enum(['16:9', '9:16', '1:1', '21:9']);
export type AspectRatioKey = z.infer<typeof AspectRatioKeySchema>;

export const ASPECT_RATIO_DIMENSIONS: Record<AspectRatioKey, { width: number; height: number; label: string }> = {
  '16:9': { width: 1920, height: 1080, label: '16:9 Landscape' },
  '9:16': { width: 1080, height: 1920, label: '9:16 Vertical' },
  '1:1': { width: 1080, height: 1080, label: '1:1 Square' },
  '21:9': { width: 2560, height: 1080, label: '21:9 Cinema' },
};

export const SAFE_ZONE_INSETS: Record<
  AspectRatioKey,
  { top: number; bottom: number; left: number; right: number }
> = {
  '16:9': { top: 0.08, bottom: 0.12, left: 0.06, right: 0.06 },
  '9:16': { top: 0.14, bottom: 0.18, left: 0.07, right: 0.07 },
  '1:1': { top: 0.09, bottom: 0.13, left: 0.07, right: 0.07 },
  '21:9': { top: 0.08, bottom: 0.12, left: 0.08, right: 0.08 },
};

export function inferAspectRatio(width: number, height: number): AspectRatioKey {
  const ratio = width / Math.max(1, height);
  if (ratio > 2.05) return '21:9';
  if (ratio > 1.35) return '16:9';
  if (ratio < 0.8) return '9:16';
  return '1:1';
}

export const AssetTypeSchema = z.enum(['audio', 'video', 'image', 'gltf', 'lut3d', 'sfx', 'font']);
export type AssetType = z.infer<typeof AssetTypeSchema>;

export const AssetSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/, 'Asset ID must be alphanumeric with _ or -'),
  type: AssetTypeSchema,
  name: z.string().min(1).optional(),
  path: z.string().min(1),
  hash: z.string().optional(),
  durationSec: z.number().nonnegative().optional(),
  sfxPreset: z.enum(['whoosh', 'sub_drop', 'ui_tick', 'glitch_riser']).optional(),
  lutData: z.string().optional(),
});
export type Asset = z.infer<typeof AssetSchema>;

export const EasingSchema = z.union([
  z.enum(['linear', 'expo_out', 'cubic_in_out', 'spring']),
  z.string().regex(/^spring\(\s*\d+(\.\d+)?\s*,\s*\d+(\.\d+)?\s*\)$/),
  z.string().regex(/^cubic-bezier\(/),
]);
export type EasingSpec = z.infer<typeof EasingSchema>;

export const KeyframePointSchema = z.object({
  timeSec: z.number().min(0),
  value: z.number().finite(),
  easing: EasingSchema.default('cubic_in_out'),
  bezier: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
});
export type KeyframePoint = z.infer<typeof KeyframePointSchema>;

export const ReactiveBindingSchema = z.object({
  property: z.string().min(1),
  source: z.enum(['audio.beatPulse', 'audio.bassEnergy']),
  amount: z.number().min(-2).max(2),
});
export type ReactiveBinding = z.infer<typeof ReactiveBindingSchema>;

export const TransitionTypeSchema = z.enum([
  'liquid_prism_sweep',
  'neural_warp_tunnel',
  'aurora_eclipse_bloom',
  'crt_glitch_degauss',
  'crt_beam_to_prism',
  'starlight_supernova_iris',
  'whip_pan_blur',
]);
export type TransitionType = z.infer<typeof TransitionTypeSchema>;

export const TransitionSchema = z.object({
  type: TransitionTypeSchema,
  durationSec: z.number().min(0.1).max(3.0),
});
export type TransitionSpec = z.infer<typeof TransitionSchema>;

export const ClipEffectSchema = z.object({
  type: z.enum([
    'chromatic_glitch',
    'optical_bloom',
    'dual_kawase_blur',
    'crt_phosphor',
    'bayer_dither',
    'film_grain',
  ]),
  intensity: z.number().min(0).max(25).default(0.5),
  threshold: z.number().min(0).max(1).optional(),
  triggerSecs: z.array(z.number().nonnegative()).optional(),
  enabled: z.boolean().default(true),
});
export type ClipEffect = z.infer<typeof ClipEffectSchema>;

export const TransformSchema = z.object({
  x: z.number().default(0),
  y: z.number().default(0),
  scale: z.number().min(0.05).max(5).default(1),
  rotationDeg: z.number().default(0),
  opacity: z.number().min(0).max(1).default(1),
});
export type ClipTransform = z.infer<typeof TransformSchema>;

export const ClipKindSchema = z.enum(['shader', 'template', 'scene3d', 'audio', 'video']);
export type ClipKind = z.infer<typeof ClipKindSchema>;

export const SpeedRampPointSchema = z.object({
  pos: z.number().min(0).max(1),
  speed: z.number().min(0.1).max(4.0),
});
export type SpeedRampPoint = z.infer<typeof SpeedRampPointSchema>;

export const ClipSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/, 'Clip ID must be alphanumeric with _ or -'),
  name: z.string().optional(),
  kind: ClipKindSchema,
  startSec: z.number().min(0),
  durationSec: z.number().gt(0.05, 'Clip durationSec must be > 0.05s'),
  // Shader clips
  preset: z.string().optional(),
  uniforms: z.record(z.string(), z.union([z.number(), z.boolean(), z.string()])).optional(),
  customGlsl: z.string().optional(),
  customWgsl: z.string().optional(),
  // Playback & compositing
  disabled: z.boolean().optional(),
  labelColor: z.enum(['cyan', 'violet', 'amber', 'emerald', 'rose', 'indigo']).optional(),
  speed: z.number().min(0.25).max(4.0).optional(),
  speedRamp: z.array(SpeedRampPointSchema).max(12).optional(),
  reversed: z.boolean().optional(),
  blendMode: z.enum(['normal', 'screen', 'add', 'multiply', 'overlay']).optional(),
  crop: z
    .object({
      top: z.number().min(0).max(48).default(0),
      right: z.number().min(0).max(48).default(0),
      bottom: z.number().min(0).max(48).default(0),
      left: z.number().min(0).max(48).default(0),
      radius: z.number().min(0).max(50).default(0),
    })
    .optional(),
  chromaKey: z
    .object({
      enabled: z.boolean().default(false),
      colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#00d048'),
      similarity: z.number().min(0.05).max(0.95).default(0.35),
    })
    .optional(),
  // Template clips
  templateId: z.string().optional(),
  props: z.record(z.string(), z.unknown()).optional(),
  // 3D clips
  scene3dPreset: z.enum(['orbital_torus', 'crystalline_monolith', 'particle_nebula', 'extruded_title_3d']).optional(),
  camera: z
    .object({
      distance: z.number().min(1).max(20).default(5.5),
      orbitSpeed: z.number().min(-4).max(4).default(0.45),
      elevation: z.number().min(-1.5).max(1.5).default(0.35),
      fovDeg: z.number().min(20).max(110).default(50),
    })
    .optional(),
  // Media / Audio / Voiceover clips
  assetId: z.string().optional(),
  sourceOffsetSec: z.number().min(0).optional(),
  gainDb: z.number().min(-60).max(18).optional(),
  fadeInSec: z.number().min(0).max(10).optional(),
  fadeOutSec: z.number().min(0).max(10).optional(),
  voiceoverText: z.string().max(600).optional(),
  voiceSpeaker: z.string().max(48).optional(),
  voiceName: z.string().max(32).optional(),
  voiceStyle: z.string().max(240).optional(),
  voiceRate: z.number().min(0.6).max(1.8).optional(),
  voicePitch: z.number().min(0.5).max(1.8).optional(),
  // Shared motion & VFX
  transform: TransformSchema.optional(),
  keyframes: z.record(z.string(), z.array(KeyframePointSchema)).optional(),
  reactiveBindings: z.array(ReactiveBindingSchema).optional(),
  effects: z.array(ClipEffectSchema).optional(),
  transitionOut: TransitionSchema.optional(),
});
export type Clip = z.infer<typeof ClipSchema>;

export const TrackKindSchema = z.enum(['visual', 'scene3d', 'audio']);
export type TrackKind = z.infer<typeof TrackKindSchema>;

export const TrackSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().optional(),
  kind: TrackKindSchema,
  zIndex: z.number().int().default(0),
  bus: z.enum(['dialogue', 'bgm', 'sfx', 'master']).optional(),
  muted: z.boolean().default(false),
  solo: z.boolean().default(false),
  locked: z.boolean().default(false),
  gainDb: z.number().min(-60).max(12).default(0),
  clips: z.array(ClipSchema),
});
export type Track = z.infer<typeof TrackSchema>;

export const ColorWheelSchema = z.object({
  r: z.number().min(-1).max(1).default(0),
  g: z.number().min(-1).max(1).default(0),
  b: z.number().min(-1).max(1).default(0),
});
export type ColorWheel = z.infer<typeof ColorWheelSchema>;

export const ToneCurvePointSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});
export type ToneCurvePoint = z.infer<typeof ToneCurvePointSchema>;

export const ToneCurvesSchema = z.object({
  master: z.array(ToneCurvePointSchema).max(12).optional(),
  r: z.array(ToneCurvePointSchema).max(12).optional(),
  g: z.array(ToneCurvePointSchema).max(12).optional(),
  b: z.array(ToneCurvePointSchema).max(12).optional(),
});
export type ToneCurves = z.infer<typeof ToneCurvesSchema>;

export const MasterGradeSchema = z.object({
  lutAssetId: z.string().nullable().default(null),
  exposure: z.number().min(-2).max(2).default(0),
  contrast: z.number().min(0.5).max(1.8).default(1.04),
  saturation: z.number().min(0).max(2).default(1.05),
  temperature: z.number().min(-1).max(1).optional(),
  vignette: z.number().min(0).max(1).default(0.18),
  lift: ColorWheelSchema.default({ r: 0, g: 0, b: 0 }),
  gamma: ColorWheelSchema.default({ r: 0, g: 0, b: 0 }),
  gain: ColorWheelSchema.default({ r: 0, g: 0, b: 0 }),
  curves: ToneCurvesSchema.optional(),
});
export type MasterGrade = z.infer<typeof MasterGradeSchema>;

export const MasterEqSchema = z.object({
  enabled: z.boolean().default(true),
  lowDb: z.number().min(-12).max(12).default(0),
  lowMidDb: z.number().min(-12).max(12).default(0),
  presenceDb: z.number().min(-12).max(12).default(0),
  airDb: z.number().min(-12).max(12).default(0),
});
export type MasterEq = z.infer<typeof MasterEqSchema>;

export const AudioMasterSchema = z.object({
  targetLufs: z.number().min(-24).max(-6).default(-14),
  truePeakDb: z.number().min(-6).max(0).default(-1.5),
  sidechainDuckBgmFromDialogue: z
    .object({
      enabled: z.boolean().default(true),
      duckDb: z.number().min(-24).max(0).default(-8),
      attackMs: z.number().min(5).max(500).default(25),
      releaseMs: z.number().min(20).max(2000).default(280),
    })
    .default({ enabled: true, duckDb: -8, attackMs: 25, releaseMs: 280 }),
  eq: MasterEqSchema.optional(),
});
export type AudioMaster = z.infer<typeof AudioMasterSchema>;

export const TimelineMarkerSchema = z.object({
  id: z.string().min(1),
  timeSec: z.number().min(0),
  label: z.string().min(1).max(60),
  color: z.string().default('#38BDF8'),
});
export type TimelineMarker = z.infer<typeof TimelineMarkerSchema>;

export const ProjectMetaSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).default('Neurostar Showcase'),
  width: z.number().int().min(320).max(7680).default(1920),
  height: z.number().int().min(240).max(4320).default(1080),
  fps: z.union([z.literal(24), z.literal(30), z.literal(60), z.literal(120)]).default(30),
  durationSec: z.number().gt(0.5).max(3600),
  colorSpace: z.enum(['rec709', 'srgb', 'display-p3']).default('rec709'),
  bpm: z.number().min(40).max(240).default(116),
  beatMarkersSec: z.array(z.number().nonnegative()).optional(),
  markers: z.array(TimelineMarkerSchema).optional(),
});
export type ProjectMeta = z.infer<typeof ProjectMetaSchema>;

export const StarEditProjectSchema = z.object({
  schemaVersion: z.literal('2.0.0'),
  project: ProjectMetaSchema,
  assets: z.array(AssetSchema),
  tracks: z.array(TrackSchema),
  masterGrade: MasterGradeSchema,
  audioMaster: AudioMasterSchema,
});
export type StarEditProject = z.infer<typeof StarEditProjectSchema>;

export interface SchemaValidationResult {
  ok: boolean;
  data?: StarEditProject;
  errors?: Array<{ path: string; message: string }>;
}

export function parseProjectDocument(raw: unknown): SchemaValidationResult {
  const result = StarEditProjectSchema.safeParse(raw);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  return {
    ok: false,
    errors: result.error.issues.map((issue) => ({
      path: issue.path.join('.') || '(root)',
      message: issue.message,
    })),
  };
}

export function quantizeSecondsToFrame(timeSec: number, fps: number): number {
  return Math.max(0, Math.round(timeSec * fps));
}

export function formatTimecode(timeSec: number, fps: number): string {
  const clamped = Math.max(0, timeSec);
  const totalFrames = Math.floor(clamped * fps + 1e-6);
  const frames = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}
