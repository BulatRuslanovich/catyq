#Requires -Version 5.1
param(
  [string]$DataDirectory = (Join-Path $env:LOCALAPPDATA 'Catyq'),
  [int]$Port = 8787,
  [int]$DatabasePort = 54840,
  [switch]$Rebuild
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$OutputEncoding=[Text.UTF8Encoding]::new($false)
$DataDirectory = [IO.Path]::GetFullPath($DataDirectory)
$server = Join-Path $PSScriptRoot 'backend/target/v2/release/catyq-app.exe'
$bin = Join-Path $PSScriptRoot 'deploy/windows/node_modules/@embedded-postgres/windows-x64/native/bin'
function Assert-CatyqSuccess {
  if ($LASTEXITCODE -ne 0) { throw "Команда завершилась с ошибкой $LASTEXITCODE" }
}
$env:CATYQ_READER = Join-Path $PSScriptRoot 'backend/target/wasm32-wasip1/release/statement-reader.wasm'
if (!(Get-Command node.exe -ErrorAction SilentlyContinue)) { throw 'Установите Node.js 24 с npm и откройте PowerShell заново.' }
if ($Rebuild -or !(Test-Path $env:CATYQ_READER)) {
  rustup target add wasm32-wasip1
  Assert-CatyqSuccess
  cargo rustc --manifest-path backend/Cargo.toml --target wasm32-wasip1 --locked --release -p catyq-import --bin statement-reader -- -C link-arg=--max-memory=805306368
  Assert-CatyqSuccess
}
if ($Rebuild -or !(Test-Path $server)) {
  cargo build --manifest-path backend/Cargo.toml --release --locked -p catyq-app --target-dir backend/target/v2
  Assert-CatyqSuccess
}
if ($Rebuild -or !(Test-Path 'frontend/out-v2/index.html')) {
  $env:NEXT_TELEMETRY_DISABLED = '1'
  npm.cmd ci --prefix frontend --no-audit --no-fund
  Assert-CatyqSuccess
  npm.cmd run build --prefix frontend
  Assert-CatyqSuccess
}
if (!(Test-Path "$bin/postgres.exe")) {
  npm.cmd ci --prefix deploy/windows --no-audit --no-fund
  Assert-CatyqSuccess
}
[IO.Directory]::CreateDirectory($DataDirectory) | Out-Null
$db = Join-Path $DataDirectory 'pgdata'
$dbPassword = Join-Path $DataDirectory 'db.key'
$env:PASSWORD_FILE = Join-Path $DataDirectory 'owner.hash'
$env:BACKUP_KEY_FILE = Join-Path $DataDirectory 'backup.key'
$env:BACKUP_DIR = Join-Path $DataDirectory 'backups'
$env:WEB_DIR = Join-Path $PSScriptRoot 'frontend/out-v2'
$env:BIND = "127.0.0.1:$Port"
$env:CATYQ_LOCAL = '1'
if (!(Test-Path $env:PASSWORD_FILE)) {
  $password = Read-Host 'Задайте пароль Catyq (не менее 12 символов)' -AsSecureString
  try {
    $hash = [Net.NetworkCredential]::new('', $password).Password | & $server hash
    Assert-CatyqSuccess
    [IO.File]::WriteAllText($env:PASSWORD_FILE, $hash)
  } finally { $password.Dispose() }
}
if (!(Test-Path "$db/PG_VERSION")) {
  if (!(Test-Path $dbPassword)) {
    [IO.File]::WriteAllText($dbPassword, [guid]::NewGuid().ToString('N'))
  }
  & "$bin/initdb.exe" -D $db -U catyq "--pwfile=$dbPassword" -A scram-sha-256 -E UTF8 --locale=C
  Assert-CatyqSuccess
}
if (!(Test-Path $env:BACKUP_KEY_FILE)) {
  if (Test-Path $env:BACKUP_DIR) {throw 'Восстановите исходный backup.key'}
  $bytes = New-Object byte[] 32
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  [IO.File]::WriteAllBytes($env:BACKUP_KEY_FILE,$bytes)
}
$env:DATABASE_URL = "postgres://catyq:$(Get-Content -LiteralPath $dbPassword -Raw)@127.0.0.1:$DatabasePort/postgres"
& "$bin/pg_ctl.exe" -D $db -l "$DataDirectory/postgres.log" -o "-h 127.0.0.1 -p $DatabasePort" -w start
Assert-CatyqSuccess
try {
  Write-Host "Catyq  http://127.0.0.1:$Port   Ctrl+C для остановки"
  & $server
  Assert-CatyqSuccess
} finally {
  & "$bin/pg_ctl.exe" -D $db -m fast -w stop
  Remove-Item Env:DATABASE_URL
}
