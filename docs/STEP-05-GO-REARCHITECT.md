# STEP-05 — Go Backend: Architecture & Database Migration

> **Goal**: Improve Go backend architecture: layered structure, database migrations, JWT enhancement, and structured logging.

**Last Updated**: 2026-04-19

---

## 1. 现状

### 问题
- 所有路由注册在 `main.go`（~290行），随着功能增加已臃肿
- SQLite 数据库无 migration 机制（`database.go` 里是全量 CREATE TABLE IF NOT EXISTS）
- JWT 实现简单，无 refresh token / 过期机制
- `tools.go` 里的加密函数（`Encrypt`/`Decrypt`）直接在 logstore 里用于密码解密，没有统一管理

### 当前文件结构
```
apps/go-server/
├── main.go         ~290行  ← 路由注册 + 启动，臃肿
├── auth.go         ~413行  ← JWT + 注册登录
├── blog.go         ~754行  ← 帖子/评论 CRUD
├── teach.go       ~2538行  ← 教务爬虫（最大）
├── webvpn.go       ~545行  ← WebVPN 代理
├── yooc.go         ~303行  ← 易班代理
├── nas.go          ~694行  ← 文件管理
├── graphql.go      ~647行  ← GraphQL
├── database.go    ~451行  ← SQLite 初始化
├── middleware.go  ~274行  ← CORS/日志
├── monitor.go      ~248行  ← 监控
├── logstore.go    ~497行  ← 请求日志
├── zectrix.go      ~260行  ← Zectrix API
└── personal-website.exe
```

---

## 2. 目标架构

```
apps/go-server/
├── main.go                 ← 入口，路由注册（保持轻量）
├── internal/
│   ├── config/             ← 配置（PORT, DB路径, JWT密钥等）
│   │   └── config.go
│   ├── middleware/         ← 中间件（CORS, 日志, 认证）
│   │   └── middleware.go
│   ├── handler/            ← HTTP Handler（按模块分层）
│   │   ├── auth.go
│   │   ├── blog.go
│   │   ├── teach.go
│   │   ├── nas.go
│   │   ├── zectrix.go
│   │   ├── graphql.go
│   │   ├── monitor.go
│   │   └── logstore.go
│   ├── service/            ← 业务逻辑层（Handler 调用 Service）
│   │   ├── auth.go
│   │   ├── blog.go
│   │   ├── teach.go
│   │   ├── nas.go
│   │   └── encryption.go   ← 统一 Encrypt/Decrypt
│   ├── model/              ← 数据模型（User, Post, Comment等）
│   │   └── models.go
│   ├── store/              ← 数据访问层
│   │   ├── user.go
│   │   ├── post.go
│   │   ├── comment.go
│   │   └── sqlite.go      ← DB 连接管理
│   └── migrations/         ← 数据库迁移
│       ├── 000001_init.up.sql
│       └── 000001_init.down.sql
├── tools.go                ← 工具函数（可删除，内容移入 service/encryption.go）
├── webvpn.go               ← 外部依赖（第三方库，简单包装）
├── yooc.go                 ← 外部依赖
└── database.go             ← DB 初始化（简化，调用 migrations/）
```

---

## 3. 实现步骤

### Step 5.1 — 数据库 Migration
- [ ] 创建 `internal/migrations/` 目录
- [ ] 编写 `000001_init.up.sql`（当前 `database.go` 里的全量 DDL）
- [ ] 编写 `000001_init.down.sql`（DROP TABLE）
- [ ] 引入 `github.com/golang-migrate/migrate/v4`
- [ ] 重写 `database.go` 使用 migrate，而非 `CREATE TABLE IF NOT EXISTS`

### Step 5.2 — 分层结构
- [ ] 创建 `internal/` 目录结构（config, middleware, handler, service, model, store, migrations）
- [ ] 移动 `models.go` → `internal/model/models.go`
- [ ] 移动加密函数 `tools.go` → `internal/service/encryption.go`
- [ ] 创建 `internal/store/sqlite.go`（封装 `database/sqlite` 连接）
- [ ] 创建 `internal/store/user.go`, `post.go`, `comment.go`

### Step 5.3 — Handler 层
- [ ] 移动路由处理函数：每个文件一个模块
- [ ] Handler 调用 Service，Service 调用 Store
- [ ] 保持现有函数签名不变（避免破坏 API 兼容性）

### Step 5.4 — JWT 增强
- [ ] 添加 refresh token 支持（`/api/auth/refresh`）
- [ ] token 过期时间从不过期改为 7 天（refresh token 30 天）
- [ ] 将 JWT 密钥移入 `internal/config/config.go`

### Step 5.5 — 简化 main.go
- [ ] `main.go` 只做：读取配置 → 连接 DB → 注册路由 → 启动服务器
- [ ] 所有中间件注册移到 `internal/middleware/middleware.go`

### Step 5.6 — 测试
- [ ] 运行 `./start.sh` 确保启动正常
- [ ] 跑 `run_l1.sh` + `run_l3.sh` 确保 API 测试通过
- [ ] 测试登录/注册/个人资料更新流程

---

## 4. 验收标准

- [ ] `go build` 成功，无编译错误
- [ ] `./start.sh` 正常启动，8000 端口可访问
- [ ] API 测试全部通过（run_l1 + run_l3）
- [ ] `internal/` 目录结构清晰，每层职责单一
- [ ] 数据库 migration 可正常执行（ `./personal-website -migrate up`）

---

## 5. 注意事项

### API 兼容性
迁移过程**不能改变任何 API 路由或响应格式**，确保前端完全兼容。

### 并行工作
STEP-05（Go 重构）和 STEP-04（前端 Vite 集成）可以**同时进行**，互不影响。

### SQLite WAL 模式
保持 `database.go` 里的 WAL 模式开启，不因迁移改动：
```go
pragmas := []string{
    "_journal_mode=WAL",
    "_busy_timeout=5000",
    "_synchronous=NORMAL",
    "_foreign_keys=ON",
}
```

### 建议工期
- Migration: 1h
- 分层结构: 2h
- JWT 增强: 1h
- 测试验证: 1h
- **总计约 5 小时**
