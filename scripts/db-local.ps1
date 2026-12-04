param(
  [ValidateSet('setup','start','stop','status')][string]$Action = 'status',
  [int]$Port = 55432
)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$localRoot = Join-Path $projectRoot '.local'
$pgRoot = Join-Path $localRoot 'pgsql'
$dataRoot = Join-Path $localRoot 'pgdata'
$pgBin = if ($env:PG_BIN) { $env:PG_BIN } else { Join-Path $pgRoot 'bin' }
$envPath = Join-Path $projectRoot '.env'
function Invoke-Pg([string]$Tool, [string[]]$ToolArgs) {
  & (Join-Path $pgBin "$Tool.exe") @ToolArgs
  if ($LASTEXITCODE -ne 0) { throw "$Tool failed (exit $LASTEXITCODE)." }
}
function Get-DbCredentials {
  if (-not (Test-Path -LiteralPath $envPath)) { throw 'Missing .env. Run npm run db:setup.' }
  $line = Get-Content -LiteralPath $envPath | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
  $uri = [Uri]($line.Substring('DATABASE_URL='.Length).Trim('"',"'"))
  $userParts = $uri.UserInfo.Split(':',2)
  return @{User=[Uri]::UnescapeDataString($userParts[0]); Password=[Uri]::UnescapeDataString($userParts[1]); Port=$uri.Port}
}
if ($Action -eq 'setup') {
  New-Item -ItemType Directory -Force -Path $localRoot | Out-Null
  if (-not (Test-Path -LiteralPath (Join-Path $pgBin 'initdb.exe'))) {
    if ($env:PG_BIN) { throw 'PG_BIN does not contain initdb.exe.' }
    $archive = Join-Path $localRoot 'postgresql-18.6-5-windows-x64-binaries.zip'
    $url = 'https://get.enterprisedb.com/postgresql/postgresql-18.6-5-windows-x64-binaries.zip'
    if (-not (Test-Path -LiteralPath $archive)) {
      Write-Host 'Downloading PostgreSQL 18 binaries from EDB...'
      Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $archive
    }
    Write-Host 'Extracting PostgreSQL binaries...'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
      foreach ($entry in $zip.Entries) {
        # pgAdmin/docs are unnecessary for the local database runtime.
        if ($entry.FullName -notmatch '^pgsql/(bin|lib|share)/') { continue }
        $target = [IO.Path]::GetFullPath((Join-Path $localRoot $entry.FullName))
        if (-not $target.StartsWith($pgRoot + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe archive path.' }
        if ($entry.FullName.EndsWith('/')) { New-Item -ItemType Directory -Force -Path $target | Out-Null; continue }
        New-Item -ItemType Directory -Force -Path ([IO.Path]::GetDirectoryName($target)) | Out-Null
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$target,$true)
      }
    } finally { $zip.Dispose() }
  }
  if (-not (Test-Path -LiteralPath $envPath)) {
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $passwordBytes = New-Object byte[] 24; $rng.GetBytes($passwordBytes)
    $secretBytes = New-Object byte[] 48; $rng.GetBytes($secretBytes); $rng.Dispose()
    $dbPassword = [BitConverter]::ToString($passwordBytes).Replace('-','').ToLowerInvariant()
    $sessionSecret = [BitConverter]::ToString($secretBytes).Replace('-','').ToLowerInvariant()
    @("DATABASE_URL=postgresql://postgres:$dbPassword@127.0.0.1:$Port/dacs2", "TEST_DATABASE_URL=postgresql://postgres:$dbPassword@127.0.0.1:$Port/dacs2_test", "SESSION_SECRET=$sessionSecret", 'PORT=3000','HOST=127.0.0.1','APP_ORIGIN=http://localhost:3000','NODE_ENV=development','CV_DIRECTORY=./server/storage/cvs') | Set-Content -LiteralPath $envPath -Encoding UTF8
  }
  $credentials = Get-DbCredentials
  if (-not (Test-Path -LiteralPath (Join-Path $dataRoot 'PG_VERSION'))) {
    $passwordFile = Join-Path $localRoot 'initdb-password.tmp'
    try {
      [IO.File]::WriteAllText($passwordFile,$credentials.Password + "`n",[Text.UTF8Encoding]::new($false))
      Invoke-Pg 'initdb' @('-D',$dataRoot,'-U',$credentials.User,'--auth=scram-sha-256','--encoding=UTF8','--locale=C',"--pwfile=$passwordFile")
    } finally { if (Test-Path -LiteralPath $passwordFile) { Remove-Item -LiteralPath $passwordFile -Force } }
    Add-Content -LiteralPath (Join-Path $dataRoot 'postgresql.conf') -Value "`nlisten_addresses = '127.0.0.1'`nport = $($credentials.Port)`n"
  }
  $Action = 'start'
  $createDatabases = $true
}
if (-not (Test-Path -LiteralPath (Join-Path $pgBin 'pg_ctl.exe'))) { throw 'PostgreSQL runtime missing. Run npm run db:setup.' }
if ($Action -eq 'status') {
  & (Join-Path $pgBin 'pg_ctl.exe') '-D' $dataRoot 'status'
  exit $LASTEXITCODE
}
if ($Action -eq 'stop') { Invoke-Pg 'pg_ctl' @('-D',$dataRoot,'-m','fast','-w','stop'); exit }
if ($Action -eq 'start') {
  & (Join-Path $pgBin 'pg_ctl.exe') '-D' $dataRoot 'status' *> $null
  if ($LASTEXITCODE -ne 0) {
    $pgCtlArgs = @('-D',('"' + $dataRoot + '"'),'-l',('"' + (Join-Path $localRoot 'postgresql.log') + '"'),'-w','start')
    $process = Start-Process -WindowStyle Hidden -FilePath (Join-Path $pgBin 'pg_ctl.exe') -ArgumentList $pgCtlArgs -PassThru
    # Start-Process -Wait also waits for descendant postgres.exe processes.
    # Wait only for pg_ctl; the database is intentionally left running.
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw 'PostgreSQL startup failed. See .local/postgresql.log.' }
  }
  if ($createDatabases) {
    $credentials = Get-DbCredentials
    $env:PGPASSWORD = $credentials.Password
    try {
      foreach ($database in @('dacs2','dacs2_test')) {
        $exists = & (Join-Path $pgBin 'psql.exe') '-h' '127.0.0.1' '-p' "$($credentials.Port)" '-U' $credentials.User '-d' 'postgres' '-tAc' "SELECT 1 FROM pg_database WHERE datname = '$database'"
        if ($LASTEXITCODE -ne 0) { throw 'Database connection failed.' }
        if ($exists -ne '1') { Invoke-Pg 'createdb' @('-h','127.0.0.1','-p',"$($credentials.Port)",'-U',$credentials.User,$database) }
      }
    } finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
  }
  Write-Host 'Local PostgreSQL ready. Next: npm run db:migrate; npm run db:seed.'
}
