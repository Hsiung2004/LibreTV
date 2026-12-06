$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.Common.ps1')
Set-Location -LiteralPath $PSScriptRoot
try {
    $cfg = Load-Config
    Invoke-CheckedNode $cfg @('server.mjs')
} finally { Clear-PrivateEnvironment }
