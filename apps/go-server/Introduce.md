# go-server/ — Go 后端服务

## 功能概述

Go 后端是整个个人网站的核心服务，提供认证、博客/校园墙、教务系统爬虫、NAS 云盘、反向代理、系统监控、GraphQL API 等功能。所有接口通过 HTTP/JSON 或 GraphQL 提供，前端通过 `/api` 调用。

## 目录结构

```
go-server/
├── main.go                  # 路由注册、中间件组装、端口监听（入口）
├── auth.go                  # 认证（注册/登录/Cookie Session）
├── blog.go                  # 博客/校园墙主逻辑
├── teach.go                 # 教务系统爬虫（正方/青书等）
├── nas.go                   # NAS 云盘（文件浏览/上传/下载）
├── yooc.go                  # Yooc 反向代理
├── zectrix.go               # 墨水屏管理
├── monitor.go               # 系统监控（CPU/内存/连接数等）
├── database.go              # 数据库初始化（SQLite 表创建）
├── graphql.go               # GraphQL 引擎（schema + resolver）
├── logstore.go              # 请求日志存储
├── weather.go               # 天气查询
├── ocr.go                   # OCR 识别（调用 ddddocr）
├── middleware.go            # 全局中间件
├── crawl_pages.go           # 页面爬取通用工具
├── debug_login.go           # 调试登录工具
├── go.mod / go.sum          # Go 模块依赖
├── personal-website         # 编译产物二进制
├── handlers/                # HTTP handlers（auth.go, blog.go, handlers.go, rss.go）
├── models/                  # 数据模型（db.go, models.go, user.go）
├── services/                # 业务服务（announcements.go, auth_service.go, rss.go, webvpn.go）
├── internal/                # 内部包（config/handler/middleware/model/service/store）
├── middleware/              # 中间件（crypto.go, sanitize.go, token_store.go）
├── tools/                   # 工具函数
├── smc/                     # SMC 温度监控（smc.c, smc.h, smc_temp.go）
└── teach/                   # 教务爬虫子模块（client.go, login.go, globals-fix.js, main.js）
```

## 主要模块说明

| 文件 | 说明 |
|------|------|
| `main.go` | 应用入口：路由注册、中间件链、端口监听（默认 8080） |
| `auth.go` | 用户注册、登录、Cookie Session 管理 |
| `blog.go` | 博客/校园墙 CRUD、评论、通知 |
| `teach.go` | 教务系统爬虫，登录课表/成绩等（支持正方、青书等） |
| `nas.go` | NAS 文件代理：浏览、上传、下载（personal/shared 隔离） |
| `yooc.go` | Yooc 平台反向代理 |
| `zectrix.go` | 墨水屏设备管理（向墨水屏推送内容） |
| `monitor.go` | 系统监控：CPU、内存、网络连接数、进程状态 |
| `graphql.go` | GraphQL schema 定义和 resolver 实现 |
| `logstore.go` | HTTP 请求/响应日志存储到 SQLite |
| `ocr.go` | 调用 ddddocr 进行图片验证码识别 |
| `smc/` | macOS SMC 温度传感器读取（cgo 调用 native lib） |
| `teach/` | 教务爬虫子模块，封装登录和数据抓取逻辑 |

## 关键设计决策

- **单一 Go 二进制**：所有功能编译为单个 `personal-website` 二进制，部署简单
- **SQLite 为主数据库**：使用 WAL 模式，支持高并发读
- **GraphQL + REST 双接口**：核心数据用 GraphQL，工具类接口用 REST
- **教务爬虫独立模块**：`teach/` 封装各平台爬取逻辑，避免主逻辑耦合
- **SMC 温度监控**：通过 cgo 调用 macOS SMC 固件读取 CPU/GPU 温度
- **NAS 文件代理**：不直接暴露 NAS，通过 go-server 认证后代理访问
- **洋葱式中间件**：middleware.go 定义全局中间件链（认证、日志、跨域、限流等）
