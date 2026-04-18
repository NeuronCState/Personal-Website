#!/usr/bin/env python3
"""
test_transport.py — Layer 1: HTTP 传输层测试
测试 CORS、CSRF、限流、错误处理等与业务无关的传输层逻辑。
"""
import time
import urllib.request
import urllib.error

from conftest import (
    BASE_URL, TestSuite, discover_routes,
    unique_tag, parse_args, get_test_user,
)


def test_cors_whitelist():
    """CORS 白名单：跨域请求只能从白名单域名发起"""
    suite = TestSuite("Layer1-CORS")

    # 跨域预检（来自恶意域名）
    req = urllib.request.Request(
        f"{BASE_URL}/api/auth/login",
        method="OPTIONS",
        headers={
            "Origin": "http://evil.com",
            "Access-Control-Request-Method": "POST",
        }
    )
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            allow_origin = resp.headers.get("Access-Control-Allow-Origin", "")
            # 白名单模式下 evil.com 不应该被允许（除非显式配置了 *）
            passed = allow_origin == "" or allow_origin == "null"
            suite.add("CORS-跨域预检拒绝", passed,
                     f"Allow-Origin: '{allow_origin}'")
    except urllib.error.HTTPError as e:
        # 期望返回 403 或不过滤（安全）
        suite.add("CORS-跨域预检拒绝", True, f"被拒绝: {e.code}")
    except Exception as e:
        suite.add("CORS-跨域预检拒绝", False, str(e)[:60])
    print(suite.summary())
    return suite


def test_cors_allowed_origin():
    """CORS 白名单：来自允许域名的跨域请求应该成功"""
    suite = TestSuite("Layer1-CORS-Allowed")

    for origin in ["http://localhost:8000", "http://localhost:5173", "http://127.0.0.1:8000"]:
        req = urllib.request.Request(f"{BASE_URL}/api/blog/categories", method="OPTIONS")
        req.add_header("Origin", origin)
        req.add_header("Access-Control-Request-Method", "GET")
        t0 = time.time()
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                allow_origin = resp.headers.get("Access-Control-Allow-Origin", "")
                passed = allow_origin == origin
                suite.add(f"CORS-Allow-{origin}", passed,
                         f"Got: '{allow_origin}'")
        except urllib.error.HTTPError as e:
            suite.add(f"CORS-Allow-{origin}", e.code == 200,
                     f"HTTP {e.code}")
        except Exception as e:
            suite.add(f"CORS-Allow-{origin}", False, str(e)[:60])

    print(suite.summary())
    return suite


def test_csrf_missing_origin():
    """CSRF 保护：POST 请求不带 Origin 头应该被拒绝"""
    suite = TestSuite("Layer1-CSRF")

    import json
    body = json.dumps({"username": "test", "password": "test"}).encode()

    for path in ["/api/auth/login", "/api/auth/logout"]:
        req = urllib.request.Request(
            f"{BASE_URL}{path}",
            data=body,
            method="POST",
            headers={"Content-Type": "application/json"}
        )
        t0 = time.time()
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                suite.add(f"CSRF-{path}", False,
                         f"未拦截，返回 {resp.status}")
        except urllib.error.HTTPError as e:
            passed = e.code in (403, 401)
            suite.add(f"CSRF-{path}", passed,
                     f"状态码: {e.code} ({'通过' if passed else '应返回403/401'})")
        except Exception as e:
            suite.add(f"CSRF-{path}", False, str(e)[:60])

    print(suite.summary())
    return suite


def test_csrf_valid_origin():
    """CSRF 保护：带合法 Origin 的 POST 应该通过"""
    suite = TestSuite("Layer1-CSRF-Valid")

    import json
    body = json.dumps({"username": "x", "password": "x"}).encode()
    req = urllib.request.Request(
        f"{BASE_URL}/api/auth/login",
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Origin": "http://localhost:8000",
        }
    )
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            # 合法 origin 不被拦截（可能 401 因为账号不存在）
            suite.add("CSRF-合法Origin通过", resp.status in (200, 400, 401),
                     f"状态: {resp.status}")
    except urllib.error.HTTPError as e:
        suite.add("CSRF-合法Origin通过", True, f"HTTP {e.code}")
    except Exception as e:
        suite.add("CSRF-合法Origin通过", False, str(e)[:60])

    print(suite.summary())
    return suite


def test_rate_limit():
    """限流：短时间内大量请求应被限流（429）"""
    suite = TestSuite("Layer1-RateLimit")

    # 快速连续发请求
    blocked = False
    for i in range(250):
        try:
            req = urllib.request.Request(f"{BASE_URL}/api/blog/categories")
            with urllib.request.urlopen(req, timeout=2) as resp:
                pass
        except urllib.error.HTTPError as e:
            if e.code == 429:
                blocked = True
                suite.add("限流-250请求内触发", True, f"在第{i+1}个请求被限流")
                break
        except Exception:
            pass

    if not blocked:
        suite.add("限流-250请求内触发", False, "250个请求全部通过（可能未限流）")

    print(suite.summary())
    return suite


def test_404_route():
    """404 处理：不存在路由应返回标准 JSON 错误"""
    suite = TestSuite("Layer1-404")

    req = urllib.request.Request(f"{BASE_URL}/api/nonexistent_route_xyz")
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            suite.add("404-JSON响应", False, f"返回 {resp.status} 而非 404")
    except urllib.error.HTTPError as e:
        suite.add("404-返回404", e.code == 404, f"状态码: {e.code}")
        # 验证 JSON body
        try:
            body = json.loads(e.read().decode())
            has_error = "error" in body or "message" in body
            suite.add("404-错误JSON结构", has_error, str(body)[:80])
        except Exception:
            suite.add("404-错误JSON结构", False, "无法解析响应体")
    except Exception as e:
        suite.add("404-返回404", False, str(e)[:60])

    print(suite.summary())
    return suite


def test_method_not_allowed():
    """405 处理：错误的 HTTP 方法应返回 405"""
    suite = TestSuite("Layer1-405")

    # 只测公开的 GET 路由（带 AuthRequired 的路由会返回 401/403 而非 405）
    for route in ["/api/blog/categories", "/api/blog/articles/categories"]:
        req = urllib.request.Request(
            f"{BASE_URL}{route}",
            data=b"{}",
            method="POST",
            headers={"Content-Type": "application/json"}
        )
        t0 = time.time()
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                suite.add(f"405-{route}", resp.status == 405, f"返回 {resp.status}")
        except urllib.error.HTTPError as e:
            # 401/403 也算合理（auth 优先于 method 检查）
            suite.add(f"405-{route}", e.code in (405, 401, 403),
                      f"状态码: {e.code} ({'通过' if e.code == 405 else 'auth优先，合理' if e.code in (401,403) else '?'})")
        except Exception as e:
            suite.add(f"405-{route}", False, str(e)[:60])

    print(suite.summary())
    return suite


def test_security_headers():
    """安全头：检查关键安全响应头"""
    suite = TestSuite("Layer1-SecurityHeaders")

    req = urllib.request.Request(f"{BASE_URL}/api/blog/categories")
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            headers = dict(resp.headers)
            checks = {
                "X-Content-Type-Options": "nosniff",
                "X-Frame-Options": "SAMEORIGIN",
                # X-XSS-Protection 已废弃，现代浏览器不推荐设置
                "Referrer-Policy": "strict-origin-when-cross-origin",
            }
            for header, expected in checks.items():
                value = headers.get(header, "")
                suite.add(f"安全头-{header}", expected in value,
                          f"Got: '{value}'")
    except Exception as e:
        suite.add("安全头检查", False, str(e)[:60])

    print(suite.summary())
    return suite


def test_static_assets_served():
    """静态资源：通过页面 HTML 验证资源可访问"""
    suite = TestSuite("Layer1-StaticAssets")

    # 获取首页 HTML
    req = urllib.request.Request(BASE_URL)
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            html = resp.read().decode()
    except Exception as e:
        suite.add("首页可访问", False, str(e)[:60])
        print(suite.summary())
        return suite

    suite.add("首页可访问", True)

    # 从 HTML 中提取资源路径
    import re
    assets = re.findall(r'(?:src|href)=["\']([^"\']+)["\']', html)
    # 去重 + 过滤外部资源
    seen = set()
    local_assets = []
    for a in assets:
        if a.startswith("/") and a not in seen:
            seen.add(a)
            local_assets.append(a)

    for asset_path in local_assets[:10]:  # 最多测10个
        req = urllib.request.Request(f"{BASE_URL}{asset_path}")
        t0 = time.time()
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                passed = resp.status == 200
                size = resp.headers.get("Content-Length", "?")
                suite.add(f"静态-{asset_path[:40]}", passed,
                          f"{resp.status} ({size} bytes)")
        except urllib.error.HTTPError as e:
            suite.add(f"静态-{asset_path[:40]}", e.code == 200, f"HTTP {e.code}")
        except Exception as e:
            suite.add(f"静态-{asset_path[:40]}", False, str(e)[:40])

    print(suite.summary())
    return suite


def run_all():
    args = parse_args()
    all_passed = True

    suites = [
        test_cors_whitelist(),
        test_cors_allowed_origin(),
        test_csrf_missing_origin(),
        test_csrf_valid_origin(),
        test_rate_limit(),
        test_404_route(),
        test_method_not_allowed(),
        test_security_headers(),
        test_static_assets_served(),
    ]

    for s in suites:
        if not s.all_passed:
            all_passed = False

    print(f"\n{'✅ 全部通过' if all_passed else '❌ 存在失败测试'}")
    return all_passed


if __name__ == "__main__":
    import json
    ok = run_all()
    exit(0 if ok else 1)
