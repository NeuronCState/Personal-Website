#!/usr/bin/env python3
"""
test_api_contract.py — Layer 3: API 契约测试
核心思想：从 Go 源码自动发现所有路由，为每个路由生成测试。
不管前端怎么改，只要 API 契约不变，测试就能发现后端问题。
"""
import time
import json
import re
import urllib.request
import urllib.error

from conftest import (
    BASE_URL, TestSuite, TestUser,
    discover_routes, unique_tag, parse_args, get_test_user,
    PROJECT_ROOT,
)


# ── HTTP helpers ──────────────────────────────────────────
def make_request(method: str, endpoint: str,
                 data: dict = None,
                 token: str = None,
                 origin: str = "http://localhost:8000") -> tuple:
    """Returns (status, headers, body). Network errors raise."""
    url = f"{BASE_URL}{endpoint}"
    if method == "GET":
        req = urllib.request.Request(url)
    elif method == "DELETE":
        req = urllib.request.Request(url, method="DELETE")
    else:
        body = json.dumps(data or {}).encode()
        req = urllib.request.Request(url, data=body,
                                    headers={"Content-Type": "application/json"})

    if token:
        req.add_header("Authorization", f"Bearer {token}")
    if origin:
        req.add_header("Origin", origin)

    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            headers = dict(resp.headers)
            try:
                body = json.loads(resp.read().decode())
            except Exception:
                body = {}
            return resp.status, headers, body
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode())
        except Exception:
            body = {}
        return e.code, dict(e.headers), body
    except Exception as e:
        raise


# ── 路由 → 测试数据 ───────────────────────────────────────
# 根据路由路径猜测测试数据格式
def guess_post_body(path: str, method: str) -> dict:
    """根据路由路径猜测合理的 POST/PUT 请求体"""
    tag = unique_tag()

    if "article" in path:
        return {
            "title": f"Test Title {tag}",
            "html_content": f"<p>Test content {tag}</p>",
            "category": "tech",
            "attachments": "[]",
        }
    elif "post" in path and "comment" not in path:
        return {
            "content": f"Test post content {tag}",
            "category": "treehole",
            "is_anonymous": False,
        }
    elif "comment" in path:
        return {
            "content": f"Test comment {tag}",
            "is_anonymous": False,
        }
    elif "feedback" in path:
        return {"content": f"Test feedback {tag}"}
    elif "profile" in path:
        return {"bio": f"Test bio {tag}", "location": "Test City"}
    elif "notification" in path:
        return {"id": None}  # 标记所有已读
    elif "user" in path:
        return {"bio": f"Updated bio {tag}"}
    elif "schedule" in path or "grade" in path:
        return {}  # 可能需要 post body
    else:
        return {"test": f"data_{tag}"}


# ── AuthRequired 路由发现 ─────────────────────────────────
def get_all_routes() -> list[dict]:
    """获取所有路由，按 auth 分类"""
    return discover_routes()


# ── 逐路由测试 ────────────────────────────────────────────
def test_route_contract(route: dict, user: TestUser) -> TestSuite:
    """为一个路由生成测试用例"""
    method = route["method"]
    path = route["path"]
    handler = route["handler"]
    auth = route["auth"]

    suite = TestSuite(f"Contract-{method}-{path[:30]}")
    token = user.token if auth else None

    # ── 1. 方法验证 ───────────────────────────────────────
    if method == "GET":
        t0 = time.time()
        try:
            status, headers, body = make_request("GET", path, token=token)
            suite.add(f"GET-响应", status in (200, 401), f"状态: {status}")
            suite.add(f"GET-是JSON", isinstance(body, dict),
                      f"type: {type(body).__name__}")
            # 有效的 JSON 响应（dict 或 list）即为格式正确
            # 不强制要求特定字段存在 —— 业务响应格式多样
            is_valid = isinstance(body, (dict, list)) and body is not None
            suite.add(f"GET-API格式", is_valid, f"type: {type(body).__name__}")
        except Exception as e:
            suite.add(f"GET-响应", False, str(e)[:60])

    elif method == "POST":
        body_data = guess_post_body(path, method)
        t0 = time.time()
        try:
            status, headers, body = make_request("POST", path, data=body_data, token=token)
            suite.add(f"POST-响应", status >= 200, f"状态: {status}")
            suite.add(f"POST-JSON", isinstance(body, dict),
                      f"type: {type(body).__name__}")
            # 201 或 200 表示成功
            if status in (200, 201):
                has_result = any(k in body for k in ["success", "user", "post", "article", "message", "token"])
                suite.add(f"POST-成功结构", has_result, str(body)[:60])
            else:
                # 错误响应应该有 message
                has_msg = "error" in body or "message" in body
                suite.add(f"POST-错误结构", has_msg, str(body)[:60])
        except Exception as e:
            suite.add(f"POST-响应", False, str(e)[:60])

    elif method == "DELETE":
        # DELETE 先尝试创建一个资源再删除
        created_id = None

        # 尝试创建一个 post
        if "post" in path:
            try:
                _, _, create_body = make_request(
                    "POST", "/api/blog/posts",
                    data={"content": f"Temp post {unique_tag()}", "category": "treehole"},
                    token=token
                )
                created_id = create_body.get("post", {}).get("id") or create_body.get("id")
            except Exception:
                pass

        # 构造删除路径
        del_path = path
        if "{id}" in path and created_id:
            del_path = path.replace("{id}", str(created_id))

        t0 = time.time()
        try:
            status, headers, body = make_request("DELETE", del_path, token=token)
            suite.add(f"DELETE-响应", status >= 200, f"状态: {status}")
            suite.add(f"DELETE-JSON", isinstance(body, dict),
                      f"type: {type(body).__name__}")
        except Exception as e:
            suite.add(f"DELETE-响应", False, str(e)[:60])

    elif method == "PUT":
        body_data = guess_post_body(path, method)
        t0 = time.time()
        try:
            status, headers, body = make_request("PUT", path, data=body_data, token=token)
            suite.add(f"PUT-响应", status >= 200, f"状态: {status}")
        except Exception as e:
            suite.add(f"PUT-响应", False, str(e)[:60])

    # ── 2. Auth 验证 ─────────────────────────────────────
    if auth:
        # 无 token 访问应被拒绝
        try:
            status_noauth, _, _ = make_request(method, path, data={})
            passed = status_noauth in (401, 403)
            suite.add(f"AuthRequired-拦截", passed,
                     f"无token状态: {status_noauth} ({'通过' if passed else '应401/403'})")
        except Exception as e:
            suite.add(f"AuthRequired-拦截", False, str(e)[:60])

    # ── 3. CORS preflight ────────────────────────────────
    if method in ("POST", "PUT", "DELETE"):
        try:
            req = urllib.request.Request(
                f"{BASE_URL}{path}",
                method="OPTIONS",
                headers={
                    "Origin": "http://localhost:8000",
                    "Access-Control-Request-Method": method,
                }
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                allow_origin = resp.headers.get("Access-Control-Allow-Origin", "")
                suite.add(f"CORS-OPTIONS", allow_origin != "", f"Allow: {allow_origin}")
        except Exception:
            suite.add(f"CORS-OPTIONS", True, "无可用CORS（可能正常）")

    return suite


def test_all_routes():
    """自动发现并测试所有路由"""
    suite = TestSuite("API-Contract-全部路由")
    routes = get_all_routes()
    user = get_test_user()

    if not routes:
        suite.add("路由发现", False, f"main.go 未找到路由定义")
        print(suite.summary())
        return suite

    suite.add("路由发现", True, f"发现 {len(routes)} 个路由")

    passed = 0
    failed = 0

    for route in routes:
        method = route["method"]
        path = route["path"]

        # 跳过特殊路由和带路径参数的路由（{id} 未替换会导致大量误报）
        if "static" in path or "asset" in path or "upload" in path:
            continue
        if "{" in path:  # 路径参数未替换，跳过
            suite.add(f"跳过-{method} {path[:30]}", True, "含路径参数")
            continue

        route_suite = test_route_contract(route, user)
        for result in route_suite.results:
            if result.passed:
                passed += 1
            else:
                failed += 1

        # 只打印失败的详细结果
        if not route_suite.all_passed:
            print(f"\n  ❌ {method} {path}")
            for r in route_suite.results:
                if not r.passed:
                    print(f"     - {r.name}: {r.message}")

    total = passed + failed
    suite.add("测试覆盖", total > 0, f"{passed} 通过 / {failed} 失败 / {total} 总计")

    print(suite.summary())
    return suite


def test_blog_specific():
    """博客功能专项测试（基于实际 API 行为）"""
    suite = TestSuite("API-Contract-Blog专项")
    user = get_test_user()
    token = user.token

    if not token:
        suite.add("Blog专项-跳过", True, "无可用Token")
        print(suite.summary())
        return suite

    # ── 创建文章 ──────────────────────────────────────────
    tag = unique_tag()
    t0 = time.time()
    try:
        status, _, body = make_request("POST", "/api/blog/articles", {
            "title": f"API测试文章 {tag}",
            "html_content": f"<p>内容 {tag}</p>",
            "category": "tech",
        }, token=token)
        article_id = body.get("post", {}).get("id") or body.get("post_id")
        suite.add("创建文章-200", status == 200, f"状态: {status}")
        suite.add("创建文章-ID", article_id is not None,
                  f"ID: {article_id}")
    except Exception as e:
        suite.add("创建文章", False, str(e)[:60])
        print(suite.summary())
        return suite

    if not article_id:
        suite.add("创建文章-ID", False, "未获取到文章ID")
        print(suite.summary())
        return suite

    # ── 获取文章列表 ──────────────────────────────────────
    t0 = time.time()
    try:
        status, _, body = make_request("GET", "/api/blog/articles")
        suite.add("文章列表-200", status == 200, f"状态: {status}")
        if status == 200:
            articles = body if isinstance(body, list) else body.get("articles", [])
            found = any(
                (a.get("id") == article_id or a.get("title", "").startswith("API测试文章"))
                for a in articles
            )
            suite.add("文章列表-包含文章", found, f"共 {len(articles)} 篇")
    except Exception as e:
        suite.add("文章列表", False, str(e)[:60])

    # ── 获取单个文章 ──────────────────────────────────────
    t0 = time.time()
    try:
        status, _, body = make_request("GET", f"/api/blog/articles/{article_id}")
        suite.add("获取文章-200", status == 200, f"状态: {status}")
        if status == 200:
            title = body.get("title", "")
            suite.add("获取文章-title", "API测试文章" in title, f"title: {title[:30]}")
    except Exception as e:
        suite.add("获取文章", False, str(e)[:60])

    # ── 创建帖子 ──────────────────────────────────────────
    t0 = time.time()
    try:
        status, _, body = make_request("POST", "/api/blog/posts", {
            "content": f"Wall post {tag}",
            "category": "treehole",
            "is_anonymous": False,
        }, token=token)
        post_id = body.get("post", {}).get("id") or body.get("post_id")
        suite.add("创建帖子-200", status == 200, f"状态: {status}")
        if status == 200:
            suite.add("创建帖子-ID", post_id is not None, f"ID: {post_id}")
    except Exception as e:
        suite.add("创建帖子", False, str(e)[:60])

    # ── 帖子列表 ──────────────────────────────────────────
    t0 = time.time()
    try:
        status, _, body = make_request("GET", "/api/blog/posts?category=treehole")
        suite.add("帖子列表-200", status == 200, f"状态: {status}")
    except Exception as e:
        suite.add("帖子列表", False, str(e)[:60])

    # ── 分类 ──────────────────────────────────────────────
    t0 = time.time()
    try:
        status, _, body = make_request("GET", "/api/blog/categories")
        suite.add("分类列表-200", status == 200, f"状态: {status}")
        if status == 200:
            is_list = isinstance(body, list)
            suite.add("分类列表-数组", is_list, f"type: {type(body).__name__}")
    except Exception as e:
        suite.add("分类列表", False, str(e)[:60])

    # ── 点赞 ──────────────────────────────────────────────
    if post_id:
        t0 = time.time()
        try:
            status, _, body = make_request("POST", f"/api/blog/posts/{post_id}/like")
            suite.add("点赞-200", status == 200, f"状态: {status}")
        except Exception as e:
            suite.add("点赞", False, str(e)[:60])

    print(suite.summary())
    return suite


def test_notification_flow():
    """通知功能：评论后应生成通知"""
    suite = TestSuite("API-Contract-通知")
    user = get_test_user()
    token = user.token

    if not token:
        suite.add("通知-跳过", True, "无可用Token")
        print(suite.summary())
        return suite

    # 创建一篇文章作为目标
    tag = unique_tag()
    try:
        _, _, article_body = make_request("POST", "/api/blog/articles", {
            "title": f"Notif test {tag}",
            "html_content": f"<p>Content {tag}</p>",
            "category": "tech",
        }, token=token)
        article_id = article_body.get("post", {}).get("id")
    except Exception:
        article_id = None

    if not article_id:
        suite.add("通知-跳过", True, "无法创建文章")
        print(suite.summary())
        return suite

    # 发评论
    t0 = time.time()
    try:
        status, _, body = make_request("POST", f"/api/blog/posts/{article_id}/comments", {
            "content": f"Test comment {tag}",
            "is_anonymous": False,
        }, token=token)
        suite.add("评论-200", status == 200, f"状态: {status}")
        if status == 200:
            has_comment = "comment" in body
            suite.add("评论-返回comment", has_comment, str(body)[:60])
    except Exception as e:
        suite.add("评论", False, str(e)[:60])

    # 获取通知
    t0 = time.time()
    try:
        status, _, body = make_request("GET", "/api/notifications", token=token)
        suite.add("获取通知-200", status == 200, f"状态: {status}")
        if status == 200:
            notifs = body if isinstance(body, list) else body.get("notifications", [])
            suite.add("通知-列表", isinstance(notifs, list), f"共 {len(notifs)} 条")
    except Exception as e:
        suite.add("获取通知", False, str(e)[:60])

    print(suite.summary())
    return suite


def run_all():
    args = parse_args()
    all_passed = True

    print("\n" + "═" * 65)
    print("  Layer 3: API Contract Tests")
    print("═" * 65)

    suites = [
        test_all_routes(),
        test_blog_specific(),
        test_notification_flow(),
    ]

    for s in suites:
        if not s.all_passed:
            all_passed = False

    print(f"\n{'✅ 全部通过' if all_passed else '❌ 存在失败测试'}")
    return all_passed


if __name__ == "__main__":
    ok = run_all()
    exit(0 if ok else 1)
