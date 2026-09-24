@echo off
title VegaFact - Restauracion local
cd /d "%~dp0web"
node scripts\postgres-backup.mjs restore
pause
