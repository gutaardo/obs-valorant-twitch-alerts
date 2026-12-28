@echo off
chcp 65001 >nul
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3344 " ^| findstr "LISTENING"') do (
  taskkill /F /PID %%a >nul 2>&1
)
