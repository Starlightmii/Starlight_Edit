---
name: staredit-director
description: Golden Production Loop for AI agents directing StarEdit Studio v2.0 via the embedded MCP server.
---

# StarEdit Director Skill

StarEdit Studio v2.0 exposes a schema-validated `.staredit.json` project store over Streamable HTTP MCP (`POST /mcp` in web preview, `127.0.0.1:3001/mcp` or `--mcp-stdio` in native Tauri/Rust). Never edit UI source code directly—mutate the declarative project store exclusively via MCP tools so human edits and agent edits share Undo/Redo history and strict invariant checks.

## Mandatory Golden Production Loop

1. **Discover Registry & Playbook**: Call `agent_get_playbook` (or `registry_list_templates` + `registry_list_shaders` + `project_get_summary`) before proposing edits.
2. **Build Fast with Macros or Precision Tools**:
   - Use **`scene_build_sequence`** to construct an entire multi-scene video (zero-gap background shaders + bridge transitions + kinetic headlines + optional 3D stages + SFX + 3D LUT + auto-captions) in **one atomic call**.
   - Or refine frame-accurately using `clip_add`, `clip_update`, `clip_ripple_delete`, `clip_duplicate`, `clip_split`, `clip_trim`, `clip_set_speed_blend`, `clip_set_crop_chroma`, `clip_set_shader_code`, `clip_set_camera_3d`, `keyframe_set`, `keyframe_clear`, `effect_add`, `transition_set`, `transition_apply_all`, and `marker_add`.
3. **Master Audio & Captions**: Run `audio_detect_beats` for BPM markers, `audio_generate_sfx` for procedural SFX, `audio_clip_fade` for fades/gain, `audio_mix_set` for EBU R128 loudness (`-14 LUFS`, true peak `-1 dBTP`, sidechain ducking), and `captions_import_srt` + `captions_style_update` for CapCut word-highlight subtitles.
4. **Grade & Assets**: Apply cinema 3D LUTs via `color_apply_lut` (`builtin_kodak_2383`, `builtin_teal_orange`, `builtin_fuji_eterna`, `builtin_noir_mono`), fine-tune lift/gamma/gain via `color_grade_set`, and manage media with `asset_list` / `asset_register`.
5. **Enforce Zero-Gap & Safe-Zone Invariants**: Run `timeline_validate` (`autoFixGaps: true` when repairing seams). Never proceed to export if errors exist on the primary visual track.
6. **Visual Self-QA & Export**: Call `render_contact_sheet` (`cols: 3, rows: 3`) or `inspect_frames` at scene starts, midpoints, and exact cut seams. Export via `export_project` (`staredit_json`, `otio`, or `ffmpeg_payload`).

## Complete MCP Tool Surface (44 Tools)

- **Project (7)**: `project_get_summary`, `project_update_settings`, `project_search_clips`, `project_undo`, `project_redo`, `timeline_validate`, `agent_get_playbook`
- **Timeline (7)**: `track_create`, `track_update`, `track_delete`, `marker_add`, `marker_delete`, `transition_set`, `transition_apply_all`
- **Video & Clips (9)**: `clip_add`, `clip_update`, `clip_delete`, `clip_ripple_delete`, `clip_duplicate`, `clip_split`, `clip_trim`, `clip_set_speed_blend`, `clip_set_crop_chroma`
- **Motion, 3D & FX (7)**: `registry_list_templates`, `registry_list_shaders`, `keyframe_set`, `keyframe_clear`, `effect_add`, `clip_set_shader_code`, `clip_set_camera_3d`
- **Color & Assets (4)**: `color_grade_set`, `color_apply_lut`, `asset_list`, `asset_register`
- **Audio & Captions (6)**: `audio_detect_beats`, `audio_generate_sfx`, `audio_mix_set`, `audio_clip_fade`, `captions_import_srt`, `captions_style_update`
- **Macros & QA (4)**: `scene_build_sequence`, `export_project`, `inspect_frames`, `render_contact_sheet`

