#!/usr/bin/env bash
# ============================================
#  Personal Website - Dev Startup (Mac / Linux)
#                Author: Neuron C State
# ============================================

set -e

# 进入脚本所在目录
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

# ── 颜色输出 ──
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

info()  { echo -e "${CYAN}[INFO]${NC} $*"; }
ok()    { echo -e "${GREEN}[OK]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
error() { echo -e "${RED}[ERROR]${NC} $*"; }

echo ""
echo "============================================"
echo "      Personal Website - Dev Startup"
echo "                    Author:Neuron C State"
echo "============================================"
echo ""

# ══════════════════════════════════════
#  Helper Functions
# ══════════════════════════════════════

check_go() {
    if ! command -v go &>/dev/null; then
        error "Go not found!"
        echo "  Install Go 1.24+ from https://go.dev/dl/"
        echo "  macOS: brew install go"
        echo "  Linux: see https://go.dev/doc/install"
        return 1
    fi
    ok "Go found: $(go version)"
    return 0
}

check_python_deps() {
    # 查找 Python 解释器
    PY_CMD=""
    if command -v python3 &>/dev/null; then
        PY_CMD="python3"
    elif command -v python &>/dev/null; then
        PY_CMD="python"
    fi

    if [ -z "$PY_CMD" ]; then
        warn "Python not found - OCR feature will be disabled"
        echo "  macOS: brew install python3"
        echo "  Linux: sudo apt install python3 python3-pip"
        return 0
    fi
    ok "Python found: $($PY_CMD --version)"

    # 检查关键依赖
    if $PY_CMD -c "import numpy, onnxruntime, PIL" &>/dev/null; then
        ok "Python OCR dependencies ready"
    else
        info "Installing Python OCR dependencies..."
        $PY_CMD -m pip install --quiet -r requirements.txt 2>/dev/null || \
        $PY_CMD -m pip install --quiet --user -r requirements.txt 2>/dev/null || \
            warn "Failed to install Python deps - OCR may not work"
        ok "Python dependencies installed"
    fi
}

check_onnx_models() {
    local MODELS_OK=1
    [ ! -f "lib/ddddocr/common.onnx" ] && MODELS_OK=0
    [ ! -f "lib/ddddocr/common_old.onnx" ] && MODELS_OK=0

    if [ "$MODELS_OK" -eq 0 ]; then
        echo ""
        warn "ONNX models not found."
        echo "  OCR models are not included in the repo due to file size."
        echo ""
        echo "  Auto-downloading from ddddocr package..."

        if command -v python3 &>/dev/null; then
            python3 -c "
import ddddocr, shutil, os
src = os.path.dirname(ddddocr.__file__)
for f in os.listdir(src):
    if f.endswith('.onnx'):
        shutil.copy2(os.path.join(src, f), 'lib/ddddocr/')
" 2>/dev/null && {
                if [ -f "lib/ddddocr/common.onnx" ]; then
                    ok "ONNX models downloaded successfully"
                else
                    warn "Auto-download failed. Please copy .onnx files manually:"
                    echo "    pip install ddddocr"
                    echo "    Then copy common.onnx, common_old.onnx, common_det.onnx"
                    echo "    from the ddddocr package to lib/ddddocr/"
                fi
            } || {
                warn "Auto-download failed. See above for manual instructions."
            }
        fi
    else
        ok "ONNX models found"
    fi
}

kill_ports() {
    local KILLED=0
    for PORT in 8000 8001 8002; do
        local PIDS
        PIDS=$(lsof -ti ":$PORT" 2>/dev/null || true)
        if [ -n "$PIDS" ]; then
            echo "$PIDS" | xargs sudo kill -9 2>/dev/null || true
            info "Killed process on port $PORT"
            KILLED=1
        fi
    done
    if [ "$KILLED" -eq 1 ]; then
        info "Waiting for ports to release..."
        sleep 2
    else
        ok "Ports 8000/8001/8002 are free"
    fi
}

build_go() {
    check_go || return 1
    info "Building Go binary..."
    cd apps/go-server

    # 检测操作系统，确定输出文件名
    local OUTPUT="personal-website"
    if [ "$(uname)" = "Darwin" ]; then
        GOOS=darwin go build -o "$OUTPUT" .
    else
        GOOS=linux go build -o "$OUTPUT" .
    fi

    if [ $? -ne 0 ]; then
        error "Build failed."
        cd ..
        return 1
    fi

    chmod +x "$OUTPUT"
    ok "Built: apps/go-server/$OUTPUT"
    cd ..
    return 0
}

# ══════════════════════════════════════
#  Commands
# ══════════════════════════════════════

cmd_dev() {
    echo "[Mode] Local Development (Go)"
    echo ""

    check_go || exit 1
    check_python_deps
    echo ""

    # Build (no sudo needed)
    local BINARY="apps/go-server/personal-website"
    if [ ! -f "$BINARY" ]; then
        info "Binary not found, building first..."
        build_go || exit 1
    fi

    # Everything below needs sudo once (for powermetrics)
    info "Starting Go server with sudo (for powermetrics)..."
    ok  "Main site   → http://localhost:8000"
    ok  "Log monitor → http://localhost:8001"
    echo ""
    sudo bash -c '
        kill_ports() {
            for PORT in 8000 8001 8002; do
                PIDS=$(lsof -ti :$PORT 2>/dev/null || true)
                if [ -n "$PIDS" ]; then
                    echo "$PIDS" | xargs kill -9 2>/dev/null || true
                fi
            done
            sleep 1
        }
        kill_ports
        echo ""
        cd apps/go-server
        ./personal-website
    '

    # Kill any remaining processes on our ports (user-level, in case sudo had nothing to kill)
    for PORT in 8000 8001 8002; do
        PIDS=$(lsof -ti :$PORT 2>/dev/null || true)
        if [ -n "$PIDS" ]; then
            echo "$PIDS" | xargs kill -9 2>/dev/null || true
        fi
    done
}

cmd_build() {
    build_go
}

cmd_setup() {
    info "Initializing environment..."
    echo ""

    check_go || warn "Go is not installed - please install it first"
    check_python_deps
    check_onnx_models

    echo ""
    info "Building Go binary..."
    build_go && ok "Setup complete! Run './start.sh' to start the server."
    echo ""
}

cmd_help() {
    echo ""
    echo "Usage: ./start.sh [command]"
    echo ""
    echo "Commands:"
    echo "  (no args)  Start Go server (default)"
    echo "  build      Build Go binary only"
    echo "  setup      Initialize environment (install deps, download models, build)"
    echo "  help       Show this help"
    echo ""
}

# ══════════════════════════════════════
#  Entry Point
# ══════════════════════════════════════

case "${1:-}" in
    build)  cmd_build  ;;
    setup)  cmd_setup  ;;
    help)   cmd_help   ;;
    "")     cmd_dev    ;;
    *)
        error "Unknown command: $1"
        cmd_help
        exit 1
        ;;
esac
