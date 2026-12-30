@echo off
cd /d "%~dp0"
title Piso 8 - no cerrar
set ABRIR=1
set LOCAL=1
node server.js
pause
