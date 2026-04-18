# STEP-03：Go 代码分层（root package → handlers/services/models）

**日期：** 2026-04-18
**状态：** 🚧 进行中

---

## 问题

`apps/go-server/` 中 18 个 `.go` 文件全部在 root package（`package main`）：

```
go-server/
  auth.go         ← 注册/登录/登出 + JWT token 生成
  blog.go         ← 博客 CRUD
  crawl_pages.go  ← 页面抓取
  crypto.go       ← AES-256-GCM 加密
  database.go     ← SQLite init + User/Article model + 密码解密
  debug_login.go  ← 调试登录
  graphql.go      ← GraphQL
  logstore.go     ← 日志存储
  main.go         ← 路由注册 + 服务器启动
  middleware.go   ← CORS / CSRF / Auth 中间件
  monitor.go      ← 监控
  nas.go          ← NAS 相关
  sanitize.go     ← HTML sanitization
  teach.go        ← teach.sustech.edu.cn 登录
  token_store.go  ← Token 持久化存储
  webvpn.go       ← WebVPN 反向代理 + OCR
  yooc.go         ← 另一个登录
  zectrix.go      ← Zectrix 待办 + 推送
```

问题：
- 所有 handler 共享全局变量，难以测试
- 业务逻辑和 HTTP 处理混在一起
- 新人无法快速定位代码位置
- 添加新功能不知道放哪里

---

## 目标结构

```
apps/go-server/
  main.go              ← root package: 路由注册 + 服务器启动
  handlers/            ← HTTP handler 层（接收请求，调用 service）
    auth.go            ← 登录/注册/登出
    blog.go            ← 博客 CRUD
    zectrix.go         ← Zectrix 待办/推送
    webvpn.go          ← WebVPN 代理
    crawl_pages.go     ← 页面抓取
    debug_login.go     ← 调试登录
    graphql.go         ← GraphQL
    monitor.go         ← 监控
  services/            ← 业务逻辑层（不含 HTTP 知识）
    user_service.go    ← 用户注册/登录/密码加密/验证
    blog_service.go    ← 博客文章操作
    teach_service.go   ← teach.sustech.edu.cn 登录
    nas_service.go     ← NAS 操作
    token_service.go   ← Token 存储/验证
  models/              ← 数据结构 + 数据库操作
    database.go        ← SQLite 连接 + migrations
    user.go            ← User model + 密码加解密方法
    article.go         ← Article model
    device.go          ← ZectrixDevice model
  middleware/
    middleware.go      ← CORS / CSRF / Auth 中间件
  tools/               ← 独立工具（无业务逻辑依赖）
    crypto.go          ← AES-256-GCM
    sanitize.go        ← HTML sanitization
    token_store.go     ← Token JSON 文件存储
```

---

## 重构原则

### 1. 最小改动原则
- **不改变任何公开 API**（函数名、参数、返回值）
- **不改变任何业务逻辑**
- 只移动代码到正确位置，更新 import

### 2. 渐进式迁移
每个文件单独迁移，迁移后立即 `go build` 验证：
```
database.go → models/database.go  ✅
            → models/user.go     ✅
            → models/article.go ✅
auth.go     → handlers/auth.go + services/user_service.go  ✅
blog.go     → handlers/blog.go + services/blog_service.go  ✅
```

### 3. 循环依赖禁止
- handlers 可调用 services 和 models
- services 可调用 models
- models 只做数据，不调用 handlers/services
- tools 可被任何层调用

---

## 迁移步骤

### Phase A：基础设施（无业务逻辑依赖）

- [ ] `models/database.go` — 拆分 `database.go` 中的 `DB` 全局变量 + `InitDB()`
- [ ] `models/user.go` — User struct + `DecryptPassword()` / `EncryptPassword()`
- [ ] `models/article.go` — Article struct
- [ ] `models/device.go` — ZectrixDevice struct
- [ ] `tools/crypto.go` — 移动（已独立）
- [ ] `tools/sanitize.go` — 移动（已独立）
- [ ] `tools/token_store.go` — 移动（已独立）
- [ ] `middleware/middleware.go` — 移动（已独立）

### Phase B：业务逻辑层

- [ ] `services/user_service.go` — 注册/登录/Token 生成逻辑（从 auth.go 拆分）
- [ ] `services/blog_service.go` — 博客 CRUD 逻辑（从 blog.go 拆分）
- [ ] `services/teach_service.go` — Teach 登录逻辑（从 teach.go 拆分）
- [ ] `services/nas_service.go` — NAS 逻辑（从 nas.go 拆分）
- [ ] `services/token_service.go` — Token 验证逻辑

### Phase C：Handler 层

- [ ] `handlers/auth.go` — 只保留 HTTP 处理，调用 user_service
- [ ] `handlers/blog.go` — 只保留 HTTP 处理，调用 blog_service
- [ ] `handlers/zectrix.go` — 移动
- [ ] `handlers/webvpn.go` — 移动（webvpn.go 还包含 OCR service）
- [ ] 其他 handler 文件依次移动

### Phase D：main.go 更新

- [ ] 更新所有 import
- [ ] 验证 `go build` 成功
- [ ] 验证所有功能正常

---

## 风险与回滚

**风险：** 代码量大，改动点多，可能引入 import 循环

**回滚：** 每个 Phase 独立 commit，可随时 `git checkout <phase commit>`

---

## 验证方法

```bash
cd apps/go-server
go build -o personal-website .
echo "Build: $?"  # 必须为 0
```

---

## 操作记录

（每步单独 commit，记录于对应 Phase）
