#!/usr/bin/env python3
"""
test_all.py — 统一测试入口
用法:
    python test_all.py                    # 全部测试
    python test_all.py --layers 1        # 只测传输层
    python test_all.py --layers 1,2      # 传输层+认证
    python test_all.py --base-url=http://localhost:8080
    python test_all.py --no-e2e           # 跳过 E2E（无浏览器时）
"""
import subprocess
import sys
import os

# 项目根目录
ROOT = os.path.dirname(os.path.abspath(__file__))

LAYERS = {
    "1": ("test_transport.py",     "Layer 1: HTTP 传输层 (CORS/CSRF/限流/安全头)"),
    "2": ("test_auth_flow.py",    "Layer 2: 认证流程 (注册/登录/Token)"),
    "3": ("test_api_contract.py", "Layer 3: API 契约 (自动发现路由)"),
    "4": ("test_e2e_semantic.py", "Layer 4: E2E 语义测试 (Playwright)"),
}

def run_tests(layer_name: str, script: str) -> bool:
    """Run a test script and return True if all passed."""
    path = os.path.join(ROOT, script)
    if not os.path.exists(path):
        print(f"⚠️  {layer_name}: {script} 不存在，跳过")
        return True

    print(f"\n{'='*65}")
    print(f"  {layer_name}")
    print(f"{'='*65}")

    try:
        result = subprocess.run(
            [sys.executable, path] + sys.argv[1:],
            cwd=ROOT,
            env={**os.environ, "TEST_HEADLESS": "1"},
        )
        return result.returncode == 0
    except Exception as e:
        print(f"❌ 运行失败: {e}")
        return False


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Website Test Suite — Unified Runner")
    parser.add_argument("--layers", default="1,2,3,4",
                        help="运行哪些层，如 --layers=1,2 或 --layers=1")
    parser.add_argument("--base-url", default="http://localhost:8080",
                        help="网站根 URL")
    parser.add_argument("--skip-e2e", action="store_true",
                        help="跳过 E2E 测试（无浏览器时）")
    parser.add_argument("--username", help="测试账号")
    parser.add_argument("--password", help="测试密码")
    parser.add_argument("--student-id", help="测试学号")
    parser.add_argument("--teach-pass", help="教务密码")
    args, unknown = parser.parse_known_args()

    # 设置环境变量
    env = {
        **os.environ,
        "TEST_BASE_URL": args.base_url,
        "TEST_HEADLESS": "1",
    }
    if args.username:
        env["TEST_USERNAME"] = args.username
    if args.password:
        env["TEST_PASSWORD"] = args.password
    if args.student_id:
        env["TEST_STUDENT_ID"] = args.student_id
    if args.teach_pass:
        env["TEST_TEACH_PASS"] = args.teach_pass

    layers = args.layers.split(",")
    if args.skip_e2e and "4" in layers:
        layers.remove("4")

    print(f"""
╔══════════════════════════════════════════════════════════╗
║          Website Test Suite — 分层测试                   ║
╠══════════════════════════════════════════════════════════╣
║  Base URL: {args.base_url:<47}║
║  Layers:   {','.join(layers):<47}║
╚══════════════════════════════════════════════════════════╝
    """)

    results = {}
    for layer_id in sorted(layers):
        if layer_id not in LAYERS:
            print(f"⚠️  未知层级: {layer_id}")
            continue
        script, name = LAYERS[layer_id]
        print(f"\n▶ {name}")
        ok = run_tests(name, script)
        results[layer_id] = ok

    # 汇总
    print(f"\n\n{'='*65}")
    print("  测试汇总")
    print(f"{'='*65}")
    for lid, ok in results.items():
        name = LAYERS.get(lid, lid)
        print(f"  {'✅' if ok else '❌'} {name}")
    print(f"{'='*65}")

    all_ok = all(results.values())
    print(f"\n{'🎉 全部测试通过' if all_ok else '❌ 存在失败测试'}")
    return 0 if all_ok else 1


if __name__ == "__main__":
    sys.exit(main())
