"""Train a CPU MLP on HaGRIDv2. Run: python scripts/train_gesture_mlp.py"""

import argparse
import json
import math
from copy import deepcopy
from pathlib import Path

import torch
from torch import nn

ROOT = Path(__file__).resolve().parents[1]
LABELS = ["sword", "fist", "palm", "rock"]
RULE_OUTPUTS = LABELS + ["pinch", "unknown"]


def load_data(directory):
    splits = {}
    seen_users = set()
    seen_images = set()
    for split in ("train", "val", "test"):
        path = directory / f"{split}.jsonl"
        users = set()
        points = []
        targets = []
        with path.open(encoding="utf-8") as file:
            for line_number, line in enumerate(file, 1):
                try:
                    row = json.loads(line)
                    if row["split"] != split or row["image_id"] in seen_images:
                        raise ValueError("wrong split or repeated image")
                    if row["user_id"] in seen_users:
                        raise ValueError("participant appears in multiple splits")
                    hand = row["landmarks"]
                    if len(hand) != 21 or any(
                        len(p) != 2 or not all(map(math.isfinite, p)) for p in hand
                    ):
                        raise ValueError("expected 21 finite xy pairs")
                    if math.dist(hand[0], hand[9]) < 1e-6:
                        raise ValueError("invalid hand scale")
                    targets.append(LABELS.index(row["label"]))
                    points.append(hand)
                    users.add(row["user_id"])
                    seen_images.add(row["image_id"])
                except (KeyError, ValueError, TypeError) as error:
                    raise ValueError(f"{path}:{line_number}: {error}") from error
        if len(set(targets)) != len(LABELS):
            raise ValueError(f"{path}: expected all four classes")
        seen_users.update(users)
        # Keep original precision for the browser rule thresholds.
        splits[split] = (torch.tensor(points, dtype=torch.float64), torch.tensor(targets))
    return splits


class GestureMLP(nn.Module):
    def __init__(self):
        super().__init__()
        self.network = nn.Sequential(
            nn.Linear(42, 128),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(128, 64),
            nn.ReLU(),
            nn.Linear(64, 4),
        )

    def forward(self, points: torch.Tensor) -> torch.Tensor:
        # Input [batch, 21, 2] in image coordinates. Keep preprocessing in the export.
        centered = points.float() - points[:, :1].float()
        axis = centered[:, 9:10]
        scale_squared = axis.square().sum(dim=2).clamp_min(1e-12)
        # Rotate wrist -> middle MCP to (0, -1) and scale to unit length.
        x, y = centered.unbind(dim=2)
        dx, dy = axis.unbind(dim=2)
        aligned = torch.stack((-dy * x + dx * y, -dx * x - dy * y), dim=2)
        normalized = aligned / scale_squared.unsqueeze(2)
        return self.network(normalized.flatten(1))


def rule_prediction(hand):
    """Match frontend/src/game/gestureRules.ts before formation mapping."""
    wrist = hand[0]
    scale = math.dist(wrist, hand[9])
    extended = [math.dist(wrist, hand[i]) / scale > 1.8 for i in (8, 12, 16, 20)]
    if not any(extended):
        return "fist"
    if extended == [True, False, False, True]:
        return "rock"
    if extended == [True, True, False, False]:
        return "sword"
    if all(extended):
        return "palm"
    if math.dist(hand[4], hand[8]) / scale < 0.45:
        return "pinch"
    if extended == [True, False, False, False]:
        return "sword"
    return "unknown"


def metrics(targets, predictions, columns=LABELS):
    # Rows are true classes. Extra rule outputs count as errors, including abstentions.
    width = len(columns)
    counts = torch.bincount(targets * width + predictions, minlength=len(LABELS) * width)
    matrix = counts.reshape(len(LABELS), width)
    correct = matrix.diagonal()
    f1 = 2.0 * correct / (matrix.sum(1) + matrix.sum(0)[:len(LABELS)])
    return {
        "accuracy": correct.sum().item() / len(targets),
        "macro_f1": f1.mean().item(),
        "f1_by_class": dict(zip(LABELS, f1.tolist())),
        "rows_actual": LABELS,
        "columns_predicted": columns,
        "confusion_matrix": matrix.tolist(),
    }


def train(model, train_data, val_data, epochs):
    inputs, targets = train_data
    val_inputs, val_targets = val_data
    optimizer = torch.optim.Adam(model.parameters(), lr=0.001)
    loss_fn = nn.CrossEntropyLoss()
    history = []
    best_score = -1.0
    for epoch in range(1, epochs + 1):
        model.train()
        total_loss = 0.0
        for indices in torch.randperm(len(targets)).split(128):
            optimizer.zero_grad()
            loss = loss_fn(model(inputs[indices]), targets[indices])
            loss.backward()
            optimizer.step()
            total_loss += loss.item() * len(indices)

        model.eval()
        with torch.no_grad():
            scores = metrics(val_targets, model(val_inputs).argmax(1))
        score = scores["macro_f1"]
        average_loss = total_loss / len(targets)
        if not math.isfinite(average_loss):
            raise ValueError("non-finite training loss")
        history.append({"epoch": epoch, "train_loss": average_loss, "val_macro_f1": score})
        if score > best_score:
            best_score = score
            best_epoch = epoch
            best_weights = deepcopy(model.state_dict())
        print(f"Epoch {epoch:02d}  loss={average_loss:.4f}  val_macro_f1={score:.4f}")

    model.load_state_dict(best_weights)
    return best_epoch, history


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data/hagridv2_gestures")
    parser.add_argument("--out", type=Path, default=ROOT / "artifacts/gesture_mlp")
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error("--epochs must be positive")

    torch.manual_seed(args.seed)
    torch.set_num_threads(1)
    data = load_data(args.data_dir)
    model = GestureMLP()
    best_epoch, history = train(model, data["train"], data["val"], args.epochs)

    test_inputs, targets = data["test"]
    args.out.mkdir(parents=True, exist_ok=True)
    model_path = args.out / "gesture_mlp.pt"
    torch.jit.script(model.eval()).save(str(model_path))
    exported = torch.jit.load(str(model_path)).eval()
    with torch.inference_mode():
        logits = exported(test_inputs.float())
        torch.testing.assert_close(logits, model(test_inputs))
    rules = [RULE_OUTPUTS.index(rule_prediction(hand)) for hand in test_inputs.tolist()]
    report = {
        "seed": args.seed,
        "torch_version": str(torch.__version__),
        "samples": {name: len(split[1]) for name, split in data.items()},
        "labels": LABELS,
        "best_epoch": best_epoch,
        "best_val_macro_f1": history[best_epoch - 1]["val_macro_f1"],
        "test_mlp": metrics(targets, logits.argmax(1)),
        "test_rules": metrics(targets, torch.tensor(rules), RULE_OUTPUTS),
        "history": history,
    }
    (args.out / "metrics.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Best epoch: {best_epoch}")
    for name in ("test_mlp", "test_rules"):
        result = report[name]
        print(f"{name}: accuracy={result['accuracy']:.4f}  macro_f1={result['macro_f1']:.4f}")
    print(f"Saved model and metrics to {args.out}")


if __name__ == "__main__":
    main()
