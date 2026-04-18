# 项目规范化方案 / STANDARDIZATION_PLAN

> 每次修改遵循：**文档先行 → 操作记录 → git 提交**

---

## 一、现状问题清单

| # | 分类 | 问题 | 影响 | 优先级 |
|---|------|------|------|--------|
| N-1 | 前端构建 | `vite.config.js` 写死了 home 绝对路径，换电脑无法 build | 无法在新环境构建 | 🔴 高 |
| N-2 | 后端部署 | Go server 未重编译，所有安全修复未生效 | 安全漏洞仍在 | 🔴 高 |
| N-3 | 前端代码 | Zectrix JS 混在 `bundle.js`，纯 JS 无类型 | 难以维护 | 🟡 中 |
| N-4 | 后端架构 | 18 个 `.go` 文件全堆在 root package，无分层 | 难以维护/测试 | 🟡 中 |
| N-5 | 后端测试 | 完全没有单元测试 | 改动即风险 | 🟡 中 |
| N-6 | CI/CD | 无 GitHub Actions，改动无自动化验证 | 不知道是否 break | 🟡 中 |
| N-7 | 文档 | CONTRIBUTING.md / 开发文档缺失 | 新人无法上手 | 🟢 低 |
| N-8 | 前端构建 | `index.html` 混用内联 CSS 和 Vite 输出 CSS | 样式冲突风险 | 🟢 低 |

---

## 二、规范化步骤（按顺序）

每一步都会：
1. 在 `docs/` 创建 `STEP-NN-DESCRIPTION.md` 记录方案
2. 执行修改
3. 提交 git（commit message 格式：`[STEP-NN] 标题`）

---

### STEP-01：修复 Vite 配置（移除绝对路径）

**文件：** `apps/frontend/vite.config.js`
**问题：** `publicDir` 和 `root` 写死了 `/Users/zhangxuanning/...`
**方案：** 改用 `__dirname` 或相对路径，适配所有环境

**创建文档：** `docs/STEP-01-VITE-CONFIG.md`

---

### STEP-02：重编译 Go 服务器（激活所有安全修复）

**文件：** `apps/go-server/`
**问题：** P0-5/P1-1~3 所有代码改动未编译进二进制
**方案：** `cd apps/go-server && go build -o personal-website .`

**创建文档：** `docs/STEP-02-GO-REBUILD.md`

---

### STEP-03：Go 代码分层（root package → handlers/services/models）

**文件：** `apps/go-server/`
**问题：** 所有逻辑在 root package，难以测试和定位
**方案：**
```
go-server/
  handlers/   ← auth.go, blog.go, zectrix.go, webvpn.go...
  services/   ← teach.go (Teach登录), nas.go (NAS)
  models/     ← User, Article, ZectrixDevice... 数据结构
  middleware/ ← middleware.go (已有)
  tools/      ← token_store.go, crypto.go, sanitize.go
  main.go     ← 保持 root，只做路由注册
```

**创建文档：** `docs/STEP-03-GO-LAYERING.md`

---

### STEP-04：前端 TypeScript 化（Zectrix 模块）

**文件：** `apps/frontend/`
**问题：** Zectrix JS 代码在 `bundle.js` 纯手工维护，无类型
**方案：**
```
apps/frontend/src/
  zectrix/
    api.ts       ← API 调用
    store.ts     ← 状态管理
    components/  ← UI 组件
  main.ts        ← Vite 入口
```
`bundle.js` 暂时保留（其他功能），新的 Zectrix 代码用 TypeScript + Vite 打包

**创建文档：** `docs/STEP-04-TYPESCRIPT-MIGRATION.md`

---

### STEP-05：Go 单元测试（auth, blog, middleware）

**文件：** `apps/go-server/`
**方案：** 添加 `auth_test.go`, `blog_test.go`, `middleware_test.go`

**创建文档：** `docs/STEP-05-UNIT-TESTS.md`

---

### STEP-06：GitHub Actions CI

**文件：** `.github/workflows/ci.yml`
**方案：** push/PR 时自动：go build → go test → npm run build

**创建文档：** `docs/STEP-06-GITHUB-ACTIONS.md`

---

### STEP-07：补充开发文档

**文件：** `CONTRIBUTING.md`, `docs/ARCHITECTURE.md`
**内容：** 本地开发指南 / API 文档 / 项目架构图

**创建文档：** `docs/STEP-07-DOCUMENTATION.md`

---

## 三、执行约定

- **每 STEP 独立分支**（方便回滚）：`standardization/step-01-vite`
- **合并 main 后删除分支**
- **docs/STEP-XX-*.md** 放在对应 step 目录下存档
- **commit message 格式：**
  ```
  [STEP-XX] 简短描述

  详细说明（可选）
  Docs: docs/STEP-XX-*.md
  ```

---

## 四、当前状态

- [x] 本文档已创建
- [x] STEP-01：修复 Vite 配置 ✅ (commit 502c0b8)
- [x] STEP-02：重编译 Go 服务器 ✅ (commit b3df940, 二进制已从 git 移除)
- [ ] STEP-03：Go 代码分层
- [ ] STEP-04：前端 TypeScript 化
- [ ] STEP-05：Go 单元测试
- [ ] STEP-06：GitHub Actions CI
- [ ] STEP-07：补充开发文档

---

*最后更新：2026-04-18 17:40*
