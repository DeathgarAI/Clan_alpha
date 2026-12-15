@echo off
setlocal EnableExtensions

for %%I in ("%~dp0.") do set "HERE=%%~fI"
for %%I in ("%HERE%\..") do set "PARENT=%%~fI"

set "ROOT="
if exist "%HERE%\index.html" set "ROOT=%HERE%"
if not defined ROOT if exist "%PARENT%\index.html" set "ROOT=%PARENT%"
if not defined ROOT (
    echo [ERROR] index.html not found in "%HERE%" or "%PARENT%"
    pause
    exit /b 1
)

set "LAUNCHER="
if exist "%ROOT%\desktop\launcher.py" set "LAUNCHER=%ROOT%\desktop\launcher.py"
if not defined LAUNCHER if exist "%ROOT%\launcher.py" set "LAUNCHER=%ROOT%\launcher.py"
if not defined LAUNCHER if exist "%HERE%\launcher.py" set "LAUNCHER=%HERE%\launcher.py"
if not defined LAUNCHER (
    echo [ERROR] launcher.py not found
    pause
    exit /b 1
)

if not exist "%ROOT%\css" goto :missing_assets
if not exist "%ROOT%\js" goto :missing_assets

set "PY_EXE="
set "PY_ARG="
if exist "%ROOT%\.venv\Scripts\python.exe" set "PY_EXE=%ROOT%\.venv\Scripts\python.exe"
if not defined PY_EXE if exist "%ROOT%\venv\Scripts\python.exe" set "PY_EXE=%ROOT%\venv\Scripts\python.exe"
if not defined PY_EXE (
    for /f "delims=" %%P in ('where python 2^>nul') do if not defined PY_EXE (
        "%%P" --version >nul 2>&1 && set "PY_EXE=%%P"
    )
)
if not defined PY_EXE (
    for /f "delims=" %%P in ('where py 2^>nul') do if not defined PY_EXE (
        set "PY_EXE=%%P"
        set "PY_ARG=-3"
    )
)
if not defined PY_EXE (
    echo [ERROR] Python not found
    pause
    exit /b 1
)

echo ROOT:     %ROOT%
echo LAUNCHER: %LAUNCHER%
echo PYTHON:   %PY_EXE% %PY_ARG%
echo.

"%PY_EXE%" %PY_ARG% -c "import webview" >nul 2>&1
if errorlevel 1 (
    echo Installing pywebview...
    "%PY_EXE%" %PY_ARG% -m pip install -U pywebview
    if errorlevel 1 goto :err
)

"%PY_EXE%" %PY_ARG% -m PyInstaller --version >nul 2>&1
if errorlevel 1 (
    echo Installing PyInstaller...
    "%PY_EXE%" %PY_ARG% -m pip install -U pyinstaller
    if errorlevel 1 goto :err
)

if exist "%ROOT%\build_tmp" rmdir /s /q "%ROOT%\build_tmp"
if not exist "%ROOT%\dist" mkdir "%ROOT%\dist"

set "ICON_FILE="
if exist "%ROOT%\desktop\icon.ico" set "ICON_FILE=%ROOT%\desktop\icon.ico"
if not defined ICON_FILE if exist "%ROOT%\icon.ico" set "ICON_FILE=%ROOT%\icon.ico"

echo Building ROD.exe...
if defined ICON_FILE (
    "%PY_EXE%" %PY_ARG% -m PyInstaller --noconfirm --clean --onefile --windowed --name ROD --icon "%ICON_FILE%" --distpath "%ROOT%\dist" --workpath "%ROOT%\build_tmp" --specpath "%ROOT%\build_tmp" --collect-all webview --collect-all pythonnet --collect-all clr_loader --add-data "%ROOT%\index.html;game" --add-data "%ROOT%\css;game\css" --add-data "%ROOT%\js;game\js" "%LAUNCHER%"
) else (
    "%PY_EXE%" %PY_ARG% -m PyInstaller --noconfirm --clean --onefile --windowed --name ROD --distpath "%ROOT%\dist" --workpath "%ROOT%\build_tmp" --specpath "%ROOT%\build_tmp" --collect-all webview --collect-all pythonnet --collect-all clr_loader --add-data "%ROOT%\index.html;game" --add-data "%ROOT%\css;game\css" --add-data "%ROOT%\js;game\js" "%LAUNCHER%"
)
if errorlevel 1 goto :err

if exist "%ROOT%\build_tmp" rmdir /s /q "%ROOT%\build_tmp"
echo.
echo [OK] Built: "%ROOT%\dist\ROD.exe"
pause
exit /b 0

:missing_assets
echo [ERROR] css or js folder not found in "%ROOT%"
pause
exit /b 1

:err
echo.
echo [FAIL] Build failed!
pause
exit /b 1