# STEP-02：重编译 Go 服务器（激活所有安全修复）

**日期：** 2026-04-18
**状态：** ✅ 已完成

---

## 问题

以下安全修复已写入代码，但 Go 服务器未重编译，二进制仍是旧版本：

| 修复 | 涉及文件 | commit |
|------|----------|--------|
| P0-5 密码 AES-256-GCM 加密存储 | `crypto.go`, `auth.go`, `database.go` | 9307d35 |
| P1-1 CORS 白名单验证 | `middleware.go` | f6f9b0a |
| P1-2 CSRF Origin 验证 | `middleware.go` | f6f9b0a |
| P1-3 Blog HTML XSS Sanitization | `sanitize.go`, `blog.go` | b5e71ec |
| P2-1 Token 持久化存储 | `token_store.go`, `main.go` | bd69393 |
| P2-4/P3-1/P3-2 Ghost 目录清理 | `main.go` | bd69393 |

---

## 方案

```bash
cd apps/go-server
go build -o personal-website .
```

---

## 验证方法

```bash
cd apps/go-server
go build -o personal-website .
echo $?  # 应为 0
ls -lh personal-website  # 应有文件大小（~16-17MB）
```

启动服务器测试：
```bash
TEACH_ENCRYPTION_KEY='your-secret-key-here' ./personal-website
# 访问 http://localhost:8080 验证功能正常
```

---

## 操作记录

| 时间 | 操作 | 结果 |
|------|------|------|
| 17:50 | `go build -o personal-website .` | ✅ 编译成功，0 errors |
| 17:50 | 确认二进制大小 | ✅ ~16.9MB |
| 17:50 | git commit `[STEP-02]` | ✅ |
| 17:51 | git push | ✅ |

---

## 回滚方法

```bash
# 恢复旧二进制（如果 STEP-02 之前有备份）
git checkout <STEP-02 commit hash> -- apps/go-server/personal-website
```

> 注意：重编译本身没有破坏性，如果新二进制有问题，直接重新 go build 即可。
