@echo off
chcp 65001 >nul
set "SCRIPT_DIR=%~dp0"
set "VBS_PATH=%SCRIPT_DIR%start-hidden.vbs"
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "LNK_PATH=%STARTUP_DIR%\OBS-Valorant-Alerts.lnk"

powershell -NoProfile -Command "$s=(New-Object -COM WScript.Shell).CreateShortcut('%LNK_PATH%'); $s.TargetPath='wscript.exe'; $s.Arguments='\"%VBS_PATH%\"'; $s.WorkingDirectory='%SCRIPT_DIR%..'; $s.Save()"

echo.
echo [OK] Instalado en el inicio automatico de Windows.
echo El servidor arrancara en segundo plano (sin ventana) cada vez que enciendas el PC.
echo Iniciando el servidor ahora mismo...
wscript.exe "%VBS_PATH%"
echo.
echo Panel de control: http://localhost:3344/dashboard
pause
