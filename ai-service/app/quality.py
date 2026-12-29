"""Image decoding and quality assessment utilities."""

from __future__ import annotations

import base64
import io
from typing import Tuple

import numpy as np
from PIL import Image


def decode_base64_image(data_uri: str) -> Image.Image:
    if not data_uri:
        raise ValueError("Empty image payload")
    raw = data_uri.split(",", 1)[1] if "," in data_uri else data_uri
    img_bytes = base64.b64decode(raw)
    return Image.open(io.BytesIO(img_bytes)).convert("RGB")


def assess_image_quality(gray: np.ndarray) -> Tuple[float, dict]:
    """Compute brightness, contrast, sharpness (Laplacian-like variance), and composite quality score (0-100)."""
    if gray.size == 0:
        return 0.0, {"brightness": 0.0, "contrast": 0.0, "sharpness": 0.0, "ok": False}

    arr = gray.astype(np.float32)
    brightness = float(np.mean(arr))
    contrast = float(np.std(arr))

    # Discrete Laplacian approximation using NumPy slicing (no OpenCV required).
    if arr.shape[0] >= 3 and arr.shape[1] >= 3:
        lap = (
            -4.0 * arr[1:-1, 1:-1]
            + arr[:-2, 1:-1]
            + arr[2:, 1:-1]
            + arr[1:-1, :-2]
            + arr[1:-1, 2:]
        )
        sharpness = float(np.var(lap))
    else:
        sharpness = 0.0

    # Score components normalized to 0..100.
    bright_score = max(0.0, 100.0 - abs(brightness - 128.0) * 0.85)
    contrast_score = min(100.0, (contrast / 55.0) * 100.0)
    sharp_score = min(100.0, (sharpness / 250.0) * 100.0)
    composite = round(0.35 * bright_score + 0.30 * contrast_score + 0.35 * sharp_score, 1)

    metrics = {
        "brightness": round(brightness, 1),
        "contrast": round(contrast, 1),
        "sharpness": round(sharpness, 1),
        "qualityScore": composite,
        "ok": composite >= 35.0,
    }
    return composite, metrics
