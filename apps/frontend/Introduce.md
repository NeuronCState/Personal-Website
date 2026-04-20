# `/apps/frontend` — 前端整体结构

> 这是网站的"前端"部分，负责所有用户界面。采用 **Vite 5 + 原生 JavaScript** 构建，路由通过 hash `#page` 实现多页面单页应用（SPA）。

## 📁 目录结构

```
apps/frontend/
├── index.html          # 主 HTML（SPA 入口，所有页面的 DOM 容器）
├── index.js            # （若存在）备用入口
├── package.json        # npm 依赖定义
├── vite.config.js      # Vite 构建配置
├── dist/               # 构建产物目录（npx vite build 输出）
├── src/                # 源码入口（Vite 编译起点）
│   ├── main.js         # 应用入口
│   └── globals-fix.js  # 全局兼容性修复
├── js/                 # 主要 JavaScript 逻辑
│   ├── pages.js        # ⭐ 核心：页面路由切换 / Toast / Auth UI
│   ├── weather.js      # 天气小组件（wttr.in 集成）
│   └── news.js         # 资讯/RSS 订阅聚合器
├── assets/             # 静态资源 + 构建后的 CSS/JS bundle
│   ├── main-*.css      # 构建后的主样式文件（由 Vite 从 index.html 生成）
│   ├── bundle.js       # 构建后的 vendor chunk
│   ├── gsap.min.js     # GSAP 动画库
│   └── avatar-*.avif   # 用户头像
└── chunks/             # Vite 代码分割产物（modulepreload / 动态 chunks）
```

## 📄 页面说明

所有页面都写在 `index.html` 的 `<div class="pages-container">` 内部，通过 `switchPage('pageName')` 控制显示/隐藏。

| data-page 属性 | 页面 ID | 说明 |
|---|---|---|
| `blog` | `#blog-page` | Blog 文章列表（默认首页） |
| `wall` | `#wall-page` | 校园墙（匿名动态） |
| `teach` | `#teach-page` | 教务系统（集成 iframe） |
| `schedule` | `#schedule-page` | 日程管理 |
| `yiban` | `#yiban-page` | 易班（iframe 懒加载） |
| `cloud` | `#cloud-page` | NAS 文件管理 |
| `postprocess` | `#postprocess-page` | 图片/视频后处理（Beta） |
| `monitor` | `#monitor-page` | 系统监控 |
| `zectrix` | `#zectrix-page` | Zectrix 游戏 |
| `news` | `#news-page` | 📰 RSS 资讯聚合 |
| `about` | `#about-page` | 关于我 |

## 🔌 JS 模块说明

### `js/pages.js`（核心）
- `switchPage(name)` — 页面切换，GSAP 动画 + 即时 fallback
- `showToast(msg, type)` — 全局通知
- `getCurrentUser()` — 从 localStorage 获取当前登录用户
- `toggleTheme()` — 深/浅主题切换
- `toggleBgMusic()` — 背景音乐开关
- `openAuthModal(type)` / `closeAuthModal()` — 登录注册弹窗
- `handleLogin()` / `handleRegister()` — 登录注册逻辑
- `_onPageSwitch(name)` — 页面切换后钩子（供 GSAP/手势调用）

### `js/weather.js`
- `fetchWeather(city)` — 调用 `/api/weather` 获取天气
- `renderWeather(data)` — 渲染天气到小组件
- `toggleWeatherWidget()` — 展开/收起天气面板
- 缓存 10 分钟，避免频繁请求

### `js/news.js`
- `newsOnPageShow()` — 进入资讯页时加载数据
- `newsLoadSources()` / `newsRenderSources()` — 订阅源管理
- `newsLoadFeed()` / `newsRenderFeed()` — 文章流
- `newsAddSource()` / `newsDeleteSource()` — 增删订阅源
- `newsMarkAllRead()` / `newsToggleRead()` — 已读状态
- `newsPrevPage()` / `newsNextPage()` — 分页

## 🌐 API 集成

- API Base 地址在 `pages.js` 顶部自动判断：
  - `localhost` / `127.0.0.1` → `http://localhost:8000`
  - 其他情况 → 相对路径 `/`（由 Go 服务或 nginx 代理）
- 所有接口均返回 JSON，使用 `fetch` + async/await
- 错误处理：显示 Toast 通知降级

## 🎨 样式

- 主样式：`assets/main-*.css`（Vite 构建后生成，名字带 hash）
- GSAP 动画：`assets/gsap.min.js`
- 自定义字体/图标在 `index.html` `<head>` 中引入
- 响应式：移动端 hamburger 菜单 + 底部导航栏

## ⚙️ 构建流程

```bash
cd apps/frontend
npm install           # 安装 vite, vite-plugin-compression 等
npx vite build       # 输出到 dist/
```

Vite 配置 (`vite.config.js`)：
- 输入：`index.html`（作为 HTML 模板）
- 输出：`dist/` 目录
- CSS 代码分割（`cssCodeSplit: true`）
- Gzip / Brotli 压缩（`vite-plugin-compression`）
- 开发代理：`/api` → `http://localhost:8000`
