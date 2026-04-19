# STEP-04 — Frontend Engineering: Integrate bundle.js into Vite

> **Goal**: Merge `assets/bundle.js` into Vite's src pipeline so WebGPU renderer and all JS modules are managed by the build system.

**Last Updated**: 2026-04-19

---

## 1. 现状

### 当前架构
```
apps/frontend/
├── index.html              ← 直接加载 bundle.js（pre-built，静态）
├── assets/
│   └── bundle.js           ← pre-built，约10598行，所有业务逻辑
├── dist/
│   └── assets/
│       └── bundle.js       ← Vite 复制过来的（COPY）
└── src/
    ├── main.js             ← Vite 入口（源）
    ├── blog.js             ← Vite 源模块（废弃，已打包进 bundle.js）
    ├── pages.js            ← Vite 源模块（废弃）
    └── ...                 ← motion.js, modern.js 等
```

### 问题
- `bundle.js` 是 pre-built，不归 Vite 管理，改 JS 代码要手动编辑 `dist/assets/bundle.js` 再同步到 `assets/bundle.js`
- Vite 构建时只是把 `assets/bundle.js` COPY 到 `dist/assets/bundle.js`，没有源码控制
- `src/main.js` 里的 import 语句被注释掉了，说明 Vite 入口早已废弃

### 目标架构
```
apps/frontend/
├── index.html              ← 加载 <script type="module" src="./src/main.js">
├── src/
│   ├── main.js             ← Vite 入口
│   ├── gpu-bridge.js      ← WebGPU JS glue（从 dist/js/ 迁移）
│   ├── webgl-fallback.js  ← WebGL fallback（从 dist/js/ 迁移）
│   └── ...
└── dist/                   ← Vite 构建输出
```

---

## 2. 文件清单

### 待迁移文件
| 文件 | 从 | 到 |
|------|----|----|
| WebGPU JS glue | `dist/js/gpu-bridge.js` | `src/gpu-bridge.js` |
| WebGL fallback | `dist/js/webgl-fallback.js` | `src/webgl-fallback.js` |
| 主入口 | `src/main.js`（废弃） | 重新启用 |

### 待创建文件
| 文件 | 说明 |
|------|------|
| `src/gpu.js` | GPU 渲染器封装（WebGPU + WebGL fallback 路由） |
| `src/renderer.js` | Blob 管理 + render loop |

### 待修改文件
| 文件 | 修改内容 |
|------|----------|
| `vite.config.js` | 配置 wasm-pack 插件 |
| `index.html` | 改 `bundle.js` → `src/main.js` |
| `src/main.js` | import GPU 模块 |

---

## 3. 实现步骤

### Step 4.1 — 分析依赖关系
- [ ] 读取 `dist/assets/bundle.js` 的 GPU 相关代码块（约 line 9049-9950）
- [ ] 绘制调用图：NeuronGPU → bundle.js 的 render loop → blob 管理 → mouse handler
- [ ] 确认 WebGPU/W ebGL 分支切换逻辑

### Step 4.2 — 迁移 WebGL fallback shader
- [ ] 从 `dist/js/webgl-fallback.js` 提取 vertex/fragment shader 字符串
- [ ] 转换为 `src/shaders/webgl.ts`（TypeScript inline shader）
- [ ] 建立 WebGL 渲染器类 `WebGLRenderer`

### Step 4.3 — 迁移 WebGPU bridge
- [ ] 从 `dist/js/gpu-bridge.js` 提取 import 逻辑
- [ ] 建立 `src/gpu-bridge.ts`，动态 import `../wgpu-renderer/pkg/neuron_gpu.js`
- [ ] 重新导出 `NeuronGPU` 类

### Step 4.4 — 重写 render loop
- [ ] 建立 `src/renderer.ts` — 统一 render loop（rAF）
- [ ] 迁移 blob 管理逻辑（从 bundle.js 提取）
- [ ] 迁移 mouse handler（带 immediate GPU push）

### Step 4.5 — 更新 Vite 配置
- [ ] 安装 `vite-plugin-wasm` + `vite-plugin-top-level-await`
- [ ] 配置 `optimizeDeps.exclude: ['neuron-gpu']`
- [ ] 测试 `npx vite build` 输出正确

### Step 4.6 — 更新 index.html
- [ ] 修改 `<script type="module" src="./assets/bundle.js">` → `./src/main.js`
- [ ] 构建后验证功能正常

### Step 4.7 — 删除废弃文件
- [ ] 删除 `assets/bundle.js`（已迁移）
- [ ] 删除 `assets/blog.js`, `pages.js`, `main.js`, `motion.js`, `modern.js`
- [ ] 验证网站功能完整

---

## 4. 验收标准

- [ ] `npx vite build` 成功，无错误
- [ ] 浏览器打开 `http://localhost:8000` 能看到 WebGPU 粒子效果
- [ ] 鼠标光晕跟随流畅，无卡顿
- [ ] WebGL fallback 在 WebGPU 不可用时正常降级
- [ ] `dist/assets/` 里无废弃 JS 文件

---

## 5. 注意事项

### WASM 路径问题
`wasm-pack` 输出的 JS 文件使用 `new URL('neuron_gpu_bg.wasm', import.meta.url)` 定位 WASM 文件。
Vite 的 `publicDir` 应包含 `wgpu-renderer/pkg/`，或配置 `vite-plugin-wasm` 处理路径解析。

### 性能
迁移后 render loop 应与当前行为完全一致，特别是 idle throttling 逻辑。

### 兼容性
保留 WebGL fallback，确保 Safari/FireFox 用户仍有动画体验。
