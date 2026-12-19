/**
 * Generates truly self-contained, single-file portable launchers for:
 *  - ALL Linux distributions (Arch, Ubuntu, Debian, Fedora, Mint, openSUSE, WSL): `staredit-linux.sh`
 *  - ALL Windows 10 / 11 PCs: `StarEdit-Windows.cmd`
 *
 * Each generated file embeds the entire compiled single-file HTML video editor (React + TypeScript +
 * WebGPU/WebGL2 + Three.js) inside ONE single file, supports running WITH WebUI or WITHOUT WebUI
 * (`--mode webui | headless | mcp-stdio | mcp-http | check`), and starts an embedded local HTTP +
 * JSON-RPC 2.0 MCP server with zero installers or Node.js required.
 */

export function generateLinuxSingleFileLauncher(
  embeddedHtml: string,
  demoProjectJson?: string,
): string {
  const b64 = Buffer.from(embeddedHtml, 'utf-8').toString('base64');
  // Wrap base64 neatly at 100 chars per line for clean POSIX tool compatibility
  const wrappedB64 = b64.replace(/.{1,100}/g, '$&\n').trimEnd();
  const demoB64 = demoProjectJson
    ? Buffer.from(demoProjectJson, 'utf-8').toString('base64')
    : '';

  return `#!/usr/bin/env bash
# ==============================================================================
# StarEdit Studio v2.0 — All-Linux Single-File Portable Launcher
# Works on Arch, Ubuntu, Debian, Fedora, Mint, openSUSE, NixOS & WSL.
# Embeds the full React+TypeScript GPU Video Editor + local MCP Server in 1 file.
#
# Usage:
#   chmod +x staredit-linux.sh && ./staredit-linux.sh
#   ./staredit-linux.sh --mode headless --port 3000
#   ./staredit-linux.sh --mode mcp-stdio
#   ./staredit-linux.sh --help
# ==============================================================================
set -euo pipefail

SCRIPT_PATH="$(readlink -f "$0" 2>/dev/null || echo "$0")"
SCRIPT_DIR="$(dirname "$SCRIPT_PATH")"

# If a compiled native Rust binary exists right next to this script, hand off directly!
ARCH="$(uname -m 2>/dev/null || echo unknown)"
if [ "$ARCH" = "x86_64" ] && [ -x "$SCRIPT_DIR/staredit-linux-static-x86_64" ]; then
  exec "$SCRIPT_DIR/staredit-linux-static-x86_64" "$@"
elif [ "$ARCH" = "x86_64" ] && [ -x "$SCRIPT_DIR/staredit-linux-x86_64" ]; then
  exec "$SCRIPT_DIR/staredit-linux-x86_64" "$@"
elif { [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; } && [ -x "$SCRIPT_DIR/staredit-linux-aarch64" ]; then
  exec "$SCRIPT_DIR/staredit-linux-aarch64" "$@"
elif { [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; } && [ -x "$SCRIPT_DIR/staredit-linux-arm64" ]; then
  exec "$SCRIPT_DIR/staredit-linux-arm64" "$@"
elif [ -x "$SCRIPT_DIR/staredit-portable" ]; then
  exec "$SCRIPT_DIR/staredit-portable" "$@"
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Error: python3 not found. Either install python3 or run the compiled Rust binary (staredit-linux-x86_64)." >&2
  exit 1
fi

exec python3 - "$SCRIPT_PATH" "$@" <<'__STAREDIT_PY_END__'
import base64
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

VERSION = "2.0.0"
WIN_RESERVED_NAMES = {"CON", "PRN", "AUX", "NUL"} | {f"COM{i}" for i in range(1, 10)} | {f"LPT{i}" for i in range(1, 10)}

def resolve_home_dir():
    try:
        return Path.home()
    except (RuntimeError, KeyError):
        xdg = os.environ.get("XDG_DATA_HOME") or os.environ.get("TMPDIR")
        return Path(xdg) if xdg else Path(os.getcwd())

def format_url_host(host):
    clean = host.strip("[]")
    if clean in ("0.0.0.0", "::"):
        return "127.0.0.1" if clean == "0.0.0.0" else "[::1]"
    if ":" in clean:
        return f"[{clean}]"
    return clean

def print_help():
    print(f"""StarEdit Studio v{VERSION} — All-Linux Single-File Portable App

USAGE:
  ./staredit-linux.sh [OPTIONS]

START MODES:
  --mode <MODE>        webui (default) | headless | mcp-stdio | mcp-http | check
  --headless           Alias for --mode headless (runs backend + MCP with NO WebUI)
  --no-webui           Disable embedded HTML WebUI
  --mcp-stdio          Pure stdin/stdout JSON-RPC 2.0 MCP mode (zero network ports)
  --mcp-only           Alias for --mode mcp-http

PARAMETERS:
  --host <ADDR>        Bind address (default: 127.0.0.1; 0.0.0.0 for LAN; ::1 for IPv6)
  --port <PORT>        Preferred port (default: 3000)
  --strict-port        Fail if --port is busy instead of auto-picking next free port
  --workspace <DIR>    Projects folder (default: ~/StarEditProjects)
  --project <ID>       Default project slug
  --no-browser         Serve WebUI without auto-opening browser
  --no-terminal        Disable shell exec API endpoint
  --allow-cors         Add Access-Control-Allow-Origin: *
  --quiet              Minimal output
  --json               JSON output for --mode check
  -v, --version        Show version
  -h, --help           Show help
""")

def parse_args(argv):
    cfg = {
        "mode": "webui",
        "host": "127.0.0.1",
        "port": 3000,
        "strict_port": False,
        "workspace": str(resolve_home_dir() / "StarEditProjects"),
        "project": "staredit-intro",
        "open_browser": True,
        "allow_terminal": True,
        "allow_cors": False,
        "quiet": False,
        "json": False,
    }
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ("-h", "--help"):
            print_help()
            sys.exit(0)
        elif a in ("-v", "--version"):
            print(f"staredit-linux-portable {VERSION}")
            sys.exit(0)
        elif a == "--mode" and i + 1 < len(argv):
            cfg["mode"] = argv[i + 1].lower()
            i += 2
        elif a in ("--headless", "--no-webui"):
            cfg["mode"] = "headless"
            cfg["open_browser"] = False
            i += 1
        elif a == "--mcp-stdio":
            cfg["mode"] = "mcp-stdio"
            cfg["open_browser"] = False
            i += 1
        elif a == "--mcp-only":
            cfg["mode"] = "mcp-http"
            cfg["open_browser"] = False
            i += 1
        elif a == "--host" and i + 1 < len(argv):
            cfg["host"] = argv[i + 1].strip() or "127.0.0.1"
            i += 2
        elif a == "--port" and i + 1 < len(argv):
            raw_port = argv[i + 1]
            try:
                p = int(raw_port)
            except ValueError:
                sys.stderr.write(f"Invalid --port value: {raw_port}\\n")
                sys.exit(1)
            if p < 1 or p > 65535:
                sys.stderr.write(f"Port out of range (1-65535): {p}\\n")
                sys.exit(1)
            cfg["port"] = p
            i += 2
        elif a == "--strict-port":
            cfg["strict_port"] = True
            i += 1
        elif a == "--workspace" and i + 1 < len(argv):
            cfg["workspace"] = os.path.expanduser(argv[i + 1])
            i += 2
        elif a == "--project" and i + 1 < len(argv):
            cfg["project"] = argv[i + 1]
            i += 2
        elif a == "--no-browser":
            cfg["open_browser"] = False
            i += 1
        elif a == "--no-terminal":
            cfg["allow_terminal"] = False
            i += 1
        elif a == "--allow-cors":
            cfg["allow_cors"] = True
            i += 1
        elif a == "--quiet":
            cfg["quiet"] = True
            i += 1
        elif a == "--json":
            cfg["json"] = True
            i += 1
        else:
            i += 1
    if cfg["mode"] != "webui":
        cfg["open_browser"] = False
    return cfg

def extract_embedded_html(script_path):
    marker = "__STAREDIT_HTML_BASE64__"
    raw = Path(script_path).read_text(encoding="utf-8", errors="ignore")
    idx = raw.rfind(marker)
    if idx == -1:
        return b"<!doctype html><html><body><h2>StarEdit Portable</h2></body></html>"
    b64_data = raw[idx + len(marker):].strip()
    return base64.b64decode("".join(b64_data.split()))

EMBEDDED_DEMO_PROJECT_B64 = "${demoB64}"

def default_project(pid, title="StarEdit Studio — App Showcase"):
    if EMBEDDED_DEMO_PROJECT_B64:
        try:
            doc = json.loads(base64.b64decode(EMBEDDED_DEMO_PROJECT_B64).decode("utf-8"))
            if isinstance(doc, dict):
                doc.setdefault("project", {})["id"] = pid
                if title and pid != "staredit-intro":
                    doc["project"]["title"] = title
            return doc
        except Exception:
            pass
    return {
        "schemaVersion": "2.0.0",
        "project": {
            "id": pid, "title": title, "width": 1920, "height": 1080,
            "fps": 30, "durationSec": 15.0, "bpm": 120, "markers": []
        },
        "assets": [],
        "tracks": [
            {"id": "track_bg", "name": "Backdrop Shaders", "kind": "visual", "zIndex": 0, "muted": False, "solo": False, "locked": False, "gainDb": 0, "clips": [
                {"id": "bg_01", "name": "01 Obsidian Void", "kind": "shader", "startSec": 0.0, "durationSec": 15.0, "preset": "obsidian_void"}
            ]},
            {"id": "track_fg", "name": "Motion Graphics", "kind": "visual", "zIndex": 1, "muted": False, "solo": False, "locked": False, "gainDb": 0, "clips": [
                {"id": "hero_title", "name": "Hero Title", "kind": "template", "startSec": 0.0, "durationSec": 6.0, "templateId": "kinetic_headline_slam",
                 "props": {"eyebrow": "STAREDIT PORTABLE · ALL LINUX", "line1": "ONE FILE.", "line2": "START EDITING.", "accentColor": "#FF6B35"}}
            ]}
        ],
        "audioMaster": {"targetLufs": -14, "truePeakDb": -1, "sidechainDucking": True, "duckAmountDb": -8, "masterGainDb": 0},
        "masterGrade": {"exposure": 0, "contrast": 1.05, "saturation": 1.08, "temperature": 0, "vignette": 0.18}
    }

def sanitize_pid(raw_pid):
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "-", str(raw_pid or "").strip()).strip("-_.")
    cleaned = cleaned[:80] if cleaned else "staredit-intro"
    if cleaned.upper() in WIN_RESERVED_NAMES:
        cleaned = f"proj-{cleaned.lower()}"
    return cleaned

def write_text_atomic(path_obj, text):
    parent = path_obj.parent
    parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".staredit-tmp-", suffix=".json", dir=str(parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\\n") as f:
            f.write(text)
        os.replace(tmp_name, str(path_obj))
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise

def load_or_init_project(ws_root, pid):
    safe_pid = sanitize_pid(pid)
    pdir = Path(ws_root) / safe_pid
    pdir.mkdir(parents=True, exist_ok=True)
    pfile = pdir / "project.staredit.json"
    if pfile.exists():
        try:
            return json.loads(pfile.read_text(encoding="utf-8-sig"))
        except Exception:
            pass
    doc = default_project(safe_pid)
    write_text_atomic(pfile, json.dumps(doc, indent=2))
    return doc

def bootstrap_workspace(ws_root, default_pid="staredit-intro"):
    root = Path(ws_root)
    root.mkdir(parents=True, exist_ok=True)
    registry = {}
    for entry in sorted(root.iterdir()):
        if not entry.is_dir():
            continue
        pfile = entry / "project.staredit.json"
        if pfile.exists():
            try:
                doc = json.loads(pfile.read_text(encoding="utf-8-sig"))
                if isinstance(doc, dict):
                    registry[entry.name] = doc
            except Exception:
                continue
    # Always ensure the full 7-scene StarEdit Showcase demo project exists in registry
    if "staredit-intro" not in registry:
        registry["staredit-intro"] = load_or_init_project(root, "staredit-intro")
    safe_default = sanitize_pid(default_pid)
    if safe_default not in registry:
        registry[safe_default] = load_or_init_project(root, safe_default)
    return registry

def list_workspace_projects(ws_root, default_pid="staredit-intro"):
    registry = bootstrap_workspace(ws_root, default_pid)
    items = []
    for pid, doc in registry.items():
        p = doc.get("project", {}) if isinstance(doc, dict) else {}
        items.append({
            "id": pid,
            "title": p.get("title", pid),
            "width": p.get("width", 1920),
            "height": p.get("height", 1080),
            "fps": p.get("fps", 30),
            "activeWindows": 1,
        })
    return items

def project_exists_on_disk(ws_root, pid):
    safe_pid = sanitize_pid(pid)
    if safe_pid != pid:
        return False
    return (Path(ws_root) / safe_pid / "project.staredit.json").exists()

def save_project(ws_root, pid, doc):
    safe_pid = sanitize_pid(pid)
    pdir = Path(ws_root) / safe_pid
    write_text_atomic(pdir / "project.staredit.json", json.dumps(doc, indent=2))

ALLOWED_ASSET_EXTS = {
    ".mp4": ("video", "video/mp4"),
    ".webm": ("video", "video/webm"),
    ".mov": ("video", "video/quicktime"),
    ".png": ("image", "image/png"),
    ".jpg": ("image", "image/jpeg"),
    ".jpeg": ("image", "image/jpeg"),
    ".webp": ("image", "image/webp"),
    ".wav": ("audio", "audio/wav"),
    ".mp3": ("audio", "audio/mpeg"),
    ".ogg": ("audio", "audio/ogg"),
    ".glb": ("gltf", "model/gltf-binary"),
    ".gltf": ("gltf", "model/gltf+json"),
    ".cube": ("lut3d", "text/plain; charset=utf-8"),
    ".woff2": ("font", "font/woff2"),
    ".ttf": ("font", "font/ttf"),
}

def resolve_ws_path(ws_root, rel_path):
    root_resolved = Path(ws_root).resolve()
    raw = str(rel_path or "").strip()
    if "\\x00" in raw or "\\0" in raw:
        raise ValueError("Invalid path: null byte")
    norm = raw.replace("\\\\", "/").lstrip("/")
    if os.path.isabs(raw) or re.match(r"^[a-zA-Z]:", raw):
        raise ValueError("Absolute paths are not allowed outside workspace")
    cand = (root_resolved / (norm if norm else ".")).resolve()
    cand.relative_to(root_resolved)
    rel_out = cand.relative_to(root_resolved).as_posix()
    return cand, ("" if rel_out == "." else rel_out)

def sanitize_asset_name(raw_name):
    base = re.split(r"[/\\\\]", str(raw_name or "").strip())[-1]
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", base)
    cleaned = re.sub(r"_+", "_", cleaned).lstrip(".").rstrip(". ")
    if not cleaned:
        cleaned = f"asset_{int(time.time())}.bin"
    dot = cleaned.find(".")
    stem = cleaned[:dot] if dot >= 0 else cleaned
    ext = cleaned[dot:] if dot >= 0 else ""
    if stem.upper() in WIN_RESERVED_NAMES:
        cleaned = f"file_{stem}{ext}"
    ext_lower = Path(cleaned).suffix.lower()
    asset_meta = ALLOWED_ASSET_EXTS.get(ext_lower)
    return cleaned, asset_meta

def handle_mcp(req, ws_root, pid):
    rid = req.get("id")
    method = req.get("method", "")
    if method == "initialize":
        return {"jsonrpc": "2.0", "id": rid, "result": {
            "protocolVersion": "2025-03-26",
            "serverInfo": {"name": "staredit-linux-portable-mcp", "version": VERSION},
            "capabilities": {"tools": {"listChanged": False}}
        }}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": rid, "result": {"tools": [
            {"name": "project_get_summary", "description": "Read active .staredit.json project summary"},
            {"name": "project_update_settings", "description": "Update title, aspectRatio, fps, durationSec, bpm"},
            {"name": "marker_add", "description": "Add a timeline marker"},
            {"name": "export_project", "description": "Return project JSON snapshot"}
        ]}}
    if method == "tools/call":
        params = req.get("params") or {}
        name = params.get("name", "")
        args = params.get("arguments") or {}
        doc = load_or_init_project(ws_root, pid)
        if name == "project_get_summary":
            payload = {"ok": True, "projectId": pid, "project": doc.get("project"), "trackCount": len(doc.get("tracks", []))}
        elif name == "project_update_settings":
            p = doc.setdefault("project", {})
            if "title" in args: p["title"] = str(args["title"])
            if args.get("aspectRatio") == "9:16": p["width"], p["height"] = 1080, 1920
            elif args.get("aspectRatio") == "16:9": p["width"], p["height"] = 1920, 1080
            elif args.get("aspectRatio") == "1:1": p["width"], p["height"] = 1080, 1080
            if "fps" in args:
                try:
                    p["fps"] = max(12, min(120, int(args["fps"])))
                except (TypeError, ValueError):
                    pass
            save_project(ws_root, pid, doc)
            payload = {"ok": True, "project": p}
        elif name == "marker_add":
            markers = doc.setdefault("project", {}).setdefault("markers", [])
            mk = {"id": f"mk_{len(markers)+1}", "timeSec": float(args.get("timeSec", 0)), "label": str(args.get("label", "Marker")), "color": "#38BDF8"}
            markers.append(mk)
            save_project(ws_root, pid, doc)
            payload = {"ok": True, "marker": mk}
        elif name == "export_project":
            payload = {"ok": True, "project": doc}
        else:
            payload = {"ok": False, "error": f"Unknown tool: {name}"}
        return {"jsonrpc": "2.0", "id": rid, "result": {"content": [{"type": "text", "text": json.dumps(payload)}]}}
    return {"jsonrpc": "2.0", "id": rid, "error": {"code": -32601, "message": f"Method not found: {method}"}}

def main():
    script_path = sys.argv[1]
    cfg = parse_args(sys.argv[2:])
    cfg["project"] = sanitize_pid(cfg["project"])
    html_bytes = extract_embedded_html(script_path)
    ffmpeg_path = shutil.which("ffmpeg")

    bootstrap_workspace(cfg["workspace"], cfg["project"])

    if cfg["mode"] == "check":
        projects = list_workspace_projects(cfg["workspace"], cfg["project"])
        info = {
            "ok": True, "app": "staredit-linux-portable", "version": VERSION,
            "workspace": cfg["workspace"], "embeddedHtmlBytes": len(html_bytes),
            "demoProjectReady": bool(EMBEDDED_DEMO_PROJECT_B64),
            "projectCount": len(projects),
            "ffmpegAvailable": bool(ffmpeg_path), "ffmpegPath": ffmpeg_path
        }
        print(json.dumps(info, indent=2) if cfg["json"] else
              f"StarEdit Linux Portable v{VERSION}\\n  HTML: {len(html_bytes)//1024} KB\\n  Projects: {len(projects)}\\n  Workspace: {cfg['workspace']}\\n  FFmpeg: {'ready' if ffmpeg_path else 'not found'}")
        return

    if cfg["mode"] == "mcp-stdio":
        for line in sys.stdin:
            s = line.lstrip("\ufeff").strip()
            if not s:
                continue
            try:
                resp = handle_mcp(json.loads(s), cfg["workspace"], cfg["project"])
            except Exception as exc:
                resp = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": str(exc)}}
            sys.stdout.write(json.dumps(resp) + "\\n")
            sys.stdout.flush()
        return

    class ReusableHTTPServer(ThreadingHTTPServer):
        allow_reuse_address = True
        daemon_threads = True

    class ReusableHTTPServerV6(ReusableHTTPServer):
        address_family = socket.AF_INET6

    def can_open_gui_browser():
        if sys.platform == "darwin":
            return True
        return bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY") or os.environ.get("WSL_DISTRO_NAME"))

    url_host = format_url_host(cfg["host"])

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            if not cfg["quiet"]:
                super().log_message(fmt, *args)

        def send_json(self, obj, code=200, head_only=False):
            data = json.dumps(obj).encode("utf-8")
            try:
                self.send_response(code)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                if cfg["allow_cors"]:
                    self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                if not head_only:
                    self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass

        def _read_json_body(self):
            raw_len = self.headers.get("Content-Length", "0")
            try:
                length = int(raw_len)
            except ValueError:
                return None, "Invalid Content-Length header"
            if length < 0 or length > 25 * 1024 * 1024:
                return None, "Request body exceeds size limit"
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                text = raw.decode("utf-8-sig")
                return (json.loads(text) if text.strip() else {}), None
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                return None, f"Invalid JSON body: {exc}"

        def do_OPTIONS(self):
            try:
                self.send_response(204)
                if cfg["allow_cors"]:
                    self.send_header("Access-Control-Allow-Origin", "*")
                    self.send_header("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, OPTIONS")
                    self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-StarEdit-Project")
                self.end_headers()
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass

        def do_HEAD(self):
            parsed = urlparse(self.path)
            if parsed.path == "/":
                try:
                    if cfg["mode"] in ("headless", "mcp-http"):
                        return self.send_json({"ok": True, "mode": cfg["mode"], "webui": False, "mcpUrl": f"http://{url_host}:{actual_port}/mcp"}, head_only=True)
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    if cfg["allow_cors"]:
                        self.send_header("Access-Control-Allow-Origin", "*")
                    self.send_header("Content-Length", str(len(html_bytes)))
                    self.end_headers()
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass
                return
            if parsed.path == "/api/health":
                projects = list_workspace_projects(cfg["workspace"], cfg["project"])
                return self.send_json({"ok": True, "service": "StarEdit Studio v2.0", "projectCount": len(projects)}, head_only=True)
            self.send_json({"ok": False, "error": "Not found"}, 404, head_only=True)

        def do_GET(self):
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            pid = (qs.get("project") or [cfg["project"]])[0]
            if parsed.path == "/":
                if cfg["mode"] in ("headless", "mcp-http"):
                    return self.send_json({"ok": True, "mode": cfg["mode"], "webui": False, "mcpUrl": f"http://{url_host}:{actual_port}/mcp"})
                try:
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    if cfg["allow_cors"]:
                        self.send_header("Access-Control-Allow-Origin", "*")
                    self.send_header("Content-Length", str(len(html_bytes)))
                    self.end_headers()
                    self.wfile.write(html_bytes)
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass
                return
            if parsed.path == "/api/health":
                projects = list_workspace_projects(cfg["workspace"], cfg["project"])
                return self.send_json({
                    "ok": True,
                    "service": "StarEdit Studio v2.0",
                    "runtime": "linux-singlefile-portable",
                    "version": VERSION,
                    "mcpEndpoint": "/mcp",
                    "projectCount": len(projects),
                    "defaultProject": cfg["project"],
                    "demoProjectReady": bool(EMBEDDED_DEMO_PROJECT_B64),
                    "ffmpegAvailable": bool(ffmpeg_path),
                })
            if parsed.path == "/api/portable/status":
                return self.send_json({
                    "ok": True, "runtime": "linux-singlefile-portable", "mode": cfg["mode"],
                    "singleFileHtmlReady": True, "singleFileHtmlBytes": len(html_bytes),
                    "demoProjectReady": bool(EMBEDDED_DEMO_PROJECT_B64),
                    "localMcpUrl": f"http://{url_host}:{actual_port}/mcp",
                    "ffmpegAvailable": bool(ffmpeg_path)
                })
            if parsed.path == "/api/projects":
                return self.send_json({"ok": True, "projects": list_workspace_projects(cfg["workspace"], cfg["project"])})
            if parsed.path == "/api/workspace/info":
                safe_pid = sanitize_pid(pid)
                pdir = Path(cfg["workspace"]) / safe_pid
                pdir.mkdir(parents=True, exist_ok=True)
                load_or_init_project(cfg["workspace"], safe_pid)
                files = []
                for item in sorted(pdir.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower())):
                    files.append({
                        "name": item.name,
                        "relativePath": f"{safe_pid}/{item.name}",
                        "kind": "directory" if item.is_dir() else "file",
                        "sizeBytes": 0 if item.is_dir() else item.stat().st_size,
                    })
                return self.send_json({
                    "ok": True,
                    "projectId": safe_pid,
                    "cwd": f"~/StarEditProjects/{safe_pid}",
                    "projectFile": "project.staredit.json",
                    "mcpUrl": f"http://{url_host}:{actual_port}/mcp?project={safe_pid}",
                    "activeWindows": 1,
                    "files": files,
                })
            if parsed.path == "/api/terminal/ls":
                rel_cwd = (qs.get("cwd") or [""])[0]
                try:
                    target_dir, norm_rel = resolve_ws_path(cfg["workspace"], rel_cwd)
                    if not target_dir.is_dir():
                        return self.send_json({"ok": False, "error": "Directory not found"}, 404)
                    items = []
                    for entry in sorted(target_dir.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower())):
                        rel_entry = f"{norm_rel}/{entry.name}" if norm_rel else entry.name
                        items.append({
                            "name": entry.name,
                            "relativePath": rel_entry,
                            "kind": "directory" if entry.is_dir() else "file",
                            "sizeBytes": 0 if entry.is_dir() else entry.stat().st_size,
                        })
                    return self.send_json({"ok": True, "relCwd": norm_rel, "files": items})
                except ValueError as exc:
                    return self.send_json({"ok": False, "error": str(exc)}, 400)
            if parsed.path == "/api/terminal/file":
                rel_path = (qs.get("path") or [""])[0]
                if not rel_path:
                    return self.send_json({"ok": False, "error": "Missing path parameter"}, 400)
                try:
                    fpath, norm_rel = resolve_ws_path(cfg["workspace"], rel_path)
                    if not fpath.is_file():
                        return self.send_json({"ok": False, "error": "File not found"}, 404)
                    content = fpath.read_text(encoding="utf-8-sig")
                    return self.send_json({"ok": True, "relativePath": norm_rel, "content": content})
                except (ValueError, UnicodeDecodeError) as exc:
                    return self.send_json({"ok": False, "error": str(exc)}, 400)
            if parsed.path.startswith("/api/assets/file/"):
                parts = [p for p in parsed.path[len("/api/assets/file/"):].split("/") if p]
                if len(parts) != 2:
                    return self.send_json({"ok": False, "error": "Invalid asset path"}, 400)
                safe_proj = sanitize_pid(parts[0])
                safe_file, meta = sanitize_asset_name(parts[1])
                try:
                    fpath, _ = resolve_ws_path(cfg["workspace"], f"{safe_proj}/assets/{safe_file}")
                    if not fpath.is_file():
                        return self.send_json({"ok": False, "error": "Asset not found"}, 404)
                    data = fpath.read_bytes()
                    ctype = meta[1] if meta else "application/octet-stream"
                    self.send_response(200)
                    self.send_header("Content-Type", ctype)
                    if cfg["allow_cors"]:
                        self.send_header("Access-Control-Allow-Origin", "*")
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                    return
                except (ValueError, BrokenPipeError, ConnectionResetError, OSError):
                    return
            if parsed.path == "/api/state":
                requested = (qs.get("project") or [None])[0]
                if requested is not None and not project_exists_on_disk(cfg["workspace"], requested):
                    if requested != "staredit-intro" and requested != cfg["project"]:
                        return self.send_json({"ok": False, "error": f"Project not found: {requested}"}, 404)
                return self.send_json({"ok": True, "projectId": sanitize_pid(pid), "project": load_or_init_project(cfg["workspace"], pid)})
            if parsed.path == "/api/native/capabilities":
                return self.send_json({"ok": True, "capabilities": {"ffmpegAvailable": bool(ffmpeg_path), "availableEncoders": ["libx264"] if ffmpeg_path else [], "recommendedEncoder": "libx264"}})
            if parsed.path == "/api/events":
                requested = (qs.get("project") or [None])[0]
                if requested is not None and not project_exists_on_disk(cfg["workspace"], requested):
                    return self.send_json({"ok": False, "error": f"Project not found: {requested}"}, 404)
                try:
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                    self.send_header("Cache-Control", "no-cache")
                    self.send_header("Connection", "keep-alive")
                    if cfg["allow_cors"]:
                        self.send_header("Access-Control-Allow-Origin", "*")
                    self.end_headers()
                    init_payload = json.dumps({"ok": True, "projectId": pid, "activeWindows": 1})
                    self.wfile.write(f"event: connected\\ndata: {init_payload}\\n\\n".encode("utf-8"))
                    self.wfile.flush()
                    # Hold SSE stream open with gentle keepalive pings so EventSource does not reconnect every 3s
                    while True:
                        time.sleep(15)
                        self.wfile.write(b": ping\\n\\n")
                        self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass
                return
            self.send_json({"ok": False, "error": "Not found"}, 404)

        def do_PUT(self):
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            pid = (qs.get("project") or [cfg["project"]])[0]
            body, err = self._read_json_body()
            if err:
                return self.send_json({"ok": False, "error": err}, 400)
            if parsed.path == "/api/state":
                if not isinstance(body, dict):
                    return self.send_json({"ok": False, "error": "Expected JSON object"}, 400)
                doc = body.get("project") or body
                save_project(cfg["workspace"], pid, doc)
                return self.send_json({"ok": True, "projectId": sanitize_pid(pid)})
            if parsed.path == "/api/terminal/file":
                if not isinstance(body, dict) or not isinstance(body.get("path"), str) or not isinstance(body.get("content"), str):
                    return self.send_json({"ok": False, "error": "Valid path and content fields required"}, 400)
                try:
                    fpath, norm_rel = resolve_ws_path(cfg["workspace"], body["path"])
                    content = body["content"]
                    mutated_proj = None
                    if norm_rel.endswith("project.staredit.json"):
                        parsed_proj = json.loads(content.lstrip("\\ufeff"))
                        if not isinstance(parsed_proj, dict) or "project" not in parsed_proj:
                            return self.send_json({"ok": False, "error": "Invalid project.staredit.json structure"}, 400)
                        mutated_proj = parsed_proj
                    write_text_atomic(fpath, content)
                    return self.send_json({
                        "ok": True,
                        "relativePath": norm_rel,
                        "mutatedProject": bool(mutated_proj),
                        "project": mutated_proj,
                    })
                except (ValueError, json.JSONDecodeError) as exc:
                    return self.send_json({"ok": False, "error": str(exc)}, 400)
            self.send_json({"ok": False, "error": "Not found"}, 404)

        def do_POST(self):
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            pid = (qs.get("project") or [cfg["project"]])[0]
            body, err = self._read_json_body()
            if err:
                return self.send_json({"ok": False, "error": err}, 400)
            if not isinstance(body, dict):
                return self.send_json({"ok": False, "error": "Expected JSON object"}, 400)
            if parsed.path == "/api/projects":
                title = str(body.get("title", "Untitled Project")).strip()[:80] or "Untitled Project"
                base_slug = sanitize_pid(title.lower().replace(" ", "-"))
                slug = base_slug
                suffix = 2
                while project_exists_on_disk(cfg["workspace"], slug):
                    slug = f"{base_slug[:42]}-{suffix}"
                    suffix += 1
                doc = default_project(slug, title)
                doc.setdefault("project", {})["id"] = slug
                doc["project"]["title"] = title
                save_project(cfg["workspace"], slug, doc)
                return self.send_json({"ok": True, "project": {"id": slug, "title": title}, "projects": list_workspace_projects(cfg["workspace"], cfg["project"])}, 201)
            if parsed.path == "/api/assets/upload":
                target_pid = sanitize_pid(body.get("projectId") or pid)
                raw_name = str(body.get("filename") or "")
                raw_b64 = str(body.get("dataBase64") or "")
                safe_name, meta = sanitize_asset_name(raw_name)
                if not meta or not raw_b64:
                    return self.send_json({"ok": False, "error": "Unsupported extension or empty asset payload"}, 400)
                if "," in raw_b64 and raw_b64.startswith("data:"):
                    raw_b64 = raw_b64.split(",", 1)[1]
                try:
                    raw_bytes = base64.b64decode(raw_b64, validate=True)
                except Exception:
                    return self.send_json({"ok": False, "error": "Invalid base64 payload"}, 400)
                if len(raw_bytes) > 20 * 1024 * 1024:
                    return self.send_json({"ok": False, "error": "Asset exceeds 20 MB limit"}, 400)
                try:
                    dest_path, _ = resolve_ws_path(cfg["workspace"], f"{target_pid}/assets/{safe_name}")
                    dest_path.parent.mkdir(parents=True, exist_ok=True)
                    dest_path.write_bytes(raw_bytes)
                except ValueError as exc:
                    return self.send_json({"ok": False, "error": str(exc)}, 400)
                asset_obj = {
                    "id": f"asset_{re.sub(r'[^a-zA-Z0-9_-]', '_', safe_name)}",
                    "type": meta[0],
                    "name": safe_name,
                    "path": f"/api/assets/file/{target_pid}/{safe_name}",
                }
                return self.send_json({"ok": True, "asset": asset_obj}, 201)
            if parsed.path == "/mcp":
                return self.send_json(handle_mcp(body, cfg["workspace"], pid))
            if parsed.path == "/api/terminal/exec":
                if not cfg["allow_terminal"]:
                    return self.send_json({"ok": False, "stderr": "Terminal disabled via --no-terminal"}, 403)
                cmd_text = str(body.get("command", "")).strip()
                if not cmd_text:
                    return self.send_json({"ok": False, "stdout": "", "stderr": "Command cannot be empty."}, 400)
                shell_bin = shutil.which("bash") or shutil.which("sh") or "/bin/sh"
                shell_flag = "-lc" if os.path.basename(shell_bin) == "bash" else "-c"
                cwd_dir = cfg["workspace"] if os.path.isdir(cfg["workspace"]) else str(resolve_home_dir())
                try:
                    proc = subprocess.run(
                        [shell_bin, shell_flag, cmd_text],
                        cwd=cwd_dir,
                        capture_output=True,
                        text=True,
                        timeout=30,
                    )
                    return self.send_json({"ok": proc.returncode == 0, "stdout": proc.stdout, "stderr": proc.stderr, "cwd": cwd_dir})
                except subprocess.TimeoutExpired:
                    return self.send_json({"ok": False, "stdout": "", "stderr": "Command timed out after 30s", "cwd": cwd_dir}, 504)
                except OSError as exc:
                    return self.send_json({"ok": False, "stdout": "", "stderr": str(exc), "cwd": cwd_dir}, 500)
            self.send_json({"ok": False, "error": "Not found"}, 404)

    bind_host = cfg["host"].strip("[]")
    if bind_host.lower() == "localhost":
        bind_host = "127.0.0.1"
    server_cls = ReusableHTTPServerV6 if ":" in bind_host else ReusableHTTPServer
    server = None
    actual_port = cfg["port"]
    tries = 1 if cfg["strict_port"] else 20
    for off in range(tries):
        cand_port = cfg["port"] + off
        if cand_port > 65535:
            break
        try:
            server = server_cls((bind_host, cand_port), Handler)
            actual_port = cand_port
            break
        except OSError:
            continue
    if server is None:
        sys.stderr.write(f"Could not bind {cfg['host']}:{cfg['port']}\\n")
        sys.exit(1)

    url = f"http://{url_host}:{actual_port}"
    if not cfg["quiet"]:
        print("============================================================")
        print(f"  StarEdit Studio v{VERSION} — All-Linux Single-File Portable")
        print(f"  Mode      : {cfg['mode']}")
        print(f"  Studio UI : {url if cfg['mode'] == 'webui' else 'disabled (headless)'}")
        print(f"  MCP HTTP  : {url}/mcp")
        print(f"  Workspace : {cfg['workspace']}")
        print("============================================================")

    def safe_open_browser():
        try:
            webbrowser.open(url)
        except Exception:
            pass

    if cfg["mode"] == "webui" and cfg["open_browser"] and can_open_gui_browser():
        threading.Timer(0.4, safe_open_browser).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == "__main__":
    main()
__STAREDIT_PY_END__
exit 0
__STAREDIT_HTML_BASE64__
${wrappedB64}
`;
}

export function generateWindowsSingleFileLauncher(
  embeddedHtml: string,
  demoProjectJson?: string,
): string {
  const b64 = Buffer.from(embeddedHtml, 'utf-8').toString('base64');
  const wrappedB64 = b64.replace(/.{1,100}/g, '$&\r\n').trimEnd();
  const demoB64 = demoProjectJson
    ? Buffer.from(demoProjectJson, 'utf-8').toString('base64')
    : '';

  return [
    '@echo off',
    'setlocal EnableExtensions',
    'REM ============================================================================',
    'REM StarEdit Studio v2.0 — Windows Single-File Portable Launcher (Win 10 / 11)',
    'REM Double-click this ONE file to launch the embedded GPU Video Editor + MCP.',
    'REM Supports: --mode webui|headless|mcp-stdio|mcp-http|check, --port, --host,',
    'REM           --workspace, --no-browser, --no-webui, --allow-cors, --help',
    'REM ============================================================================',
    'if exist "%~dp0StarEdit-Portable.exe" (',
    '  "%~dp0StarEdit-Portable.exe" %*',
    '  exit /b %ERRORLEVEL%',
    ')',
    'set "STAREDIT_SELF=%~f0"',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$code = [IO.File]::ReadAllText($env:STAREDIT_SELF, [Text.Encoding]::UTF8); $m = \'#__STAREDIT_PS1_START__\'; $e = \'#__STAREDIT_HTML_BASE64__\'; $s = $code.IndexOf($m) + $m.Length; $end = $code.IndexOf($e); $ps = $code.Substring($s, $end - $s); & ([scriptblock]::Create($ps)) @args" -- %*',
    'exit /b %ERRORLEVEL%',
    '',
    '#__STAREDIT_PS1_START__',
    '$Version = "2.0.0"',
    '$Mode = "webui"',
    '$BindHost = "127.0.0.1"',
    '$Port = 3000',
    '$StrictPort = $false',
    '$BaseHome = if ($env:USERPROFILE) { $env:USERPROFILE } elseif ($HOME) { $HOME } else { (Get-Location).Path }',
    '$Workspace = Join-Path $BaseHome "StarEditProjects"',
    '$ProjectId = "staredit-intro"',
    '$OpenBrowser = $true',
    '$AllowCors = $false',
    '$Quiet = $false',
    '$JsonOut = $false',
    '$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)',
    '$WinReserved = @("CON","PRN","AUX","NUL","COM1","COM2","COM3","COM4","COM5","COM6","COM7","COM8","COM9","LPT1","LPT2","LPT3","LPT4","LPT5","LPT6","LPT7","LPT8","LPT9")',
    '',
    'function ConvertFrom-JsonSafe([string]$Raw) {',
    '  if (-not $Raw) { return $null }',
    '  return ($Raw.TrimStart([char]0xFEFF) | ConvertFrom-Json)',
    '}',
    'function Write-Utf8NoBom([string]$Path, [string]$Text) {',
    '  $dir = Split-Path -Parent $Path',
    '  if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }',
    '  [IO.File]::WriteAllBytes($Path, $Utf8NoBom.GetBytes($Text))',
    '}',
    'function Sanitize-ProjectId([string]$RawId) {',
    '  $clean = (($RawId -replace "[^a-zA-Z0-9_-]", "-") -replace "^[-_.]+|[-_.]+$", "")',
    '  if (-not $clean) { $clean = "staredit-intro" }',
    '  if ($clean.Length -gt 80) { $clean = $clean.Substring(0, 80) }',
    '  if ($WinReserved -contains $clean.ToUpperInvariant()) { $clean = "proj-$clean" }',
    '  return $clean',
    '}',
    '$AllowTerminal = $true',
    'function Resolve-WsPath([string]$RelPath) {',
    '  $rootFull = [IO.Path]::GetFullPath($Workspace).TrimEnd("\\", "/")',
    '  $raw = if ($RelPath) { $RelPath.Trim() } else { "" }',
    '  if ($raw.Contains([char]0) -or [IO.Path]::IsPathRooted($raw) -or ($raw -match "^[a-zA-Z]:")) {',
    '    throw "Absolute paths outside workspace are not allowed"',
    '  }',
    '  $norm = ($raw -replace "\\\\", "/").TrimStart("/")',
    '  $cand = [IO.Path]::GetFullPath((Join-Path $rootFull ($norm -replace "/", "\\")))',
    '  if (($cand -ine $rootFull) -and (-not $cand.StartsWith(($rootFull + "\\"), [System.StringComparison]::OrdinalIgnoreCase))) {',
    '    throw "Path escapes workspace root"',
    '  }',
    '  $relOut = if ($cand.Length -gt $rootFull.Length) { $cand.Substring($rootFull.Length + 1).Replace("\\", "/") } else { "" }',
    '  return @{ FullPath = $cand; RelPath = $relOut }',
    '}',
    'function Send-JsonResponse($Res, $Obj, [int]$StatusCode = 200, [bool]$HeadOnly = $false) {',
    '  $json = ($Obj | ConvertTo-Json -Depth 20 -Compress)',
    '  $bytes = $Utf8NoBom.GetBytes($json)',
    '  $Res.StatusCode = $StatusCode',
    '  $Res.ContentType = "application/json; charset=utf-8"',
    '  $Res.ContentLength64 = $bytes.Length',
    '  if (-not $HeadOnly) { $Res.OutputStream.Write($bytes, 0, $bytes.Length) }',
    '}',
    '',
    'for ($i = 0; $i -lt $args.Length; $i++) {',
    '  switch ($args[$i]) {',
    '    "--help" { Write-Host "StarEdit Studio v$Version (Windows Single-File Portable)`nFlags: --mode webui|headless|mcp-stdio|mcp-http|check --host --port --strict-port --workspace --no-browser --no-webui --allow-cors --quiet --json"; exit 0 }',
    '    "-h" { Write-Host "StarEdit Studio v$Version (Windows Single-File Portable)`nFlags: --mode webui|headless|mcp-stdio|mcp-http|check --host --port --strict-port --workspace --no-browser --no-webui --allow-cors --quiet --json"; exit 0 }',
    '    "--version" { Write-Host "staredit-windows-portable $Version"; exit 0 }',
    '    "--mode" { if ($i + 1 -lt $args.Length) { $Mode = $args[++$i].ToLower() } }',
    '    "--headless" { $Mode = "headless"; $OpenBrowser = $false }',
    '    "--no-webui" { $Mode = "headless"; $OpenBrowser = $false }',
    '    "--mcp-stdio" { $Mode = "mcp-stdio"; $OpenBrowser = $false }',
    '    "--mcp-only" { $Mode = "mcp-http"; $OpenBrowser = $false }',
    '    "--host" { if ($i + 1 -lt $args.Length) { $BindHost = $args[++$i] } }',
    '    "--port" { if ($i + 1 -lt $args.Length) { $parsedPort = 0; if (-not [int]::TryParse($args[++$i], [ref]$parsedPort) -or $parsedPort -lt 1 -or $parsedPort -gt 65535) { Write-Error "Invalid --port (must be 1-65535)"; exit 1 }; $Port = $parsedPort } }',
    '    "--strict-port" { $StrictPort = $true }',
    '    "--workspace" { if ($i + 1 -lt $args.Length) { $Workspace = $args[++$i] } }',
    '    "--project" { if ($i + 1 -lt $args.Length) { $ProjectId = Sanitize-ProjectId $args[++$i] } }',
    '    "--no-browser" { $OpenBrowser = $false }',
    '    "--no-terminal" { $AllowTerminal = $false }',
    '    "--allow-cors" { $AllowCors = $true }',
    '    "--quiet" { $Quiet = $true }',
    '    "--json" { $JsonOut = $true }',
    '  }',
    '}',
    'if ($Mode -ne "webui") { $OpenBrowser = $false }',
    '$ProjectId = Sanitize-ProjectId $ProjectId',
    '',
    '$SelfText = [IO.File]::ReadAllText($env:STAREDIT_SELF, [Text.Encoding]::UTF8)',
    '$Marker = "#__STAREDIT_HTML_BASE64__"',
    '$B64Raw = ($SelfText.Substring($SelfText.LastIndexOf($Marker) + $Marker.Length) -replace "\s+", "")',
    '$HtmlBytes = [Convert]::FromBase64String($B64Raw)',
    '$FfmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue',
    '',
    'if ($Mode -eq "check") {',
    '  $info = @{ ok = $true; app = "staredit-windows-portable"; version = $Version; workspace = $Workspace; embeddedHtmlBytes = $HtmlBytes.Length; ffmpegAvailable = [bool]$FfmpegCmd }',
    '  if ($JsonOut) { Write-Output ($info | ConvertTo-Json) } else { Write-Host "StarEdit Windows Portable v$Version | HTML: $([Math]::Round($HtmlBytes.Length/1KB)) KB | FFmpeg: $([bool]$FfmpegCmd)" }',
    '  exit 0',
    '}',
    '',
    '$EmbeddedDemoB64 = "' + demoB64 + '"',
    'function Ensure-Project($TargetId) {',
    '  $safeId = Sanitize-ProjectId $TargetId',
    '  $dir = Join-Path $Workspace $safeId',
    '  New-Item -ItemType Directory -Force -Path $dir | Out-Null',
    '  $pf = Join-Path $dir "project.staredit.json"',
    '  if (-not (Test-Path $pf)) {',
    '    if ($EmbeddedDemoB64.Length -gt 0) {',
    '      $demoText = $Utf8NoBom.GetString([Convert]::FromBase64String($EmbeddedDemoB64))',
    '      if ($safeId -ne "staredit-intro") {',
    '        try {',
    '          $dd = ConvertFrom-JsonSafe $demoText',
    '          if ($dd -and $dd.project) { $dd.project.id = $safeId; $demoText = ($dd | ConvertTo-Json -Depth 16) }',
    '        } catch {}',
    '      }',
    '      Write-Utf8NoBom $pf $demoText',
    '    } else {',
    '      $defaultDoc = @{ schemaVersion = "2.0.0"; project = @{ id = $safeId; title = "StarEdit Studio - App Showcase"; width = 1920; height = 1080; fps = 30; durationSec = 15; bpm = 120; markers = @() }; assets = @(); tracks = @() }',
    '      Write-Utf8NoBom $pf ($defaultDoc | ConvertTo-Json -Depth 10)',
    '    }',
    '  }',
    '  return $pf',
    '}',
    'Ensure-Project "staredit-intro" | Out-Null',
    '$ProjectFile = Ensure-Project $ProjectId',
    '',
    '$Listener = $null',
    '$ActualPort = $Port',
    '$Tries = if ($StrictPort) { 1 } else { 20 }',
    '$CleanBind = $BindHost.Trim("[", "]")',
    '$PrefixHost = if ($CleanBind -eq "0.0.0.0") { "+" } elseif ($CleanBind -eq "localhost") { "127.0.0.1" } elseif ($CleanBind.Contains(":")) { "[${CleanBind}]" } else { $CleanBind }',
    'for ($off = 0; $off -lt $Tries; $off++) {',
    '  $candPort = $Port + $off',
    '  if ($candPort -gt 65535) { break }',
    '  try {',
    '    $l = New-Object System.Net.HttpListener',
    '    $l.Prefixes.Add("http://${PrefixHost}:${candPort}/")',
    '    $l.Start()',
    '    $Listener = $l; $ActualPort = $candPort; break',
    '  } catch {',
    '    if ($PrefixHost -eq "+" -and $off -eq 0) {',
    '      Write-Warning "Wildcard bind 0.0.0.0 requires Windows URLACL/Admin; falling back to 127.0.0.1"',
    '      $PrefixHost = "127.0.0.1"; $off = -1',
    '    }',
    '  }',
    '}',
    'if (-not $Listener) { Write-Error "Could not bind ${PrefixHost}:${Port}"; exit 1 }',
    '$UrlHost = if ($PrefixHost -eq "+" -or $PrefixHost -eq "0.0.0.0") { "127.0.0.1" } elseif ($PrefixHost -eq "[::]") { "[::1]" } else { $PrefixHost }',
    '$Url = "http://${UrlHost}:${ActualPort}"',
    'if (-not $Quiet) {',
    '  Write-Host "============================================================" -ForegroundColor DarkGray',
    '  Write-Host "  StarEdit Studio v$Version - Windows Single-File Portable" -ForegroundColor Cyan',
    '  Write-Host "  Mode      : $Mode"',
    '  Write-Host "  Studio UI : $(if ($Mode -eq \'webui\') { $Url } else { \'disabled (headless)\' })"',
    '  Write-Host "  MCP HTTP  : $Url/mcp"',
    '  Write-Host "  Workspace : $Workspace"',
    '  Write-Host "============================================================" -ForegroundColor DarkGray',
    '}',
    'if ($OpenBrowser) { try { Start-Process $Url } catch {} }',
    '',
    'try {',
    '  while ($Listener.IsListening) {',
    '    $Ctx = $Listener.GetContext()',
    '    $Req = $Ctx.Request',
    '    $Res = $Ctx.Response',
    '    try {',
    '      if ($AllowCors) {',
    '        $Res.AddHeader("Access-Control-Allow-Origin", "*")',
    '        $Res.AddHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, OPTIONS")',
    '        $Res.AddHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-StarEdit-Project")',
    '      }',
    '      $Path = $Req.Url.AbsolutePath',
    '      $Method = $Req.HttpMethod',
    '      if ($Method -eq "OPTIONS") {',
    '        $Res.StatusCode = 204',
    '      } elseif ($Path -eq "/" -and ($Method -eq "GET" -or $Method -eq "HEAD")) {',
    '        if ($Mode -eq "webui") {',
    '          $Res.ContentType = "text/html; charset=utf-8"',
    '          $Res.ContentLength64 = $HtmlBytes.Length',
    '          if ($Method -eq "GET") { $Res.OutputStream.Write($HtmlBytes, 0, $HtmlBytes.Length) }',
    '        } else {',
    '          Send-JsonResponse $Res @{ ok = $true; mode = $Mode; webui = $false; mcpUrl = "$Url/mcp" } 200 ($Method -eq "HEAD")',
    '        }',
    '      } elseif ($Path -eq "/api/health" -and ($Method -eq "GET" -or $Method -eq "HEAD")) {',
    '        $pCount = @(Get-ChildItem -Path $Workspace -Directory -ErrorAction SilentlyContinue | Where-Object { Test-Path (Join-Path $_.FullName "project.staredit.json") }).Count',
    '        Send-JsonResponse $Res @{ ok = $true; service = "StarEdit Studio v2.0"; runtime = "windows-singlefile-portable"; version = $Version; mcpEndpoint = "/mcp"; projectCount = $pCount; defaultProject = $ProjectId; demoProjectReady = ($EmbeddedDemoB64.Length -gt 0); ffmpegAvailable = [bool]$FfmpegCmd } 200 ($Method -eq "HEAD")',
    '      } elseif ($Path -eq "/api/portable/status" -and $Method -eq "GET") {',
    '        Send-JsonResponse $Res @{ ok = $true; runtime = "windows-singlefile-portable"; mode = $Mode; singleFileHtmlReady = $true; singleFileHtmlBytes = $HtmlBytes.Length; demoProjectReady = ($EmbeddedDemoB64.Length -gt 0); localMcpUrl = "$Url/mcp"; ffmpegAvailable = [bool]$FfmpegCmd }',
    '      } elseif ($Path -eq "/api/native/capabilities" -and $Method -eq "GET") {',
    '        $encs = if ($FfmpegCmd) { @("libx264") } else { @() }',
    '        Send-JsonResponse $Res @{ ok = $true; capabilities = @{ ffmpegAvailable = [bool]$FfmpegCmd; availableEncoders = @($encs); recommendedEncoder = "libx264" } }',
    '      } elseif ($Path -eq "/api/projects" -and $Method -eq "GET") {',
    '        $items = @()',
    '        Get-ChildItem -Path $Workspace -Directory -ErrorAction SilentlyContinue | ForEach-Object {',
    '          $pf = Join-Path $_.FullName "project.staredit.json"',
    '          if (Test-Path $pf) {',
    '            try {',
    '              $pd = ConvertFrom-JsonSafe ([IO.File]::ReadAllText($pf, [Text.Encoding]::UTF8))',
    '              $items += @{ id = $_.Name; title = $pd.project.title; width = $pd.project.width; height = $pd.project.height; fps = $pd.project.fps; activeWindows = 1 }',
    '            } catch {}',
    '          }',
    '        }',
    '        Send-JsonResponse $Res @{ ok = $true; projects = @($items) }',
    '      } elseif ($Path -eq "/api/projects" -and $Method -eq "POST") {',
    '        $sr = New-Object IO.StreamReader($Req.InputStream, $Utf8NoBom)',
    '        $raw = $sr.ReadToEnd(); $sr.Close()',
    '        try {',
    '          $body = ConvertFrom-JsonSafe $raw',
    '          $title = if ($body -and $body.title) { ([string]$body.title).Trim() } else { "Untitled Project" }',
    '          if (-not $title) { $title = "Untitled Project" }',
    '          if ($title.Length -gt 80) { $title = $title.Substring(0, 80) }',
    '          $baseSlug = Sanitize-ProjectId ($title.ToLowerInvariant() -replace "\s+", "-")',
    '          $slug = $baseSlug; $suffix = 2',
    '          while (Test-Path (Join-Path (Join-Path $Workspace $slug) "project.staredit.json")) {',
    '            $prefix = if ($baseSlug.Length -gt 42) { $baseSlug.Substring(0, 42) } else { $baseSlug }',
    '            $slug = "$prefix-$suffix"; $suffix++',
    '          }',
    '          $newPf = Ensure-Project $slug',
    '          try {',
    '            $doc = ConvertFrom-JsonSafe ([IO.File]::ReadAllText($newPf, [Text.Encoding]::UTF8))',
    '            if ($doc -and $doc.project) { $doc.project.id = $slug; $doc.project.title = $title; Write-Utf8NoBom $newPf ($doc | ConvertTo-Json -Depth 20) }',
    '          } catch {}',
    '          Send-JsonResponse $Res @{ ok = $true; project = @{ id = $slug; title = $title } } 201',
    '        } catch {',
    '          Send-JsonResponse $Res @{ ok = $false; error = "Invalid JSON body" } 400',
    '        }',
    '      } elseif ($Path -eq "/api/workspace/info" -and $Method -eq "GET") {',
    '        $qProj = $Req.QueryString["project"]',
    '        $targetId = if ($qProj) { Sanitize-ProjectId $qProj } else { $ProjectId }',
    '        $pf = Ensure-Project $targetId',
    '        $pDir = Split-Path -Parent $pf',
    '        $wFiles = @()',
    '        Get-ChildItem -Path $pDir -ErrorAction SilentlyContinue | ForEach-Object {',
    '          $wFiles += @{ name = $_.Name; relativePath = "$targetId/$($_.Name)"; kind = $(if ($_.PSIsContainer) { "directory" } else { "file" }); sizeBytes = $(if ($_.PSIsContainer) { 0 } else { $_.Length }) }',
    '        }',
    '        Send-JsonResponse $Res @{ ok = $true; projectId = $targetId; cwd = "~/StarEditProjects/$targetId"; projectFile = "project.staredit.json"; mcpUrl = "$Url/mcp?project=$targetId"; activeWindows = 1; files = @($wFiles) }',
    '      } elseif ($Path -eq "/api/terminal/ls" -and $Method -eq "GET") {',
    '        try {',
    '          $rp = Resolve-WsPath $Req.QueryString["cwd"]',
    '          if (-not (Test-Path $rp.FullPath -PathType Container)) { Send-JsonResponse $Res @{ ok = $false; error = "Directory not found" } 404 } else {',
    '            $list = @()',
    '            Get-ChildItem -Path $rp.FullPath -ErrorAction SilentlyContinue | ForEach-Object {',
    '              $childRel = if ($rp.RelPath) { "$($rp.RelPath)/$($_.Name)" } else { $_.Name }',
    '              $list += @{ name = $_.Name; relativePath = $childRel; kind = $(if ($_.PSIsContainer) { "directory" } else { "file" }); sizeBytes = $(if ($_.PSIsContainer) { 0 } else { $_.Length }) }',
    '            }',
    '            Send-JsonResponse $Res @{ ok = $true; relCwd = $rp.RelPath; files = @($list) }',
    '          }',
    '        } catch {',
    '          Send-JsonResponse $Res @{ ok = $false; error = $_.Exception.Message } 400',
    '        }',
    '      } elseif ($Path -eq "/api/terminal/file" -and $Method -eq "GET") {',
    '        try {',
    '          $rp = Resolve-WsPath $Req.QueryString["path"]',
    '          if (-not (Test-Path $rp.FullPath -PathType Leaf)) { Send-JsonResponse $Res @{ ok = $false; error = "File not found" } 404 } else {',
    '            $txt = [IO.File]::ReadAllText($rp.FullPath, [Text.Encoding]::UTF8)',
    '            Send-JsonResponse $Res @{ ok = $true; relativePath = $rp.RelPath; content = $txt }',
    '          }',
    '        } catch {',
    '          Send-JsonResponse $Res @{ ok = $false; error = $_.Exception.Message } 400',
    '        }',
    '      } elseif ($Path -eq "/api/terminal/file" -and $Method -eq "PUT") {',
    '        $sr = New-Object IO.StreamReader($Req.InputStream, $Utf8NoBom)',
    '        $raw = $sr.ReadToEnd(); $sr.Close()',
    '        try {',
    '          $body = ConvertFrom-JsonSafe $raw',
    '          $rp = Resolve-WsPath ([string]$body.path)',
    '          Write-Utf8NoBom $rp.FullPath ([string]$body.content)',
    '          Send-JsonResponse $Res @{ ok = $true; relativePath = $rp.RelPath; mutatedProject = ($rp.RelPath.EndsWith("project.staredit.json")) }',
    '        } catch {',
    '          Send-JsonResponse $Res @{ ok = $false; error = $_.Exception.Message } 400',
    '        }',
    '      } elseif ($Path -eq "/api/terminal/exec" -and $Method -eq "POST") {',
    '        if (-not $AllowTerminal) {',
    '          Send-JsonResponse $Res @{ ok = $false; stderr = "Terminal disabled via --no-terminal" } 403',
    '        } else {',
    '          $sr = New-Object IO.StreamReader($Req.InputStream, $Utf8NoBom)',
    '          $raw = $sr.ReadToEnd(); $sr.Close()',
    '          try {',
    '            $body = ConvertFrom-JsonSafe $raw',
    '            $cmdText = if ($body -and $body.command) { ([string]$body.command).Trim() } else { "" }',
    '            if (-not $cmdText) { Send-JsonResponse $Res @{ ok = $false; stdout = ""; stderr = "Command cannot be empty." } 400 } else {',
    '              $psi = New-Object System.Diagnostics.ProcessStartInfo',
    '              $psi.FileName = "cmd.exe"; $psi.Arguments = "/c " + $cmdText',
    '              $psi.WorkingDirectory = $Workspace; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true',
    '              $proc = [System.Diagnostics.Process]::Start($psi)',
    '              $stdout = $proc.StandardOutput.ReadToEnd(); $stderr = $proc.StandardError.ReadToEnd()',
    '              $proc.WaitForExit(30000) | Out-Null',
    '              Send-JsonResponse $Res @{ ok = ($proc.ExitCode -eq 0); stdout = $stdout; stderr = $stderr; cwd = $Workspace }',
    '            }',
    '          } catch {',
    '            Send-JsonResponse $Res @{ ok = $false; stdout = ""; stderr = $_.Exception.Message } 400',
    '          }',
    '        }',
    '      } elseif ($Path -eq "/api/events" -and $Method -eq "GET") {',
    '        $qProj = $Req.QueryString["project"]',
    '        $isSafeProj = (-not $qProj) -or (($qProj -match "^[a-zA-Z0-9_-]+$") -and ($WinReserved -notcontains $qProj.ToUpperInvariant()))',
    '        if ($qProj -and ((-not $isSafeProj) -or (-not (Test-Path (Join-Path (Join-Path $Workspace $qProj) "project.staredit.json"))))) {',
    '          Send-JsonResponse $Res @{ ok = $false; error = "Project not found: $qProj" } 404',
    '        } else {',
    '          $Res.ContentType = "text/event-stream; charset=utf-8"',
    '          $Res.AddHeader("Cache-Control", "no-cache")',
    '          $ep = if ($qProj) { $qProj } else { $ProjectId }',
    '          $sseText = "retry: 15000`nevent: connected`ndata: " + (@{ ok = $true; projectId = $ep; activeWindows = 1 } | ConvertTo-Json -Compress) + "`n`n"',
    '          $b = $Utf8NoBom.GetBytes($sseText)',
    '          $Res.ContentLength64 = $b.Length',
    '          $Res.OutputStream.Write($b, 0, $b.Length)',
    '        }',
    '      } elseif ($Path -eq "/api/state" -and $Method -eq "GET") {',
    '        $qProj = $Req.QueryString["project"]',
    '        $targetId = if ($qProj) { Sanitize-ProjectId $qProj } else { $ProjectId }',
    '        $pf = Join-Path (Join-Path $Workspace $targetId) "project.staredit.json"',
    '        if ($qProj -and ($targetId -ne $qProj -or -not (Test-Path $pf))) {',
    '          Send-JsonResponse $Res @{ ok = $false; error = "Project not found: $qProj" } 404',
    '        } else {',
    '          $doc = ConvertFrom-JsonSafe ([IO.File]::ReadAllText($pf, [Text.Encoding]::UTF8))',
    '          Send-JsonResponse $Res @{ ok = $true; projectId = $targetId; project = $doc }',
    '        }',
    '      } elseif ($Path -eq "/api/state" -and $Method -eq "PUT") {',
    '        $qProj = $Req.QueryString["project"]',
    '        $targetId = if ($qProj) { Sanitize-ProjectId $qProj } else { $ProjectId }',
    '        $pf = Join-Path (Join-Path $Workspace $targetId) "project.staredit.json"',
    '        $sr = New-Object IO.StreamReader($Req.InputStream, $Utf8NoBom)',
    '        $raw = $sr.ReadToEnd(); $sr.Close()',
    '        try {',
    '          $parsed = ConvertFrom-JsonSafe $raw',
    '          $toSave = if ($parsed -and $parsed.project -and $parsed.project.schemaVersion) { $parsed.project | ConvertTo-Json -Depth 20 } else { $raw.TrimStart([char]0xFEFF) }',
    '          Write-Utf8NoBom $pf $toSave',
    '          Send-JsonResponse $Res @{ ok = $true; projectId = $targetId }',
    '        } catch {',
    '          Send-JsonResponse $Res @{ ok = $false; error = "Invalid JSON body" } 400',
    '        }',
    '      } elseif ($Path -eq "/mcp" -and $Method -eq "POST") {',
    '        $sr = New-Object IO.StreamReader($Req.InputStream, $Utf8NoBom)',
    '        $rawRpc = $sr.ReadToEnd(); $sr.Close()',
    '        try {',
    '          $rpc = ConvertFrom-JsonSafe $rawRpc',
    '          $qProj = $Req.QueryString["project"]',
    '          $targetId = if ($qProj) { Sanitize-ProjectId $qProj } else { $ProjectId }',
    '          $targetPf = Ensure-Project $targetId',
    '          $out = if ($rpc.method -eq "initialize") { @{ jsonrpc = "2.0"; id = $rpc.id; result = @{ protocolVersion = "2025-03-26"; serverInfo = @{ name = "staredit-win-mcp"; version = $Version }; capabilities = @{ tools = @{ listChanged = $false } } } } } elseif ($rpc.method -eq "tools/list") { @{ jsonrpc = "2.0"; id = $rpc.id; result = @{ tools = @(@{ name = "project_get_summary"; description = "Read active .staredit.json summary" }, @{ name = "export_project"; description = "Return active project JSON" }) } } } else { $doc = ConvertFrom-JsonSafe ([IO.File]::ReadAllText($targetPf, [Text.Encoding]::UTF8)); @{ jsonrpc = "2.0"; id = $rpc.id; result = @{ content = @(@{ type = "text"; text = ($doc | ConvertTo-Json -Depth 20 -Compress) }) } } }',
    '          Send-JsonResponse $Res $out',
    '        } catch {',
    '          Send-JsonResponse $Res @{ jsonrpc = "2.0"; id = $null; error = @{ code = -32700; message = "Parse error" } } 400',
    '        }',
    '      } else {',
    '        Send-JsonResponse $Res @{ ok = $false; error = "Not found" } 404',
    '      }',
    '    } catch {',
    '      try { Send-JsonResponse $Res @{ ok = $false; error = $_.Exception.Message } 500 } catch {}',
    '    } finally {',
    '      try { $Res.Close() } catch {}',
    '    }',
    '  }',
    '} finally { $Listener.Stop() }',
    '',
    '#__STAREDIT_HTML_BASE64__',
    wrappedB64,
    '',
  ].join('\r\n');
}
