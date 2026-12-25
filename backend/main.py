"""Local game and hand landmark inference service."""

from contextlib import asynccontextmanager
from pathlib import Path
import sys

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, ValidationError

from .inference import SVMGestureClassifier, TorchGestureClassifier

if getattr(sys, "frozen", False):
    # PyInstaller onedir/onefile extracts bundled data under sys._MEIPASS
    ROOT = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
else:
    ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "frontend/dist"


class HandFrame(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    landmarks: list[tuple[FiniteFloat, FiniteFloat]] = Field(min_length=21, max_length=21)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.classifiers = {
        "mlp": TorchGestureClassifier(ROOT / "artifacts/gesture_mlp/gesture_mlp.pt"),
        "svm": SVMGestureClassifier(ROOT / "artifacts/gesture_comparison/gesture_svm.joblib"),
        "cnn": TorchGestureClassifier(ROOT / "artifacts/gesture_comparison/gesture_cnn.pt"),
    }
    yield


app = FastAPI(lifespan=lifespan)


@app.get("/health")
async def health():
    return {"status": "ok", "models": ["mlp", "svm", "cnn"]}


@app.websocket("/ws/gesture")
async def gesture(socket: WebSocket, model: str = "mlp"):
    classifier = socket.app.state.classifiers.get(model)
    if classifier is None:
        await socket.close(code=1008, reason="Unsupported gesture model")
        return
    await socket.accept()
    try:
        while True:
            message = await socket.receive()
            if message["type"] == "websocket.disconnect":
                return
            try:
                frame = HandFrame.model_validate_json(message.get("text") or "")
            except ValidationError:
                await socket.send_json({"error": "Expected 21 finite xy pairs in landmarks"})
                continue
            label, confidence = classifier.predict(frame.landmarks)
            await socket.send_json({"gesture": label, "confidence": confidence})
    except WebSocketDisconnect:
        return


if (DIST / "index.html").is_file():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="game")
