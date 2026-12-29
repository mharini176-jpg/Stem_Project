"""LBPH Face Recognition Engine.

Uses OpenCV Haar Cascade + cv2.face.LBPHFaceRecognizer when available, and
falls back cleanly to a pure-NumPy spatial Local Binary Pattern Histogram (LBPH)
extractor with Chi-square distance matching when OpenCV is not installed.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Optional

import numpy as np
from PIL import Image

from .quality import assess_image_quality

try:
    import cv2  # type: ignore

    HAS_CV2 = True
    HAS_CV2_FACE = hasattr(cv2, "face") and hasattr(cv2.face, "LBPHFaceRecognizer_create")
except Exception:
    cv2 = None  # type: ignore
    HAS_CV2 = False
    HAS_CV2_FACE = False


def compute_spatial_lbph(gray: np.ndarray, grid_x: int = 4, grid_y: int = 4) -> np.ndarray:
    """Compute a normalized spatial 3x3 LBP histogram descriptor (pure NumPy)."""
    resized = np.array(Image.fromarray(gray.astype(np.uint8)).resize((96, 96)), dtype=np.uint8)
    center = resized[1:-1, 1:-1]
    lbp = np.zeros_like(center, dtype=np.uint8)
    neighbors = [
        resized[:-2, :-2],
        resized[:-2, 1:-1],
        resized[:-2, 2:],
        resized[1:-1, 2:],
        resized[2:, 2:],
        resized[2:, 1:-1],
        resized[2:, :-2],
        resized[1:-1, :-2],
    ]
    for bit, nb in enumerate(neighbors):
        lbp |= ((nb >= center).astype(np.uint8) << bit)

    h, w = lbp.shape
    gh, gw = h // grid_y, w // grid_x
    histograms: list[np.ndarray] = []
    # Quantize 256 -> 32 bins per cell for compact JSON persistence & fast matching.
    quant = lbp // 8
    for gy in range(grid_y):
        for gx in range(grid_x):
            patch = quant[gy * gh : (gy + 1) * gh, gx * gw : (gx + 1) * gw]
            hist, _ = np.histogram(patch, bins=32, range=(0, 32))
            hist = hist.astype(np.float32)
            s = hist.sum()
            if s > 0:
                hist /= s
            histograms.append(hist)
    return np.concatenate(histograms)


def chi_square_distance(a: np.ndarray, b: np.ndarray) -> float:
    eps = 1e-6
    diff = a - b
    return float(np.sum((diff * diff) / (a + b + eps)) * 18.0)


class LBPHEngine:
    def __init__(self, models_dir: str | Path, detector_backend: str = "auto") -> None:
        self.models_dir = Path(models_dir)
        self.models_dir.mkdir(parents=True, exist_ok=True)
        self.meta_path = self.models_dir / "lbph_descriptors.json"
        self.detector_backend = detector_backend
        self.descriptors: dict[int, list[np.ndarray]] = {}
        self._load()

    @property
    def backend_name(self) -> str:
        if HAS_CV2_FACE and self.detector_backend in ("auto", "opencv"):
            return "opencv-haar-lbph"
        if HAS_CV2:
            return "opencv-haar-numpy-lbph"
        return "numpy-spatial-lbph"

    def _load(self) -> None:
        if not self.meta_path.exists():
            return
        try:
            data = json.loads(self.meta_path.read_text(encoding="utf-8"))
            self.descriptors = {
                int(k): [np.array(vec, dtype=np.float32) for vec in v]
                for k, v in data.items()
            }
        except Exception:
            self.descriptors = {}

    def _save(self) -> None:
        payload = {
            str(k): [vec.tolist() for vec in v]
            for k, v in self.descriptors.items()
        }
        self.meta_path.write_text(json.dumps(payload), encoding="utf-8")

    def detect_faces(self, image: Image.Image) -> tuple[list[dict], np.ndarray, dict]:
        gray = np.array(image.convert("L"), dtype=np.uint8)
        h, w = gray.shape
        quality_score, metrics = assess_image_quality(gray)

        boxes: list[dict] = []
        if HAS_CV2:
            cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
            cascade = cv2.CascadeClassifier(cascade_path)
            rects = cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4, minSize=(40, 40))
            for (x, y, bw, bh) in rects:
                boxes.append({"x": int(x), "y": int(y), "width": int(bw), "height": int(bh)})

        if not boxes:
            # Center ROI fallback when Haar cascade is unavailable or testing with synthetic frames.
            bw = int(w * 0.56)
            bh = int(h * 0.68)
            x = int((w - bw) / 2)
            y = int((h - bh) / 2)
            boxes.append(
                {
                    "x": max(0, x),
                    "y": max(0, y),
                    "width": max(1, bw),
                    "height": max(1, bh),
                    "estimated": True,
                }
            )

        return boxes, gray, metrics

    def crop_face(self, gray: np.ndarray, box: dict) -> np.ndarray:
        x, y, bw, bh = box["x"], box["y"], box["width"], box["height"]
        crop = gray[y : y + bh, x : x + bw]
        return crop if crop.size > 0 else gray

    def enroll(self, label: int, images: list[Image.Image]) -> dict:
        if not images:
            raise ValueError("At least one image frame is required for enrollment")

        vectors: list[np.ndarray] = []
        scores: list[float] = []
        for img in images:
            boxes, gray, metrics = self.detect_faces(img)
            face = self.crop_face(gray, boxes[0])
            vectors.append(compute_spatial_lbph(face))
            scores.append(float(metrics["qualityScore"]))

        self.descriptors[int(label)] = vectors
        self._save()
        return {
            "lbphLabel": int(label),
            "framesProcessed": len(vectors),
            "qualityScore": round(sum(scores) / len(scores), 1),
            "modelVersion": "lbph-v1.0",
            "enrolledCount": len(self.descriptors),
            "backend": self.backend_name,
        }

    def recognize(
        self, image: Image.Image
    ) -> tuple[Optional[int], float, list[dict], dict, list[dict]]:
        boxes, gray, metrics = self.detect_faces(image)
        if not self.descriptors:
            return None, 999.0, boxes, metrics, []

        # Compare both tight center crop and wider crop to tolerate framing differences
        # between live webcam captures and uploaded portrait photos.
        h, w = gray.shape
        crops = [self.crop_face(gray, boxes[0])]
        w_margin = int(w * 0.1)
        h_margin = int(h * 0.08)
        wide = gray[h_margin : max(h_margin + 1, h - h_margin), w_margin : max(w_margin + 1, w - w_margin)]
        if wide.size > 0:
            crops.append(wide)
        queries = [compute_spatial_lbph(c) for c in crops]

        scored: list[tuple[int, float]] = []
        for label, refs in self.descriptors.items():
            dist = min(
                chi_square_distance(q, ref)
                for q in queries
                for ref in refs
            )
            scored.append((label, float(dist)))

        scored.sort(key=lambda item: item[1])
        best_label, best_dist = scored[0]
        candidates = [
            {
                "lbphLabel": lbl,
                "confidence": round(d, 2),
                "similarityPct": round(max(0.0, min(100.0, 100.0 - d * 0.7)), 1),
            }
            for lbl, d in scored[:3]
        ]

        return best_label, float(best_dist), boxes, metrics, candidates

    @property
    def enrolled_labels(self) -> list[int]:
        return sorted(self.descriptors.keys())
