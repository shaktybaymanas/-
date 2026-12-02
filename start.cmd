@echo off
setlocal
cd /d "%~dp0"

rem 1. Bundled Python from the ZIP (works without installing anything).
if exist "runtime\python.exe" (
    "%~dp0runtime\python.exe" -B app.py --port 0 --open
    if errorlevel 1 pause
    exit /b
)

rem 2. Fallback: Python installed on this computer.
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
    echo Python not found.
    echo Extract the WHOLE ZIP first ^(right click - Extract All^), then open start.cmd from the extracted folder.
    pause
    exit /b 1
)
echo Bundled runtime not found, using the Python installed on this computer.
%PY% -m pip install --disable-pip-version-check -q -r requirements.txt
%PY% -B app.py --port 0 --open
if errorlevel 1 pause
