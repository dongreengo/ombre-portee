@echo off
rem Tests de l'interface (PC et telephone) avec Playwright et Edge.
cd /d "%~dp0"
set PATH=C:\Users\kriss\outils-node\node-v26.15.0-win-x64;%PATH%
if not exist node_modules\@playwright\test call npm install --no-fund --no-audit
call npx playwright test
echo.
echo Rapport detaille : npx playwright show-report rapport
pause
