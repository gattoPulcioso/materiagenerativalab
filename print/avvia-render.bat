@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Installa Node.js 20 o successivo e riprova.
  pause
  exit /b 1
)
set "project=%~1"
if not defined project set /p "project=Percorso del progetto JSON: "
set "project=%project:"=%"
if not exist "%project%" (
  echo Progetto non trovato.
  pause
  exit /b 1
)
set "width=3500"
set /p "width=Larghezza in pixel [3500]: "
set "output=%project%.png"
node render-print.mjs "%project%" "%output%" --width %width% --tile 256 --cache 12 --dpi 300
if errorlevel 1 (echo Rendering non riuscito.) else (echo PNG: "%output%")
pause
