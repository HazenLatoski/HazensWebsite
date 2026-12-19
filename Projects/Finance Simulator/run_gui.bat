@echo off
setlocal
cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel%==0 (
    python gui.py
    set "EXIT_CODE=%errorlevel%"
) else (
    where py >nul 2>nul
    if %errorlevel%==0 (
        py -3 gui.py
        set "EXIT_CODE=%errorlevel%"
    ) else (
        echo Python was not found on PATH.
        echo Install Python or add it to PATH, then try again.
        pause
        exit /b 1
    )
)

if not "%EXIT_CODE%"=="0" (
    echo.
    echo The simulator exited with an error. See the message above.
    pause
)

exit /b %EXIT_CODE%
