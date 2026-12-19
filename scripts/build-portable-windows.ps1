$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $RootDir

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  throw "npm not found on PATH. Install Node.js 20+ before building."
}
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
  throw "cargo not found on PATH. Install Rust (rustup) before building."
}

Write-Host "[1/3] Compiling React + TypeScript video editor into ONE single-file HTML bundle..." -ForegroundColor Cyan
npm run build:singlefile
if ($LASTEXITCODE -ne 0) { throw "build:singlefile failed with exit code $LASTEXITCODE" }

Write-Host "[2/3] Compiling standalone Rust portable backend with embedded single-file HTML..." -ForegroundColor Cyan
$ManifestPath = Join-Path "rust-portable" "Cargo.toml"
cargo build --release --manifest-path $ManifestPath
if ($LASTEXITCODE -ne 0) { throw "cargo build failed with exit code $LASTEXITCODE" }

Write-Host "[3/3] Packaging single-file portable executable for Windows..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path "release" | Out-Null
$SrcExe = Join-Path "rust-portable" (Join-Path "target" (Join-Path "release" "staredit-portable.exe"))
$DstExe = Join-Path "release" "StarEdit-Portable.exe"
Copy-Item $SrcExe $DstExe -Force

$SizeMB = [Math]::Round((Get-Item $DstExe).Length / 1MB, 2)
Write-Host ""
Write-Host "Done! Portable single-file Windows executable ready:" -ForegroundColor Green
Write-Host "  -> $DstExe ($SizeMB MB)" -ForegroundColor Yellow
Write-Host ""
Write-Host "Double-click StarEdit-Portable.exe on any Windows 10/11 PC to launch the studio and local MCP server."
