@echo off
title Fyloxa — Workshop Inventory
cd /d "%~dp0"
echo Starting Fyloxa Workshop Inventory...
echo Keep this window open while using the app.
echo.
start "" "http://localhost:3000"
node server/index.mjs
pause
