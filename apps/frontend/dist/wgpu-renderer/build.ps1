# ═══════════════════════════════════════════════════════════
# build.ps1 — Build the Rust WebGPU renderer to WASM
#
# Prerequisites:
#   1. Rust toolchain:  rustup target add wasm32-unknown-unknown
#   2. wasm-pack:       cargo install wasm-pack
#
# Usage:  .\build.ps1          (release)
#         .\build.ps1 -dev     (debug, faster compile)
# ═══════════════════════════════════════════════════════════

param([switch]$dev)

$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot

if ($dev) {
    Write-Host "🔨 Building neuron-gpu (debug)..." -ForegroundColor Cyan
    wasm-pack build --target web --dev
} else {
    Write-Host "🔨 Building neuron-gpu (release)..." -ForegroundColor Cyan
    wasm-pack build --target web --release
}

if ($LASTEXITCODE -eq 0) {
    Write-Host "✅ Build complete → pkg/" -ForegroundColor Green
    Write-Host "   Load in HTML:  import init from './wgpu-renderer/pkg/neuron_gpu.js'" -ForegroundColor DarkGray
} else {
    Write-Host "❌ Build failed" -ForegroundColor Red
    exit 1
}

Pop-Location
