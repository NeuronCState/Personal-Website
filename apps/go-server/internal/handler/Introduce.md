# internal/handler

## 功能概述
内部 HTTP handler，处理 WebSocket 通信和 Server-Sent Events（SSE）实时推送。

## 文件列表
- `websocket.go`: WebSocket 服务器初始化、连接管理、SSE 事件推送

## 详细说明
- `websocket.go` 基于 gorilla/websocket 库建立 WebSocket 连接，支持客户端鉴权、在线状态管理和心跳检测
- SSE 通道用于向客户端主动推送通知（如评论提醒、点赞通知），避免前端轮询
- 连接建立时验证用户身份，断开时清理会话状态
