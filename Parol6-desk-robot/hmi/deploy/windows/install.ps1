# One-command install of the PAROL6 HMI on a fresh Windows 10/11 device (the desk tablet).
#
# Run from an elevated PowerShell (right click > Run as administrator):
#   Set-ExecutionPolicy Bypass -Scope Process -Force
#   irm <raw url of this file> | iex          # or: .\install.ps1 when the repo is already cloned
#
# What it does:
#   1. installs Git, Python 3.12 and Node.js LTS with winget if missing
#   2. clones (or updates) the repository into C:\parol6
#   3. creates the venv, installs the parol6 API and the bridge, builds the web UI
#   4. creates the Desktop + Start-menu shortcuts and an autostart entry
#   5. sets power options: never sleep, screen stays on while plugged in
param(
  [string]$Repo = "https://github.com/Shuaibu-oluwatunmise/Parol_6_Implementation.git",
  [string]$Branch = "main",
  [string]$Dest = "C:\parol6",
  [switch]$NoAutostart,
  [switch]$Kiosk
)

$ErrorActionPreference = "Stop"

function Need($cmd) { -not (Get-Command $cmd -ErrorAction SilentlyContinue) }
function Winget($id) {
  Write-Host ">> installing $id"
  winget install --id $id -e --accept-source-agreements --accept-package-agreements --silent | Out-Null
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}

if (Need "winget") { throw "winget is missing. Install 'App Installer' from the Microsoft Store, then rerun." }
if (Need "git") { Winget "Git.Git" }
if (-not (Get-Command py -ErrorAction SilentlyContinue) -or -not (py -3.12 --version 2>$null)) { Winget "Python.Python.3.12" }
if (Need "node") { Winget "OpenJS.NodeJS.LTS" }

# --- repository ---------------------------------------------------------------
if (Test-Path (Join-Path $Dest ".git")) {
  Write-Host ">> updating $Dest"
  git -C $Dest pull --ff-only
} else {
  Write-Host ">> cloning into $Dest"
  git clone --branch $Branch --depth 1 $Repo $Dest
}
$Root = Join-Path $Dest "Parol6-desk-robot"
$Hmi = Join-Path $Root "hmi"
$Api = Join-Path $Root "api"
if (-not (Test-Path $Api)) {
  Write-Host ">> cloning the parol6 API"
  git clone --depth 1 --branch v0.10.0 https://github.com/PCrnjak/PAROL6-python-API.git $Api
}
# local patches on the API (E-stop input override, Windows UDP reset fix); idempotent
Get-ChildItem (Join-Path $Hmi "deploy\api-patches\*.patch") | ForEach-Object {
  if (git -C $Api apply --check $_.FullName 2>$null) {
    Write-Host ">> applying API patch $($_.Name)"
    git -C $Api apply $_.FullName
  } elseif (git -C $Api apply --check -R $_.FullName 2>$null) {
    Write-Host ">> API patch $($_.Name) already applied"
  } else {
    Write-Warning "API patch $($_.Name) does not apply to this API version"
  }
}
if (-not (Test-Path (Join-Path $Root "docs\docs\assets\models\parol6\viewer.json"))) {
  Write-Host ">> cloning the manual (3D model pack)"
  git clone --depth 1 https://github.com/Source-Robotics/PAROL-docs.git (Join-Path $Root "docs")
}

# --- python + web -------------------------------------------------------------
$Venv = Join-Path $Hmi ".venv"
$Py = Join-Path $Venv "Scripts\python.exe"
if (-not (Test-Path $Py)) {
  py -3.12 -m venv $Venv
  if (-not (Test-Path (Join-Path $Venv "Scripts\pip.exe"))) {
    Invoke-WebRequest https://bootstrap.pypa.io/get-pip.py -OutFile "$env:TEMP\get-pip.py"
    & $Py "$env:TEMP\get-pip.py" -q
  }
}
& $Py -m pip install -q -U pip wheel setuptools
& $Py -m pip install -q -e $Api
& $Py -m pip install -q -e (Join-Path $Hmi "server")
Push-Location (Join-Path $Hmi "web")
npm install --silent
npm run build --silent
Pop-Location

# --- shortcuts + autostart -----------------------------------------------------
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Hmi "deploy\windows\make-shortcut.ps1") -StartMenu
if (-not $NoAutostart) {
  $startup = [Environment]::GetFolderPath("Startup")
  $shell = New-Object -ComObject WScript.Shell
  $lnk = $shell.CreateShortcut((Join-Path $startup "PAROL6 HMI.lnk"))
  $lnk.TargetPath = Join-Path $Hmi "deploy\windows\PAROL6-HMI.cmd"
  $lnk.Arguments = if ($Kiosk) { "-Kiosk" } else { "" }
  $lnk.WorkingDirectory = Join-Path $Hmi "deploy\windows"
  $lnk.WindowStyle = 7
  $lnk.IconLocation = (Join-Path $Hmi "deploy\windows\hmi.ico") + ",0"
  $lnk.Save()
  Write-Host ">> autostart entry created in $startup"
}

# --- power: an HMI must not sleep ---------------------------------------------
powercfg /change standby-timeout-ac 0
powercfg /change monitor-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
powercfg /change standby-timeout-dc 0
powercfg /change monitor-timeout-dc 30

Write-Host ""
Write-Host "Done. Plug the robot in and double-click 'PAROL6 HMI' on the Desktop (it will also start on boot)."
