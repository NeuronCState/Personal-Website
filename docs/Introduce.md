# 文档索引

> 本目录包含项目开发过程中产生的各类技术文档、审计报告和重构计划。

---

## 📋 项目文档

| 文件 | 说明 |
|------|------|
| `PROJECT.md` | 项目核心文档 — 背景、功能、技术细节、恢复记录 |
| `PROJECT_STRUCTURE.md` | 目录结构说明 |
| `CHANGELOG.md` | 变更记录 |

---

## 🔍 审计报告

| 文件 | 说明 |
|------|------|
| `AUDIT.md` | 综合审计报告（代码质量、安全、架构问题） |
| `AUDIT_2026-04-18.md` | 2026-04-18 专项审计 |

---

## 🛠️ 重构计划（分阶段）

| 文件 | 阶段 | 说明 |
|------|------|------|
| `STANDARDIZATION_PLAN.md` | 标准化计划 | 整体规范化目标 |
| `STEP-01-VITE-CONFIG.md` | Step 1 | Vite 配置重构 |
| `STEP-02-GO-REBUILD.md` | Step 2 | Go 后端重建 |
| `STEP-03-GO-LAYERING.md` | Step 3 | Go 分层重构 |
| `STEP-04-FRONTEND-ENGINEERING.md` | Step 4 | 前端工程化 |
| `STEP-05-GO-REARCHITECT.md` | Step 5 | Go 架构重构 |
| `STEP-06-OCR-GO.md` | Step 6 | OCR Go 集成 |
| `STEP-07-REALTIME-SEARCH.md` | Step 7 | 实时搜索 |

---

## 🔒 安全

| 文件 | 说明 |
|------|------|
| `SECURITY_FIXES.md` | 已修复的安全问题记录 |

---

## 🧪 测试

| 文件 | 说明 |
|------|------|
| `TESTING_FRAMEWORK.md` | 测试框架说明（位于 `tests/` 目录） |

---

## 📌 快速导航

```
docs/
├── PROJECT.md                      # ← 核心项目文档（首先阅读）
├── AUDIT.md                        # ← 安全/质量审计
├── SECURITY_FIXES.md               # ← 安全修复记录
├── Introduce.md                   # ← 本文档
└── STEP-*.md                       # ← 各阶段重构计划
```
