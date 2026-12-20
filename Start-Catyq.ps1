#Requires -Version 5.1
param(
  [string]$DataDirectory = (Join-Path $env:LOCALAPPDATA 'Catyq'),
  [int]$Port = 8787,
  [switch]$Rebuild
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$OutputEncoding = [Text.UTF8Encoding]::new($false)
$DataDirectory = [IO.Path]::GetFullPath($DataDirectory)
$server = Join-Path $PSScriptRoot 'backend/target/release/catyq-app.exe'

function Assert-CatyqSuccess {
  if ($LASTEXITCODE -ne 0) { throw "Команда завершилась с ошибкой $LASTEXITCODE" }
}

$env:CATYQ_READER = Join-Path $PSScriptRoot 'backend/target/wasm32-wasip1/release/statement-reader.wasm'
if (!(Get-Command node.exe -ErrorAction SilentlyContinue)) { throw 'Установите Node.js 24 с npm и откройте PowerShell заново.' }

if ($Rebuild -or !(Test-Path $env:CATYQ_READER)) {
  rustup target add wasm32-wasip1
  Assert-CatyqSuccess
  $readerArgs = @(
    'rustc', '--manifest-path', 'backend/Cargo.toml',
    '--target', 'wasm32-wasip1', '--locked', '--release',
    '-p', 'catyq-import', '--bin', 'statement-reader',
    '--', '-C', 'link-arg=--max-memory=805306368'
  )
  cargo @readerArgs
  Assert-CatyqSuccess
}

if ($Rebuild -or !(Test-Path $server)) {
  cargo build --manifest-path backend/Cargo.toml --release --locked -p catyq-app
  Assert-CatyqSuccess
}

if ($Rebuild -or !(Test-Path 'frontend/out/index.html')) {
  $env:NEXT_TELEMETRY_DISABLED = '1'
  npm.cmd ci --prefix frontend --no-audit --no-fund
  Assert-CatyqSuccess
  npm.cmd run build --prefix frontend
  Assert-CatyqSuccess
}

[IO.Directory]::CreateDirectory($DataDirectory) | Out-Null
$env:CATYQ_DB = Join-Path $DataDirectory 'catyq.sqlite'
$ownerFile = Join-Path $DataDirectory 'owner.hash'
$env:WEB_DIR = Join-Path $PSScriptRoot 'frontend/out'
$env:BIND = "127.0.0.1:$Port"
$env:CATYQ_LOCAL = '1'
if (!(Test-Path $ownerFile)) {
  $password = Read-Host 'Задайте пароль Catyq (не менее 12 символов)' -AsSecureString
  try {
    $hash = [Net.NetworkCredential]::new('', $password).Password | & $server hash
    Assert-CatyqSuccess
    [IO.File]::WriteAllText($ownerFile, $hash)
  } finally {
    $password.Dispose()
  }
}
$env:OWNER_HASH = [IO.File]::ReadAllText($ownerFile).Trim()
try {
  Write-Host "Catyq  http://127.0.0.1:$Port   Ctrl+C для остановки"
  & $server
  Assert-CatyqSuccess
} finally {
  Remove-Item Env:CATYQ_DB, Env:OWNER_HASH
}
