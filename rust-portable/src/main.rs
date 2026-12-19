use axum::{
    extract::{Path as AxumPath, Query, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    response::{
        sse::{Event, KeepAlive, Sse},
        Html, IntoResponse, Json, Response,
    },
    routing::{get, post},
    Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    convert::Infallible,
    env, fs,
    io::{self, BufRead, Write},
    net::{IpAddr, SocketAddr},
    path::{Component, Path, PathBuf},
    process::{self, Command},
    sync::{Arc, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::net::TcpListener;
use tokio::sync::broadcast;
use tokio_stream::{wrappers::BroadcastStream, StreamExt};

/// Entire React + TypeScript + WebGL2/WebGPU Video Editor compiled into ONE HTML file
/// and embedded right inside this single portable Rust binary at compile time.
const EMBEDDED_EDITOR_HTML: &str = include_str!(concat!(env!("OUT_DIR"), "/embedded_editor.html"));
const EMBEDDED_DEMO_PROJECT_JSON: &str =
    include_str!(concat!(env!("OUT_DIR"), "/embedded_demo_project.json"));
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

include!(concat!(env!("OUT_DIR"), "/embedded_media.rs"));

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum StartMode {
    WebUi,
    Headless,
    McpStdio,
    McpHttp,
    Render,
    Check,
}

impl StartMode {
    fn as_str(&self) -> &'static str {
        match self {
            StartMode::WebUi => "webui",
            StartMode::Headless => "headless",
            StartMode::McpStdio => "mcp-stdio",
            StartMode::McpHttp => "mcp-http",
            StartMode::Render => "render",
            StartMode::Check => "check",
        }
    }
}

#[derive(Clone, Debug)]
struct LaunchConfig {
    mode: StartMode,
    host: String,
    port: u16,
    strict_port: bool,
    workspace_root: PathBuf,
    default_project: Option<String>,
    open_browser: bool,
    allow_terminal: bool,
    allow_cors: bool,
    watch_disk: bool,
    quiet: bool,
    json_output: bool,
    // Render-mode options
    render_encoder: String,
    render_width: u32,
    render_height: u32,
    render_fps: u32,
    render_duration_sec: f64,
    render_output: Option<PathBuf>,
}

fn print_help() {
    println!(
        r#"StarEdit Studio v{ver} — Portable Single-Binary Rust Video Editor & MCP Server
Works on ALL Linux distros (Arch, Ubuntu, Debian, Fedora, NixOS, WSL) & Windows 10/11.

USAGE:
  staredit [OPTIONS]

START MODES:
  --mode <MODE>        webui (default) | headless | mcp-stdio | mcp-http | render | check
  --headless           Alias for --mode headless (runs backend + MCP with NO WebUI)
  --no-webui           Disable the embedded HTML WebUI completely
  --mcp-stdio          Alias for --mode mcp-stdio (pure stdin/stdout JSON-RPC MCP)
  --mcp-only           Alias for --mode mcp-http (serve MCP + state endpoints only)

SERVER & WORKSPACE PARAMETERS:
  --host <ADDR>        Bind host (default: 127.0.0.1; use 0.0.0.0 for LAN/remote agents)
  --port <PORT>        Preferred HTTP/MCP port (default: 3000)
  --strict-port        Exit with error if --port is busy instead of auto-picking next port
  --workspace <DIR>    Projects folder (default: ~/StarEditProjects)
  --project <ID>       Default project slug to open or target
  --no-browser         Serve WebUI without auto-launching the system browser
  --no-terminal        Disable /api/terminal/exec shell endpoint (sandboxed mode)
  --allow-cors         Add permissive CORS headers for external web/agent clients
  --watch              Watch project.staredit.json on disk & hot-push live SSE updates
  --quiet              Minimal console logging

HEADLESS RENDER PARAMETERS (--mode render):
  --encoder <ENC>      auto | h264_nvenc | h264_vaapi | h264_amf | h264_videotoolbox | libx264
  --width <PX>         Output width (default: 1920)
  --height <PX>        Output height (default: 1080)
  --fps <FPS>          Output framerate (default: 30)
  --duration <SEC>     Output duration in seconds (default: 10)
  --output <FILE>      Output MP4 path

INFO:
  --json               Print structured JSON output (for --mode check / render)
  -v, --version        Print version and exit
  -h, --help           Show this help message
"#,
        ver = APP_VERSION
    );
}

fn parse_launch_config() -> LaunchConfig {
    let default_ws = dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("StarEditProjects");

    let mut cfg = LaunchConfig {
        mode: StartMode::WebUi,
        host: "127.0.0.1".to_string(),
        port: 3000,
        strict_port: false,
        workspace_root: default_ws,
        default_project: None,
        open_browser: true,
        allow_terminal: true,
        allow_cors: false,
        watch_disk: true,
        quiet: false,
        json_output: false,
        render_encoder: "auto".to_string(),
        render_width: 1920,
        render_height: 1080,
        render_fps: 30,
        render_duration_sec: 10.0,
        render_output: None,
    };

    let args: Vec<String> = env::args().collect();
    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "-h" | "--help" => {
                print_help();
                process::exit(0);
            }
            "-v" | "--version" => {
                println!("staredit-portable {}", APP_VERSION);
                process::exit(0);
            }
            "--mode" if i + 1 < args.len() => {
                cfg.mode = match args[i + 1].to_ascii_lowercase().as_str() {
                    "webui" | "ui" | "studio" => StartMode::WebUi,
                    "headless" | "daemon" | "no-ui" => StartMode::Headless,
                    "mcp-stdio" | "stdio" => StartMode::McpStdio,
                    "mcp-http" | "mcp" => StartMode::McpHttp,
                    "render" | "export" => StartMode::Render,
                    "check" | "doctor" | "info" => StartMode::Check,
                    other => {
                        eprintln!("Unknown --mode '{}'. Run --help for valid modes.", other);
                        process::exit(2);
                    }
                };
                i += 2;
            }
            "--headless" | "--no-webui" => {
                cfg.mode = StartMode::Headless;
                cfg.open_browser = false;
                i += 1;
            }
            "--mcp-stdio" => {
                cfg.mode = StartMode::McpStdio;
                cfg.open_browser = false;
                i += 1;
            }
            "--mcp-only" => {
                cfg.mode = StartMode::McpHttp;
                cfg.open_browser = false;
                i += 1;
            }
            "--host" if i + 1 < args.len() => {
                cfg.host = args[i + 1].clone();
                i += 2;
            }
            "--port" if i + 1 < args.len() => {
                cfg.port = args[i + 1].parse::<u16>().unwrap_or(3000);
                i += 2;
            }
            "--strict-port" => {
                cfg.strict_port = true;
                i += 1;
            }
            "--workspace" if i + 1 < args.len() => {
                cfg.workspace_root = PathBuf::from(&args[i + 1]);
                i += 2;
            }
            "--project" if i + 1 < args.len() => {
                cfg.default_project = Some(args[i + 1].clone());
                i += 2;
            }
            "--no-browser" => {
                cfg.open_browser = false;
                i += 1;
            }
            "--no-terminal" => {
                cfg.allow_terminal = false;
                i += 1;
            }
            "--allow-cors" => {
                cfg.allow_cors = true;
                i += 1;
            }
            "--watch" => {
                cfg.watch_disk = true;
                i += 1;
            }
            "--no-watch" => {
                cfg.watch_disk = false;
                i += 1;
            }
            "--quiet" => {
                cfg.quiet = true;
                i += 1;
            }
            "--json" => {
                cfg.json_output = true;
                i += 1;
            }
            "--encoder" if i + 1 < args.len() => {
                cfg.render_encoder = args[i + 1].clone();
                i += 2;
            }
            "--width" if i + 1 < args.len() => {
                cfg.render_width = args[i + 1].parse::<u32>().unwrap_or(1920).clamp(320, 7680);
                i += 2;
            }
            "--height" if i + 1 < args.len() => {
                cfg.render_height = args[i + 1].parse::<u32>().unwrap_or(1080).clamp(320, 4320);
                i += 2;
            }
            "--fps" if i + 1 < args.len() => {
                cfg.render_fps = args[i + 1].parse::<u32>().unwrap_or(30).clamp(24, 120);
                i += 2;
            }
            "--duration" if i + 1 < args.len() => {
                cfg.render_duration_sec = args[i + 1].parse::<f64>().unwrap_or(10.0).clamp(1.0, 600.0);
                i += 2;
            }
            "--output" if i + 1 < args.len() => {
                cfg.render_output = Some(PathBuf::from(&args[i + 1]));
                i += 2;
            }
            _ => i += 1,
        }
    }

    if cfg.mode != StartMode::WebUi {
        cfg.open_browser = false;
    }

    cfg
}

#[derive(Clone)]
struct AppState {
    config: LaunchConfig,
    actual_port: u16,
    projects: Arc<Mutex<HashMap<String, ProjectRecord>>>,
    sse_tx: broadcast::Sender<SsePayload>,
}

#[derive(Clone, Debug)]
struct ProjectRecord {
    id: String,
    dir: PathBuf,
    document: Value,
    last_mtime: Option<SystemTime>,
    past: Vec<Value>,
    future: Vec<Value>,
}

#[derive(Clone, Debug, Serialize)]
struct SsePayload {
    project_id: String,
    event_name: String,
    data: Value,
}

#[derive(Deserialize)]
struct ProjectQuery {
    project: Option<String>,
    path: Option<String>,
    cwd: Option<String>,
}

#[derive(Deserialize)]
struct CreateProjectBody {
    title: String,
    template: Option<String>,
}

#[derive(Deserialize)]
struct WriteFileBody {
    path: String,
    content: String,
}

#[derive(Deserialize)]
struct TerminalExecBody {
    command: String,
    cwd: Option<String>,
}

#[derive(Deserialize)]
struct NativeExportBody {
    #[serde(rename = "projectId")]
    project_id: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    fps: Option<u32>,
    #[serde(rename = "durationSec")]
    duration_sec: Option<f64>,
    encoder: Option<String>,
    title: Option<String>,
}

fn default_project_doc(id: &str, title: &str, width: u32, height: u32) -> Value {
    json!({
        "schemaVersion": "2.0.0",
        "project": {
            "id": id,
            "title": title,
            "width": width,
            "height": height,
            "fps": 30,
            "durationSec": 15.0,
            "bpm": 120,
            "beatMarkersSec": [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0],
            "markers": []
        },
        "assets": [],
        "tracks": [
            {
                "id": "track_bg",
                "name": "Backdrop Shaders",
                "kind": "visual",
                "zIndex": 0,
                "muted": false,
                "solo": false,
                "locked": false,
                "gainDb": 0,
                "clips": [
                    {
                        "id": "bg_01",
                        "name": "01 Obsidian Void",
                        "kind": "shader",
                        "startSec": 0.0,
                        "durationSec": 15.0,
                        "preset": "obsidian_void",
                        "uniforms": { "speed": 1.0, "intensity": 1.0, "accentHue": 0.54, "beatReactive": true }
                    }
                ]
            },
            {
                "id": "track_3d",
                "name": "3D Stage (PBR)",
                "kind": "scene3d",
                "zIndex": 1,
                "muted": false,
                "solo": false,
                "locked": false,
                "gainDb": 0,
                "clips": []
            },
            {
                "id": "track_fg",
                "name": "Motion Graphics",
                "kind": "visual",
                "zIndex": 2,
                "muted": false,
                "solo": false,
                "locked": false,
                "gainDb": 0,
                "clips": [
                    {
                        "id": "hero_title",
                        "name": "Hero Headline",
                        "kind": "template",
                        "startSec": 0.0,
                        "durationSec": 6.0,
                        "templateId": "kinetic_headline_slam",
                        "props": {
                            "eyebrow": "STAREDIT PORTABLE · RUST ENGINE",
                            "line1": "DOUBLE CLICK.",
                            "line2": "START EDITING.",
                            "slamTimeSec": 1.6,
                            "accentColor": "#FF6B35"
                        },
                        "transform": { "x": 0, "y": 0, "scale": 1.0, "rotationDeg": 0, "opacity": 1.0 }
                    }
                ]
            },
            {
                "id": "track_bgm",
                "name": "BGM Bus",
                "kind": "audio",
                "bus": "bgm",
                "zIndex": 3,
                "muted": false,
                "solo": false,
                "locked": false,
                "gainDb": -4,
                "clips": []
            }
        ],
        "audioMaster": {
            "targetLufs": -14,
            "truePeakDb": -1,
            "sidechainDucking": true,
            "duckAmountDb": -8,
            "masterGainDb": 0
        },
        "masterGrade": {
            "exposure": 0,
            "contrast": 1.05,
            "saturation": 1.08,
            "temperature": 0,
            "vignette": 0.18,
            "lift": { "r": 0, "g": 0, "b": 0 },
            "gamma": { "r": 0, "g": 0, "b": 0 },
            "gain": { "r": 0, "g": 0, "b": 0 }
        }
    })
}

fn is_windows_reserved_name(name: &str) -> bool {
    let upper = name.to_ascii_uppercase();
    matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

fn configure_hidden_window(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = cmd;
    }
}

fn percent_encode_query_value(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

fn can_open_gui_browser() -> bool {
    #[cfg(target_os = "linux")]
    {
        env::var_os("DISPLAY").is_some()
            || env::var_os("WAYLAND_DISPLAY").is_some()
            || env::var_os("WSL_DISTRO_NAME").is_some()
    }
    #[cfg(not(target_os = "linux"))]
    {
        true
    }
}

fn slugify(input: &str) -> String {
    let mut out = String::new();
    for ch in input.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    let trimmed = out.trim_matches(&['-', '_', '.'][..]).to_string();
    if trimmed.is_empty() {
        "staredit-project".to_string()
    } else if is_windows_reserved_name(&trimmed) {
        format!("proj-{}", trimmed)
    } else {
        trimmed
    }
}

fn safe_join_confined(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let rel_path = Path::new(rel);
    if rel_path.is_absolute() {
        return Err("Absolute paths are not allowed inside workspace file API".into());
    }
    let mut clean = PathBuf::new();
    for comp in rel_path.components() {
        match comp {
            Component::Normal(p) => clean.push(p),
            Component::CurDir => {}
            _ => return Err("Path traversal is not allowed".into()),
        }
    }
    Ok(root.join(clean))
}

fn embedded_demo_project_doc() -> Option<Value> {
    if EMBEDDED_DEMO_PROJECT_JSON.trim().is_empty() {
        return None;
    }
    serde_json::from_str::<Value>(EMBEDDED_DEMO_PROJECT_JSON).ok()
}

fn bootstrap_workspace(workspace_root: &Path) -> HashMap<String, ProjectRecord> {
    let _ = fs::create_dir_all(workspace_root);
    let mut map = HashMap::new();

    if let Ok(entries) = fs::read_dir(workspace_root) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let json_file = p.join("project.staredit.json");
                if json_file.exists() {
                    let mtime = fs::metadata(&json_file).and_then(|m| m.modified()).ok();
                    if let Ok(text) = fs::read_to_string(&json_file) {
                        if let Ok(doc) = serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')) {
                            let id = entry.file_name().to_string_lossy().to_string();
                            map.insert(
                                id.clone(),
                                ProjectRecord {
                                    id,
                                    dir: p,
                                    document: doc,
                                    last_mtime: mtime,
                                    past: Vec::new(),
                                    future: Vec::new(),
                                },
                            );
                        }
                    }
                }
            }
        }
    }

    // Always ensure the full 7-scene StarEdit Showcase demo project (`staredit-intro`) exists
    if !map.contains_key("staredit-intro") {
        let default_id = "staredit-intro".to_string();
        let dir = workspace_root.join(&default_id);
        let _ = fs::create_dir_all(&dir);
        let doc = embedded_demo_project_doc().unwrap_or_else(|| {
            default_project_doc(&default_id, "StarEdit Studio — App Showcase", 1920, 1080)
        });
        let json_path = dir.join("project.staredit.json");
        let _ = fs::write(
            &json_path,
            serde_json::to_string_pretty(&doc).unwrap_or_default(),
        );
        let mtime = fs::metadata(&json_path).and_then(|m| m.modified()).ok();
        map.insert(
            default_id.clone(),
            ProjectRecord {
                id: default_id,
                dir,
                document: doc,
                last_mtime: mtime,
                past: Vec::new(),
                future: Vec::new(),
            },
        );
    }

    map
}

fn save_project_to_disk(rec: &mut ProjectRecord) {
    let _ = fs::create_dir_all(&rec.dir);
    let path = rec.dir.join("project.staredit.json");
    if let Ok(pretty) = serde_json::to_string_pretty(&rec.document) {
        let tmp_path = rec.dir.join(format!(".project.staredit.{}.tmp", process::id()));
        if fs::write(&tmp_path, &pretty).is_ok() {
            if fs::rename(&tmp_path, &path).is_err() {
                let _ = fs::write(&path, &pretty);
                let _ = fs::remove_file(&tmp_path);
            }
        } else {
            let _ = fs::write(&path, &pretty);
        }
        rec.last_mtime = fs::metadata(&path).and_then(|m| m.modified()).ok();
    }
}

fn probe_ffmpeg_encoders() -> (bool, Vec<String>, String) {
    let mut cmd = Command::new("ffmpeg");
    cmd.args(["-hide_banner", "-encoders"]);
    configure_hidden_window(&mut cmd);
    let output = cmd.output();
    let Ok(out) = output else {
        return (false, vec![], "libx264".into());
    };
    if !out.status.success() {
        return (false, vec![], "libx264".into());
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let candidates = [
        "h264_nvenc",
        "hevc_nvenc",
        "h264_vaapi",
        "h264_amf",
        "h264_videotoolbox",
        "libx264",
    ];
    let mut found = Vec::new();
    for c in candidates {
        if text.contains(c) {
            found.push(c.to_string());
        }
    }
    let recommended = found
        .first()
        .cloned()
        .unwrap_or_else(|| "libx264".to_string());
    (true, found, recommended)
}

fn resolve_project_id(
    projects: &HashMap<String, ProjectRecord>,
    requested: Option<&str>,
    fallback: Option<&str>,
) -> String {
    if let Some(id) = requested {
        if projects.contains_key(id) {
            return id.to_string();
        }
    }
    if let Some(id) = fallback {
        if projects.contains_key(id) {
            return id.to_string();
        }
    }
    if projects.contains_key("staredit-intro") {
        return "staredit-intro".to_string();
    }
    projects
        .keys()
        .next()
        .cloned()
        .unwrap_or_else(|| "staredit-intro".to_string())
}

// ---------------------------------------------------------------------------
// Background Disk Watcher (syncs external AI agent file edits live over SSE)
// ---------------------------------------------------------------------------

fn spawn_workspace_watcher(state: AppState) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_millis(850));
        loop {
            interval.tick().await;
            let mut guard = state.projects.lock().unwrap_or_else(|e| e.into_inner());
            for rec in guard.values_mut() {
                let file = rec.dir.join("project.staredit.json");
                let Ok(meta) = fs::metadata(&file) else {
                    continue;
                };
                let Ok(mtime) = meta.modified() else {
                    continue;
                };
                if rec.last_mtime.map(|prev| mtime > prev).unwrap_or(true) {
                    if let Ok(text) = fs::read_to_string(&file) {
                        if let Ok(doc) = serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')) {
                            rec.document = doc.clone();
                            rec.last_mtime = Some(mtime);
                            let _ = state.sse_tx.send(SsePayload {
                                project_id: rec.id.clone(),
                                event_name: "mcp_event".into(),
                                data: json!({
                                    "tool": "disk_watch",
                                    "ok": true,
                                    "mutated": true,
                                    "summary": "Detected external edit to project.staredit.json",
                                    "project": doc
                                }),
                            });
                        }
                    }
                }
            }
        }
    });
}

// ---------------------------------------------------------------------------
// HTTP Handlers
// ---------------------------------------------------------------------------

async fn serve_embedded_editor(State(state): State<AppState>) -> impl IntoResponse {
    if state.config.mode == StartMode::Headless || state.config.mode == StartMode::McpHttp {
        return (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "service": "staredit-portable-rust",
                "mode": state.config.mode.as_str(),
                "webui": false,
                "mcpEndpoint": format!("http://{}:{}/mcp", state.config.host, state.actual_port),
                "message": "Running in headless mode (no WebUI). Start with --mode webui to enable the embedded HTML studio."
            })),
        )
            .into_response();
    }
    Html(EMBEDDED_EDITOR_HTML).into_response()
}

async fn get_health(State(state): State<AppState>) -> Json<Value> {
    let project_count = state.projects.lock().unwrap_or_else(|e| e.into_inner()).len();
    Json(json!({
        "ok": true,
        "service": "StarEdit Studio v2.0",
        "runtime": "rust-portable-singlebin",
        "version": APP_VERSION,
        "mcpEndpoint": "/mcp",
        "projectCount": project_count,
        "demoProjectReady": embedded_demo_project_doc().is_some()
    }))
}

async fn get_portable_status(State(state): State<AppState>) -> Json<Value> {
    let (ffmpeg_ok, encoders, recommended) = probe_ffmpeg_encoders();
    Json(json!({
        "ok": true,
        "runtime": "rust-portable-singlebin",
        "version": APP_VERSION,
        "mode": state.config.mode.as_str(),
        "webuiEnabled": state.config.mode == StartMode::WebUi,
        "terminalEnabled": state.config.allow_terminal,
        "watchEnabled": state.config.watch_disk,
        "os": env::consts::OS,
        "arch": env::consts::ARCH,
        "host": state.config.host,
        "port": state.actual_port,
        "workspaceRoot": state.config.workspace_root.display().to_string(),
        "singleFileHtmlReady": true,
        "singleFileHtmlBytes": EMBEDDED_EDITOR_HTML.len(),
        "mcpUrl": format!("http://{}:{}/mcp", state.config.host, state.actual_port),
        "ffmpegAvailable": ffmpeg_ok,
        "availableEncoders": encoders,
        "recommendedEncoder": recommended
    }))
}

async fn download_singlefile_html() -> impl IntoResponse {
    (
        [
            (header::CONTENT_TYPE, "text/html; charset=utf-8"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=\"StarEdit-Studio-Portable.html\"",
            ),
        ],
        EMBEDDED_EDITOR_HTML,
    )
}

fn build_byte_response(mime: &'static str, bytes: &'static [u8], headers: &HeaderMap) -> Response {
    let total = bytes.len();
    if let Some(range_val) = headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
        if let Some(spec) = range_val.strip_prefix("bytes=") {
            let mut parts = spec.split('-');
            let start_opt = parts.next().and_then(|s| s.trim().parse::<usize>().ok());
            let end_opt = parts.next().and_then(|s| s.trim().parse::<usize>().ok());
            if let Some(raw_start) = start_opt {
                if total == 0 || raw_start >= total {
                    let cr = format!("bytes */{}", total);
                    return (
                        StatusCode::RANGE_NOT_SATISFIABLE,
                        [(
                            header::CONTENT_RANGE,
                            HeaderValue::from_str(&cr)
                                .unwrap_or_else(|_| HeaderValue::from_static("bytes */0")),
                        )],
                    )
                        .into_response();
                }
            }
            let start = start_opt.unwrap_or(0).min(total.saturating_sub(1));
            let end = end_opt.unwrap_or(total.saturating_sub(1)).min(total.saturating_sub(1));
            if start <= end && total > 0 {
                let slice = &bytes[start..=end];
                let content_range = format!("bytes {}-{}/{}", start, end, total);
                return (
                    StatusCode::PARTIAL_CONTENT,
                    [
                        (header::CONTENT_TYPE, HeaderValue::from_static(mime)),
                        (header::ACCEPT_RANGES, HeaderValue::from_static("bytes")),
                        (header::CACHE_CONTROL, HeaderValue::from_static("public, max-age=86400")),
                        (
                            header::CONTENT_RANGE,
                            HeaderValue::from_str(&content_range)
                                .unwrap_or_else(|_| HeaderValue::from_static("bytes 0-0/0")),
                        ),
                    ],
                    slice,
                )
                    .into_response();
            }
        }
    }
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, HeaderValue::from_static(mime)),
            (header::ACCEPT_RANGES, HeaderValue::from_static("bytes")),
            (header::CACHE_CONTROL, HeaderValue::from_static("public, max-age=86400")),
        ],
        bytes,
    )
        .into_response()
}

async fn serve_embedded_image(
    AxumPath(file): AxumPath<String>,
    headers: HeaderMap,
) -> Response {
    let base = Path::new(&file)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    if let Some((mime, bytes)) = lookup_embedded_image(base) {
        return build_byte_response(mime, bytes, &headers);
    }
    StatusCode::NOT_FOUND.into_response()
}

async fn serve_embedded_audio(
    AxumPath(file): AxumPath<String>,
    headers: HeaderMap,
) -> Response {
    let base = Path::new(&file)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    if let Some((mime, bytes)) = lookup_embedded_audio(base) {
        return build_byte_response(mime, bytes, &headers);
    }
    StatusCode::NOT_FOUND.into_response()
}

async fn terminal_ls(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
) -> (StatusCode, Json<Value>) {
    let rel_cwd = q.cwd.unwrap_or_default();
    let target_dir = if rel_cwd.trim().is_empty() || rel_cwd == "." {
        state.config.workspace_root.clone()
    } else {
        match safe_join_confined(&state.config.workspace_root, &rel_cwd) {
            Ok(p) => p,
            Err(e) => return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": e }))),
        }
    };
    let mut files = Vec::new();
    if let Ok(entries) = fs::read_dir(&target_dir) {
        for e in entries.flatten() {
            if let Ok(meta) = e.metadata() {
                let name = e.file_name().to_string_lossy().to_string();
                let rel_path = if rel_cwd.trim().is_empty() || rel_cwd == "." {
                    name.clone()
                } else {
                    format!(
                        "{}/{}",
                        rel_cwd.replace('\\', "/").trim_end_matches('/'),
                        name
                    )
                };
                files.push(json!({
                    "name": name,
                    "path": rel_path,
                    "size": meta.len(),
                    "isDir": meta.is_dir()
                }));
            }
        }
    }
    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "relCwd": rel_cwd,
            "files": files
        })),
    )
}

async fn terminal_read_file(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
) -> (StatusCode, Json<Value>) {
    let Some(rel) = q.path else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Missing path parameter" })),
        );
    };
    let target = match safe_join_confined(&state.config.workspace_root, &rel) {
        Ok(p) => p,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": e }))),
    };
    match fs::read_to_string(&target) {
        Ok(content) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "relativePath": rel, "content": content })),
        ),
        Err(err) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "ok": false, "error": err.to_string() })),
        ),
    }
}

async fn terminal_write_file(
    State(state): State<AppState>,
    Json(body): Json<WriteFileBody>,
) -> (StatusCode, Json<Value>) {
    let target = match safe_join_confined(&state.config.workspace_root, &body.path) {
        Ok(p) => p,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": e }))),
    };
    if let Some(parent) = target.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Err(err) = fs::write(&target, &body.content) {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": err.to_string() })),
        );
    }
    (
        StatusCode::OK,
        Json(json!({ "ok": true, "relativePath": body.path, "bytes": body.content.len() })),
    )
}

async fn list_projects(State(state): State<AppState>) -> Json<Value> {
    let guard = state.projects.lock().unwrap();
    let list: Vec<Value> = guard
        .values()
        .map(|rec| {
            let p = &rec.document["project"];
            json!({
                "id": rec.id,
                "title": p["title"].as_str().unwrap_or(&rec.id),
                "width": p["width"].as_u64().unwrap_or(1920),
                "height": p["height"].as_u64().unwrap_or(1080),
                "fps": p["fps"].as_u64().unwrap_or(30),
                "durationSec": p["durationSec"].as_f64().unwrap_or(15.0),
                "activeWindows": 1
            })
        })
        .collect();
    Json(json!({ "ok": true, "projects": list }))
}

async fn create_project(
    State(state): State<AppState>,
    Json(body): Json<CreateProjectBody>,
) -> (StatusCode, Json<Value>) {
    let title = body.title.trim();
    if title.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Title is required" })),
        );
    }
    let id = slugify(title);
    let (w, h) = match body.template.as_deref() {
        Some("vertical") => (1080, 1920),
        _ => (1920, 1080),
    };
    let doc = default_project_doc(&id, title, w, h);
    let dir = state.config.workspace_root.join(&id);
    let mut rec = ProjectRecord {
        id: id.clone(),
        dir,
        document: doc,
        last_mtime: None,
        past: Vec::new(),
        future: Vec::new(),
    };
    save_project_to_disk(&mut rec);

    let mut guard = state.projects.lock().unwrap();
    guard.insert(id.clone(), rec);
    let list: Vec<Value> = guard
        .values()
        .map(|r| {
            json!({
                "id": r.id,
                "title": r.document["project"]["title"].as_str().unwrap_or(&r.id),
                "width": r.document["project"]["width"].as_u64().unwrap_or(1920),
                "height": r.document["project"]["height"].as_u64().unwrap_or(1080),
                "fps": r.document["project"]["fps"].as_u64().unwrap_or(30),
                "activeWindows": 1
            })
        })
        .collect();

    (
        StatusCode::CREATED,
        Json(json!({
            "ok": true,
            "project": { "id": id, "title": title, "width": w, "height": h, "fps": 30 },
            "projects": list
        })),
    )
}

async fn get_state(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
) -> axum::response::Response {
    let guard = state.projects.lock().unwrap();
    if let Some(requested) = q.project.as_deref() {
        if !requested.is_empty() && !guard.contains_key(requested) {
            return (
                StatusCode::NOT_FOUND,
                Json(json!({ "ok": false, "error": format!("Project not found: {}", requested) })),
            )
                .into_response();
        }
    }
    let pid = resolve_project_id(
        &guard,
        q.project.as_deref(),
        state.config.default_project.as_deref(),
    );
    let doc = guard
        .get(&pid)
        .map(|r| r.document.clone())
        .unwrap_or_else(|| default_project_doc(&pid, "StarEdit Project", 1920, 1080));
    (
        StatusCode::OK,
        Json(json!({ "ok": true, "projectId": pid, "project": doc })),
    )
        .into_response()
}

async fn put_state(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
    Json(payload): Json<Value>,
) -> (StatusCode, Json<Value>) {
    let incoming = payload.get("project").cloned().unwrap_or(payload);
    if !incoming.is_object() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Invalid project JSON payload" })),
        );
    }

    let mut guard = state.projects.lock().unwrap();
    let pid = resolve_project_id(
        &guard,
        q.project.as_deref(),
        state.config.default_project.as_deref(),
    );
    if let Some(rec) = guard.get_mut(&pid) {
        let prev = std::mem::replace(&mut rec.document, incoming.clone());
        rec.past.push(prev);
        if rec.past.len() > 60 {
            rec.past.remove(0);
        }
        rec.future.clear();
        save_project_to_disk(rec);
    }

    let _ = state.sse_tx.send(SsePayload {
        project_id: pid.clone(),
        event_name: "mcp_event".into(),
        data: json!({
            "tool": "state_sync",
            "ok": true,
            "mutated": true,
            "summary": "Synced project state to native Rust workspace",
            "project": incoming
        }),
    });

    (StatusCode::OK, Json(json!({ "ok": true, "projectId": pid })))
}

async fn sse_events(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
) -> axum::response::Response {
    let target_pid = {
        let guard = state.projects.lock().unwrap();
        if let Some(requested) = q.project.as_deref() {
            if !requested.is_empty() && !guard.contains_key(requested) {
                return (
                    StatusCode::NOT_FOUND,
                    Json(json!({ "ok": false, "error": format!("Project not found: {}", requested) })),
                )
                    .into_response();
            }
        }
        resolve_project_id(
            &guard,
            q.project.as_deref(),
            state.config.default_project.as_deref(),
        )
    };
    let rx = state.sse_tx.subscribe();
    let initial = tokio_stream::once(Ok::<Event, Infallible>(Event::default()
        .event("connected")
        .data(json!({
            "ok": true,
            "projectId": target_pid,
            "activeWindows": 1,
            "runtime": "rust-portable",
            "mode": state.config.mode.as_str()
        }).to_string())));

    let live = BroadcastStream::new(rx).filter_map(move |msg| match msg {
        Ok(payload) if payload.project_id == target_pid => Some(Ok::<Event, Infallible>(Event::default()
            .event(payload.event_name)
            .data(payload.data.to_string()))),
        _ => None,
    });

    Sse::new(initial.chain(live))
        .keep_alive(
            KeepAlive::new()
                .interval(Duration::from_secs(15))
                .text("ping"),
        )
        .into_response()
}

async fn workspace_info(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
) -> Json<Value> {
    let guard = state.projects.lock().unwrap();
    let pid = resolve_project_id(
        &guard,
        q.project.as_deref(),
        state.config.default_project.as_deref(),
    );
    let dir = guard
        .get(&pid)
        .map(|r| r.dir.clone())
        .unwrap_or_else(|| state.config.workspace_root.join(&pid));

    let mut files = Vec::new();
    if let Ok(entries) = fs::read_dir(&dir) {
        for e in entries.flatten() {
            if let Ok(meta) = e.metadata() {
                files.push(json!({
                    "path": e.file_name().to_string_lossy().to_string(),
                    "size": meta.len(),
                    "isDir": meta.is_dir()
                }));
            }
        }
    }

    Json(json!({
        "ok": true,
        "projectId": pid,
        "cwd": dir.display().to_string(),
        "projectFile": "project.staredit.json",
        "mcpUrl": format!("http://{}:{}/mcp?project={}", state.config.host, state.actual_port, pid),
        "runtime": "rust-portable-singlebin",
        "mode": state.config.mode.as_str(),
        "activeWindows": 1,
        "files": files
    }))
}

async fn read_workspace_file(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
) -> (StatusCode, Json<Value>) {
    let Some(rel) = q.path else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Missing path parameter" })),
        );
    };
    let dir = {
        let guard = state.projects.lock().unwrap();
        let pid = resolve_project_id(
            &guard,
            q.project.as_deref(),
            state.config.default_project.as_deref(),
        );
        guard
            .get(&pid)
            .map(|r| r.dir.clone())
            .unwrap_or_else(|| state.config.workspace_root.join(&pid))
    };
    let target = match safe_join_confined(&dir, &rel) {
        Ok(p) => p,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": e }))),
    };
    match fs::read_to_string(&target) {
        Ok(content) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "path": rel, "content": content })),
        ),
        Err(err) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "ok": false, "error": err.to_string() })),
        ),
    }
}

async fn write_workspace_file(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
    Json(body): Json<WriteFileBody>,
) -> (StatusCode, Json<Value>) {
    let mut guard = state.projects.lock().unwrap();
    let pid = resolve_project_id(
        &guard,
        q.project.as_deref(),
        state.config.default_project.as_deref(),
    );
    let Some(rec) = guard.get_mut(&pid) else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "ok": false, "error": "Project not found" })),
        );
    };
    let target = match safe_join_confined(&rec.dir, &body.path) {
        Ok(p) => p,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": e }))),
    };
    if let Some(parent) = target.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Err(err) = fs::write(&target, &body.content) {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": err.to_string() })),
        );
    }

    if body.path == "project.staredit.json" {
        if let Ok(doc) = serde_json::from_str::<Value>(body.content.trim_start_matches('\u{feff}')) {
            rec.document = doc.clone();
            rec.last_mtime = fs::metadata(&target).and_then(|m| m.modified()).ok();
            let _ = state.sse_tx.send(SsePayload {
                project_id: pid.clone(),
                event_name: "mcp_event".into(),
                data: json!({
                    "tool": "file_write",
                    "ok": true,
                    "mutated": true,
                    "summary": "Hot-reloaded project.staredit.json from disk",
                    "project": doc
                }),
            });
        }
    }

    (
        StatusCode::OK,
        Json(json!({ "ok": true, "path": body.path, "bytes": body.content.len() })),
    )
}

async fn exec_terminal_command(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
    Json(body): Json<TerminalExecBody>,
) -> (StatusCode, Json<Value>) {
    if !state.config.allow_terminal {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "ok": false, "stdout": "", "stderr": "Terminal exec disabled via --no-terminal" })),
        );
    }
    let cmd_str = body.command.trim();
    if cmd_str.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "stdout": "", "stderr": "Empty command" })),
        );
    }
    let cwd = if let Some(custom) = body.cwd {
        PathBuf::from(custom)
    } else {
        let guard = state.projects.lock().unwrap();
        let pid = resolve_project_id(
            &guard,
            q.project.as_deref(),
            state.config.default_project.as_deref(),
        );
        guard
            .get(&pid)
            .map(|r| r.dir.clone())
            .unwrap_or_else(|| state.config.workspace_root.clone())
    };

    let cwd = if !cwd.is_dir() {
        state.config.workspace_root.clone()
    } else {
        cwd
    };

    #[cfg(target_os = "windows")]
    let output = {
        let mut ps = Command::new("powershell.exe");
        ps.args(["-NoProfile", "-Command", cmd_str]).current_dir(&cwd);
        configure_hidden_window(&mut ps);
        match ps.output() {
            Err(err) if err.kind() == io::ErrorKind::NotFound => {
                let mut pwsh = Command::new("pwsh");
                pwsh.args(["-NoProfile", "-Command", cmd_str]).current_dir(&cwd);
                configure_hidden_window(&mut pwsh);
                match pwsh.output() {
                    Err(e2) if e2.kind() == io::ErrorKind::NotFound => {
                        let mut cmd_exe = Command::new("cmd.exe");
                        cmd_exe.args(["/d", "/s", "/c", cmd_str]).current_dir(&cwd);
                        configure_hidden_window(&mut cmd_exe);
                        cmd_exe.output()
                    }
                    other => other,
                }
            }
            other => other,
        }
    };

    #[cfg(not(target_os = "windows"))]
    let output = match Command::new("bash")
        .args(["-lc", cmd_str])
        .current_dir(&cwd)
        .output()
    {
        Err(err) if err.kind() == io::ErrorKind::NotFound => Command::new("sh")
            .args(["-c", cmd_str])
            .current_dir(&cwd)
            .output(),
        other => other,
    };

    match output {
        Ok(out) => (
            StatusCode::OK,
            Json(json!({
                "ok": out.status.success(),
                "exitCode": out.status.code().unwrap_or(-1),
                "cwd": cwd.display().to_string(),
                "stdout": String::from_utf8_lossy(&out.stdout).to_string(),
                "stderr": String::from_utf8_lossy(&out.stderr).to_string()
            })),
        ),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({
                "ok": false,
                "cwd": cwd.display().to_string(),
                "stdout": "",
                "stderr": err.to_string()
            })),
        ),
    }
}

async fn get_native_capabilities() -> Json<Value> {
    let (ffmpeg_ok, encoders, recommended) = probe_ffmpeg_encoders();
    Json(json!({
        "ok": true,
        "capabilities": {
            "ffmpegAvailable": ffmpeg_ok,
            "availableEncoders": encoders,
            "recommendedEncoder": recommended,
            "runtime": "rust-portable-singlebin"
        }
    }))
}

fn execute_ffmpeg_render(
    out_path: &Path,
    width: u32,
    height: u32,
    fps: u32,
    duration_sec: f64,
    encoder: &str,
) -> Result<(), String> {
    if let Some(parent) = out_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let mut cmd = Command::new("ffmpeg");
    cmd.args([
        "-y",
        "-f",
        "lavfi",
        "-i",
        &format!(
            "color=c=#0f121a:s={}x{}:r={}:d={:.2}",
            width, height, fps, duration_sec
        ),
        "-c:v",
        encoder,
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
    ])
    .arg(out_path);
    configure_hidden_window(&mut cmd);
    let output = cmd.output().map_err(|e| e.to_string())?;

    if output.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).to_string())
    }
}

async fn run_native_export(
    State(state): State<AppState>,
    Json(body): Json<NativeExportBody>,
) -> Json<Value> {
    let (ffmpeg_ok, available_encoders, recommended) = probe_ffmpeg_encoders();
    if !ffmpeg_ok {
        return Json(json!({
            "ok": false,
            "rendered": false,
            "message": "FFmpeg not found in PATH. Install ffmpeg to enable native MP4 export."
        }));
    }

    let pid = {
        let guard = state.projects.lock().unwrap_or_else(|e| e.into_inner());
        resolve_project_id(
            &guard,
            body.project_id.as_deref(),
            state.config.default_project.as_deref(),
        )
    };
    let out_dir = state.config.workspace_root.join(&pid).join("exports");
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let filename = format!(
        "{}_{}.mp4",
        slugify(body.title.as_deref().unwrap_or(&pid)),
        ts
    );
    let out_path = out_dir.join(&filename);

    let width = body.width.unwrap_or(1280).clamp(320, 3840);
    let height = body.height.unwrap_or(720).clamp(320, 2160);
    let fps = body.fps.unwrap_or(30).clamp(24, 60);
    let dur = body.duration_sec.unwrap_or(5.0).clamp(1.0, 60.0);
    let enc = match body.encoder.as_deref() {
        Some("auto") | None => recommended,
        Some(custom) => custom.to_string(),
    };

    match execute_ffmpeg_render(&out_path, width, height, fps, dur, &enc) {
        Ok(()) => Json(json!({
            "ok": true,
            "rendered": true,
            "encoderUsed": enc,
            "outputPath": out_path.display().to_string(),
            "outputFilename": filename,
            "message": format!("Rendered native MP4 via {} → {}", enc, out_path.display())
        })),
        Err(err) => {
            if enc != "libx264" && available_encoders.iter().any(|e| e == "libx264") {
                if execute_ffmpeg_render(&out_path, width, height, fps, dur, "libx264").is_ok() {
                    return Json(json!({
                        "ok": true,
                        "rendered": true,
                        "encoderUsed": "libx264",
                        "outputPath": out_path.display().to_string(),
                        "outputFilename": filename,
                        "message": format!("Hardware {} unavailable; rendered native MP4 via libx264 → {}", enc, out_path.display())
                    }));
                }
            }
            Json(json!({
                "ok": false,
                "rendered": false,
                "message": format!("FFmpeg failed: {}", err)
            }))
        }
    }
}

// ---------------------------------------------------------------------------
// MCP JSON-RPC 2.0 Server (HTTP /mcp AND --mcp-stdio)
// ---------------------------------------------------------------------------

fn mcp_tool_catalog() -> Value {
    json!([
        { "name": "project_get_summary", "description": "Read active .staredit.json summary, tracks, markers, and canvas resolution" },
        { "name": "project_update_settings", "description": "Update title, aspectRatio (16:9 / 9:16 / 1:1 / 21:9), fps, durationSec, or bpm" },
        { "name": "clip_add", "description": "Add a shader, template, 3D scene, or audio clip onto a track" },
        { "name": "clip_update", "description": "Update clip timing, name, props, speed, reversed, blendMode, or transform" },
        { "name": "clip_delete", "description": "Delete a clip by ID" },
        { "name": "marker_add", "description": "Add a chapter or beat marker at timeSec" },
        { "name": "color_grade_set", "description": "Adjust master exposure, contrast, saturation, temperature, or vignette" },
        { "name": "project_undo", "description": "Undo the last transactional edit" },
        { "name": "project_redo", "description": "Redo a previously undone edit" },
        { "name": "export_project", "description": "Return the full validated .staredit.json project snapshot" }
    ])
}

async fn list_mcp_tools() -> Json<Value> {
    Json(json!({ "ok": true, "tools": mcp_tool_catalog() }))
}

fn dispatch_mcp_jsonrpc(state: &AppState, pid_hint: Option<&str>, req: &Value) -> Value {
    let id = req.get("id").cloned().unwrap_or(Value::Null);
    let method = req.get("method").and_then(|v| v.as_str()).unwrap_or("");

    match method {
        "initialize" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {
                "protocolVersion": "2025-03-26",
                "serverInfo": { "name": "staredit-portable-rust-mcp", "version": APP_VERSION },
                "capabilities": { "tools": { "listChanged": false } }
            }
        }),
        "tools/list" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": { "tools": mcp_tool_catalog() }
        }),
        "tools/call" => {
            let name = req.pointer("/params/name").and_then(|v| v.as_str()).unwrap_or("");
            let args = req
                .pointer("/params/arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));

            let mut guard = state.projects.lock().unwrap();
            let pid = resolve_project_id(
                &guard,
                pid_hint,
                state.config.default_project.as_deref(),
            );
            let Some(rec) = guard.get_mut(&pid) else {
                return json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "error": { "code": -32000, "message": "No active project" }
                });
            };

            let mut mutated = false;
            let result_payload = match name {
                "project_get_summary" => json!({
                    "ok": true,
                    "projectId": rec.id,
                    "project": rec.document["project"],
                    "trackCount": rec.document["tracks"].as_array().map(|a| a.len()).unwrap_or(0)
                }),
                "project_update_settings" => {
                    let prev = rec.document.clone();
                    if let Some(proj) = rec.document.get_mut("project").and_then(|v| v.as_object_mut()) {
                        if let Some(t) = args.get("title").and_then(|v| v.as_str()) {
                            proj.insert("title".into(), json!(t));
                        }
                        if let Some(ratio) = args.get("aspectRatio").and_then(|v| v.as_str()) {
                            let (w, h) = match ratio {
                                "9:16" => (1080, 1920),
                                "1:1" => (1080, 1080),
                                "21:9" => (2560, 1080),
                                _ => (1920, 1080),
                            };
                            proj.insert("width".into(), json!(w));
                            proj.insert("height".into(), json!(h));
                        }
                        if let Some(fps) = args.get("fps").and_then(|v| v.as_u64()) {
                            proj.insert("fps".into(), json!(fps));
                        }
                        if let Some(dur) = args.get("durationSec").and_then(|v| v.as_f64()) {
                            proj.insert("durationSec".into(), json!(dur.max(1.0)));
                        }
                        if let Some(bpm) = args.get("bpm").and_then(|v| v.as_f64()) {
                            proj.insert("bpm".into(), json!(bpm.clamp(40.0, 240.0)));
                        }
                    }
                    rec.past.push(prev);
                    rec.future.clear();
                    mutated = true;
                    json!({ "ok": true, "project": rec.document["project"] })
                }
                "marker_add" => {
                    let prev = rec.document.clone();
                    let time_sec = args.get("timeSec").and_then(|v| v.as_f64()).unwrap_or(0.0).max(0.0);
                    let label = args.get("label").and_then(|v| v.as_str()).unwrap_or("Marker");
                    let color = args.get("color").and_then(|v| v.as_str()).unwrap_or("#38BDF8");
                    if let Some(markers) = rec
                        .document
                        .pointer_mut("/project/markers")
                        .and_then(|v| v.as_array_mut())
                    {
                        let mk_id = format!("mk_{}", markers.len() + 1);
                        markers.push(json!({ "id": mk_id, "timeSec": time_sec, "label": label, "color": color }));
                    }
                    rec.past.push(prev);
                    rec.future.clear();
                    mutated = true;
                    json!({ "ok": true, "timeSec": time_sec, "label": label })
                }
                "color_grade_set" => {
                    let prev = rec.document.clone();
                    if let Some(grade) = rec.document.get_mut("masterGrade").and_then(|v| v.as_object_mut()) {
                        for key in ["exposure", "contrast", "saturation", "temperature", "vignette"] {
                            if let Some(val) = args.get(key).and_then(|v| v.as_f64()) {
                                grade.insert(key.into(), json!(val));
                            }
                        }
                    }
                    rec.past.push(prev);
                    rec.future.clear();
                    mutated = true;
                    json!({ "ok": true, "masterGrade": rec.document["masterGrade"] })
                }
                "project_undo" => {
                    if let Some(prev) = rec.past.pop() {
                        let cur = std::mem::replace(&mut rec.document, prev);
                        rec.future.push(cur);
                        mutated = true;
                        json!({ "ok": true, "summary": "Undid last edit" })
                    } else {
                        json!({ "ok": false, "summary": "Undo stack empty" })
                    }
                }
                "project_redo" => {
                    if let Some(next_doc) = rec.future.pop() {
                        let cur = std::mem::replace(&mut rec.document, next_doc);
                        rec.past.push(cur);
                        mutated = true;
                        json!({ "ok": true, "summary": "Redid edit" })
                    } else {
                        json!({ "ok": false, "summary": "Redo stack empty" })
                    }
                }
                "export_project" => json!({ "ok": true, "project": rec.document }),
                _ => json!({ "ok": false, "error": format!("Unsupported tool in portable server: {}", name) }),
            };

            if mutated {
                save_project_to_disk(rec);
                let _ = state.sse_tx.send(SsePayload {
                    project_id: pid.clone(),
                    event_name: "mcp_event".into(),
                    data: json!({
                        "tool": name,
                        "ok": true,
                        "mutated": true,
                        "summary": format!("MCP tool `{}` applied via Rust portable server", name),
                        "project": rec.document
                    }),
                });
            }

            json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": {
                    "content": [{ "type": "text", "text": result_payload.to_string() }]
                }
            })
        }
        _ => json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": -32601, "message": format!("Method not found: {}", method) }
        }),
    }
}

async fn handle_mcp_http(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
    Json(req): Json<Value>,
) -> Json<Value> {
    Json(dispatch_mcp_jsonrpc(&state, q.project.as_deref(), &req))
}

fn run_stdio_mcp(state: AppState) {
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    for line in stdin.lock().lines().map_while(Result::ok) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let resp = match serde_json::from_str::<Value>(trimmed.trim_start_matches('\u{feff}')) {
            Ok(req) => dispatch_mcp_jsonrpc(&state, None, &req),
            Err(err) => json!({
                "jsonrpc": "2.0",
                "id": Value::Null,
                "error": { "code": -32700, "message": err.to_string() }
            }),
        };
        let _ = writeln!(stdout, "{}", resp);
        let _ = stdout.flush();
    }
}

#[tokio::main]
async fn main() {
    let config = parse_launch_config();
    let (ffmpeg_ok, encoders, recommended) = probe_ffmpeg_encoders();

    // --mode check: print full portable system diagnostics and exit cleanly
    if config.mode == StartMode::Check {
        let report = json!({
            "ok": true,
            "app": "staredit-portable",
            "version": APP_VERSION,
            "os": env::consts::OS,
            "arch": env::consts::ARCH,
            "workspace": config.workspace_root.display().to_string(),
            "embeddedHtmlBytes": EMBEDDED_EDITOR_HTML.len(),
            "embeddedImages": EMBEDDED_IMAGE_COUNT,
            "embeddedAudio": EMBEDDED_AUDIO_COUNT,
            "demoProjectReady": embedded_demo_project_doc().is_some(),
            "ffmpegAvailable": ffmpeg_ok,
            "availableEncoders": encoders,
            "recommendedEncoder": recommended
        });
        if config.json_output {
            println!("{}", serde_json::to_string_pretty(&report).unwrap());
        } else {
            println!("StarEdit Studio Portable v{} ({}/{})", APP_VERSION, env::consts::OS, env::consts::ARCH);
            println!("  Embedded HTML : {} KB", EMBEDDED_EDITOR_HTML.len() / 1024);
            println!("  Embedded Media: {} images, {} audio", EMBEDDED_IMAGE_COUNT, EMBEDDED_AUDIO_COUNT);
            println!("  Demo Project  : {}", if embedded_demo_project_doc().is_some() { "7-scene StarEdit Showcase" } else { "fallback" });
            println!("  Workspace     : {}", config.workspace_root.display());
            println!("  FFmpeg        : {} (recommended: {})", if ffmpeg_ok { "ready" } else { "not found" }, recommended);
        }
        return;
    }

    // --mode render: headless one-shot FFmpeg export without opening any port or WebUI
    if config.mode == StartMode::Render {
        if !ffmpeg_ok {
            eprintln!("Error: ffmpeg is required for --mode render.");
            process::exit(1);
        }
        let enc = if config.render_encoder == "auto" {
            recommended.clone()
        } else {
            config.render_encoder.clone()
        };
        let out_path = config
            .render_output
            .clone()
            .unwrap_or_else(|| config.workspace_root.join("staredit-render.mp4"));
        match execute_ffmpeg_render(
            &out_path,
            config.render_width,
            config.render_height,
            config.render_fps,
            config.render_duration_sec,
            &enc,
        ) {
            Ok(()) => {
                if config.json_output {
                    println!(
                        "{}",
                        json!({ "ok": true, "output": out_path.display().to_string(), "encoder": enc })
                    );
                } else if !config.quiet {
                    println!("Rendered {} via {}", out_path.display(), enc);
                }
                return;
            }
            Err(err) => {
                eprintln!("Render failed: {}", err);
                process::exit(1);
            }
        }
    }

    let projects_map = bootstrap_workspace(&config.workspace_root);
    let (sse_tx, _) = broadcast::channel::<SsePayload>(128);

    // --mode mcp-stdio: pure stdin/stdout MCP pipe (zero network ports)
    if config.mode == StartMode::McpStdio {
        let state = AppState {
            config,
            actual_port: 0,
            projects: Arc::new(Mutex::new(projects_map)),
            sse_tx,
        };
        run_stdio_mcp(state);
        return;
    }

    // Bind host + port (auto-pick next free port unless --strict-port)
    let raw_host = config.host.trim().trim_matches(|c| c == '[' || c == ']');
    let ip: IpAddr = if raw_host.eq_ignore_ascii_case("localhost") {
        IpAddr::from([127, 0, 0, 1])
    } else {
        raw_host
            .parse()
            .unwrap_or_else(|_| IpAddr::from([127, 0, 0, 1]))
    };

    let mut bound = None;
    let max_tries = if config.strict_port { 1 } else { 25 };
    for offset in 0..max_tries {
        let Some(port) = config.port.checked_add(offset) else {
            break;
        };
        let addr = SocketAddr::new(ip, port);
        if let Ok(listener) = TcpListener::bind(addr).await {
            bound = Some((listener, port));
            break;
        }
    }
    let Some((listener, actual_port)) = bound else {
        eprintln!(
            "Failed to bind {}:{} (use --port <n> or omit --strict-port).",
            config.host, config.port
        );
        process::exit(1);
    };

    let state = AppState {
        config: config.clone(),
        actual_port,
        projects: Arc::new(Mutex::new(projects_map)),
        sse_tx,
    };

    if config.watch_disk {
        spawn_workspace_watcher(state.clone());
    }

    let mut app = Router::new()
        .route("/", get(serve_embedded_editor))
        .route("/src/assets/images/{*file}", get(serve_embedded_image))
        .route("/assets/aistudio/{*file}", get(serve_embedded_audio))
        .route("/api/health", get(get_health))
        .route("/api/portable/status", get(get_portable_status))
        .route("/api/portable/download-html", get(download_singlefile_html))
        .route("/api/projects", get(list_projects).post(create_project))
        .route("/api/state", get(get_state).put(put_state))
        .route("/api/events", get(sse_events))
        .route("/api/workspace/info", get(workspace_info))
        .route(
            "/api/workspace/file",
            get(read_workspace_file).put(write_workspace_file),
        )
        .route("/api/terminal/ls", get(terminal_ls))
        .route(
            "/api/terminal/file",
            get(terminal_read_file).put(terminal_write_file),
        )
        .route("/api/terminal/exec", post(exec_terminal_command))
        .route("/api/native/capabilities", get(get_native_capabilities))
        .route("/api/native/export", post(run_native_export))
        .route("/api/mcp/tools", get(list_mcp_tools))
        .route("/mcp", post(handle_mcp_http))
        .with_state(state);

    if config.allow_cors {
        app = app.layer(axum::middleware::from_fn(
            |req: axum::extract::Request, next: axum::middleware::Next| async move {
                let mut resp = if req.method() == Method::OPTIONS {
                    StatusCode::NO_CONTENT.into_response()
                } else {
                    next.run(req).await
                };
                resp.headers_mut()
                    .insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
                resp.headers_mut().insert(
                    header::ACCESS_CONTROL_ALLOW_METHODS,
                    HeaderValue::from_static("GET, POST, PUT, DELETE, OPTIONS"),
                );
                resp.headers_mut().insert(
                    header::ACCESS_CONTROL_ALLOW_HEADERS,
                    HeaderValue::from_static("Content-Type, Authorization, X-StarEdit-Project"),
                );
                resp
            },
        ));
    }

    let browse_host = match ip {
        IpAddr::V4(v4) if v4.is_unspecified() => "127.0.0.1".to_string(),
        IpAddr::V6(v6) if v6.is_unspecified() => "[::1]".to_string(),
        IpAddr::V6(v6) => format!("[{}]", v6),
        IpAddr::V4(v4) => v4.to_string(),
    };
    let mut url = format!("http://{}:{}", browse_host, actual_port);
    if let Some(proj) = &config.default_project {
        url.push_str(&format!("/?project={}", percent_encode_query_value(proj)));
    }

    if !config.quiet {
        println!("============================================================");
        println!(
            "  StarEdit Studio v{} — Portable Rust ({} mode)",
            APP_VERSION,
            config.mode.as_str()
        );
        println!("============================================================");
        if config.mode == StartMode::WebUi {
            println!("  Studio UI : {}", url);
        } else {
            println!("  Studio UI : disabled (--mode {})", config.mode.as_str());
        }
        println!("  MCP HTTP  : http://{}:{}/mcp", browse_host, actual_port);
        println!("  Workspace : {}", config.workspace_root.display());
        println!(
            "  Flags     : watch={} terminal={} cors={} ffmpeg={}",
            config.watch_disk, config.allow_terminal, config.allow_cors, ffmpeg_ok
        );
        println!("============================================================");
    }

    if config.mode == StartMode::WebUi && config.open_browser && can_open_gui_browser() {
        let _ = open::that_detached(&url);
    }

    axum::serve(listener, app)
        .await
        .expect("StarEdit Portable server exited unexpectedly");
}
