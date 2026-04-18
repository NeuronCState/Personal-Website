# Testing Framework — 自动化测试方案

**目标：** 不管项目如何修改（前端重构、后端路由变化），测试都能运行并发现问题。

## 核心原则

1. **API 是契约** — 测试以 HTTP/JSON 层为主，UI 变化不影响测试
2. **路由自动发现** — 从 Go 源码解析路由，不用硬编码
3. **测试数据隔离** — 每次运行用唯一标识，避免互相干扰
4. **分层测试** — transport → auth → API contract → E2E

## 分层结构

```
test_website.py          # 统一入口（CLI）
test_transport.py        # Layer 1: HTTP 传输层（CORS/CSRF/限流/错误处理）
test_auth_flow.py        # Layer 2: 认证流程（注册/登录/登出/Token）
test_api_contract.py     # Layer 3: API 契约（从源码发现路由，验证结构）
test_e2e_semantic.py     # Layer 4: E2E 语义测试（不依赖 CSS 类名）
conftest.py              # 共享配置（fixture, 账号管理）
```

## Layer 1: test_transport.py
- CORS 白名单验证
- CSRF Origin 检查
- 限流触发
- 404/405 错误码
- 静态资源加载

## Layer 2: test_auth_flow.py
- 注册成功/失败
- 登录成功/失败（密码错误、账号不存在）
- Token 有效性
- 登出后 Token 失效
- AuthRequired 保护

## Layer 3: test_api_contract.py（核心）
**从 `main.go` 解析路由，自动生成测试：**
```
mux.HandleFunc("POST /api/auth/register", ...)  →  测试 POST /api/auth/register
mux.HandleFunc("GET /api/blog/posts", ...)     →  测试 GET /api/blog/posts
```
**验证内容：**
- HTTP 方法是否正确（GET/POST/PUT/DELETE）
- 是否需要认证（路由注册时是否用了 AuthRequired）
- JSON 响应结构（从 Go handler 推断）
- 必填字段校验

## Layer 4: test_e2e_semantic.py
**语义选择器（不依赖 CSS 类名）：**
```python
# ❌ 脆弱：page.click(".zectrix-todo-form .submit-btn")
# ✅ 稳定：page.get_by_role("button", name="添加").click()
# ✅ 稳定：page.get_by_placeholder("输入待办事项...")
```

## 数据管理
- 测试前尝试注册账号，失败则跳过需要认证的测试
- 每次写入操作用 `f"test_{timestamp}"` 生成唯一数据
- 测试结束后可选清理（或保留用于人工检查）

## 运行结果（2026-04-18）

```bash
# 传输层
python test_transport.py
# 发现：CORS 为 *（应该白名单）、CSRF logout 未保护、限流未触发

# 认证流程
python test_auth_flow.py
# 发现：注册/登录错误处理正常、Token 验证正常

# API 契约（核心！自动发现 75 个路由）
python test_api_contract.py
# 发现真实安全问题：
#   ❌ /db/api 无认证可访问（返回 200）
#   ❌ PUT /api/auth/profile 无认证可访问（返回 200）
# 发现服务器 bug：
#   ❌ /api/feedback 连接被关闭（服务器问题）

# E2E
python test_e2e_semantic.py
# 首页、导航、博客列表正常
# 登录/注册/Zectrix 需要 SPA 等待策略调整
```

## 已知问题（待修复）

1. **P0: `/db/api` 无认证** — `AuthRequired` 未应用到该路由
2. **P0: `PUT /api/auth/profile` 认证绕过** — 应要求认证
3. **P1: CORS 白名单未生效** — 当前返回 `Access-Control-Allow-Origin: *`
4. **P1: CSRF logout 未保护** — POST /api/auth/logout 不检查 Origin
5. **P2: `/api/feedback` 服务器错误** — 连接被远程关闭
