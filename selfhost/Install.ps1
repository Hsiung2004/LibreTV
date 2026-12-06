$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.Common.ps1')
Set-Location -LiteralPath $PSScriptRoot
try {
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $npm = (Get-Command npm.cmd -ErrorAction Stop).Source
    $major = & $node -p "process.versions.node.split('.')[0]"
    if ($major -notin @('24','26')) { throw 'Install Node.js 24 or 26 LTS (x64) before continuing.' }
    Write-Host 'LibreTV Self-Hosted V2.0 R1 - isolated installation' -ForegroundColor Cyan
    if (-not (Test-Path -LiteralPath $ConfigPath)) {
        Set-PrivateAcl
        Write-Host 'Prepare a dedicated MariaDB database/account first. See README_zh-TW.md.'
        $dbName = Read-Default 'Database name' 'libretv'
        if ($dbName -cnotmatch '^libretv(?:_[a-z0-9_]+)?$') { throw 'Use only a dedicated libretv database.' }
        $dbUser = Read-Default 'Database account' 'libretv_app'
        if ($dbUser -in @('root','admin')) { throw 'Do not use a database administrator account.' }
        $dbHost = Read-Default 'Database host' '127.0.0.1'
        $dbPort = Read-Default 'Database port' '3306'
        $dbPass = Read-Secret 'Database password'
        if ([string]::IsNullOrEmpty($dbPass)) { throw 'Database password is required.' }
        $port = Read-Default 'Loopback HTTP port' '18090'
        if ($port -notmatch '^\d+$' -or [int]$port -lt 1024 -or [int]$port -gt 65535) { throw 'Invalid port.' }
        $origin = Read-Default 'Browser origin (local test or HTTPS domain)' "http://127.0.0.1:$port"
        $hosts = Read-Default 'Approved source hostnames (comma-separated)' 'movie.douban.com,img1.doubanio.com,img2.doubanio.com,img3.doubanio.com,img9.doubanio.com'
        $cfg = [ordered]@{NodePath=$node;DB_HOST=$dbHost;DB_PORT=$dbPort;DB_NAME=$dbName;DB_USER=$dbUser;DB_PASSWORD=$dbPass;PORT=$port;PUBLIC_ORIGIN=$origin;ALLOW_LOCAL_HTTP= $(if($origin -eq "http://127.0.0.1:$port"){'1'}else{'0'});PROXY_HOSTS=$hosts;SESSION_HOURS='12'}
        $cfg | ConvertTo-Json | Set-Content -LiteralPath $ConfigPath -Encoding UTF8
        $dbPass = $null
    } else { Write-Host 'Existing configuration retained. No data will be overwritten.' }
    $cfg = Load-Config
    & $npm install --omit=dev --ignore-scripts --no-audit
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    Invoke-CheckedNode $cfg @('account.mjs','init')
    Invoke-CheckedNode $cfg @('account.mjs','list')
    if ((Read-Host 'Create an administrator now? (Y/N)') -match '^[Yy]$') {
        $name = Read-Default 'Administrator username' 'libretvadmin'
        $p1 = Read-Secret 'Administrator password (12+ characters)'
        $p2 = Read-Secret 'Repeat administrator password'
        if ($p1 -cne $p2) { throw 'Passwords do not match.' }
        $env:LIBRETV_NEW_PASSWORD = $p1
        $p1 = $null; $p2 = $null
        Invoke-CheckedNode $cfg @('account.mjs','create',$name,'admin')
    }
    Write-Host 'Installation completed. Run Start.bat, then open the configured origin.' -ForegroundColor Green
} catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
finally { Clear-PrivateEnvironment }
