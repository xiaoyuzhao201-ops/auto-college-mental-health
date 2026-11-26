@echo off
setlocal
chcp 65001 >nul
set "node_exe=%~dp0runtime\node.exe"
if not exist "%node_exe%" (
  where node.exe >nul 2>&1
  if errorlevel 1 (
    echo Node.js was not found. Extract the Windows release ZIP completely.
    pause
    exit /b 1
  )
  set "node_exe=node.exe"
)

"%node_exe%" "%~dp0course-helper.mjs" %*
set "status=%errorlevel%"
if not "%status%"=="0" echo The helper exited with code %status%.
pause
exit /b %status%
