# Neuron 个人网站

> 面向校园用户的多功能个人网站，集成博客社区、教务系统助手、个人 NAS 云盘和系统监控。

## 功能

- **博客 / 校园墙** — 发帖、评论、点赞、匿名发布、文件上传、标签分类、富文本编辑器
- **教务系统助手** — 通过 WebVPN 自动登录，一键查询课表、成绩、学费、选课、评教（验证码 OCR 自动识别）
- **个人 NAS 云盘** — 用户级文件上传、下载、分享、重命名
- **系统监控** — CPU / GPU / 内存 / 网络实时状态、请求日志
- **Yooc 代理** — 教育平台反向代理
- **关于页面** — 个人简介、技能栈、作品展示

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | 原生 HTML / CSS / JS，GSAP 动画，WebGPU 粒子渲染 |
| 后端 | **Go 1.24**，标准库 `net/http` + `modernc.org/sqlite` |
| 数据库 | SQLite（WAL 模式） |
| OCR | ddddocr（ONNX 推理，Go 通过 exec 调用 Python） |
| 部署 | Docker，单容器（Go + Python OCR 运行时） |

## 项目结构

```
Personal-Website-Restored/
├── apps/
│   ├── frontend/                # 前端 SPA
│   │   ├── index.html           #   主页面
│   │   ├── css/                 #   样式（style / animations / blog / components / modern / pages）
│   │   ├── js/                  #   逻辑（main / blog / pages / motion / gpu-bridge / graphql-client）
│   │   ├── images/              #   图片资源
│   │   ├── assets/              #   静态公共资源
│   │   ├── wgpu-renderer/       #   WebGPU 粒子渲染器（Rust → WASM）
│   │   ├── logs.html            #   日志监控页（实时 + DB 管理）
│   │   ├── logs.css             #   日志页样式
│   │   ├── logs.js              #   日志页逻辑
│   │   ├── logs-db.html         #   日志数据库查询页
│   │   └── dist/                #   编译产物（从 webarchive 提取的最新版本）
│   │
│   └── go-server/               # Go 后端
│       ├── main.go              #   路由注册 & 启动
│       ├── auth.go              #   认证：注册 / 登录 / 个人资料
│       ├── blog.go              #   博客 / 校园墙 / 通知 / 反馈
│       ├── graphql.go           #   轻量 GraphQL 引擎
│       ├── teach.go             #   教务系统查询
│       ├── nas.go               #   NAS 云盘
│       ├── webvpn.go            #   WebVPN 登录 & 验证码（调用 Python OCR）
│       ├── yooc.go              #   Yooc 反向代理
│       ├── monitor.go           #   系统监控
│       ├── database.go          #   SQLite 初始化 & 自动迁移
│       ├── middleware.go        #   CORS / 安全 / 日志中间件
│       ├── logstore.go          #   请求日志存储
│       └── personal-website.exe #   Windows 可执行文件（17MB）
│
├── lib/ddddocr/                 # OCR 库（ddddocr + ONNX 模型）
├── lib/rife_source/             # RIFE 插帧源码（额外恢复）
├── instance/                    # SQLite 数据库
├── runtime/                    # 运行时目录（uploads/ logs/ instance/）
├── nas_storage/                 # NAS 用户文件
├── docs/                       # 项目文档
├── start.sh                    # macOS / Linux 启动脚本
├── start.bat                   # Windows 启动脚本
├── Dockerfile                  # 容器构建
├── docker-compose.yml           # 容器编排
├── caddy.json                  # Caddy 反向代理配置
└── requirements.txt             # Python OCR 依赖
```

## 快速开始

### 环境要求

| 工具 | 版本 | 用途 |
|------|------|------|
| Go | 1.24+ | 后端编译运行 |
| Python | 3.8+ | OCR 验证码识别（可选） |
| Docker | 20+ | 容器化部署（可选） |

### 手动编译运行

```bash
cd apps/go-server
go build -o personal-website .
cd ../..
./apps/go-server/personal-website
# 访问 http://localhost:8000
# 日志 http://localhost:8001/logs.html
```

### 一键启动

```bash
# macOS / Linux
chmod +x start.sh
./start.sh

# Windows
start.bat
```

## API 概览

所有 API 统一前缀 `/api`，Go 后端在 `8000` 端口同时提供 API 和前端静态文件。

| 模块 | 端点 | 说明 |
|------|------|------|
| 认证 | `POST /api/auth/register` `POST /api/auth/login` | 注册 / 登录 |
| 用户 | `GET /api/auth/me` `PUT /api/auth/profile` | 个人信息 |
| 博客 | `GET /api/blog/posts` `POST /api/blog/posts` | 帖子 CRUD |
| 评论 | `GET /api/blog/posts/{id}/comments` | 嵌套评论 |
| 文章 | `GET /api/blog/articles` `POST /api/blog/articles` | 长文 CRUD |
| 教务 | `POST /api/teach/login` `POST /api/teach/schedule` | 课表 / 成绩 |
| NAS | `GET /api/nas/files` `POST /api/nas/upload` | 文件管理 |
| 监控 | `GET /api/system/stats` `GET /events` | 系统状态 / SSE 日志 |
| DB 管理 | `GET /db/api` `POST /db/api/create` `POST /db/api/update` `DELETE /db/api/delete` | 日志页数据库增删改查 |

## 端口说明

| 端口 | 服务 |
|------|------|
| 8000 | 主站（前端 + API） |
| 8001 | 日志监控页（`/logs.html`）— 系统状态、请求日志、数据库管理 |

## 数据库管理

日志监控页的 **Database** 标签支持直接管理数据：

- 查看 / 搜索 users、posts、comments 三张表
- 新增、编辑、删除记录
- 查看年级、专业、WebVPN 密码、教务密码（点击显示明文）
- 管理员认证：`X-Admin-Key: neroun-admin-2024`（已集成于日志页）

## 恢复说明

本项目于 **2026-04-10** 从以下碎片中恢复：

| 来源 | 内容 |
|------|------|
| `Personal-Website-main/` | ✅ Go 后端完整源码 + 前端源码 |
| `persoal website -re/` | ✅ lib/ddddocr ONNX 模型 + SQLite DB + Caddy 配置 |
| `Evany.webarchive` | ✅ 最新版编译前端（dist/）替换了源码版本 |
| `Personal Website old/` | 📝 旧版 Flask 参考（未采用） |

## 已知问题

- WebGPU 粒子渲染器（WASM）需要 Rust 编译，当前仅有源码
- ONNX 模型文件在 `lib/ddddocr/` 中已包含

## 许可证

MIT
