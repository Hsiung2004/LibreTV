$ErrorActionPreference = 'Stop'
$Private = Join-Path (Split-Path $PSScriptRoot -Parent) 'private'
$ConfigPath = Join-Path $Private 'config.json'
function Read-Secret([string]$Prompt) {
    $secure = Read-Host $Prompt -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
function Read-Default([string]$Prompt,[string]$Default) {
    $v = Read-Host "$Prompt [$Default]"
    if ([string]::IsNullOrWhiteSpace($v)) { $Default } else { $v.Trim() }
}
function Set-PrivateAcl {
    if (-not (Test-Path -LiteralPath $Private)) { New-Item -ItemType Directory -Path $Private | Out-Null }
    if ((Get-Item -LiteralPath $Private).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Private directory must not be a junction or symlink.' }
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true,$false)
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl.SetOwner($identity)
    foreach ($sid in @($identity.Value,'S-1-5-18','S-1-5-32-544') | Select-Object -Unique) {
        $rule = [Security.AccessControl.FileSystemAccessRule]::new(
            [Security.Principal.SecurityIdentifier]::new($sid),
            [Security.AccessControl.FileSystemRights]::FullControl,
            ([Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit),
            [Security.AccessControl.PropagationFlags]::None,
            [Security.AccessControl.AccessControlType]::Allow)
        $acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $Private -AclObject $acl
}
function Load-Config {
    if (-not (Test-Path -LiteralPath $ConfigPath -PathType Leaf)) { throw 'Run Install.bat first.' }
    $cfg = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json
    foreach ($k in @('DB_HOST','DB_PORT','DB_NAME','DB_USER','DB_PASSWORD','PORT','PUBLIC_ORIGIN','ALLOW_LOCAL_HTTP','PROXY_HOSTS','SESSION_HOURS')) {
        [Environment]::SetEnvironmentVariable($k,[string]$cfg.$k,'Process')
    }
    if (-not (Test-Path -LiteralPath $cfg.NodePath -PathType Leaf)) { throw 'Configured Node.js executable not found.' }
    return $cfg
}
function Invoke-CheckedNode($cfg,[string[]]$Arguments) {
    & $cfg.NodePath @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Node command failed (exit $LASTEXITCODE)." }
}
function Clear-PrivateEnvironment {
    foreach ($k in @('DB_PASSWORD','LIBRETV_NEW_PASSWORD')) {
        [Environment]::SetEnvironmentVariable($k,$null,'Process')
    }
}
