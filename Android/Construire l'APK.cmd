@echo off
chcp 65001 >nul
title Construction de l'APK Ombre Portée
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0construire.ps1"
echo.
pause
