# `/apps/frontend/js` — JS 模块说明

> 这是网站前端的主要 JavaScript 逻辑目录。除了 `pages.js` 是核心入口外，其他文件按功能模块划分。

## 文件清单

| 文件 | 大小 | 说明 |
|------|------|------|
| `pages.js` | ~10KB | ⭐核心：页面路由、Toast、Auth 弹窗、Theme 切换、API_BASE |
| `weather.js` | ~3KB | 🌤️ 天气小组件：fetch + render + toggle |
| `news.js` | ~9KB | 📰 RSS 资讯聚合：订阅源管理 + 文章流 + 分页 |

## 详细说明

### `pages.js` — 核心模块

**职责：**
- 定义 `API_BASE`（自动检测 localhost / 生产环境）
- 导出 `showToast(msg, type)` 全局通知
- 导出 `getCurrentUser()` 从 localStorage 读取用户
- 管理登录注册弹窗 `openAuthModal()` / `closeAuthModal()`
- 执行 `handleLogin()` / `handleRegister()` 表单提交
- `switchPage(name)` 页面切换（GSAP 动画 + 即时 fallback）
- `toggleTheme()` / `toggleBgMusic()` 全局状态切换
- `_onPageSwitch(name)` 页面切换后钩子（供 GSAP/手势触发）
- 移动端 hamburger 菜单关闭逻辑

**关键全局函数（window.xxx）：**
```
window.switchPage
window.showToast
window.getCurrentUser
window.toggleTheme
window.toggleBgMusic
window.openAuthModal
window.closeAuthModal
window.handleLogin
window.handleRegister
window._onPageSwitch
```

**页面切换时自动触发的逻辑：**
- `cloud` → `nasLoadFiles()`
- `monitor` → `_monitorStart()` / `_monitorStop()`
- `yiban` → iframe src 懒加载
- `wall` → 显示 FAB +号按钮
- `news` → `newsOnPageShow()`

---

### `weather.js` — 天气小组件

**职责：**
- 调用后端 `GET /api/weather?city=xxx`（wttr.in 数据）
- 渲染温度 + 天气图标 + 详情（湿度/风速/气压/UV）
- 可折叠面板，点击顶部按钮展开/收起
- localStorage 记忆用户偏好城市（10 分钟缓存）

**导出函数：**
```
fetchWeather(city)         — 获取并渲染天气数据
renderWeather(data)       — 将 API 数据写入 DOM
toggleWeatherWidget()     — 切换面板显示
closeWeatherPanel()       — 关闭面板
```

**DOM 元素依赖：**
- `#weather-widget` — 整体容器
- `#weather-toggle-btn` — 顶部按钮
- `#weather-panel` — 展开面板
- `#weather-icon-text` / `#weather-temp-text` — 顶部温度图标
- `#weather-city-text` — 城市名
- `#weather-main-icon/temp/desc` — 展开面板主体
- `#weather-humidity/wind/pressure/uv` — 详情项
- `#weather-city-input` — 城市输入框

---

### `news.js` — RSS 订阅聚合器

**职责：**
- 管理订阅源列表（添加 / 删除 / 刷新）
- 获取并展示聚合文章流（分页）
- 标记已读 / 全部已读
- 调用后端：
  - `GET /api/rss/sources`
  - `POST /api/rss/sources`
  - `DELETE /api/rss/sources/{id}`
  - `GET /api/rss/feed?page=&page_size=&unread=`
  - `POST /api/rss/read`（标记已读）
  - `POST /api/rss/refresh`

**导出函数：**
```
newsOnPageShow()         — 页面显示时加载数据
newsLoadSources()        — 获取订阅源列表
newsRenderSources()      — 渲染订阅源列表 UI
newsShowAddSource()      — 显示添加订阅源弹窗
closeNewsAddSourceModal()— 关闭弹窗
newsAddSource()          — 添加新订阅源
newsDeleteSource(id)     — 删除订阅源
newsRefreshSource(id)    — 刷新单个订阅源
newsRefreshAll()         — 刷新全部订阅源
newsMarkAllRead()        — 标记全部已读
newsLoadFeed()           — 获取文章流
newsRenderFeed(items)    — 渲染文章列表
newsToggleRead(id, read) — 切换单篇已读状态
newsPrevPage() / newsNextPage() — 分页
newsRenderPagination()   — 更新分页 UI
```

**工具函数（内部）：**
```
escHtml(str)     — HTML 转义防注入
truncate(str, n) — 截断字符串
formatDate(str)  — 格式化日期为中文格式
```

**DOM 元素依赖：**
- `#news-add-btn` — 添加订阅源按钮（需登录）
- `#news-refresh-btn` — 刷新按钮
- `#news-markread-btn` — 全部已读按钮
- `#news-sources-list` — 订阅源列表
- `#news-add-source-modal` — 添加弹窗
- `#news-show-unread` — 只看未读复选框
- `#news-feed-list` — 文章流列表
- `#news-page-info` — 分页信息
- `#news-prev-btn` / `#news-next-btn` — 翻页按钮
