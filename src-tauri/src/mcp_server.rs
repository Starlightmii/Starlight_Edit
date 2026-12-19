use crate::schema::{snap_close_gaps, validate_timeline, StarEditProject};
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

pub struct NativeProjectStore {
    pub project: Option<StarEditProject>,
    pub past: Vec<StarEditProject>,
    pub future: Vec<StarEditProject>,
}

impl NativeProjectStore {
    pub fn new() -> Self {
        Self {
            project: None,
            past: Vec::new(),
            future: Vec::new(),
        }
    }
}

/// Dispatches a JSON-RPC 2.0 MCP request over either `--mcp-stdio` or `127.0.0.1:3001/mcp`.
pub fn handle_mcp_jsonrpc(store: &Arc<Mutex<NativeProjectStore>>, req: &Value) -> Value {
    let id = req.get("id").cloned().unwrap_or(Value::Null);
    let method = req.get("method").and_then(|m| m.as_str()).unwrap_or("");

    match method {
        "initialize" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {
                "protocolVersion": "2025-03-26",
                "serverInfo": { "name": "staredit-studio-rust-mcp", "version": "2.0.0" },
                "capabilities": { "tools": { "listChanged": false } }
            }
        }),
        "tools/list" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {
                "tools": [
                    { "name": "project_get_summary", "description": "Read active .staredit.json summary, markers, and track counts" },
                    { "name": "project_update_settings", "description": "Update title, aspectRatio/dimensions, fps, durationSec, or bpm" },
                    { "name": "timeline_validate", "description": "Check zero-gap invariants and optional autoFixGaps" },
                    { "name": "project_undo", "description": "Undo last transactional edit" },
                    { "name": "project_redo", "description": "Redo transactional edit" },
                    { "name": "marker_add", "description": "Add a named timeline chapter/beat marker" },
                    { "name": "clip_ripple_delete", "description": "Delete a clip and close trailing gap on its track" },
                    { "name": "clip_set_speed_blend", "description": "Adjust clip playback speed (0.1x-8x), reverse flag, and blend mode" },
                    { "name": "color_grade_set", "description": "Update master DaVinci grade parameters" },
                    { "name": "color_apply_lut", "description": "Apply or clear a built-in cinema 3D LUT" },
                    { "name": "audio_mix_set", "description": "Configure EBU R128 loudness target, true peak limit, and sidechain ducking" },
                    { "name": "agent_get_playbook", "description": "Return local-agent production workflow guide and tool index" },
                    { "name": "export_project", "description": "Return validated .staredit.json snapshot for native export" }
                ]
            }
        }),
        "tools/call" => {
            let name = req
                .pointer("/params/name")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let args = req
                .pointer("/params/arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));

            let mut guard = store.lock().unwrap_or_else(|e| e.into_inner());
            let result_payload = match name {
                "project_get_summary" => match &guard.project {
                    Some(p) => json!({
                        "ok": true,
                        "projectId": p.project.id,
                        "title": p.project.title,
                        "width": p.project.width,
                        "height": p.project.height,
                        "fps": p.project.fps,
                        "bpm": p.project.bpm,
                        "durationSec": p.project.duration_sec,
                        "trackCount": p.tracks.len(),
                        "markerCount": p.project.markers.len(),
                        "lutAssetId": p.master_grade.lut_asset_id
                    }),
                    None => json!({ "ok": true, "message": "No project loaded yet in native store." }),
                },
                "project_update_settings" => match guard.project.clone() {
                    Some(mut next) => {
                        if let Some(title) = args.get("title").and_then(|v| v.as_str()) {
                            next.project.title = title.to_string();
                        }
                        if let Some(ratio) = args.get("aspectRatio").and_then(|v| v.as_str()) {
                            match ratio {
                                "16:9" => { next.project.width = 1920; next.project.height = 1080; }
                                "9:16" => { next.project.width = 1080; next.project.height = 1920; }
                                "1:1" => { next.project.width = 1080; next.project.height = 1080; }
                                "21:9" => { next.project.width = 2560; next.project.height = 1080; }
                                _ => {}
                            }
                        }
                        if let Some(w) = args.get("width").and_then(|v| v.as_u64()) {
                            next.project.width = (w as u32).clamp(320, 7680);
                        }
                        if let Some(h) = args.get("height").and_then(|v| v.as_u64()) {
                            next.project.height = (h as u32).clamp(320, 4320);
                        }
                        if let Some(fps) = args.get("fps").and_then(|v| v.as_u64()) {
                            if matches!(fps, 24 | 30 | 60 | 120) {
                                next.project.fps = fps as u32;
                            }
                        }
                        if let Some(bpm) = args.get("bpm").and_then(|v| v.as_f64()) {
                            next.project.bpm = bpm.clamp(40.0, 240.0);
                        }
                        if let Some(prev) = guard.project.replace(next.clone()) {
                            guard.past.push(prev);
                            guard.future.clear();
                        }
                        json!({ "ok": true, "project": next.project })
                    }
                    None => json!({ "ok": false, "error": "No active project" }),
                },
                "timeline_validate" => match guard.project.clone() {
                    Some(mut next) => {
                        let auto_fix = args.get("autoFixGaps").and_then(|v| v.as_bool()).unwrap_or(false);
                        if auto_fix {
                            snap_close_gaps(&mut next);
                            if let Some(prev) = guard.project.replace(next.clone()) {
                                guard.past.push(prev);
                                guard.future.clear();
                            }
                        }
                        let report = validate_timeline(&next);
                        json!({ "ok": true, "report": report })
                    }
                    None => json!({ "ok": false, "error": "No active project" }),
                },
                "project_undo" => {
                    if let Some(prev) = guard.past.pop() {
                        if let Some(curr) = guard.project.replace(prev) {
                            guard.future.push(curr);
                        }
                        json!({ "ok": true, "summary": "Undid last edit" })
                    } else {
                        json!({ "ok": false, "summary": "Undo stack empty" })
                    }
                }
                "project_redo" => {
                    if let Some(next) = guard.future.pop() {
                        if let Some(curr) = guard.project.replace(next) {
                            guard.past.push(curr);
                        }
                        json!({ "ok": true, "summary": "Redid edit" })
                    } else {
                        json!({ "ok": false, "summary": "Redo stack empty" })
                    }
                }
                "marker_add" => match guard.project.clone() {
                    Some(mut next) => {
                        let time_sec = args.get("timeSec").and_then(|v| v.as_f64()).unwrap_or(0.0).max(0.0);
                        let label = args.get("label").and_then(|v| v.as_str()).unwrap_or("Marker").to_string();
                        let color = args.get("color").and_then(|v| v.as_str()).unwrap_or("#38BDF8").to_string();
                        let marker_id = format!("mk_{}", next.project.markers.len() + 1);
                        next.project.markers.push(crate::schema::TimelineMarker {
                            id: marker_id.clone(),
                            time_sec,
                            label: label.clone(),
                            color,
                        });
                        next.project.markers.sort_by(|a, b| a.time_sec.total_cmp(&b.time_sec));
                        if let Some(prev) = guard.project.replace(next) {
                            guard.past.push(prev);
                            guard.future.clear();
                        }
                        json!({ "ok": true, "markerId": marker_id, "timeSec": time_sec, "label": label })
                    }
                    None => json!({ "ok": false, "error": "No active project" }),
                },
                "clip_ripple_delete" => match guard.project.clone() {
                    Some(mut next) => {
                        let clip_id = args.get("clipId").and_then(|v| v.as_str()).unwrap_or("");
                        let mut removed_dur: Option<(usize, f64, f64)> = None;
                        for (t_idx, tr) in next.tracks.iter_mut().enumerate() {
                            if let Some(pos) = tr.clips.iter().position(|c| c.id == clip_id) {
                                let removed = tr.clips.remove(pos);
                                removed_dur = Some((t_idx, removed.start_sec, removed.duration_sec));
                                break;
                            }
                        }
                        if let Some((t_idx, removed_start, dur)) = removed_dur {
                            for clip in &mut next.tracks[t_idx].clips {
                                if clip.start_sec >= removed_start {
                                    clip.start_sec = (clip.start_sec - dur).max(0.0);
                                }
                            }
                            if let Some(prev) = guard.project.replace(next) {
                                guard.past.push(prev);
                                guard.future.clear();
                            }
                            json!({ "ok": true, "clipId": clip_id, "rippledSec": dur })
                        } else {
                            json!({ "ok": false, "error": format!("Clip not found: {}", clip_id) })
                        }
                    }
                    None => json!({ "ok": false, "error": "No active project" }),
                },
                "clip_set_speed_blend" => match guard.project.clone() {
                    Some(mut next) => {
                        let clip_id = args.get("clipId").and_then(|v| v.as_str()).unwrap_or("");
                        let mut found = false;
                        for tr in &mut next.tracks {
                            if let Some(clip) = tr.clips.iter_mut().find(|c| c.id == clip_id) {
                                if let Some(speed) = args.get("speed").and_then(|v| v.as_f64()) {
                                    clip.speed = Some(speed.clamp(0.1, 8.0));
                                }
                                if let Some(rev) = args.get("reversed").and_then(|v| v.as_bool()) {
                                    clip.reversed = Some(rev);
                                }
                                if let Some(blend) = args.get("blendMode").and_then(|v| v.as_str()) {
                                    clip.blend_mode = Some(blend.to_string());
                                }
                                found = true;
                                break;
                            }
                        }
                        if found {
                            if let Some(prev) = guard.project.replace(next) {
                                guard.past.push(prev);
                                guard.future.clear();
                            }
                            json!({ "ok": true, "clipId": clip_id })
                        } else {
                            json!({ "ok": false, "error": format!("Clip not found: {}", clip_id) })
                        }
                    }
                    None => json!({ "ok": false, "error": "No active project" }),
                },
                "color_grade_set" => match guard.project.clone() {
                    Some(mut next) => {
                        if let Some(exp) = args.get("exposure").and_then(|v| v.as_f64()) {
                            next.master_grade.exposure = exp.clamp(-2.0, 2.0);
                        }
                        if let Some(con) = args.get("contrast").and_then(|v| v.as_f64()) {
                            next.master_grade.contrast = con.clamp(0.5, 1.8);
                        }
                        if let Some(sat) = args.get("saturation").and_then(|v| v.as_f64()) {
                            next.master_grade.saturation = sat.clamp(0.0, 2.0);
                        }
                        if let Some(vig) = args.get("vignette").and_then(|v| v.as_f64()) {
                            next.master_grade.vignette = vig.clamp(0.0, 1.0);
                        }
                        let grade_out = next.master_grade.clone();
                        if let Some(prev) = guard.project.replace(next) {
                            guard.past.push(prev);
                            guard.future.clear();
                        }
                        json!({ "ok": true, "masterGrade": grade_out })
                    }
                    None => json!({ "ok": false, "error": "No active project" }),
                },
                "color_apply_lut" => match guard.project.clone() {
                    Some(mut next) => {
                        let lut_id = args.get("lutAssetId").and_then(|v| v.as_str()).map(|s| s.to_string());
                        next.master_grade.lut_asset_id = lut_id.clone();
                        if let Some(prev) = guard.project.replace(next) {
                            guard.past.push(prev);
                            guard.future.clear();
                        }
                        json!({ "ok": true, "lutAssetId": lut_id })
                    }
                    None => json!({ "ok": false, "error": "No active project" }),
                },
                "audio_mix_set" => match guard.project.clone() {
                    Some(mut next) => {
                        if let Some(obj) = next.audio_master.as_object_mut() {
                            if let Some(lufs) = args.get("targetLufs").and_then(|v| v.as_f64()) {
                                obj.insert("targetLufs".to_string(), json!(lufs.clamp(-24.0, -6.0)));
                            }
                            if let Some(tp) = args.get("truePeakLimitDb").and_then(|v| v.as_f64()) {
                                obj.insert("truePeakLimitDb".to_string(), json!(tp.clamp(-6.0, 0.0)));
                            }
                            if let Some(duck) = args.get("sidechainDucking").and_then(|v| v.as_bool()) {
                                obj.insert("sidechainDucking".to_string(), json!(duck));
                            }
                        }
                        let audio_out = next.audio_master.clone();
                        if let Some(prev) = guard.project.replace(next) {
                            guard.past.push(prev);
                            guard.future.clear();
                        }
                        json!({ "ok": true, "audioMaster": audio_out })
                    }
                    None => json!({ "ok": false, "error": "No active project" }),
                },
                "agent_get_playbook" => json!({
                    "ok": true,
                    "transport": "127.0.0.1:3001/mcp or --mcp-stdio",
                    "goldenLoop": [
                        "project_get_summary",
                        "mutate timeline / audio / LUT",
                        "timeline_validate(autoFixGaps:true)",
                        "export_project"
                    ]
                }),
                "export_project" => match &guard.project {
                    Some(p) => json!({ "ok": true, "format": "staredit_json", "project": p }),
                    None => json!({ "ok": false, "error": "No active project" }),
                },
                _ => json!({ "ok": false, "error": format!("Unknown native MCP tool: {}", name) }),
            };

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

/// Runs headless newline-delimited JSON-RPC 2.0 MCP loop on stdin/stdout (`--mcp-stdio`).
pub fn run_stdio_mcp_loop(store: Arc<Mutex<NativeProjectStore>>) {
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    for line in stdin.lock().lines().map_while(Result::ok) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let resp = match serde_json::from_str::<Value>(trimmed) {
            Ok(req) => handle_mcp_jsonrpc(&store, &req),
            Err(err) => json!({
                "jsonrpc": "2.0",
                "id": Value::Null,
                "error": { "code": -32700, "message": format!("Parse error: {}", err) }
            }),
        };
        let _ = writeln!(stdout, "{}", resp);
        let _ = stdout.flush();
    }
}

/// Spawns embedded Streamable HTTP MCP server bound strictly to loopback `127.0.0.1:3001/mcp`.
pub async fn spawn_loopback_http_mcp(store: Arc<Mutex<NativeProjectStore>>, port: u16) {
    let addr = format!("127.0.0.1:{}", port);
    let Ok(listener) = TcpListener::bind(&addr).await else {
        return;
    };
    loop {
        let Ok((mut socket, _)) = listener.accept().await else {
            continue;
        };
        let store_ref = Arc::clone(&store);
        tokio::spawn(async move {
            let mut data = Vec::with_capacity(4096);
            let mut chunk = [0u8; 8192];
            let mut header_end: Option<usize> = None;
            let mut expected_len: usize = 0;

            loop {
                let Ok(n) = socket.read(&mut chunk).await else {
                    return;
                };
                if n == 0 {
                    break;
                }
                data.extend_from_slice(&chunk[..n]);
                if data.len() > 10 * 1024 * 1024 {
                    break;
                }
                if header_end.is_none() {
                    if let Some(pos) = data.windows(4).position(|w| w == b"\r\n\r\n") {
                        let end_idx = pos + 4;
                        header_end = Some(end_idx);
                        let hdr_str = String::from_utf8_lossy(&data[..pos]);
                        for line in hdr_str.lines() {
                            if let Some((k, v)) = line.split_once(':') {
                                if k.trim().eq_ignore_ascii_case("content-length") {
                                    expected_len = v.trim().parse::<usize>().unwrap_or(0);
                                }
                            }
                        }
                    }
                }
                if let Some(end_idx) = header_end {
                    if data.len() >= end_idx + expected_len {
                        break;
                    }
                }
            }

            let Some(end_idx) = header_end else {
                return;
            };
            let head = String::from_utf8_lossy(&data[..end_idx]);
            if head.starts_with("OPTIONS ") {
                let preflight = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n\r\n";
                let _ = socket.write_all(preflight.as_bytes()).await;
                return;
            }
            let body_slice = &data[end_idx..data.len().min(end_idx + expected_len)];
            let body = String::from_utf8_lossy(body_slice);
            let body_trimmed = body.trim().trim_start_matches('\u{feff}');
            let resp_json = match serde_json::from_str::<Value>(body_trimmed) {
                Ok(req) => handle_mcp_jsonrpc(&store_ref, &req),
                Err(_) => json!({ "ok": true, "service": "staredit-studio-rust-mcp", "endpoint": "/mcp" }),
            };
            let payload = resp_json.to_string();
            let http_resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                payload.len(),
                payload
            );
            let _ = socket.write_all(http_resp.as_bytes()).await;
        });
    }
}
