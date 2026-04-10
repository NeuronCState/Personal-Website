@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul 2>&1

title Personal Website - Startup

cd /d "%~dp0" || (
    echo [ERROR] Failed to change directory
    pause
    exit /b 1
)

echo.
echo ============================================
echo       Personal Website - Dev Startup
echo                     Author:Neuron C State
echo ============================================
echo.

REM Parse arguments
if "%~1"=="build" goto :build_go
if "%~1"=="docker" goto :docker_mode
if "%~1"=="stop" goto :stop_docker
if "%~1"=="logs" goto :logs_docker
if "%~1"=="setup" goto :setup_env
if "%~1"=="help" goto :show_help

REM Default: Run Go server
:dev_mode
echo [Mode] Local Development (Go)
echo.

REM ── 环境预检 ──
call :check_go
if errorlevel 1 goto :eof

call :check_python_deps

REM ── 清理端口 ──
taskkill /F /IM personal-website.exe >nul 2>&1
set "_killed="
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000 :8001 :8002" ^| findstr "LISTENING"') do (
    if not "%%a"=="0" (
        echo [INFO] Killing PID %%a occupying port
        taskkill /F /PID %%a >nul 2>&1
        set "_killed=1"
    )
)
if defined _killed (
    echo [INFO] Waiting for ports to release...
    timeout /t 2 /nobreak >nul
) else (
    echo [OK] Ports 8000/8001/8002 are free
)
echo.

REM ── 编译并运行 ──
if exist "go-server\personal-website.exe" (
    echo [Starting Go server...]
    echo.
    cd go-server
    personal-website.exe
) else (
    echo [INFO] Binary not found, building first...
    goto :build_and_run
)
pause
goto :eof

:build_and_run
call :check_go
if errorlevel 1 goto :eof
echo [Building...]
cd go-server
go build -o personal-website.exe .
if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
)
echo [Starting Go server...]
echo.
personal-website.exe
pause
goto :eof

:build_go
echo [Building Go binary...]
call :check_go
if errorlevel 1 goto :eof
cd go-server
go build -o personal-website.exe .
if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
)
echo [OK] Built: go-server\personal-website.exe
pause
goto :eof

REM ══════════════════════════════════════
REM  setup: 一键初始化环境
REM ══════════════════════════════════════
:setup_env
echo [Setup] Initializing environment...
echo.

call :check_go
if errorlevel 1 (
    echo.
    echo [WARN] Go is not installed. Please install from https://go.dev/dl/
)

call :check_python_deps
call :download_onnx_models

echo.
echo [Setup] Building Go binary...
cd go-server
go build -o personal-website.exe .
if errorlevel 1 (
    echo [WARN] Go build failed - check Go installation
) else (
    echo [OK] Go binary built successfully
)
cd ..

echo.
echo ============================================
echo  Setup Complete!
echo  Run 'start.bat' to start the server.
echo ============================================
pause
goto :eof

REM ══════════════════════════════════════
REM  Docker mode
REM ══════════════════════════════════════
:docker_mode
echo [Mode] Docker Compose
echo.

docker compose version >nul 2>&1
if errorlevel 1 (
    docker-compose version >nul 2>&1
    if errorlevel 1 (
        echo [ERROR] Docker / docker compose not found!
        echo         Install Docker Desktop: https://www.docker.com/products/docker-desktop/
        pause
        exit /b 1
    )
    set "COMPOSE_CMD=docker-compose"
) else (
    set "COMPOSE_CMD=docker compose"
)

echo [1/2] Building image...
%COMPOSE_CMD% build
if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
)

echo [2/2] Starting container...
%COMPOSE_CMD% up -d
if errorlevel 1 (
    echo [ERROR] Startup failed.
    pause
    exit /b 1
)

echo.
echo ====== Service Started ======
echo   http://localhost:8000
echo ==============================
echo.
timeout /t 3 /nobreak >nul
start http://localhost:8000
pause
goto :eof

:stop_docker
echo Stopping containers...
docker compose down 2>nul || docker-compose down 2>nul
echo Done.
pause
goto :eof

:logs_docker
docker compose logs -f --tail=100 2>nul || docker-compose logs -f --tail=100 2>nul
pause
goto :eof

:show_help
echo.
echo Usage: start.bat [command]
echo.
echo Commands:
echo   (no args)  Start Go server (default)
echo   build      Build Go binary only
echo   setup      Initialize environment (install deps, download models, build)
echo   docker     Start with Docker Compose
echo   stop       Stop Docker containers
echo   logs       View Docker logs
echo   help       Show this help
echo.
pause
goto :eof

REM ══════════════════════════════════════
REM  Helper Functions
REM ══════════════════════════════════════

:check_go
go version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Go not found!
    echo         Install Go 1.24+ from https://go.dev/dl/
    echo         After installing, restart your terminal.
    pause
    exit /b 1
)
echo [OK] Go found: & go version
exit /b 0

:check_python_deps
REM 检查 Python 是否安装
where python >nul 2>&1
if errorlevel 1 (
    where python3 >nul 2>&1
    if errorlevel 1 (
        echo [WARN] Python not found - OCR feature will be disabled
        echo        Install Python 3.8+ from https://www.python.org/downloads/
        exit /b 0
    )
    set "PY_CMD=python3"
) else (
    set "PY_CMD=python"
)
echo [OK] Python found

REM 检查关键依赖是否已安装
%PY_CMD% -c "import numpy, onnxruntime, PIL; print('OK')" >nul 2>&1
if errorlevel 1 (
    echo [INFO] Installing Python OCR dependencies...
    %PY_CMD% -m pip install --quiet -r requirements.txt
    if errorlevel 1 (
        echo [WARN] Failed to install Python deps - OCR may not work
    ) else (
        echo [OK] Python dependencies installed
    )
) else (
    echo [OK] Python OCR dependencies ready
)
exit /b 0

:download_onnx_models
REM 检查 ONNX 模型文件是否存在
set "MODELS_OK=1"
if not exist "lib\ddddocr\common.onnx" set "MODELS_OK=0"
if not exist "lib\ddddocr\common_old.onnx" set "MODELS_OK=0"

if "%MODELS_OK%"=="0" (
    echo.
    echo [INFO] ONNX models not found.
    echo        OCR models are not included in the repo due to file size.
    echo.
    echo   Auto-downloading from ddddocr package...
    where python >nul 2>&1 && (
        python -c "import ddddocr; import shutil, os; src=os.path.dirname(ddddocr.__file__); [shutil.copy2(os.path.join(src,f), r'lib\ddddocr') for f in os.listdir(src) if f.endswith('.onnx')]" >nul 2>&1
        if exist "lib\ddddocr\common.onnx" (
            echo [OK] ONNX models downloaded successfully
        ) else (
            echo [WARN] Auto-download failed. Please copy .onnx files manually:
            echo        pip install ddddocr
            echo        Then copy common.onnx, common_old.onnx, common_det.onnx
            echo        from the ddddocr package to lib\ddddocr\
        )
    )
) else (
    echo [OK] ONNX models found
)
exit /b 0
