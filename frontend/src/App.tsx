import { useCallback, useEffect, useRef, useState } from "react";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import "./App.css";
import { FlyingSwordScene } from "./game/FlyingSwordScene";
import { buildHandState } from "./game/gestureRules";
import { EMPTY_HAND_STATE, type Gesture, type HandState } from "./game/types";

// MediaPipe 官方定义的 21 个手部关键点连接关系
const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

// 指尖编号：拇指 4、食指 8、中指 12、无名指 16、小指 20
const FINGER_TIPS = new Set([4, 8, 12, 16, 20]);

type Status = "idle" | "starting" | "running" | "error";

const GESTURE_LABELS: Record<Gesture, string> = {
  sword: "剑指",
  fist: "握拳",
  palm: "张掌",
  pinch: "捏合",
  unknown: "未识别",
};

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const fpsRef = useRef({ frames: 0, since: performance.now() });

  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [fps, setFps] = useState(0);
  const [hasHand, setHasHand] = useState(false);
  const [gesture, setGesture] = useState<Gesture>("unknown");
  const handStateRef = useRef<HandState>({ ...EMPTY_HAND_STATE });
  const lastGestureRef = useRef<Gesture>("unknown");

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);

    lastVideoTimeRef.current = -1;
    handStateRef.current = { ...EMPTY_HAND_STATE };
    lastGestureRef.current = "unknown";
    setStatus("idle");
    setFps(0);
    setHasHand(false);
    setGesture("unknown");
  }, []);

  // 组件卸载时释放摄像头和模型
  useEffect(() => () => stop(), [stop]);

  const draw = useCallback((landmarks: { x: number; y: number }[]) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);

    // 摄像头画面用 CSS 做了镜像，坐标 x 也要翻转才能对齐
    const points = landmarks.map((p) => ({
      x: (1 - p.x) * w,
      y: p.y * h,
    }));

    ctx.lineCap = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(34, 211, 238, 0.85)";
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.beginPath();
      ctx.moveTo(points[a].x, points[a].y);
      ctx.lineTo(points[b].x, points[b].y);
      ctx.stroke();
    }

    for (let i = 0; i < points.length; i++) {
      const isTip = FINGER_TIPS.has(i);
      ctx.beginPath();
      ctx.arc(points[i].x, points[i].y, isTip ? 6 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? "#fbbf24" : "#22d3ee";
      ctx.fill();
    }

    // 食指指尖（8 号点）画高亮圈，后面飞剑就跟这个点
    ctx.beginPath();
    ctx.arc(points[8].x, points[8].y, 14, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(251, 191, 36, 0.9)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }, []);

  const start = useCallback(async () => {
    if (status === "starting" || status === "running") return;
    setStatus("starting");
    setError("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) throw new Error("页面元素还没准备好");

      video.srcObject = stream;
      await new Promise<void>((resolve) => {
        if (video.readyState >= 1) resolve();
        else video.onloadedmetadata = () => resolve();
      });
      await video.play();

      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;

      // wasm 由 postinstall 脚本复制到 public/wasm，模型放在 public/models
      const vision = await FilesetResolver.forVisionTasks("/wasm");

      const commonOptions = {
        runningMode: "VIDEO" as const,
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };

      let landmarker: HandLandmarker;
      try {
        landmarker = await HandLandmarker.createFromOptions(vision, {
          ...commonOptions,
          baseOptions: {
            modelAssetPath: "/models/hand_landmarker.task",
            delegate: "GPU",
          },
        });
      } catch (gpuError) {
        console.warn("GPU 初始化失败，回退到 CPU：", gpuError);
        landmarker = await HandLandmarker.createFromOptions(vision, {
          ...commonOptions,
          baseOptions: {
            modelAssetPath: "/models/hand_landmarker.task",
            delegate: "CPU",
          },
        });
      }
      landmarkerRef.current = landmarker;

      fpsRef.current = { frames: 0, since: performance.now() };
      setStatus("running");

      const loop = () => {
        const lm = landmarkerRef.current;
        const v = videoRef.current;
        if (!lm || !v) return;

        const now = performance.now();
        const counter = fpsRef.current;
        counter.frames += 1;
        if (now - counter.since >= 500) {
          setFps(Math.round((counter.frames * 1000) / (now - counter.since)));
          counter.frames = 0;
          counter.since = now;
        }

        // 视频有新帧时才做检测，避免同一帧重复推理
        if (v.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = v.currentTime;
          const result = lm.detectForVideo(v, now);
          const hand = result.landmarks?.[0];
          setHasHand(Boolean(hand));

          if (hand) {
            const state = buildHandState(hand);
            handStateRef.current = state;
            if (state.gesture !== lastGestureRef.current) {
              lastGestureRef.current = state.gesture;
              setGesture(state.gesture);
            }
            draw(hand);
          } else {
            handStateRef.current = { ...EMPTY_HAND_STATE };
            if (lastGestureRef.current !== "unknown") {
              lastGestureRef.current = "unknown";
              setGesture("unknown");
            }
            const ctx = canvas.getContext("2d");
            if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
          }
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch (e) {
      console.error(e);
      stop();
      setStatus("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [draw, status, stop]);

  const running = status === "running";

  return (
    <div className="app">
      <header className="hero">
        <div className="brand">
          <span className="brand-mark">剑</span>
          <div>
            <h1>flyingsword</h1>
            <p className="subtitle">手势飞剑 · 手部关键点实时预览</p>
          </div>
        </div>
        <p className="hint-line">
          MediaPipe Hands · 21 landmarks · 画面只在本地处理，不上传
        </p>
      </header>

      <main className="stage">
        <div className="video-frame">
          <video ref={videoRef} className="video" playsInline muted />
          <canvas ref={canvasRef} className="overlay" />
          <FlyingSwordScene handState={handStateRef} />

          {status !== "running" && (
            <div className="placeholder">
              {status === "idle" && (
                <>
                  <p className="placeholder-title">准备就绪</p>
                  <p>点击下方按钮启动摄像头，把手放进画面里</p>
                </>
              )}
              {status === "starting" && (
                <>
                  <p className="placeholder-title">正在启动…</p>
                  <p>首次加载模型需要几秒钟</p>
                </>
              )}
              {status === "error" && (
                <>
                  <p className="placeholder-title error-title">启动失败</p>
                  <p className="error-message">{error}</p>
                  <p className="error-tip">
                    请确认已允许摄像头权限，并通过 localhost 或 HTTPS 访问；
                    模型文件位于 public/models/hand_landmarker.task。
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        <div className="toolbar">
          <div className="badges">
            <span className={`badge ${running ? "badge-on" : ""}`}>
              {running ? "运行中" : status === "starting" ? "启动中" : "未启动"}
            </span>
            <span className="badge">FPS {running ? fps : 0}</span>
            <span className={`badge ${hasHand ? "badge-on" : ""}`}>
              {hasHand ? "检测到手" : "未检测到手"}
            </span>
            <span className="badge">
              手势 {running ? GESTURE_LABELS[gesture] : "—"}
            </span>
          </div>

          {running ? (
            <button type="button" className="button button-stop" onClick={stop}>
              停止摄像头
            </button>
          ) : (
            <button
              type="button"
              className="button"
              onClick={start}
              disabled={status === "starting"}
            >
              {status === "starting" ? "启动中…" : "启动摄像头"}
            </button>
          )}
        </div>

        <p className="footnote">
          规则版 MVP：飞剑跟随食指指尖，握拳收剑；下一步接入训练好的手势分类器。
        </p>
      </main>
    </div>
  );
}
