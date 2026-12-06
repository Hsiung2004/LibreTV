$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.Common.ps1')
Set-Location -LiteralPath $PSScriptRoot
try {
    $cfg = Load-Config
    Write-Host 'Commands: list, create, reset, disable, enable, revoke'
    $cmd = (Read-Host 'Command').Trim().ToLowerInvariant()
    if ($cmd -notin @('list','create','reset','disable','enable','revoke')) { throw 'Invalid command.' }
    if ($cmd -eq 'list') { Invoke-CheckedNode $cfg @('account.mjs','list'); exit 0 }
    $name = Read-Host 'Username'
    $role = 'user'
    if ($cmd -eq 'create') { $role = Read-Default 'Role (admin/user)' 'user' }
    if ($cmd -in @('create','reset')) {
        $p1 = Read-Secret 'New password (12+ characters)'
        $p2 = Read-Secret 'Repeat password'
        if ($p1 -cne $p2) { throw 'Passwords do not match.' }
        $env:LIBRETV_NEW_PASSWORD = $p1; $p1 = $null; $p2 = $null
    }
    if ($cmd -in @('disable','reset','revoke') -and (Read-Host "Confirm $cmd for $name (type YES)") -cne 'YES') { exit 0 }
    Invoke-CheckedNode $cfg @('account.mjs',$cmd,$name,$role)
} finally { Clear-PrivateEnvironment }
