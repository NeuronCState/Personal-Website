#!/bin/bash
# Public Auth Service Startup Script

cd "$(dirname "$0")"

BASE_DIR="$(pwd)"
export PORT=${PORT:-8080}
CERT_FILE="$BASE_DIR/cert.pem"
KEY_FILE="$BASE_DIR/key.pem"

# ── Generate self-signed SSL cert if missing ──
if [ ! -f "$CERT_FILE" ] || [ ! -f "$KEY_FILE" ]; then
    echo "Generating self-signed SSL certificate..."
    openssl req -x509 -newkey rsa:4096 \
        -keyout "$KEY_FILE" -out "$CERT_FILE" \
        -days 3650 -nodes \
        -subj "/CN=localhost/O=LocalDev/C=CN" 2>/dev/null
    echo "SSL certificate generated."
fi

# ── Release port if already in use ──
if lsof -ti :$PORT > /dev/null 2>&1; then
    echo "Port $PORT is in use. Releasing..."
    for i in 1 2 3; do
        lsof -ti :$PORT | xargs kill -9 2>/dev/null
        sleep 1
        if ! lsof -ti :$PORT > /dev/null 2>&1; then
            echo "Port $PORT released."
            break
        fi
        echo "Retry $i..."
    done
fi

if lsof -ti :$PORT > /dev/null 2>&1; then
    echo "ERROR: Port $PORT is still in use. Please free it manually."
    exit 1
fi

# Install dependencies if needed
if ! pip show flask flask-cors > /dev/null 2>&1; then
    echo "Installing dependencies..."
    pip install -q flask flask-cors
fi

echo "Starting Public Auth Service on https://localhost:$PORT ..."
echo "Endpoints:"
echo "  POST /register       - 注册 (username, password)"
echo "  POST /login          - 登录 (username, password) → {token}"
echo "  GET  /profile        - 获取资料 (Header: Authorization: Bearer <token>)"
echo "  PUT  /profile        - 更新资料 (username, password, avatar_url)"
echo "  POST /avatar/upload  - 上传头像 (multipart/form-data, field: file)"
echo "  GET  /avatar/<filename> - 获取头像"
echo "  GET  /health         - 健康检查"
echo ""
echo '⚠  首次访问时会显示证书不受信任，请点击"高级"→"继续访问"'

python3 app.py
