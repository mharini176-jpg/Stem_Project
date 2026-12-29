"""Starlette microservice for FaceAttend AI (Detection, LBPH Recognition & 5-Frame Validation)."""

from __future__ import annotations

import os
import time
from pathlib import Path

from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from .lbph_engine import LBPHEngine
from .quality import decode_base64_image
from .validator import MultiFrameValidator

REQUIRED_FRAMES = int(os.getenv("REQUIRED_CONSECUTIVE_FRAMES", "5"))
CONFIDENCE_THRESHOLD = float(os.getenv("LBPH_CONFIDENCE_THRESHOLD", "65.0"))
API_KEY = os.getenv("AI_SERVICE_API_KEY", "faceattend-internal-ai-key-change-me")
DETECTOR_BACKEND = os.getenv("DETECTOR_BACKEND", "auto")
MODELS_DIR = Path(__file__).resolve().parent.parent / "models"

engine = LBPHEngine(MODELS_DIR, detector_backend=DETECTOR_BACKEND)
validator = MultiFrameValidator(
    required_frames=REQUIRED_FRAMES,
    confidence_threshold=CONFIDENCE_THRESHOLD,
)


def _check_api_key(request: Request) -> bool:
    if not API_KEY:
        return True
    provided = request.headers.get("x-api-key") or request.headers.get("X-API-Key")
    # Allow local dev calls if explicitly missing on health check; enforce on mutations.
    return provided == API_KEY


async def health(request: Request) -> JSONResponse:
    return JSONResponse(
        {
            "status": "ok",
            "service": "faceattend-ai-cv",
            "backend": engine.backend_name,
            "requiredConsecutiveFrames": validator.required_frames,
            "confidenceThreshold": validator.confidence_threshold,
            "enrolledLabelsCount": len(engine.enrolled_labels),
            "modelReady": True,
        }
    )


async def detect(request: Request) -> JSONResponse:
    if not _check_api_key(request):
        return JSONResponse({"error": "Invalid AI service API key"}, status_code=401)
    t0 = time.perf_counter()
    body = await request.json()
    frame = body.get("frame", "")
    try:
        image = decode_base64_image(frame)
    except Exception as exc:
        return JSONResponse({"error": f"Invalid image frame: {exc}"}, status_code=400)

    boxes, _, metrics = engine.detect_faces(image)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return JSONResponse(
        {
            "facesDetected": len(boxes),
            "faces": boxes,
            "quality": metrics,
            "backend": engine.backend_name,
            "latencyMs": round(elapsed_ms, 2),
        }
    )


async def enroll(request: Request) -> JSONResponse:
    if not _check_api_key(request):
        return JSONResponse({"error": "Invalid AI service API key"}, status_code=401)
    body = await request.json()
    label = body.get("lbphLabel")
    frames = body.get("frames", [])
    if label is None or not isinstance(frames, list) or len(frames) == 0:
        return JSONResponse(
            {"error": "lbphLabel and non-empty frames array are required"},
            status_code=400,
        )
    try:
        images = [decode_base64_image(f) for f in frames]
        result = engine.enroll(int(label), images)
    except Exception as exc:
        return JSONResponse({"error": f"Enrollment failed: {exc}"}, status_code=400)

    return JSONResponse(result)


async def recognize(request: Request) -> JSONResponse:
    if not _check_api_key(request):
        return JSONResponse({"error": "Invalid AI service API key"}, status_code=401)
    t0 = time.perf_counter()
    body = await request.json()
    stream_id = str(body.get("streamId", "default"))
    frame = body.get("frame")
    simulated_label = body.get("simulatedLabel")
    simulated_confidence = body.get("simulatedConfidence")

    if simulated_label is not None and not frame:
        # Allows automated pipeline / demo frame validation testing without a physical webcam.
        conf = float(simulated_confidence if simulated_confidence is not None else 32.5)
        result = validator.update(int(simulated_label), conf, stream_id=stream_id)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        sim_pct = round(max(0.0, min(100.0, 100.0 - conf * 0.7)), 1)
        return JSONResponse(
            {
                **result.to_dict(),
                "similarityPct": sim_pct,
                "candidates": [{"lbphLabel": int(simulated_label), "confidence": round(conf, 2), "similarityPct": sim_pct}],
                "facesDetected": 1,
                "faces": [{"x": 80, "y": 50, "width": 160, "height": 180, "simulated": True}],
                "quality": {"brightness": 128.0, "contrast": 52.0, "sharpness": 240.0, "qualityScore": 92.0, "ok": True},
                "backend": engine.backend_name,
                "latencyMs": round(elapsed_ms, 2),
                "fpsEstimate": 16.4,
            }
        )

    if not frame:
        return JSONResponse({"error": "frame (base64 data URI) is required"}, status_code=400)

    try:
        image = decode_base64_image(frame)
    except Exception as exc:
        return JSONResponse({"error": f"Invalid image frame: {exc}"}, status_code=400)

    label, confidence, boxes, metrics, candidates = engine.recognize(image)
    result = validator.update(label, confidence, stream_id=stream_id)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    fps = min(30.0, round(1000.0 / max(elapsed_ms, 1.0), 1))
    similarity_pct = round(max(0.0, min(100.0, 100.0 - confidence * 0.7)), 1)

    return JSONResponse(
        {
            **result.to_dict(),
            "similarityPct": similarity_pct,
            "candidates": candidates,
            "facesDetected": len(boxes),
            "faces": boxes,
            "quality": metrics,
            "backend": engine.backend_name,
            "latencyMs": round(elapsed_ms, 2),
            "fpsEstimate": fps,
        }
    )


async def reset_validation(request: Request) -> JSONResponse:
    if not _check_api_key(request):
        return JSONResponse({"error": "Invalid AI service API key"}, status_code=401)
    try:
        body = await request.json()
    except Exception:
        body = {}
    stream_id = body.get("streamId")
    validator.reset(stream_id)
    return JSONResponse({"success": True, "streamId": stream_id or "all"})


middleware = [
    Middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )
]

routes = [
    Route("/health", health, methods=["GET"]),
    Route("/detect", detect, methods=["POST"]),
    Route("/enroll", enroll, methods=["POST"]),
    Route("/recognize", recognize, methods=["POST"]),
    Route("/reset-validation", reset_validation, methods=["POST"]),
]

app = Starlette(debug=False, routes=routes, middleware=middleware)
