# STEP-03：Go 代码分层（root package → handlers/services/models）

**日期：** 2026-04-18
**状态：** 🚧 进行中

---

## 现状分析

`apps/go-server/` 18 个文件全部在 `package main`，所有函数互相直接调用，无 import 路径。

**迁移原则：** 最小改动，不改变任何函数签名/返回值/业务逻辑，只移动代码 + 更新 package 名 + 更新 import。

---

## 最终目标结构

```
apps/go-server/
  main.go              ← root: 路由注册（只做组装）
  tools/               ← 独立工具包，无业务依赖
    sanitize.go        ← HTML 净化（已独立）
    token_store.go     ← Token 持久化存储
    crypto.go          ← AES-256-GCM
  models/              ← 数据结构 + DB 连接
    database.go        ← SQLite 全局 DB + migrations
    user.go            ← User struct + 方法
    article.go         ← Article/Post/Comment structs
  middleware/
    middleware.go      ← CORS / CSRF / Auth 中间件
  services/            ← 业务逻辑
    teach_service.go   ← teach.sustech.edu.cn 登录
    nas_service.go     ← NAS 文件操作
  handlers/            ← HTTP handler
    auth.go            ← 登录/注册
    blog.go            ← 博客 CRUD
    zectrix.go         ← Zectrix 待办/推送
    webvpn.go          ← WebVPN 代理
    crawl_pages.go     ← 页面抓取
    graphql.go         ← GraphQL
    yooc.go            ← yooc 登录
    debug_login.go     ← 调试登录
    monitor.go         ← 监控
    logstore.go        ← 日志存储
```

---

## Phase A：基础层（tools + middleware + models）

### A1. tools/sanitize.go ✅
**现状：** `package main`，20 行，无任何跨包调用
**操作：** `tools/sanitize.go`，`package tools`
**更新：** `blog.go` import `personal-website/tools`

### A2. tools/token_store.go ⏳
**现状：** 142 行，`GenerateToken`/`ResolveToken`/`InvalidateToken` 被 auth.go/middleware.go 调用
**操作：** 移到 `tools/token_store.go`，`package tools`；更新所有 import

### A3. tools/crypto.go ⏳
**现状：** 106 行，`Encrypt`/`Decrypt` 被 auth.go/database.go 调用
**操作：** 移到 `tools/crypto.go`，`package tools`；更新 import

### A4. middleware/middleware.go ⏳
**现状：** 304 行，`GetAuthUser` 返回 `*User`，依赖 database.go
**操作：** 
- User 类型移到 `models/user.go`（`package models`）
- middleware 移到 `middleware/middleware.go`（`package middleware`）
- `GetAuthUser` 返回 `*models.User`
- 更新所有调用方的 import

### A5. models/database.go ⏳
**现状：** 476 行，`var DB *sql.DB`，被 10+ 文件调用
**操作：**
- `InitDB` 移到 `models/database.go`（`package models`）
- `DB` 全局变量保留在 models 包
- 所有 `DB.xxx` 调用改为 `models.DB.xxx`
- 如果 models → middleware 循环依赖，改为 `models.GetDB()` getter

---

## 操作记录

| 阶段 | 操作 | 状态 |
|------|------|------|
| A1 | tools/sanitize.go 迁移 | ⏳ |
| A2 | tools/token_store.go 迁移 | ⏳ |
| A3 | tools/crypto.go 迁移 | ⏳ |
| A4 | middleware/middleware.go 迁移 | ⏳ |
| A5 | models/database.go 迁移 | ⏳ |

---
