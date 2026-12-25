import type { Gesture } from "./types";

type Point = { x: number; y: number };
export type Connection = "connecting" | "online" | "offline";
export type ModelId = "mlp" | "svm" | "cnn";
const MODEL_LABELS = new Set(["sword", "fist", "palm", "rock", "unknown"]);

export function connectGestureModel(
  model: ModelId,
  onStatus: (status: Connection) => void,
  onPrediction: (gesture: Gesture, confidence: number) => void,
) {
  let socket: WebSocket | null = null;
  let reconnectTimer = 0;
  let deadline = 0;
  let waiting = false;
  let ignoreResponse = false;
  let disposed = false;

  function disconnect() {
    window.clearTimeout(deadline);
    const previous = socket;
    socket = null;
    previous?.close();
    waiting = false;
    if (!disposed) {
      onStatus("offline");
      reconnectTimer = window.setTimeout(connect, 2000);
    }
  }

  function connect() {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const current = new WebSocket(
      `${protocol}//${window.location.host}/ws/gesture?model=${model}`,
    );
    socket = current;
    deadline = window.setTimeout(disconnect, 3000);
    current.onopen = () => {
      if (socket !== current) return;
      window.clearTimeout(deadline);
      onStatus("online");
    };
    current.onclose = () => {
      if (socket === current) disconnect();
    };
    current.onmessage = (event) => {
      if (socket !== current || !waiting) return;
      window.clearTimeout(deadline);
      waiting = false;
      if (ignoreResponse) return;

      let result;
      try {
        result = JSON.parse(event.data);
      } catch {
        disconnect();
        return;
      }
      if (!MODEL_LABELS.has(result?.gesture) || !Number.isFinite(result.confidence)
          || result.confidence < 0 || result.confidence > 1) {
        disconnect();
        return;
      }
      onPrediction(result.gesture, result.confidence);
    };
  }

  onStatus("connecting");
  connect();
  return {
    submit(hand: Point[]) {
      if (socket?.readyState !== WebSocket.OPEN) return false;
      // Drop intermediate frames so a slow prediction cannot build up a queue.
      if (!waiting) {
        waiting = true;
        ignoreResponse = false;
        socket.send(JSON.stringify({ landmarks: hand.map(({ x, y }) => [x, y]) }));
        deadline = window.setTimeout(disconnect, 750);
      }
      return true;
    },
    clearHand() {
      ignoreResponse = true;
    },
    close() {
      disposed = true;
      window.clearTimeout(reconnectTimer);
      disconnect();
    },
  };
}
