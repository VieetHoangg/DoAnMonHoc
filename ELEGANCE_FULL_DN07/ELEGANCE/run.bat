@echo off
cd /d "%~dp0"
title He Thong Quan Ly Cua Hang Ao Thoi Trang - ELEGANCE
echo ==============================================================
echo    HE THONG QUAN LY CUA HANG AO THOI TRANG - ELEGANCE
echo ==============================================================
echo.
echo  Dang khoi dong may chu tai: http://localhost:8080
echo  Vui long giu cua so nay mo trong qua trinh su dung.
echo.
set OPEN_BROWSER=1
python server.py
pause
