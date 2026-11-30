# Starts the PAROL6 HMI on this PC and opens it as its own window.
# - starts the bridge (which starts the robot controller) if it is not already running
# - opens the HMI in an Edge app window (no tabs/address bar)
# - when that window is closed, stops the bridge again
param(
  [string]$Serial = "",          # e.g. COM7; empty = auto-detect the control board
  [int]$Port = 8765,
  [switch]$Kiosk,                # fullscreen kiosk instead of a normal app window
  [switch]$KeepRunning           # leave the bridge running after the window closes
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")      # hmi/
$Hmi = Join-Path $Root ".venv\Scripts\parol6-hmi.exe"
$LogDir = Join-Path $env:LOCALAPPDATA "parol6-hmi"
New-Item -ItemType Directory -Force $LogDir | Out-Null
$Log = Join-Path $LogDir "bridge.log"
$Url = "http://127.0.0.1:$Port/"

function Test-Bridge {
  try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 "$($Url)api/health").StatusCode -eq 200 } catch { $false }
}

$startedHere = $false
if (-not (Test-Bridge)) {
  if (-not (Test-Path $Hmi)) { throw "bridge not installed: $Hmi (run hmi\tasks.ps1 setup)" }
  $args = @("--port", $Port, "--ignore-estop")       # this robot has no E-stop switch wired
  if ($Serial) { $args += @("--serial", $Serial) }
  Start-Process -FilePath $Hmi -ArgumentList $args -WindowStyle Hidden `
    -RedirectStandardOutput $Log -RedirectStandardError (Join-Path $LogDir "bridge.err.log")
  $startedHere = $true
  $deadline = (Get-Date).AddSeconds(30)
  while (-not (Test-Bridge)) {
    if ((Get-Date) -gt $deadline) { throw "bridge did not start; see $Log" }
    Start-Sleep -Milliseconds 300
  }
}

$pf86 = ${env:ProgramFiles(x86)}
$edge = @("$pf86\Microsoft\Edge\Application\msedge.exe",
          "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
            "$pf86\Google\Chrome\Application\chrome.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
$browser = if ($edge) { $edge } elseif ($chrome) { $chrome } else { $null }

if ($browser) {
  # own profile folder => own process, so we can wait for the window to close
  $profile = Join-Path $LogDir "browser-profile"
  $bargs = @("--user-data-dir=$profile", "--no-first-run", "--disable-features=TranslateUI",
             "--app=$Url", "--window-size=1280,800")
  if ($Kiosk) { $bargs += @("--kiosk", "--start-fullscreen", "--noerrdialogs") }
  Start-Process -FilePath $browser -ArgumentList $bargs | Out-Null
  # Edge/Chrome hand the window to a background process and the launcher exits at
  # once, so wait on any browser process that uses our profile folder instead.
  function Window-Open {
    $null -ne (Get-CimInstance Win32_Process -Filter "Name='msedge.exe' or Name='chrome.exe'" |
      Where-Object { $_.CommandLine -like "*$profile*" } | Select-Object -First 1)
  }
  $deadline = (Get-Date).AddSeconds(20)
  while (-not (Window-Open) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
  while (Window-Open) { Start-Sleep -Seconds 2 }
} else {
  # no Edge/Chrome found: open the default browser and keep the bridge alive
  Start-Process $Url
  $KeepRunning = $true
}

if ($startedHere -and -not $KeepRunning) {
  Get-CimInstance Win32_Process -Filter "Name='parol6-hmi.exe' or Name='python.exe'" |
    Where-Object { $_.CommandLine -like "*parol6-hmi*" -or $_.CommandLine -like "*parol6.server.cli*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
