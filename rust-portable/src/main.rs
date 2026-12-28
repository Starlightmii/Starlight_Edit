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

mod gpu_engine;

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
    render_codec: String,
    render_motion_blur_samples: u32,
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
  --encoder <ENC>      auto | h264_nvenc | hevc_nvenc | h264_vaapi | h264_amf | h264_videotoolbox | libx264
  --codec <CODEC>      h264 (default) | hevc10 (10-bit hevc_nvenc Main10 w/ fallback)
  --motion-blur-samples <N>  180° shutter linear sub-frames (1 default, 8 cinema)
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
        render_codec: "h264".to_string(),
        render_motion_blur_samples: 1,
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
            "--codec" if i + 1 < args.len() => {
                cfg.render_codec = args[i + 1].to_ascii_lowercase();
                i += 2;
            }
            "--motion-blur-samples" if i + 1 < args.len() => {
                cfg.render_motion_blur_samples = args[i + 1].parse::<u32>().unwrap_or(1).clamp(1, 16);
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
    gpu: Arc<gpu_engine::WgpuEngine>,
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
    codec: Option<String>,
    #[serde(rename = "motionBlurSamples")]
    motion_blur_samples: Option<u32>,
    title: Option<String>,
}

fn template_dimensions(template: Option<&str>) -> (u32, u32) {
    match template.map(|s| s.to_ascii_lowercase()).as_deref() {
        Some("vertical") => (1080, 1920),
        Some("square") => (1080, 1080),
        Some("cinema") => (2560, 1080),
        _ => (1920, 1080),
    }
}

fn generate_beat_markers(bpm: f64, duration_sec: f64) -> Vec<f64> {
    let step = 60.0 / bpm.clamp(40.0, 240.0);
    let mut beats = Vec::new();
    let mut t = 0.0;
    while t <= duration_sec + 1e-6 && beats.len() < 256 {
        beats.push((t * 10000.0).round() / 10000.0);
        t += step;
    }
    beats
}

fn build_project_doc(
    id: &str,
    title: &str,
    width: u32,
    height: u32,
    fps: u32,
    bpm: f64,
    duration_sec: f64,
) -> Value {
    let fps = fps.clamp(24, 120);
    let bpm = bpm.clamp(40.0, 240.0);
    let dur = duration_sec.clamp(0.5, 3600.0);
    let hero_dur = dur.min(6.0);
    let beats = generate_beat_markers(bpm, dur);
    json!({
        "schemaVersion": "2.0.0",
        "project": {
            "id": id,
            "title": title,
            "width": width,
            "height": height,
            "fps": fps,
            "durationSec": dur,
            "bpm": bpm,
            "beatMarkersSec": beats,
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
                        "durationSec": dur,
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
                        "durationSec": hero_dur,
                        "templateId": "kinetic_headline_slam",
                        "props": {
                            "eyebrow": "STAREDIT PORTABLE · RUST ENGINE",
                            "line1": "DOUBLE CLICK.",
                            "line2": "START EDITING.",
                            "slamTimeSec": (hero_dur * 0.27).min(1.6),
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
            "truePeakDb": -1.5,
            "sidechainDuckBgmFromDialogue": {
                "enabled": true,
                "duckDb": -8,
                "attackMs": 25,
                "releaseMs": 280
            },
            "eq": {
                "enabled": true,
                "lowDb": 0,
                "lowMidDb": 0,
                "presenceDb": 0,
                "airDb": 0
            }
        },
        "masterGrade": {
            "lutAssetId": null,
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

fn default_project_doc(id: &str, title: &str, width: u32, height: u32) -> Value {
    build_project_doc(id, title, width, height, 30, 120.0, 15.0)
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

fn find_in_path(bin: &str) -> Option<PathBuf> {
    let path_var = env::var_os("PATH")?;
    for dir in env::split_paths(&path_var) {
        let candidate = dir.join(bin);
        if candidate.is_file() {
            return Some(candidate);
        }
        #[cfg(target_os = "windows")]
        {
            let exe = dir.join(format!("{}.exe", bin));
            if exe.is_file() {
                return Some(exe);
            }
        }
    }
    None
}

fn apply_linux_nvidia_prime_env(cmd: &mut Command) {
    #[cfg(target_os = "linux")]
    {
        const NVIDIA_EGL_VENDOR: &str = "/usr/share/glvnd/egl_vendor.d/10_nvidia.json";
        if Path::new(NVIDIA_EGL_VENDOR).is_file() {
            cmd.env("__EGL_VENDOR_LIBRARY_FILENAMES", NVIDIA_EGL_VENDOR)
                .env("__NV_PRIME_RENDER_OFFLOAD", "1")
                .env("__GLX_VENDOR_LIBRARY_NAME", "nvidia");
        }
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = cmd;
    }
}

/// Launches the Studio UI in the fastest GPU-accelerated Chromium-class browser as an app window,
/// ensuring hardware WebGL2/WebGPU works at 60-120fps instead of falling back to slow software paths.
fn open_in_best_browser(url: &str) -> String {
    let candidates = [
        "google-chrome",
        "google-chrome-stable",
        "chromium",
        "chromium-browser",
        "brave-browser",
        "brave",
        "microsoft-edge",
        "microsoft-edge-stable",
        "vivaldi",
    ];
    for bin in candidates {
        if let Some(path) = find_in_path(bin) {
            let mut cmd = Command::new(&path);
            cmd.args([
                &format!("--app={}", url),
                "--ignore-gpu-blocklist",
                "--enable-webgl",
                "--enable-gpu-rasterization",
                "--enable-unsafe-webgpu",
                "--disable-background-timer-throttling",
                "--window-size=1600,960",
            ]);
            apply_linux_nvidia_prime_env(&mut cmd);
            configure_hidden_window(&mut cmd);
            if cmd.spawn().is_ok() {
                return path.display().to_string();
            }
        }
    }
    // Check common Windows install locations when not in PATH
    #[cfg(target_os = "windows")]
    {
        let win_paths = [
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",
        ];
        for p in win_paths {
            let path = PathBuf::from(p);
            if path.is_file() {
                let mut cmd = Command::new(&path);
                cmd.args([
                    &format!("--app={}", url),
                    "--ignore-gpu-blocklist",
                    "--enable-webgl",
                    "--enable-gpu-rasterization",
                    "--enable-unsafe-webgpu",
                ]);
                configure_hidden_window(&mut cmd);
                if cmd.spawn().is_ok() {
                    return p.to_string();
                }
            }
        }
    }
    let _ = open::that_detached(url);
    "system-default".to_string()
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
        "demoProjectReady": embedded_demo_project_doc().is_some(),
        "gpu": state.gpu.capabilities
    }))
}

fn detect_available_browsers() -> Vec<String> {
    let candidates = [
        "google-chrome",
        "google-chrome-stable",
        "chromium",
        "chromium-browser",
        "brave-browser",
        "brave",
        "microsoft-edge",
        "microsoft-edge-stable",
        "vivaldi",
    ];
    let mut found = Vec::new();
    for bin in candidates {
        if find_in_path(bin).is_some() {
            found.push(bin.to_string());
        }
    }
    found
}

async fn get_gpu_status(State(state): State<AppState>) -> Json<Value> {
    Json(json!({
        "ok": true,
        "gpu": state.gpu.capabilities,
        "cachedCustomPipelines": state.gpu.cached_custom_pipeline_count(),
        "availableBrowsers": detect_available_browsers()
    }))
}

#[derive(Deserialize)]
struct RenderWgslBody {
    source: String,
    width: Option<u32>,
    height: Option<u32>,
    #[serde(rename = "timeSec")]
    time_sec: Option<f32>,
    bpm: Option<f32>,
    exposure: Option<f32>,
    contrast: Option<f32>,
    saturation: Option<f32>,
    vignette: Option<f32>,
}

async fn post_render_wgsl(
    State(state): State<AppState>,
    Json(body): Json<RenderWgslBody>,
) -> Response {
    let w = body.width.unwrap_or(640).clamp(64, 1920);
    let h = body.height.unwrap_or(360).clamp(64, 1080);
    let t = body.time_sec.unwrap_or(0.0);
    let bpm = body.bpm.unwrap_or(120.0);
    match state.gpu.render_custom_wgsl_rgba(
        &body.source,
        w,
        h,
        t,
        bpm,
        body.exposure.unwrap_or(0.0),
        body.contrast.unwrap_or(1.0),
        body.saturation.unwrap_or(1.0),
        body.vignette.unwrap_or(0.0),
    ) {
        Ok((rgba, ms)) => (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, HeaderValue::from_static("application/octet-stream")),
                (header::CACHE_CONTROL, HeaderValue::from_static("no-store")),
                (
                    header::HeaderName::from_static("x-render-ms"),
                    HeaderValue::from_str(&format!("{:.2}", ms))
                        .unwrap_or_else(|_| HeaderValue::from_static("0")),
                ),
            ],
            rgba,
        )
            .into_response(),
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": e })),
        )
            .into_response(),
    }
}

#[derive(Deserialize)]
struct ValidateWgslBody {
    source: String,
}

async fn post_validate_wgsl(Json(body): Json<ValidateWgslBody>) -> Json<Value> {
    let res = gpu_engine::validate_wgsl_source(&body.source);
    Json(json!(res))
}

#[derive(Deserialize)]
struct GpuFrameQuery {
    width: Option<u32>,
    height: Option<u32>,
    #[serde(rename = "timeSec")]
    time_sec: Option<f32>,
    bpm: Option<f32>,
}

async fn get_gpu_frame(
    State(state): State<AppState>,
    Query(q): Query<GpuFrameQuery>,
) -> Response {
    let w = q.width.unwrap_or(640).clamp(64, 1920);
    let h = q.height.unwrap_or(360).clamp(64, 1080);
    let t = q.time_sec.unwrap_or(0.0);
    let bpm = q.bpm.unwrap_or(120.0);
    match state.gpu.render_probe_frame_rgba(w, h, t, bpm, 0.0, 1.04, 1.06, 0.16) {
        Ok(rgba) => (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, "application/octet-stream"),
                (header::CACHE_CONTROL, "no-store"),
            ],
            rgba,
        )
            .into_response(),
        Err(e) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "ok": false, "error": e })),
        )
            .into_response(),
    }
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
        "recommendedEncoder": recommended,
        "gpu": state.gpu.capabilities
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

fn mime_for_asset_path(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("mp3") => "audio/mpeg",
        Some("wav") => "audio/wav",
        Some("m4a") | Some("aac") => "audio/mp4",
        Some("ogg") | Some("opus") => "audio/ogg",
        Some("flac") => "audio/flac",
        Some("mp4") | Some("m4v") => "video/mp4",
        Some("webm") => "video/webm",
        Some("mov") => "video/quicktime",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("gif") => "image/gif",
        Some("glb") => "model/gltf-binary",
        Some("gltf") => "model/gltf+json",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("ttf") => "font/ttf",
        Some("cube") | Some("json") | Some("txt") | Some("srt") | Some("vtt") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn build_owned_byte_response(mime: &'static str, bytes: Vec<u8>, headers: &HeaderMap) -> Response {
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
                let slice = bytes[start..=end].to_vec();
                let content_range = format!("bytes {}-{}/{}", start, end, total);
                return (
                    StatusCode::PARTIAL_CONTENT,
                    [
                        (header::CONTENT_TYPE, HeaderValue::from_static(mime)),
                        (header::ACCEPT_RANGES, HeaderValue::from_static("bytes")),
                        (header::CACHE_CONTROL, HeaderValue::from_static("public, max-age=3600")),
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
            (header::CACHE_CONTROL, HeaderValue::from_static("public, max-age=3600")),
        ],
        bytes,
    )
        .into_response()
}

async fn serve_project_asset(
    State(state): State<AppState>,
    AxumPath((project_id, rel_file)): AxumPath<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let dir = {
        let guard = state.projects.lock().unwrap_or_else(|e| e.into_inner());
        guard
            .get(&project_id)
            .map(|r| r.dir.clone())
            .unwrap_or_else(|| state.config.workspace_root.join(&project_id))
    };
    let clean_rel = rel_file.replace('\\', "/").trim_start_matches('/').to_string();
    let target = match safe_join_confined(&dir, &clean_rel) {
        Ok(p) => p,
        Err(_) => return StatusCode::BAD_REQUEST.into_response(),
    };
    if !target.is_file() {
        return StatusCode::NOT_FOUND.into_response();
    }
    match fs::read(&target) {
        Ok(bytes) => build_owned_byte_response(mime_for_asset_path(&target), bytes, &headers),
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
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
    let (w, h) = template_dimensions(body.template.as_deref());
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

async fn get_native_capabilities(State(state): State<AppState>) -> Json<Value> {
    let (ffmpeg_ok, encoders, recommended) = probe_ffmpeg_encoders();
    Json(json!({
        "ok": true,
        "capabilities": {
            "ffmpegAvailable": ffmpeg_ok,
            "availableEncoders": encoders,
            "recommendedEncoder": recommended,
            "runtime": "rust-portable-singlebin",
            "gpu": state.gpu.capabilities
        }
    }))
}

struct RenderParams {
    audio_path: Option<PathBuf>,
    bpm: f32,
    exposure: f32,
    contrast: f32,
    saturation: f32,
    vignette: f32,
    motion_blur_samples: u32,
}

impl Default for RenderParams {
    fn default() -> Self {
        Self {
            audio_path: None,
            bpm: 120.0,
            exposure: 0.0,
            contrast: 1.04,
            saturation: 1.06,
            vignette: 0.16,
            motion_blur_samples: 1,
        }
    }
}

fn find_project_audio_path(rec: &ProjectRecord) -> Option<PathBuf> {
    let assets = rec.document["assets"].as_array()?;
    let base_canon = fs::canonicalize(&rec.dir).ok()?;
    for asset in assets {
        if asset.get("disabled").and_then(|v| v.as_bool()) == Some(true) {
            continue;
        }
        if asset.get("type").and_then(|v| v.as_str()) != Some("audio") {
            continue;
        }
        let Some(raw_path) = asset.get("path").and_then(|v| v.as_str()).map(|s| s.trim()) else {
            continue;
        };
        if raw_path.is_empty() || raw_path.contains("://") {
            continue;
        }
        let normalized = raw_path.replace('\\', "/");
        let Ok(candidate) = safe_join_confined(&rec.dir, &normalized) else {
            continue;
        };
        if !candidate.is_file() {
            continue;
        }
        if let Ok(canon) = fs::canonicalize(&candidate) {
            if canon.starts_with(&base_canon) {
                return Some(candidate);
            }
        }
    }
    None
}

fn extract_render_params(rec: &ProjectRecord, motion_blur_samples: u32) -> RenderParams {
    let doc = &rec.document;
    let grade = doc.get("masterGrade");
    RenderParams {
        audio_path: find_project_audio_path(rec),
        bpm: doc
            .pointer("/project/bpm")
            .and_then(|v| v.as_f64())
            .map(|v| (v as f32).clamp(40.0, 240.0))
            .unwrap_or(120.0),
        exposure: grade
            .and_then(|g| g.get("exposure"))
            .and_then(|v| v.as_f64())
            .map(|v| v as f32)
            .unwrap_or(0.0),
        contrast: grade
            .and_then(|g| g.get("contrast"))
            .and_then(|v| v.as_f64())
            .map(|v| v as f32)
            .unwrap_or(1.04),
        saturation: grade
            .and_then(|g| g.get("saturation"))
            .and_then(|v| v.as_f64())
            .map(|v| v as f32)
            .unwrap_or(1.06),
        vignette: grade
            .and_then(|g| g.get("vignette"))
            .and_then(|v| v.as_f64())
            .map(|v| v as f32)
            .unwrap_or(0.16),
        motion_blur_samples: motion_blur_samples.clamp(1, 16),
    }
}

fn build_encoder_candidates(
    requested_codec: &str,
    requested_encoder: Option<&str>,
    available_encoders: &[String],
    recommended: &str,
) -> Vec<String> {
    let codec = requested_codec.trim().to_ascii_lowercase();
    let has = |enc: &str| available_encoders.iter().any(|e| e == enc);
    let mut out: Vec<String> = Vec::new();
    let mut push_unique = |enc: String| {
        if !enc.is_empty() && !out.iter().any(|x| x == &enc) {
            out.push(enc);
        }
    };

    if let Some(custom) = requested_encoder {
        if !custom.is_empty() && custom != "auto" {
            push_unique(custom.to_string());
        }
    }

    if codec == "hevc10" {
        if has("hevc_nvenc") {
            push_unique("hevc_nvenc".to_string());
        }
        if has("h264_nvenc") {
            push_unique("h264_nvenc".to_string());
        }
        push_unique(recommended.to_string());
        if has("libx264") {
            push_unique("libx264".to_string());
        }
    } else {
        push_unique(recommended.to_string());
        if has("h264_nvenc") {
            push_unique("h264_nvenc".to_string());
        }
        if has("libx264") {
            push_unique("libx264".to_string());
        }
    }

    out
}

fn append_ffmpeg_encode_args(cmd: &mut Command, encoder: &str, audio_path: Option<&Path>) {
    if let Some(audio) = audio_path {
        cmd.arg("-i").arg(audio).args(["-map", "0:v:0", "-map", "1:a:0"]);
    }
    if encoder == "hevc_nvenc" {
        cmd.args([
            "-c:v",
            "hevc_nvenc",
            "-profile:v",
            "main10",
            "-pix_fmt",
            "p010le",
            "-b:v",
            "28M",
            "-maxrate",
            "40M",
            "-bufsize",
            "56M",
        ]);
    } else {
        cmd.args(["-c:v", encoder, "-pix_fmt", "yuv420p"]);
    }
    if audio_path.is_some() {
        cmd.args(["-c:a", "aac", "-b:a", "256k", "-shortest"]);
    }
    cmd.args(["-movflags", "+faststart"]);
}

fn codec_label_for_encoder(encoder: &str) -> &'static str {
    if encoder == "hevc_nvenc" {
        "hevc10"
    } else {
        "h264"
    }
}

fn execute_ffmpeg_render(
    gpu: &gpu_engine::WgpuEngine,
    out_path: &Path,
    width: u32,
    height: u32,
    fps: u32,
    duration_sec: f64,
    encoder: &str,
    params: &RenderParams,
) -> Result<(), String> {
    if let Some(parent) = out_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let total_frames = ((duration_sec * fps as f64).round() as u32).max(1);
    if gpu.capabilities.hardware_accelerated {
        let mut cmd = Command::new("ffmpeg");
        cmd.args([
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgba",
            "-s",
            &format!("{}x{}", width, height),
            "-r",
            &fps.to_string(),
            "-i",
            "pipe:0",
        ]);
        append_ffmpeg_encode_args(&mut cmd, encoder, params.audio_path.as_deref());
        cmd.arg(out_path)
            .stdin(process::Stdio::piped())
            .stderr(process::Stdio::piped());
        configure_hidden_window(&mut cmd);
        let mut child = cmd.spawn().map_err(|e| e.to_string())?;
        if let Some(mut stdin) = child.stdin.take() {
            for f in 0..total_frames {
                let t = f as f32 / fps as f32;
                let rgba = gpu.render_probe_frame_rgba_shutter(
                    width,
                    height,
                    t,
                    fps,
                    params.motion_blur_samples,
                    f,
                    params.bpm,
                    params.exposure,
                    params.contrast,
                    params.saturation,
                    params.vignette,
                )?;
                if let Err(e) = stdin.write_all(&rgba) {
                    if e.kind() == io::ErrorKind::BrokenPipe && params.audio_path.is_some() {
                        break;
                    }
                    return Err(format!("FFmpeg pipe write failed on frame {}: {}", f, e));
                }
            }
        }
        let output = child.wait_with_output().map_err(|e| e.to_string())?;
        if output.status.success() {
            return Ok(());
        } else {
            return Err(String::from_utf8_lossy(&output.stderr).to_string());
        }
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
    ]);
    append_ffmpeg_encode_args(&mut cmd, encoder, params.audio_path.as_deref());
    cmd.arg(out_path);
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

    let motion_blur_samples = body.motion_blur_samples.unwrap_or(1).clamp(1, 16);
    let requested_codec = body.codec.as_deref().unwrap_or("h264");
    let (pid, project_dir, render_params) = {
        let guard = state.projects.lock().unwrap_or_else(|e| e.into_inner());
        let resolved = resolve_project_id(
            &guard,
            body.project_id.as_deref(),
            state.config.default_project.as_deref(),
        );
        let (dir, params) = guard
            .get(&resolved)
            .map(|rec| {
                (
                    rec.dir.clone(),
                    extract_render_params(rec, motion_blur_samples),
                )
            })
            .unwrap_or_else(|| {
                (
                    state.config.workspace_root.join(&resolved),
                    RenderParams {
                        motion_blur_samples,
                        ..RenderParams::default()
                    },
                )
            });
        (resolved, dir, params)
    };
    let out_dir = project_dir.join("exports");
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
    let candidates = build_encoder_candidates(
        requested_codec,
        body.encoder.as_deref(),
        &available_encoders,
        &recommended,
    );
    let primary_enc = candidates
        .first()
        .cloned()
        .unwrap_or_else(|| recommended.clone());
    let audio_muxed = render_params.audio_path.is_some();
    let audio_asset_path = render_params
        .audio_path
        .as_ref()
        .map(|p| p.display().to_string());

    let mut last_err = String::new();
    for (idx, enc) in candidates.iter().enumerate() {
        match execute_ffmpeg_render(
            &state.gpu,
            &out_path,
            width,
            height,
            fps,
            dur,
            enc,
            &render_params,
        ) {
            Ok(()) => {
                let codec_used = codec_label_for_encoder(enc);
                let msg = if idx == 0 {
                    format!(
                        "Rendered native GPU MP4 via {} + {} ({}) → {}",
                        state.gpu.capabilities.adapter_name,
                        enc,
                        codec_used,
                        out_path.display()
                    )
                } else {
                    format!(
                        "Preferred {} unavailable; rendered native MP4 via {} ({}) → {}",
                        primary_enc,
                        enc,
                        codec_used,
                        out_path.display()
                    )
                };
                return Json(json!({
                    "ok": true,
                    "rendered": true,
                    "encoderUsed": enc,
                    "codecUsed": codec_used,
                    "motionBlurSamples": render_params.motion_blur_samples,
                    "gpuUsed": state.gpu.capabilities.adapter_name,
                    "audioMuxed": audio_muxed,
                    "audioAssetPath": audio_asset_path,
                    "outputPath": out_path.display().to_string(),
                    "outputFilename": filename,
                    "message": msg
                }));
            }
            Err(err) => {
                last_err = err;
            }
        }
    }

    Json(json!({
        "ok": false,
        "rendered": false,
        "message": format!("FFmpeg failed: {}", last_err)
    }))
}

// ---------------------------------------------------------------------------
// MCP JSON-RPC 2.0 Server (HTTP /mcp AND --mcp-stdio)
// ---------------------------------------------------------------------------

fn mcp_tool_catalog() -> Value {
    let mut catalog = json!([
        {
            "name": "agent_get_playbook",
            "description": format!("Return StarEdit Studio v{} universal agent playbook: presets, templates, uniforms, transitions, effects, LUTs, anti-seam rules, and live GPU status", APP_VERSION),
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "registry_list_templates",
            "description": "List all motion & cinema templates with exact prop schemas (prefer cinema_title and cinema_lyric for clean edits)",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "registry_list_shaders",
            "description": "List built-in shader presets, exact GLSL/WGSL uniform names, and seam-free authoring rules",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "project_list",
            "description": "List all projects in the workspace (id, title, width, height, fps, durationSec, trackCount, assetCount)",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "project_create",
            "description": "Create a brand-new isolated project, persist project.staredit.json, register it in memory, and return { ok, projectId, project }",
            "inputSchema": {
                "type": "object",
                "required": ["title"],
                "properties": {
                    "title": { "type": "string", "description": "Human-readable project title (slugified into a unique projectId)" },
                    "template": { "type": "string", "enum": ["landscape", "vertical", "square", "cinema"], "description": "Canvas aspect preset (default: landscape 1920x1080)" },
                    "fps": { "type": "integer", "enum": [24, 30, 60, 120], "description": "Timeline frame rate (default: 30)" },
                    "bpm": { "type": "number", "description": "Tempo in beats per minute (40-240, default: 120)" },
                    "durationSec": { "type": "number", "description": "Project duration in seconds (default: 15.0)" }
                }
            }
        },
        {
            "name": "project_get_summary",
            "description": "Read active .staredit.json summary, tracks, assets, markers, and canvas resolution",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "project_update_settings",
            "description": "Update title, aspectRatio (16:9 / 9:16 / 1:1 / 21:9), fps, durationSec, bpm, or beatMarkersSec",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "title": { "type": "string" },
                    "aspectRatio": { "type": "string", "enum": ["16:9", "9:16", "1:1", "21:9"] },
                    "fps": { "type": "integer", "enum": [24, 30, 60, 120] },
                    "durationSec": { "type": "number" },
                    "bpm": { "type": "number" },
                    "beatMarkersSec": { "type": "array", "items": { "type": "number" } }
                }
            }
        },
        {
            "name": "project_replace",
            "description": "Atomically replace the active project document with a complete validated .staredit.json object (supports Undo and pushes live SSE update)",
            "inputSchema": {
                "type": "object",
                "required": ["project"],
                "properties": { "project": { "type": "object" } }
            }
        },
        {
            "name": "track_create",
            "description": "Create a visual, scene3d, or audio track with zIndex and optional bus",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string" },
                    "name": { "type": "string" },
                    "kind": { "type": "string", "enum": ["visual", "scene3d", "audio"] },
                    "zIndex": { "type": "integer" },
                    "bus": { "type": "string", "enum": ["dialogue", "bgm", "sfx", "master"] },
                    "gainDb": { "type": "number" }
                }
            }
        },
        {
            "name": "track_update",
            "description": "Update track name, zIndex, muted, solo, locked, bus, or gainDb",
            "inputSchema": {
                "type": "object",
                "required": ["trackId"],
                "properties": {
                    "trackId": { "type": "string" },
                    "name": { "type": "string" },
                    "zIndex": { "type": "integer" },
                    "muted": { "type": "boolean" },
                    "solo": { "type": "boolean" },
                    "locked": { "type": "boolean" },
                    "gainDb": { "type": "number" }
                }
            }
        },
        {
            "name": "track_delete",
            "description": "Delete a track by trackId",
            "inputSchema": {
                "type": "object",
                "required": ["trackId"],
                "properties": { "trackId": { "type": "string" } }
            }
        },
        {
            "name": "clip_add",
            "description": "Add a shader (supports customGlsl/customWgsl), template, scene3d, video, or audio clip onto a track",
            "inputSchema": {
                "type": "object",
                "required": ["trackId", "clip"],
                "properties": {
                    "trackId": { "type": "string" },
                    "clip": { "type": "object" }
                }
            }
        },
        {
            "name": "clip_update",
            "description": "Update clip timing, name, props, uniforms, customGlsl, customWgsl, speed, reversed, blendMode, transform, keyframes, effects, or transitionOut",
            "inputSchema": {
                "type": "object",
                "required": ["clipId", "patch"],
                "properties": {
                    "clipId": { "type": "string" },
                    "patch": { "type": "object" }
                }
            }
        },
        {
            "name": "clip_split",
            "description": "Split an existing clip cleanly into two clips at splitTimeSec",
            "inputSchema": {
                "type": "object",
                "required": ["clipId", "splitTimeSec"],
                "properties": {
                    "clipId": { "type": "string" },
                    "splitTimeSec": { "type": "number" }
                }
            }
        },
        {
            "name": "clip_set_shader_code",
            "description": "Set customGlsl and/or customWgsl on a shader clip; customWgsl is validated live by Naga on the Rust GPU engine",
            "inputSchema": {
                "type": "object",
                "required": ["clipId"],
                "properties": {
                    "clipId": { "type": "string" },
                    "customGlsl": { "type": "string" },
                    "customWgsl": { "type": "string" }
                }
            }
        },
        {
            "name": "clip_delete",
            "description": "Delete a clip by clipId",
            "inputSchema": {
                "type": "object",
                "required": ["clipId"],
                "properties": { "clipId": { "type": "string" } }
            }
        },
        {
            "name": "keyframe_set",
            "description": "Set or replace a clip-local keyframe point on a transform property",
            "inputSchema": {
                "type": "object",
                "required": ["clipId", "property", "timeSec", "value"],
                "properties": {
                    "clipId": { "type": "string" },
                    "property": { "type": "string" },
                    "timeSec": { "type": "number" },
                    "value": { "type": "number" },
                    "easing": { "type": "string" }
                }
            }
        },
        {
            "name": "effect_add",
            "description": "Add an effect (optical_bloom, dual_kawase_blur, chromatic_glitch, crt_phosphor, bayer_dither, film_grain) to a clip",
            "inputSchema": {
                "type": "object",
                "required": ["clipId", "type"],
                "properties": {
                    "clipId": { "type": "string" },
                    "type": { "type": "string", "enum": ["optical_bloom", "dual_kawase_blur", "chromatic_glitch", "crt_phosphor", "bayer_dither", "film_grain"] },
                    "intensity": { "type": "number" },
                    "threshold": { "type": "number" },
                    "triggerSecs": { "type": "array", "items": { "type": "number" } },
                    "enabled": { "type": "boolean" }
                }
            }
        },
        {
            "name": "transition_set",
            "description": "Set transitionOut (type, durationSec) on a primary visual clip (track_bg)",
            "inputSchema": {
                "type": "object",
                "required": ["clipId", "type"],
                "properties": {
                    "clipId": { "type": "string" },
                    "type": { "type": "string", "enum": ["liquid_prism_sweep", "neural_warp_tunnel", "aurora_eclipse_bloom", "crt_glitch_degauss", "crt_beam_to_prism", "starlight_supernova_iris", "whip_pan_blur"] },
                    "durationSec": { "type": "number" }
                }
            }
        },
        {
            "name": "gpu_validate_wgsl",
            "description": "Validate custom WGSL shader code via Naga on the Rust GPU engine and return line/column diagnostics",
            "inputSchema": {
                "type": "object",
                "required": ["source"],
                "properties": { "source": { "type": "string" } }
            }
        },
        {
            "name": "asset_list",
            "description": "List all registered project assets",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "asset_register",
            "description": "Register a project asset (relative path e.g. assets/song.mp3 streams over Range-capable /api/assets/file/<projectId>/...)",
            "inputSchema": {
                "type": "object",
                "required": ["asset"],
                "properties": { "asset": { "type": "object" } }
            }
        },
        {
            "name": "marker_add",
            "description": "Add a chapter or beat marker at timeSec",
            "inputSchema": {
                "type": "object",
                "required": ["timeSec", "label"],
                "properties": {
                    "timeSec": { "type": "number" },
                    "label": { "type": "string" },
                    "color": { "type": "string" }
                }
            }
        },
        {
            "name": "marker_delete",
            "description": "Delete a marker by id",
            "inputSchema": {
                "type": "object",
                "required": ["markerId"],
                "properties": { "markerId": { "type": "string" } }
            }
        },
        {
            "name": "color_grade_set",
            "description": "Adjust master exposure, contrast, saturation, temperature, vignette, lift, gamma, gain, curves, or lutAssetId",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "exposure": { "type": "number" },
                    "contrast": { "type": "number" },
                    "saturation": { "type": "number" },
                    "temperature": { "type": "number" },
                    "vignette": { "type": "number" },
                    "lutAssetId": { "type": ["string", "null"] },
                    "lift": { "type": "object" },
                    "gamma": { "type": "object" },
                    "gain": { "type": "object" },
                    "curves": { "type": "object" }
                }
            }
        },
        {
            "name": "audio_mix_set",
            "description": "Adjust targetLufs, truePeakDb, sidechainDuckBgmFromDialogue, and 4-band eq",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "targetLufs": { "type": "number" },
                    "truePeakDb": { "type": "number" },
                    "sidechainDuckBgmFromDialogue": { "type": "object" },
                    "eq": { "type": "object" }
                }
            }
        },
        {
            "name": "timeline_validate",
            "description": "Validate track/clip bounds, primary visual track gaps/overlaps, transitionOut placement, scene3dPreset keys, atan seam warnings, and asset references",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "project_undo",
            "description": "Undo the last transactional edit",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "project_redo",
            "description": "Redo a previously undone edit",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "export_project",
            "description": "Return the full validated .staredit.json project snapshot",
            "inputSchema": { "type": "object", "properties": {} }
        }
    ]);

    if let Some(arr) = catalog.as_array_mut() {
        for tool in arr.iter_mut() {
            let name = tool.get("name").and_then(|v| v.as_str()).unwrap_or("");
            if matches!(
                name,
                "agent_get_playbook"
                    | "registry_list_templates"
                    | "registry_list_shaders"
                    | "gpu_validate_wgsl"
                    | "project_list"
                    | "project_create"
            ) {
                continue;
            }
            if let Some(props) = tool
                .pointer_mut("/inputSchema/properties")
                .and_then(|v| v.as_object_mut())
            {
                props.entry("projectId".to_string()).or_insert_with(|| {
                    json!({
                        "type": "string",
                        "description": "Optional target project slug (defaults to active session project)"
                    })
                });
            }
        }
    }

    catalog
}

async fn list_mcp_tools() -> Json<Value> {
    Json(json!({ "ok": true, "tools": mcp_tool_catalog() }))
}

fn dispatch_mcp_jsonrpc(state: &AppState, pid_hint: Option<&str>, req: &Value) -> Option<Value> {
    let id = req.get("id").cloned();
    let method = req.get("method").and_then(|v| v.as_str()).unwrap_or("");

    // JSON-RPC notifications (e.g. notifications/initialized) carry no id and expect no error
    if method.starts_with("notifications/") {
        return id.map(|req_id| json!({ "jsonrpc": "2.0", "id": req_id, "result": {} }));
    }

    let id = id.unwrap_or(Value::Null);
    let resp = match method {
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

            // Workspace-level lifecycle tools work without requiring an active project
            if name == "project_list" {
                let mut records: Vec<&ProjectRecord> = guard.values().collect();
                records.sort_by(|a, b| a.id.cmp(&b.id));
                let list: Vec<Value> = records
                    .into_iter()
                    .map(|rec| {
                        let p = &rec.document["project"];
                        json!({
                            "id": rec.id,
                            "title": p["title"].as_str().unwrap_or(&rec.id),
                            "width": p["width"].as_u64().unwrap_or(1920),
                            "height": p["height"].as_u64().unwrap_or(1080),
                            "fps": p["fps"].as_u64().unwrap_or(30),
                            "durationSec": p["durationSec"].as_f64().unwrap_or(15.0),
                            "trackCount": rec.document["tracks"].as_array().map(|a| a.len()).unwrap_or(0),
                            "assetCount": rec.document["assets"].as_array().map(|a| a.len()).unwrap_or(0)
                        })
                    })
                    .collect();
                let result_payload = json!({ "ok": true, "projects": list });
                return Some(json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": {
                        "content": [{ "type": "text", "text": result_payload.to_string() }]
                    }
                }));
            }

            if name == "project_create" {
                let title = args
                    .get("title")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let result_payload = if title.is_empty() {
                    json!({ "ok": false, "error": "Title is required" })
                } else {
                    let base_id = slugify(&title);
                    let mut new_id = base_id.clone();
                    let mut suffix = 2usize;
                    while guard.contains_key(&new_id)
                        || state
                            .config
                            .workspace_root
                            .join(&new_id)
                            .join("project.staredit.json")
                            .exists()
                    {
                        new_id = format!("{}-{}", base_id, suffix);
                        suffix += 1;
                    }
                    let (w, h) = template_dimensions(args.get("template").and_then(|v| v.as_str()));
                    let fps = args
                        .get("fps")
                        .and_then(|v| v.as_u64())
                        .map(|v| (v as u32).clamp(24, 120))
                        .unwrap_or(30);
                    let bpm = args
                        .get("bpm")
                        .and_then(|v| v.as_f64())
                        .map(|v| v.clamp(40.0, 240.0))
                        .unwrap_or(120.0);
                    let duration_sec = args
                        .get("durationSec")
                        .and_then(|v| v.as_f64())
                        .map(|v| v.clamp(0.5, 3600.0))
                        .unwrap_or(15.0);
                    let doc = build_project_doc(&new_id, &title, w, h, fps, bpm, duration_sec);
                    let dir = state.config.workspace_root.join(&new_id);
                    let mut rec = ProjectRecord {
                        id: new_id.clone(),
                        dir,
                        document: doc.clone(),
                        last_mtime: None,
                        past: Vec::new(),
                        future: Vec::new(),
                    };
                    save_project_to_disk(&mut rec);
                    guard.insert(new_id.clone(), rec);
                    let _ = state.sse_tx.send(SsePayload {
                        project_id: new_id.clone(),
                        event_name: "mcp_event".into(),
                        data: json!({
                            "tool": "project_create",
                            "ok": true,
                            "mutated": true,
                            "summary": format!("Created project `{}`", new_id),
                            "project": doc
                        }),
                    });
                    json!({
                        "ok": true,
                        "projectId": new_id,
                        "project": doc
                    })
                };
                return Some(json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": {
                        "content": [{ "type": "text", "text": result_payload.to_string() }]
                    }
                }));
            }

            let arg_pid = args
                .get("projectId")
                .and_then(|v| v.as_str())
                .map(|s| s.trim())
                .filter(|s| !s.is_empty());
            if let Some(req_pid) = arg_pid {
                if !guard.contains_key(req_pid) {
                    let result_payload = json!({
                        "ok": false,
                        "error": format!("Project not found: {}", req_pid)
                    });
                    return Some(json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "result": {
                            "content": [{ "type": "text", "text": result_payload.to_string() }]
                        }
                    }));
                }
            }

            let pid = resolve_project_id(
                &guard,
                arg_pid.or(pid_hint),
                state.config.default_project.as_deref(),
            );
            let Some(rec) = guard.get_mut(&pid) else {
                return Some(json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "error": { "code": -32000, "message": "No active project" }
                }));
            };

            let mut mutated = false;
            let result_payload = match name {
                "project_get_summary" => {
                    let tracks_summary: Vec<Value> = rec.document["tracks"]
                        .as_array()
                        .map(|arr| {
                            arr.iter()
                                .map(|t| {
                                    json!({
                                        "id": t["id"],
                                        "name": t["name"],
                                        "kind": t["kind"],
                                        "zIndex": t["zIndex"],
                                        "clipCount": t["clips"].as_array().map(|c| c.len()).unwrap_or(0)
                                    })
                                })
                                .collect()
                        })
                        .unwrap_or_default();
                    json!({
                        "ok": true,
                        "projectId": rec.id,
                        "project": rec.document["project"],
                        "trackCount": tracks_summary.len(),
                        "tracks": tracks_summary,
                        "assetCount": rec.document["assets"].as_array().map(|a| a.len()).unwrap_or(0)
                    })
                }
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
                            proj.insert("durationSec".into(), json!(dur.max(0.5)));
                        }
                        if let Some(bpm) = args.get("bpm").and_then(|v| v.as_f64()) {
                            proj.insert("bpm".into(), json!(bpm.clamp(40.0, 240.0)));
                        }
                        if let Some(beats) = args.get("beatMarkersSec") {
                            if beats.is_array() {
                                proj.insert("beatMarkersSec".into(), beats.clone());
                            }
                        }
                    }
                    rec.past.push(prev);
                    rec.future.clear();
                    mutated = true;
                    json!({ "ok": true, "project": rec.document["project"] })
                }
                "track_create" => {
                    let prev = rec.document.clone();
                    let tid = args.get("id").and_then(|v| v.as_str()).map(|s| s.to_string()).unwrap_or_else(|| {
                        let n = rec.document["tracks"].as_array().map(|a| a.len()).unwrap_or(0);
                        format!("track_{}", n + 1)
                    });
                    let mut track = json!({
                        "id": tid,
                        "name": args.get("name").and_then(|v| v.as_str()).unwrap_or("New Track"),
                        "kind": args.get("kind").and_then(|v| v.as_str()).unwrap_or("visual"),
                        "zIndex": args.get("zIndex").and_then(|v| v.as_i64()).unwrap_or(10),
                        "muted": args.get("muted").and_then(|v| v.as_bool()).unwrap_or(false),
                        "solo": args.get("solo").and_then(|v| v.as_bool()).unwrap_or(false),
                        "locked": args.get("locked").and_then(|v| v.as_bool()).unwrap_or(false),
                        "gainDb": args.get("gainDb").and_then(|v| v.as_f64()).unwrap_or(0.0),
                        "clips": []
                    });
                    if let Some(bus) = args.get("bus").and_then(|v| v.as_str()) {
                        track.as_object_mut().unwrap().insert("bus".into(), json!(bus));
                    }
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        tracks.push(track.clone());
                    }
                    rec.past.push(prev);
                    rec.future.clear();
                    mutated = true;
                    json!({ "ok": true, "track": track })
                }
                "track_update" => {
                    let tid = args.get("trackId").or_else(|| args.get("id")).and_then(|v| v.as_str()).unwrap_or("");
                    let prev = rec.document.clone();
                    let mut updated = None;
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        if let Some(t) = tracks.iter_mut().find(|t| t["id"].as_str() == Some(tid)).and_then(|t| t.as_object_mut()) {
                            for key in ["name", "kind", "zIndex", "bus", "muted", "solo", "locked", "gainDb"] {
                                if let Some(val) = args.get(key) {
                                    t.insert(key.into(), val.clone());
                                }
                            }
                            updated = Some(Value::Object(t.clone()));
                        }
                    }
                    if let Some(u) = updated {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "track": u })
                    } else {
                        json!({ "ok": false, "error": format!("Track not found: {}", tid) })
                    }
                }
                "track_delete" => {
                    let tid = args.get("trackId").or_else(|| args.get("id")).and_then(|v| v.as_str()).unwrap_or("");
                    let prev = rec.document.clone();
                    let mut removed = false;
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        let before = tracks.len();
                        tracks.retain(|t| t["id"].as_str() != Some(tid));
                        removed = tracks.len() < before;
                    }
                    if removed {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "deletedTrackId": tid })
                    } else {
                        json!({ "ok": false, "error": format!("Track not found: {}", tid) })
                    }
                }
                "clip_add" => {
                    let track_id = args.get("trackId").and_then(|v| v.as_str()).unwrap_or("track_bg");
                    let clip_obj = if let Some(c) = args.get("clip").and_then(|v| v.as_object()) {
                        c.clone()
                    } else {
                        let mut m = args.as_object().cloned().unwrap_or_default();
                        m.remove("trackId");
                        m.remove("projectId");
                        m
                    };
                    let mut clip_val = Value::Object(clip_obj);
                    if clip_val.get("id").and_then(|v| v.as_str()).unwrap_or("").is_empty() {
                        let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
                        clip_val.as_object_mut().unwrap().insert("id".into(), json!(format!("clip_{}", ts)));
                    }
                    let prev = rec.document.clone();
                    let mut inserted = false;
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        if let Some(t) = tracks.iter_mut().find(|t| t["id"].as_str() == Some(track_id)) {
                            if let Some(clips) = t.get_mut("clips").and_then(|v| v.as_array_mut()) {
                                clips.push(clip_val.clone());
                                inserted = true;
                            }
                        }
                    }
                    if inserted {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "trackId": track_id, "clip": clip_val })
                    } else {
                        json!({ "ok": false, "error": format!("Track not found: {}", track_id) })
                    }
                }
                "clip_update" => {
                    let cid = args.get("clipId").or_else(|| args.get("id")).and_then(|v| v.as_str()).unwrap_or("");
                    let patch = args.get("patch").and_then(|v| v.as_object()).cloned().unwrap_or_else(|| {
                        let mut m = args.as_object().cloned().unwrap_or_default();
                        m.remove("clipId");
                        m.remove("projectId");
                        m
                    });
                    let prev = rec.document.clone();
                    let mut found = None;
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        'outer: for t in tracks.iter_mut() {
                            if let Some(clips) = t.get_mut("clips").and_then(|v| v.as_array_mut()) {
                                for c in clips.iter_mut() {
                                    if c["id"].as_str() == Some(cid) {
                                        if let Some(obj) = c.as_object_mut() {
                                            for (k, v) in &patch {
                                                obj.insert(k.clone(), v.clone());
                                            }
                                            found = Some(Value::Object(obj.clone()));
                                        }
                                        break 'outer;
                                    }
                                }
                            }
                        }
                    }
                    if let Some(c) = found {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "clip": c })
                    } else {
                        json!({ "ok": false, "error": format!("Clip not found: {}", cid) })
                    }
                }
                "clip_delete" => {
                    let cid = args.get("clipId").or_else(|| args.get("id")).and_then(|v| v.as_str()).unwrap_or("");
                    let prev = rec.document.clone();
                    let mut removed = false;
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        for t in tracks.iter_mut() {
                            if let Some(clips) = t.get_mut("clips").and_then(|v| v.as_array_mut()) {
                                let before = clips.len();
                                clips.retain(|c| c["id"].as_str() != Some(cid));
                                if clips.len() < before {
                                    removed = true;
                                }
                            }
                        }
                    }
                    if removed {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "deletedClipId": cid })
                    } else {
                        json!({ "ok": false, "error": format!("Clip not found: {}", cid) })
                    }
                }
                "keyframe_set" => {
                    let cid = args.get("clipId").and_then(|v| v.as_str()).unwrap_or("");
                    let prop = args.get("property").and_then(|v| v.as_str()).unwrap_or("transform.scale");
                    let point = json!({
                        "timeSec": args.get("timeSec").and_then(|v| v.as_f64()).unwrap_or(0.0).max(0.0),
                        "value": args.get("value").and_then(|v| v.as_f64()).unwrap_or(1.0),
                        "easing": args.get("easing").and_then(|v| v.as_str()).unwrap_or("cubic_in_out")
                    });
                    let prev = rec.document.clone();
                    let mut applied = false;
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        'kf: for t in tracks.iter_mut() {
                            if let Some(clips) = t.get_mut("clips").and_then(|v| v.as_array_mut()) {
                                for c in clips.iter_mut() {
                                    if c["id"].as_str() == Some(cid) {
                                        let obj = c.as_object_mut().unwrap();
                                        let kfs = obj.entry("keyframes").or_insert_with(|| json!({})).as_object_mut().unwrap();
                                        let arr = kfs.entry(prop.to_string()).or_insert_with(|| json!([])).as_array_mut().unwrap();
                                        let t_new = point["timeSec"].as_f64().unwrap_or(0.0);
                                        arr.retain(|p| (p["timeSec"].as_f64().unwrap_or(-1.0) - t_new).abs() > 0.005);
                                        arr.push(point.clone());
                                        arr.sort_by(|a, b| a["timeSec"].as_f64().unwrap_or(0.0).partial_cmp(&b["timeSec"].as_f64().unwrap_or(0.0)).unwrap_or(std::cmp::Ordering::Equal));
                                        applied = true;
                                        break 'kf;
                                    }
                                }
                            }
                        }
                    }
                    if applied {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "clipId": cid, "property": prop, "point": point })
                    } else {
                        json!({ "ok": false, "error": format!("Clip not found: {}", cid) })
                    }
                }
                "effect_add" => {
                    let cid = args.get("clipId").and_then(|v| v.as_str()).unwrap_or("");
                    let mut fx = json!({
                        "type": args.get("type").and_then(|v| v.as_str()).unwrap_or("optical_bloom"),
                        "intensity": args.get("intensity").and_then(|v| v.as_f64()).unwrap_or(0.5),
                        "enabled": args.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true)
                    });
                    if let Some(th) = args.get("threshold").and_then(|v| v.as_f64()) {
                        fx.as_object_mut().unwrap().insert("threshold".into(), json!(th));
                    }
                    if let Some(trigs) = args.get("triggerSecs") {
                        fx.as_object_mut().unwrap().insert("triggerSecs".into(), trigs.clone());
                    }
                    let prev = rec.document.clone();
                    let mut applied = false;
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        'fx: for t in tracks.iter_mut() {
                            if let Some(clips) = t.get_mut("clips").and_then(|v| v.as_array_mut()) {
                                for c in clips.iter_mut() {
                                    if c["id"].as_str() == Some(cid) {
                                        let arr = c.as_object_mut().unwrap().entry("effects").or_insert_with(|| json!([])).as_array_mut().unwrap();
                                        arr.push(fx.clone());
                                        applied = true;
                                        break 'fx;
                                    }
                                }
                            }
                        }
                    }
                    if applied {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "clipId": cid, "effect": fx })
                    } else {
                        json!({ "ok": false, "error": format!("Clip not found: {}", cid) })
                    }
                }
                "transition_set" => {
                    let cid = args.get("clipId").and_then(|v| v.as_str()).unwrap_or("");
                    let tr = json!({
                        "type": args.get("type").and_then(|v| v.as_str()).unwrap_or("starlight_supernova_iris"),
                        "durationSec": args.get("durationSec").and_then(|v| v.as_f64()).unwrap_or(0.6).clamp(0.1, 3.0)
                    });
                    let prev = rec.document.clone();
                    let mut applied = false;
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        'tr: for t in tracks.iter_mut() {
                            if let Some(clips) = t.get_mut("clips").and_then(|v| v.as_array_mut()) {
                                for c in clips.iter_mut() {
                                    if c["id"].as_str() == Some(cid) {
                                        c.as_object_mut().unwrap().insert("transitionOut".into(), tr.clone());
                                        applied = true;
                                        break 'tr;
                                    }
                                }
                            }
                        }
                    }
                    if applied {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "clipId": cid, "transitionOut": tr })
                    } else {
                        json!({ "ok": false, "error": format!("Clip not found: {}", cid) })
                    }
                }
                "asset_list" => json!({ "ok": true, "assets": rec.document["assets"] }),
                "asset_register" => {
                    let prev = rec.document.clone();
                    let asset_val = if let Some(a) = args.get("asset").and_then(|v| v.as_object()) {
                        Value::Object(a.clone())
                    } else {
                        let mut m = args.as_object().cloned().unwrap_or_default();
                        m.remove("projectId");
                        Value::Object(m)
                    };
                    if let Some(assets) = rec.document.get_mut("assets").and_then(|v| v.as_array_mut()) {
                        let aid = asset_val["id"].as_str().unwrap_or("");
                        if !aid.is_empty() {
                            assets.retain(|x| x["id"].as_str() != Some(aid));
                        }
                        assets.push(asset_val.clone());
                    }
                    rec.past.push(prev);
                    rec.future.clear();
                    mutated = true;
                    json!({ "ok": true, "asset": asset_val })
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
                "marker_delete" => {
                    let mid = args.get("markerId").or_else(|| args.get("id")).and_then(|v| v.as_str()).unwrap_or("");
                    let prev = rec.document.clone();
                    let mut removed = false;
                    if let Some(markers) = rec.document.pointer_mut("/project/markers").and_then(|v| v.as_array_mut()) {
                        let before = markers.len();
                        markers.retain(|m| m["id"].as_str() != Some(mid));
                        removed = markers.len() < before;
                    }
                    if removed {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "deletedMarkerId": mid })
                    } else {
                        json!({ "ok": false, "error": format!("Marker not found: {}", mid) })
                    }
                }
                "color_grade_set" => {
                    let prev = rec.document.clone();
                    if let Some(grade) = rec.document.get_mut("masterGrade").and_then(|v| v.as_object_mut()) {
                        for key in ["exposure", "contrast", "saturation", "temperature", "vignette"] {
                            if let Some(val) = args.get(key).and_then(|v| v.as_f64()) {
                                grade.insert(key.into(), json!(val));
                            }
                        }
                        for key in ["lift", "gamma", "gain", "curves", "lutAssetId"] {
                            if let Some(val) = args.get(key) {
                                grade.insert(key.into(), val.clone());
                            }
                        }
                    }
                    rec.past.push(prev);
                    rec.future.clear();
                    mutated = true;
                    json!({ "ok": true, "masterGrade": rec.document["masterGrade"] })
                }
                "audio_mix_set" => {
                    let prev = rec.document.clone();
                    if let Some(am) = rec.document.get_mut("audioMaster").and_then(|v| v.as_object_mut()) {
                        for key in ["targetLufs", "truePeakDb", "sidechainDuckBgmFromDialogue", "eq"] {
                            if let Some(val) = args.get(key) {
                                am.insert(key.into(), val.clone());
                            }
                        }
                    }
                    rec.past.push(prev);
                    rec.future.clear();
                    mutated = true;
                    json!({ "ok": true, "audioMaster": rec.document["audioMaster"] })
                }
                "agent_get_playbook" => json!({
                    "ok": true,
                    "version": APP_VERSION,
                    "gpu": state.gpu.capabilities,
                    "assetStreaming": "Use relative project paths (e.g. assets/song.mp3); Rust serves /api/assets/file/<projectId>/<path> with HTTP 206 Byte-Range support.",
                    "recommendedTemplates": ["cinema_title", "cinema_lyric", "kinetic_headline_slam"],
                    "avoidForCleanCinemaEdits": ["kpi_metric_cards", "beam_glass_bento", "editorial_chapter_rail", "voice_dialog_subtitle"],
                    "clipKinds": ["shader", "template", "scene3d", "video", "audio"],
                    "scene3dPresets": ["orbital_torus", "crystalline_monolith", "particle_nebula", "extruded_title_3d"],
                    "transitions": ["liquid_prism_sweep", "neural_warp_tunnel", "aurora_eclipse_bloom", "crt_glitch_degauss", "crt_beam_to_prism", "starlight_supernova_iris", "whip_pan_blur"],
                    "effects": ["optical_bloom", "dual_kawase_blur", "chromatic_glitch", "crt_phosphor", "bayer_dither", "film_grain"],
                    "builtinLuts": ["builtin_kodak_2383", "builtin_teal_orange", "builtin_fuji_eterna", "builtin_noir_mono"],
                    "shaderUniforms": ["u_time", "u_local_time", "u_duration", "u_progress", "u_resolution", "u_aspect", "u_speed", "u_intensity", "u_beat", "u_hue"],
                    "rules": [
                        "Put transitionOut exclusively on track_bg (primary visual track).",
                        "Use scene3dPreset (never preset) on scene3d clips.",
                        "Avoid discontinuous atan(y,x) polar math in GLSL; use continuous unit vectors (dir = uv / max(1e-4, length(uv))).",
                        "Keep lyrics unboxed via cinema_lyric with clip-local wordTimings.",
                        "Run timeline_validate before finishing."
                    ]
                }),
                "registry_list_templates" => json!({
                    "ok": true,
                    "templates": [
                        { "id": "cinema_title", "recommended": true, "props": ["eyebrow", "line1", "line2", "subtitle", "creditsLine", "sigil", "fontStyle(editorial|monumental|modern)", "accentColor", "textColor", "showDivider", "scrimOpacity", "yRatio", "align", "sizeScale"] },
                        { "id": "cinema_lyric", "recommended": true, "props": ["text", "wordTimings(clip-local sec[])", "ghostWord", "eyebrow", "fontStyle(editorial|monumental|modern)", "animation(mask_rise|spring_slam|tracking_expand|split_drift)", "accentColor", "textColor", "yRatio", "align", "sizeScale", "showEcho", "scrimOpacity"] },
                        { "id": "kinetic_headline_slam", "recommended": true, "props": ["eyebrow", "line1", "line2", "subtitle", "slamAtSec", "accentColor", "showDivider"] },
                        { "id": "capcut_captions", "recommended": false, "props": ["captionText", "fontSize", "positionY", "accentColor"] },
                        { "id": "voice_dialog_subtitle", "recommended": false, "props": ["speaker", "text", "wordTimings", "captionStyle"] }
                    ]
                }),
                "registry_list_shaders" => json!({
                    "ok": true,
                    "presets": ["obsidian_void", "liquid_glass", "neural_synapse", "aurora_veil", "amber_crt", "prism_refract", "holo_grid"],
                    "uniforms": ["u_time", "u_local_time", "u_duration", "u_progress", "u_resolution", "u_aspect", "u_speed", "u_intensity", "u_beat", "u_hue"],
                    "customSupport": ["customGlsl (WebGL2 ES 3.00, full 1920x1080 w/ adaptive DRS)", "customWgsl (Rust wgpu/Naga validated)"]
                }),
                "gpu_validate_wgsl" => {
                    let src = args.get("source").and_then(|v| v.as_str()).unwrap_or("");
                    json!(gpu_engine::validate_wgsl_source(src))
                }
                "project_replace" => {
                    if let Some(new_doc) = args.get("project").and_then(|v| v.as_object()) {
                        let prev = rec.document.clone();
                        rec.document = Value::Object(new_doc.clone());
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "projectId": rec.id })
                    } else {
                        json!({ "ok": false, "error": "Missing project object" })
                    }
                }
                "clip_split" => {
                    let cid = args.get("clipId").and_then(|v| v.as_str()).unwrap_or("");
                    let split_t = args.get("splitTimeSec").and_then(|v| v.as_f64()).unwrap_or(-1.0);
                    let prev = rec.document.clone();
                    let mut result = None;
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        'sp: for t in tracks.iter_mut() {
                            if let Some(clips) = t.get_mut("clips").and_then(|v| v.as_array_mut()) {
                                if let Some(pos) = clips.iter().position(|c| c["id"].as_str() == Some(cid)) {
                                    let s = clips[pos]["startSec"].as_f64().unwrap_or(0.0);
                                    let d = clips[pos]["durationSec"].as_f64().unwrap_or(0.0);
                                    if split_t <= s + 0.06 || split_t >= s + d - 0.06 {
                                        result = Some(json!({ "ok": false, "error": "splitTimeSec must lie strictly inside clip bounds" }));
                                        break 'sp;
                                    }
                                    let left_dur = (split_t - s).max(0.06);
                                    let right_dur = (s + d - split_t).max(0.06);
                                    let mut right_clip = clips[pos].clone();
                                    let right_id = format!("{}_b", cid);
                                    clips[pos].as_object_mut().unwrap().insert("durationSec".into(), json!(left_dur));
                                    let r_obj = right_clip.as_object_mut().unwrap();
                                    r_obj.insert("id".into(), json!(right_id));
                                    r_obj.insert("startSec".into(), json!(split_t));
                                    r_obj.insert("durationSec".into(), json!(right_dur));
                                    if r_obj.get("kind").and_then(|v| v.as_str()) == Some("audio") {
                                        let old_off = r_obj.get("sourceOffsetSec").and_then(|v| v.as_f64()).unwrap_or(0.0);
                                        r_obj.insert("sourceOffsetSec".into(), json!(old_off + left_dur));
                                    }
                                    clips.insert(pos + 1, right_clip.clone());
                                    result = Some(json!({ "ok": true, "leftClipId": cid, "rightClipId": right_id }));
                                    break 'sp;
                                }
                            }
                        }
                    }
                    let out = result.unwrap_or_else(|| json!({ "ok": false, "error": format!("Clip not found: {}", cid) }));
                    if out.get("ok").and_then(|v| v.as_bool()) == Some(true) {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                    }
                    out
                }
                "clip_set_shader_code" => {
                    let cid = args.get("clipId").and_then(|v| v.as_str()).unwrap_or("");
                    if let Some(wgsl_src) = args.get("customWgsl").and_then(|v| v.as_str()) {
                        let check = gpu_engine::validate_wgsl_source(wgsl_src);
                        if !check.ok {
                            return Some(json!({
                                "jsonrpc": "2.0",
                                "id": id,
                                "result": {
                                    "content": [{ "type": "text", "text": json!({ "ok": false, "wgslValidation": check }).to_string() }]
                                }
                            }));
                        }
                    }
                    let prev = rec.document.clone();
                    let mut applied = false;
                    if let Some(tracks) = rec.document.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                        'sc: for t in tracks.iter_mut() {
                            if let Some(clips) = t.get_mut("clips").and_then(|v| v.as_array_mut()) {
                                for c in clips.iter_mut() {
                                    if c["id"].as_str() == Some(cid) {
                                        let obj = c.as_object_mut().unwrap();
                                        if let Some(g) = args.get("customGlsl").and_then(|v| v.as_str()) {
                                            obj.insert("customGlsl".into(), json!(g));
                                        }
                                        if let Some(w) = args.get("customWgsl").and_then(|v| v.as_str()) {
                                            obj.insert("customWgsl".into(), json!(w));
                                        }
                                        applied = true;
                                        break 'sc;
                                    }
                                }
                            }
                        }
                    }
                    if applied {
                        rec.past.push(prev);
                        rec.future.clear();
                        mutated = true;
                        json!({ "ok": true, "clipId": cid })
                    } else {
                        json!({ "ok": false, "error": format!("Clip not found: {}", cid) })
                    }
                }
                "timeline_validate" => {
                    let dur = rec.document.pointer("/project/durationSec").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let mut issues: Vec<Value> = Vec::new();
                    if let Some(tracks) = rec.document["tracks"].as_array() {
                        let asset_ids: std::collections::HashSet<&str> = rec.document["assets"]
                            .as_array()
                            .map(|a| a.iter().filter_map(|x| x["id"].as_str()).collect())
                            .unwrap_or_default();
                        for t in tracks {
                            let tid = t["id"].as_str().unwrap_or("");
                            if let Some(clips) = t["clips"].as_array() {
                                if tid == "track_bg" && !clips.is_empty() {
                                    let mut spans: Vec<(f64, f64, &str)> = clips
                                        .iter()
                                        .map(|c| {
                                            let s = c["startSec"].as_f64().unwrap_or(0.0);
                                            let d = c["durationSec"].as_f64().unwrap_or(0.0);
                                            (s, s + d, c["id"].as_str().unwrap_or(""))
                                        })
                                        .collect();
                                    spans.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
                                    for w in spans.windows(2) {
                                        let gap = w[1].0 - w[0].1;
                                        if gap > 0.04 {
                                            issues.push(json!({ "trackId": tid, "clipId": w[0].2, "warning": format!("gap of {:.3}s before {}", gap, w[1].2) }));
                                        } else if gap < -0.04 {
                                            issues.push(json!({ "trackId": tid, "clipId": w[0].2, "warning": format!("overlap of {:.3}s with {}", -gap, w[1].2) }));
                                        }
                                    }
                                }
                                for c in clips {
                                    let cid = c["id"].as_str().unwrap_or("");
                                    let s = c["startSec"].as_f64().unwrap_or(0.0);
                                    let d = c["durationSec"].as_f64().unwrap_or(0.0);
                                    if d <= 0.05 {
                                        issues.push(json!({ "trackId": tid, "clipId": cid, "error": "durationSec <= 0.05" }));
                                    }
                                    if s + d > dur + 0.05 {
                                        issues.push(json!({ "trackId": tid, "clipId": cid, "warning": "extends beyond project durationSec" }));
                                    }
                                    if c.get("transitionOut").is_some() && tid != "track_bg" {
                                        issues.push(json!({ "trackId": tid, "clipId": cid, "warning": "transitionOut only renders on track_bg" }));
                                    }
                                    if c.get("kind").and_then(|v| v.as_str()) == Some("scene3d") && c.get("scene3dPreset").is_none() {
                                        issues.push(json!({ "trackId": tid, "clipId": cid, "error": "scene3d clip requires scene3dPreset (not preset)" }));
                                    }
                                    if let Some(glsl) = c.get("customGlsl").and_then(|v| v.as_str()) {
                                        if glsl.contains("atan(") {
                                            issues.push(json!({ "trackId": tid, "clipId": cid, "warning": "customGlsl uses atan() which can create horizontal polar seams" }));
                                        }
                                    }
                                    if let Some(aid) = c["assetId"].as_str() {
                                        if !asset_ids.contains(aid) {
                                            issues.push(json!({ "trackId": tid, "clipId": cid, "error": format!("missing assetId: {}", aid) }));
                                        }
                                    }
                                }
                            }
                        }
                    }
                    json!({ "ok": issues.iter().all(|i| i.get("error").is_none()), "issueCount": issues.len(), "issues": issues })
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
    };
    Some(resp)
}

async fn handle_mcp_http(
    State(state): State<AppState>,
    Query(q): Query<ProjectQuery>,
    Json(req): Json<Value>,
) -> Response {
    match dispatch_mcp_jsonrpc(&state, q.project.as_deref(), &req) {
        Some(resp) => Json(resp).into_response(),
        None => StatusCode::ACCEPTED.into_response(),
    }
}

fn run_stdio_mcp(state: AppState) {
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    for line in stdin.lock().lines().map_while(Result::ok) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let resp_opt = match serde_json::from_str::<Value>(trimmed.trim_start_matches('\u{feff}')) {
            Ok(req) => dispatch_mcp_jsonrpc(&state, None, &req),
            Err(err) => Some(json!({
                "jsonrpc": "2.0",
                "id": Value::Null,
                "error": { "code": -32700, "message": err.to_string() }
            })),
        };
        if let Some(resp) = resp_opt {
            let _ = writeln!(stdout, "{}", resp);
            let _ = stdout.flush();
        }
    }
}

#[tokio::main]
async fn main() {
    let config = parse_launch_config();
    let (ffmpeg_ok, encoders, recommended) = probe_ffmpeg_encoders();
    let gpu = Arc::new(gpu_engine::WgpuEngine::initialize());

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
            "recommendedEncoder": recommended,
            "gpu": gpu.capabilities
        });
        if config.json_output {
            println!("{}", serde_json::to_string_pretty(&report).unwrap());
        } else {
            println!("StarEdit Studio Portable v{} ({}/{})", APP_VERSION, env::consts::OS, env::consts::ARCH);
            println!("  GPU Engine    : {} [{} / {}]", gpu.capabilities.adapter_name, gpu.capabilities.backend, gpu.capabilities.device_type);
            println!("  Embedded HTML : {} KB", EMBEDDED_EDITOR_HTML.len() / 1024);
            println!("  Embedded Media: {} images, {} audio", EMBEDDED_IMAGE_COUNT, EMBEDDED_AUDIO_COUNT);
            println!("  Demo Project  : {}", if embedded_demo_project_doc().is_some() { "7-scene StarEdit Showcase" } else { "fallback" });
            println!("  Workspace     : {}", config.workspace_root.display());
            println!("  FFmpeg        : {} (recommended: {})", if ffmpeg_ok { "ready" } else { "not found" }, recommended);
        }
        return;
    }

    // --mode render: headless one-shot GPU + FFmpeg export without opening any port or WebUI
    if config.mode == StartMode::Render {
        if !ffmpeg_ok {
            eprintln!("Error: ffmpeg is required for --mode render.");
            process::exit(1);
        }
        let candidates = build_encoder_candidates(
            &config.render_codec,
            Some(&config.render_encoder),
            &encoders,
            &recommended,
        );
        let out_path = config
            .render_output
            .clone()
            .unwrap_or_else(|| config.workspace_root.join("staredit-render.mp4"));
        let params = RenderParams {
            motion_blur_samples: config.render_motion_blur_samples.clamp(1, 16),
            ..RenderParams::default()
        };
        let mut last_err = String::new();
        for enc in &candidates {
            match execute_ffmpeg_render(
                &gpu,
                &out_path,
                config.render_width,
                config.render_height,
                config.render_fps,
                config.render_duration_sec,
                enc,
                &params,
            ) {
                Ok(()) => {
                    let codec_used = codec_label_for_encoder(enc);
                    if config.json_output {
                        println!(
                            "{}",
                            json!({
                                "ok": true,
                                "output": out_path.display().to_string(),
                                "encoder": enc,
                                "codecUsed": codec_used,
                                "motionBlurSamples": params.motion_blur_samples,
                                "gpu": gpu.capabilities.adapter_name
                            })
                        );
                    } else if !config.quiet {
                        println!(
                            "Rendered {} via {} + {} ({}, {}x shutter)",
                            out_path.display(),
                            gpu.capabilities.adapter_name,
                            enc,
                            codec_used,
                            params.motion_blur_samples
                        );
                    }
                    return;
                }
                Err(err) => {
                    last_err = err;
                }
            }
        }
        eprintln!("Render failed: {}", last_err);
        process::exit(1);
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
            gpu,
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
        gpu: gpu.clone(),
    };

    if config.watch_disk {
        spawn_workspace_watcher(state.clone());
    }

    let mut app = Router::new()
        .route("/", get(serve_embedded_editor))
        .route("/src/assets/images/{*file}", get(serve_embedded_image))
        .route("/assets/aistudio/{*file}", get(serve_embedded_audio))
        .route("/api/assets/file/{project_id}/{*file}", get(serve_project_asset))
        .route("/api/health", get(get_health))
        .route("/api/gpu/status", get(get_gpu_status))
        .route("/api/gpu/validate-wgsl", post(post_validate_wgsl))
        .route("/api/gpu/render-wgsl", post(post_render_wgsl))
        .route("/api/gpu/frame", get(get_gpu_frame))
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
            "  GPU Engine: {} [{} / {}]",
            gpu.capabilities.adapter_name,
            gpu.capabilities.backend,
            gpu.capabilities.device_type
        );
        println!(
            "  Flags     : watch={} terminal={} cors={} ffmpeg={}",
            config.watch_disk, config.allow_terminal, config.allow_cors, ffmpeg_ok
        );
        println!("============================================================");
    }

    if config.mode == StartMode::WebUi && config.open_browser && can_open_gui_browser() {
        let browser = open_in_best_browser(&url);
        if !config.quiet {
            println!("  Browser   : {}", browser);
        }
    }

    axum::serve(listener, app)
        .await
        .expect("StarEdit Portable server exited unexpectedly");
}
