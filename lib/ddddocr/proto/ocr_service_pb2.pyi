from google.protobuf.internal import containers as _containers
from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from collections.abc import Iterable as _Iterable, Mapping as _Mapping
from typing import ClassVar as _ClassVar, Optional as _Optional, Union as _Union

DESCRIPTOR: _descriptor.FileDescriptor

class Empty(_message.Message):
    __slots__ = ()
    def __init__(self) -> None: ...

class RecognizeRequest(_message.Message):
    __slots__ = ("image_data", "png_fix", "probability", "charset_range")
    IMAGE_DATA_FIELD_NUMBER: _ClassVar[int]
    PNG_FIX_FIELD_NUMBER: _ClassVar[int]
    PROBABILITY_FIELD_NUMBER: _ClassVar[int]
    CHARSET_RANGE_FIELD_NUMBER: _ClassVar[int]
    image_data: bytes
    png_fix: bool
    probability: bool
    charset_range: int
    def __init__(self, image_data: _Optional[bytes] = ..., png_fix: bool = ..., probability: bool = ..., charset_range: _Optional[int] = ...) -> None: ...

class DetectRequest(_message.Message):
    __slots__ = ("image_data",)
    IMAGE_DATA_FIELD_NUMBER: _ClassVar[int]
    image_data: bytes
    def __init__(self, image_data: _Optional[bytes] = ...) -> None: ...

class SlideRequest(_message.Message):
    __slots__ = ("target_image", "background_image", "simple_target")
    TARGET_IMAGE_FIELD_NUMBER: _ClassVar[int]
    BACKGROUND_IMAGE_FIELD_NUMBER: _ClassVar[int]
    SIMPLE_TARGET_FIELD_NUMBER: _ClassVar[int]
    target_image: bytes
    background_image: bytes
    simple_target: bool
    def __init__(self, target_image: _Optional[bytes] = ..., background_image: _Optional[bytes] = ..., simple_target: bool = ...) -> None: ...

class RecognizeResponse(_message.Message):
    __slots__ = ("success", "text", "message", "probabilities")
    SUCCESS_FIELD_NUMBER: _ClassVar[int]
    TEXT_FIELD_NUMBER: _ClassVar[int]
    MESSAGE_FIELD_NUMBER: _ClassVar[int]
    PROBABILITIES_FIELD_NUMBER: _ClassVar[int]
    success: bool
    text: str
    message: str
    probabilities: _containers.RepeatedCompositeFieldContainer[CharProbability]
    def __init__(self, success: bool = ..., text: _Optional[str] = ..., message: _Optional[str] = ..., probabilities: _Optional[_Iterable[_Union[CharProbability, _Mapping]]] = ...) -> None: ...

class CharProbability(_message.Message):
    __slots__ = ("character", "confidence")
    CHARACTER_FIELD_NUMBER: _ClassVar[int]
    CONFIDENCE_FIELD_NUMBER: _ClassVar[int]
    character: str
    confidence: float
    def __init__(self, character: _Optional[str] = ..., confidence: _Optional[float] = ...) -> None: ...

class DetectResponse(_message.Message):
    __slots__ = ("success", "message", "boxes")
    SUCCESS_FIELD_NUMBER: _ClassVar[int]
    MESSAGE_FIELD_NUMBER: _ClassVar[int]
    BOXES_FIELD_NUMBER: _ClassVar[int]
    success: bool
    message: str
    boxes: _containers.RepeatedCompositeFieldContainer[BoundingBox]
    def __init__(self, success: bool = ..., message: _Optional[str] = ..., boxes: _Optional[_Iterable[_Union[BoundingBox, _Mapping]]] = ...) -> None: ...

class BoundingBox(_message.Message):
    __slots__ = ("x1", "y1", "x2", "y2")
    X1_FIELD_NUMBER: _ClassVar[int]
    Y1_FIELD_NUMBER: _ClassVar[int]
    X2_FIELD_NUMBER: _ClassVar[int]
    Y2_FIELD_NUMBER: _ClassVar[int]
    x1: int
    y1: int
    x2: int
    y2: int
    def __init__(self, x1: _Optional[int] = ..., y1: _Optional[int] = ..., x2: _Optional[int] = ..., y2: _Optional[int] = ...) -> None: ...

class SlideResponse(_message.Message):
    __slots__ = ("success", "message", "target_x", "target_y")
    SUCCESS_FIELD_NUMBER: _ClassVar[int]
    MESSAGE_FIELD_NUMBER: _ClassVar[int]
    TARGET_X_FIELD_NUMBER: _ClassVar[int]
    TARGET_Y_FIELD_NUMBER: _ClassVar[int]
    success: bool
    message: str
    target_x: int
    target_y: int
    def __init__(self, success: bool = ..., message: _Optional[str] = ..., target_x: _Optional[int] = ..., target_y: _Optional[int] = ...) -> None: ...

class StatusResponse(_message.Message):
    __slots__ = ("service_status", "loaded_models", "enabled_features", "version", "uptime")
    SERVICE_STATUS_FIELD_NUMBER: _ClassVar[int]
    LOADED_MODELS_FIELD_NUMBER: _ClassVar[int]
    ENABLED_FEATURES_FIELD_NUMBER: _ClassVar[int]
    VERSION_FIELD_NUMBER: _ClassVar[int]
    UPTIME_FIELD_NUMBER: _ClassVar[int]
    service_status: str
    loaded_models: _containers.RepeatedScalarFieldContainer[str]
    enabled_features: _containers.RepeatedScalarFieldContainer[str]
    version: str
    uptime: float
    def __init__(self, service_status: _Optional[str] = ..., loaded_models: _Optional[_Iterable[str]] = ..., enabled_features: _Optional[_Iterable[str]] = ..., version: _Optional[str] = ..., uptime: _Optional[float] = ...) -> None: ...

class HealthResponse(_message.Message):
    __slots__ = ("healthy", "message", "timestamp")
    HEALTHY_FIELD_NUMBER: _ClassVar[int]
    MESSAGE_FIELD_NUMBER: _ClassVar[int]
    TIMESTAMP_FIELD_NUMBER: _ClassVar[int]
    healthy: bool
    message: str
    timestamp: float
    def __init__(self, healthy: bool = ..., message: _Optional[str] = ..., timestamp: _Optional[float] = ...) -> None: ...
