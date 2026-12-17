#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod audio_dsp;
mod ffmpeg_sidecar;
mod lut3d;
mod mcp_server;
mod render_graph;
mod schema;

use audio_dsp::{detect_beats_native as run_beat_grid, BeatGridResult};
use ffmpeg_sidecar::{build_ffmpeg_args, probe_ffmpeg_encoders, DetectedEncoders, NativeExportOptions};
use lut3d::{parse_cube_lut, ParsedLut3D};
use mcp_server::{run_stdio_mcp_loop, spawn_loopback_http_mcp, NativeProjectStore};
use render_graph::{
    validate_wgsl_source, FrameRenderRequest, GpuAdapterCapabilities, WgpuRenderEngine,
    WgslValidationResult,
};
use schema::{validate_timeline, StarEditProject, ValidationReport};
use std::sync::{Arc, Mutex};
use tauri::State;

struct AppState {
    gpu: Arc<WgpuRenderEngine>,
    mcp_store: Arc<Mutex<NativeProjectStore>>,
}

#[tauri::command]
fn probe_gpu_adapter(state: State<'_, AppState>) -> GpuAdapterCapabilities {
    state.gpu.capabilities.clone()
}

#[tauri::command]
fn probe_native_encoders() -> DetectedEncoders {
    probe_ffmpeg_encoders()
}

#[tauri::command]
fn validate_wgsl_shader(source: String) -> WgslValidationResult {
    validate_wgsl_source(&source)
}

#[tauri::command]
fn validate_timeline_native(
    state: State<'_, AppState>,
    project: StarEditProject,
) -> ValidationReport {
    let report = validate_timeline(&project);
    if let Ok(mut guard) = state.mcp_store.lock() {
        guard.project = Some(project);
    }
    report
}

#[tauri::command]
fn parse_cube_lut_native(cube_text: String) -> Result<ParsedLut3D, String> {
    parse_cube_lut(&cube_text)
}

#[tauri::command]
fn detect_beats_native(asset_id: String, bpm: f64, duration_sec: f64) -> BeatGridResult {
    run_beat_grid(&asset_id, bpm, duration_sec)
}

#[tauri::command]
fn render_frame_rgba(
    state: State<'_, AppState>,
    request: FrameRenderRequest,
) -> Result<Vec<u8>, String> {
    state.gpu.render_frame_rgba(&request)
}

#[tauri::command]
fn export_ffmpeg_native(options: NativeExportOptions) -> Result<Vec<String>, String> {
    let detected = probe_ffmpeg_encoders();
    let encoder = if options.encoder == "auto" {
        detected.recommended_encoder
    } else {
        options.encoder.clone()
    };
    build_ffmpeg_args(&options, &encoder)
}

/// Apply Linux NVIDIA Wayland guards before WebKitGTK initializes to avoid blank/flickering WebViews.
fn apply_linux_gpu_guards() {
    #[cfg(target_os = "linux")]
    {
        if std::env::var_os("__NV_DISABLE_EXPLICIT_SYNC").is_none() {
            std::env::set_var("__NV_DISABLE_EXPLICIT_SYNC", "1");
        }
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }
}

fn main() {
    apply_linux_gpu_guards();

    let mcp_store = Arc::new(Mutex::new(NativeProjectStore::new()));

    // Headless MCP over stdio mode for Claude Code / OpenCode / Codex direct piping
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|arg| arg == "--mcp-stdio") {
        let gpu = WgpuRenderEngine::initialize();
        eprintln!(
            "[StarEdit Native MCP stdio] GPU: {} ({})",
            gpu.capabilities.adapter_name, gpu.capabilities.backend
        );
        run_stdio_mcp_loop(mcp_store);
        return;
    }

    let gpu = Arc::new(WgpuRenderEngine::initialize());
    let gpu_for_protocol = Arc::clone(&gpu);
    let mcp_for_http = Arc::clone(&mcp_store);

    // Spawn embedded loopback HTTP MCP server on 127.0.0.1:3001/mcp
    std::thread::spawn(move || {
        if let Ok(rt) = tokio::runtime::Runtime::new() {
            rt.block_on(spawn_loopback_http_mcp(mcp_for_http, 3001));
        }
    });

    tauri::Builder::default()
        .manage(AppState { gpu, mcp_store })
        .register_uri_scheme_protocol("staredit-frame", move |_ctx, request| {
            let uri = request.uri().to_string();
            let mut time_sec = 0.0_f64;
            let mut width = 1280_u32;
            let mut height = 720_u32;

            if let Some((_, query)) = uri.split_once('?') {
                for pair in query.split('&') {
                    if let Some((k, v)) = pair.split_once('=') {
                        match k {
                            "t" => time_sec = v.parse().unwrap_or(0.0),
                            "w" => width = v.parse().unwrap_or(1280),
                            "h" => height = v.parse().unwrap_or(720),
                            _ => {}
                        }
                    }
                }
            }

            let req = FrameRenderRequest {
                project_json: "{}".to_string(),
                time_sec,
                width,
                height,
                quality: "preview".to_string(),
            };

            match gpu_for_protocol.render_frame_rgba(&req) {
                Ok(rgba) => tauri::http::Response::builder()
                    .status(200)
                    .header("Content-Type", "application/octet-stream")
                    .header("X-StarEdit-Width", width.to_string())
                    .header("X-StarEdit-Height", height.to_string())
                    .body(rgba)
                    .unwrap(),
                Err(err) => tauri::http::Response::builder()
                    .status(500)
                    .header("Content-Type", "text/plain")
                    .body(err.into_bytes())
                    .unwrap(),
            }
        })
        .invoke_handler(tauri::generate_handler![
            probe_gpu_adapter,
            probe_native_encoders,
            validate_wgsl_shader,
            validate_timeline_native,
            parse_cube_lut_native,
            detect_beats_native,
            render_frame_rgba,
            export_ffmpeg_native
        ])
        .run(tauri::generate_context!())
        .expect("Failed to launch StarEdit Studio v2.0 desktop host");
}
