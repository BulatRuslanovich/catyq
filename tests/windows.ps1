# Exercise the extracted package on a disposable Windows runner.
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:RUNNER_TEMP ([guid]::NewGuid().ToString('N'))
$version = python deploy/package.py version
if ($LASTEXITCODE) { throw 'Version check failed' }
Expand-Archive -LiteralPath "release/Catyq-$version-windows-x64.zip" -DestinationPath $root
Set-Location "$root/Catyq"
$data = New-Item -ItemType Directory "$root/data"
$password = [guid]::NewGuid().ToString('N')
# Match the launcher even when the runner sets a BOM-emitting pipeline encoding.
$OutputEncoding = [Text.UTF8Encoding]::new($false)
$hash = $password | & .\backend\target\release\catyq-app.exe hash
if ($LASTEXITCODE) { throw 'hash failed' }
[IO.File]::WriteAllText("$data/owner.hash", $hash)
$process = Start-Process powershell.exe -WindowStyle Hidden -PassThru -ArgumentList "-NoProfile -File .\Start-Catyq.ps1 -DataDirectory `"$data`""
try {
  $url = 'http://127.0.0.1:8787'
  for ($i = 0; $i -lt 120; $i++) {
    if ($process.HasExited) { throw 'Launcher exited' }
    try {
      if ((Invoke-RestMethod "$url/health/ready").ready) { break }
    } catch { Start-Sleep 1 }
  }
  if ((Invoke-WebRequest -UseBasicParsing $url).StatusCode -ne 200) { throw 'Missing web client' }
  $body = @{password=$password;mobile=$true} | ConvertTo-Json
  $auth = Invoke-RestMethod "$url/api/v1/auth/login" -Method Post -Headers @{'X-Catyq'='1'} -ContentType 'application/json' -Body $body
  if (!$auth.access) { throw 'Login failed' }
} finally {
  if (!$process.HasExited) { taskkill.exe /PID $process.Id /T /F }
}
