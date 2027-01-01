<#
.SYNOPSIS
  One-click Windows PowerShell launcher for GRAMVISTA V6.
.DESCRIPTION
  Verifies Node.js 22+, creates .env.local with a generated APP_SECRET if missing,
  installs npm packages if node_modules is missing, runs database setup if .data/gramvista
  is missing, builds the production app if .next is missing, and starts the server.
#>
$ErrorActionPreference = "Stop"

Write-Host "=== GRAMVISTA V6 Launcher ===" -ForegroundColor Yellow

# 1. Check Node.js version
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js is not installed. Please install Node.js 22 LTS from https://nodejs.org/"
  exit 1
}
$nodeVersion = (node -v).TrimStart('v')
$major = [int]($nodeVersion.Split('.')[0])
if ($major -lt 20) {
  Write-Warning "Detected Node.js v$nodeVersion. Node.js 22 LTS is strongly recommended (Vitest/Vite may fail on Node 18)."
} else {
  Write-Host "Node.js v$nodeVersion detected." -ForegroundColor Green
}

# 2. Ensure .env.local exists with a random APP_SECRET
if (-not (Test-Path ".env.local")) {
  Write-Host "Creating .env.local from .env.example with a random APP_SECRET..." -ForegroundColor Cyan
  $secret = -join ((48..57)+(65..90)+(97..122) | Get-Random -Count 48 | ForEach-Object { [char]$_ })
  $content = (Get-Content ".env.example" -Raw) -replace "APP_SECRET=.*", "APP_SECRET=$secret"
  Set-Content -Path ".env.local" -Value $content -Encoding UTF8
}

# 3. Install dependencies if needed
if (-not (Test-Path "node_modules")) {
  Write-Host "Installing dependencies (npm.cmd ci)..." -ForegroundColor Cyan
  & npm.cmd ci
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

# 4. Initialize embedded PGlite database if needed
if (-not (Test-Path ".data\gramvista")) {
  Write-Host "Initializing database and demo seed (npm.cmd run setup)..." -ForegroundColor Cyan
  & npm.cmd run setup
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

# 5. Build production bundle if needed
if (-not (Test-Path ".next\BUILD_ID")) {
  Write-Host "Building production app (npm.cmd run build)..." -ForegroundColor Cyan
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

# 6. Start server
Write-Host "Starting GRAMVISTA V6 on http://localhost:3000 ..." -ForegroundColor Green
& npm.cmd run start
