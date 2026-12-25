"""Run saved gesture classifiers on raw MediaPipe image coordinates."""

import math
from pathlib import Path

import torch
import joblib

from scripts.train_gesture_mlp import LABELS, normalize_landmarks


class TorchGestureClassifier:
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


class SVMGestureClassifier:
    def __init__(self, model_path: Path):
        self.model = joblib.load(model_path)
        if list(self.model.classes_) != list(range(len(LABELS))):
            raise ValueError("Expected a calibrated four-class SVM model")

    def predict(self, landmarks: list[tuple[float, float]]) -> tuple[str, float]:
        if math.dist(landmarks[0], landmarks[9]) < 1e-6:
            return "unknown", 0.0
        points = torch.tensor([landmarks], dtype=torch.float32)
        features = normalize_landmarks(points).flatten(1).numpy()
        scores = self.model.predict_proba(features)[0]
        index = int(scores.argmax())
        return LABELS[index], float(scores[index])
