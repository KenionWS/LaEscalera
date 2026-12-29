@echo off
cd /d "%~dp0"
title Sulam - no cerrar
set ABRIR=1
set LOCAL=1
node server.js
pause
