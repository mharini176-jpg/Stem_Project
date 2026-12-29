"""Stateful N-consecutive-frame identity validator (IEEE paper default: N=5)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional


@dataclass
class ValidationResult:
    label: Optional[int]
    confidence: float
    matched: bool
    consecutive_count: int
    required_frames: int
    validated: bool
    reason: str

    def to_dict(self) -> dict:
        return {
            "lbphLabel": self.label,
            "confidence": round(self.confidence, 2),
            "matched": self.matched,
            "consecutiveFrames": self.consecutive_count,
            "requiredFrames": self.required_frames,
            "validated": self.validated,
            "reason": self.reason,
        }


@dataclass
class StreamState:
    current_label: Optional[int] = None
    consecutive_count: int = 0
    confidences: list[float] = field(default_factory=list)


class MultiFrameValidator:
    """Requires `required_frames` consecutive matching frames under `confidence_threshold`."""

    def __init__(self, required_frames: int = 5, confidence_threshold: float = 65.0) -> None:
        self.required_frames = max(1, int(required_frames))
        self.confidence_threshold = float(confidence_threshold)
        self._streams: dict[str, StreamState] = {}

    def _get_state(self, stream_id: str) -> StreamState:
        if stream_id not in self._streams:
            self._streams[stream_id] = StreamState()
        return self._streams[stream_id]

    def update(
        self,
        label: Optional[int],
        confidence: float,
        stream_id: str = "default",
    ) -> ValidationResult:
        state = self._get_state(stream_id)

        if label is None or confidence > self.confidence_threshold:
            state.current_label = None
            state.consecutive_count = 0
            state.confidences.clear()
            reason = (
                "No matching face identity detected"
                if label is None
                else f"Confidence distance {confidence:.1f} exceeds threshold {self.confidence_threshold:.1f}"
            )
            return ValidationResult(
                label=label,
                confidence=confidence,
                matched=False,
                consecutive_count=0,
                required_frames=self.required_frames,
                validated=False,
                reason=reason,
            )

        if state.current_label == label:
            state.consecutive_count += 1
            state.confidences.append(confidence)
        else:
            state.current_label = label
            state.consecutive_count = 1
            state.confidences = [confidence]

        avg_conf = sum(state.confidences[-self.required_frames :]) / min(
            len(state.confidences), self.required_frames
        )
        validated = state.consecutive_count >= self.required_frames
        reason = (
            f"Identity confirmed across {state.consecutive_count}/{self.required_frames} consecutive frames"
            if validated
            else f"Validating identity ({state.consecutive_count}/{self.required_frames} consecutive frames)"
        )
        return ValidationResult(
            label=label,
            confidence=avg_conf,
            matched=True,
            consecutive_count=state.consecutive_count,
            required_frames=self.required_frames,
            validated=validated,
            reason=reason,
        )

    def reset(self, stream_id: Optional[str] = None) -> None:
        if stream_id is None:
            self._streams.clear()
        else:
            self._streams.pop(stream_id, None)
