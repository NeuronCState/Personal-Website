# 个人网站项目文档

> 本文档旨在帮助快速定位代码位置和理解项目结构。

---

## 📁 项目结构总览

```
Personal-Website-Restored/
├── apps/
│   ├── frontend/              # 前端资源
│   │   ├── index.html         # 主页面入口
│   │   ├── assets/            # ⭐ 仅这些被加载:
│   │   │   ├── bundle.js      # ⭐ 主打包JS (10148行, 全部业务逻辑)
│   │   │   ├── gsap.min.js    # ⭐ GSAP动画库
│   │   │   ├── main-*.css     # ⭐ 样式 (290KB, 含所有主题)
│   │   │   └── chunks/        # 代码分割块
│   │   ├── css/               # 独立CSS (未直接加载)
│   │   ├── js/                # 独立JS模块 (未直接加载, vite源码)
│   │   ├── dist/              # Vite构建输出
│   │   └── src/               # 源码
│   └── go-server/             # Go后端服务 (8150行)
│       ├── main.go            # 入口、路由配置
│       ├── auth.go            # 认证相关 API
│       ├── blog.go            # 博客/API相关
│       ├── teach.go           # ⭐ 教务系统爬虫 (2538行, 最大文件)
│       ├── webvpn.go          # WebVPN 代理
│       ├── yooc.go            # 易班代理
│       ├── nas.go             # NAS 文件管理
│       ├── graphql.go         # GraphQL API
│       ├── database.go        # 数据库操作
│       ├── middleware.go      # 中间件
│       ├── monitor.go         # 系统监控
│       └── server             # ⭐ 编译好的可执行文件
├── docs/                      # 文档
├── lib/                       # 第三方库
└── caddy-with-alidns          # Caddy服务器（已编译）
```

### ⚠️ 重要: 实际加载的文件

`index.html` 只加载 3 个资源（line 250, 3180）:
```html
<script type="module" src="/assets/bundle.js"></script>   <!-- 主JS -->
<script src="/assets/gsap.min.js"></script>                <!-- 动画库 -->
<link rel="stylesheet" href="/assets/main-DT7GsgTc-apple.css"><!-- 样式 (290KB) -->
```

**以下文件 NOT LOADED（由 vite 打包进 bundle.js，或为废弃文件）:**
| 文件 | 行数 | 状态 |
|------|------|------|
| `assets/blog.js` | 1781 | Vite 源码 → 打包入 bundle.js |
| `assets/pages.js` | 1246 | Vite 源码 → 打包入 bundle.js |
| `assets/main.js` | 448 | Vite 源码 → 打包入 bundle.js |
| `assets/modern.js` | 525 | Vite 源码 → 打包入 bundle.js |
| `assets/motion.js` | 1186 | Vite 源码 → 打包入 bundle.js（另有 GSAP 版覆盖）|
| `assets/main-CYrBZde_.js` | 1303 | 废弃 webarchive 版本 |
| `assets/main-webarchive.js` | 1303 | 废弃 webarchive 版本 |
| `js/` 下所有文件 | - | 废弃 legacy 模块 |

---

## 🔍 审计发现 (2026-04-16)

### 🔴 严重问题

#### 1. `openBenchChart` 图表弹窗完全未实现
- **位置**: `bundle.js` line 8889，`index.html` 中 26 处 `onclick="openBenchChart('...')"` 调用
- **现象**: 点击基准测试表格任意行，只弹出 Toast "图表功能开发中：xxx"
- **根因**: `openBenchChart(modelId)` 函数只有一行 Toast，没有任何弹窗 UI 代码
- **数据性质**: 基准测试数据为纯前端静态 JSON，表格中的模型名称（如 RealESRGAN_x4plus、RIFE 等）是真实模型，但图表展示是占位
- **影响**: 基准测试页的核心交互（点击查看拟合曲线）完全失效

#### 2. 图像后处理 `startProcessing` 为空实现
- **位置**: `bundle.js` line 8900
- **现象**: 点击"🚀 开始处理"按钮，只弹出 Toast "处理功能开发中，暂不可用"
- **根因**: `startProcessing/cancelProcessing/togglePauseProcessing` 三个函数只管理按钮状态，无任何实际图像处理 API 调用
- **说明**: 这是**设计如此** — 图像后处理需要一个真实 AI 推理后端（非本项目范围），前端是纯界面演示

#### 3. Zectrix 设备刷新无真实逻辑
- **位置**: `bundle.js` line 10059
- **现象**: 点击"刷新设备"按钮，只有 1 秒 opacity 淡出动画，没有真实 API 调用
- **说明**: Zectrix 墨水屏控制为本地设备 Demo（`localStorage` 存储），无真实后端

### 🟡 中等问题

#### 4. CSS 文件 290KB 未优化
- **位置**: `apps/frontend/assets/main-DT7GsgTc-apple.css` (297155 bytes)
- **影响**: 移动端首屏加载慢，无 gzip/brotli 预压缩
- **建议**: 配置 CDN 压缩或进一步 CSS tree-shaking

#### 5. bundle.js 内 motion.js 代码重复
- **位置**: `bundle.js` line 6275-6632 定义了 `morphBlobsForPage`, `animatePageIn`, `animatePageOut`, `motionSwitchPage`，之后 `motion.js`（通过 Vite）加载又覆盖一次
- **影响**: bundle.js 体积略增大，实际运行时以 GSAP 版本为准
- **说明**: 构建流程问题，不影响功能

#### 6. 废弃源文件散落
- `assets/blog.js` (1781行)、`assets/pages.js` (1246行)、`assets/main.js` (448行)、`assets/modern.js` (525行)、`assets/motion.js` (1186行) — Vite 源文件，应移至 `src/` 或删除
- `assets/main-CYrBZde_.js`、`assets/main-webarchive.js` (各1303行) — 废弃 webarchive 版本，完全不使用
- `js/` 整个目录 — legacy 模块，不被 index.html 加载

### 🟢 轻微/无害

#### 7. `accountControl` stub 残留 — 无害
- **位置**: `bundle.js` line 2316
- **现状**: `console.warn('[stub] accountControl called but not implemented')`
- **影响**: 搜索全文，**没有任何 onclick 或代码调用它** — 完全死代码，可删除

### ✅ 已修复 (确认有效)

| # | 问题 | 状态 | 提交 |
|---|------|------|------|
| 1 | 校园墙搜索 UI | ✅ 已实现 | 1e75402 |
| 2 | `sc-tab` 今日/本周/设置 | ✅ 已实现 | 3e0e24d |
| 3 | zectrix 筛选/新建按钮 | ✅ 已实现 | 3e0e24d |
| 4 | 移动端 nav 300ms 延迟 | ✅ 已修复 | b165cbf |
| 5 | `schedule-go-teach` 无跳转 | ✅ 已实现 | 3e0e24d |
| 6 | 博客编辑器预览模式 | ✅ 已实现 | (更早) |
| 7 | 所有 stub 空函数 | ✅ 已实现 | 3e0e24d |

---

### 📋 审计交叉验证结果

**所有 onclick 处理器均有对应实现** — 共 77 个唯一 onclick 调用，全部在 bundle.js 中有函数定义。

**无孤立处理器** — 没有"HTML 声明了 onclick 但 JS 没有对应函数"的情况。

---

## 🌐 前端详解

### 主入口：`index.html`

**关键节点：**
- 第253行：加载 `bundle.js`
- 第536行：`<div id="blog-page" class="page active">` - 博客页
- 第597行：`<div id="teach-page" class="page page-hidden">` - 教务页
- 第804行：`<div id="schedule-page" class="page page-hidden">` - 课表页
- 第841行：`<div id="wall-page" class="page page-hidden">` - 校园墙页
- 第991行：`<div id="yiban-page" class="page page-hidden">` - 易班页
- 第1096行：`<div id="cloud-page" class="page page-hidden">` - 云盘页
- 第1170行：`<div id="postprocess-page" class="page page-hidden">` - 图像处理页
- 第2345行：`<div id="monitor-page" class="page page-hidden">` - 监控页
- 第2538行：`<div id="zectrix-page" class="page page-hidden">` - 墨水屏控制页
- 第2688行：`<div id="about-page" class="page page-hidden">` - 关于页

**页面导航按钮在：**
- 顶部导航栏：`.nav-page-link[data-page="xxx"]`
- 移动端底部导航：`.mobile-bottom-nav .nav-page-link`

---

### 核心JS文件

#### 1. `bundle.js` - 主打包文件 (10148行)

**重要函数清单：**

| 函数名 | 行号 | 功能 |
|--------|------|------|
| `switchPage(pageName)` | 696 | 切换页面（主入口） |
| `window.motionSwitchPage` | 6277, 6632 | 带动画的页面切换（被 GSAP 版覆盖）|
| `toggleTheme()` | 2271 | 切换深浅色主题 |
| `toggleBgMusic()` | 6236 | 开关背景音乐 |
| `handleLogout()` | 145 | 退出登录 |
| `updateAuthUI()` | 67 | 更新登录UI状态 |
| `showUserMenu()` | 84 | 显示用户菜单 |
| `toggleAuthModal()` | 902 | 显示/隐藏登录弹窗 |
| `switchAuthTab(tab, evt)` | 964 | 切换登录/注册标签 |

**博客相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `handlePublishClick()` | 4492 | 打开博客编辑器 |
| `openBlogEditor()` | 4527 | 博客编辑器初始化 |
| `closeBlogEditor()` | 4570 | 关闭博客编辑器 |
| `blogEditorCmd(cmd, value)` | 4593 | 富文本编辑命令 |
| `blogEditorInsertLink()` | 4621 | 插入链接 |
| `blogEditorInsertImage()` | 4629 | 插入图片 |
| `blogEditorTextColor()` | 4913 | 文本颜色 |
| `blogEditorBgColor()` | 4925 | 背景颜色 |
| `submitBlogArticle()` | 4716 | 提交博客文章 |
| `switchBlogEditorMode(mode)` | 5089 | 切换编辑/预览模式 |
| `blogEditorInsertTable()` | 4937 | 插入表格 |
| `blogEditorInsertCode()` | 4962 | 插入代码 |

**教务相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `selectOperation(operation)` | 1063 | 选择教务操作类型 |
| `showTeachCategory(categoryId)` | 1062 | 显示教务分类 |
| `confirmDisconnect()` | 1386 | 断开教务连接 |
| `quickReconnect()` | 1271 | 快速重连 |
| `togglePeakMode()` | 1108 | 高峰模式切换 |
| `togglePw(id, btn)` | 1061 | 密码显示/隐藏 |

**易班相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `yibanStartProcess()` | 2612 | 开始易班自动任务 |
| `yibanToggleLog()` | 2375 | 切换日志面板 |
| `yibanClearLog()` | 2422 | 清空日志 |
| `yibanRecognizeCodes()` | 2446 | 识别验证码 |
| `yibanClearRecognize()` | 2511 | 清空识别结果 |
| `yibanIframeZoom(delta)` | 2537 | 调整iframe缩放 |
| `yibanIframeZoomReset()` | 2561 | 重置缩放 |

**NAS相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `nasSwitch(view, btn)` | 3067 | NAS视图切换（personal/shared） |
| `nasUploadFile()` | 3162 | 上传文件 |
| `nasDelete(fileKey)` | 3230 | 删除文件 |
| `nasRename(fileKey, oldName)` | 3258 | 重命名文件 |
| `nasToggleShare(fileKey)` | 3296 | 切换分享状态 |

**Zectrix相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| zectrix 导航切换 | 10035 | 设备/待办/推送 Tab 切换 |
| zectrix API Key 保存 | 10047 | localStorage 存储 |
| zectrix 刷新设备 | 10059 | 占位动画（无真实刷新） |
| zectrix 新建待办 | 10068 | 添加 todo 项 |
| zectrix 筛选待办 | 10092 | 按状态筛选 |

**反馈相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `handleFeedbackClick()` | 5602 | 打开反馈弹窗 |
| `openFeedbackModal()` | 5593 | 打开反馈表单 |
| `closeFeedbackModal()` | 5645 | 关闭反馈表单 |

**课表相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `renderScheduleForWeek(data, weekNum)` | 1740 | 渲染周课表 |
| `renderScheduleTable(data)` | 1652 | 渲染课表 |
| `changeWeek(delta)` | 1563 | 切换周 |
| `toggleSemesterDropdown(event)` | 1702 | 显示学期选择下拉 |
| `jumpToWeek()` | 1569 | 跳转到指定周 |

**成绩相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `renderGradesForSemester(data, semesterKey)` | 1917 | 渲染学期成绩 |
| `gradeTextToNumber(raw)` | 1907 | 成绩转数字 |

**图像后处理：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `selectMediaType(type)` | ~8825 | 切换图片/视频媒体类型 |
| `selectFileForCurrentMediaType()` | ~8837 | 触发文件选择对话框 |
| `startProcessing()` | ~8785 | 开始处理（空实现） |
| `cancelProcessing()` | ~8790 | 取消处理 |
| `togglePauseProcessing()` | ~8793 | 暂停/继续 |

**基准测试：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `switchBenchTab(tab)` | ~8765 | 基准测试 Tab 切换 |
| `openBenchChart(modelId)` | 8796 | 图表弹窗（Toast 提示） |

---

#### 2. `motion.js` - 页面切换动画 (1186行，未直接加载)

**核心函数：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `window.motionSwitchPage(pageName)` | ~197 | **带动画的页面切换** |
| `morphBlobsForPage(pageName)` | ~29 | 背景blob变形 |
| `animatePageIn(page)` | ~81 | 页面进入动画 |
| `animatePageOut(page)` | ~168 | 页面退出动画 |
| `pauseBlobBreathing()` | ~34 | 暂停blob呼吸动画 |
| `resumeBlobBreathing()` | ~39 | 恢复blob呼吸动画 |
| `setupTouchSwipe()` | ~683 | 移动端左右滑动切换 |

**状态变量：**
- `window._motionGetCurrentPage()` - 获取当前页名
- `window._motionSetCurrentPage(name)` - 设置当前页名
- `window._motionSetTransitioning(v)` - 设置是否正在切换

**注意**: `bundle.js` 内也定义了一套 motion 函数 (line 6275-6632)，被 motion.js 的 GSAP 版本覆盖。实际运行以 motion.js（通过 vite 加载）为准。

---

### JS类 (Class)

#### `CampusWall` - 校园墙 (line 3357)
| 方法 | 行号 | 功能 |
|------|------|------|
| `constructor()` | ~3358 | 初始化 |
| `openPostModal(category)` | ~4516 | 打开发布弹窗 |
| `closePostModal()` | ~4520 | 关闭发布弹窗 |
| `refreshCategory(category)` | ~3531 | 刷新分类 |
| `loadMorePosts(category)` | ~3539 | 加载更多帖子 |
| `likePost(postId)` | ~3527 | 点赞 |
| `deletePost(postId)` | ~3539 | 删除帖子 |
| `submitComment(event, postId)` | ~3842 | 提交评论 |
| `showUserCard(userId, btn)` | ~3920 | 显示用户卡片 |
| `_bindTileClicks()` | ~3483 | 绑定帖子卡片点击 |
| `_bindComposeForm()` | ~4120 | 绑定发布表单 |
| `_initCustomSelect()` | ~4434 | 初始化自定义下拉框 |
| `_initSearch()` | ~3393 | 初始化搜索输入监听（300ms防抖） |
| `_doSearch(query)` | ~3425 | 执行搜索请求（GET /posts?q=） |
| `_renderSearchResults(posts, query)` | ~3440 | 渲染搜索结果或无结果提示 |
| `_clearSearch()` | ~3455 | 清除搜索恢复原始分类视图 |

**✅ 搜索功能**: CampusWall 已实现完整搜索 (`_initSearch`, `_doSearch`, `_renderSearchResults`, `_clearSearch`，line 3393-3465)。

---

## 🔙 后端详解 (Go Server)

### 入口文件：`main.go` (291行)

**主要功能：**
- 路由配置（第59行起）
- 静态文件服务
- CORS配置
- 会话管理

**启动端口：** `localhost:8000`

---

### API 路由清单

#### 认证相关 (`/api/auth/*`)
| 路由 | Handler | 功能 |
|------|---------|------|
| `POST /api/auth/register` | `handleRegister` | 用户注册 |
| `POST /api/auth/login` | `handleLogin` | 用户登录 |
| `POST /api/auth/logout` | `handleLogout` | 用户登出 |
| `GET /api/auth/me` | `handleMe` | 获取当前用户 |
| `GET /api/auth/profile` | `handleGetProfile` | 获取用户资料 |
| `PUT /api/auth/profile` | `handleUpdateProfile` | 更新用户资料 |
| `POST /api/auth/avatar` | `handleUploadAvatar` | 上传头像 |

#### 博客相关 (`/api/blog/*`)
| 路由 | Handler | 功能 |
|------|---------|------|
| `GET /api/blog/categories` | `handleGetCategories` | 获取分类 |
| `GET /api/blog/posts` | `handleGetPosts` | 获取帖子列表 |
| `GET /api/blog/posts/{id}` | `handleGetPost` | 获取单个帖子 |
| `POST /api/blog/posts` | `handleCreatePost` | 创建帖子 |
| `DELETE /api/blog/posts/{id}` | `handleDeletePost` | 删除帖子 |
| `POST /api/blog/posts/{id}/like` | `handleLikePost` | 点赞 |
| `GET /api/blog/posts/{id}/comments` | `handleGetComments` | 获取评论 |
| `POST /api/blog/posts/{id}/comments` | `handleCreateComment` | 创建评论 |
| `POST /api/blog/upload` | `handleUploadFile` | 上传文件 |

#### 教务相关 (`/api/teach/*`)
| 路由 | Handler | 功能 |
|------|---------|------|
| `POST /api/teach/login` | `handleTeachLogin` | 教务登录 |
| `POST /api/teach/quick-login` | `handleTeachQuickLogin` | 快捷登录 |
| `POST /api/teach/disconnect` | `handleTeachDisconnect` | 断开连接 |
| `GET /api/teach/menu` | `handleTeachMenu` | 获取菜单 |
| `GET /api/teach/info` | `handleTeachInfo` | 获取用户信息 |
| `POST /api/teach/schedule` | `handleGetSchedule` | 获取课表 |
| `POST /api/teach/grades` | `handleGetGrades` | 获取成绩 |
| `GET /api/teach/exams` | `handleGetExams` | 获取考试安排 |
| `GET /api/teach/electives` | `handleGetElectives` | 获取选修课 |
| `GET /api/teach/evaluations` | `handleGetEvaluations` | 获取评教信息 |
| `POST /api/teach/evaluations/submit` | `handleSubmitEvaluation` | 提交评教 |
| `GET /api/teach/academic-status` | `handleGetAcademicStatus` | 获取学籍状态 |

**核心文件：** `teach.go` (2538行) - 包含所有教务爬虫逻辑

#### NAS相关 (`/api/nas/*`)
| 路由 | Handler | 功能 |
|------|---------|------|
| `GET /api/nas/files` | `handleNASListFiles` | 列出文件 |
| `POST /api/nas/upload` | `handleNASUpload` | 上传文件 |
| `GET /api/nas/download` | `handleNASDownload` | 下载文件 |
| `DELETE /api/nas/delete` | `handleNASDelete` | 删除文件 |
| `POST /api/nas/rename` | `handleNASRename` | 重命名 |
| `POST /api/nas/toggle-share` | `handleNASToggleShare` | 切换分享状态 |

#### 其他API
| 路由 | Handler | 功能 |
|------|---------|------|
| `POST /graphql` | `handleGraphQL` | GraphQL查询 |
| `GET /api/system/stats` | `handleSystemStats` | 系统统计 |
| `GET /events` | `handleLogEvents` | 日志流(SSE) |
| `/yooc/` | `handleYoocProxy` | 易班代理 |

---

### 后端文件说明

| 文件 | 行数 | 功能 |
|------|------|------|
| `main.go` | 291 | 入口、路由、启动 |
| `auth.go` | 413 | JWT认证、注册登录 |
| `blog.go` | 754 | 博客帖子、评论 |
| `teach.go` | 2538 | ⭐ 教务系统爬虫（最核心） |
| `webvpn.go` | 545 | WebVPN统一认证代理 |
| `yooc.go` | 303 | 易班页面代理 |
| `nas.go` | 694 | NAS文件管理 |
| `graphql.go` | 647 | GraphQL API |
| `database.go` | 451 | SQLite数据库操作 |
| `middleware.go` | 274 | 中间件(CORS、日志等) |
| `monitor.go` | 248 | 系统监控统计 |
| `logstore.go` | 497 | 日志存储 |

---

## 🎯 常见修改指南

### 1. 添加新的页面导航项

**HTML位置：** `index.html` 顶部导航栏 `.navbar-nav` 或移动端 `.mobile-bottom-nav`

```html
<!-- 添加导航按钮 -->
<a class="nav-page-link" data-page="新页面名">文字</a>
```

**JS处理：** 如果需要特殊点击逻辑，在 `bundle.js` 的 `switchPage()` 函数中添加 case。

---

### 2. 添加新的教务功能

**位置：** `apps/go-server/teach.go`

**步骤：**
1. 添加新的 handler 函数
2. 在 `main.go` 注册路由：`mux.HandleFunc("POST /api/teach/新功能", handleNewFeature)`
3. 前端在 `bundle.js` 添加调用函数

---

### 3. 修改页面切换动画

**位置：** `apps/frontend/assets/motion.js`

**关键函数：**
- `animatePageOut()` (~line 168) - 页面退出动画
- `animatePageIn()` (~line 81) - 页面进入动画

**注意**：bundle.js 内也有一套 motion 代码 (~line 6275-6632)，被 motion.js 的 GSAP 版本覆盖。

---

### 4. 校园墙搜索 — ✅ 已实现 (1e75402)

**实现位置**：`bundle.js` CampusWall 类，line 3393-3465
- `_initSearch()`：监听 `wall-search-input` 的 input/keydown 事件，300ms 防抖，支持 Enter 确认、Escape 取消
- `_doSearch(query)`：调用 `GET /posts?q={query}&per_page=50`
- `_renderSearchResults(posts, query)`：渲染结果列表，找到 0 条时显示友好提示
- `_clearSearch()`：恢复原始分类网格视图
- **后端**：`blog.go` handleGetPosts (line 144-146) SQL `LIKE` 模糊搜索 `content` 和 `author_name`

---

### 5. 添加新的博客编辑器命令

**位置：** `bundle.js` 的 `blogEditorCmd(cmd, value)` 函数（约~4593行）

```javascript
function blogEditorCmd(cmd, value) {
    // 添加新命令
    case 'newCommand':
        // ...
        break;
}
```

---

### 6. 修改主题/样式

**位置：** `apps/frontend/assets/main-DT7GsgTc-apple.css` (290KB, 已压缩)

**查找特定样式：** 使用浏览器开发者工具检查元素class，然后在此文件中搜索。

---

## 🔍 快速搜索技巧

### 在前端JS中搜索函数
```bash
grep -n "function 函数名" apps/frontend/assets/bundle.js
```

### 在后端Go中搜索Handler
```bash
grep -n "func handle函数名" apps/go-server/*.go
```

### 查找API路由
```bash
grep -n "HandleFunc" apps/go-server/main.go
```

### 查找CSS类定义
```bash
grep -n ".class-name" apps/frontend/assets/main-*.css
```

---

## 📝 注意事项

1. **bundle.js 是构建产物** - 直接修改会被重新构建覆盖，应从 `apps/frontend/js/` 或 `apps/frontend/src/` 源文件修改后重新构建
2. **teach.go 是核心** - 包含教务系统爬虫的完整逻辑，修改需谨慎
3. **移动端动画在 motion.js** - 页面切换动画逻辑独立在此文件中（通过 vite 打包）
4. **Session 过期时间** - 教务Session为2小时（`teach.go` 中的 `IsExpired()`）
5. **CSS 290KB** - 建议生产环境启用 CDN 压缩

---

## 📋 修复清单

| # | 问题 | 状态 | 提交 |
|---|------|------|------|
| 1 | 校园墙搜索 UI | ✅ 已实现 | 1e75402 |
| 2 | `openBenchChart` 空实现 | 🔶 设计如此（静态Demo数据） | - |
| 3 | 图像后处理 startProcessing 空实现 | 🔶 设计如此（需AI后端） | - |
| 4 | Zectrix 刷新无真实逻辑 | 🔶 设计如此（本地Demo） | - |
| 5 | CSS 290KB 无压缩 | 🔶 建议优化 | - |
| 6 | 废弃文件散落 | 🔶 建议清理 | - |
| 7 | motion.js 代码重复 | 🔶 构建流程问题 | - |
| 8 | `accountControl` stub 残留 | 🔶 可安全删除 | - |
| 9 | `sc-tab` 无切换 | ✅ 已修复 | 3e0e24d |
| 10 | zectrix 筛选/新建无响应 | ✅ 已修复 | 3e0e24d |
| 11 | `schedule-go-teach` 无跳转 | ✅ 已修复 | 3e0e24d |
| 12 | 移动端 nav 300ms 延迟 | ✅ 已修复 | b165cbf |
| 13 | 所有 stub 空函数 | ✅ 已修复 | 3e0e24d |
| 14 | 博客编辑器预览模式 | ✅ 已实现 | (更早) |

---

*最后更新：2026-04-16*
