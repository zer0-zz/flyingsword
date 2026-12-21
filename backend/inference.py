"""Run the exported TorchScript model on raw MediaPipe image coordinates."""

import math
from pathlib import Path

import torch

from scripts.train_gesture_mlp import LABELS


class GestureClassifier:
    def __init__(self, model_path: Path):
        self.model = torch.jit.load(str(model_path), map_location="cpu").eval()
        # Warm up TorchScript before accepting the first camera frame.
        with torch.inference_mode():
            logits = self.model(torch.zeros(1, 21, 2))
            if logits.shape != (1, len(LABELS)):
                raise ValueError("Expected a four-class gesture model")

    @torch.inference_mode()
    def predict(self, landmarks: list[tuple[float, float]]) -> tuple[str, float]:
        if math.dist(landmarks[0], landmarks[9]) < 1e-6:
            return "unknown", 0.0

        # The exported model already aligns and scales each hand.
        points = torch.tensor([landmarks], dtype=torch.float32)
        scores = self.model(points)[0].softmax(dim=0)
        confidence, index = scores.max(dim=0)
        if not math.isfinite(confidence.item()):
            return "unknown", 0.0
        return LABELS[index.item()], confidence.item()
