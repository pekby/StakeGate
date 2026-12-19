@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22.13 or newer first. & pause & exit /b 1)
if not exist ".env.local" copy /Y ".env.example" ".env.local" >nul
if not exist "node_modules\.bin\next.cmd" (
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :failed
)
call npm test
if errorlevel 1 goto :failed
echo Open http://localhost:3000 after Next.js is ready.
call npm run dev
if errorlevel 1 goto :failed
exit /b 0
:failed
echo Check the error above. No transactions were submitted by this script.
pause
exit /b 1
