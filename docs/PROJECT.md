# Personal-Website-Restored — 项目文档

> 面向校园用户的多功能个人网站，集成博客社区、教务系统助手、个人 NAS 云盘、墨水屏设备控制（Zectrix）和系统监控。

**最后更新：2026-04-18**

---

## 目录

- [项目概述](#项目概述)
- [架构速查](#架构速查)
- [前端结构](#前端结构)
- [后端结构](#后端结构)
- [页面清单](#页面清单)
- [Zectrix 墨水屏模块](#zectrix-墨水屏模块)
- [设计系统](#设计系统)
- [构建与部署](#构建与部署)
- [重要文件清单](#重要文件清单)
- [已知问题](#已知问题)

---

## 项目概述

```
Personal-Website-Restored/
├── apps/
│   ├── frontend/              # 前端 SPA（Vite + 原生 JS）
│   └── go-server/             # Go 后端（net/http + SQLite）
├── lib/                       # 第三方库（OCR ONNX 模型等）
├── docs/                      # 项目文档
├── instance/                  # SQLite 数据库
├── nas_storage/               # NAS 用户文件存储
├── caddy-with-alidns          # Caddy 反向代理（已编译）
└── start.sh / start.bat       # 一键启动脚本
```

### 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | 原生 HTML/CSS/JS，GSAP 动画库，Vite 构建 |
| 后端 | Go 1.24+，标准库 `net/http` + `modernc.org/sqlite` |
| 数据库 | SQLite（WAL 模式） |
| OCR | ddddocr（Python ONNX 推理，Go 通过 `exec` 调用） |
| 部署 | Docker 单容器，或直接运行 Go 二进制 |

### 启动

```bash
# macOS / Linux
./start.sh

# Windows
start.bat

# 手动
cd apps/go-server && go build -o personal-website . && ./personal-website
# 访问 http://localhost:8000
```

---

## 架构速查

### 前端资源加载（重要）

`index.html` **只加载 3 个资源**（line ~250）：

```html
<script type="module" src="./assets/bundle.js"></script>
<script src="./assets/gsap.min.js"></script>
<link rel="stylesheet" href="./assets/main-DT7GsgTc-apple.css">
```

**所有其他 `assets/*.js` 均为废弃/源文件，不被直接加载：**

| 文件 | 状态 |
|------|------|
| `bundle.js` | ✅ 主打包文件，所有业务逻辑 |
| `gsap.min.js` | ✅ GSAP 动画库 |
| `main-DT7GsgTc-apple.css` | ✅ 样式（~310KB，含所有页面样式） |
| `blog.js` | ❌ 废弃（Vite 源码，已打包进 bundle.js） |
| `pages.js` | ❌ 废弃（Vite 源码，已打包进 bundle.js） |
| `main.js` | ❌ 废弃（Vite 源码，已打包进 bundle.js） |
| `motion.js` | ❌ 废弃（Vite 源码，已打包进 bundle.js） |
| `modern.js` | ❌ 废弃（Vite 源码，已打包进 bundle.js） |
| `main-CYrBZde_.js` | ❌ 废弃 webarchive 版本 |
| `main-webarchive.js` | ❌ 废弃 webarchive 版本 |

**Vite 源文件位置：** `apps/frontend/src/main.js`（入口），`apps/frontend/css/`（样式源文件）

---

## 前端结构

### 页面容器结构

所有页面在 `index.html` 中，以 `<div id="xxx-page" class="page [page-hidden]">` 形式存在：

```
<div class="pages-container">
    <div id="blog-page" class="page active">           ← 博客/首页
    <div id="teach-page" class="page page-hidden">     ← 教务系统
    <div id="schedule-page" class="page page-hidden">  ← 课表查询
    <div id="wall-page" class="page page-hidden">      ← 校园墙
    <div id="yiban-page" class="page page-hidden">     ← 易班
    <div id="cloud-page" class="page page-hidden">     ← NAS 云盘
    <div id="postprocess-page" class="page page-hidden"> ← AI 后处理（Beta）
    <div id="monitor-page" class="page page-hidden">   ← 系统监控
    <div id="zectrix-page" class="page page-hidden">  ← Zectrix 墨水屏
    <div id="about-page" class="page page-hidden">     ← 关于页面
</div>
```

### 导航结构

**顶部导航栏（桌面端）：** `.navbar-nav` 中的 `.nav-page-link[data-page="xxx"]`

**移动端底部导航：** `.mobile-bottom-nav` 中的 `.mobile-bottom-link.nav-page-link`

**当前激活页面：** `switchPage(pageName)` 函数（`bundle.js` ~line 696）负责：
1. 隐藏所有 `.page`
2. 显示目标 `.page`
3. 更新导航 active 状态

### CSS 架构

**主样式文件：** `assets/main-DT7GsgTc-apple.css`（~310KB，已压缩）

**源码目录：** `apps/frontend/css/`（构建时由 Vite 打包进 main-*.css）

| 文件 | 内容 |
|------|------|
| `style.css` | 全局变量、基础重置、工具类 |
| `animations.css` | 页面切换动画、blob 变形 |
| `blog.css` | 博客编辑器、校园墙样式（230行） |
| `components.css` | 通用 UI 组件（按钮、卡片、弹窗等） |
| `pages.css` | **各页面独立样式**（教务、云盘、Zectrix、监控等，229行） |
| `modern.css` | 现代 UI 增强 |

**设计 Token 示例**（来自 `pages.css`）：

```css
--accent: #E8825D;
--accent-hover: #D46C48;
--accent-light: rgba(232, 130, 93, 0.12);
--bg-glass: rgba(255, 252, 248, 0.55);
--bg-glass-thick: rgba(255, 252, 248, 0.72);
--glass-border: rgba(255, 255, 255, 0.45);
--radius-xl: 28px;
--radius-full: 9999px;
```

---

## 后端结构

**入口：** `apps/go-server/main.go`（约 290 行）

**启动端口：** `localhost:8000`（静态文件服务 + API）

### API 路由清单

#### 认证 `/api/auth/*`
| 方法 | 路由 | Handler |
|------|------|---------|
| POST | `/api/auth/register` | `handleRegister` |
| POST | `/api/auth/login` | `handleLogin` |
| POST | `/api/auth/logout` | `handleLogout` |
| GET | `/api/auth/me` | `handleMe` |
| GET | `/api/auth/profile` | `handleGetProfile` |
| PUT | `/api/auth/profile` | `handleUpdateProfile` |
| POST | `/api/auth/avatar` | `handleUploadAvatar` |

#### 博客 `/api/blog/*`
| 方法 | 路由 | Handler |
|------|------|---------|
| GET | `/api/blog/categories` | `handleGetCategories` |
| GET | `/api/blog/posts` | `handleGetPosts` |
| GET | `/api/blog/posts/{id}` | `handleGetPost` |
| POST | `/api/blog/posts` | `handleCreatePost` |
| DELETE | `/api/blog/posts/{id}` | `handleDeletePost` |
| POST | `/api/blog/posts/{id}/like` | `handleLikePost` |
| GET | `/api/blog/posts/{id}/comments` | `handleGetComments` |
| POST | `/api/blog/posts/{id}/comments` | `handleCreateComment` |
| POST | `/api/blog/upload` | `handleUploadFile` |

#### 教务 `/api/teach/*`
| 方法 | 路由 | Handler |
|------|------|---------|
| POST | `/api/teach/login` | `handleTeachLogin` |
| POST | `/api/teach/quick-login` | `handleTeachQuickLogin` |
| POST | `/api/teach/disconnect` | `handleTeachDisconnect` |
| GET | `/api/teach/menu` | `handleTeachMenu` |
| GET | `/api/teach/info` | `handleTeachInfo` |
| POST | `/api/teach/schedule` | `handleGetSchedule` |
| POST | `/api/teach/grades` | `handleGetGrades` |
| GET | `/api/teach/exams` | `handleGetExams` |
| GET | `/api/teach/electives` | `handleGetElectives` |
| GET | `/api/teach/evaluations` | `handleGetEvaluations` |
| POST | `/api/teach/evaluations/submit` | `handleSubmitEvaluation` |
| GET | `/api/teach/academic-status` | `handleGetAcademicStatus` |

#### NAS `/api/nas/*`
| 方法 | 路由 | Handler |
|------|------|---------|
| GET | `/api/nas/files` | `handleNASListFiles` |
| POST | `/api/nas/upload` | `handleNASUpload` |
| GET | `/api/nas/download` | `handleNASDownload` |
| DELETE | `/api/nas/delete` | `handleNASDelete` |
| POST | `/api/nas/rename` | `handleNASRename` |
| POST | `/api/nas/toggle-share` | `handleNASToggleShare` |

#### Zectrix `/api/zectrix/*`（见下方专节）

#### 其他
| 方法 | 路由 | Handler |
|------|------|---------|
| POST | `/graphql` | `handleGraphQL` |
| GET | `/api/system/stats` | `handleSystemStats` |
| GET | `/events` | `handleLogEvents`（SSE 日志流） |
| GET | `/yooc/*` | 易班代理 |

### 后端文件清单

| 文件 | 行数 | 功能 |
|------|------|------|
| `main.go` | ~290 | 入口、路由注册、启动 |
| `auth.go` | ~413 | JWT 认证、注册登录 |
| `blog.go` | ~754 | 博客帖子、评论 CRUD |
| `teach.go` | ~2538 | ⭐ **教务系统爬虫**（最大文件） |
| `webvpn.go` | ~545 | WebVPN 统一认证代理 |
| `yooc.go` | ~303 | 易班反向代理 |
| `nas.go` | ~694 | NAS 文件管理 |
| `graphql.go` | ~647 | 轻量 GraphQL 引擎 |
| `database.go` | ~451 | SQLite 初始化与迁移 |
| `middleware.go` | ~274 | CORS、安全、日志中间件 |
| `monitor.go` | ~248 | 系统监控统计 |
| `logstore.go` | ~497 | 请求日志存储 |
| `zectrix.go` | ~260 | **Zectrix API 反向代理** |
| `debug_login.go` | ~150 | 调试登录工具 |

---

## 页面清单

### Blog（首页，活跃页）

- **入口：** 默认活跃
- **功能：** 博客文章列表、富文本编辑器、发布系统
- **核心类：** `CampusWall`（`bundle.js` ~line 3357）
- **关键函数：** `handlePublishClick`, `openBlogEditor`, `submitBlogArticle`, `switchBlogEditorMode`

### Academic（教务系统）

- **入口：** `data-page="teach"`
- **功能：** WebVPN 自动登录、课表、成绩、考试、评教、验证码 OCR
- **核心文件：** `teach.go`（2538 行）
- **关键路由：** `POST /api/teach/login`（WebVPN + OCR）

### Schedule（日程/课表）

- **入口：** `data-page="schedule"`
- **功能：** 周课表渲染、学期切换
- **关键函数：** `renderScheduleForWeek`（`bundle.js` ~line 1740）

### Wall（校园墙）

- **入口：** `data-page="wall"`
- **功能：** 帖子列表、评论、点赞、搜索（已实现）、分类筛选
- **核心类：** `CampusWall`（`bundle.js` ~line 3357）

### Yiban（易班）

- **入口：** `data-page="yiban"`
- **功能：** 易班自动任务、验证码识别、iframe 缩放
- **关键函数：** `yibanStartProcess`（`bundle.js` ~line 2612）

### Cloud（NAS 云盘）

- **入口：** `data-page="cloud"`
- **功能：** 文件列表、上传、下载、删除、重命名、分享
- **关键函数：** `nasSwitch`, `nasUploadFile`, `nasDelete`

### Postprocess（AI 后处理）

- **入口：** `data-page="postprocess"`
- **功能：** 图像/视频后处理（Beta，**需 AI 推理后端**）
- **注意：** `startProcessing()` 为空实现（设计如此）

### Monitor（系统监控）

- **入口：** `data-page="monitor"`
- **功能：** CPU/GPU/内存/网络实时状态、请求日志流（SSE）

### Zectrix（墨水屏控制）

- **入口：** `data-page="zectrix"`
- **功能：** 墨水屏设备绑定、待办列表管理、图片/文本推送
- **布局：** Master-detail 双栏（左侧待办列表 + 右侧侧边栏含待办表单/推送面板）
- **API：** `/api/zectrix/*`（代理到 `https://api.zectrix.net/api/v1/device/proxy`）

### About（关于页面）

- **入口：** `data-page="about"`
- **功能：** 个人简介、技能栈展示

---

## Zectrix 墨水屏模块

### API 路由

| 方法 | 路由 | Handler | 说明 |
|------|------|---------|------|
| GET | `/api/zectrix/devices` | `handleZectrixDevices` | 获取设备列表 |
| GET | `/api/zectrix/bind` | `handleZectrixBind` | 绑定设备 |
| GET | `/api/zectrix/todos` | `handleZectrixTodos` | 获取待办列表 |
| POST | `/api/zectrix/todos` | `handleZectrixTodoAdd` | 新建待办 |
| PUT | `/api/zectrix/todos/{id}/state` | `handleZectrixTodoState` | 更新待办状态 |
| DELETE | `/api/zectrix/todos/{id}` | `handleZectrixTodoDelete` | 删除待办 |
| POST | `/api/zectrix/push/text` | `handleZectrixPushText` | 推送文本到屏幕 |
| POST | `/api/zectrix/push/image` | `handleZectrixPushImage` | 推送图片到屏幕 |

**后端实现：** `apps/go-server/zectrix.go`（约 260 行）— 将请求代理到 `https://api.zectrix.net/api/v1/device/proxy/*`

### 前端 JS Handler

**文件：** `dist/assets/bundle.js`（约 line 10151 起，2026-04-18 重写）

**核心对象：** `zx`（IIFE 闭包变量）

```javascript
const zx = {
    apiKey: localStorage.getItem('zectrix_api_key') || '',
    devices: [],
    todos: [],
    selectedDevice: null,
    bindToken: null,
    selectedImages: [],
    filter: 'all',   // 'all' | 'pending' | 'done'
    connected: false
};
```

### 布局结构（2026-04-18 重新设计）

```
┌─ zectrix-topbar ──────────────────────────────────┐
│  Zectrix  [设备名] ●  [↻] [⚙]                   │
├─ zectrix-filter-bar ──────────────────────────────┤
│  [全部] [待完成] [已完成]                          │
├─ zectrix-body ─────────────────────────────────────┤
│ ┌─ zectrix-main-panel ─┐ ┌─ zectrix-side-panel ─┐ │
│ │ 待办事项              │ │ [📝 待办] [🖼 推送]   │ │
│ │ ─────────────────    │ │                       │ │
│ │ ☐ 买菜          🗑  │ │ 表单 / 推送面板       │ │
│ │ ☑ 还书          🗑  │ │                       │ │
│ │ ☐ 打电话        🗑  │ │                       │ │
│ │                       │ │                       │ │
│ │ [+ 添加待办]          │ │                       │ │
│ └──────────────────────┘ └───────────────────────┘ │
└────────────────────────────────────────────────────┘
```

**关键 CSS 类：**

| 类名 | 说明 |
|------|------|
| `.zectrix-page-inner` | 页面容器，flex 纵向布局 |
| `.zectrix-topbar` | 顶部栏（设备名 + 状态灯 + 按钮） |
| `.zectrix-filter-bar` | 筛选栏（全部/待完成/已完成） |
| `.zectrix-body` | 内容体，flex 横向双栏 |
| `.zectrix-main-panel` | 左侧主面板（~58% 宽度） |
| `.zectrix-side-panel` | 右侧侧边栏（42% 宽度，320-480px） |
| `.zectrix-side-tabs` | 侧边栏标签（待办/推送切换） |
| `.zectrix-side-content` | 侧边栏内容面板 |
| `.zectrix-todo-form` | 待办编辑表单 |
| `.zectrix-push-section` | 推送区域（图片/文本） |

### 修改记录

**2026-04-18：** 重新设计为 master-detail 布局

- 原三栏 tab 布局（设备/待办/推送切换）→ 新双栏布局（左侧主列表 + 右侧侧边栏）
- 侧边栏支持 `[📝 待办]` / `[🖼 推送]` 两个标签页切换
- 待办列表点击 → 自动切换到待办 tab 并填充表单（编辑模式）
- "添加待办"按钮 → 清空表单 + 切换到待办 tab（新建模式）
- 筛选按钮支持 `data-filter="all/pending/done"`

---

## 设计系统

### 颜色 Token

```css
--accent: #E8825D;           /* 主色调（橙红）*/
--accent-hover: #D46C48;     /* 主色悬停 */
--accent-light: rgba(232, 130, 93, 0.12); /* 主色浅色背景 */
--blue: #4A90D9;
--green: #5CB85C;
--orange: #E8825D;
--red: #D9534F;
--teal: #5BC0BE;

--bg-base: #F5F0EB;         /* 暖白底色 */
--bg-elevated: #FEFCFA;      /* 提升表面 */
--bg-glass: rgba(255, 252, 248, 0.55);    /* 玻璃效果 */
--bg-glass-thick: rgba(255, 252, 248, 0.72);
--bg-glass-thin: rgba(255, 252, 248, 0.35);
--glass-border: rgba(255, 255, 255, 0.45);
--glass-shadow: 0 2px 8px rgba(120, 80, 50, 0.04), 0 8px 32px rgba(120, 80, 50, 0.06);
--glass-shadow-lg: 0 4px 16px rgba(120, 80, 50, 0.06), 0 16px 48px rgba(120, 80, 50, 0.1);
```

### 圆角 Token

```css
--radius-sm: 10px;
--radius-md: 16px;
--radius-lg: 22px;
--radius-xl: 28px;
--radius-full: 9999px;
```

### 常用类

| 类名 | 用途 |
|------|------|
| `.glass-tile` | 玻璃态卡片 |
| `.btn` | 通用按钮 |
| `.sf-icon` | SVG 图标（`<svg class="sf-icon"><use href="#ic-xxx"></use></svg>`） |
| `.page` / `.page-hidden` | 页面显隐控制 |
| `.nav-page-link` | 导航链接按钮 |
| `.page-active` | 当前激活页面 |

---

## 构建与部署

### 前端构建

```bash
cd apps/frontend
npx vite build
# 输出到 dist/
```

**Vite 配置**（`vite.config.js`）：

- 入口：`index.html`
- 输出：`dist/assets/[name]-[hash][extname]`
- `publicDir` 与 `outDir` 重叠（`apps/frontend/`），需注意

### 后端编译

```bash
cd apps/go-server
go build -o personal-website .
```

### 启动

```bash
./start.sh   # macOS/Linux
start.bat    # Windows
```

Go 后端监听 `8000` 端口，同时提供前端静态文件和 API。

---

## 重要文件清单

### 前端

| 文件 | 行数 | 说明 |
|------|------|------|
| `index.html` | ~3336 | 主页面（HTML 模板 + 内联 CSS/JS） |
| `dist/index.html` | ~3337 | Vite 构建输出 |
| `dist/assets/bundle.js` | ~10598 | **主打包 JS**（所有业务逻辑） |
| `dist/assets/main-DT7GsgTc-apple.css` | — | **主样式**（~310KB） |
| `src/main.js` | — | Vite 入口（import 其他模块） |
| `css/pages.css` | — | 页面样式源码（含 CSS 变量定义） |
| `vite.config.js` | — | Vite 构建配置 |

### 后端

| 文件 | 行数 | 说明 |
|------|------|------|
| `main.go` | ~290 | 入口、路由 |
| `teach.go` | ~2538 | 教务爬虫核心 |
| `zectrix.go` | ~260 | Zectrix API 代理 |
| `blog.go` | ~754 | 博客 CRUD |
| `nas.go` | ~694 | NAS 文件管理 |
| `auth.go` | ~413 | JWT 认证 |
| `webvpn.go` | ~545 | WebVPN 认证代理 |

### 资源

| 文件 | 说明 |
|------|------|
| `lib/ddddocr/` | OCR ONNX 模型 |
| `instance/` | SQLite 数据库文件 |
| `nas_storage/` | NAS 用户上传文件 |
| `docs/PROJECT.md` | 本文档 |

---

## 已知问题

### 🔴 需真实后端（设计如此）

| 问题 | 说明 |
|------|------|
| `openBenchChart` 空实现 | 基准测试图表 — 数据为静态 Demo，点击只弹 Toast |
| `startProcessing` 空实现 | AI 后处理 — 需 AI 推理后端（本项目范围外） |

### 🟡 建议优化

| 问题 | 建议 |
|------|------|
| CSS ~310KB 无压缩 | 配置 CDN 压缩或进一步 tree-shaking |
| 废弃 JS 源文件散落 | 删除 `assets/blog.js`/`pages.js`/`main.js`/`motion.js`/`modern.js` |
| 废弃 webarchive 版本 | 删除 `assets/main-CYrBZde_.js`/`main-webarchive.js` |
| `motion.js` 代码在 bundle 内重复 | 构建流程问题，不影响功能 |

### 🟢 已修复

| 问题 | 状态 | 提交 |
|------|------|------|
| 校园墙搜索 UI 未实现 | ✅ 已实现 | 1e75402 |
| `sc-tab` 切换无响应 | ✅ 已修复 | 3e0e24d |
| Zectrix 筛选/新建无响应 | ✅ 已修复（重新设计布局） | 2026-04-18 |
| 移动端 nav 300ms 延迟 | ✅ 已修复 | b165cbf |
| 所有 stub 空函数 | ✅ 已实现 | 3e0e24d |
| 博客编辑器预览模式 | ✅ 已实现 | 更早 |

---

*最后更新：2026-04-18（Zectrix 页面重新设计为 master-detail 布局）*
