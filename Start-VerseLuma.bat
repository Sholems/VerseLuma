@echo off
title VerseLuma
cd /d "%~dp0"
if exist "release\win-unpacked\VerseLuma.exe" (
  start "" "release\win-unpacked\VerseLuma.exe"
  exit /b 0
)
where node >nul 2>nul
if errorlevel 1 (
  echo Install VerseLuma first, or install Node.js 20 or newer to run this project copy.
  pause
  exit /b 1
)
call npm run desktop
