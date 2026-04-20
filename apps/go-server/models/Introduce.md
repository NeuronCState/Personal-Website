# models

## 功能概述
数据模型与数据库访问层。定义所有业务实体（Post/Comment/Notification/User 等）的结构体，提供数据库连接初始化、表结构迁移和用户相关辅助函数。

## 文件列表
- `db.go`: SQLite 连接初始化、WAL 模式配置、自动迁移、所有表结构定义
- `models.go`: 核心业务模型结构体定义（Post、Comment、Notification、User 等）
- `user.go`: 用户相关辅助函数（密码哈希、token 生成、头像路径解析等）
- `announcements.go`: 公告相关模型

## 详细说明
- `db.go` 使用 GORM 连接 SQLite，开启 WAL 模式提升并发读性能，通过 AutoMigrate 自动创建/升级表结构，表包括 users、posts、comments、categories、notifications、feedback 等
- `models.go` 中各结构体对应一张数据库表，字段标签（gorm:"uniqueIndex" 等）定义约束和索引
- `user.go` 提供用户相关的工具函数，如密码 bcrypt 哈希、JWT secret、头像 URL 构造等
