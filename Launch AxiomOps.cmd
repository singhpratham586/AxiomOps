@echo off
setlocal
cd /d "%~dp0"
title AxiomOps
if not exist .env (
  echo Configure .env per README.md or open https://axiomops.vercel.app/app/dashboard
  pause
  exit /b 1
)
if not exist node_modules\postgres call npm ci
if not exist dist\index.html call npm run build
node --env-file=.env serve.mjs --open
if errorlevel 1 pause
