import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import "./App.css";
import { Canvas } from "@react-three/fiber";
import { Scene } from "./game/components/Scene";
import { HandController } from "./game/components/HandController";
import { buildHandState } from "./game/gestureRules";
import {
  connectGestureModel,
  type Connection,
  type ModelId,
} from "./game/gestureClient";
import { CapturePanel, type CaptureHandle } from "./CapturePanel";
import { GestureGuide } from "./GestureGuide";
import { useHandStore, type SwordStyle } from "./game/store";
import {
  EMPTY_HAND_STATE,
  type Formation,
  type Gesture,
  type HandState,
} from "./game/types";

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
const MIN_CONFIDENCE = 0.8;

const GESTURE_LABELS: Record<Gesture, string> = {
  sword: "剑指",
  fist: "握拳",
  palm: "张掌",
  rock: "结印",
  unknown: "未识别",
};

const FORMATIONS: Array<{
  id: Formation;
  label: string;
  title: string;
  subtitle: string;
}> = [
  {
    id: "dragon",
    label: "游龙",
    title: "游龙剑阵",
    subtitle: "剑随指动 · 龙游于野",
  },
  {
    id: "shield",
    label: "护盾",
    title: "护盾剑阵",
    subtitle: "剑盾护体 · 万法不侵",
  },
  {
    id: "lotus",
    label: "莲花",
    title: "莲花剑阵",
    subtitle: "剑莲绽放 · 遮天蔽日",
  },
  {
    id: "dageng",
    label: "大庚",
    title: "大庚剑阵",
    subtitle: "万剑归宗 · 天劫将至",
  },
];

const FORMATION_BY_GESTURE: Partial<Record<Gesture, Formation>> = {
  sword: "dragon",
  fist: "shield",
  palm: "lotus",
  rock: "dageng",
};

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  startPos: { x: number; y: number };
};

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const fpsRef = useRef({ frames: 0, since: 0 });
  const captureRef = useRef<CaptureHandle>(null);
  const clientRef = useRef<ReturnType<typeof connectGestureModel> | null>(null);

  const playAreaRef = useRef<HTMLDivElement>(null);
  const pipRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [fps, setFps] = useState(0);
  const [hasHand, setHasHand] = useState(false);
  const [gesture, setGesture] = useState<Gesture>("unknown");
  const [model, setModel] = useState<ModelId | "rules">("mlp");
  const [swordStyle, setSwordStyle] = useState<SwordStyle>("jade");
  const [connection, setConnection] = useState<Connection>("connecting");
  const [confidence, setConfidence] = useState<number | null>(null);
  const [pipPos, setPipPos] = useState<{ x: number; y: number } | null>(null);
  const [formation, setFormation] = useState<Formation>("lotus");

  const handStateRef = useRef<HandState>({ ...EMPTY_HAND_STATE });
  const formationRef = useRef<Formation>("lotus");
  const pendingGestureRef = useRef<{ gesture: Gesture; since: number }>({
    gesture: "unknown",
    since: 0,
  });
  const lastAutoGestureRef = useRef<Gesture>("unknown");

  useEffect(() => {
    formationRef.current = formation;
  }, [formation]);

  useEffect(() => {
    useHandStore.getState().setSwordStyle(swordStyle);
  }, [swordStyle]);

  const currentFormation =
    FORMATIONS.find((item) => item.id === formation) ?? FORMATIONS[0];

  const resetGesture = useCallback(() => {
    pendingGestureRef.current = { gesture: "unknown", since: 0 };
    lastAutoGestureRef.current = "unknown";
    handStateRef.current.gesture = "unknown";
    setGesture("unknown");
    setConfidence(null);
  }, []);

  const applyGesture = useCallback((next: Gesture, score: number | null) => {
    if (!handStateRef.current.present) return;
    const detected = score !== null && score < MIN_CONFIDENCE ? "unknown" : next;
    handStateRef.current.gesture = detected;
    setGesture(detected);
    setConfidence(score);

    const now = performance.now();
    const pending = pendingGestureRef.current;
    if (detected !== pending.gesture) {
      pendingGestureRef.current = { gesture: detected, since: now };
      return;
    }
    const mapped = FORMATION_BY_GESTURE[detected];
    if (mapped && now - pending.since >= 250 && detected !== lastAutoGestureRef.current) {
      lastAutoGestureRef.current = detected;
      setFormation(mapped);
    }
  }, []);

  const running = status === "running";
  useEffect(() => {
    if (!running || model === "rules") return;
    const client = connectGestureModel(
      model,
      (next) => {
        setConnection(next);
        resetGesture();
      },
      applyGesture,
    );
    clientRef.current = client;
    return () => {
      client.close();
      clientRef.current = null;
      resetGesture();
    };
  }, [running, model, resetGesture, applyGesture]);

  const stop = useCallback(() => {
    captureRef.current?.finish();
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
    resetGesture();
    setStatus("idle");
    setFps(0);
    setHasHand(false);
  }, [resetGesture]);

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
    ctx.strokeStyle = "rgba(57, 255, 154, 0.85)";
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
      ctx.fillStyle = isTip ? "#ffd54a" : "#39ff9a";
      ctx.fill();
    }

    // 食指指尖（8 号点）画高亮圈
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
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user",
        },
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
      const track = stream.getVideoTracks()[0];
      track.addEventListener("ended", stop, { once: true });
      if (track.readyState === "ended") {
        stop();
        return;
      }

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
          let result;
          try {
            result = lm.detectForVideo(v, now);
          } catch (error) {
            stop();
            setStatus("error");
            setError(error instanceof Error ? error.message : String(error));
            return;
          }
          const hand = result.landmarks?.[0];
          setHasHand(Boolean(hand));

          if (hand) {
            captureRef.current?.record(hand, now);
            const state = buildHandState(hand);
            // Track the fingertip locally even while a model prediction is in flight.
            const previousGesture = handStateRef.current.gesture;
            handStateRef.current = { ...state, gesture: previousGesture };
            if (!clientRef.current?.submit(hand)) {
              applyGesture(state.gesture, null);
            }

            draw(hand);
          } else {
            if (handStateRef.current.present) {
              clientRef.current?.clearHand();
              handStateRef.current = { ...EMPTY_HAND_STATE };
              resetGesture();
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
  }, [draw, status, stop, applyGesture, resetGesture]);

  // 窗口缩放时把摄像头小窗拉回场景内
  useEffect(() => {
    const handleResize = () => {
      const area = playAreaRef.current;
      const pip = pipRef.current;
      if (!area || !pip || !pipPos) return;
      const maxX = Math.max(8, area.clientWidth - pip.offsetWidth - 8);
      const maxY = Math.max(8, area.clientHeight - pip.offsetHeight - 8);
      if (pipPos.x > maxX || pipPos.y > maxY) {
        setPipPos({
          x: Math.min(pipPos.x, maxX),
          y: Math.min(pipPos.y, maxY),
        });
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [pipPos]);

  const onPipPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const area = playAreaRef.current;
    const pip = pipRef.current;
    if (!area || !pip) return;

    const pipRect = pip.getBoundingClientRect();
    const areaRect = area.getBoundingClientRect();
    const startPos = {
      x: pipRect.left - areaRect.left,
      y: pipRect.top - areaRect.top,
    };
    setPipPos(startPos);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startPos,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPipPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const area = playAreaRef.current;
    const pip = pipRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !area || !pip) return;

    const maxX = Math.max(8, area.clientWidth - pip.offsetWidth - 8);
    const maxY = Math.max(8, area.clientHeight - pip.offsetHeight - 8);
    const x = Math.min(
      Math.max(8, drag.startPos.x + event.clientX - drag.startX),
      maxX,
    );
    const y = Math.min(
      Math.max(8, drag.startPos.y + event.clientY - drag.startY),
      maxY,
    );
    setPipPos({ x, y });
  };

  const onPipPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div className="app">
      <header className="hero">
        <div className="brand">
          <img
            className="brand-mark"
            src={`${import.meta.env.BASE_URL}app-icon.png`}
            alt="flyingsword 图标"
          />
          <div>
            <h1>flyingsword</h1>
            <p className="subtitle">手势飞剑 · 四象剑阵演示</p>
          </div>
        </div>
        <p className="hint-line">
          摄像头画面留在浏览器，MLP 模式仅向本地服务发送手部关键点
        </p>
      </header>

      <GestureGuide />

      <main className="stage">
        <div className="play-area" ref={playAreaRef}>
          <div className="game-frame">
            <div className="sword-layer">
              <Canvas
                camera={{ position: [0, 3, 35], fov: 60 }}
                dpr={[1, 2]}
                gl={{ antialias: false, alpha: true }}
              >
                <Scene />
                <HandController
                  handState={handStateRef}
                  formation={formationRef}
                />
              </Canvas>
            </div>

            <div className="formation-tabs">
              {FORMATIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`formation-tab ${
                    formation === item.id ? "active" : ""
                  }`}
                  onClick={() => setFormation(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="scene-title">
              <div className="scene-title-main">{currentFormation.title}</div>
              <div className="scene-title-sub">
                {currentFormation.subtitle}
              </div>
            </div>

            {(status === "starting" || status === "error") && (
              <div className="placeholder">
                {status === "starting" && (
                  <>
                    <p className="placeholder-title">正在启动…</p>
                    <p>首次加载模型需要几秒钟</p>
                  </>
                )}
                {status === "error" && (
                  <>
                    <p className="placeholder-title error-title">摄像头或手部检测异常</p>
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

          <div
            ref={pipRef}
            className="camera-pip"
            style={
              pipPos
                ? {
                    left: pipPos.x,
                    top: pipPos.y,
                    right: "auto",
                    bottom: "auto",
                  }
                : undefined
            }
          >
            <div
              className="pip-header"
              onPointerDown={onPipPointerDown}
              onPointerMove={onPipPointerMove}
              onPointerUp={onPipPointerUp}
              onPointerCancel={onPipPointerUp}
            >
              <span className={`pip-dot ${running ? "pip-dot-on" : ""}`} />
              <span>摄像头</span>
              <span className="pip-drag">拖动</span>
            </div>
            <div className="pip-body">
              <video ref={videoRef} className="pip-video" playsInline muted />
              <canvas ref={canvasRef} className="pip-overlay" />
              {status !== "running" && (
                <div className="pip-placeholder">
                  {status === "starting"
                    ? "启动中…"
                    : status === "error"
                      ? "未连接"
                      : "未启动"}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="toolbar">
          <div className="toolbar-row">
            <select
              className="sword-style"
              aria-label="剑种"
              value={swordStyle}
              onChange={(event) => setSwordStyle(event.target.value as SwordStyle)}
            >
              <option value="jade">青竹剑</option>
              <option value="white">白玉剑</option>
            </select>
            <select
              className="recognition-mode"
              aria-label="识别模式"
              value={model}
              onChange={(event) => setModel(event.target.value as ModelId | "rules")}
            >
              <option value="mlp">MLP</option>
              <option value="svm">RBF-SVM</option>
              <option value="cnn">1D-CNN</option>
              <option value="rules">本地规则</option>
            </select>
            <span
              className={`badge ${running && (model === "rules" || connection === "online") ? "badge-on" : ""}`}
            >
              {running && model !== "rules" ?
                connection === "online" ? "已连接" :
                  connection === "offline" ? "离线 · 规则识别" :
                    "连接中" :
                running ? "规则识别" : status === "starting" ? "启动中" : "未启动"}
            </span>
            {running ? (
              <button type="button" className="button button-stop" onClick={stop}>
                停止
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

          <div className="toolbar-row toolbar-metrics">
            <span className="badge">FPS {running ? fps : 0}</span>
            <span className={`badge ${hasHand ? "badge-on" : ""}`}>
              {hasHand ? "检测到手" : "未检测到手"}
            </span>
            <span className="badge">
              手势 {running ? GESTURE_LABELS[gesture] : "—"}
              {confidence !== null && ` · ${Math.round(confidence * 100)}%`}
            </span>
          </div>
        </div>

        <CapturePanel ref={captureRef} running={running} hasHand={hasHand} />

        <p className="footnote">
          剑指、握拳、张掌、结印分别对应游龙、护盾、莲花、大庚。保持手势 0.25 秒切阵，也可点击左上角手动切换。
          {model !== "rules" && "模型置信度低于 80% 时保持当前剑阵。"}
        </p>
      </main>
    </div>
  );
}
