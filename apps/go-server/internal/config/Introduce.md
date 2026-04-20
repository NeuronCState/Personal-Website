# internal/config

## 功能概述
配置文件加载与环境变量解析。集中管理数据库路径、JWT Secret、文件上传路径、外部 API 地址等所有可配置项。

## 文件列表
- `config.go`: 配置文件加载、环境变量解析、默认值设置

## 详细说明
- 使用 `os.Getenv` 或 viper/godotenv 读取环境变量，支持 .env 文件
- 关键配置项：数据库路径（SQLite）、JWT Secret & 过期时间、文件上传目录、静态资源路径、WebVPN URL、OCR 模型路径等
- 配置结构体统一导出，供其他层按需注入
