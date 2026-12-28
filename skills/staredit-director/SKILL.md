---
name: staredit-director
description: Universal Golden Production Loop for AI agents directing StarEdit Studio v2.0.1 (Rust wgpu Vulkan GPU + WebGL2 + 30 inputSchema-typed MCP tools).
---

# StarEdit Director Skill (Universal Agent Guide)

StarEdit Studio **v2.0.1** exposes a schema-validated `.staredit.json` project store over **Streamable HTTP MCP** (`POST /mcp`), **`--mcp-stdio`**, and live disk watch (`--watch` hot-pushes SSE updates). **All 30 MCP tools publish full JSON Schema `inputSchema` definitions** for strict MCP clients (Claude Desktop, Cursor, Gemini CLI, OpenCode, etc.). Project-scoped tools also accept an optional `projectId` argument in `tools/call` `arguments`, so a single `--mcp-stdio` or `/mcp` session can discover, create, and edit multiple isolated projects seamlessly.

## GPU & Media Architecture

- **Real Rust GPU Engine (`wgpu 24.0` + Vulkan/DX12/Metal + Naga)**:
  - `GET /api/gpu/status` — returns discrete/integrated GPU adapter, backend, driver, `maxTextureDimension2d`, `cachedCustomPipelines`, and `availableBrowsers`.
  - `POST /api/gpu/validate-wgsl` — body `{ "source": "<wgsl>" }`; validates WGSL via Naga with exact `line`/`column` diagnostics.
  - `POST /api/gpu/render-wgsl` — body `{ "source": "<wgsl>", "width": 640, "height": 360, "timeSec": 0, "bpm": 120 }`; validates vertex+fragment entry points inside a `wgpu` validation error scope (never crashes server, returns HTTP `400` JSON on invalid shaders/bind groups), caches pipeline by BLAKE3, executes on GPU, and returns raw RGBA8 bytes + `x-render-ms`. Note: Rust `wgpu` expects `@vertex fn vs_main`, `@fragment fn fs_main`, and `FrameUniforms { resolution: vec2<f32>, time_sec: f32, beat_pulse: f32, exposure: f32, contrast: f32, saturation: f32, vignette: f32 }` at `@group(0) @binding(0)`.
  - `GET /api/gpu/frame` — renders cached default WGSL probe frames directly on the GPU.
  - `POST /api/native/export` — body `{ "projectId", "width", "height", "fps", "durationSec", "encoder", "title" }`; renders native GPU frames using the active project's `bpm` and `masterGrade` (`exposure`, `contrast`, `saturation`, `vignette`), and **automatically muxes real project audio** (the first non-disabled `assets[]` entry with `type: "audio"` whose relative path exists inside the project folder, encoded as AAC 256k via `-shortest`; stays cleanly video-only when no local audio file exists). Response includes `audioMuxed` and `audioAssetPath`.
- **Range-Capable Asset Streaming**: Place media inside `<workspace>/<projectId>/assets/...` and register relative paths (`"assets/song.mp3"`, `"assets/clip.mp4"`). Rust serves `GET /api/assets/file/<projectId>/<path>` with `Accept-Ranges: bytes` (`206 Partial Content`) — zero base64 bloat.
- **Hardware-Paced Video & Zero-Lag Monitor**: `<video>` plays continuously while `isPlaying: true` (zero seek-thrashing jitter in Zen/Firefox/Chrome). Monitor canvas uses hardware `{ alpha: false }`, GPU mipmap bloom, DOM CSS color filters during live preview, adaptive WebGL2 DRS, cached uniform locations, and displays real measured `rAF` FPS / `ms`.
- **Smart GPU-Browser Launcher**: Running `builds/StarEditStudio` auto-launches the fastest installed Chromium-class browser in a dedicated `--app=` window with hardware WebGL2/WebGPU flags (falling back to system default if none exist).

## Templates, Effects & Shaders

- **Prefer clean unboxed cinema templates**:
  - `cinema_title`: `{ eyebrow, line1, line2, subtitle, creditsLine, sigil, fontStyle: "editorial"|"monumental"|"modern", accentColor, textColor, showDivider, scrimOpacity, yRatio, align, sizeScale }`
  - `cinema_lyric`: `{ text, wordTimings (clip-local sec[]), ghostWord, eyebrow, fontStyle: "editorial"|"monumental"|"modern", animation: "mask_rise"|"spring_slam"|"tracking_expand"|"split_drift", accentColor, textColor, yRatio, align, sizeScale, showEcho, scrimOpacity }`
  - `kinetic_headline_slam`: optical beam renders only when `showDivider: true` and strictly below `line2` descenders.
- **Loaded Fonts**: `Cormorant Garamond`, `Cinzel`, `Plus Jakarta Sans`, `DM Sans`, `Bricolage Grotesque`, `Chakra Petch`, `JetBrains Mono`.
- **All 6 Working Effects**: `optical_bloom` (honors `threshold`), `dual_kawase_blur`, `chromatic_glitch` (`triggerSecs`), `crt_phosphor`, `bayer_dither`, `film_grain`.
- **WebGL2 Shader Uniforms**: `u_time`, `u_local_time`, `u_duration`, `u_progress`, `u_resolution`, `u_aspect`, `u_speed`, `u_intensity`, `u_beat`, `u_hue`. **Never use discontinuous `atan(y,x)`** — use continuous unit vectors (`vec2 dir = uv / max(1e-4, length(uv))`).

## 30 Fully-Typed MCP Tools (`tools/list`)

All project-scoped tools below accept an optional `projectId` string argument to override the session's active project (returns `{ ok: false, error }` if unknown).

- **Discovery & Playbook**: `agent_get_playbook`, `registry_list_templates`, `registry_list_shaders`, `gpu_validate_wgsl`, `project_list`, `project_get_summary`, `asset_list`
- **Project & Tracks**: `project_create` (`title`, optional `template: "landscape"|"vertical"|"square"|"cinema"`, `fps`, `bpm`, `durationSec`), `project_update_settings`, `project_replace`, `track_create`, `track_update`, `track_delete`, `project_undo`, `project_redo`, `export_project`
- **Clips, Shaders, Motion & FX**: `clip_add`, `clip_update`, `clip_split`, `clip_set_shader_code`, `clip_delete`, `keyframe_set`, `effect_add`, `transition_set`
- **Audio, Color, Assets & Markers**: `asset_register`, `marker_add`, `marker_delete`, `color_grade_set`, `audio_mix_set`
- **Validation**: `timeline_validate` (checks clip bounds, `track_bg` gaps/overlaps, `transitionOut` placement, `scene3dPreset`, `atan(` seams, and missing `assetId`s).

## Golden Production Loop

1. Call `agent_get_playbook` + `project_list` (create a fresh project with `project_create` if needed), then `project_get_summary` (optionally passing `projectId`).
2. Measure audio BPM/phase0/beats/loudness/lyrics before placing cuts.
3. Build multi-track editable timelines (`track_bg` gapless w/ `transitionOut`, `cinema_title`, `cinema_lyric`, Range-streamed audio).
4. Validate WGSL via `gpu_validate_wgsl` (or `clip_set_shader_code`) and check GLSL for zero `atan(` seams.
5. Run `timeline_validate` (`ok: true`, zero errors).
6. Visually QA rendered frames and test playback (or export via `POST /api/native/export` with automatic audio mux).
