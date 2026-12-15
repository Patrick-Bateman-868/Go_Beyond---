@echo off
chcp 65001 >nul
cd /d "%~dp0zhylutap"
where node >nul 2>&1 || (echo Install Node.js 22 or newer first. & pause & exit /b 1)
rem Зависимости нужны для ИИ-режима. Без них работают офлайн-правила.
if not exist node_modules (call npm install)
rem ИИ включается сам, если в zhylutap\.env есть GROQ_API_KEY.
rem Чтобы принудительно работать без ИИ: set ZHYLUTAP_OFFLINE=1
start "" http://localhost:3000
node src/server.js
pause
