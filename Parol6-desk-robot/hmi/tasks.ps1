# Dev shortcuts for the PAROL6 HMI. Usage: .\tasks.ps1 <setup|run|dev|build|test|sim>
param([Parameter(Position = 0)][string]$Task = "help", [string]$Serial = "")

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Repo = Split-Path -Parent $Root
$Py = Join-Path $Root ".venv\Scripts\python.exe"
$Hmi = Join-Path $Root ".venv\Scripts\parol6-hmi.exe"

switch ($Task) {
  "setup" {
    if (-not (Test-Path $Py)) { py -3.12 -m venv (Join-Path $Root ".venv") }
    & $Py -m pip install -U pip
    Get-ChildItem (Join-Path $Root "deploy\api-patches\*.patch") | ForEach-Object {
      if (git -C (Join-Path $Repo "api") apply --check $_.FullName 2>$null) { git -C (Join-Path $Repo "api") apply $_.FullName; Write-Host "applied $($_.Name)" }
    }
    & $Py -m pip install -e (Join-Path $Repo "api")
    & $Py -m pip install -e "$(Join-Path $Root 'server')[dev]"
    Push-Location (Join-Path $Root "web"); npm install; npm run build; Pop-Location
  }
  "run" {
    if ($Serial) { & $Hmi --serial $Serial } else { & $Hmi }
  }
  "sim" { & $Hmi --fake-serial }
  "dev" {
    Push-Location (Join-Path $Root "web"); npm run dev; Pop-Location
  }
  "build" {
    Push-Location (Join-Path $Root "web"); npm run build; Pop-Location
  }
  "test" {
    Push-Location (Join-Path $Root "server"); & $Py -m pytest -q; Pop-Location
    Push-Location (Join-Path $Root "web"); npx vitest run; Pop-Location
  }
  default {
    Write-Host "tasks.ps1 setup | run [-Serial COM7] | sim | dev | build | test"
  }
}
