#!/usr/bin/env python3
"""
test_website.py — Personal Website Test Suite

分层自动化测试框架。不管项目如何修改，测试都能运行并发现问题。

分层结构:
  Layer 1: HTTP 传输层 (CORS/CSRF/限流/安全头)
  Layer 2: 认证流程 (注册/登录/Token)
  Layer 3: API 契约 (自动发现路由)
  Layer 4: E2E 语义测试 (Playwright)

安装依赖:
    pip install playwright && playwright install chromium

用法:
    python test_website.py                          # 全部测试
    python test_website.py --layers 1,2,3          # 指定层级
    python test_website.py --base-url http://localhost:8000
    python test_website.py --skip-e2e              # 跳过浏览器测试
    python test_website.py --username USER --password PASS
"""
import sys
import os

# 设置默认 URL
os.environ.setdefault("TEST_BASE_URL", "http://localhost:8000")

# 导入并运行统一入口
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_all import main

if __name__ == "__main__":
    sys.exit(main())
