param(
    [Parameter(Mandatory=$true)][string]$OutputDirectory,
    [string]$DatabaseUrl = $env:DATABASE_URL,
    [string]$CvDirectory = $env:CV_DIRECTORY,
    [string]$PgBin = $env:PG_BIN,
    [switch]$AppStopped
)
$ErrorActionPreference = 'Stop'
function Get-Sha256Hex([string]$LiteralPath) {
    $hash = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($LiteralPath)
    try { return [BitConverter]::ToString($hash.ComputeHash($stream)).Replace('-','') }
    finally { $stream.Dispose(); $hash.Dispose() }
}
$workspace = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
function Read-Setting([string]$Name) {
    $file = Join-Path $workspace '.env'
    if (Test-Path -LiteralPath $file) {
        foreach ($line in Get-Content -LiteralPath $file) {
            if ($line -match ('^\s*' + [regex]::Escape($Name) + '\s*=\s*(.*)$')) { return $Matches[1].Trim().Trim('"').Trim("'") }
        }
    }
    return $null
}
if (-not $AppStopped) { throw 'Dừng npm run dev/start trước, rồi chạy lại với -AppStopped để xác nhận không còn ghi DB/CV.' }
if (-not $DatabaseUrl) { $DatabaseUrl = Read-Setting 'DATABASE_URL' }
if (-not $CvDirectory) { $CvDirectory = Read-Setting 'CV_DIRECTORY' }
if (-not $CvDirectory) { $CvDirectory = 'server/storage/cvs' }
if (-not $PgBin) { $PgBin = Read-Setting 'PG_BIN' }
if (-not $PgBin -and (Test-Path -LiteralPath (Join-Path $workspace '.local/pgsql/bin/pg_dump.exe'))) { $PgBin = Join-Path $workspace '.local/pgsql/bin' }
if (-not $DatabaseUrl) { throw 'Thiếu DATABASE_URL.' }
$uri = [Uri]$DatabaseUrl
if ($uri.Scheme -notin @('postgres','postgresql')) { throw 'DATABASE_URL phải là postgres:// hoặc postgresql://.' }
$sourceDb = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart('/'))
if (-not $sourceDb) { throw 'DATABASE_URL thiếu tên database.' }
$dumpExe = if ($PgBin) { Join-Path $PgBin 'pg_dump.exe' } else { (Get-Command pg_dump -ErrorAction Stop).Source }
$cvSource = if ([IO.Path]::IsPathRooted($CvDirectory)) { [IO.Path]::GetFullPath($CvDirectory) } else { [IO.Path]::GetFullPath((Join-Path $workspace $CvDirectory)) }
if (-not (Test-Path -LiteralPath $cvSource -PathType Container)) { throw "Không có thư mục CV: $cvSource" }
$outputPath = if ([IO.Path]::IsPathRooted($OutputDirectory)) { [IO.Path]::GetFullPath($OutputDirectory) } else { [IO.Path]::GetFullPath((Join-Path $workspace $OutputDirectory)) }
if ($outputPath -eq $cvSource -or $outputPath.StartsWith($cvSource.TrimEnd('\','/') + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'OutputDirectory không được nằm trong thư mục CV nguồn.' }
if (Test-Path -LiteralPath $outputPath) { throw 'OutputDirectory đã tồn tại. Chọn thư mục mới; script không ghi đè bản backup.' }
New-Item -ItemType Directory -Path $outputPath | Out-Null
$oldEnv = @{}
foreach ($key in @('PGHOST','PGPORT','PGUSER','PGPASSWORD','PGDATABASE')) { $oldEnv[$key] = [Environment]::GetEnvironmentVariable($key,'Process') }
try {
    $credentials = $uri.UserInfo.Split(':',2)
    $env:PGHOST = $uri.Host
    $env:PGPORT = if ($uri.Port -gt 0) { [string]$uri.Port } else { '5432' }
    $env:PGUSER = [Uri]::UnescapeDataString($credentials[0])
    $env:PGPASSWORD = if ($credentials.Length -gt 1) { [Uri]::UnescapeDataString($credentials[1]) } else { '' }
    $env:PGDATABASE = $sourceDb
    & $dumpExe --format=custom --no-owner --no-acl --file (Join-Path $outputPath 'database.dump')
    if ($LASTEXITCODE -ne 0) { throw 'pg_dump thất bại; thư mục này chưa phải backup hoàn chỉnh.' }
    Copy-Item -LiteralPath $cvSource -Destination (Join-Path $outputPath 'cvs') -Recurse
    $fileManifest = @(Get-ChildItem -LiteralPath (Join-Path $outputPath 'cvs') -File -Recurse | ForEach-Object {
        @{ path=$_.FullName.Substring((Join-Path $outputPath 'cvs').Length).TrimStart('\','/'); size=$_.Length; sha256=(Get-Sha256Hex $_.FullName) }
    })
    @{ formatVersion=1; complete=$true; createdAtUtc=[DateTime]::UtcNow.ToString('o'); sourceDatabase=$sourceDb; cvFiles=$fileManifest; dumpSha256=(Get-Sha256Hex (Join-Path $outputPath 'database.dump')) } | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $outputPath 'manifest.json') -Encoding UTF8
    Write-Output "Backup DB và CV hoàn chỉnh: $outputPath"
} finally {
    foreach ($key in $oldEnv.Keys) { [Environment]::SetEnvironmentVariable($key,$oldEnv[$key],'Process') }
}
