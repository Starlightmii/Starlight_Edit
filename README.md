<div align="center">

<img src="docs/assets/hero-banner.svg" alt="StarEdit Studio v2.0 — Declarative GPU Video Editor for Creators and AI Agents" width="100%" />

<br />

[![React 19](https://img.shields.io/badge/React-19.3-61dafb?style=flat-square&logo=react&logoColor=0b0e14)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite 8](https://img.shields.io/badge/Vite-8.4-646cff?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![WebGL2](https://img.shields.io/badge/GPU-WebGL2_%2F_WebGPU-8b5cf6?style=flat-square)](docs/assets/architecture.svg)
[![MCP Server](https://img.shields.io/badge/MCP_Tools-44_Live-10b981?style=flat-square)](#mcp-server--agent-terminal)
[![Tests](https://img.shields.io/badge/Tests-224_Passing-22c55e?style=flat-square)](#scripts--verification)
[![Releases](https://img.shields.io/github/v/release/Starlightmii/Starlight_Edit?style=flat-square&label=Releases&color=f97316)](https://github.com/Starlightmii/Starlight_Edit/releases)
[![License](https://img.shields.io/badge/License-Apache_2.0-3b82f6?style=flat-square)](LICENSE)

<br />

[![Release Builds](https://img.shields.io/github/actions/workflow/status/Starlightmii/Starlight_Edit/release-all-platforms.yml?branch=main&style=flat-square&label=Release%20Builds)](https://github.com/Starlightmii/Starlight_Edit/actions/workflows/release-all-platforms.yml)
[![Docker Image](https://img.shields.io/github/actions/workflow/status/Starlightmii/Starlight_Edit/docker-studio.yml?branch=main&style=flat-square&label=Docker%20GHCR)](https://github.com/Starlightmii/Starlight_Edit/actions/workflows/docker-studio.yml)
[![Docs Deploy](https://img.shields.io/github/actions/workflow/status/Starlightmii/Starlight_Edit/deploy-docs.yml?branch=main&style=flat-square&label=Docs%20Pages)](https://starlightmii.github.io/Starlight_Edit/)
[![OS Support](https://img.shields.io/badge/OS-Linux_%7C_Windows_%7C_macOS_%7C_Web-64748b?style=flat-square)](#-download-for-your-os)

<br />

**[Demo Film](#-demo-film-with-audio)** · **[Downloads](#-download-for-your-os)** · **[Features](#-key-features)** · **[Screenshots](#-screenshots)** · **[Themes](#-5-handcrafted-studio-themes)** · **[Architecture](#-architecture)** · **[Quick Start](#-quick-start)** · **[MCP & AI](#-mcp-server--agent-terminal)** · **[Export](#-export--delivery-pipelines)** · **[Shortcuts](#-keyboard-shortcuts)**

</div>

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

## Overview

**StarEdit Studio v2.0** is a declarative, GPU-accelerated video editor built for both **human editors** and **autonomous AI agents**. Every timeline, shader pass, 3D stage, caption, color grade, and audio bus is backed by a strict JSON schema validated with Zod v4 — making projects deterministic, diff-friendly, and directly editable from the UI, the built-in Global Studio Shell, or any MCP-compatible agent.

<p align="center">
  <img src="docs/assets/screenshots/studio-pitch-black.png" alt="StarEdit Studio v2.0 workspace in Pitch Black OLED theme" width="100%" />
  <br />
  <sub><b>Pitch Black (OLED)</b> — Program Monitor, WebGL2 Shaders Library, Multi-Track NLE Timeline, Inspector, and Global Studio Shell</sub>
</p>

<br />

<div align="center">
<table>
  <tr>
    <td align="center" width="25%"><b>60 fps GPU</b><br /><sub>WebGL2 / WebGPU + 3D Stages</sub></td>
    <td align="center" width="25%"><b>44 MCP Tools</b><br /><sub>Live AI Agent Automation</sub></td>
    <td align="center" width="25%"><b>5 Themes</b><br /><sub>OLED, Graphite, Porcelain, Anime, Glass</sub></td>
    <td align="center" width="25%"><b>224 Tests</b><br /><sub>Strict TypeScript & Zod v4</sub></td>
  </tr>
</table>
</div>

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 🎥 Demo Film (with Audio)

Watch the rendered **StarEdit Studio Intro** (`1:07`, **1280×720 H.264 + 48kHz Stereo AAC**, normalized to **-14 LUFS EBU R128**) — featuring the original *Jade Horizon* score with automatic sidechain ducking, 7 studio voiceover chapters, 17 synthesized sound effects, WebGL2 shaders, 3D stages, and live karaoke captions.

<p align="center">
  <a href="docs/assets/demo/staredit-demo.mp4">
    <img src="docs/assets/demo/staredit-demo-preview.gif" alt="StarEdit Studio Intro demo preview — click to open the full 1:07 HD video with narration, music, and SFX" width="100%" />
  </a>
  <br />
  <a href="docs/assets/demo/staredit-demo.mp4">
    <img src="https://img.shields.io/badge/▶_Play_Full_Demo_with_Audio-1%3A07_HD_MP4_(2.8_MB)-22d3ee?style=for-the-badge" alt="Play Full Demo with Audio (1:07 HD MP4)" />
  </a>
</p>

<details>
<summary><b>Inline MP4 Player &amp; Chapter Guide (7 Chapters)</b></summary>

<br />

<video src="docs/assets/demo/staredit-demo.mp4" poster="docs/assets/demo/staredit-demo-poster.jpg" controls preload="metadata" width="100%">
  Your viewer does not support inline video — <a href="docs/assets/demo/staredit-demo.mp4">open <code>docs/assets/demo/staredit-demo.mp4</code> directly</a>.
</video>

| Timestamp | Chapter | Featured Highlights |
| :--- | :--- | :--- |
| `00:00` | **01 · Meet StarEdit** | Obsidian Void shader, Anamorphic T1.5 plate & kinetic title reveal |
| `00:08` | **02 · Studio Workspace** | Aurora Veil shader, grading suite & 3-panel 60fps walkthrough |
| `00:18` | **03 · Pro Timeline Tools** | Liquid Glass shader, Razor/Ripple tools & CNC deck plate |
| `00:28` | **04 · Themes, 3D & Shaders** | Holo Grid shader, optical glass monolith & 5 surface finishes |
| `00:40` | **05 · GPU Engine** | Neural Synapse shader, Quartz silicon plate & 5-pass GPU + AI pipeline |
| `00:50` | **06 · Drop Finale** | Prism Refract beat drop, soundstage rig & live architecture KPIs |
| `00:59` | **07 · Create Now** | Solar Eclipse finale & call to play/remix the timeline |

<sub><b>GitHub inline tip:</b> GitHub displays the looping preview and download/play badge directly on the README front page. To embed GitHub's native inline audio/video player widget inside the README, edit <code>README.md</code> on GitHub and drag-and-drop <code>docs/assets/demo/staredit-demo.mp4</code> into the editor.</sub>

</details>

<img src="docs/assets/divider.svg" alt="" width="100%" />

## ⬇️ Download for Your OS

Pre-built portable packages are published on the **[GitHub Releases](https://github.com/Starlightmii/Starlight_Edit/releases)** page for every major desktop platform — no Node.js or complex setup required.

<p align="center">
  <a href="https://github.com/Starlightmii/Starlight_Edit/releases/latest">
    <img src="https://img.shields.io/badge/Linux-Static_%26_glibc-f59e0b?style=for-the-badge&logo=linux&logoColor=white" alt="Download for Linux" />
  </a>
  &nbsp;
  <a href="https://github.com/Starlightmii/Starlight_Edit/releases/latest">
    <img src="https://img.shields.io/badge/Windows-10_%2F_11_.exe-0ea5e9?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows" />
  </a>
  &nbsp;
  <a href="https://github.com/Starlightmii/Starlight_Edit/releases/latest">
    <img src="https://img.shields.io/badge/macOS-Apple_Silicon_%26_Intel-e2e8f0?style=for-the-badge&logo=apple&logoColor=0b0e14" alt="Download for macOS" />
  </a>
  &nbsp;
  <a href="https://github.com/Starlightmii/Starlight_Edit/releases/latest">
    <img src="https://img.shields.io/badge/Web-Single_HTML_File-10b981?style=for-the-badge&logo=html5&logoColor=white" alt="Download Standalone Web Bundle" />
  </a>
</p>

| Platform | Package | Highlights |
| :--- | :--- | :--- |
| **Linux (Universal)** | `staredit-linux-static-x86_64` | Fully static musl Rust binary — runs on Arch, Ubuntu, Debian, Fedora, Alpine, NixOS & WSL |
| **Linux x86_64** | `staredit-linux-x86_64` | Standard glibc native Rust binary |
| **Linux Launcher** | `staredit-linux-portable.sh` | Single-file bash/python launcher with embedded WebUI + MCP |
| **Windows 10 / 11** | `StarEdit-Portable.exe` | Standalone native executable with embedded studio frontend |
| **Windows Launcher** | `StarEdit-Windows.cmd` | Single-file batch/PowerShell launcher |
| **macOS Apple Silicon** | `staredit-macos-arm64` | Native ARM64 binary (M1 / M2 / M3 / M4) |
| **macOS Intel** | `staredit-macos-x86_64` | Native x86_64 binary |
| **Any OS (Browser)** | `staredit-studio-web.html` | Zero-install single HTML file — open directly in Chrome, Edge, or Firefox |
| **Docker (GHCR)** | `ghcr.io/starlightmii/staredit-studio:latest` | Full Node 20 + FFmpeg + MCP container |
| **Verify Integrity** | `checksums.txt` | SHA-256 checksums for every release asset |

```bash
# Quick Docker launch (Linux / macOS / Windows WSL)
docker run -p 3000:3000 -v $(pwd)/projects:/app/projects ghcr.io/starlightmii/staredit-studio:latest
```

<img src="docs/assets/divider.svg" alt="" width="100%" />

## ✨ Key Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🎬 Multi-Track NLE Timeline</h3>
      <ul>
        <li><b>4 pro editing tools</b>: Select (<code>V</code>), Ripple Trim (<code>B</code>), Rate Stretch (<code>R</code>), Razor (<code>C</code>)</li>
        <li><b>Live clip finder</b> (<code>⌘/Ctrl+F</code>) filtering across names, assets, and spoken dialogue</li>
        <li><b>Beat-Sync Rhythm Studio</b> with tap tempo, auto beat detection, bar markers & quantize</li>
        <li><b>Dual-band broadcast ruler</b>, chapter markers, drag-to-zoom minimap & work-area loop</li>
        <li><b>Inline track rename</b>, mute / solo / lock, track density presets (<code>S</code> / <code>M</code> / <code>L</code>) & rich context menu</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>⚡ Real-Time GPU & 3D Engine</h3>
      <ul>
        <li><b>7 WebGL2 / WebGPU shaders</b> (Obsidian Void, Liquid Glass, Aurora Veil, Neural Synapse, Amber CRT, Prism Refract, Holo Grid)</li>
        <li><b>5 optical 3D stages</b> with live camera FOV & orbital particle systems</li>
        <li><b>7 GPU transitions</b> (Prism Sweep, Aurora Bloom, Supernova Iris, Warp Tunnel, Whip Pan & more)</li>
        <li><b>11 kinetic motion & caption templates</b> including SRT karaoke subtitles and chapter rails</li>
        <li><b>Custom GLSL / WGSL</b> shader editing directly inside clip properties</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🎨 DaVinci-Style Color & Scopes</h3>
      <ul>
        <li><b>Broadcast Scopes</b>: RGB Parade, Luma Waveform, Vectorscope, and Histogram</li>
        <li><b>Exposure overlays</b>: Zebra (≥90 IRE) and False Color monitoring</li>
        <li><b>A/B split-screen compare wipe</b> (<code>Before · Raw</code> vs <code>After · Grade</code>)</li>
        <li><b>3D <code>.cube</code> LUT parser</b>, monochrome cubic tone curves, speed ramps & 2D motion keyframes</li>
        <li><b>Pixel eyedropper</b> & one-click auto white balance</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🔊 Audio Mastering & AI Workflows</h3>
      <ul>
        <li><b>EBU R128 loudness meter</b> with presets (YouTube/Web <code>-14 LUFS</code>, Cinema <code>-23 LUFS</code>, Voice-First, Music Punch)</li>
        <li><b>4-band master EQ</b>, true-peak ceiling, dynamic voiceover ducking & playable WAV synthesis for procedural SFX</li>
        <li><b>44-tool MCP server</b> at <code>/mcp</code> for live timeline, shader, color & export automation</li>
        <li><b>Global Studio Shell</b> for cross-project commands and launching <code>claude</code> / <code>opencode</code> / <code>gemini</code> / <code>codex</code></li>
        <li><b>Multi-window docking</b>: eject panels as floating windows, manage snapshots & workspace presets</li>
      </ul>
    </td>
  </tr>
</table>

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 🎨 5 Handcrafted Studio Themes

Switch instantly between five bespoke themes — each with synchronized timeline tokens, surfaces, clip palettes, accents, and a custom visual **Theme Gallery** — or craft your own inside **Studio Settings → Appearance**.

<p align="center">
  <img src="docs/assets/themes-strip.svg" alt="StarEdit Studio five built-in themes: Pitch Black, Studio Dark, Daylight Light, Neo-Tokyo Anime, Liquid Glass" width="100%" />
</p>

| Theme | Aesthetic | Finish | Best For |
| :--- | :--- | :--- | :--- |
| **Pitch Black** | Pure OLED zero-glare void with cyan accents | Matte OLED | Late-night grading & scope work |
| **Studio Dark** | Balanced anodized graphite with warm amber highlights | Console Graphite | Long multi-track editing sessions |
| **Daylight Light** | Warm editorial porcelain with crisp cobalt contrast | Translucent Porcelain | Bright rooms & daytime editorial work |
| **Neo-Tokyo Anime** | Shibuya sumi-ink slate with crimson & gold highlights | Cel-Shaded | Stylistic reels & kinetic motion design |
| **Liquid Glass** | Deep ocean glassmorphism with refractive surfaces | Fluid Glass | Immersive creative showcases |

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 📸 Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/screenshots/studio-daylight-light.png" alt="Daylight Light theme workspace" width="100%" />
      <br />
      <sub><b>Daylight Light</b> — Porcelain surfaces & synchronized light timeline</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/screenshots/studio-neo-anime.png" alt="Neo-Tokyo Anime theme workspace" width="100%" />
      <br />
      <sub><b>Neo-Tokyo Anime</b> — Cel-shaded contrast & crimson studio highlights</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/screenshots/studio-liquid-glass.png" alt="Liquid Glass theme workspace" width="100%" />
      <br />
      <sub><b>Liquid Glass</b> — Translucent glassmorphism across every panel</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/screenshots/studio-theme-gallery.png" alt="Visual Studio Themes gallery popover" width="100%" />
      <br />
      <sub><b>Visual Theme Gallery</b> — Preview & switch all 5 themes live</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/screenshots/studio-color-scopes.png" alt="Broadcast Scopes, Color Looks, and Beat-Sync Rhythm Studio" width="100%" />
      <br />
      <sub><b>Color & Beat-Sync Studio</b> — RGB parade scopes, looks & BPM grid tools</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/screenshots/studio-dark-compare.png" alt="A/B Color Grade Wipe Compare and EBU R128 Audio Mastering" width="100%" />
      <br />
      <sub><b>A/B Grade Compare & Audio</b> — Split wipe + EBU R128 loudness meter</sub>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="72%" align="center" valign="top">
      <img src="docs/assets/screenshots/studio-export-modal.png" alt="Export and delivery pipeline modal" width="100%" />
      <br />
      <sub><b>Export & Pre-Flight Audit</b> — Delivery presets, FFmpeg NVENC/VAAPI pipeline, WebM, OTIO, SRT, CSV & chapters</sub>
    </td>
    <td width="28%" align="center" valign="top">
      <img src="docs/assets/screenshots/studio-mobile.png" alt="Responsive mobile layout at 390x844" width="100%" />
      <br />
      <sub><b>Mobile Studio</b> — Responsive <code>390×844</code> layout</sub>
    </td>
  </tr>
</table>

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 🏗 Architecture

<p align="center">
  <img src="docs/assets/architecture.svg" alt="StarEdit Studio v2.0 four-layer system architecture" width="100%" />
</p>

### How Data Flows
1. **Declarative State** — Projects live in strict Zod-validated `.staredit.json` files managed by Zustand (`src/store/`) with full undo/redo history and snapshots.
2. **Real-Time Rendering** — `WebEngineAdapter` coordinates WebGL2/WebGPU shader passes, 3D scenes, transitions, kinetic typography, `.cube` LUT grading, and WebAudio DSP playback.
3. **Full-Stack Server** — `server.ts` (Express 5) serves Vite in dev, exposes the **44-tool MCP server** at `/mcp`, manages the sandboxed Global Studio Shell, and proxies optional AI Director/TTS/STT requests.
4. **Broadcast Delivery** — Export straight from the browser (`WebM`, `.WAV`, `.SRT`, `.CSV`, `.staredit.json`, React `.tsx`) or via native FFmpeg pipelines and portable Linux/Windows packages.

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 🚀 Quick Start

### Prerequisites
- **Node.js** 18+ (20+ recommended)
- **FFmpeg** (optional, required only for native server-side MP4 rendering)

### Run Locally

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure environment variables
cp .env.example .env

# 3. Start StarEdit Studio v2.0 (Express 5 + Vite on http://localhost:3000)
npm run dev
```

Open **`http://localhost:3000`** in a modern Chromium/Firefox browser with WebGL2 enabled.

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | Port for the Studio server and `/mcp` endpoint |
| `GEMINI_API_KEY` | *(empty)* | Optional server-side Gemini API key for AI editing features |

### Scripts & Verification

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Express 5 + Vite dev server on port `3000` |
| `npm run build` | Production frontend bundle (`dist/`) |
| `npm run build:singlefile` | Single-file standalone build (`dist-singlefile/`) |
| `npm run build:portable:arch` | Package portable Linux build |
| `npm run build:portable:win` | Package portable Windows build |
| `npm test` | Run all **224 unit tests** across `src/**/*.test.ts` and `server/*.test.ts` |
| `npm run lint` | TypeScript strict check (`tsc --noEmit`) |

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 🤖 MCP Server & Agent Terminal

StarEdit Studio ships with a **44-tool Model Context Protocol (MCP)** endpoint mounted at **`POST /mcp`** so AI coding agents can inspect and edit timelines, shaders, color grades, audio buses, markers, and exports directly.

### Health & Tool Discovery

```bash
# Server status
curl http://localhost:3000/api/health
# -> {"ok":true,"service":"StarEdit Studio v2.0","mcpEndpoint":"/mcp","toolCount":44,"projectCount":3,...}

# List all 44 MCP tools
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

### Bundled Projects

| Project ID | Description |
| :--- | :--- |
| `staredit-intro` | Flagship 16:9 showcase featuring WebGL2 shaders, 3D particle stages, kinetic titles, voiceover, and beat-synced cuts |
| `neurostar-showcase` | Multi-scene product demo template |
| `vertical-reel` | 9:16 vertical reel starter preset for Shorts / Reels / TikTok |

> **Global Studio Shell**: Open the **Terminal** dock to navigate projects (`staredit projects`, `cd ..`, `ls`, `tree`), inspect files (`code <file>`), or run agents (`claude`, `opencode`, `gemini`, `codex`) with path-traversal protection enforced server-side.

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 📦 Export & Delivery Pipelines

| Target | Format | Notes |
| :--- | :--- | :--- |
| **Native FFmpeg MP4** | `.mp4` (H.264) | NVENC / VAAPI / libx264 pipeline with EBU R128 loudnorm (`-14 LUFS`, `-1.5 dBTP`) |
| **Browser GPU Capture** | `.webm` | Instant client-side canvas capture with zero server setup |
| **Master Audio Mix** | `.wav` | Export full sequence audio stem directly |
| **Interchange & Schema** | `.otio`, `.staredit.json` | DaVinci Resolve / Premiere Pro interchange & Git-friendly JSON |
| **Creator Deliverables** | `.srt`, `.csv`, Chapters | Timecoded captions, cut sheets (EDL), and copy-ready YouTube chapters |
| **Code & Portable Apps** | `.tsx`, Linux / Win | Export React composition code or standalone portable bundles |

<img src="docs/assets/divider.svg" alt="" width="100%" />

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `V` / `B` / `R` / `C` | Select / Ripple Trim / Rate Stretch / Razor tool |
| `S` / `⇧S` | Split clip at playhead / Split all unlocked tracks |
| `Q` / `W` | Ripple trim head / Ripple trim tail |
| `⌘/Ctrl + F` | Open Timeline Clip Finder |
| `⌘/Ctrl + K` | Open Command Palette |
| `⌘/Ctrl + Z` / `⇧Z` | Undo / Redo |
| `⌘/Ctrl + D` | Duplicate selected clip |
| `D` | Disable / Bypass selected clip |
| `⇧Z` | Zoom timeline to fit sequence |
| `?` | Open full shortcuts modal |

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 📁 Project Structure

```text
.
├── server.ts                  # Express 5 entry point, Vite middleware & /mcp router
├── server/                    # Project registry, global terminal, AI proxy, native/portable backends
│   ├── agentEngine.ts         # Agent execution engine
│   ├── aiProviderProxy.ts     # Optional TTS / STT / AI Director proxy
│   ├── globalTerminal.ts      # Sandboxed shell & file APIs
│   ├── nativeBackend.ts       # FFmpeg capabilities & export handling
│   └── projectRegistry.ts     # Multi-project workspace management
├── src/
│   ├── components/            # 52 modular React UI panels, timeline, scopes, modals & themes
│   ├── engine/                # WebGL2/WebGPU shaders, 3D stages, transitions, templates, audio DSP
│   ├── mcp/                   # 44 MCP tool definitions & tests
│   ├── presets/               # Bundled intro & showcase project generators
│   ├── schema/                # Strict Zod v4 project schema
│   ├── store/                 # Zustand editor, settings, layout & theme runtime stores
│   └── utils/                 # Pure NLE ops, beat-sync, curves, LUTs, color math & unit tests
├── projects/                  # Saved workspace projects (staredit-intro, neurostar-showcase, vertical-reel)
├── rust-portable/             # Standalone single-binary Rust server + embedded HTML editor (Win/Linux/macOS)
├── packaging/arch/            # Arch Linux PKGBUILD recipe
├── scripts/                   # Cross-OS build, single-file bundler, launcher & packaging scripts
├── packages/ & examples/      # Legacy @rendiv monorepo packages & 27 example compositions
└── docs/assets/               # Custom SVGs, demo film & live README screenshots
```

<img src="docs/assets/divider.svg" alt="" width="100%" />

<div align="center">

Built with **React 19**, **WebGL2 / WebGPU**, **Express 5**, **Rust**, and **Model Context Protocol**.

**[Releases](https://github.com/Starlightmii/Starlight_Edit/releases)** · **[Documentation](https://starlightmii.github.io/Starlight_Edit/)** · **[Docker Image](https://github.com/Starlightmii/Starlight_Edit/pkgs/container/staredit-studio)** · **[Report an Issue](https://github.com/Starlightmii/Starlight_Edit/issues)** · **[Back to Top](#readme)**

Licensed under the **[Apache License 2.0](LICENSE)**.

</div>