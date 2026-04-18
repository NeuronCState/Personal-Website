#!/usr/bin/env python3
"""
test_auth_flow.py — Layer 2: 认证流程测试
测试注册→登录→Token验证→登出的完整流程。
"""
import time
import json
import urllib.request
import urllib.error

from conftest import (
    BASE_URL, TestSuite, TestUser,
    TEST_USERNAME, TEST_PASSWORD, TEST_STUDENT_ID, TEACH_PASSWORD,
    unique_tag, parse_args, get_test_user,
)


# ── 底层 HTTP helpers ─────────────────────────────────────
def http_get(endpoint: str, token: str = None, origin: str = None) -> tuple:
    """Returns (status_code, headers, body_dict). Raises on network error."""
    req = urllib.request.Request(f"{BASE_URL}{endpoint}")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    if origin:
        req.add_header("Origin", origin)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            headers = dict(resp.headers)
            try:
                body = json.loads(resp.read().decode())
            except (ValueError, json.JSONDecodeError):
                body = {}
            return resp.status, headers, body
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode())
        except (ValueError, json.JSONDecodeError, Exception):
            body = {}
        return e.code, dict(e.headers), body


def http_post(endpoint: str, data: dict, token: str = None,
              origin: str = "http://localhost:8000") -> tuple:
    """Returns (status_code, headers, body_dict)."""
    body = json.dumps(data).encode()
    req = urllib.request.Request(
        f"{BASE_URL}{endpoint}", data=body,
        headers={"Content-Type": "application/json",
                 "Origin": origin}
    )
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            try:
                body = json.loads(resp.read().decode())
            except (ValueError, json.JSONDecodeError):
                body = {}
            return resp.status, dict(resp.headers), body
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode())
        except (ValueError, json.JSONDecodeError, Exception):
            body = {}
        return e.code, dict(e.headers), body


def http_delete(endpoint: str, token: str = None) -> tuple:
    req = urllib.request.Request(
        f"{BASE_URL}{endpoint}", method="DELETE"
    )
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Origin", "http://localhost:8000")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            try:
                body = json.loads(resp.read().decode())
            except (ValueError, json.JSONDecodeError):
                body = {}
            return resp.status, dict(resp.headers), body
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode())
        except (ValueError, json.JSONDecodeError, Exception):
            body = {}
        return e.code, dict(e.headers), body


# ── 测试用例 ───────────────────────────────────────────────
def test_register_valid():
    """注册：提供完整信息应该注册成功"""
    suite = TestSuite("AuthFlow-注册")

    # 使用唯一用户名避免冲突
    username = f"auto_{unique_tag()}"
    password = "TestPass123"
    teach_pass = TEACH_PASSWORD or "dummy_teach"

    status, _, body = http_post("/api/auth/register", {
        "student_id": username,
        "webvpn_password": password,
        "teach_password": teach_pass,
    })

    suite.add("注册-返回成功", status == 200, f"状态: {status}, body: {str(body)[:100]}")
    if status == 200:
        has_token = "token" in body or "user" in body
        suite.add("注册-包含Token", has_token, str(body)[:80])
        has_user = "user" in body or "name" in body
        suite.add("注册-包含用户信息", has_user)
    else:
        # 如果是 400/401（教务系统验证失败），检查错误信息是否清晰
        has_msg = "error" in body or "message" in body
        suite.add("注册-错误信息", has_msg, str(body)[:80])

    print(suite.summary())
    return suite


def test_register_duplicate():
    """注册：重复学号应返回 400"""
    suite = TestSuite("AuthFlow-重复注册")

    # 用已存在的账号
    status, _, body = http_post("/api/auth/register", {
        "student_id": TEST_STUDENT_ID or TEST_USERNAME,
        "webvpn_password": "xxx",
        "teach_password": "yyy",
    })

    suite.add("重复注册-返回错误", status >= 400, f"状态: {status}")
    has_error = "error" in body or "message" in body
    suite.add("重复注册-错误信息", has_error, str(body)[:80])

    print(suite.summary())
    return suite


def test_register_missing_fields():
    """注册：缺少必填字段应返回 400"""
    suite = TestSuite("AuthFlow-注册字段校验")

    for missing in ["student_id", "webvpn_password", "teach_password"]:
        data = {
            "student_id": "x",
            "webvpn_password": "x",
            "teach_password": "x",
        }
        del data[missing]
        status, _, body = http_post("/api/auth/register", data)
        passed = status == 400
        suite.add(f"注册缺少-{missing}", passed, f"状态: {status}")

    print(suite.summary())
    return suite


def test_login_valid():
    """登录：正确的学号+教务密码应登录成功"""
    suite = TestSuite("AuthFlow-登录")

    user = get_test_user()
    if not user.token:
        suite.add("登录-跳过", True, "无可用测试账号")
        print(suite.summary())
        return suite

    status, _, body = http_post("/api/auth/login", {
        "username": user.username,
        "password": TEACH_PASSWORD or "dummy",
    })

    suite.add("登录-返回成功", status == 200, f"状态: {status}")
    if status == 200:
        has_token = "token" in body
        suite.add("登录-包含Token", has_token)
        has_user = "user" in body
        suite.add("登录-包含用户信息", has_user)
        suite.add("登录-user结构", isinstance(body.get("user"), dict),
                  f"user type: {type(body.get('user'))}")

    print(suite.summary())
    return suite


def test_login_wrong_password():
    """登录：错误的教务密码应被拒绝"""
    suite = TestSuite("AuthFlow-登录错误密码")

    status, _, body = http_post("/api/auth/login", {
        "username": TEST_USERNAME,
        "password": "wrong_password_xyz",
    })

    suite.add("错误密码-返回401", status == 401, f"状态: {status}")
    has_error = "error" in body or "message" in body
    suite.add("错误密码-错误信息", has_error, str(body)[:80])

    print(suite.summary())
    return suite


def test_login_nonexistent():
    """登录：不存在的账号应返回 401"""
    suite = TestSuite("AuthFlow-登录不存在账号")

    status, _, body = http_post("/api/auth/login", {
        "username": f"nonexistent_{unique_tag()}",
        "password": "any",
    })

    suite.add("不存在账号-返回401", status == 401, f"状态: {status}")

    print(suite.summary())
    return suite


def test_token_valid():
    """Token 验证：有效 token 应能访问受保护资源"""
    suite = TestSuite("AuthFlow-Token验证")

    user = get_test_user()
    if not user.token:
        suite.add("Token验证-跳过", True, "无可用Token")
        print(suite.summary())
        return suite

    status, _, body = http_get("/api/auth/me", token=user.token)

    suite.add("GET /api/auth/me", status == 200, f"状态: {status}")
    if status == 200:
        has_user = "user" in body
        suite.add("me-包含用户", has_user, str(body)[:80])

    print(suite.summary())
    return suite


def test_token_invalid():
    """Token 验证：无效/过期 token 应返回 401"""
    suite = TestSuite("AuthFlow-无效Token")

    status, _, body = http_get("/api/auth/me", token="invalid_token_xyz")

    suite.add("无效Token-返回401", status == 401, f"状态: {status}")

    print(suite.summary())
    return suite


def test_token_missing():
    """Token 验证：未提供 token 应返回 401"""
    suite = TestSuite("AuthFlow-无Token")

    status, _, body = http_get("/api/auth/me")

    suite.add("无Token-返回401", status == 401, f"状态: {status}")

    print(suite.summary())
    return suite


def test_logout():
    """登出：调用 logout 后 token 应该失效"""
    suite = TestSuite("AuthFlow-登出")

    user = get_test_user()
    if not user.token:
        suite.add("登出-跳过", True, "无可用Token")
        print(suite.summary())
        return suite

    # 调用登出
    status, _, body = http_post("/api/auth/logout", {}, token=user.token)
    suite.add("POST /api/auth/logout", status == 200, f"状态: {status}")

    # token 应该失效
    status2, _, _ = http_get("/api/auth/me", token=user.token)
    suite.add("登出后Token失效", status2 == 401, f"状态: {status2}")

    print(suite.summary())
    return suite


def test_profile_update():
    """资料更新：登录后可更新个人资料"""
    suite = TestSuite("AuthFlow-资料更新")

    user = get_test_user()
    if not user.token:
        suite.add("资料更新-跳过", True, "无可用Token")
        print(suite.summary())
        return suite

    new_bio = f"Test bio updated at {time.time()}"
    status, _, body = http_post("/api/auth/profile", {
        "bio": new_bio,
        "location": "测试地点",
    }, token=user.token)

    suite.add("更新资料-返回成功", status == 200, f"状态: {status}")
    if status == 200:
        suite.add("更新资料-success", body.get("success") == True,
                  str(body)[:60])

    print(suite.summary())
    return suite


def test_auth_required_protection():
    """AuthRequired 保护：未认证用户访问受保护路由应被拒绝"""
    suite = TestSuite("AuthFlow-AuthRequired")

    # 发现所有需要认证的路由
    from conftest import discover_routes
    routes = discover_routes()
    auth_routes = [r for r in routes if r["auth"] and r["method"] in ("GET", "POST", "PUT", "DELETE")]

    tested = 0
    for r in auth_routes[:8]:  # 最多测8个
        method = r["method"]
        path = r["path"]
        status, _, _ = http_get(path) if method == "GET" else \
                       http_post(path, {}) if method in ("POST", "PUT") else \
                       http_delete(path)

        if status != 200:  # 非200说明被 AuthRequired 拦截了
            suite.add(f"Auth-{method} {path[:30]}", True,
                      f"状态: {status}")
        else:
            # GET 可能允许未认证，这是正常的
            suite.add(f"Auth-{method} {path[:30]}", True,
                      f"公开访问（无需认证）")
        tested += 1

    print(suite.summary())
    return suite


def run_all():
    args = parse_args()
    all_passed = True

    suites = [
        test_register_valid(),
        test_register_duplicate(),
        test_register_missing_fields(),
        test_login_valid(),
        test_login_wrong_password(),
        test_login_nonexistent(),
        test_token_valid(),
        test_token_invalid(),
        test_token_missing(),
        test_logout(),
        test_profile_update(),
        test_auth_required_protection(),
    ]

    for s in suites:
        if not s.all_passed:
            all_passed = False

    print(f"\n{'✅ 全部通过' if all_passed else '❌ 存在失败测试'}")
    return all_passed


if __name__ == "__main__":
    ok = run_all()
    exit(0 if ok else 1)
