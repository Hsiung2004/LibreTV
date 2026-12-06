$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.Common.ps1')
Set-Location -LiteralPath $PSScriptRoot
$cfg = Load-Config
try {
    & $cfg.NodePath --version
    Invoke-CheckedNode $cfg @('--test','security.test.mjs')
    Invoke-CheckedNode $cfg @('account.mjs','list')
    try {
        Invoke-RestMethod -Uri "http://127.0.0.1:$($cfg.PORT)/healthz" -TimeoutSec 5 | ConvertTo-Json
    } catch { Write-Warning 'Health endpoint unreachable. Start the server and check its console.' }
} finally { Clear-PrivateEnvironment }
