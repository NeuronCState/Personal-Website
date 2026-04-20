# internal/middleware

## 功能概述
HTTP 中间件层，提供安全、认证和日志相关的请求拦截处理。

## 文件列表
- `middleware.go`: 安全中间件集合（CORS、Security Headers、CSRF 保护、JWT 认证检查、请求日志）

## 详细说明
- **CORS**: 配置允许的来源域名、HTTP 方法、请求头，解决跨域问题
- **Security Headers**: X-XSS-Protection、X-Content-Type-Options、Content-Security-Policy 等响应头
- **CSRF**: 验证请求中的 token，防止跨站请求伪造
- **JWT Auth**: 从 Authorization Header 或 Cookie 中提取并验证 JWT，保护需要登录的路由
- **Request Logger**: 记录每个请求的 method、path、status、latency，支持日志追踪
