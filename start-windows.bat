@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Birinchi marta: kerakli fayllar yuklanmoqda...
  call npm install
)
call npm start
pause
