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

export function generateLinuxSingleFileLauncher(embeddedHtml: string): string {
  const b64 = Buffer.from(embeddedHtml, 'utf-8').toString('base64');
  // Wrap base64 neatly at 100 chars per line for clean POSIX tool compatibility
  const wrappedB64 = b64.replace(/.{1,100}/g, '$&\n').trimEnd();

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
if [ -x "$SCRIPT_DIR/staredit-linux-x86_64" ]; then
  exec "$SCRIPT_DIR/staredit-linux-x86_64" "$@"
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
import shutil
import socket
import subprocess
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

VERSION = "2.0.0"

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
  --host <ADDR>        Bind address (default: 127.0.0.1; 0.0.0.0 for LAN)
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
        "workspace": str(Path.home() / "StarEditProjects"),
        "project": "portable-showcase",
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
            cfg["host"] = argv[i + 1]
            i += 2
        elif a == "--port" and i + 1 < len(argv):
            cfg["port"] = int(argv[i + 1])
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

def default_project(pid, title="StarEdit Portable Showcase"):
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

def load_or_init_project(ws_root, pid):
    pdir = Path(ws_root) / pid
    pdir.mkdir(parents=True, exist_ok=True)
    pfile = pdir / "project.staredit.json"
    if pfile.exists():
        try:
            return json.loads(pfile.read_text(encoding="utf-8"))
        except Exception:
            pass
    doc = default_project(pid)
    pfile.write_text(json.dumps(doc, indent=2), encoding="utf-8")
    return doc

def save_project(ws_root, pid, doc):
    pdir = Path(ws_root) / pid
    pdir.mkdir(parents=True, exist_ok=True)
    (pdir / "project.staredit.json").write_text(json.dumps(doc, indent=2), encoding="utf-8")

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
            if "fps" in args: p["fps"] = int(args["fps"])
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
    html_bytes = extract_embedded_html(script_path)
    ffmpeg_path = shutil.which("ffmpeg")

    if cfg["mode"] == "check":
        info = {
            "ok": True, "app": "staredit-linux-portable", "version": VERSION,
            "workspace": cfg["workspace"], "embeddedHtmlBytes": len(html_bytes),
            "ffmpegAvailable": bool(ffmpeg_path), "ffmpegPath": ffmpeg_path
        }
        print(json.dumps(info, indent=2) if cfg["json"] else
              f"StarEdit Linux Portable v{VERSION}\\n  HTML: {len(html_bytes)//1024} KB\\n  Workspace: {cfg['workspace']}\\n  FFmpeg: {'ready' if ffmpeg_path else 'not found'}")
        return

    if cfg["mode"] == "mcp-stdio":
        for line in sys.stdin:
            s = line.strip()
            if not s:
                continue
            try:
                resp = handle_mcp(json.loads(s), cfg["workspace"], cfg["project"])
            except Exception as exc:
                resp = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": str(exc)}}
            sys.stdout.write(json.dumps(resp) + "\\n")
            sys.stdout.flush()
        return

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            if not cfg["quiet"]:
                super().log_message(fmt, *args)

        def send_json(self, obj, code=200):
            data = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            if cfg["allow_cors"]:
                self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_OPTIONS(self):
            self.send_response(204)
            if cfg["allow_cors"]:
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()

        def do_GET(self):
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            pid = (qs.get("project") or [cfg["project"]])[0]
            if parsed.path == "/":
                if cfg["mode"] in ("headless", "mcp-http"):
                    return self.send_json({"ok": True, "mode": cfg["mode"], "webui": False, "mcpUrl": f"http://{cfg['host']}:{actual_port}/mcp"})
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(html_bytes)))
                self.end_headers()
                self.wfile.write(html_bytes)
                return
            if parsed.path == "/api/portable/status":
                return self.send_json({
                    "ok": True, "runtime": "linux-singlefile-portable", "mode": cfg["mode"],
                    "singleFileHtmlReady": True, "singleFileHtmlBytes": len(html_bytes),
                    "localMcpUrl": f"http://{cfg['host']}:{actual_port}/mcp",
                    "ffmpegAvailable": bool(ffmpeg_path)
                })
            if parsed.path == "/api/projects":
                doc = load_or_init_project(cfg["workspace"], pid)
                p = doc.get("project", {})
                return self.send_json({"ok": True, "projects": [{"id": pid, "title": p.get("title", pid), "width": p.get("width", 1920), "height": p.get("height", 1080), "fps": p.get("fps", 30), "activeWindows": 1}]})
            if parsed.path == "/api/state":
                return self.send_json({"ok": True, "projectId": pid, "project": load_or_init_project(cfg["workspace"], pid)})
            if parsed.path == "/api/native/capabilities":
                return self.send_json({"ok": True, "capabilities": {"ffmpegAvailable": bool(ffmpeg_path), "availableEncoders": ["libx264"] if ffmpeg_path else [], "recommendedEncoder": "libx264"}})
            if parsed.path == "/api/events":
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()
                self.wfile.write(b"event: connected\\ndata: {\\"ok\\": true, \\"activeWindows\\": 1}\\n\\n")
                self.wfile.flush()
                return
            self.send_json({"ok": False, "error": "Not found"}, 404)

        def do_PUT(self):
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            pid = (qs.get("project") or [cfg["project"]])[0]
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length) or b"{}")
            if parsed.path == "/api/state":
                doc = body.get("project") or body
                save_project(cfg["workspace"], pid, doc)
                return self.send_json({"ok": True, "projectId": pid})
            self.send_json({"ok": False, "error": "Not found"}, 404)

        def do_POST(self):
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            pid = (qs.get("project") or [cfg["project"]])[0]
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length) or b"{}")
            if parsed.path == "/mcp":
                return self.send_json(handle_mcp(body, cfg["workspace"], pid))
            if parsed.path == "/api/terminal/exec":
                if not cfg["allow_terminal"]:
                    return self.send_json({"ok": False, "stderr": "Terminal disabled via --no-terminal"}, 403)
                shell_bin = shutil.which("bash") or shutil.which("sh") or "/bin/sh"
                shell_flag = "-lc" if os.path.basename(shell_bin) == "bash" else "-c"
                proc = subprocess.run([shell_bin, shell_flag, str(body.get("command", ""))], cwd=cfg["workspace"], capture_output=True, text=True)
                return self.send_json({"ok": proc.returncode == 0, "stdout": proc.stdout, "stderr": proc.stderr, "cwd": cfg["workspace"]})
            self.send_json({"ok": False, "error": "Not found"}, 404)

    server = None
    actual_port = cfg["port"]
    tries = 1 if cfg["strict_port"] else 20
    for off in range(tries):
        try:
            server = ThreadingHTTPServer((cfg["host"], cfg["port"] + off), Handler)
            actual_port = cfg["port"] + off
            break
        except OSError:
            continue
    if server is None:
        sys.stderr.write(f"Could not bind {cfg['host']}:{cfg['port']}\\n")
        sys.exit(1)

    browse_host = "127.0.0.1" if cfg["host"] == "0.0.0.0" else cfg["host"]
    url = f"http://{browse_host}:{actual_port}"
    if not cfg["quiet"]:
        print("============================================================")
        print(f"  StarEdit Studio v{VERSION} — All-Linux Single-File Portable")
        print(f"  Mode      : {cfg['mode']}")
        print(f"  Studio UI : {url if cfg['mode'] == 'webui' else 'disabled (headless)'}")
        print(f"  MCP HTTP  : {url}/mcp")
        print(f"  Workspace : {cfg['workspace']}")
        print("============================================================")

    if cfg["mode"] == "webui" and cfg["open_browser"]:
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass

if __name__ == "__main__":
    main()
__STAREDIT_PY_END__
exit 0
__STAREDIT_HTML_BASE64__
${wrappedB64}
`;
}

export function generateWindowsSingleFileLauncher(embeddedHtml: string): string {
  const b64 = Buffer.from(embeddedHtml, 'utf-8').toString('base64');
  const wrappedB64 = b64.replace(/.{1,100}/g, '$&\r\n').trimEnd();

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
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$code = [IO.File]::ReadAllText($env:STAREDIT_SELF); $m = \'#__STAREDIT_PS1_START__\'; $e = \'#__STAREDIT_HTML_BASE64__\'; $s = $code.IndexOf($m) + $m.Length; $end = $code.IndexOf($e); $ps = $code.Substring($s, $end - $s); & ([scriptblock]::Create($ps)) @args" -- %*',
    'exit /b %ERRORLEVEL%',
    '',
    '#__STAREDIT_PS1_START__',
    '$Version = "2.0.0"',
    '$Mode = "webui"',
    '$BindHost = "127.0.0.1"',
    '$Port = 3000',
    '$Workspace = Join-Path $env:USERPROFILE "StarEditProjects"',
    '$ProjectId = "portable-showcase"',
    '$OpenBrowser = $true',
    '$AllowCors = $false',
    '$Quiet = $false',
    '$JsonOut = $false',
    '',
    'for ($i = 0; $i -lt $args.Length; $i++) {',
    '  switch ($args[$i]) {',
    '    "--help" { Write-Host "StarEdit Studio v$Version (Windows Single-File Portable)`nFlags: --mode webui|headless|mcp-stdio|mcp-http|check --host --port --workspace --no-browser --no-webui --allow-cors --quiet --json"; exit 0 }',
    '    "-h" { Write-Host "StarEdit Studio v$Version (Windows Single-File Portable)`nFlags: --mode webui|headless|mcp-stdio|mcp-http|check --host --port --workspace --no-browser --no-webui --allow-cors --quiet --json"; exit 0 }',
    '    "--version" { Write-Host "staredit-windows-portable $Version"; exit 0 }',
    '    "--mode" { if ($i + 1 -lt $args.Length) { $Mode = $args[++$i].ToLower() } }',
    '    "--headless" { $Mode = "headless"; $OpenBrowser = $false }',
    '    "--no-webui" { $Mode = "headless"; $OpenBrowser = $false }',
    '    "--mcp-stdio" { $Mode = "mcp-stdio"; $OpenBrowser = $false }',
    '    "--mcp-only" { $Mode = "mcp-http"; $OpenBrowser = $false }',
    '    "--host" { if ($i + 1 -lt $args.Length) { $BindHost = $args[++$i] } }',
    '    "--port" { if ($i + 1 -lt $args.Length) { $Port = [int]$args[++$i] } }',
    '    "--workspace" { if ($i + 1 -lt $args.Length) { $Workspace = $args[++$i] } }',
    '    "--project" { if ($i + 1 -lt $args.Length) { $ProjectId = $args[++$i] } }',
    '    "--no-browser" { $OpenBrowser = $false }',
    '    "--allow-cors" { $AllowCors = $true }',
    '    "--quiet" { $Quiet = $true }',
    '    "--json" { $JsonOut = $true }',
    '  }',
    '}',
    'if ($Mode -ne "webui") { $OpenBrowser = $false }',
    '',
    '$SelfText = [IO.File]::ReadAllText($env:STAREDIT_SELF)',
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
    'New-Item -ItemType Directory -Force -Path (Join-Path $Workspace $ProjectId) | Out-Null',
    '$ProjectFile = Join-Path (Join-Path $Workspace $ProjectId) "project.staredit.json"',
    'if (-not (Test-Path $ProjectFile)) {',
    '  $defaultDoc = @{ schemaVersion = "2.0.0"; project = @{ id = $ProjectId; title = "StarEdit Portable Showcase"; width = 1920; height = 1080; fps = 30; durationSec = 15; bpm = 120; markers = @() }; assets = @(); tracks = @() }',
    '  $defaultDoc | ConvertTo-Json -Depth 10 | Set-Content -Path $ProjectFile -Encoding UTF8',
    '}',
    '',
    '$Listener = New-Object System.Net.HttpListener',
    '$PrefixHost = if ($BindHost -eq "0.0.0.0") { "+" } else { $BindHost }',
    '$Listener.Prefixes.Add("http://${PrefixHost}:${Port}/")',
    '$Listener.Start()',
    '$Url = "http://127.0.0.1:${Port}"',
    'if (-not $Quiet) {',
    '  Write-Host "============================================================" -ForegroundColor DarkGray',
    '  Write-Host "  StarEdit Studio v$Version - Windows Single-File Portable" -ForegroundColor Cyan',
    '  Write-Host "  Mode      : $Mode"',
    '  Write-Host "  Studio UI : $(if ($Mode -eq \'webui\') { $Url } else { \'disabled (headless)\' })"',
    '  Write-Host "  MCP HTTP  : $Url/mcp"',
    '  Write-Host "  Workspace : $Workspace"',
    '  Write-Host "============================================================" -ForegroundColor DarkGray',
    '}',
    'if ($OpenBrowser) { Start-Process $Url }',
    '',
    'try {',
    '  while ($Listener.IsListening) {',
    '    $Ctx = $Listener.GetContext()',
    '    $Req = $Ctx.Request',
    '    $Res = $Ctx.Response',
    '    if ($AllowCors) { $Res.AddHeader("Access-Control-Allow-Origin", "*") }',
    '    $Path = $Req.Url.AbsolutePath',
    '    if ($Path -eq "/") {',
    '      if ($Mode -eq "webui") {',
    '        $Res.ContentType = "text/html; charset=utf-8"',
    '        $Res.OutputStream.Write($HtmlBytes, 0, $HtmlBytes.Length)',
    '      } else {',
    '        $b = [Text.Encoding]::UTF8.GetBytes((@{ ok = $true; mode = $Mode; webui = $false; mcpUrl = "$Url/mcp" } | ConvertTo-Json))',
    '        $Res.ContentType = "application/json"; $Res.OutputStream.Write($b, 0, $b.Length)',
    '      }',
    '    } elseif ($Path -eq "/api/state" -and $Req.HttpMethod -eq "GET") {',
    '      $doc = Get-Content -Raw $ProjectFile | ConvertFrom-Json',
    '      $b = [Text.Encoding]::UTF8.GetBytes((@{ ok = $true; projectId = $ProjectId; project = $doc } | ConvertTo-Json -Depth 12))',
    '      $Res.ContentType = "application/json"; $Res.OutputStream.Write($b, 0, $b.Length)',
    '    } elseif ($Path -eq "/api/state" -and $Req.HttpMethod -eq "PUT") {',
    '      $sr = New-Object IO.StreamReader($Req.InputStream, $Req.ContentEncoding)',
    '      $raw = $sr.ReadToEnd(); $sr.Close()',
    '      $raw | Set-Content -Path $ProjectFile -Encoding UTF8',
    '      $b = [Text.Encoding]::UTF8.GetBytes(\'{"ok":true}\')',
    '      $Res.ContentType = "application/json"; $Res.OutputStream.Write($b, 0, $b.Length)',
    '    } elseif ($Path -eq "/mcp" -and $Req.HttpMethod -eq "POST") {',
    '      $sr = New-Object IO.StreamReader($Req.InputStream, $Req.ContentEncoding)',
    '      $rpc = ($sr.ReadToEnd() | ConvertFrom-Json); $sr.Close()',
    '      $out = if ($rpc.method -eq "initialize") { @{ jsonrpc = "2.0"; id = $rpc.id; result = @{ protocolVersion = "2025-03-26"; serverInfo = @{ name = "staredit-win-mcp"; version = $Version } } } } else { @{ jsonrpc = "2.0"; id = $rpc.id; result = @{ content = @(@{ type = "text"; text = (Get-Content -Raw $ProjectFile) }) } } }',
    '      $b = [Text.Encoding]::UTF8.GetBytes(($out | ConvertTo-Json -Depth 10))',
    '      $Res.ContentType = "application/json"; $Res.OutputStream.Write($b, 0, $b.Length)',
    '    } else {',
    '      $Res.StatusCode = 404',
    '    }',
    '    $Res.Close()',
    '  }',
    '} finally { $Listener.Stop() }',
    '',
    '#__STAREDIT_HTML_BASE64__',
    wrappedB64,
    '',
  ].join('\r\n');
}
