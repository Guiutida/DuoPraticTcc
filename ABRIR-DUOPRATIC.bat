@echo off
setlocal
set "ROOT=%~dp0"
set "BACKEND=%ROOT%backend"

if not exist "%BACKEND%\server.js" (
    echo [DuoPratic] Pasta backend nao encontrada.
    pause
    exit /b 1
)

where npm.cmd >nul 2>nul
if errorlevel 1 (
    echo [DuoPratic] Node.js/NPM nao encontrado neste computador.
    echo Instale Node LTS e tente novamente.
    pause
    exit /b 1
)

cd /d "%BACKEND%"
if not exist "node_modules\express\package.json" (
    echo [DuoPratic] Instalando dependencias...
    call npm.cmd ci --no-audit --no-fund
    if errorlevel 1 (
        echo [DuoPratic] Erro ao instalar dependencias.
        pause
        exit /b 1
    )
)

start "DuoPratic API" cmd /k "cd /d ""%BACKEND%"" && npm.cmd start"
timeout /t 2 /nobreak >nul
start "" "http://localhost:3000"
