@echo off
chcp 65001 >nul
title Compilar GutaCrewValorantAlerts.exe
cd /d "%~dp0"

echo [1/3] Generando icono tactico...
python desktop_app.py --export-icon
if errorlevel 1 (
    echo [ERROR] Asegurate de instalar dependencias: pip install -r requirements-desktop.txt
    pause
    exit /b 1
)

echo [2/3] Compilando GutaCrewValorantAlerts.exe con PyInstaller...
python -m PyInstaller --noconfirm --clean --onefile --windowed ^
    --name "GutaCrewValorantAlerts" ^
    --icon "assets\icon.ico" ^
    --collect-all webview ^
    --collect-all pythonnet ^
    --collect-all clr_loader ^
    --hidden-import=pystray._win32 ^
    --hidden-import=PIL._tkinter_finder ^
    desktop_app.py

if errorlevel 1 (
    echo [ERROR] Fallo al compilar el ejecutable.
    pause
    exit /b 1
)

echo [3/3] Listo! Ejecutable generado en: dist\GutaCrewValorantAlerts.exe
pause
