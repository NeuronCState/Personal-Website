# handlers

## 功能概述
HTTP 请求处理层，路由到对应的业务逻辑。包含用户认证（注册/登录/登出）、博客内容管理（帖子/评论/分类/通知）等核心功能的 handler。

## 文件列表
- `auth.go`: 用户认证相关 handler，包括注册、登录、登出、头像上传、个人资料管理
- `blog.go`: 博客内容 handler，覆盖帖子 CRUD、分类、点赞、评论、通知、反馈、文件上传等
- `handlers.go`: 根 handler 初始化与路由注册
- `rss.go`: RSS 订阅源生成

## 详细说明
- `auth.go` 处理用户身份生命周期：注册时密码哈希存储、登录 JWT 签发、登出 token 失效、头像七牛云/本地存储、个人资料更新
- `blog.go` 是最核心的 handler，支持富文本帖子、Markdown 评论、点赞通知、文件（Multer）上传等
- `handlers.go` 在 init 或 initRouter 中统一注册所有 handler 路由到 Gin engine
