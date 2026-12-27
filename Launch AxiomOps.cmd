@echo off
setlocal
cd /d "%~dp0"
title AxiomOps - Local demo
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.16 or later to run the local AxiomOps demo.
  pause
  exit /b 1
)
node serve.mjs --open
if errorlevel 1 pause
