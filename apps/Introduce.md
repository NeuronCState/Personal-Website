# apps/ — 应用根目录

## 功能概述

`apps/` 是整个个人网站项目的应用代码根目录，包含前后端所有运行时产物和数据。本目录采用**前后端分离架构**：前端为单页应用（SPA），后端为 Go 服务，运行时数据（数据库、文件存储、搜索索引）均存于此处。

## 目录结构

```
apps/
├── frontend/          # 前端 SPA（HTML/CSS/JS, Vite 构建）
├── go-server/         # Go 后端服务（主服务进程）
├── instance/          # SQLite 数据库文件及临时文件
├── nas_storage/       # 用户 NAS 文件存储（personal/shared）
├── uploads/           # 上传文件（博客附件等）
└── data/              # 运行时数据（搜索索引等）
```

## 各子目录说明

| 目录 | 说明 |
|------|------|
| `frontend/` | 前端单页应用，Vite 编译产物，支持 WebGPU 粒子渲染 |
| `go-server/` | Go 后端，所有 HTTP/GraphQL 接口、爬虫、监控等功能 |
| `instance/` | SQLite 数据库文件（`personal_website.db`，WAL 模式）及临时文件 |
| `nas_storage/` | 用户 NAS 文件存储，按 username 隔离；shared/ 为共享文件 |
| `uploads/` | 用户上传文件，blog/ 存放博客附件 |
| `data/` | 运行时生成的数据，如搜索索引（`search_index/`） |

## 关键设计决策

- **前后端分离**：前端纯静态托管，Go 服务通过 API 交互
- **SQLite 为主数据库**：轻量、无依赖，适合个人项目，使用 WAL 模式提升并发读性能
- **文件存储本地化**：NAS 文件通过 go-server 的 `/nas` 路由代理访问
- **上传与存储分离**：上传文件经 go-server 保存到 `uploads/`，NAS 文件存于 `nas_storage/`
