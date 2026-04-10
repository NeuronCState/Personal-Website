#!/usr/bin/env python3
"""
ddddocr gRPC 服务
════════════════════════════════════════
替代原有 FastAPI HTTP (8002), 使用 gRPC 与 Go 主服务通信

端口默认 50052, 环境变量 OCR_GRPC_PORT
纯 gRPC 服务，不再监听额外 HTTP 端口
"""

import os
import sys
import signal
import time
import logging
import threading
from pathlib import Path
from concurrent import futures

# 项目根目录
ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "lib"))

# Proto 导入：直接加载 proto 目录，避免触发 ddddocr.__init__ 的重量级依赖链
PROTO_DIR = Path(__file__).resolve().parent / "proto"
sys.path.insert(0, str(PROTO_DIR))

import grpc
import ocr_service_pb2 as pb2
import ocr_service_pb2_grpc as pb2_grpc

logging.basicConfig(
    level=logging.INFO,
    format="[OCR-gRPC] %(asctime)s %(levelname)s %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger(__name__)


class OCRServicer(pb2_grpc.OCRServiceServicer):
    """gRPC OCR 服务实现"""

    def __init__(self):
        import ddddocr

        self._start_time = time.time()
        self._version = "1.6.0"

        # 预加载 OCR 模型（避免首次请求冷启动）
        logger.info("正在预加载 ddddocr 模型...")
        self.ocr = ddddocr.DdddOcr(ocr=True, det=False, show_ad=False)
        self.det = ddddocr.DdddOcr(ocr=False, det=True, show_ad=False)
        self.slide = ddddocr.DdddOcr(ocr=False, det=False, show_ad=False)
        logger.info("✓ ddddocr 全部模型预加载完成")

    # ── Recognize ──

    def Recognize(self, request, context):
        """OCR 文字识别"""
        try:
            image_data = request.image_data
            if not image_data:
                return pb2.RecognizeResponse(
                    success=False, message="image_data 为空"
                )

            if request.charset_range:
                self.ocr.set_ranges(request.charset_range)

            if request.probability:
                result = self.ocr.classification(
                    image_data,
                    png_fix=request.png_fix,
                    probability=True,
                )
                # result 是 dict: {"charsets": [...], "probability": [...]}
                probs = []
                if isinstance(result, dict):
                    chars = result.get("charsets", [])
                    confs = result.get("probability", [])
                    for i, ch in enumerate(chars):
                        conf = confs[i] if i < len(confs) else 0.0
                        probs.append(
                            pb2.CharProbability(character=str(ch), confidence=float(conf))
                        )
                return pb2.RecognizeResponse(
                    success=True, text="", probabilities=probs
                )
            else:
                result = self.ocr.classification(
                    image_data, png_fix=request.png_fix
                )
                return pb2.RecognizeResponse(
                    success=True, text=str(result)
                )

        except Exception as e:
            logger.error(f"Recognize 失败: {e}")
            return pb2.RecognizeResponse(
                success=False, message=f"OCR 失败: {e}"
            )

    # ── Detect ──

    def Detect(self, request, context):
        """目标检测"""
        try:
            image_data = request.image_data
            if not image_data:
                return pb2.DetectResponse(success=False, message="image_data 为空")

            bboxes = self.det.detection(image_data)
            boxes = []
            for box in bboxes:
                if len(box) >= 4:
                    boxes.append(pb2.BoundingBox(
                        x1=int(box[0]), y1=int(box[1]),
                        x2=int(box[2]), y2=int(box[3]),
                    ))

            return pb2.DetectResponse(success=True, boxes=boxes)

        except Exception as e:
            logger.error(f"Detect 失败: {e}")
            return pb2.DetectResponse(success=False, message=str(e))

    # ── SlideMatch ──

    def SlideMatch(self, request, context):
        """滑块匹配"""
        try:
            result = self.slide.slide_match(
                request.target_image,
                request.background_image,
                simple_target=request.simple_target,
            )
            return pb2.SlideResponse(
                success=True,
                target_x=int(result.get("target", [0, 0])[0]),
                target_y=int(result.get("target", [0, 0])[1]),
            )
        except Exception as e:
            logger.error(f"SlideMatch 失败: {e}")
            return pb2.SlideResponse(success=False, message=str(e))

    # ── SlideComparison ──

    def SlideComparison(self, request, context):
        """滑块比较"""
        try:
            result = self.slide.slide_comparison(
                request.target_image,
                request.background_image,
            )
            return pb2.SlideResponse(
                success=True,
                target_x=int(result.get("target", [0, 0])[0]),
                target_y=int(result.get("target", [0, 0])[1]),
            )
        except Exception as e:
            logger.error(f"SlideComparison 失败: {e}")
            return pb2.SlideResponse(success=False, message=str(e))

    # ── GetStatus ──

    def GetStatus(self, request, context):
        loaded = ["ocr", "detection", "slide"]
        return pb2.StatusResponse(
            service_status="running",
            loaded_models=loaded,
            enabled_features=loaded,
            version=self._version,
            uptime=time.time() - self._start_time,
        )

    # ── HealthCheck ──

    def HealthCheck(self, request, context):
        return pb2.HealthResponse(
            healthy=True,
            message="OK",
            timestamp=time.time(),
        )


# ── 主入口 ──

def serve():
    grpc_port = int(os.getenv("OCR_GRPC_PORT", "50052"))
    grpc_host = os.getenv("OCR_GRPC_BIND_HOST", "127.0.0.1")

    # gRPC 服务器
    server = grpc.server(
        futures.ThreadPoolExecutor(max_workers=4),
        options=[
            ("grpc.max_send_message_length", 50 * 1024 * 1024),
            ("grpc.max_receive_message_length", 50 * 1024 * 1024),
            ("grpc.keepalive_permit_without_calls", True),
            ("grpc.http2.min_recv_ping_interval_without_data_ms", 5000),
        ],
    )

    servicer = OCRServicer()
    pb2_grpc.add_OCRServiceServicer_to_server(servicer, server)
    server.add_insecure_port(f"{grpc_host}:{grpc_port}")
    server.start()
    logger.info(f"✓ gRPC OCR 服务已启动 ({grpc_host}:{grpc_port})")

    # 优雅退出
    stop_event = threading.Event()

    def _shutdown(signum, frame):
        logger.info("收到停止信号，正在关闭...")
        server.stop(grace=5)
        stop_event.set()

    signal.signal(signal.SIGINT, _shutdown)
    signal.signal(signal.SIGTERM, _shutdown)

    logger.info("OCR gRPC 服务就绪，等待请求...")
    stop_event.wait()
    logger.info("OCR gRPC 服务已停止")


if __name__ == "__main__":
    serve()
