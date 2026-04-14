#!/usr/bin/env python3
"""直接测试教务系统登录，排除 WebVPN 问题"""
import urllib.request
import urllib.parse
import http.cookiejar
import re
import sys

STUDENT_ID = "25180002"
TEACH_PASSWORD = "xicmO1-de@zpos"  # 请确认这是正确的教务密码
TEACH_URL = "https://jwxt.webvpn.synu.edu.cn/jwglxt"

# 如果你已经在浏览器登录了这个系统，请手动填写浏览器中的 cookies
# 在浏览器开发者工具 → Network → 任意请求 → Headers → Request Headers → Cookie
COOKIES = ""  # 例如: "rememberMe=xxx; csrftoken=yyy"

def main():
    print(f"学号: {STUDENT_ID}")
    print(f"密码: {TEACH_PASSWORD}")
    print(f"密码 URL编码: {urllib.parse.quote(TEACH_PASSWORD)}")
    print()

    # 创建 cookie jar
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

    # Step 1: GET login page
    print("=== Step 1: GET 登录页 ===")
    req = urllib.request.Request(
        TEACH_URL + "/xtgl/login_slogin.html",
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
    )
    try:
        resp = opener.open(req)
    except Exception as e:
        print(f"GET 失败: {e}")
        sys.exit(1)

    html = resp.read().decode("utf-8")
    print(f"状态: {resp.status}")
    print(f"URL: {resp.url}")
    print(f"Cookies: {[c.name for c in jar]}")

    # Step 2: Extract csrftoken
    print("\n=== Step 2: 提取 csrftoken ===")
    csrf_match = re.search(r'id=["\']csrftoken["\'][^>]*value=["\']([^"\']+)["\']', html)
    csrftoken = ""
    if csrf_match:
        csrftoken = csrf_match.group(1)
        print(f"csrftoken: {csrftoken}")
    else:
        # 尝试从 cookie 获取
        for c in jar:
            if c.name == "csrftoken":
                csrftoken = c.value
                print(f"csrftoken (from cookie): {csrftoken}")
                break
        if not csrftoken:
            print("未找到 csrftoken!")
            print("HTML 前500字符:")
            print(html[:500])
            sys.exit(1)

    # Step 3: POST login
    print("\n=== Step 3: POST 登录 ===")
    form_data = {
        "csrftoken": csrftoken,
        "language": "zh_CN",
        "yhm": STUDENT_ID,
        "mm": TEACH_PASSWORD,
        "ydType": "webvpn"
    }

    encoded_data = urllib.parse.urlencode(form_data)
    print(f"POST data: {encoded_data}")

    post_req = urllib.request.Request(
        TEACH_URL + "/xtgl/login_slogin.html",
        data=encoded_data.encode("utf-8"),
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Content-Type": "application/x-www-form-urlencoded",
            "Referer": TEACH_URL + "/xtgl/login_slogin.html",
            "Origin": TEACH_URL
        }
    )

    try:
        post_resp = opener.open(post_req)
    except urllib.error.HTTPError as e:
        post_resp = e
        print(f"HTTP Error: {e.code}")

    post_html = post_resp.read().decode("utf-8") if hasattr(post_resp, 'read') else ""
    print(f"状态: {post_resp.status if hasattr(post_resp, 'status') else post_resp.code}")
    print(f"URL: {post_resp.url if hasattr(post_resp, 'url') else 'N/A'}")
    print(f"Cookies after POST: {[c.name for c in jar]}")

    # Check for error message
    if post_resp.status == 200:
        print("\n=== 200 响应 - 检查错误信息 ===")
        # 搜索错误关键词
        error_patterns = [
            (r'alert\(["\']([^"\']+)["\']\)', "alert"),
            (r'class=["\']prompt["\'][^>]*>([^<]+)<', "prompt"),
            (r'用户名或密码不正确[^<]*', "密码错误"),
            (r'[密码不正确]', "密码错误关键词"),
        ]
        for pattern, name in error_patterns:
            m = re.search(pattern, post_html)
            if m:
                print(f"发现 {name}: {m.group(0)[:200]}")

        # 打印响应前1000字符
        print(f"\n响应前800字符:\n{post_html[:800]}")

if __name__ == "__main__":
    main()
