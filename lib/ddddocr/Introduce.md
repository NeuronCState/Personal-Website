# lib/ddddocr/ — ddddocr OCR 识别库

## 功能概述

`ddddocr` 是一个纯 Python 编写的 OCR（光学字符识别）库，主要用于自动识别图片验证码。项目中 go-server 的 `ocr.go` 调用此库识别教务系统等场景中的验证码图片。

## 目录结构

```
ddddocr/
├── __init__.py              # 包入口
├── __main__.py              # CLI 入口
├── api.py / api.py          # API 接口封装
├── common.onnx              # 识别模型（通用字符）
├── common_det.onnx          # 检测模型（文字区域定位）
├── charsets.py              # 字符集定义
├── compat.py                # 兼容性工具
├── core.py / core.py        # 核心识别逻辑
├── grpc_server.py           # gRPC 服务端（可选部署）
├── models/                  # 模型相关代码
├── preprocessing/          # 图像预处理
├── proto/                   # protobuf 定义
├── requirements.txt         # Python 依赖
├── utils.py / utils.py      # 工具函数
├── logo.png                 # 库 logo
└── [其他 .py 模块]
```

## 关键文件说明

| 文件 | 说明 |
|------|------|
| `common.onnx` | ONNX 格式识别模型（通用字符集） |
| `common_det.onnx` | ONNX 格式检测模型（文字区域检测） |
| `core.py` | OCR 核心识别逻辑，加载 ONNX 模型进行推理 |
| `api.py` | 对外 API：接收图片 → 预处理 → 模型推理 → 返回文字 |
| `grpc_server.py` | 可选的 gRPC 服务模式，支持远程调用 OCR |

## 关键设计决策

- **纯 Python + ONNX Runtime**：无需编译，跨平台兼容性好
- **开箱即用自带模型**：内置 `common.onnx` 和 `common_det.onnx`，无需额外下载
- **go-server 通过 Python 子进程调用**：ocr.go 启动 Python 进程或通过 gRPC 调用识别服务
- **适合简单验证码**：对复杂验证码（如粘连字符、干扰线密集）识别率有限
- **模型可替换**：可通过训练自定义数据集生成新的 ONNX 模型文件替换
