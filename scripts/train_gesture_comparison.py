"""Train RBF-SVM and landmark-axis CNN, then compare with the saved MLP."""

import argparse
import json
from itertools import product
from pathlib import Path
from tempfile import TemporaryDirectory

import joblib
import sklearn
import torch
from sklearn.svm import SVC
from torch import nn

from train_gesture_mlp import (
    LABELS,
    ROOT,
    RULE_OUTPUTS,
    load_data,
    metrics,
    normalize_landmarks,
    rule_prediction,
    train,
)


class GestureCNN(nn.Module):
    """Convolve over the 21 MediaPipe landmarks of a single frame."""

    def __init__(self):
        super().__init__()
        self.network = nn.Sequential(
            nn.Conv1d(2, 32, kernel_size=3, padding=1),
            nn.ReLU(),
            nn.Conv1d(32, 64, kernel_size=3, padding=1),
            nn.ReLU(),
            nn.Flatten(),
            nn.Linear(64 * 21, 64),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(64, len(LABELS)),
        )

    def forward(self, points: torch.Tensor) -> torch.Tensor:
        channels = normalize_landmarks(points).transpose(1, 2)
        return self.network(channels)


def svm_features(points):
    return normalize_landmarks(points).flatten(1).numpy()


def train_svm(train_data, val_data):
    inputs, targets = train_data
    val_inputs, val_targets = val_data
    features = svm_features(inputs)
    val_features = svm_features(val_inputs)
    trials = []
    best_score = -1.0
    for cost, gamma in product((0.1, 1.0, 10.0, 100.0), ("scale", 0.01, 0.1)):
        model = SVC(kernel="rbf", C=cost, gamma=gamma)
        model.fit(features, targets.numpy())
        predicted = torch.from_numpy(model.predict(val_features))
        score = metrics(val_targets, predicted)["macro_f1"]
        trials.append({"C": cost, "gamma": gamma, "val_macro_f1": score})
        print(f"SVM C={cost} gamma={gamma} val_macro_f1={score:.6f}")
        if score > best_score:
            best_score = score
            best_model = model
            best_trial = trials[-1]
    # Calibrate the chosen model so the live UI can show SVM confidence too.
    best_model = SVC(
        kernel="rbf",
        C=best_trial["C"],
        gamma=best_trial["gamma"],
        probability=True,
        random_state=42,
    )
    best_model.fit(features, targets.numpy())
    return best_model, {"best": best_trial, "trials": trials}


@torch.inference_mode()
def compare(directory, mlp, test_data):
    points, targets = test_data
    cnn = torch.jit.load(str(directory / "gesture_cnn.pt"), map_location="cpu").eval()
    svm = joblib.load(directory / "gesture_svm.joblib")
    predictions = {
        "mlp": mlp(points.float()).argmax(1),
        "svm": torch.from_numpy(svm.predict(svm_features(points))),
        "cnn": cnn(points.float()).argmax(1),
    }
    results = {name: metrics(targets, pred) for name, pred in predictions.items()}
    rules = [RULE_OUTPUTS.index(rule_prediction(hand)) for hand in points.tolist()]
    results["rules"] = metrics(targets, torch.tensor(rules), RULE_OUTPUTS)
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--epochs", type=int, default=40, help="CNN epochs")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", type=Path, default=ROOT / "artifacts/gesture_comparison")
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error("--epochs must be positive")

    torch.manual_seed(args.seed)
    torch.set_num_threads(1)
    mlp_path = ROOT / "artifacts/gesture_mlp/gesture_mlp.pt"
    if not mlp_path.is_file():
        parser.error("Run scripts/train_gesture_mlp.py first")
    mlp = torch.jit.load(str(mlp_path), map_location="cpu").eval()
    data = load_data(ROOT / "data/hagridv2_gestures")
    svm, selection = train_svm(data["train"], data["val"])
    cnn = GestureCNN()
    epoch, history = train(cnn, data["train"], data["val"], args.epochs)

    # Reload both exports for the final test before publishing the files.
    args.out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.out) as staging:
        directory = Path(staging)
        joblib.dump(svm, directory / "gesture_svm.joblib")
        torch.jit.script(cnn.eval()).save(str(directory / "gesture_cnn.pt"))
        results = compare(directory, mlp, data["test"])
        report = {
            "seed": args.seed,
            "versions": {"torch": str(torch.__version__), "sklearn": sklearn.__version__},
            "samples": {name: len(split[1]) for name, split in data.items()},
            "labels": LABELS,
            "svm": selection,
            "cnn": {"best_epoch": epoch, "best_val_macro_f1": history[epoch - 1]["val_macro_f1"],
                    "history": history},
            "test": results,
        }
        (directory / "metrics.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        for name in ("gesture_svm.joblib", "gesture_cnn.pt", "metrics.json"):
            (directory / name).replace(args.out / name)

    for name, result in results.items():
        print(f"{name}: accuracy={result['accuracy']:.6f} macro_f1={result['macro_f1']:.6f}")
    print(f"Saved models and metrics to {args.out}")


if __name__ == "__main__":
    main()
