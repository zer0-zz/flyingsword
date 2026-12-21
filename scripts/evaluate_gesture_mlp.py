"""Evaluate the saved four-gesture model on HaGRIDv2 or CapturePanel clips."""

import argparse
import json
from collections import Counter
from pathlib import Path

import torch

from train_gesture_mlp import LABELS, ROOT, metrics


@torch.inference_mode()
def predict(model, hands):
    points = torch.tensor(hands, dtype=torch.float32)
    if points.shape != (len(hands), 21, 2) or not torch.isfinite(points).all():
        raise ValueError("Expected 21 finite xy pairs per frame")
    logits = model(points)
    if logits.shape != (len(hands), len(LABELS)) or not torch.isfinite(logits).all():
        raise ValueError("Invalid model output")
    return logits.argmax(1)


def evaluate_test(model):
    path = ROOT / "data/hagridv2_gestures/test.jsonl"
    with path.open(encoding="utf-8") as file:
        rows = [json.loads(line) for line in file]
    targets = torch.tensor([LABELS.index(row["label"]) for row in rows])
    predictions = predict(model, [row["landmarks"] for row in rows])
    result = metrics(targets, predictions)
    print(f"Correct: {(targets == predictions).sum().item()}/{len(rows)}")
    print(f"Accuracy: {result['accuracy']:.3%}   Macro F1: {result['macro_f1']:.6f}")
    print("Rows = actual, columns = predicted:", *LABELS)
    for label, counts in zip(LABELS, result["confusion_matrix"]):
        print(f"{label:6} {counts}")
    for index in (targets != predictions).nonzero().flatten().tolist():
        row = rows[index]
        print(f"{row['id']}: {row['label']} -> {LABELS[predictions[index].item()]}")


def evaluate_clips(model, directory):
    files = sorted(directory.glob("*.json"))
    if not files:
        raise SystemExit(f"No CapturePanel JSON clips found in {directory}")
    for path in files:
        clip = json.loads(path.read_text(encoding="utf-8"))
        label = clip["label"]
        if not clip["frames"] or label not in [*LABELS, "other"]:
            raise ValueError(f"{path}: empty clip or unsupported label")
        hands = [
            [[point["x"], point["y"]] for point in frame["landmarks"]]
            for frame in clip["frames"]
        ]
        counts = Counter(LABELS[i] for i in predict(model, hands).tolist())
        print(f"{path.name} | label={label} | predictions={dict(counts)}")
        if label == "other":
            print("  Outside the four trained classes; excluded from accuracy.")
        else:
            print(f"  Correct frames: {counts[label]}/{len(hands)} ({counts[label]/len(hands):.2%})")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--clips", type=Path, help="Directory of exported CapturePanel JSON files")
    args = parser.parse_args()
    path = ROOT / "artifacts/gesture_mlp/gesture_mlp.pt"
    model = torch.jit.load(str(path), map_location="cpu").eval()
    if args.clips is None:
        evaluate_test(model)
    else:
        evaluate_clips(model, args.clips)


if __name__ == "__main__":
    main()
