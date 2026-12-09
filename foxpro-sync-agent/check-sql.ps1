# Run inside the foxpro-sync-agent folder (PowerShell as Administrator):
#   powershell -ExecutionPolicy Bypass -File .\check-sql.ps1
# Read-only. Changes nothing. Does not print passwords.

function Section($t) { Write-Host ""; Write-Host "=== $t ===" -ForegroundColor Cyan }

Section "1) Windows environment variables that can override .env"
$found = $false
foreach ($n in @("SQL_SERVER", "SQL_PORT", "SQL_DATABASE", "SQL_USER")) {
  foreach ($scope in @("Process", "User", "Machine")) {
    $v = [Environment]::GetEnvironmentVariable($n, $scope)
    if ($v) { Write-Host "$n ($scope) = $v" -ForegroundColor Yellow; $found = $true }
  }
}
if (-not $found) { Write-Host "None defined (good)." }

Section "2) .env file (SQL_ lines, password hidden)"
if (Test-Path ".env") {
  Get-Content ".env" | Where-Object { $_ -match '^\s*SQL_' -and $_ -notmatch 'PASSWORD' }
} else {
  Write-Host ".env NOT FOUND. Similar files:" -ForegroundColor Red
  Get-ChildItem -Force ".env*" | Select-Object Name
}

Section "3) SQL Server services"
Get-Service | Where-Object { $_.Name -like "MSSQL*" -or $_.Name -eq "SQLBrowser" } |
  Format-Table Name, Status, DisplayName -AutoSize

Section "4) Port that sqlservr.exe is really listening on"
$procs = Get-Process sqlservr -ErrorAction SilentlyContinue
$ports = @()
if (-not $procs) {
  Write-Host "sqlservr.exe is NOT running. Start the SQL Server service." -ForegroundColor Red
} else {
  foreach ($p in $procs) {
    $c = Get-NetTCPConnection -State Listen -OwningProcess $p.Id -ErrorAction SilentlyContinue
    if ($c) {
      $c | Select-Object LocalAddress, LocalPort, OwningProcess | Format-Table -AutoSize
      $ports += $c.LocalPort
    } else {
      Write-Host "Process $($p.Id) listens on NO TCP port => TCP/IP protocol is disabled." -ForegroundColor Red
    }
  }
}

Section "5) TCP connection tests"
$targets = @("127.0.0.1", "192.168.50.8")
$testPorts = @($ports + 1433) | Sort-Object -Unique
foreach ($t in $targets) {
  foreach ($pt in $testPorts) {
    $r = Test-NetConnection -ComputerName $t -Port $pt -WarningAction SilentlyContinue
    $color = "Red"
    if ($r.TcpTestSucceeded) { $color = "Green" }
    Write-Host ("{0}:{1} -> {2}" -f $t, $pt, $r.TcpTestSucceeded) -ForegroundColor $color
  }
}

Section "6) Windows Firewall inbound rules mentioning SQL"
Get-NetFirewallRule -Direction Inbound -Enabled True -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -like "*SQL*" } |
  Format-Table DisplayName, Action -AutoSize

Write-Host ""
Write-Host "Send me this whole output (without any password)." -ForegroundColor Green
