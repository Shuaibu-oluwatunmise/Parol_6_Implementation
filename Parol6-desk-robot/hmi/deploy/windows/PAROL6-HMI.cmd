@echo off
rem Double-click launcher for the PAROL6 HMI (starts the bridge + controller, opens the screen).
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0launch.ps1" %*
