# services

## 功能概述
业务服务层，封装认证和外部系统集成的复杂逻辑。包括 JWT 认证服务细节和 WebVPN 登录（含验证码 OCR 识别）。

## 文件列表
- `auth_service.go`: 认证服务核心实现（JWT 签发/验证、token 刷新、权限控制）
- `webvpn.go`: WebVPN 登录、验证码 OCR 图像识别
- `rss.go`: RSS 内容获取与解析服务

## 详细说明
- `auth_service.go` 实现完整的 JWT 认证流程：登录时验证密码并签发 access/refresh token，过期后支持刷新，middleware 层通过此服务验证请求合法性
- `webvpn.go` 模拟登录正方教务系统（WebVPN 方式），包含 HTTP 请求构造、Session/Cookie 维持，以及对接 Tesseract OCR 识别图形验证码
