#!/bin/bash
# 调试教务系统登录 - 需要先确保 WebVPN 登录成功

# 设置参数
STUDENT_ID="25180002"
TEACH_PASSWORD="xicmO1-de@zpos"
TEACH_URL="https://jwxt.webvpn.synu.edu.cn/jwglxt"

echo "=== Step 1: 获取登录页 ==="
# 这里需要先有 WebVPN session 的 cookie
# 如果你在浏览器已登录，可以导出 cookie 来测试

echo "请在浏览器开发者工具中："
echo "1. 登录 https://jwxt.webvpn.synu.edu.cn/jwglxt/xtgl/login_slogin.html"
echo "2. 打开 Network 标签"
echo "3. 手动 POST /xtgl/login_slogin.html (填写正确的表单数据)"
echo "4. 查看 Response Headers 和 Body"

echo ""
echo "=== 可能的问题 ==="
echo "1. 密码中的特殊字符 @ 在 URL form encoding 中需要特别处理"
echo "2. csrftoken 每次请求都会变，需要从最新页面获取"
echo "3. ydType=webvpn 参数可能不正确"
