@echo off
title VegaFact - Respaldo local
cd /d "%~dp0web"
node scripts\postgres-backup.mjs create
pause
