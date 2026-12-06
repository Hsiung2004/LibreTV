$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.Common.ps1')
$cfg = Load-Config
try {
    $dump = Get-Command mariadb-dump.exe -ErrorAction SilentlyContinue
    if (-not $dump) { $dump = Get-Command mysqldump.exe -ErrorAction SilentlyContinue }
    if (-not $dump) { throw 'Add MariaDB bin directory to PATH (mariadb-dump.exe or mysqldump.exe).' }
    $dir = Join-Path $Private 'backups'
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    $file = Join-Path $dir ("libretv_"+(Get-Date -Format 'yyyyMMdd_HHmmss')+".sql")
    Write-Host 'Enter the database password at the dump prompt. The SQL file contains private user data.'
    & $dump.Source --host=$($cfg.DB_HOST) --port=$($cfg.DB_PORT) --user=$($cfg.DB_USER) --password --single-transaction --quick --skip-lock-tables --result-file=$file $cfg.DB_NAME
    if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue; throw 'Backup failed.' }
    Write-Host "Backup complete: $file" -ForegroundColor Green
} finally { Clear-PrivateEnvironment }
