@echo off
title VegaFact - Sistema local
cd /d "%~dp0web"
node scripts\start-local.mjs
if errorlevel 1 pause
