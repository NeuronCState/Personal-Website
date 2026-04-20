# tests/ — 测试框架和测试用例

## 功能概述

`tests/` 目录包含项目的自动化测试套件，覆盖 API 契约、认证流程、端到端语义、传输层、网站功能等多个维度。测试框架基于 pytest，使用 `conftest.py` 提供共享 fixtures。

## 目录结构

```
tests/
├── conftest.py              # pytest 配置和共享 fixtures
├── test_all.py              # 综合测试入口
├── test_api_contract.py     # API 契约测试
├── test_auth_flow.py         # 认证流程测试
├── test_e2e_semantic.py      # 端到端语义测试
├── test_transport.py         # 传输层测试（HTTP/WebSocket 等）
└── test_website.py           # 网站功能测试
```

## 测试套件说明

| 文件 | 说明 |
|------|------|
| `conftest.py` | pytest 全局配置、fixtures（如 app client、auth token、db reset） |
| `test_all.py` | 综合测试入口，可能通过 pytest discovery 运行所有用例 |
| `test_api_contract.py` | 验证 API 接口契约：请求/响应格式、状态码、字段类型 |
| `test_auth_flow.py` | 完整认证流程测试：注册→登录→Cookie验证→登出 |
| `test_e2e_semantic.py` | 端到端语义测试：从用户视角验证核心业务场景 |
| `test_transport.py` | 传输层测试：HTTP keep-alive、WebSocket 连接、文件上传下载 |
| `test_website.py` | 网站功能测试：页面加载、JS 交互、UI 组件行为 |

## 关键设计决策

- **pytest 框架**：轻量、易扩展，fixture 机制复用测试数据
- **黑盒测试为主**：通过 HTTP API 测试，不直接依赖 Go 内部实现
- **认证状态管理**：通过 `conftest.py` 的 fixture 提供预登录的 client，减少重复认证开销
- **CI 友好**：所有测试可通过 `pytest tests/` 单一命令运行，无外部依赖
- **文档参考**：`docs/TESTING_FRAMEWORK.md` 有更详细的测试框架说明
