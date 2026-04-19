# STEP-06 — OCR: Replace Python/ddddocr with Pure Go Solution

> **Goal**: Remove Python OCR runtime dependency，实现零外部依赖的纯 Go 部署。

**Last Updated**: 2026-04-19

---

## 1. 现状

### 当前架构
```
Go (teach.go)
  → exec.Command("python3", "lib/ddddocr/demo.py", ...)
    → Python 进程启动慢（~500ms）
    → ddddocr ONNX 推理（ddddocr v5 beta）
      → 返回验证码结果
```

### 问题
- Python 进程冷启动 ~500ms，每次识别都有延迟
- 需要用户机器装 Python 3.8+ 和 ddddocr 依赖
- Docker 部署时要装 Python + ONNX Runtime，镜像大
- 进程管理复杂（超时杀进程、stderr 采集）

### 当前 Python OCR 入口
`lib/ddddocr/demo.py` — 接收图片路径，返回识别结果（纯数字/字母）。

---

## 2. 目标方案

### 方案 A（推荐）：Pure Go OCR — `go-ocr` / `goke`
用纯 Go 实现，零外部依赖：

```go
import "github.com/otiai10/goke"

result, err := goke.Recognize(imgPath)
// 返回纯数字/字母验证码
```

**优点**：Go 直接调用，无进程开销，部署零依赖
**缺点**：中文识别效果可能不如 ddddocr（但教务验证码是纯数字/字母，够用）

### 方案 B：Go + ONNX Runtime (`onnxruntime-go`)
```go
import "github.com/otiai10/onnxruntime-go"
// 加载 lib/ddddocr/ 里的 ONNX 模型
// 缺点：ONNX Runtime 库引入复杂
```

### 方案 C：自训练小型模型
用 `lib/ddddocr/` 里的 ONNX 模型 + `onnxruntime-go` 封装，纯 Go 调用。

---

## 3. 实现步骤

### Step 6.1 — 调研现有 Go OCR 库
- [ ] 调研 `github.com/otiai10/goke`（纯 Go OCR）
- [ ] 调研 `github.com/otiai10/onnxruntime-go`（ONNX Runtime Go binding）
- [ ] 用实际验证码图片测试准确率
- [ ] 选定方案（推荐方案 A goke）

### Step 6.2 — 创建 Go OCR 封装
- [ ] 创建 `apps/go-server/ocr.go`
- [ ] 实现 `RecognizeCaptcha(imagePath string) (string, error)`
- [ ] 保持与当前 `demo.py` 相同的输入输出接口

### Step 6.3 — 替换 teach.go 调用
- [ ] `teach.go` 里的 `exec.Command("python3", ...)` 替换为 `ocr.RecognizeCaptcha(path)`
- [ ] 删除 `lib/ddddocr/demo.py`（Python OCR 入口）
- [ ] 保留 `lib/ddddocr/*.onnx` 模型文件（方案 C 才需要）

### Step 6.4 — 测试
- [ ] 用真实教务系统验证码图片测试识别率
- [ ] 测试 WebVPN 登录流程端到端
- [ ] 对比 Python 版本和 Go 版本的识别速度

---

## 4. 验收标准

- [ ] `go build` 成功，OCR 库正确链接
- [ ] 教务登录页面验证码识别正常（准确率 ≥ 90%）
- [ ] 无 Python 依赖，`./personal-website` 二进制独立运行
- [ ] 识别速度 < 200ms（去除 Python 冷启动后应显著提升）

---

## 5. 注意事项

### 教务验证码特点
- 纯数字（部分有字母）
- 4-6 位
- 干扰线/噪声较多
- 场景：不需要中文识别，方案 A 完全够用

### 备选：远程 OCR 服务
如果 Go OCR 效果不佳，可以保留 Python OCR 作为 fallback：
```go
// 先试 Go OCR
result, err := goke.Recognize(path)
if err != nil {
    // fallback 到 Python
    result = callPythonOCR(path)
}
```

### 性能对比目标
| 方案 | 预计延迟 |
|------|---------|
| Python exec（当前） | ~500ms 冷启动 |
| Pure Go goke | ~50ms |
| Go + ONNX Runtime | ~100ms |
