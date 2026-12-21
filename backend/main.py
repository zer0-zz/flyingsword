"""Local game and hand landmark inference service."""

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, ValidationError

from .inference import GestureClassifier

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "frontend/dist"


class HandFrame(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    landmarks: list[tuple[FiniteFloat, FiniteFloat]] = Field(min_length=21, max_length=21)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.classifier = GestureClassifier(ROOT / "artifacts/gesture_mlp/gesture_mlp.pt")
    yield


app = FastAPI(lifespan=lifespan)


@app.get("/health")
async def health():
    return {"status": "ok", "model": "gesture_mlp"}


@app.websocket("/ws/gesture")
async def gesture(socket: WebSocket):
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
            label, confidence = socket.app.state.classifier.predict(frame.landmarks)
            await socket.send_json({"gesture": label, "confidence": confidence})
    except WebSocketDisconnect:
        return


if (DIST / "index.html").is_file():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="game")
