@echo off
chcp 65001 >nul
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "LNK_PATH=%STARTUP_DIR%\OBS-Valorant-Alerts.lnk"

if exist "%LNK_PATH%" (
  del "%LNK_PATH%"
  echo [OK] Eliminado del inicio automatico de Windows.
) else (
  echo No estaba instalado en el inicio automatico.
)

call "%~dp0stop-server.bat"
pause
