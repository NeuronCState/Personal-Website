# 个人网站项目文档

> 本文档旨在帮助快速定位代码位置和理解项目结构。

---

## 📁 项目结构总览

```
Personal-Website-Restored/
├── apps/
│   ├── frontend/              # 前端资源
│   │   ├── index.html         # 主页面入口
│   │   ├── assets/            # 静态资源（JS/CSS/图片）
│   │   │   ├── bundle.js      # ⭐ 主打包JS（含全部业务逻辑）
│   │   │   ├── main.js        # 未打包的独立模块
│   │   │   ├── pages.js       # 页面工具函数
│   │   │   ├── motion.js      # 页面切换动画
│   │   │   ├── main-*.css     # 主题样式
│   │   │   └── chunks/        # 代码分割块
│   │   ├── css/               # 样式文件
│   │   ├── js/                # 独立JS模块
│   │   ├── dist/              # Vite构建输出
│   │   └── src/               # 源码
│   │
│   └── go-server/             # Go后端服务
│       ├── main.go            # 入口、路由配置
│       ├── auth.go            # 认证相关 API
│       ├── blog.go            # 博客/API相关
│       ├── teach.go           # ⭐ 教务系统爬虫（最大文件）
│       ├── webvpn.go          # WebVPN 代理
│       ├── yooc.go            # 易班代理
│       ├── nas.go             # NAS 文件管理
│       ├── graphql.go         # GraphQL API
│       ├── database.go        # 数据库操作
│       ├── middleware.go      # 中间件
│       ├── monitor.go         # 系统监控
│       └── server             # ⭐ 编译好的可执行文件
│
├── docs/                      # 文档
│   └── PROJECT.md             # 本文档
│
├── lib/                       # 第三方库
│   └── rife_source/           # RIFE模型源码
│
├── assets/                    # 公共资源
│   └── fonts-noto-sans-sc.css
│
├── start.sh / start.bat       # 启动脚本
├── caddy-with-alidns          # Caddy服务器（已编译）
└── caddy.json                 # Caddy配置
```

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

#### 1. `bundle.js` - 主打包文件 (~4200行)

**重要函数清单：**

| 函数名 | 行号 | 功能 |
|--------|------|------|
| `switchPage(pageName)` | 696 | 切换页面（主入口） |
| `motionSwitchPage(pageName)` | motion.js:197 | 带动画的页面切换 |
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
| `blogEditorInsertLink()` | 4602 | 插入链接 |
| `blogEditorInsertImage()` | 4610 | 插入图片 |
| `blogEditorTextColor()` | 4894 | 文本颜色 |
| `blogEditorBgColor()` | 4906 | 背景颜色 |
| `submitBlogArticle()` | 4716 | 提交博客文章 |
| `switchBlogEditorMode(mode)` | 5089 | 切换编辑/预览模式 |

**教务相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `selectOperation(operation)` | 1063 | 选择教务操作类型 |
| `showTeachCategory(categoryId)` | 1043 | 显示教务分类 |
| `confirmDisconnect()` | 1367 | 断开教务连接 |
| `quickReconnect()` | 1252 | 快速重连 |

**易班相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `yibanStartProcess()` | 2612 | 开始易班自动任务 |
| `yibanToggleLog()` | 2375 | 切换日志面板 |
| `yibanClearLog()` | 2422 | 清空日志 |
| `yibanRecognizeCodes()` | 2446 | 识别验证码 |
| `yibanIframeZoom(delta)` | 2537 | 调整iframe缩放 |

**NAS相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `nasSwitch(view, btn)` | 3067 | NAS视图切换（personal/shared） |

**反馈相关：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `handleFeedbackClick()` | 5583 | 打开反馈弹窗 |
| `openFeedbackModal()` | 5593 | 打开反馈表单 |
| `closeFeedbackModal()` | 5626 | 关闭反馈表单 |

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

---

#### 2. `motion.js` - 页面切换动画

**核心函数：**
| 函数名 | 行号 | 功能 |
|--------|------|------|
| `motionSwitchPage(pageName)` | ~197 | **带动画的页面切换** |
| `morphBlobsForPage(pageName)` | ~29 | 背景blob变形 |
| `animatePageIn(page)` | ~81 | 页面进入动画 |
| `animatePageOut(page)` | ~168 | 页面退出动画 |
| `pauseBlobBreathing()` | ~34 | 暂停blob呼吸动画 |
| `resumeBlobBreathing()` | ~39 | 恢复blob呼吸动画 |

**状态变量：**
- `window._motionGetCurrentPage()` - 获取当前页名
- `window._motionSetCurrentPage(name)` - 设置当前页名
- `window._motionSetTransitioning(v)` - 设置是否正在切换

---

#### 3. `pages.js` - 页面工具

基本等同于 `bundle.js` 的一部分函数，主要用于独立页面调用。

---

### JS类 (Class)

#### `CampusWall` - 校园墙 (~3338行)
| 方法 | 行号 | 功能 |
|------|------|------|
| `constructor()` | ~3338 | 初始化 |
| `openPostModal(category)` | ~4500+ | 打开发布弹窗 |
| `closePostModal()` | ~4516+ | 关闭发布弹窗 |
| `refreshCategory(category)` | ~3531 | 刷新分类 |
| `loadMorePosts(category)` | ~3539 | 加载更多帖子 |
| `likePost(postId)` | ~3527 | 点赞 |
| `deletePost(postId)` | ~3539 | 删除帖子 |
| `submitComment(event, postId)` | ~3842 | 提交评论 |
| `showUserCard(userId, btn)` | ~3920 | 显示用户卡片 |

#### `Navigation` - 导航类 (~5775行)
导航栏相关功能。

#### `ContactForm` - 联系表单 (~5877行)
处理联系表单提交。

#### `ThemeToggle` - 主题切换 (~5958行)
深浅色主题切换逻辑。

---

### 移动端底部导航

**位置：** `.mobile-bottom-nav`
**按钮：** `.mobile-bottom-nav .nav-page-link[data-page="xxx"]`

**点击处理流程：**
1. 点击事件（capture phase）→ `_closeAllSubMenus()` → `switchPage()`
2. `switchPage()` → `motionSwitchPage()` (异步)
3. `motionSwitchPage`: `isTransitioning = true` → `morphBlobsForPage()` → `await animatePageOut()` → `nextPage.classList.add('active')` → `animatePageIn()`

**CSS文件：**
- `main-DT7GsgTc-apple.css` - Apple设备主题样式 (~297KB)

---

## 🔙 后端详解 (Go Server)

### 入口文件：`main.go` (~291行)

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

**核心文件：** `teach.go` (~2538行) - 包含所有教务爬虫逻辑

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
- `animatePageOut()` (~168行) - 页面退出动画
- `animatePageIn()` (~81行) - 页面进入动画

---

### 4. 添加新的博客编辑器命令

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

### 5. 修改主题/样式

**位置：** `apps/frontend/assets/main-DT7GsgTc-apple.css`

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

1. **bundle.js 是构建产物** - 直接修改会被重新构建覆盖，应从源码修改后重新构建
2. **teach.go 是核心** - 包含教务系统爬虫的完整逻辑，修改需谨慎
3. **移动端动画在 motion.js** - 页面切换动画逻辑独立在此文件中
4. **Session 过期时间** - 教务Session为2小时（`teach.go` 中的 `IsExpired()`）

---

*最后更新：2026-04-15*
