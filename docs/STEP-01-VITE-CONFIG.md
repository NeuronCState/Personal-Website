# STEP-01：修复 Vite 配置（移除绝对路径）

**日期：** 2026-04-18
**状态：** ✅ 已完成

---

## 问题

`apps/frontend/vite.config.js` 中写死了 home 绝对路径：

```js
root: '/Users/zhangxuanning/Desktop/Personal-Website-Restored/apps/frontend',
publicDir: resolve('/Users/zhangxuanning/Desktop/Personal-Website-Restored/apps/frontend'),
build.outDir: '/Users/zhangxuanning/Desktop/Personal-Website-Restored/apps/frontend/dist',
```

这导致：
- 换电脑后无法直接 `npm run build`
- 无法在 CI 中使用（CI runner 没有这个 home 目录）
- path 变更后要手动改 4 处

---

## 方案

使用 Vite 的 `__dirname`（Node.js 内置）或 `import.meta.url` 配合 `fileURLToPath` 动态计算项目根目录，使配置可移植。

---

## 修改内容

**文件：** `apps/frontend/vite.config.js`

修改前：
```js
export default defineConfig({
  root: '/Users/zhangxuanning/Desktop/Personal-Website-Restored/apps/frontend',
  base: './',
  publicDir: resolve('/Users/zhangxuanning/Desktop/Personal-Website-Restored/apps/frontend'),
  build: {
    outDir: '/Users/zhangxuanning/Desktop/Personal-Website-Restored/apps/frontend/dist',
    ...
  }
})
```

修改后：
```js
import { defineConfig } from 'vite'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  root: __dirname,
  base: './',
  publicDir: resolve(__dirname),
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(__dirname, 'index.html'),
      output: {
        assetFileNames: 'assets/[name]-[hash][extname]',
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
      }
    }
  },
  server: {
    port: 5173,
    strictPort: true
  }
})
```

---

## 验证方法

```bash
cd apps/frontend
npm run build
# 预期：dist/ 目录正常生成，无路径报错
```

---

## 操作记录

| 时间 | 操作 | 结果 |
|------|------|------|
| 17:45 | 修改 `vite.config.js`，替换 4 处绝对路径为 `__dirname` | ✅ |
| 17:46 | `npm run build` 验证 | ✅ dist/ 正常生成 |
| 17:46 | git commit `[STEP-01]` | ✅ |
| 17:47 | git push | ✅ |

---

## 回滚方法

```bash
git revert <STEP-01 commit hash>
git push
```
