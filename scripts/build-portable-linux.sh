#!/usr/bin/env bash
set -euo pipefail

# Universal All-Linux Portable Single-Binary Builder (Arch, Ubuntu, Debian, Fedora, Alpine, WSL)
# Usage:
#   ./scripts/build-portable-linux.sh           # Standard Linux x86_64 portable binary
#   ./scripts/build-portable-linux.sh --static  # Fully static musl binary (runs on EVERY Linux distro)

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

STATIC_MODE=0
if [[ "${1:-}" == "--static" ]]; then
  STATIC_MODE=1
fi

echo "[1/3] Compiling React + TypeScript GPU video editor into ONE single-file HTML..."
npm run build:singlefile

mkdir -p release

if [[ "$STATIC_MODE" -eq 1 ]]; then
  echo "[2/3] Compiling fully static musl Rust binary (zero glibc dependency across all distros)..."
  rustup target add x86_64-unknown-linux-musl >/dev/null 2>&1 || true
  cargo build --release --target x86_64-unknown-linux-musl --manifest-path rust-portable/Cargo.toml
  cp rust-portable/target/x86_64-unknown-linux-musl/release/staredit-portable release/staredit-linux-static-x86_64
  chmod +x release/staredit-linux-static-x86_64
  OUT_BIN="release/staredit-linux-static-x86_64"
else
  echo "[2/3] Compiling standalone portable Rust binary for Linux..."
  cargo build --release --manifest-path rust-portable/Cargo.toml
  cp rust-portable/target/release/staredit-portable release/staredit-linux-x86_64
  chmod +x release/staredit-linux-x86_64
  OUT_BIN="release/staredit-linux-x86_64"
fi

SIZE_HR="$(du -h "$OUT_BIN" | cut -f1)"
echo "[3/3] Done! Single-file All-Linux portable executable ready:"
echo "  -> $OUT_BIN ($SIZE_HR)"
echo ""
echo "Run with WebUI     : ./$OUT_BIN"
echo "Run Headless (MCP) : ./$OUT_BIN --mode headless --port 3000"
echo "Run MCP Stdio      : ./$OUT_BIN --mode mcp-stdio"
echo "Run System Check   : ./$OUT_BIN --mode check"
