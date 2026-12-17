#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "[1/3] Compiling React + TypeScript video editor into ONE single-file HTML bundle..."
npm run build:singlefile

echo "[2/3] Compiling standalone Rust portable backend with embedded single-file HTML..."
cargo build --release --manifest-path rust-portable/Cargo.toml

echo "[3/3] Packaging single-file portable executable for Arch Linux..."
mkdir -p release
cp rust-portable/target/release/staredit-portable release/staredit-linux-x86_64
chmod +x release/staredit-linux-x86_64

SIZE_HR="$(du -h release/staredit-linux-x86_64 | cut -f1)"
echo ""
echo "Done! Portable single-file binary ready:"
echo "  -> release/staredit-linux-x86_64 ($SIZE_HR)"
echo ""
echo "Double-click it (or run ./release/staredit-linux-x86_64) on any Arch/Linux machine."
echo "No Node.js, no installer, and no external folders needed."
