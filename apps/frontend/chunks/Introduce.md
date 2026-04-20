# `/chunks` — 代码分割模块目录

## 功能概述

存放通过代码分割（Code Splitting）产生的动态加载模块，用于按需加载和性能优化。

## 详细说明

| 文件 | 大小 | 说明 |
|------|------|------|
| `modulepreload-polyfill-B5Qt9EMX-apple.mjs` | 711B | Module preload polyfill |
| `neuron_gpu-BgTcegmm-apple.mjs` | 26KB | WebGPU 渲染器模块 |

## 关键实现

- **modulepreload-polyfill-*.mjs**：为不支持 `<link rel="modulepreload">` 的浏览器提供的 Polyfill，通过动态创建 `<link rel="preload">` 和 `import()` 脚本实现等价功能，确保 ES Module 能够尽早被预加载，提升首屏加载性能。
- **neuron_gpu-*.mjs**：WebGPU 渲染器模块，负责初始化 GPU 设备、创建渲染管线、执行粒子/特效着色器程序。采用 `.mjs` 格式（原生 ES Module），在 `gpu-bridge.js` 检测到 WebGPU 可用时动态导入，与 WASM 渲染器协同完成高性能 GPU 动画。
