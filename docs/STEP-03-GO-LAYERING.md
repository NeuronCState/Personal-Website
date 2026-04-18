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
| A1 | tools/sanitize.go 迁移 | ✅ |
| A2 | tools/token_store.go 迁移 | ✅ |
| A3 | tools/crypto.go 迁移 | ✅ |
| A4 | middleware/middleware.go 迁移（+ models/user.go） | ✅ |
| A5 | models/database.go 重构（DB → models.DB, InitDB → models.InitDB） | ✅ |
| B1 | services/webvpn.go（WebVPNLogin/WebVPNSession/Login/ExtractStudentInfo/OCR） | ✅ |
| B2 | services/auth_service.go（VerifyStudentIdentity） | ✅ |
| B3 | handlers/handlers.go（Root struct, JSON helpers, GetAuthUser re-export） | ✅ |
| B4 | handlers/auth.go（所有 auth handler） | ✅ |
| B5 | handlers/blog.go（所有 blog/wall/article/notification/feedback handler） | ✅ |
| B6 | main.go 路由改用 h.HandleXxx（blog routes） | ✅ |

## 当前目录结构

```
apps/go-server/
  main.go              ← 路由注册（blog 用 handlers，其他直接函数）
  database.go          ← thin wrapper: type aliases + DB delegators
  auth.go              ← 旧 auth handler（待迁移到 handlers/）
  blog.go              ← 旧 blog handler（已迁移，保留备用）
  teach.go              ← teach handler（仍在 main）
  nas.go                ← NAS handler（仍在 main）
  graphql.go            ← GraphQL（仍在 main）
  tools/               ← package tools
  models/              ← package models
  middleware/          ← package middleware（备用，当前 main.go 用 middleware.go）
  handlers/            ← package handlers（blog/auth 已迁入）
  services/           ← package services
```

## 待完成

- [ ] auth handler 迁移到 handlers/（handleRegister → HandleRegister 等）
- [ ] main.go 统一用 handlers.Root 注册所有路由
- [ ] 清理 main/blog.go 中的重复 handler 代码
- [ ] Phase C: services/teach_service.go（teach 业务逻辑）
- [ ] Phase D: main.go 最终清理

### C2. services/nas_service.go
**现状：** `nas.go`
**操作：** 提取到 `services/`

## Phase D：Root main.go 清理

**操作：** 
1. 移除所有 handler 实现（已迁移到 handlers/）
2. 移除 `tools/` `models/` 的 import，只保留 `handlers/` 和 `services/`
3. 路由注册保持不变：`mux.HandleFunc("POST /api/auth/register", handlers.CSRFSafe(handlers.HandleRegister))`
4. 确保 `models.InitDB()` 在 `main()` 启动时调用

---

### B1 操作记录
**日期：** 2026-04-18
**操作：** 创建 `handlers/` 包
- `handlers/handlers.go`: 定义 `Root{DB *sql.DB}` 结构体，包含 JSON 工具方法
- `handlers/auth.go`: 所有 auth handler 作为 `(*Root)` 方法
- `main.go`: 创建 `handlers.Root{DB: models.DB}` 实例，路由指向 `h.HandleXxx`
- 所有 handler 调用改为 `r.JSONError()` / `r.JSONOK()` 等

### B2 操作记录
**日期：** 2026-04-18
**操作：** 迁移 blog.go → handlers/blog.go
- blog handlers 使用: DB, jsonError/jsonOK, GetAuthUser, parseInt/getStr/getBool, models, tools/sanitize
- handlers/blog.go: `(*Root)` 方法，`h.DB` 访问数据库
- handlers/handlers.go: 添加 `GetAuthUser = middleware.GetAuthUser` 引用
- blog.go (main): 删除已迁移的 handler 函数，保留 DB 相关的查询工具
- main.go: 路由改用 `handlers.HandleXxx`（通过 h 包级变量模式）

### B3 操作记录
**日期：** 2026-04-18
**状态：** ✅ 完成
**操作：** blog handlers 迁移到 handlers/blog.go
- handlers/handlers.go: Root struct (DB *sql.DB), JSON helpers, GetAuthUser re-export, SetBlogUploadDir/SetProjectRoot
- handlers/blog.go: 所有 blog/wall/article/notification/feedback handlers 作为 (*Root) 方法
- middleware/middleware.go: 修复 tools.ResolveToken 调用
- main.go: 导入 handlers，创建 h.Root，blog 路由使用 h.HandleXxx
- blog.go (main): 保留旧 handler 函数（未删除，待后续清理）
- 关键: ProjectRoot 通过 SetProjectRoot 传递

### Phase C: Services 包
**状态：** ✅ 完成（部分）
- services/webvpn.go — WebVPNLogin/WebVPNSession/Login/ExtractStudentInfo/OCR ✅
- services/auth_service.go — VerifyStudentIdentity ✅
- services/ — 无循环依赖（不导入 main）

### Phase D: Root main.go 清理
**状态：** 进行中
- auth handlers 仍保留在 main/auth.go（待迁移）
- blog handlers 已迁移到 handlers/blog.go ✅
- 其他路由（teach, nas, graphql 等）仍在 main 包
