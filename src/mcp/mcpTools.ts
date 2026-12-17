import { z } from 'zod';
import {
  ASPECT_RATIO_DIMENSIONS,
  AspectRatioKeySchema,
  AssetTypeSchema,
  type Clip,
  ClipEffectSchema,
  ClipKindSchema,
  ClipSchema,
  ColorWheelSchema,
  EasingSchema,
  type StarEditProject,
  StarEditProjectSchema,
  TrackKindSchema,
  TransitionTypeSchema,
} from '../schema/projectSchema';
import { exportToOtio } from '../schema/otioExport';
import { findPrimaryVisualTrack, snapCloseGaps, validateTimeline } from '../schema/validator';
import { SHADER_PRESETS } from '../engine/shaders';
import { MOTION_TEMPLATES } from '../engine/templates';
import { TRANSITION_PRESETS } from '../engine/transitions';
import { SCENE3D_PRESETS } from '../engine/scene3d';
import { BUILTIN_LUTS } from '../engine/lutParser';
import { buildCaptionClipsFromSrt, generateDemoSrt, parseSrt } from '../engine/srtParser';
import { validateWgslSyntax } from '../engine/webgpuRenderer';

export type McpToolCategory =
  | 'Project'
  | 'Timeline'
  | 'Video & Clips'
  | 'Motion, 3D & FX'
  | 'Color & Assets'
  | 'Audio & Captions'
  | 'Macros & QA';

export interface McpToolDefinition {
  name: string;
  description: string;
  category: McpToolCategory;
  inputSchema: Record<string, unknown>;
  sampleArgs: Record<string, unknown>;
}

export interface ProjectHistoryStore {
  project: StarEditProject;
  past: StarEditProject[];
  future: StarEditProject[];
}

export interface McpToolDispatchResult {
  ok: boolean;
  tool: string;
  mutated: boolean;
  summary: string;
  data: Record<string, unknown>;
  uiAction?: {
    type: 'open_contact_sheet' | 'inspect_frames';
    cols?: number;
    rows?: number;
    timestampsSec?: number[];
  };
}

export const MCP_TOOL_DEFINITIONS: McpToolDefinition[] = [
  // ── 1. PROJECT & DISCOVERY ──────────────────────────────────────────────
  {
    name: 'project_get_summary',
    description: 'Return project metadata, track/clip counts, duration, FPS, BPM, markers, and validation status.',
    category: 'Project',
    inputSchema: { type: 'object', properties: {} },
    sampleArgs: {},
  },
  {
    name: 'project_update_settings',
    description: 'Update project title, aspectRatio (16:9/9:16/1:1/21:9), dimensions (width/height), fps (24/30/60/120), durationSec, or bpm.',
    category: 'Project',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        aspectRatio: { type: 'string', enum: ['16:9', '9:16', '1:1', '21:9'] },
        width: { type: 'number' },
        height: { type: 'number' },
        fps: { type: 'number', enum: [24, 30, 60, 120] },
        durationSec: { type: 'number' },
        bpm: { type: 'number' },
      },
    },
    sampleArgs: { aspectRatio: '9:16', fps: 60 },
  },
  {
    name: 'project_search_clips',
    description: 'Search and filter clips across all tracks by kind, trackId, nameContains, templateId, preset, or time window.',
    category: 'Project',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['shader', 'template', 'scene3d', 'audio', 'video'] },
        trackId: { type: 'string' },
        nameContains: { type: 'string' },
        templateId: { type: 'string' },
        preset: { type: 'string' },
        atTimeSec: { type: 'number' },
      },
    },
    sampleArgs: { kind: 'template' },
  },
  {
    name: 'project_undo',
    description: 'Revert the last transactional mutation in shared human/agent Undo history.',
    category: 'Project',
    inputSchema: { type: 'object', properties: {} },
    sampleArgs: {},
  },
  {
    name: 'project_redo',
    description: 'Re-apply the last undone mutation in shared human/agent Redo history.',
    category: 'Project',
    inputSchema: { type: 'object', properties: {} },
    sampleArgs: {},
  },
  {
    name: 'timeline_validate',
    description: 'Validate zero-gap seams, overlaps, asset references, and safe-zone bounds. Optionally auto-fixes gaps.',
    category: 'Project',
    inputSchema: {
      type: 'object',
      properties: { autoFixGaps: { type: 'boolean', default: false } },
    },
    sampleArgs: { autoFixGaps: true },
  },
  {
    name: 'agent_get_playbook',
    description: 'Return a structured quick-start cheat sheet of all valid presets (shaders, templates, transitions, 3D, LUTs, SFX) and 1-call workflows.',
    category: 'Project',
    inputSchema: { type: 'object', properties: {} },
    sampleArgs: {},
  },

  // ── 2. TIMELINE, TRACKS, MARKERS & TRANSITIONS ──────────────────────────
  {
    name: 'track_create',
    description: 'Create a new visual, scene3d, or audio track with specified zIndex or audio bus.',
    category: 'Timeline',
    inputSchema: {
      type: 'object',
      required: ['id', 'kind'],
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        kind: { type: 'string', enum: ['visual', 'scene3d', 'audio'] },
        zIndex: { type: 'number' },
        bus: { type: 'string', enum: ['dialogue', 'bgm', 'sfx', 'master'] },
      },
    },
    sampleArgs: { id: 'track_overlay_fx', name: 'Overlay FX', kind: 'visual', zIndex: 15 },
  },
  {
    name: 'track_update',
    description: 'Update a track name, muted, solo, locked, gainDb, zIndex, or audio bus.',
    category: 'Timeline',
    inputSchema: {
      type: 'object',
      required: ['trackId'],
      properties: {
        trackId: { type: 'string' },
        name: { type: 'string' },
        muted: { type: 'boolean' },
        solo: { type: 'boolean' },
        locked: { type: 'boolean' },
        gainDb: { type: 'number' },
        zIndex: { type: 'number' },
        bus: { type: 'string', enum: ['dialogue', 'bgm', 'sfx', 'master'] },
      },
    },
    sampleArgs: { trackId: 'track_audio_bgm', gainDb: -6, muted: false },
  },
  {
    name: 'track_delete',
    description: 'Remove a track by trackId (refuses to delete the last remaining visual track).',
    category: 'Timeline',
    inputSchema: {
      type: 'object',
      required: ['trackId'],
      properties: { trackId: { type: 'string' } },
    },
    sampleArgs: { trackId: 'track_overlay_fx' },
  },
  {
    name: 'marker_add',
    description: 'Place a named chapter or beat cue marker on the timeline ruler at timeSec.',
    category: 'Timeline',
    inputSchema: {
      type: 'object',
      required: ['timeSec', 'label'],
      properties: {
        timeSec: { type: 'number' },
        label: { type: 'string' },
        color: { type: 'string' },
      },
    },
    sampleArgs: { timeSec: 5.0, label: 'Hook Drop', color: '#38BDF8' },
  },
  {
    name: 'marker_delete',
    description: 'Remove a timeline chapter marker by markerId.',
    category: 'Timeline',
    inputSchema: {
      type: 'object',
      required: ['markerId'],
      properties: { markerId: { type: 'string' } },
    },
    sampleArgs: { markerId: 'm_1' },
  },
  {
    name: 'transition_set',
    description: 'Attach, update, or remove (type: null) a centered cross-scene bridge transition on a clip cut seam.',
    category: 'Timeline',
    inputSchema: {
      type: 'object',
      required: ['clipId'],
      properties: {
        clipId: { type: 'string' },
        type: { type: ['string', 'null'] },
        durationSec: { type: 'number', default: 0.8 },
      },
    },
    sampleArgs: { clipId: 'scene_1_bg', type: 'starlight_supernova_iris', durationSec: 0.9 },
  },
  {
    name: 'transition_apply_all',
    description: 'Apply a centered bridge transition (or cycle through multiple transitions) across all primary visual cut seams in 1 call.',
    category: 'Timeline',
    inputSchema: {
      type: 'object',
      properties: {
        types: { type: 'array', items: { type: 'string' } },
        durationSec: { type: 'number', default: 0.8 },
      },
    },
    sampleArgs: { types: ['liquid_prism_sweep', 'aurora_eclipse_bloom'], durationSec: 0.85 },
  },

  // ── 3. VIDEO & CLIP EDITING ─────────────────────────────────────────────
  {
    name: 'clip_add',
    description: 'Add a validated shader, template, scene3d, audio, or video clip onto a track using seconds-first timing.',
    category: 'Video & Clips',
    inputSchema: {
      type: 'object',
      required: ['trackId', 'clip'],
      properties: {
        trackId: { type: 'string' },
        clip: { type: 'object' },
      },
    },
    sampleArgs: {
      trackId: 'track_mograph',
      clip: {
        id: 'agent_callout_01',
        name: 'Agent Callout',
        kind: 'template',
        templateId: 'kinetic_headline_slam',
        startSec: 5.2,
        durationSec: 3.0,
        props: { eyebrow: 'MCP LIVE EDIT', line1: 'SYNCED STATE.', line2: 'ZERO GAPS.', slamAtSec: 1.0 },
      },
    },
  },
  {
    name: 'clip_update',
    description: 'Patch an existing clip by clipId (timing, name, template props, shader uniforms, transform, crop, chromaKey, speed, blendMode, or gainDb).',
    category: 'Video & Clips',
    inputSchema: {
      type: 'object',
      required: ['clipId', 'patch'],
      properties: {
        clipId: { type: 'string' },
        patch: { type: 'object' },
      },
    },
    sampleArgs: {
      clipId: 'hero_title',
      patch: { props: { line1: 'LOCAL GPU STUDIO.', line2: 'AGENT READY.' } },
    },
  },
  {
    name: 'clip_delete',
    description: 'Delete a clip from the timeline by clipId.',
    category: 'Video & Clips',
    inputSchema: {
      type: 'object',
      required: ['clipId'],
      properties: { clipId: { type: 'string' } },
    },
    sampleArgs: { clipId: 'sfx_seam_1' },
  },
  {
    name: 'clip_ripple_delete',
    description: 'Delete a clip and automatically ripple-shift all downstream clips on the same track backward to leave zero gap.',
    category: 'Video & Clips',
    inputSchema: {
      type: 'object',
      required: ['clipId'],
      properties: { clipId: { type: 'string' } },
    },
    sampleArgs: { clipId: 'scene_2_bg' },
  },
  {
    name: 'clip_duplicate',
    description: 'Clone an existing clip immediately after itself or at targetStartSec with a unique clip ID.',
    category: 'Video & Clips',
    inputSchema: {
      type: 'object',
      required: ['clipId'],
      properties: {
        clipId: { type: 'string' },
        newClipId: { type: 'string' },
        targetStartSec: { type: 'number' },
      },
    },
    sampleArgs: { clipId: 'hero_title', targetStartSec: 6.0 },
  },
  {
    name: 'clip_split',
    description: 'Split a clip into two contiguous clips at an exact splitTimeSec timestamp.',
    category: 'Video & Clips',
    inputSchema: {
      type: 'object',
      required: ['clipId', 'splitTimeSec'],
      properties: {
        clipId: { type: 'string' },
        splitTimeSec: { type: 'number' },
      },
    },
    sampleArgs: { clipId: 'scene_1_bg', splitTimeSec: 2.5 },
  },
  {
    name: 'clip_trim',
    description: 'Precisely trim or retime a clip startSec and/or durationSec.',
    category: 'Video & Clips',
    inputSchema: {
      type: 'object',
      required: ['clipId'],
      properties: {
        clipId: { type: 'string' },
        startSec: { type: 'number' },
        durationSec: { type: 'number' },
      },
    },
    sampleArgs: { clipId: 'hero_title', startSec: 0, durationSec: 4.5 },
  },
  {
    name: 'clip_set_speed_blend',
    description: 'Set clip playback speed (0.25x–4.0x), reverse flag, and compositing blendMode (normal/screen/add/multiply/overlay).',
    category: 'Video & Clips',
    inputSchema: {
      type: 'object',
      required: ['clipId'],
      properties: {
        clipId: { type: 'string' },
        speed: { type: 'number' },
        reversed: { type: 'boolean' },
        blendMode: { type: 'string', enum: ['normal', 'screen', 'add', 'multiply', 'overlay'] },
      },
    },
    sampleArgs: { clipId: 'scene_1_bg', speed: 1.5, reversed: false, blendMode: 'screen' },
  },
  {
    name: 'clip_set_crop_chroma',
    description: 'Configure inset/rounded crop (%) and/or green/blue-screen chromaKey compositing on any visual clip.',
    category: 'Video & Clips',
    inputSchema: {
      type: 'object',
      required: ['clipId'],
      properties: {
        clipId: { type: 'string' },
        crop: {
          type: 'object',
          properties: {
            top: { type: 'number' },
            right: { type: 'number' },
            bottom: { type: 'number' },
            left: { type: 'number' },
            radius: { type: 'number' },
          },
        },
        chromaKey: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean' },
            colorHex: { type: 'string' },
            similarity: { type: 'number' },
          },
        },
      },
    },
    sampleArgs: {
      clipId: 'hero_title',
      crop: { top: 4, bottom: 4, left: 6, right: 6, radius: 12 },
    },
  },

  // ── 4. MOTION, 3D, KEYFRAMES & SHADERS ──────────────────────────────────
  {
    name: 'registry_list_templates',
    description: 'List all available safe-zone-locked motion graphics templates, 3D stage presets, transitions, and built-in 3D LUTs.',
    category: 'Motion, 3D & FX',
    inputSchema: { type: 'object', properties: {} },
    sampleArgs: {},
  },
  {
    name: 'registry_list_shaders',
    description: 'List all built-in GPU WebGL2/WGSL shader presets and their default uniform parameters.',
    category: 'Motion, 3D & FX',
    inputSchema: { type: 'object', properties: {} },
    sampleArgs: {},
  },
  {
    name: 'keyframe_set',
    description: 'Insert or update a seconds-based keyframe point with easing/spring curve on a clip property.',
    category: 'Motion, 3D & FX',
    inputSchema: {
      type: 'object',
      required: ['clipId', 'property', 'timeSec', 'value'],
      properties: {
        clipId: { type: 'string' },
        property: { type: 'string' },
        timeSec: { type: 'number' },
        value: { type: 'number' },
        easing: { type: 'string' },
      },
    },
    sampleArgs: {
      clipId: 'hero_title',
      property: 'transform.scale',
      timeSec: 1.2,
      value: 1.08,
      easing: 'spring(240, 18)',
    },
  },
  {
    name: 'keyframe_clear',
    description: 'Clear keyframes for one property (or all properties if property is omitted) on a clip.',
    category: 'Motion, 3D & FX',
    inputSchema: {
      type: 'object',
      required: ['clipId'],
      properties: {
        clipId: { type: 'string' },
        property: { type: 'string' },
      },
    },
    sampleArgs: { clipId: 'hero_title', property: 'transform.scale' },
  },
  {
    name: 'effect_add',
    description: 'Add a post-FX node (chromatic_glitch, optical_bloom, crt_phosphor, film_grain, dual_kawase_blur, bayer_dither) to a clip.',
    category: 'Motion, 3D & FX',
    inputSchema: {
      type: 'object',
      required: ['clipId', 'effect'],
      properties: {
        clipId: { type: 'string' },
        effect: { type: 'object' },
      },
    },
    sampleArgs: {
      clipId: 'glass_bento',
      effect: { type: 'optical_bloom', intensity: 0.55, threshold: 0.72, enabled: true },
    },
  },
  {
    name: 'clip_set_shader_code',
    description: 'Attach or clear custom GLSL (WebGL2) or WGSL (WebGPU/wgpu) shader code on a clip with WGSL line/col syntax validation.',
    category: 'Motion, 3D & FX',
    inputSchema: {
      type: 'object',
      required: ['clipId', 'language'],
      properties: {
        clipId: { type: 'string' },
        language: { type: 'string', enum: ['glsl', 'wgsl'] },
        source: { type: ['string', 'null'] },
      },
    },
    sampleArgs: {
      clipId: 'scene_1_bg',
      language: 'wgsl',
      source:
        '@vertex fn vs_main(@builtin(vertex_index) idx: u32) -> @builtin(position) vec4<f32> { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }\n@fragment fn fs_main() -> @location(0) vec4<f32> { return vec4<f32>(0.1, 0.5, 0.9, 1.0); }',
    },
  },
  {
    name: 'clip_set_camera_3d',
    description: 'Adjust a 3D stage clip preset and PBR camera parameters (distance, orbitSpeed, elevation, fovDeg).',
    category: 'Motion, 3D & FX',
    inputSchema: {
      type: 'object',
      required: ['clipId'],
      properties: {
        clipId: { type: 'string' },
        scene3dPreset: {
          type: 'string',
          enum: ['orbital_torus', 'crystalline_monolith', 'particle_nebula', 'extruded_title_3d'],
        },
        distance: { type: 'number' },
        orbitSpeed: { type: 'number' },
        elevation: { type: 'number' },
        fovDeg: { type: 'number' },
      },
    },
    sampleArgs: { clipId: 'stage_3d_torus', distance: 4.6, orbitSpeed: 0.85, fovDeg: 54 },
  },

  // ── 5. COLOR GRADING & ASSETS ───────────────────────────────────────────
  {
    name: 'color_grade_set',
    description: 'Update DaVinci-style master grade parameters (exposure, contrast, saturation, vignette, lift/gamma/gain, lutAssetId).',
    category: 'Color & Assets',
    inputSchema: {
      type: 'object',
      properties: {
        exposure: { type: 'number' },
        contrast: { type: 'number' },
        saturation: { type: 'number' },
        vignette: { type: 'number' },
        lutAssetId: { type: ['string', 'null'] },
        lift: { type: 'object' },
        gamma: { type: 'object' },
        gain: { type: 'object' },
      },
    },
    sampleArgs: { exposure: 0.08, contrast: 1.12, saturation: 1.15, vignette: 0.28 },
  },
  {
    name: 'color_apply_lut',
    description: 'Apply a built-in cinema 3D LUT (builtin_kodak_2383, builtin_teal_orange, builtin_nordic_slate, builtin_cyber_neon) or project .cube LUT in 1 call.',
    category: 'Color & Assets',
    inputSchema: {
      type: 'object',
      required: ['lutId'],
      properties: {
        lutId: { type: ['string', 'null'] },
        vignette: { type: 'number' },
        contrast: { type: 'number' },
      },
    },
    sampleArgs: { lutId: 'builtin_kodak_2383', vignette: 0.24, contrast: 1.08 },
  },
  {
    name: 'asset_list',
    description: 'List all registered media, audio, SFX, 3D .glb, and .cube LUT assets in the active project.',
    category: 'Color & Assets',
    inputSchema: { type: 'object', properties: {} },
    sampleArgs: {},
  },
  {
    name: 'asset_register',
    description: 'Register an image, video, audio, 3D gltf, font, or .cube LUT asset into the project asset manifest.',
    category: 'Color & Assets',
    inputSchema: {
      type: 'object',
      required: ['id', 'type', 'path'],
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        type: { type: 'string', enum: ['audio', 'video', 'image', 'gltf', 'lut3d', 'sfx', 'font'] },
        path: { type: 'string' },
        durationSec: { type: 'number' },
      },
    },
    sampleArgs: { id: 'hero_cover_png', name: 'Hero Cover', type: 'image', path: 'assets/hero_cover.png' },
  },

  // ── 6. AUDIO STUDIO & AUTO-CAPTIONS ─────────────────────────────────────
  {
    name: 'audio_detect_beats',
    description: 'Run beat/BPM detection on an audio asset and update timeline snap beat markers.',
    category: 'Audio & Captions',
    inputSchema: {
      type: 'object',
      properties: {
        assetId: { type: 'string' },
        bpmOverride: { type: 'number' },
      },
    },
    sampleArgs: { assetId: 'bgm_neurostar', bpmOverride: 124 },
  },
  {
    name: 'audio_generate_sfx',
    description: 'Synthesize a procedural SFX clip (whoosh, sub_drop, ui_tick, glitch_riser) and place it on the SFX track.',
    category: 'Audio & Captions',
    inputSchema: {
      type: 'object',
      required: ['preset', 'startSec'],
      properties: {
        preset: { type: 'string', enum: ['whoosh', 'sub_drop', 'ui_tick', 'glitch_riser'] },
        startSec: { type: 'number' },
        durationSec: { type: 'number' },
        gainDb: { type: 'number' },
      },
    },
    sampleArgs: { preset: 'glitch_riser', startSec: 9.2, durationSec: 0.85, gainDb: -2.0 },
  },
  {
    name: 'audio_mix_set',
    description: 'Configure EBU R128 master loudness (targetLufs, truePeakDb), BGM sidechain ducking from dialogue, and optional per-bus gains in 1 call.',
    category: 'Audio & Captions',
    inputSchema: {
      type: 'object',
      properties: {
        targetLufs: { type: 'number' },
        truePeakDb: { type: 'number' },
        sidechainEnabled: { type: 'boolean' },
        duckDb: { type: 'number' },
        busGainsDb: { type: 'object' },
      },
    },
    sampleArgs: { targetLufs: -14, truePeakDb: -1.5, sidechainEnabled: true, duckDb: -9, busGainsDb: { bgm: -5, dialogue: 0 } },
  },
  {
    name: 'audio_clip_fade',
    description: 'Set gainDb, fadeInSec, and fadeOutSec on an audio clip.',
    category: 'Audio & Captions',
    inputSchema: {
      type: 'object',
      required: ['clipId'],
      properties: {
        clipId: { type: 'string' },
        gainDb: { type: 'number' },
        fadeInSec: { type: 'number' },
        fadeOutSec: { type: 'number' },
      },
    },
    sampleArgs: { clipId: 'bgm_main', gainDb: -4, fadeInSec: 1.2, fadeOutSec: 2.0 },
  },
  {
    name: 'captions_import_srt',
    description: 'Import standard .srt subtitle text OR set autoGenerate: true to create timed word-highlighted CapCut captions on track_captions.',
    category: 'Audio & Captions',
    inputSchema: {
      type: 'object',
      properties: {
        srtText: { type: 'string' },
        autoGenerate: { type: 'boolean' },
        accentColor: { type: 'string', default: '#38BDF8' },
      },
    },
    sampleArgs: { autoGenerate: true, accentColor: '#38BDF8' },
  },
  {
    name: 'captions_style_update',
    description: 'Batch-update accentColor, fontSize, and positionY across all capcut_captions clips in the project.',
    category: 'Audio & Captions',
    inputSchema: {
      type: 'object',
      properties: {
        accentColor: { type: 'string' },
        fontSize: { type: 'number' },
        positionY: { type: 'number' },
      },
    },
    sampleArgs: { accentColor: '#F59E0B', fontSize: 58, positionY: 0.84 },
  },

  // ── 7. 1-CALL AGENT MACROS, EXPORT & VISUAL QA ──────────────────────────
  {
    name: 'scene_build_sequence',
    description: '1-call storyboard builder: generate a zero-gap multi-scene sequence (shaders + centered bridge transitions + kinetic headlines + optional 3D & SFX) atomically.',
    category: 'Macros & QA',
    inputSchema: {
      type: 'object',
      required: ['scenes'],
      properties: {
        replaceExisting: { type: 'boolean', default: true },
        lutId: { type: ['string', 'null'] },
        autoCaptions: { type: 'boolean', default: false },
        scenes: {
          type: 'array',
          items: {
            type: 'object',
            required: ['title'],
            properties: {
              title: { type: 'string' },
              subtitle: { type: 'string' },
              eyebrow: { type: 'string' },
              shaderPreset: { type: 'string' },
              durationSec: { type: 'number' },
              transitionOut: { type: 'string' },
              scene3dPreset: { type: 'string' },
              sfx: { type: 'string', enum: ['whoosh', 'sub_drop', 'ui_tick', 'glitch_riser'] },
            },
          },
        },
      },
    },
    sampleArgs: {
      replaceExisting: true,
      lutId: 'builtin_kodak_2383',
      autoCaptions: true,
      scenes: [
        {
          eyebrow: 'SCENE 01 · HOOK',
          title: 'SHIP FASTER.',
          subtitle: 'LOCAL GPU STUDIO',
          shaderPreset: 'obsidian_void',
          durationSec: 4.0,
          transitionOut: 'liquid_prism_sweep',
          scene3dPreset: 'orbital_torus',
          sfx: 'sub_drop',
        },
        {
          eyebrow: 'SCENE 02 · ENGINE',
          title: '40+ MCP TOOLS.',
          subtitle: 'LIVE AGENT SYNC',
          shaderPreset: 'neural_synapse',
          durationSec: 4.0,
          transitionOut: 'aurora_eclipse_bloom',
          sfx: 'whoosh',
        },
        {
          eyebrow: 'SCENE 03 · MASTER',
          title: 'NATIVE MP4.',
          subtitle: 'ZERO GAPS · -14 LUFS',
          shaderPreset: 'aurora_veil',
          durationSec: 4.0,
          sfx: 'glitch_riser',
        },
      ],
    },
  },
  {
    name: 'export_project',
    description: 'Export the active project as .staredit.json, OpenTimelineIO (.otio), or generate the exact native FFmpeg NVENC/libx264 render command.',
    category: 'Macros & QA',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['staredit-json', 'otio', 'ffmpeg-command'], default: 'ffmpeg-command' },
      },
    },
    sampleArgs: { format: 'ffmpeg-command' },
  },
  {
    name: 'inspect_frames',
    description: 'Request exact visual inspection frames at specified timestampsSec[] for agent QA verification.',
    category: 'Macros & QA',
    inputSchema: {
      type: 'object',
      required: ['timestampsSec'],
      properties: {
        timestampsSec: { type: 'array', items: { type: 'number' } },
      },
    },
    sampleArgs: { timestampsSec: [0.5, 5.0, 12.5, 22.0] },
  },
  {
    name: 'render_contact_sheet',
    description: 'Render a labeled Visual QA contact sheet grid across all scenes and cut seams.',
    category: 'Macros & QA',
    inputSchema: {
      type: 'object',
      properties: {
        cols: { type: 'number', default: 3 },
        rows: { type: 'number', default: 3 },
      },
    },
    sampleArgs: { cols: 3, rows: 3 },
  },
];

function pushHistory(store: ProjectHistoryStore, next: StarEditProject): void {
  store.past.push(structuredClone(store.project));
  if (store.past.length > 50) store.past.shift();
  store.future = [];
  store.project = next;
}

function findClipLocation(project: StarEditProject, clipId: string) {
  for (let ti = 0; ti < project.tracks.length; ti++) {
    const ci = project.tracks[ti].clips.findIndex((c) => c.id === clipId);
    if (ci !== -1) return { trackIndex: ti, clipIndex: ci, track: project.tracks[ti], clip: project.tracks[ti].clips[ci] };
  }
  return null;
}

export function dispatchMcpTool(
  store: ProjectHistoryStore,
  toolName: string,
  rawArgs: unknown = {},
): McpToolDispatchResult {
  const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as Record<string, unknown>;

  switch (toolName) {
    // ── PROJECT & DISCOVERY ────────────────────────────────────────────────
    case 'project_get_summary': {
      const report = validateTimeline(store.project);
      return {
        ok: true,
        tool: toolName,
        mutated: false,
        summary: `${store.project.project.title} (${store.project.project.width}x${store.project.project.height} @ ${store.project.project.fps}fps, ${store.project.project.durationSec}s)`,
        data: {
          project: store.project.project,
          trackCount: store.project.tracks.length,
          tracks: store.project.tracks.map((t) => ({
            id: t.id,
            name: t.name ?? t.id,
            kind: t.kind,
            bus: t.bus,
            clipCount: t.clips.length,
            muted: t.muted,
            gainDb: t.gainDb,
          })),
          clipCount: store.project.tracks.reduce((sum, t) => sum + t.clips.length, 0),
          assetCount: store.project.assets.length,
          markerCount: (store.project.project.markers ?? []).length,
          masterGrade: store.project.masterGrade,
          audioMaster: store.project.audioMaster,
          validation: {
            valid: report.valid,
            errorCount: report.errorCount,
            warningCount: report.warningCount,
            gapCount: report.gapCount,
          },
        },
      };
    }

    case 'project_update_settings': {
      const schema = z.object({
        title: z.string().min(1).optional(),
        aspectRatio: AspectRatioKeySchema.optional(),
        width: z.number().int().min(320).max(7680).optional(),
        height: z.number().int().min(240).max(4320).optional(),
        fps: z.union([z.literal(24), z.literal(30), z.literal(60), z.literal(120)]).optional(),
        durationSec: z.number().gt(0.5).max(3600).optional(),
        bpm: z.number().min(40).max(240).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return {
          ok: false,
          tool: toolName,
          mutated: false,
          summary: 'Invalid project settings payload',
          data: { errors: parsed.error.issues },
        };
      }
      const next = structuredClone(store.project);
      const { aspectRatio, ...rest } = parsed.data;
      if (aspectRatio) {
        const dims = ASPECT_RATIO_DIMENSIONS[aspectRatio];
        next.project.width = dims.width;
        next.project.height = dims.height;
      }
      Object.assign(next.project, rest);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Updated project settings (${next.project.width}x${next.project.height} @ ${next.project.fps}fps)`,
        data: { project: next.project },
      };
    }

    case 'project_search_clips': {
      const kind = typeof args.kind === 'string' ? args.kind : undefined;
      const trackId = typeof args.trackId === 'string' ? args.trackId : undefined;
      const nameContains = typeof args.nameContains === 'string' ? args.nameContains.toLowerCase() : undefined;
      const templateId = typeof args.templateId === 'string' ? args.templateId : undefined;
      const preset = typeof args.preset === 'string' ? args.preset : undefined;
      const atTimeSec = typeof args.atTimeSec === 'number' && Number.isFinite(args.atTimeSec) ? args.atTimeSec : undefined;

      const matches: Array<Record<string, unknown>> = [];
      for (const track of store.project.tracks) {
        if (trackId && track.id !== trackId) continue;
        for (const clip of track.clips) {
          if (kind && clip.kind !== kind) continue;
          if (templateId && clip.templateId !== templateId) continue;
          if (preset && clip.preset !== preset) continue;
          if (nameContains) {
            const hay = `${clip.id} ${clip.name ?? ''} ${clip.templateId ?? ''} ${clip.preset ?? ''}`.toLowerCase();
            if (!hay.includes(nameContains)) continue;
          }
          if (atTimeSec !== undefined && (atTimeSec < clip.startSec || atTimeSec >= clip.startSec + clip.durationSec)) {
            continue;
          }
          matches.push({
            trackId: track.id,
            clipId: clip.id,
            name: clip.name ?? clip.id,
            kind: clip.kind,
            startSec: clip.startSec,
            durationSec: clip.durationSec,
            templateId: clip.templateId,
            preset: clip.preset,
            speed: clip.speed ?? 1,
            blendMode: clip.blendMode ?? 'normal',
          });
        }
      }
      return {
        ok: true,
        tool: toolName,
        mutated: false,
        summary: `Found ${matches.length} matching clip${matches.length === 1 ? '' : 's'}`,
        data: { count: matches.length, clips: matches },
      };
    }

    case 'project_undo': {
      if (store.past.length === 0) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Nothing to undo', data: {} };
      }
      const previous = store.past.pop()!;
      store.future.push(structuredClone(store.project));
      store.project = previous;
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Undid last mutation (${store.past.length} steps left)`,
        data: { canUndo: store.past.length > 0, canRedo: store.future.length > 0 },
      };
    }

    case 'project_redo': {
      if (store.future.length === 0) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Nothing to redo', data: {} };
      }
      const next = store.future.pop()!;
      store.past.push(structuredClone(store.project));
      store.project = next;
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Redid mutation (${store.future.length} steps left)`,
        data: { canUndo: store.past.length > 0, canRedo: store.future.length > 0 },
      };
    }

    case 'timeline_validate': {
      const autoFixGaps = Boolean(args.autoFixGaps);
      let mutated = false;
      const before = validateTimeline(store.project);
      if (autoFixGaps && (before.gapCount > 0 || before.overlapCount > 0)) {
        const fixed = snapCloseGaps(store.project);
        pushHistory(store, fixed);
        mutated = true;
      }
      const report = validateTimeline(store.project);
      return {
        ok: true,
        tool: toolName,
        mutated,
        summary: report.valid
          ? `Timeline valid · 0 gaps · ${report.warningCount} warnings`
          : `Found ${report.errorCount} errors (${report.gapCount} gaps, ${report.overlapCount} overlaps)`,
        data: { report, autoFixed: mutated },
      };
    }

    case 'agent_get_playbook': {
      return {
        ok: true,
        tool: toolName,
        mutated: false,
        summary: `StarEdit Agent Playbook (${MCP_TOOL_DEFINITIONS.length} tools across 7 categories)`,
        data: {
          toolCount: MCP_TOOL_DEFINITIONS.length,
          goldenLoop: [
            '1. project_get_summary / project_search_clips to inspect timeline',
            '2. scene_build_sequence OR clip_add / clip_update / captions_import_srt / audio_mix_set',
            '3. color_apply_lut + transition_apply_all for instant polish',
            '4. timeline_validate(autoFixGaps: true) to enforce 0-gap seams',
            '5. render_contact_sheet(cols: 3, rows: 3) for visual self-QA',
            '6. export_project(format: "ffmpeg-command" | "otio" | "staredit-json")',
          ],
          presets: {
            shaders: SHADER_PRESETS.map((s) => s.id),
            templates: MOTION_TEMPLATES.map((t) => t.id),
            transitions: TRANSITION_PRESETS.map((t) => t.id),
            scene3d: SCENE3D_PRESETS.map((s) => s.id),
            builtinLuts: BUILTIN_LUTS.map((l) => l.id),
            sfx: ['whoosh', 'sub_drop', 'ui_tick', 'glitch_riser'],
            aspectRatios: ['16:9', '9:16', '1:1', '21:9'],
            blendModes: ['normal', 'screen', 'add', 'multiply', 'overlay'],
          },
        },
      };
    }

    // ── TIMELINE, TRACKS, MARKERS & TRANSITIONS ────────────────────────────
    case 'track_create': {
      const schema = z.object({
        id: z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/),
        name: z.string().min(1).optional(),
        kind: TrackKindSchema,
        zIndex: z.number().int().optional(),
        bus: z.enum(['dialogue', 'bgm', 'sfx', 'master']).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid track specification', data: { errors: parsed.error.issues } };
      }
      if (store.project.tracks.some((t) => t.id === parsed.data.id)) {
        return { ok: false, tool: toolName, mutated: false, summary: `Track "${parsed.data.id}" already exists`, data: {} };
      }
      const next = structuredClone(store.project);
      const newTrack = {
        id: parsed.data.id,
        name: parsed.data.name ?? parsed.data.id,
        kind: parsed.data.kind,
        zIndex: parsed.data.zIndex ?? next.tracks.length * 5,
        bus: parsed.data.bus,
        muted: false,
        solo: false,
        locked: false,
        gainDb: 0,
        clips: [],
      };
      next.tracks.push(newTrack);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Created ${newTrack.kind} track "${newTrack.id}"`,
        data: { track: newTrack },
      };
    }

    case 'track_update': {
      const schema = z.object({
        trackId: z.string().min(1),
        name: z.string().min(1).optional(),
        muted: z.boolean().optional(),
        solo: z.boolean().optional(),
        locked: z.boolean().optional(),
        gainDb: z.number().min(-60).max(12).optional(),
        zIndex: z.number().int().optional(),
        bus: z.enum(['dialogue', 'bgm', 'sfx', 'master']).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid track_update parameters', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const track = next.tracks.find((t) => t.id === parsed.data.trackId);
      if (!track) {
        return { ok: false, tool: toolName, mutated: false, summary: `Track "${parsed.data.trackId}" not found`, data: {} };
      }
      const { trackId: _id, ...patch } = parsed.data;
      Object.assign(track, patch);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Updated track "${track.id}" (muted=${track.muted}, gain=${track.gainDb}dB)`,
        data: { track },
      };
    }

    case 'track_delete': {
      const trackId = String(args.trackId ?? '');
      const next = structuredClone(store.project);
      const idx = next.tracks.findIndex((t) => t.id === trackId);
      if (idx === -1) {
        return { ok: false, tool: toolName, mutated: false, summary: `Track "${trackId}" not found`, data: {} };
      }
      const target = next.tracks[idx];
      const visualCount = next.tracks.filter((t) => t.kind === 'visual').length;
      if (target.kind === 'visual' && visualCount <= 1) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Cannot delete the last remaining visual track', data: {} };
      }
      next.tracks.splice(idx, 1);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Deleted track "${trackId}"`,
        data: { deletedTrackId: trackId },
      };
    }

    case 'marker_add': {
      const schema = z.object({
        timeSec: z.number().min(0),
        label: z.string().min(1).max(60),
        color: z.string().default('#38BDF8'),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid marker arguments', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const markers = next.project.markers ?? [];
      const marker = {
        id: `m_${Date.now().toString(36)}_${markers.length + 1}`,
        timeSec: Number(parsed.data.timeSec.toFixed(3)),
        label: parsed.data.label.trim(),
        color: parsed.data.color,
      };
      markers.push(marker);
      markers.sort((a, b) => a.timeSec - b.timeSec);
      next.project.markers = markers;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Added marker "${marker.label}" at ${marker.timeSec}s`,
        data: { marker, markers },
      };
    }

    case 'marker_delete': {
      const markerId = String(args.markerId ?? '');
      const next = structuredClone(store.project);
      const existing = next.project.markers ?? [];
      const filtered = existing.filter((m) => m.id !== markerId);
      if (filtered.length === existing.length) {
        return { ok: false, tool: toolName, mutated: false, summary: `Marker "${markerId}" not found`, data: {} };
      }
      next.project.markers = filtered;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Deleted marker "${markerId}"`,
        data: { remainingCount: filtered.length },
      };
    }

    case 'transition_set': {
      const schema = z.object({
        clipId: z.string().min(1),
        type: TransitionTypeSchema.nullable(),
        durationSec: z.number().min(0.1).max(3.0).default(0.8),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid transition parameters', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, parsed.data.clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${parsed.data.clipId}" not found`, data: {} };
      }
      next.tracks[loc.trackIndex].clips[loc.clipIndex].transitionOut = parsed.data.type
        ? { type: parsed.data.type, durationSec: parsed.data.durationSec }
        : undefined;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: parsed.data.type
          ? `Set ${parsed.data.type} (${parsed.data.durationSec}s) on "${parsed.data.clipId}"`
          : `Cleared bridge transition on "${parsed.data.clipId}"`,
        data: { transitionOut: next.tracks[loc.trackIndex].clips[loc.clipIndex].transitionOut ?? null },
      };
    }

    case 'transition_apply_all': {
      const schema = z.object({
        types: z.array(TransitionTypeSchema).min(1).default(['liquid_prism_sweep']),
        durationSec: z.number().min(0.1).max(2.5).default(0.8),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid transition_apply_all arguments', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const primary = findPrimaryVisualTrack(next);
      if (!primary || primary.clips.length < 2) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Need at least 2 clips on primary visual track to apply transitions', data: {} };
      }
      primary.clips.sort((a, b) => a.startSec - b.startSec);
      let applied = 0;
      for (let i = 0; i < primary.clips.length - 1; i++) {
        const chosen = parsed.data.types[i % parsed.data.types.length];
        primary.clips[i].transitionOut = { type: chosen, durationSec: parsed.data.durationSec };
        applied++;
      }
      primary.clips[primary.clips.length - 1].transitionOut = undefined;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Applied bridge transitions across ${applied} cut seams`,
        data: { seamsUpdated: applied, types: parsed.data.types, durationSec: parsed.data.durationSec },
      };
    }

    // ── VIDEO & CLIPS ──────────────────────────────────────────────────────
    case 'clip_add': {
      const trackId = String(args.trackId ?? '');
      const parsedClip = ClipSchema.safeParse(args.clip);
      if (!parsedClip.success) {
        return {
          ok: false,
          tool: toolName,
          mutated: false,
          summary: 'Clip schema validation failed',
          data: { errors: parsedClip.error.issues },
        };
      }
      const next = structuredClone(store.project);
      const track = next.tracks.find((t) => t.id === trackId);
      if (!track) {
        return { ok: false, tool: toolName, mutated: false, summary: `Track "${trackId}" not found`, data: {} };
      }
      if (findClipLocation(next, parsedClip.data.id)) {
        return { ok: false, tool: toolName, mutated: false, summary: `Duplicate clip ID "${parsedClip.data.id}"`, data: {} };
      }
      track.clips.push(parsedClip.data);
      track.clips.sort((a, b) => a.startSec - b.startSec);
      const clipEnd = parsedClip.data.startSec + parsedClip.data.durationSec;
      if (clipEnd > next.project.durationSec) {
        next.project.durationSec = Number(clipEnd.toFixed(3));
      }
      const docCheck = StarEditProjectSchema.safeParse(next);
      if (!docCheck.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Project invariant rejected clip', data: { errors: docCheck.error.issues } };
      }
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Added clip "${parsedClip.data.id}" to "${trackId}" at ${parsedClip.data.startSec.toFixed(2)}s`,
        data: { clip: parsedClip.data },
      };
    }

    case 'clip_update': {
      const clipId = String(args.clipId ?? '');
      const patch = (args.patch && typeof args.patch === 'object' ? args.patch : null) as Record<string, unknown> | null;
      if (!clipId || !patch) {
        return { ok: false, tool: toolName, mutated: false, summary: 'clipId and patch object are required', data: {} };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${clipId}" not found`, data: {} };
      }
      const merged: Clip = {
        ...loc.clip,
        ...patch,
        props: patch.props ? { ...(loc.clip.props ?? {}), ...(patch.props as Record<string, unknown>) } : loc.clip.props,
        uniforms: patch.uniforms
          ? { ...(loc.clip.uniforms ?? {}), ...(patch.uniforms as Record<string, number | boolean | string>) }
          : loc.clip.uniforms,
        transform: patch.transform
          ? { ...(loc.clip.transform ?? { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 }), ...(patch.transform as Partial<Clip['transform']>) }
          : loc.clip.transform,
      } as Clip;

      const validated = ClipSchema.safeParse(merged);
      if (!validated.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Clip update failed Zod validation', data: { errors: validated.error.issues } };
      }
      next.tracks[loc.trackIndex].clips[loc.clipIndex] = validated.data;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Updated clip "${clipId}"`,
        data: { clip: validated.data },
      };
    }

    case 'clip_delete': {
      const clipId = String(args.clipId ?? '');
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${clipId}" not found`, data: {} };
      }
      next.tracks[loc.trackIndex].clips.splice(loc.clipIndex, 1);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Deleted clip "${clipId}" from "${loc.track.id}"`,
        data: { deletedClipId: clipId },
      };
    }

    case 'clip_ripple_delete': {
      const clipId = String(args.clipId ?? '');
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${clipId}" not found`, data: {} };
      }
      const removed = loc.clip;
      const removedEnd = removed.startSec + removed.durationSec;
      const track = next.tracks[loc.trackIndex];
      track.clips.splice(loc.clipIndex, 1);
      let shifted = 0;
      for (const c of track.clips) {
        if (c.startSec >= removedEnd - 0.01) {
          c.startSec = Number(Math.max(0, c.startSec - removed.durationSec).toFixed(3));
          shifted++;
        }
      }
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Ripple-deleted "${clipId}" (${removed.durationSec}s) and shifted ${shifted} downstream clip(s)`,
        data: { deletedClipId: clipId, shiftedCount: shifted },
      };
    }

    case 'clip_duplicate': {
      const schema = z.object({
        clipId: z.string().min(1),
        newClipId: z.string().regex(/^[a-zA-Z0-9_-]+$/).optional(),
        targetStartSec: z.number().min(0).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid clip_duplicate arguments', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, parsed.data.clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${parsed.data.clipId}" not found`, data: {} };
      }
      const copyId = parsed.data.newClipId ?? `${loc.clip.id}_copy_${Date.now().toString(36).slice(-3)}`;
      if (findClipLocation(next, copyId)) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip ID "${copyId}" already exists`, data: {} };
      }
      const startSec = Number((parsed.data.targetStartSec ?? loc.clip.startSec + loc.clip.durationSec).toFixed(3));
      const cloned: Clip = {
        ...structuredClone(loc.clip),
        id: copyId,
        name: `${loc.clip.name ?? loc.clip.id} Copy`,
        startSec,
      };
      next.tracks[loc.trackIndex].clips.push(cloned);
      next.tracks[loc.trackIndex].clips.sort((a, b) => a.startSec - b.startSec);
      next.project.durationSec = Number(Math.max(next.project.durationSec, startSec + cloned.durationSec).toFixed(3));
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Duplicated "${loc.clip.id}" as "${copyId}" at ${startSec}s`,
        data: { clip: cloned },
      };
    }

    case 'clip_split': {
      const clipId = String(args.clipId ?? '');
      const splitTimeSec = Number(args.splitTimeSec);
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${clipId}" not found`, data: {} };
      }
      const clip = loc.clip;
      const clipEnd = clip.startSec + clip.durationSec;
      if (!Number.isFinite(splitTimeSec) || splitTimeSec <= clip.startSec + 0.1 || splitTimeSec >= clipEnd - 0.1) {
        return {
          ok: false,
          tool: toolName,
          mutated: false,
          summary: `splitTimeSec (${splitTimeSec}) must sit strictly inside (${(clip.startSec + 0.1).toFixed(2)}s, ${(clipEnd - 0.1).toFixed(2)}s)`,
          data: {},
        };
      }
      const leftDur = Number((splitTimeSec - clip.startSec).toFixed(4));
      const rightDur = Number((clipEnd - splitTimeSec).toFixed(4));
      const rightId = `${clip.id}_b_${Math.floor(Math.random() * 900 + 100)}`;

      const leftClip: Clip = { ...clip, durationSec: leftDur, transitionOut: undefined };
      const rightClip: Clip = {
        ...structuredClone(clip),
        id: rightId,
        name: `${clip.name || clip.id} (B)`,
        startSec: Number(splitTimeSec.toFixed(4)),
        durationSec: rightDur,
      };
      next.tracks[loc.trackIndex].clips.splice(loc.clipIndex, 1, leftClip, rightClip);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Split "${clipId}" at ${splitTimeSec.toFixed(2)}s -> "${clipId}" (${leftDur}s) + "${rightId}" (${rightDur}s)`,
        data: { leftClip, rightClip },
      };
    }

    case 'clip_trim': {
      const schema = z.object({
        clipId: z.string().min(1),
        startSec: z.number().min(0).optional(),
        durationSec: z.number().gt(0.05).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid clip_trim parameters', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, parsed.data.clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${parsed.data.clipId}" not found`, data: {} };
      }
      if (parsed.data.startSec !== undefined) loc.clip.startSec = Number(parsed.data.startSec.toFixed(3));
      if (parsed.data.durationSec !== undefined) loc.clip.durationSec = Number(parsed.data.durationSec.toFixed(3));
      next.tracks[loc.trackIndex].clips.sort((a, b) => a.startSec - b.startSec);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Trimmed "${loc.clip.id}" to start=${loc.clip.startSec}s, duration=${loc.clip.durationSec}s`,
        data: { clip: loc.clip },
      };
    }

    case 'clip_set_speed_blend': {
      const schema = z.object({
        clipId: z.string().min(1),
        speed: z.number().min(0.25).max(4.0).optional(),
        reversed: z.boolean().optional(),
        blendMode: z.enum(['normal', 'screen', 'add', 'multiply', 'overlay']).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid speed/blend parameters', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, parsed.data.clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${parsed.data.clipId}" not found`, data: {} };
      }
      if (parsed.data.speed !== undefined) loc.clip.speed = parsed.data.speed;
      if (parsed.data.reversed !== undefined) loc.clip.reversed = parsed.data.reversed;
      if (parsed.data.blendMode !== undefined) loc.clip.blendMode = parsed.data.blendMode;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Updated "${loc.clip.id}" (speed=${loc.clip.speed ?? 1}x, reversed=${Boolean(loc.clip.reversed)}, blend=${loc.clip.blendMode ?? 'normal'})`,
        data: { clip: loc.clip },
      };
    }

    case 'clip_set_crop_chroma': {
      const schema = z.object({
        clipId: z.string().min(1),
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
            enabled: z.boolean().default(true),
            colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#00d048'),
            similarity: z.number().min(0.05).max(0.95).default(0.35),
          })
          .optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid crop/chromaKey parameters', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, parsed.data.clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${parsed.data.clipId}" not found`, data: {} };
      }
      if (parsed.data.crop) loc.clip.crop = parsed.data.crop;
      if (parsed.data.chromaKey) loc.clip.chromaKey = parsed.data.chromaKey;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Updated crop/chromaKey on "${loc.clip.id}"`,
        data: { crop: loc.clip.crop ?? null, chromaKey: loc.clip.chromaKey ?? null },
      };
    }

    // ── MOTION, 3D, KEYFRAMES & SHADERS ────────────────────────────────────
    case 'registry_list_templates': {
      return {
        ok: true,
        tool: toolName,
        mutated: false,
        summary: `${MOTION_TEMPLATES.length} motion templates, ${SCENE3D_PRESETS.length} 3D presets, ${TRANSITION_PRESETS.length} transitions, ${BUILTIN_LUTS.length} built-in 3D LUTs`,
        data: {
          templates: MOTION_TEMPLATES.map((t) => ({ id: t.id, name: t.name, category: t.category, description: t.description })),
          scene3dPresets: SCENE3D_PRESETS,
          transitions: TRANSITION_PRESETS,
          builtinLuts: BUILTIN_LUTS.map((l) => ({ id: l.id, name: l.name, description: l.description })),
        },
      };
    }

    case 'registry_list_shaders': {
      return {
        ok: true,
        tool: toolName,
        mutated: false,
        summary: `${SHADER_PRESETS.length} built-in GPU shaders available`,
        data: {
          shaders: SHADER_PRESETS.map((s) => ({
            id: s.id,
            name: s.name,
            description: s.description,
            defaultUniforms: s.defaultUniforms,
          })),
        },
      };
    }

    case 'keyframe_set': {
      const schema = z.object({
        clipId: z.string().min(1),
        property: z.string().min(1),
        timeSec: z.number().min(0),
        value: z.number().finite(),
        easing: EasingSchema.optional().default('cubic_in_out'),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid keyframe specification', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, parsed.data.clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${parsed.data.clipId}" not found`, data: {} };
      }
      const clip = next.tracks[loc.trackIndex].clips[loc.clipIndex];
      clip.keyframes = clip.keyframes ?? {};
      const list = [...(clip.keyframes[parsed.data.property] ?? [])];
      const existingIdx = list.findIndex((p) => Math.abs(p.timeSec - parsed.data.timeSec) < 0.02);
      const pt = { timeSec: parsed.data.timeSec, value: parsed.data.value, easing: parsed.data.easing };
      if (existingIdx >= 0) list[existingIdx] = pt;
      else list.push(pt);
      list.sort((a, b) => a.timeSec - b.timeSec);
      clip.keyframes[parsed.data.property] = list;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Set keyframe ${parsed.data.property}=${parsed.data.value} at ${parsed.data.timeSec}s on "${parsed.data.clipId}"`,
        data: { keyframes: list },
      };
    }

    case 'keyframe_clear': {
      const clipId = String(args.clipId ?? '');
      const property = typeof args.property === 'string' ? args.property : undefined;
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${clipId}" not found`, data: {} };
      }
      if (property && loc.clip.keyframes) {
        delete loc.clip.keyframes[property];
      } else {
        loc.clip.keyframes = {};
      }
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: property ? `Cleared "${property}" keyframes on "${clipId}"` : `Cleared all keyframes on "${clipId}"`,
        data: { keyframes: loc.clip.keyframes ?? {} },
      };
    }

    case 'effect_add': {
      const clipId = String(args.clipId ?? '');
      const parsedFx = ClipEffectSchema.safeParse(args.effect);
      if (!parsedFx.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid effect payload', data: { errors: parsedFx.error.issues } };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${clipId}" not found`, data: {} };
      }
      const clip = next.tracks[loc.trackIndex].clips[loc.clipIndex];
      clip.effects = [...(clip.effects ?? []), parsedFx.data];
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Added effect "${parsedFx.data.type}" to "${clipId}"`,
        data: { effects: clip.effects },
      };
    }

    case 'clip_set_shader_code': {
      const schema = z.object({
        clipId: z.string().min(1),
        language: z.enum(['glsl', 'wgsl']),
        source: z.string().nullable(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid shader code payload', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, parsed.data.clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${parsed.data.clipId}" not found`, data: {} };
      }
      if (parsed.data.language === 'wgsl' && parsed.data.source) {
        const check = validateWgslSyntax(parsed.data.source);
        if (!check.ok) {
          return {
            ok: false,
            tool: toolName,
            mutated: false,
            summary: `WGSL compile failed: ${check.errors.map((e) => `L${e.line}:C${e.column} ${e.message}`).join('; ')}`,
            data: { errors: check.errors },
          };
        }
      }
      if (parsed.data.language === 'wgsl') {
        loc.clip.customWgsl = parsed.data.source ?? undefined;
      } else {
        loc.clip.customGlsl = parsed.data.source ?? undefined;
      }
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: parsed.data.source
          ? `Attached custom ${parsed.data.language.toUpperCase()} shader to "${loc.clip.id}"`
          : `Cleared custom ${parsed.data.language.toUpperCase()} shader on "${loc.clip.id}"`,
        data: { clipId: loc.clip.id, language: parsed.data.language },
      };
    }

    case 'clip_set_camera_3d': {
      const schema = z.object({
        clipId: z.string().min(1),
        scene3dPreset: z.enum(['orbital_torus', 'crystalline_monolith', 'particle_nebula', 'extruded_title_3d']).optional(),
        distance: z.number().min(1).max(20).optional(),
        orbitSpeed: z.number().min(-4).max(4).optional(),
        elevation: z.number().min(-1.5).max(1.5).optional(),
        fovDeg: z.number().min(20).max(110).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid 3D camera parameters', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, parsed.data.clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Clip "${parsed.data.clipId}" not found`, data: {} };
      }
      if (parsed.data.scene3dPreset) loc.clip.scene3dPreset = parsed.data.scene3dPreset;
      loc.clip.camera = {
        distance: parsed.data.distance ?? loc.clip.camera?.distance ?? 5.5,
        orbitSpeed: parsed.data.orbitSpeed ?? loc.clip.camera?.orbitSpeed ?? 0.45,
        elevation: parsed.data.elevation ?? loc.clip.camera?.elevation ?? 0.35,
        fovDeg: parsed.data.fovDeg ?? loc.clip.camera?.fovDeg ?? 50,
      };
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Updated 3D stage camera on "${loc.clip.id}"`,
        data: { scene3dPreset: loc.clip.scene3dPreset, camera: loc.clip.camera },
      };
    }

    // ── COLOR GRADING & ASSETS ─────────────────────────────────────────────
    case 'color_grade_set': {
      const schema = z.object({
        exposure: z.number().min(-2).max(2).optional(),
        contrast: z.number().min(0.5).max(1.8).optional(),
        saturation: z.number().min(0).max(2).optional(),
        vignette: z.number().min(0).max(1).optional(),
        lutAssetId: z.string().nullable().optional(),
        lift: ColorWheelSchema.optional(),
        gamma: ColorWheelSchema.optional(),
        gain: ColorWheelSchema.optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid color grade values', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      Object.assign(next.masterGrade, parsed.data);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Updated master color grade (exp ${next.masterGrade.exposure.toFixed(2)}, contrast ${next.masterGrade.contrast.toFixed(2)})`,
        data: { masterGrade: next.masterGrade },
      };
    }

    case 'color_apply_lut': {
      const schema = z.object({
        lutId: z.string().nullable(),
        vignette: z.number().min(0).max(1).optional(),
        contrast: z.number().min(0.5).max(1.8).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid LUT parameters', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      if (parsed.data.lutId) {
        const isBuiltIn = BUILTIN_LUTS.some((l) => l.id === parsed.data.lutId);
        const isAsset = next.assets.some((a) => a.id === parsed.data.lutId && a.type === 'lut3d');
        if (!isBuiltIn && !isAsset) {
          return {
            ok: false,
            tool: toolName,
            mutated: false,
            summary: `LUT "${parsed.data.lutId}" not found. Built-in IDs: ${BUILTIN_LUTS.map((l) => l.id).join(', ')}`,
            data: { builtinLuts: BUILTIN_LUTS.map((l) => l.id) },
          };
        }
      }
      next.masterGrade.lutAssetId = parsed.data.lutId;
      if (parsed.data.vignette !== undefined) next.masterGrade.vignette = parsed.data.vignette;
      if (parsed.data.contrast !== undefined) next.masterGrade.contrast = parsed.data.contrast;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: parsed.data.lutId ? `Applied 3D LUT "${parsed.data.lutId}"` : 'Cleared active 3D LUT',
        data: { masterGrade: next.masterGrade },
      };
    }

    case 'asset_list': {
      return {
        ok: true,
        tool: toolName,
        mutated: false,
        summary: `${store.project.assets.length} project assets + ${BUILTIN_LUTS.length} built-in 3D LUTs`,
        data: {
          assets: store.project.assets,
          builtinLuts: BUILTIN_LUTS.map((l) => ({ id: l.id, name: l.name })),
        },
      };
    }

    case 'asset_register': {
      const schema = z.object({
        id: z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/),
        name: z.string().min(1).optional(),
        type: AssetTypeSchema,
        path: z.string().min(1),
        durationSec: z.number().nonnegative().optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid asset payload', data: { errors: parsed.error.issues } };
      }
      if (parsed.data.path.includes('..')) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Asset path cannot contain traversal segments (..)', data: {} };
      }
      const next = structuredClone(store.project);
      if (next.assets.some((a) => a.id === parsed.data.id)) {
        return { ok: false, tool: toolName, mutated: false, summary: `Asset "${parsed.data.id}" already exists`, data: {} };
      }
      next.assets.push(parsed.data);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Registered ${parsed.data.type} asset "${parsed.data.id}"`,
        data: { asset: parsed.data },
      };
    }

    // ── AUDIO STUDIO & AUTO-CAPTIONS ───────────────────────────────────────
    case 'audio_detect_beats': {
      const assetId = String(args.assetId ?? store.project.assets.find((a) => a.type === 'audio')?.id ?? 'bgm_neurostar');
      const bpm =
        typeof args.bpmOverride === 'number' && args.bpmOverride >= 40 && args.bpmOverride <= 240
          ? args.bpmOverride
          : store.project.project.bpm;
      const step = 60 / bpm;
      const markers: number[] = [];
      for (let t = 0; t <= store.project.project.durationSec + 1e-4; t += step) {
        markers.push(Number(t.toFixed(3)));
      }
      const next = structuredClone(store.project);
      next.project.bpm = bpm;
      next.project.beatMarkersSec = markers;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Detected ${markers.length} beat markers at ${bpm} BPM for "${assetId}"`,
        data: { assetId, bpm, beatCount: markers.length, firstBeatsSec: markers.slice(0, 8) },
      };
    }

    case 'audio_generate_sfx': {
      const schema = z.object({
        preset: z.enum(['whoosh', 'sub_drop', 'ui_tick', 'glitch_riser']),
        startSec: z.number().min(0),
        durationSec: z.number().min(0.1).max(4.0).default(0.85),
        gainDb: z.number().min(-36).max(6).default(-2.0),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid SFX arguments', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const assetId = `sfx_${parsed.data.preset}_${Date.now().toString(36).slice(-4)}`;
      next.assets.push({
        id: assetId,
        name: `Procedural ${parsed.data.preset.replace('_', ' ')}`,
        type: 'sfx',
        path: `procedural://sfx/${parsed.data.preset}`,
        sfxPreset: parsed.data.preset,
        durationSec: parsed.data.durationSec,
      });

      let sfxTrack = next.tracks.find((t) => t.kind === 'audio' && t.bus === 'sfx');
      if (!sfxTrack) {
        sfxTrack = {
          id: 'track_audio_sfx',
          name: 'Procedural SFX',
          kind: 'audio',
          zIndex: 25,
          bus: 'sfx',
          muted: false,
          solo: false,
          locked: false,
          gainDb: -2,
          clips: [],
        };
        next.tracks.push(sfxTrack);
      }

      const clip: Clip = {
        id: `clip_${assetId}`,
        name: `SFX ${parsed.data.preset.replace('_', ' ')}`,
        kind: 'audio',
        assetId,
        startSec: Number(parsed.data.startSec.toFixed(3)),
        durationSec: parsed.data.durationSec,
        gainDb: parsed.data.gainDb,
      };
      sfxTrack.clips.push(clip);
      sfxTrack.clips.sort((a, b) => a.startSec - b.startSec);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Synthesized procedural "${parsed.data.preset}" SFX at ${clip.startSec}s (${clip.durationSec}s)`,
        data: { assetId, clip, sfxPreset: parsed.data.preset },
      };
    }

    case 'audio_mix_set': {
      const schema = z.object({
        targetLufs: z.number().min(-24).max(-6).optional(),
        truePeakDb: z.number().min(-6).max(0).optional(),
        sidechainEnabled: z.boolean().optional(),
        duckDb: z.number().min(-24).max(0).optional(),
        attackMs: z.number().min(5).max(500).optional(),
        releaseMs: z.number().min(20).max(2000).optional(),
        busGainsDb: z.record(z.string(), z.number().min(-60).max(12)).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid audio_mix_set parameters', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      if (parsed.data.targetLufs !== undefined) next.audioMaster.targetLufs = parsed.data.targetLufs;
      if (parsed.data.truePeakDb !== undefined) next.audioMaster.truePeakDb = parsed.data.truePeakDb;
      if (parsed.data.sidechainEnabled !== undefined) {
        next.audioMaster.sidechainDuckBgmFromDialogue.enabled = parsed.data.sidechainEnabled;
      }
      if (parsed.data.duckDb !== undefined) next.audioMaster.sidechainDuckBgmFromDialogue.duckDb = parsed.data.duckDb;
      if (parsed.data.attackMs !== undefined) next.audioMaster.sidechainDuckBgmFromDialogue.attackMs = parsed.data.attackMs;
      if (parsed.data.releaseMs !== undefined) next.audioMaster.sidechainDuckBgmFromDialogue.releaseMs = parsed.data.releaseMs;

      if (parsed.data.busGainsDb) {
        for (const track of next.tracks) {
          if (track.kind === 'audio' && track.bus && track.bus in parsed.data.busGainsDb) {
            track.gainDb = parsed.data.busGainsDb[track.bus];
          }
        }
      }
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Updated Audio Master (${next.audioMaster.targetLufs} LUFS, sidechain=${next.audioMaster.sidechainDuckBgmFromDialogue.enabled})`,
        data: { audioMaster: next.audioMaster },
      };
    }

    case 'audio_clip_fade': {
      const schema = z.object({
        clipId: z.string().min(1),
        gainDb: z.number().min(-60).max(18).optional(),
        fadeInSec: z.number().min(0).max(10).optional(),
        fadeOutSec: z.number().min(0).max(10).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid audio_clip_fade parameters', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      const loc = findClipLocation(next, parsed.data.clipId);
      if (!loc) {
        return { ok: false, tool: toolName, mutated: false, summary: `Audio clip "${parsed.data.clipId}" not found`, data: {} };
      }
      if (parsed.data.gainDb !== undefined) loc.clip.gainDb = parsed.data.gainDb;
      if (parsed.data.fadeInSec !== undefined) loc.clip.fadeInSec = parsed.data.fadeInSec;
      if (parsed.data.fadeOutSec !== undefined) loc.clip.fadeOutSec = parsed.data.fadeOutSec;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Updated audio clip "${loc.clip.id}" (gain=${loc.clip.gainDb ?? 0}dB, fadeIn=${loc.clip.fadeInSec ?? 0}s, fadeOut=${loc.clip.fadeOutSec ?? 0}s)`,
        data: { clip: loc.clip },
      };
    }

    case 'captions_import_srt': {
      const schema = z.object({
        srtText: z.string().optional(),
        autoGenerate: z.boolean().optional(),
        accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#38BDF8'),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid captions_import_srt parameters', data: { errors: parsed.error.issues } };
      }
      const rawSrt = parsed.data.srtText?.trim()
        ? parsed.data.srtText
        : parsed.data.autoGenerate !== false
          ? generateDemoSrt(store.project.project.durationSec)
          : '';
      const entries = parseSrt(rawSrt);
      if (entries.length === 0) {
        return { ok: false, tool: toolName, mutated: false, summary: 'No valid SRT blocks found to import', data: {} };
      }
      const next = structuredClone(store.project);
      const clips = buildCaptionClipsFromSrt(entries, parsed.data.accentColor);
      let capTrack = next.tracks.find((t) => t.id === 'track_captions');
      if (!capTrack) {
        const maxZ = next.tracks.reduce((m, t) => Math.max(m, t.zIndex), 0);
        capTrack = {
          id: 'track_captions',
          name: 'Auto Captions (SRT)',
          kind: 'visual',
          zIndex: maxZ + 2,
          muted: false,
          solo: false,
          locked: false,
          gainDb: 0,
          clips: [],
        };
        next.tracks.push(capTrack);
      }
      capTrack.clips = clips;
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Imported ${clips.length} word-highlighted caption clips onto track_captions`,
        data: { trackId: capTrack.id, count: clips.length, clips },
      };
    }

    case 'captions_style_update': {
      const schema = z.object({
        accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        fontSize: z.number().min(20).max(110).optional(),
        positionY: z.number().min(0.18).max(0.92).optional(),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid caption style arguments', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      let updated = 0;
      for (const track of next.tracks) {
        for (const clip of track.clips) {
          if (clip.templateId === 'capcut_captions') {
            clip.props = {
              ...(clip.props ?? {}),
              ...(parsed.data.accentColor !== undefined ? { accentColor: parsed.data.accentColor } : {}),
              ...(parsed.data.fontSize !== undefined ? { fontSize: parsed.data.fontSize } : {}),
              ...(parsed.data.positionY !== undefined ? { positionY: parsed.data.positionY } : {}),
            };
            updated++;
          }
        }
      }
      if (updated === 0) {
        return { ok: false, tool: toolName, mutated: false, summary: 'No caption clips found (run captions_import_srt first)', data: {} };
      }
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Updated styling across ${updated} caption clip(s)`,
        data: { updatedCount: updated, style: parsed.data },
      };
    }

    // ── 1-CALL AGENT MACROS, EXPORT & VISUAL QA ────────────────────────────
    case 'scene_build_sequence': {
      const sceneItemSchema = z.object({
        title: z.string().min(1),
        subtitle: z.string().optional(),
        eyebrow: z.string().optional(),
        shaderPreset: z.string().default('obsidian_void'),
        durationSec: z.number().min(1.0).max(30.0).default(4.0),
        transitionOut: TransitionTypeSchema.optional(),
        scene3dPreset: z.enum(['orbital_torus', 'crystalline_monolith', 'particle_nebula', 'extruded_title_3d']).optional(),
        sfx: z.enum(['whoosh', 'sub_drop', 'ui_tick', 'glitch_riser']).optional(),
      });
      const schema = z.object({
        replaceExisting: z.boolean().default(true),
        lutId: z.string().nullable().optional(),
        autoCaptions: z.boolean().default(false),
        scenes: z.array(sceneItemSchema).min(1).max(20),
      });
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        return { ok: false, tool: toolName, mutated: false, summary: 'Invalid scene_build_sequence payload', data: { errors: parsed.error.issues } };
      }
      const next = structuredClone(store.project);
      let bgTrack = next.tracks.find((t) => t.id === 'track_bg') ?? next.tracks.find((t) => t.kind === 'visual');
      if (!bgTrack) {
        bgTrack = { id: 'track_bg', name: 'Backdrop Shaders', kind: 'visual', zIndex: 0, muted: false, solo: false, locked: false, gainDb: 0, clips: [] };
        next.tracks.unshift(bgTrack);
      }
      let mographTrack = next.tracks.find((t) => t.id === 'track_mograph');
      if (!mographTrack) {
        mographTrack = { id: 'track_mograph', name: 'Motion Graphics', kind: 'visual', zIndex: 10, muted: false, solo: false, locked: false, gainDb: 0, clips: [] };
        next.tracks.push(mographTrack);
      }
      let stage3dTrack = next.tracks.find((t) => t.kind === 'scene3d');
      if (!stage3dTrack) {
        stage3dTrack = { id: 'track_3d', name: '3D Stage (PBR)', kind: 'scene3d', zIndex: 5, muted: false, solo: false, locked: false, gainDb: 0, clips: [] };
        next.tracks.push(stage3dTrack);
      }
      let sfxTrack = next.tracks.find((t) => t.kind === 'audio' && t.bus === 'sfx');
      if (!sfxTrack) {
        sfxTrack = { id: 'track_audio_sfx', name: 'Procedural SFX', kind: 'audio', zIndex: 25, bus: 'sfx', muted: false, solo: false, locked: false, gainDb: -2, clips: [] };
        next.tracks.push(sfxTrack);
      }

      if (parsed.data.replaceExisting) {
        bgTrack.clips = [];
        mographTrack.clips = [];
        stage3dTrack.clips = [];
      }

      let cursor = parsed.data.replaceExisting
        ? 0
        : bgTrack.clips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);

      const srtEntries: Array<{ index: number; startSec: number; endSec: number; text: string }> = [];

      parsed.data.scenes.forEach((sc, idx) => {
        const dur = Number(sc.durationSec.toFixed(3));
        const start = Number(cursor.toFixed(3));
        const isLast = idx === parsed.data.scenes.length - 1;
        const seqSuffix = `${idx + 1}_${Date.now().toString(36).slice(-3)}`;

        bgTrack!.clips.push({
          id: `seq_bg_${seqSuffix}`,
          name: `${String(idx + 1).padStart(2, '0')} ${sc.shaderPreset}`,
          kind: 'shader',
          preset: sc.shaderPreset,
          startSec: start,
          durationSec: dur,
          uniforms: { speed: 1.0, intensity: 1.05, beatReactive: true, accentHue: (0.52 + idx * 0.14) % 1 },
          transitionOut: !isLast && sc.transitionOut ? { type: sc.transitionOut, durationSec: Math.min(0.85, dur * 0.35) } : undefined,
        });

        mographTrack!.clips.push({
          id: `seq_title_${seqSuffix}`,
          name: sc.title.slice(0, 26),
          kind: 'template',
          templateId: 'kinetic_headline_slam',
          startSec: start,
          durationSec: dur,
          props: {
            eyebrow: sc.eyebrow ?? `SCENE ${String(idx + 1).padStart(2, '0')}`,
            line1: sc.title.toUpperCase(),
            line2: (sc.subtitle ?? 'STAREDIT STUDIO').toUpperCase(),
            slamAtSec: Math.min(1.2, dur * 0.35),
            accentColor: '#38BDF8',
          },
          transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
        });

        if (sc.scene3dPreset) {
          stage3dTrack!.clips.push({
            id: `seq_3d_${seqSuffix}`,
            name: `3D ${sc.scene3dPreset}`,
            kind: 'scene3d',
            scene3dPreset: sc.scene3dPreset,
            startSec: start,
            durationSec: dur,
            camera: { distance: 5.2, orbitSpeed: 0.55, elevation: 0.32, fovDeg: 50 },
            transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 0.8 },
          });
        }

        if (sc.sfx) {
          const assetId = `sfx_seq_${sc.sfx}_${seqSuffix}`;
          next.assets.push({
            id: assetId,
            name: `SFX ${sc.sfx}`,
            type: 'sfx',
            path: `procedural://sfx/${sc.sfx}`,
            sfxPreset: sc.sfx,
            durationSec: 0.85,
          });
          sfxTrack!.clips.push({
            id: `clip_${assetId}`,
            name: `SFX ${sc.sfx}`,
            kind: 'audio',
            assetId,
            startSec: start,
            durationSec: 0.85,
            gainDb: -2,
          });
        }

        srtEntries.push({
          index: idx + 1,
          startSec: Number((start + 0.15).toFixed(3)),
          endSec: Number((start + dur - 0.15).toFixed(3)),
          text: sc.subtitle ? `${sc.title} — ${sc.subtitle}` : sc.title,
        });

        cursor += dur;
      });

      if (parsed.data.lutId !== undefined) {
        next.masterGrade.lutAssetId = parsed.data.lutId;
      }

      if (parsed.data.autoCaptions && srtEntries.length > 0) {
        let capTrack = next.tracks.find((t) => t.id === 'track_captions');
        if (!capTrack) {
          const maxZ = next.tracks.reduce((m, t) => Math.max(m, t.zIndex), 0);
          capTrack = {
            id: 'track_captions',
            name: 'Auto Captions (SRT)',
            kind: 'visual',
            zIndex: maxZ + 2,
            muted: false,
            solo: false,
            locked: false,
            gainDb: 0,
            clips: [],
          };
          next.tracks.push(capTrack);
        }
        capTrack.clips = buildCaptionClipsFromSrt(srtEntries, '#38BDF8', 'seq_cap');
      }

      next.project.durationSec = Number(Math.max(1, cursor).toFixed(3));
      const report = validateTimeline(next);
      pushHistory(store, next);
      return {
        ok: true,
        tool: toolName,
        mutated: true,
        summary: `Built ${parsed.data.scenes.length}-scene zero-gap sequence (${next.project.durationSec}s, valid=${report.valid})`,
        data: {
          sceneCount: parsed.data.scenes.length,
          durationSec: next.project.durationSec,
          valid: report.valid,
          gapCount: report.gapCount,
        },
      };
    }

    case 'export_project': {
      const format = typeof args.format === 'string' ? args.format : 'ffmpeg-command';
      const p = store.project.project;
      const slug = p.id.replace(/[^a-zA-Z0-9_-]/g, '_');
      const ffmpegCommand =
        `ffmpeg -y -f rawvideo -pix_fmt rgba -s ${p.width}x${p.height} -r ${p.fps} -i pipe:0 ` +
        `-c:v h264_nvenc -preset p4 -rc vbr -cq 19 -pix_fmt yuv420p ` +
        `-af "loudnorm=I=${store.project.audioMaster.targetLufs}:TP=${store.project.audioMaster.truePeakDb}" ` +
        `${slug}_${p.width}x${p.height}_${p.fps}fps.mp4`;

      if (format === 'otio') {
        const otio = exportToOtio(store.project);
        return {
          ok: true,
          tool: toolName,
          mutated: false,
          summary: `Generated OpenTimelineIO (.otio) export for "${p.title}"`,
          data: { filename: `${slug}.otio`, otio },
        };
      }
      if (format === 'staredit-json') {
        return {
          ok: true,
          tool: toolName,
          mutated: false,
          summary: `Serialized .staredit.json (${p.durationSec}s, ${store.project.tracks.length} tracks)`,
          data: { filename: `${slug}.staredit.json`, project: store.project },
        };
      }
      return {
        ok: true,
        tool: toolName,
        mutated: false,
        summary: `Prepared native FFmpeg render command & REST export payload (POST /api/native/export)`,
        data: {
          ffmpegCommand,
          nativeExportEndpoint: 'POST /api/native/export',
          payload: {
            projectId: p.id,
            width: p.width,
            height: p.height,
            fps: p.fps,
            durationSec: p.durationSec,
            encoder: 'auto',
            targetLufs: store.project.audioMaster.targetLufs,
          },
        },
      };
    }

    case 'inspect_frames': {
      const timestamps = Array.isArray(args.timestampsSec)
        ? args.timestampsSec.map(Number).filter((n) => Number.isFinite(n) && n >= 0)
        : [0.5, 5.0, 10.0];
      return {
        ok: true,
        tool: toolName,
        mutated: false,
        summary: `Prepared frame inspection for ${timestamps.length} timestamps`,
        data: { timestampsSec: timestamps },
        uiAction: { type: 'inspect_frames', timestampsSec: timestamps },
      };
    }

    case 'render_contact_sheet': {
      const cols = Math.max(1, Math.min(5, Number(args.cols ?? 3)));
      const rows = Math.max(1, Math.min(5, Number(args.rows ?? 3)));
      return {
        ok: true,
        tool: toolName,
        mutated: false,
        summary: `Triggered ${cols}x${rows} Visual QA contact sheet render`,
        data: { cols, rows },
        uiAction: { type: 'open_contact_sheet', cols, rows },
      };
    }

    default:
      return {
        ok: false,
        tool: toolName,
        mutated: false,
        summary: `Unknown MCP tool "${toolName}"`,
        data: { availableTools: MCP_TOOL_DEFINITIONS.map((t) => t.name) },
      };
  }
}

export { ClipKindSchema };
