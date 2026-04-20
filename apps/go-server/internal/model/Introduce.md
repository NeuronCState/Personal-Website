# internal/model

## 功能概述
内部专用模型层，定义不暴露给外部 API 的数据结构体。

## 文件列表
- `models.go`: 内部 model 结构体定义

## 详细说明
- 与根目录 `models` 包的公开模型不同，此目录存放内部流转使用的数据结构，如请求/响应 DTO、数据库查询辅助结构、缓存模型等
- 不直接对应数据库表，供 internal/handler 和 internal/service 层内部使用
