@echo off
title ShopVault - Workshop Inventory Manager
cd /d "%~dp0"
echo Starting ShopVault Workshop Inventory Manager...
echo Keep this window open while using the app.
echo.
start "" "http://localhost:3000"
node server/index.mjs
pause
