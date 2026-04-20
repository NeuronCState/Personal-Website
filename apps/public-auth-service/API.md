# Public Auth Service — API 文档

公共认证服务，提供用户注册/登录/资料管理/头像上传，基于 Flask + SQLite。

**Base URL**: `https://localhost:8080`（开发模式 `http://localhost:8080`）

---

## 认证方式

除 `/register`、`/login`、`/health`、`/avatar/<filename>` 外，所有接口需携带 Token：

```
Authorization: Bearer <token>
```

---

## 接口列表

### `POST /register` — 注册

**Request**
```json
{
  "username": "zhangxuan",
  "password": "SecurePass123"
}
```

**Response** `201`
```json
{
  "token": "Wz7k...",
  "user": {
    "id": 1,
    "username": "zhangxuan",
    "avatar_url": null,
    "email": null,
    "real_name": null,
    "nickname": null,
    "bio": null,
    "location": null,
    "gender": null,
    "contact": null,
    "github_url": null,
    "created_at": "2026-04-20T12:00:00"
  }
}
```

**Errors**
| Code | Message |
|------|---------|
| 400 | username ≥3 chars, password ≥6 chars |
| 409 | Username already taken |

---

### `POST /login` — 登录

**Request**
```json
{
  "username": "zhangxuan",
  "password": "SecurePass123"
}
```

**Response** `200`
```json
{
  "token": "Wz7k...",
  "user": { ... }
}
```

**Errors**
| Code | Message |
|------|---------|
| 400 | username and password required |
| 401 | Invalid credentials |

---

### `GET /profile` — 获取个人资料

**Headers**: `Authorization: Bearer <token>`

**Response** `200`
```json
{
  "id": 1,
  "username": "zhangxuan",
  "avatar_url": "/avatar/f3a2b1c.png",
  "email": "zhang@example.com",
  "real_name": "张选诺",
  "nickname": "诺诺",
  "bio": "热爱技术的开发者",
  "location": "上海",
  "gender": "男",
  "contact": "@zhangxuan",
  "github_url": "https://github.com/zhangxuan",
  "created_at": "2026-04-20T12:00:00"
}
```

**Errors**
| Code | Message |
|------|---------|
| 401 | Missing or invalid Authorization header |
| 401 | Invalid or expired token |

---

### `PUT /profile` — 更新个人资料

**Headers**: `Authorization: Bearer <token>`

**Request**
```json
{
  "username": "zhangxuan",
  "email": "zhang@example.com",
  "real_name": "张选诺",
  "nickname": "诺诺",
  "bio": "热爱技术的开发者",
  "location": "上海",
  "gender": "男",
  "contact": "@zhangxuan",
  "github_url": "https://github.com/zhangxuan"
}
```

**Response** `200`
```json
{ "id": 1, "username": "zhangxuan", ... }
```

**Errors**
| Code | Message |
|------|---------|
| 400 | username must be ≥3 chars |
| 401 | Missing or invalid Authorization header |

---

### `POST /avatar/upload` — 上传头像

**Headers**: `Authorization: Bearer <token>`

**Content-Type**: `multipart/form-data`

**Form field**: `file`（图片文件）

**Response** `200`
```json
{
  "avatar_url": "/avatar/f3a2b1c.png"
}
```

**Errors**
| Code | Message |
|------|---------|
| 400 | No file part |
| 400 | No file selected |
| 400 | Unsupported file type |

**允许格式**: `.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`

---

### `GET /avatar/<filename>` — 获取头像

直接返回图片文件，无需认证。

---

### `GET /health` — 健康检查

**Response** `200`
```json
{
  "status": "ok",
  "service": "public-auth-service"
}
```

---

## 数据库结构

### `users` 表

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | INTEGER | 主键 |
| `username` | TEXT UNIQUE | 用户名 |
| `password_hash` | TEXT | PBKDF2-SHA256 密文 |
| `salt` | TEXT | 盐值 |
| `avatar_url` | TEXT | 头像路径（`/avatar/xxx.png`） |
| `email` | TEXT | 邮箱 |
| `real_name` | TEXT | 真实姓名 |
| `nickname` | TEXT | 昵称 |
| `bio` | TEXT | 个人简介 |
| `location` | TEXT | 所在地 |
| `gender` | TEXT | 性别 |
| `contact` | TEXT | 联系方式 |
| `github_url` | TEXT | GitHub 地址 |
| `created_at` | TEXT | 创建时间（ISO 8601） |
| `updated_at` | TEXT | 更新时间（ISO 8601） |

### `tokens` 表

| 字段 | 类型 | 说明 |
|------|------|------|
| `token` | TEXT PRIMARY | 访问令牌 |
| `user_id` | INTEGER | 关联用户 |
| `expires_at` | TEXT | 过期时间（ISO 8601） |

---

## 存储

- **数据库**: `auth.db`（SQLite）
- **头像目录**: `avatars/`（直接通过 `/avatar/<filename>` 访问）
- **TLS 证书**: `cert.pem` / `key.pem`（自签名，启动时生成）

---

## 启动方式

```bash
cd apps/public-auth-service/
./start.sh        # 生产模式 HTTPS（默认 8080）
python app.py      # 开发模式 HTTP（debug）
```
