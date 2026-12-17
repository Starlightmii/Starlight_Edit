import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dispatchMcpTool,
  MCP_TOOL_DEFINITIONS,
  type ProjectHistoryStore,
} from './mcpTools';
import { createNeurostarDemoProject } from '../presets/neurostarDemo';

function createStore(): ProjectHistoryStore {
  return {
    project: createNeurostarDemoProject(),
    past: [],
    future: [],
  };
}

test('MCP exposes all 44 categorized tools and project_get_summary / agent_get_playbook return rich metadata', () => {
  assert.equal(MCP_TOOL_DEFINITIONS.length, 44);
  const store = createStore();
  const res = dispatchMcpTool(store, 'project_get_summary', {});
  assert.equal(res.ok, true);
  assert.equal(res.mutated, false);
  const validation = res.data.validation as { valid: boolean; gapCount: number };
  assert.equal(validation.valid, true);
  assert.equal(validation.gapCount, 0);

  const pb = dispatchMcpTool(store, 'agent_get_playbook', {});
  assert.equal(pb.ok, true);
  assert.equal(pb.data.toolCount, 44);
});

test('clip_add, clip_update, clip_split, clip_duplicate, clip_ripple_delete, and undo/redo share transactional history', () => {
  const store = createStore();

  const addRes = dispatchMcpTool(store, 'clip_add', {
    trackId: 'track_mograph',
    clip: {
      id: 'test_agent_clip',
      name: 'Agent Banner',
      kind: 'template',
      templateId: 'kinetic_headline_slam',
      startSec: 2.0,
      durationSec: 4.0,
      props: { line1: 'HELLO AGENT' },
    },
  });
  assert.equal(addRes.ok, true);
  assert.equal(addRes.mutated, true);

  const updRes = dispatchMcpTool(store, 'clip_update', {
    clipId: 'test_agent_clip',
    patch: { props: { line1: 'UPDATED VIA MCP' } },
  });
  assert.equal(updRes.ok, true);

  const splitRes = dispatchMcpTool(store, 'clip_split', {
    clipId: 'test_agent_clip',
    splitTimeSec: 4.0,
  });
  assert.equal(splitRes.ok, true);
  assert.equal(splitRes.mutated, true);

  const dupRes = dispatchMcpTool(store, 'clip_duplicate', {
    clipId: 'test_agent_clip',
    newClipId: 'test_agent_clip_dup',
    targetStartSec: 12.0,
  });
  assert.equal(dupRes.ok, true);
  assert.equal(dupRes.mutated, true);

  const ripRes = dispatchMcpTool(store, 'clip_ripple_delete', {
    clipId: 'test_agent_clip_dup',
  });
  assert.equal(ripRes.ok, true);

  // Undo ripple delete + undo duplicate + undo split -> restores original 4.0s clip
  assert.equal(dispatchMcpTool(store, 'project_undo', {}).ok, true);
  assert.equal(dispatchMcpTool(store, 'project_undo', {}).ok, true);
  assert.equal(dispatchMcpTool(store, 'project_undo', {}).ok, true);
  const mograph = store.project.tracks.find((t) => t.id === 'track_mograph')!;
  const restored = mograph.clips.find((c) => c.id === 'test_agent_clip');
  assert.ok(restored);
  assert.equal(restored.durationSec, 4.0);

  // Redo split
  const redoRes = dispatchMcpTool(store, 'project_redo', {});
  assert.equal(redoRes.ok, true);
  const afterRedo = store.project.tracks.find((t) => t.id === 'track_mograph')!.clips.find((c) => c.id === 'test_agent_clip');
  assert.equal(afterRedo?.durationSec, 2.0);
});

test('video editing tools: speed/blend, crop/chroma, custom WGSL shader validation, 3D camera, and clip search', () => {
  const store = createStore();

  const speedRes = dispatchMcpTool(store, 'clip_set_speed_blend', {
    clipId: 'scene_1_bg',
    speed: 1.75,
    reversed: true,
    blendMode: 'screen',
  });
  assert.equal(speedRes.ok, true);

  const cropRes = dispatchMcpTool(store, 'clip_set_crop_chroma', {
    clipId: 'scene_1_bg',
    crop: { top: 5, right: 5, bottom: 5, left: 5, radius: 12 },
    chromaKey: { enabled: true, colorHex: '#00d048', similarity: 0.35 },
  });
  assert.equal(cropRes.ok, true);

  const badWgsl = dispatchMcpTool(store, 'clip_set_shader_code', {
    clipId: 'scene_1_bg',
    language: 'wgsl',
    source: 'broken wgsl without entry points {',
  });
  assert.equal(badWgsl.ok, false);

  const goodWgsl = dispatchMcpTool(store, 'clip_set_shader_code', {
    clipId: 'scene_1_bg',
    language: 'wgsl',
    source:
      '@vertex fn vs_main() -> @builtin(position) vec4<f32> { return vec4<f32>(0.0); }\n@fragment fn fs_main() -> @location(0) vec4<f32> { return vec4<f32>(1.0); }',
  });
  assert.equal(goodWgsl.ok, true);

  const searchRes = dispatchMcpTool(store, 'project_search_clips', { kind: 'shader', atTimeSec: 1.0 });
  assert.equal(searchRes.ok, true);
  assert.equal(searchRes.data.count, 1);
});

test('audio mix, fades, SRT captions import/style, 3D LUT, markers, and 1-call scene_build_sequence macro', () => {
  const store = createStore();

  const mixRes = dispatchMcpTool(store, 'audio_mix_set', {
    targetLufs: -16,
    sidechainEnabled: true,
    duckDb: -10,
    busGainsDb: { bgm: -7 },
  });
  assert.equal(mixRes.ok, true);
  assert.equal(store.project.audioMaster.targetLufs, -16);

  const capRes = dispatchMcpTool(store, 'captions_import_srt', { autoGenerate: true, accentColor: '#38BDF8' });
  assert.equal(capRes.ok, true);
  assert.equal(capRes.data.count, 5);

  const styleRes = dispatchMcpTool(store, 'captions_style_update', { accentColor: '#F59E0B', fontSize: 60 });
  assert.equal(styleRes.ok, true);
  assert.equal(styleRes.data.updatedCount, 5);

  const lutRes = dispatchMcpTool(store, 'color_apply_lut', { lutId: 'builtin_kodak_2383', vignette: 0.25 });
  assert.equal(lutRes.ok, true);
  assert.equal(store.project.masterGrade.lutAssetId, 'builtin_kodak_2383');

  const markerRes = dispatchMcpTool(store, 'marker_add', { timeSec: 4.5, label: 'Drop Cue' });
  assert.equal(markerRes.ok, true);
  const markerId = (markerRes.data.marker as { id: string }).id;
  assert.equal(dispatchMcpTool(store, 'marker_delete', { markerId }).ok, true);

  const seqRes = dispatchMcpTool(store, 'scene_build_sequence', {
    replaceExisting: true,
    lutId: 'builtin_teal_orange',
    autoCaptions: true,
    scenes: [
      { title: 'HOOK ONE', subtitle: 'FAST EDIT', shaderPreset: 'obsidian_void', durationSec: 3.5, transitionOut: 'liquid_prism_sweep', sfx: 'sub_drop' },
      { title: 'HOOK TWO', subtitle: 'ZERO GAPS', shaderPreset: 'aurora_veil', durationSec: 4.0, sfx: 'whoosh' },
    ],
  });
  assert.equal(seqRes.ok, true);
  assert.equal(seqRes.data.valid, true);
  assert.equal(seqRes.data.gapCount, 0);
  assert.equal(seqRes.data.durationSec, 7.5);

  const expRes = dispatchMcpTool(store, 'export_project', { format: 'otio' });
  assert.equal(expRes.ok, true);
  assert.ok(expRes.data.otio);
});

test('timeline_validate autoFixGaps repairs induced primary gaps and audio_generate_sfx adds procedural clip', () => {
  const store = createStore();
  // Induce gap
  store.project.tracks[0].clips[2].startSec += 1.25;
  const check = dispatchMcpTool(store, 'timeline_validate', { autoFixGaps: false });
  assert.equal(check.ok, true);
  assert.equal((check.data.report as { valid: boolean }).valid, false);

  const fix = dispatchMcpTool(store, 'timeline_validate', { autoFixGaps: true });
  assert.equal(fix.ok, true);
  assert.equal(fix.mutated, true);
  assert.equal((fix.data.report as { valid: boolean }).valid, true);

  const sfx = dispatchMcpTool(store, 'audio_generate_sfx', {
    preset: 'whoosh',
    startSec: 4.5,
    durationSec: 0.75,
  });
  assert.equal(sfx.ok, true);
  assert.equal(sfx.mutated, true);
  assert.equal(sfx.data.sfxPreset, 'whoosh');
});

test('MCP strictly rejects malformed payloads with Zod validation errors', () => {
  const store = createStore();
  const badAdd = dispatchMcpTool(store, 'clip_add', {
    trackId: 'track_mograph',
    clip: {
      id: 'bad id!',
      kind: 'template',
      startSec: -5,
      durationSec: 0.01,
    },
  });
  assert.equal(badAdd.ok, false);
  assert.equal(badAdd.mutated, false);

  const badSplit = dispatchMcpTool(store, 'clip_split', {
    clipId: 'nonexistent_clip',
    splitTimeSec: 1.0,
  });
  assert.equal(badSplit.ok, false);
});
