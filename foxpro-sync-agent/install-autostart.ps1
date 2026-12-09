# One-time install. Run PowerShell AS ADMINISTRATOR inside this folder:
#   powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1
# Creates a Windows scheduled task that starts run-agent.bat at every boot (as SYSTEM),
# never times out, and restarts if it stops.

$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$bat = Join-Path $dir "run-agent.bat"
if (-not (Test-Path $bat)) { Write-Host "run-agent.bat not found next to this script." -ForegroundColor Red; exit 1 }
if (-not (Test-Path (Join-Path $dir ".env"))) { Write-Host "WARNING: .env not found in $dir" -ForegroundColor Yellow }
if (-not (Test-Path (Join-Path $dir "node_modules"))) { Write-Host "WARNING: node_modules missing - run 'npm install' first." -ForegroundColor Yellow }
if ($dir -like "*\Desktop\*" -or $dir -like "*\desktop\*") {
  Write-Host "WARNING: folder is on a user Desktop. Better move the whole folder to e.g. C:\barno\foxpro-sync-agent first." -ForegroundColor Yellow
}

$name = "BarnoSyncAgent"
$action    = New-ScheduledTaskAction -Execute $bat -WorkingDirectory $dir
$trigger   = New-ScheduledTaskTrigger -AtStartup
$settings  = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName $name
Start-Sleep -Seconds 5
Get-ScheduledTask -TaskName $name | Get-ScheduledTaskInfo | Format-List LastRunTime, LastTaskResult
Write-Host ""
Write-Host "Installed. Watch the log with:" -ForegroundColor Green
Write-Host "  Get-Content `"$dir\agent.log`" -Tail 30 -Wait"
Write-Host "To remove:  Unregister-ScheduledTask -TaskName $name -Confirm:`$false"
