$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.Common.ps1')
if (-not (Test-Path -LiteralPath $ConfigPath)) { throw 'Install first.' }
$task = 'LibreTV-SelfHosted-V2'
if (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue) { throw 'Task already exists. Do not overwrite it; review Task Scheduler first.' }
Write-Host 'Run as administrator to register the task. Use a dedicated, low-privilege Windows service account, NOT SYSTEM or a domain administrator.'
$cred = Get-Credential -Message 'Windows account for LibreTV startup task'
if (-not $cred) { exit 0 }
$sid = (New-Object Security.Principal.NTAccount($cred.UserName)).Translate([Security.Principal.SecurityIdentifier]).Value
if ($sid -eq 'S-1-5-18') { throw 'SYSTEM is not allowed.' }
if ((Read-Host "Grant $($cred.UserName) read access to LibreTV private config and register startup? Type YES") -cne 'YES') { exit 0 }
& icacls.exe $Private /grant:r "*$($sid):(OI)(CI)RX" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'ACL update failed.' }
$script = Join-Path $PSScriptRoot 'Start.ps1'
$exe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$action = New-ScheduledTaskAction -Execute $exe -Argument ('-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "'+$script+'"') -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
$plain = $cred.GetNetworkCredential().Password
try {
    Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -User $cred.UserName -Password $plain -RunLevel Limited | Out-Null
    Write-Host 'Startup task registered. Start it manually in Task Scheduler after stopping the foreground server.' -ForegroundColor Green
} finally { $plain = $null; $cred = $null }
