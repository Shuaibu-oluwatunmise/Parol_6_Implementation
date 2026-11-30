# Creates "PAROL6 HMI" on the Desktop (and optionally in the Start menu) pointing at PAROL6-HMI.cmd.
param([switch]$StartMenu)

$here = $PSScriptRoot
$target = Join-Path $here "PAROL6-HMI.cmd"
$icon = Join-Path $here "hmi.ico"
$shell = New-Object -ComObject WScript.Shell

function Make-Link($dir) {
  $lnk = $shell.CreateShortcut((Join-Path $dir "PAROL6 HMI.lnk"))
  $lnk.TargetPath = $target
  $lnk.WorkingDirectory = $here
  $lnk.WindowStyle = 7   # minimised console (the cmd hides itself right away)
  $lnk.Description = "PAROL6 robot HMI"
  if (Test-Path $icon) { $lnk.IconLocation = "$icon,0" }
  $lnk.Save()
  Write-Host "created $($lnk.FullName)"
}

Make-Link ([Environment]::GetFolderPath("Desktop"))
if ($StartMenu) { Make-Link (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs") }
