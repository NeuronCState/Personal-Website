# 更新日志

## 2026-04-16

### 🐛 问题修复

#### 1. zectrix-filter-btn 筛选按钮无响应
- **问题**：`zectrix-filter-btn`（全部/待完成/已完成）点击无任何反应
- **原因**：HTML 按钮有 `onclick` 但 bundle.js 中无对应事件处理
- **修复**：在 bundle.js 添加筛选逻辑
  ```javascript
  // 根据 data-filter 属性切换待办项显示状态
  document.querySelectorAll('.zectrix-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
          const filter = btn.dataset.filter;
          // 切换 active 样式并过滤显示
      });
  });
  ```
- **文件**：`apps/frontend/assets/bundle.js`

#### 2. zectrix-todo-add 新建按钮无法点击
- **问题**：点击"+"新建按钮无反应
- **原因**：HTML 中 `#zectrix-todo-form-container` 为空，缺少 `#zectrix-todo-input` 输入框
- **修复**：
  - 在 HTML 中添加缺失的 input 元素
  - 添加对应 CSS 样式
  ```html
  <input type="text" id="zectrix-todo-input" class="zectrix-todo-input" placeholder="输入新待办…" autocomplete="off">
  ```
- **文件**：`apps/frontend/index.html`

#### 3. schedule-go-teach 按钮无跳转
- **问题**：点击"前往教务页"按钮无反应
- **修复**：添加 `onclick="switchPage('teach')"`
- **文件**：`apps/frontend/index.html`

#### 4. sc-tab 标签页（今日/本周/设置）无切换功能
- **问题**：课表页的 sc-tab 按钮点击无响应
- **原因**：完全没有 JS 处理逻辑
- **修复**：实现完整的 Tab 切换逻辑
  ```javascript
  scTabs.addEventListener('click', (e) => {
      const tab = e.target.closest('.sc-tab');
      if (!tab) return;
      const tabName = tab.dataset.scTab;
      // 切换 active 样式
      // 根据 tab 显示 today/week/settings 对应内容
  });
  ```
- **文件**：`apps/frontend/assets/bundle.js`

### ✨ 功能实现（Stub → 正式实现）

以下函数从 `console.warn('[stub]')` 空实现改为正式实现：

| 函数 | 位置 | 功能 |
|------|------|------|
| `switchBenchTab(tab)` | bundle.js | 基准测试 Tab 切换（超分辨率/帧插值/光流/人脸/抠图） |
| `openBenchChart(modelId)` | bundle.js | 打开基准测试图表弹窗（显示 Toast 提示） |
| `startProcessing()` | bundle.js | 开始处理任务（更新按钮状态） |
| `cancelProcessing()` | bundle.js | 取消处理任务 |
| `togglePauseProcessing()` | bundle.js | 暂停/继续切换 |
| `closeTaskHistoryModal()` | bundle.js | 关闭任务历史弹窗 |
| `closeAndroidDownloadModal()` | bundle.js | 关闭 Android 下载提示弹窗 |
| `closeWelcomeModal()` | bundle.js | 关闭欢迎弹窗 |
| `openRegisterFromWelcome()` | bundle.js | 关闭欢迎弹窗并打开注册面板 |
| `selectMediaType(type)` | bundle.js | 切换图片/视频媒体类型 |
| `selectFileForCurrentMediaType()` | bundle.js | 触发文件选择对话框 |
| `sc-tab 切换` | bundle.js | 今日/本周/设置 标签页切换 |

### 🐛 移动端底部导航 300ms 延迟修复
- **问题**：在真手机上点击底部导航按钮有明显延迟（500ms+），桌面端响应式模拟正常
- **根因**：移动端浏览器在 `touchend` 后等待 ~300ms 才触发 `click` 事件（浏览器行为，用于检测双击缩放），原实现完全依赖 `click` 事件
- **修复**：添加 `touchend` handler 直接调用 `switchPage` + `_closeAllSubMenus`，并用 `e.preventDefault()` 阻止延迟的 `click` 冒泡
  ```javascript
  document.addEventListener('touchend', (e) => {
      const navLink = e.target.closest('.mobile-bottom-nav .nav-page-link');
      if (!navLink) return;
      e.preventDefault(); // 阻止 300ms 延迟的 click
      _closeAllSubMenus();
      switchPage(page);
  }, { passive: false });
  ```
- **文件**：`apps/frontend/assets/bundle.js`
- **不影响**：手指滑动切换页面由 motion.js setupTouchSwipe 专用处理（阈值判断），轻点不会触发滑动冲突

### ⚠️ 已知遗留问题

| 问题 | 说明 |
|------|------|
| `accountControl` stub | 存在于 bundle.js:2297，但无实际调用，可安全忽略 |
| 移动端导航延迟 | 500ms+ 点击延迟根因尚未确定，待后续调试 |
| 易班百度统计 404 | 外部资源被代理拦截，不影响功能 |

---

## 2026-04-15

### 📚 文档更新

- 新增 `docs/PROJECT.md` - 项目完整文档
  - 目录结构说明
  - 核心函数索引（精确行号）
  - API 路由清单
  - 常见修改指南

---

*记录规则：每次修改后同步更新此文件*
