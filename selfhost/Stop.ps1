$ErrorActionPreference = 'Stop'
$task = Get-ScheduledTask -TaskName 'LibreTV-SelfHosted-V2' -ErrorAction SilentlyContinue
if ($task) { Stop-ScheduledTask -TaskName $task.TaskName; Write-Host 'LibreTV startup task stopped.' }
else { Write-Host 'No startup task. For a foreground server use Ctrl+C in its console.' }
