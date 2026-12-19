#!/usr/bin/env bash
set -euo pipefail

# Universal All-Linux Portable Single-Binary Builder (Arch, Ubuntu, Debian, Fedora, Alpine, WSL)
# Usage:
#   ./scripts/build-portable-linux.sh           # Standard Linux portable binary (auto-detects arch)
#   ./scripts/build-portable-linux.sh --static  # Fully static musl binary (runs on EVERY Linux distro)

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

command -v npm >/dev/null 2>&1 || { echo "Error: npm not found. Install Node.js 20+." >&2; exit 1; }
command -v cargo >/dev/null 2>&1 || { echo "Error: cargo not found. Install Rust via rustup." >&2; exit 1; }

ARCH="$(uname -m)"
STATIC_MODE=0
if [[ "${1:-}" == "--static" ]]; then
  STATIC_MODE=1
fi

echo "[1/3] Compiling React + TypeScript GPU video editor into ONE single-file HTML..."
npm run build:singlefile

mkdir -p release

if [[ "$STATIC_MODE" -eq 1 ]]; then
  TARGET="${ARCH}-unknown-linux-musl"
  echo "[2/3] Compiling fully static musl Rust binary for ${TARGET}..."
  if ! command -v rustup >/dev/null 2>&1; then
    echo "Error: rustup is required for --static builds." >&2
    exit 1
  fi
  rustup target add "$TARGET"
  cargo build --release --target "$TARGET" --manifest-path rust-portable/Cargo.toml
  OUT_BIN="release/staredit-linux-static-${ARCH}"
  cp "rust-portable/target/${TARGET}/release/staredit-portable" "$OUT_BIN"
  chmod +x "$OUT_BIN"
else
  echo "[2/3] Compiling standalone portable Rust binary for Linux (${ARCH})..."
  cargo build --release --manifest-path rust-portable/Cargo.toml
  OUT_BIN="release/staredit-linux-${ARCH}"
  cp rust-portable/target/release/staredit-portable "$OUT_BIN"
  chmod +x "$OUT_BIN"
fi

SIZE_HR="$(du -h "$OUT_BIN" | cut -f1)"
echo "[3/3] Done! Single-file All-Linux portable executable ready:"
echo "  -> $OUT_BIN ($SIZE_HR)"
echo ""
echo "Run with WebUI     : ./$OUT_BIN"
echo "Run Headless (MCP) : ./$OUT_BIN --mode headless --port 3000"
echo "Run MCP Stdio      : ./$OUT_BIN --mode mcp-stdio"
echo "Run System Check   : ./$OUT_BIN --mode check"
