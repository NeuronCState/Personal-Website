# `/apps/frontend/assets` — 静态资源说明

> 构建产物和静态资源目录。`main-*.css` 和部分 JS 文件由 Vite 构建后生成（名字带 hash），其余为手动管理的静态资源。

## 📁 文件清单

### 构建产物（Vite 生成，名字带 hash）

| 文件 | 说明 |
|------|------|
| `main-*.css` | 主样式表，由 Vite 从 `index.html` 中链接的样式生成 |
| `bundle.js` | Vendor chunk，所有 npm 依赖打包 |
| `modulepreload-*.mjs` | Vite module preload 文件 |

### 手动管理的静态资源

| 文件 | 说明 |
|------|------|
| `gsap.min.js` | GSAP 动画库（3.x，CDN 或本地） |
| `avatar-*.avif` | 用户头像（avif 格式，含 hash） |
| `hero-bg-*.avif` | Hero 背景图（深色/浅色） |
| `manifest-*.webmanifest` | PWA Web App Manifest |

## 目录结构

```
assets/
├── main-*.css                    # Vite 构建输出的主样式
├── bundle.js                     # Vite vendor chunk
├── gsap.min.js                   # GSAP 动画库
├── avatar-CrKEUOnE-apple.avif    # 头像
├── hero-bg-dark-DEkiIiIv-apple.avif
├── hero-bg-light-C4gOS9_U-apple.avif
└── manifest-cKahFNZ--apple.webmanifest
```

## 🔧 构建产物来源

Vite 构建时：
- 输入：`index.html` 作为 HTML 入口
- 所有 `<link rel="stylesheet">` 和 `<script>` 标签会被打包处理
- 输出的 CSS/JS 文件名带有内容 hash（用于缓存）
- 输出目录：`dist/`（可在 `vite.config.js` 中配置）

**不要直接修改 `main-*.css`**，应该修改 `index.html` 中的原始样式或 CSS 源文件。

## 📦 chunks 目录

`chunks/` 存放 Vite 代码分割的产物：
- `modulepreload-polyfill-*.mjs` — 模块预加载 polyfill
- `neuron_gpu-*.mjs` — 动态 import 的 GPU 模块 chunk

## 🌐 资源引用方式

生产环境下通过相对路径引用：
```html
<link rel="stylesheet" href="/assets/main-{{hash}}.css">
<script type="module" src="/assets/bundle.js"></script>
```

开发模式下 Vite Dev Server 直接 serving 源文件。
