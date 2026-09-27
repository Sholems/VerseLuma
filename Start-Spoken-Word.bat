@echo off
title Spoken Word Presenter
cd /d "%~dp0"
if exist "release\win-unpacked\Spoken Word Presenter.exe" (
  start "" "release\win-unpacked\Spoken Word Presenter.exe"
  exit /b 0
)
where node >nul 2>nul
if errorlevel 1 (
  echo Install Spoken Word Presenter first, or install Node.js 20 or newer to run this project copy.
  pause
  exit /b 1
)
call npm run desktop
