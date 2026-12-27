@echo off
title Accipiter Astrorum
cd /d "%~dp0"

if not exist package.json goto nofiles
where npm >nul 2>nul
if errorlevel 1 goto nonode

echo Starting Accipiter Astrorum. Your browser will open in a moment.
echo The first start needs an internet connection and takes a little longer.
echo Keep this window open while you play. Close it to stop the game.
echo.
call npm start -- -a localhost -o /game/
if errorlevel 1 goto failed
exit /b 0

:nofiles
echo The game files are not next to this launcher.
echo If you opened it from inside a ZIP file, extract the whole ZIP first.
pause
exit /b 1

:nonode
echo Accipiter Astrorum needs Node.js 22 or later.
echo Install it from https://nodejs.org and then run this again.
pause
exit /b 1

:failed
echo.
echo The game stopped. If the message above says EADDRINUSE, it may already be
echo running in another window: open http://localhost:8080/game/ in your browser.
pause
exit /b 1
