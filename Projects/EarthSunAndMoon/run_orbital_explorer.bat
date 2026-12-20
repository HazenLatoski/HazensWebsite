@echo off
setlocal

REM Launch the Sun-Earth-Moon orbital explorer GUI
cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel%==0 (
    python "orbital_explorer.py"
) else (
    where py >nul 2>nul
    if %errorlevel%==0 (
        py -3 "orbital_explorer.py"
    ) else (
        echo Python was not found on PATH.
        echo Please install Python 3 and required packages: numpy matplotlib PySide6
        pause
        exit /b 1
    )
)

if errorlevel 1 (
    echo.
    echo The application exited with an error.
    echo Make sure dependencies are installed:
    echo   pip install numpy matplotlib PySide6
    pause
)
