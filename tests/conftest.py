#!/usr/bin/env python3
"""
conftest.py — Shared test fixtures and configuration
"""
import os
import sys
import time
import json
import base64
from dataclasses import dataclass, field
from typing import Optional

# ── URL 配置 ────────────────────────────────────────────
BASE_URL = os.environ.get("TEST_BASE_URL", "http://localhost:8080")
SERVER_URL = BASE_URL  # alias
HEADLESS = os.environ.get("TEST_HEADLESS", "1") == "1"
TIMEOUT = 15000  # ms

# ── 测试账号配置 ─────────────────────────────────────────
TEST_USERNAME = os.environ.get("TEST_USERNAME", f"test_{int(time.time())}")
TEST_PASSWORD = os.environ.get("TEST_PASSWORD", "Test123456")
TEST_STUDENT_ID = os.environ.get("TEST_STUDENT_ID", "")
TEACH_PASSWORD = os.environ.get("TEST_TEACH_PASS", "")

# ── 项目路径 ─────────────────────────────────────────────
# __file__ is conftest.py inside tests/ → go up one level
_TESTS_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.environ.get("PROJECT_ROOT", os.path.dirname(_TESTS_DIR))
GO_SERVER_DIR = os.path.join(PROJECT_ROOT, "apps", "go-server")


# ── 辅助类 ────────────────────────────────────────────────
@dataclass
class TestUser:
    """A registered test user."""
    username: str
    password: str
    token: Optional[str] = None
    user_id: Optional[int] = None

    def headers(self) -> dict:
        if self.token:
            return {"Authorization": f"Bearer {self.token}"}
        return {}

    def api_get(self, endpoint: str) -> dict:
        import urllib.request
        req = urllib.request.Request(f"{BASE_URL}{endpoint}", headers=self.headers())
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read())

    def api_post(self, endpoint: str, data: dict) -> dict:
        import urllib.request
        body = json.dumps(data).encode()
        req = urllib.request.Request(
            f"{BASE_URL}{endpoint}", data=body,
            headers={**self.headers(), "Content-Type": "application/json"}
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read())

    def api_delete(self, endpoint: str) -> dict:
        import urllib.request
        req = urllib.request.Request(
            f"{BASE_URL}{endpoint}", method="DELETE",
            headers=self.headers()
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read())


@dataclass
class TestResult:
    name: str
    passed: bool
    message: str = ""
    duration_ms: int = 0

    def __str__(self):
        status = "✅" if self.passed else "❌"
        msg = f"  ← {self.message}" if self.message else ""
        return f"  {status} [{self.duration_ms}ms] {self.name}{msg}"


@dataclass
class TestSuite:
    name: str = "TestSuite"
    results: list = field(default_factory=list)

    def add(self, name: str, passed: bool, message: str = "", duration_ms: int = 0):
        self.results.append(TestResult(name, passed, message, duration_ms))

    def summary(self) -> str:
        total = len(self.results)
        passed = sum(1 for r in self.results if r.passed)
        failed = total - passed
        lines = [
            "",
            "═" * 65,
            f"  [{self.name}]  {passed} 通过 / {failed} 失败 / {total} 总计",
            "─" * 65,
        ]
        for r in self.results:
            lines.append(str(r))
        lines.append("═" * 65)
        return "\n".join(lines)

    @property
    def all_passed(self) -> bool:
        return all(r.passed for r in self.results)


# ── 全局测试账号注册 ──────────────────────────────────────
_registered_user: Optional[TestUser] = None


def get_test_user() -> Optional[TestUser]:
    """获取已注册的测试账号（若无则注册）"""
    global _registered_user
    if _registered_user is not None:
        return _registered_user

    user = TestUser(username=TEST_USERNAME, password=TEST_PASSWORD)

    # 尝试注册
    try:
        resp = user.api_post("/api/auth/register", {
            "student_id": TEST_USERNAME,
            "webvpn_password": TEST_PASSWORD,
            "teach_password": TEACH_PASSWORD or "dummy",
        })
        # 注册可能因账号已存在而失败，这是正常的
    except Exception:
        pass

    # 尝试登录
    try:
        resp = user.api_post("/api/auth/login", {
            "username": TEST_USERNAME,
            "password": TEACH_PASSWORD or "dummy",
        })
        user.token = resp.get("token")
        if user.token:
            # 获取用户信息
            try:
                me = user.api_get("/api/auth/me")
                user.user_id = me.get("user", {}).get("id")
            except Exception:
                pass
            _registered_user = user
            return user
    except Exception:
        pass

    # 注册/登录都失败，返回无 token 的 user（部分测试会 skip）
    return user


# ── Playwright 初始化 ─────────────────────────────────────
def new_playwright_page():
    """Create a new Playwright page. Caller must close it."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("❌ Playwright 未安装: pip install playwright && playwright install chromium")
        sys.exit(1)
        return None, None

    p = sync_playwright().start()
    browser = p.chromium.launch(headless=HEADLESS)
    context = browser.new_context()
    page = context.new_page()
    return page, (p, browser)


# ── 路由自动发现 ───────────────────────────────────────────
def discover_routes() -> list[dict]:
    """
    Parse main.go to discover all HTTP routes.
    Returns list of dicts: {"method": "GET", "path": "/api/blog/posts", "auth": True}
    """
    import re

    main_path = os.path.join(GO_SERVER_DIR, "main.go")
    if not os.path.exists(main_path):
        return []

    with open(main_path) as f:
        content = f.read()

    routes = []
    # 匹配: mux.HandleFunc("METHOD /path", AuthRequired(handler))
    # 或: mux.HandleFunc("METHOD /path", handler)
    pattern = re.compile(
        r'mux\.HandleFunc\s*\(\s*"(\w+)\s+([^"]+)"\s*,\s*(?:AuthRequired\s*\()?\s*(\w+)\s*(?:\))?',
        re.MULTILINE
    )

    for m in pattern.finditer(content):
        method = m.group(1)
        path = m.group(2)
        handler = m.group(3)
        auth_required = "AuthRequired" in content[m.start():m.end()]
        routes.append({
            "method": method,
            "path": path,
            "handler": handler,
            "auth": auth_required,
        })

    return routes


# ── 唯一数据生成 ──────────────────────────────────────────
_ts = 0

def unique_tag() -> str:
    """Generate a unique string for test data isolation."""
    global _ts
    _ts += 1
    return f"t{int(time.time() * 1000)}_{_ts}"


# ── CLI 参数 ──────────────────────────────────────────────
import argparse

def parse_args():
    parser = argparse.ArgumentParser(description="Website Test Suite")
    parser.add_argument("--base-url", default=BASE_URL, help="网站根 URL")
    parser.add_argument("--layer", choices=["1","2","3","4","all"], default="all",
                        help="测试分层: 1=transport, 2=auth, 3=contract, 4=E2E")
    parser.add_argument("--skip-setup", action="store_true",
                        help="跳过注册/登录（使用已有账号）")
    parser.add_argument("--fail-fast", action="store_true",
                        help="遇到第一个失败就停止")
    return parser.parse_args()
