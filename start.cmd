@echo off
setlocal
cd /d "%~dp0"
if not exist "dist\index.html" (
  echo Missing dist. Extract the complete release ZIP or run npm run build.
  goto failed
)
if not exist "DungeonDesk.exe" (
  if exist "%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe" (
    "%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe" /nologo /optimize+ /out:DungeonDesk.exe Launcher.cs
  )
)
if exist "DungeonDesk.exe" (
  ".\DungeonDesk.exe"
  if errorlevel 1 goto failed
  exit /b 0
)
where node.exe >nul 2>nul
if errorlevel 1 (
  echo DungeonDesk needs the release EXE, .NET Framework 4 or Node.js.
  goto failed
)
node serve.mjs
if not errorlevel 1 exit /b 0
:failed
if not defined DD_TEST pause
exit /b 1
