param(
    [Parameter(Mandatory=$true)][string]$BackupDirectory,
    [Parameter(Mandatory=$true)][string]$TargetDatabaseUrl,
    [Parameter(Mandatory=$true)][string]$TargetCvDirectory,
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
if (-not $AppStopped) { throw 'Dừng app trước; -AppStopped xác nhận không có request ghi khi restore.' }
if (-not $PgBin -and (Test-Path -LiteralPath (Join-Path $workspace '.local/pgsql/bin/pg_restore.exe'))) { $PgBin = Join-Path $workspace '.local/pgsql/bin' }
$restoreExe = if ($PgBin) { Join-Path $PgBin 'pg_restore.exe' } else { (Get-Command pg_restore -ErrorAction Stop).Source }
$psqlExe = if ($PgBin) { Join-Path $PgBin 'psql.exe' } else { (Get-Command psql -ErrorAction Stop).Source }
$backupPath = if ([IO.Path]::IsPathRooted($BackupDirectory)) { [IO.Path]::GetFullPath($BackupDirectory) } else { [IO.Path]::GetFullPath((Join-Path $workspace $BackupDirectory)) }
$targetPath = if ([IO.Path]::IsPathRooted($TargetCvDirectory)) { [IO.Path]::GetFullPath($TargetCvDirectory) } else { [IO.Path]::GetFullPath((Join-Path $workspace $TargetCvDirectory)) }
if ($targetPath -eq $backupPath -or $targetPath.StartsWith($backupPath.TrimEnd('\','/') + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'TargetCvDirectory không được nằm trong backup nguồn.' }
if (Test-Path -LiteralPath $targetPath) { throw 'TargetCvDirectory đã tồn tại. Chọn thư mục mới; script không xóa hoặc ghi đè dữ liệu.' }
$manifest = Get-Content -LiteralPath (Join-Path $backupPath 'manifest.json') -Raw | ConvertFrom-Json
if ($manifest.formatVersion -ne 1 -or -not $manifest.complete) { throw 'Manifest không hợp lệ hoặc backup chưa hoàn chỉnh.' }
$dumpPath = Join-Path $backupPath 'database.dump'
if ((Get-Sha256Hex $dumpPath) -ne $manifest.dumpSha256) { throw 'Checksum database.dump không khớp.' }
$cvBackup = [IO.Path]::GetFullPath((Join-Path $backupPath 'cvs'))
$diskFiles = @(Get-ChildItem -LiteralPath $cvBackup -File -Recurse)
if ($diskFiles.Count -ne @($manifest.cvFiles).Count) { throw 'Số file CV trong backup khác manifest; không restore.' }
$seenPaths = @{}
foreach ($entry in $manifest.cvFiles) {
    $filePath = [IO.Path]::GetFullPath((Join-Path $cvBackup $entry.path))
    if (-not $filePath.StartsWith($cvBackup + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Manifest chứa đường dẫn CV ngoài backup.' }
    if ($seenPaths.ContainsKey($filePath)) { throw 'Manifest có đường dẫn CV trùng.' }
    $seenPaths[$filePath] = $true
    if ((Get-Sha256Hex $filePath) -ne $entry.sha256) { throw "Checksum CV không khớp: $($entry.path)" }
}
$uri = [Uri]$TargetDatabaseUrl
if ($uri.Scheme -notin @('postgres','postgresql')) { throw 'TargetDatabaseUrl không hợp lệ.' }
$targetDb = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart('/'))
if (-not $targetDb -or $targetDb -eq $manifest.sourceDatabase -or $targetDb -in @('postgres','template0','template1')) { throw 'Restore yêu cầu database đích khác source và khác database hệ thống, đã tạo và đang rỗng.' }
$oldEnv = @{}
foreach ($key in @('PGHOST','PGPORT','PGUSER','PGPASSWORD','PGDATABASE')) { $oldEnv[$key] = [Environment]::GetEnvironmentVariable($key,'Process') }
try {
    $credentials = $uri.UserInfo.Split(':',2)
    $env:PGHOST = $uri.Host
    $env:PGPORT = if ($uri.Port -gt 0) { [string]$uri.Port } else { '5432' }
    $env:PGUSER = [Uri]::UnescapeDataString($credentials[0])
    $env:PGPASSWORD = if ($credentials.Length -gt 1) { [Uri]::UnescapeDataString($credentials[1]) } else { '' }
    $env:PGDATABASE = $targetDb
    $count = & $psqlExe --no-psqlrc --tuples-only --no-align --set ON_ERROR_STOP=1 --command "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND c.relkind IN ('r','v','m','S','p');"
    if ($LASTEXITCODE -ne 0 -or ([string]$count).Trim() -ne '0') { throw 'Database đích không truy cập được hoặc chưa rỗng; không restore.' }
    & $restoreExe --exit-on-error --single-transaction --no-owner --no-acl --dbname $targetDb $dumpPath
    if ($LASTEXITCODE -ne 0) { throw 'pg_restore thất bại; transaction DB đã rollback. Chưa sao chép CV.' }
    Copy-Item -LiteralPath $cvBackup -Destination $targetPath -Recurse
    Write-Output "Đã restore sang database $targetDb và CV $targetPath. Đổi DATABASE_URL/CV_DIRECTORY rồi chạy npm run db:audit-cv trước khi mở app."
} finally {
    foreach ($key in $oldEnv.Keys) { [Environment]::SetEnvironmentVariable($key,$oldEnv[$key],'Process') }
}
