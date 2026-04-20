# public-auth-service — 公共认证服务

独立认证服务，提供用户注册/登录/资料管理/头像上传，基于 Flask + SQLite + HTTPS。

## 功能

- 用户注册/登录（Token 认证）
- 个人资料 CRUD（username、email、real_name、nickname、bio、location、gender、contact、github_url）
- 头像上传（ multipart/form-data，自动生成 UUID 文件名）
- PBKDF2-SHA256 密码加密（100,000 次迭代）
- Token 过期机制（默认 30 天）
- HTTPS 支持（自签名证书，生产模式）

## 目录结构

```
public-auth-service/
├── app.py          # Flask 应用主逻辑
├── auth.db         # SQLite 数据库
├── avatars/       # 上传的头像文件
├── cert.pem       # TLS 证书
├── key.pem        # TLS 私钥
├── requirements.txt
├── start.sh       # HTTPS 启动脚本（自动生成证书）
└── API.md         # API 文档
```

## 快速开始

```bash
cd apps/public-auth-service/
./start.sh         # 生产模式 HTTPS（默认 8080）
python app.py       # 开发模式 HTTP（debug）
```

## 依赖

```
flask
flask-cors
werkzeug
```

## 已知问题

- 使用自签名证书，浏览器首次访问会提示安全警告
- Token 存储在 SQLite 中，进程重启不丢失，但不支持多实例共享
