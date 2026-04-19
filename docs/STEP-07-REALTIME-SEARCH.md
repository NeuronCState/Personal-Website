# STEP-07 — Real-time: WebSocket + Full-Text Search

> **Goal**: Upgrade SSE to WebSocket for bidirectional real-time, and add Bleve full-text search for logs.

**Last Updated**: 2026-04-19

---

## 1. 现状

### SSE（日志流）
```
GET /events → urrent connection
  → 每 Frame 发送请求日志（SSE event）
  → 前端 log monitor 页面实时显示
```
- 单向（服务器 → 浏览器），浏览器无法向服务器发命令
- 断线重连需要前端手动处理

### 日志搜索
```
logstore.go → handleDBAPI
  → SELECT * FROM request_logs WHERE ...
  → LIKE '%keyword%'  ← 无索引，全表扫描
```
- 日志量大时 LIKE 查询极慢
- 无分词，中文搜索效果差

---

## 2. 目标架构

### WebSocket 升级
```
浏览器                           服务器
  │                                │
  ├──── WebSocket connect ----------→│
  │                                │
  ←──── 初始连接确认 ────────────────┤
  │                                │
  ├──── 发送命令（筛选/分页）────────→│
  │                                │
  ←──── 实时日志推送 ──────────────── ←│
  │                                │
  │  ← 断线自动重连（前端库处理）──→ │
```

### Bleve 全文索引
```
每次请求结束 → 写入 request_logs 表
             → 同时索引到 Bleve
用户搜索 "GET /api/auth" → Bleve 查询 → < 10ms 返回
```

---

## 3. 实现步骤

### Step 7.1 — WebSocket 升级
- [ ] 引入 `github.com/gorilla/websocket`
- [ ] 添加 `GET /ws` 路由（WebSocket 端点）
- [ ] 创建 `internal/handler/websocket.go` 处理连接管理
- [ ] 前端 `logs.js` — 用 `WebSocket` 替代 `EventSource`
- [ ] 保留 SSE `/events` 作为 fallback（兼容纯 SSE 场景）

### Step 7.2 — 日志写入优化
- [ ] 当前每条请求都写 DB（`logstore.go` 同步写入）
- [ ] 改为异步写入：请求结束时放入 channel，由后台 goroutine 批量写入
- [ ] 避免日志 I/O 影响主请求响应时间

### Step 7.3 — Bleve 全文索引
- [ ] 引入 `github.com/blevesearch/bleve`
- [ ] 创建 `internal/store/search.go` 封装 Bleve 索引
- [ ] 定义 index mapping：`request_logs` 表字段（method, path, status, duration, remote_ip, user_agent, timestamp）
- [ ] 日志写入时同步索引（异步）
- [ ] `GET /db/api` 支持 `?q=keyword` 参数调用 Bleve 查询

### Step 7.4 — 日志分页与过滤
- [ ] `/db/api` 当前无分页，大表返回慢
- [ ] 添加 `?page=1&per_page=100` 分页参数
- [ ] 添加 `?method=GET&path=/api/blog&status=200` 过滤参数
- [ ] 前端 logs 页面集成新分页 UI

### Step 7.5 — 测试
- [ ] WebSocket 连接/断连/重连测试
- [ ] 日志搜索速度测试（对比 LIKE vs Bleve）
- [ ] 高并发下日志写入性能压测

---

## 4. 验收标准

- [ ] WebSocket 连接成功，前端日志实时推送
- [ ] 断线自动重连（日志不丢失）
- [ ] Bleve 搜索响应 < 50ms（10000 条日志规模）
- [ ] 异步写入使主请求 P99 延迟下降

---

## 5. 注意事项

### 兼容性
- WebSocket 和 SSE 同时保留，渐进升级
- `/events` SSE 路由不删除（SSE 在某些网络环境下更稳定）

### Bleve vs Elasticsearch
Bleve 是纯 Go 实现的嵌入式全文索引，比 Elasticsearch 轻量（单二进制，无集群），完全够校园规模使用。

### 日志数据量预估
假设每天 10000 请求，1年 365万条记录，Bleve 索引约 500MB 磁盘空间，可接受。

### 性能目标
| 操作 | 当前 | 目标 |
|------|------|------|
| 日志搜索（LIKE） | 200-500ms | < 50ms |
| 单条日志写入 | 5-10ms（同步） | < 1ms（异步） |
| 实时推送延迟 | < 100ms | < 50ms |
