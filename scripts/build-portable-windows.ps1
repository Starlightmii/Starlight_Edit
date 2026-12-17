$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $RootDir

Write-Host "[1/3] Compiling React + TypeScript video editor into ONE single-file HTML bundle..." -ForegroundColor Cyan
npm run build:singlefile

Write-Host "[2/3] Compiling standalone Rust portable backend with embedded single-file HTML..." -ForegroundColor Cyan
cargo build --release --manifest-path rust-portable\Cargo.toml

Write-Host "[3/3] Packaging single-file portable executable for Windows..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path "release" | Out-Null
Copy-Item "rust-portable\target\release\staredit-portable.exe" "release\StarEdit-Portable.exe" -Force

$SizeMB = [Math]::Round((Get-Item "release\StarEdit-Portable.exe").Length / 1MB, 2)
Write-Host ""
Write-Host "Done! Portable single-file Windows executable ready:" -ForegroundColor Green
Write-Host "  -> release\StarEdit-Portable.exe ($SizeMB MB)" -ForegroundColor Yellow
Write-Host ""
Write-Host "Double-click StarEdit-Portable.exe on any Windows 10/11 PC to launch the studio and local MCP server."
