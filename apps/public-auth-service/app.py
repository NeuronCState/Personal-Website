"""
Public Auth Service — 公共认证服务
===================================
提供用户注册/登录/资料管理/头像上传功能。
"""

import os
import uuid
import hashlib
import secrets
from datetime import datetime, timedelta
from functools import wraps

from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.join(BASE_DIR, "auth.db")
AVATARS_DIR = os.path.join(BASE_DIR, "avatars")
os.makedirs(AVATARS_DIR, exist_ok=True)

import sqlite3


def get_db():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            avatar_url TEXT DEFAULT NULL,
            email TEXT DEFAULT NULL,
            real_name TEXT DEFAULT NULL,
            nickname TEXT DEFAULT NULL,
            bio TEXT DEFAULT NULL,
            location TEXT DEFAULT NULL,
            gender TEXT DEFAULT NULL,
            contact TEXT DEFAULT NULL,
            github_url TEXT DEFAULT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT DEFAULT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS tokens (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            expires_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)
    conn.commit()
    conn.close()


init_db()


def hash_password(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 100_000).hex()


def generate_token(user_id, days=30):
    token = secrets.token_urlsafe(32)
    expires_at = (datetime.now() + timedelta(days=days)).isoformat()
    conn = get_db()
    conn.execute(
        "INSERT INTO tokens (token, user_id, expires_at) VALUES (?, ?, ?)",
        (token, user_id, expires_at),
    )
    conn.commit()
    conn.close()
    return token


def verify_token(token):
    conn = get_db()
    row = conn.execute(
        "SELECT user_id, expires_at FROM tokens WHERE token = ?", (token,)
    ).fetchone()
    conn.close()
    if not row:
        return None
    if datetime.fromisoformat(row["expires_at"]) < datetime.now():
        return None
    return row["user_id"]


def get_user(user_id):
    conn = get_db()
    row = conn.execute(
        "SELECT id, username, avatar_url, email, real_name, nickname, bio, location, gender, contact, github_url, created_at FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    conn.close()
    if not row:
        return None
    return dict(row)


def auth_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return jsonify({"error": "Missing or invalid Authorization header"}), 401
        token = auth[7:]
        user_id = verify_token(token)
        if not user_id:
            return jsonify({"error": "Invalid or expired token"}), 401
        request.user_id = user_id
        return f(*args, **kwargs)
    return decorated


@app.route("/register", methods=["POST"])
def register():
    data = request.get_json() or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    if not username or not password:
        return jsonify({"error": "username and password required"}), 400
    if len(username) < 3 or len(password) < 6:
        return jsonify({"error": "username must be >=3 chars, password must be >=6 chars"}), 400

    salt = secrets.token_hex(16)
    password_hash = hash_password(password, salt)

    conn = get_db()
    try:
        cursor = conn.execute(
            "INSERT INTO users (username, password_hash, salt, created_at) VALUES (?, ?, ?, ?)",
            (username, password_hash, salt, datetime.now().isoformat()),
        )
        conn.commit()
        user_id = cursor.lastrowid
    except sqlite3.IntegrityError:
        conn.close()
        return jsonify({"error": "Username already taken"}), 409
    conn.close()

    token = generate_token(user_id)
    return jsonify({"token": token, "user": get_user(user_id)}), 201


@app.route("/login", methods=["POST"])
def login():
    data = request.get_json() or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    if not username or not password:
        return jsonify({"error": "username and password required"}), 400

    conn = get_db()
    row = conn.execute(
        "SELECT id, password_hash, salt FROM users WHERE username = ?", (username,)
    ).fetchone()
    conn.close()

    if not row:
        return jsonify({"error": "Invalid credentials"}), 401

    if hash_password(password, row["salt"]) != row["password_hash"]:
        return jsonify({"error": "Invalid credentials"}), 401

    token = generate_token(row["id"])
    return jsonify({"token": token, "user": get_user(row["id"])})


@app.route("/profile", methods=["GET"])
@auth_required
def profile():
    user = get_user(request.user_id)
    return jsonify(user)


@app.route("/profile", methods=["PUT"])
@auth_required
def update_profile():
    data = request.get_json() or {}
    conn = get_db()
    updates = []
    args = []

    profile_fields = {
        "username": ("username", 3, 50),
        "email": ("email", 0, 200),
        "real_name": ("real_name", 0, 100),
        "nickname": ("nickname", 0, 50),
        "bio": ("bio", 0, 500),
        "location": ("location", 0, 100),
        "gender": ("gender", 0, 20),
        "contact": ("contact", 0, 200),
        "github_url": ("github_url", 0, 200),
    }

    for key, info in profile_fields.items():
        col, min_len, max_len = info
        val = data.get(key)
        if val is not None:
            v = str(val).strip()
            if len(v) > max_len:
                v = v[:max_len]
            if min_len > 0 and len(v) < min_len:
                conn.close()
                return jsonify({"error": f"{key} must be >= {min_len} chars"}), 400
            updates.append(f"{col} = ?")
            args.append(v)

    if updates:
        updates.append("updated_at = ?")
        args.append(datetime.now().isoformat())
        args.append(request.user_id)
        conn.execute(f"UPDATE users SET {', '.join(updates)} WHERE id = ?", args)
        conn.commit()
    conn.close()

    return jsonify(get_user(request.user_id))


@app.route("/avatar/upload", methods=["POST"])
@auth_required
def upload_avatar():
    if "file" not in request.files:
        return jsonify({"error": "No file part"}), 400

    file = request.files["file"]
    if file.filename == "":
        return jsonify({"error": "No file selected"}), 400

    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in (".jpg", ".jpeg", ".png", ".gif", ".webp"):
        return jsonify({"error": "Unsupported file type"}), 400

    # Delete old avatar
    conn = get_db()
    old = conn.execute("SELECT avatar_url FROM users WHERE id = ?", (request.user_id,)).fetchone()
    conn.close()
    if old and old["avatar_url"]:
        old_path = os.path.join(AVATARS_DIR, os.path.basename(old["avatar_url"]))
        if os.path.exists(old_path):
            os.remove(old_path)

    filename = f"{uuid.uuid4().hex}{ext}"
    filepath = os.path.join(AVATARS_DIR, filename)
    file.save(filepath)

    avatar_url = f"/avatar/{filename}"

    conn = get_db()
    conn.execute(
        "UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?",
        (avatar_url, datetime.now().isoformat(), request.user_id),
    )
    conn.commit()
    conn.close()

    return jsonify({"avatar_url": avatar_url})


@app.route("/avatar/<filename>")
def get_avatar(filename):
    return send_from_directory(AVATARS_DIR, filename)


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "service": "public-auth-service"})


if __name__ == "__main__":
    import socket
    import ssl as ssl_lib
    from werkzeug.serving import make_server

    port = int(os.environ.get("PORT", 8080))
    cert_file = os.environ.get("SSL_CERT", os.path.join(BASE_DIR, "cert.pem"))
    key_file = os.environ.get("SSL_KEY", os.path.join(BASE_DIR, "key.pem"))

    if os.path.exists(cert_file) and os.path.exists(key_file):
        class ReuseAddrServer:
            def __init__(self, app, host, port, certfile, keyfile):
                ssl_ctx = ssl_lib.SSLContext(ssl_lib.PROTOCOL_TLS_SERVER)
                ssl_ctx.load_cert_chain(certfile=certfile, keyfile=keyfile)
                self.server = make_server(host, port, app, ssl_context=ssl_ctx)
                self.server.socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)

            def serve_forever(self):
                self.server.serve_forever()

            def shutdown(self):
                self.server.shutdown()

        srv = ReuseAddrServer(app, "0.0.0.0", port, cert_file, key_file)
        print(f"Serving on https://0.0.0.0:{port}")
        srv.serve_forever()
    else:
        print(f"No cert found — HTTP on http://0.0.0.0:{port}")
        app.run(host="0.0.0.0", port=port, debug=True)
