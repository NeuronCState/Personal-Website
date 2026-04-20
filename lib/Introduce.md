# lib/ 目录说明

> 本目录存放第三方库源码（非 npm/go mod 管理），为项目运行时依赖但不需要编译的组件。

---

## lib/ddddocr

**用途**：WebVPN 教务登录时的图形验证码识别（OCR）。

**工作原理**：
- Go 后端（`webvpn.go` / `ocr.go`）通过 `exec.Command` 调用 Python 解释器
- Python 脚本调用 `ddddocr` 进行 ONNX 推理
- 识别结果返回给 Go，再提交给教务系统

**目录结构**：
```
lib/ddddocr/
├── __init__.py           # ddddocr 包初始化
├── __main__.py           # CLI 入口（可直接 `python -m ddddocr` 测试）
├── onnx/                  # ONNX 模型文件（*.onnx，已被 .gitignore 排除）
└── ...                    # ddddocr 依赖的其他 .py 文件
```

**调用示例**（参考 `ocr.go`）：
```python
# 伪代码
import ddddocr
ocr = ddddocr.DdddOcr(show_ad=False)
with open("captcha.png", "rb") as f:
    res = ocr.classification(f.read())
print(res)
```

**注意事项**：
- `onnx/` 下的 `.onnx` 模型文件未入库（大于 100MB），需从原始项目获取
- Python 依赖见根目录 `requirements.txt`
- 无 Python 环境时，OCR 功能降级为手动输入验证码

---

## lib/rife_source

**用途**：RIFE 插帧算法源码（额外恢复的碎片，目前为保留状态，未集成进主项目）。

**目录结构**：
```
lib/rife_source/
├── ...                    # RIFE 源码文件
└── .git/                  # 有独立 git 历史
```

**状态**：⚠️ 保留待定，未被项目其他部分引用。

---

## 共同规范

| 项目 | 说明 |
|------|------|
| **来源** | 从原始项目碎片恢复，非标准包管理器 |
| **修改** | 如需修改，建议 fork 后通过 submodule 或 copy 更新 |
| **ONNX 模型** | 大文件，`.gitignore` 中已排除 `*.onnx`，需手动补充 |
| **Python 环境** | 需要 Python 3.8+，`pip install -r requirements.txt` |
