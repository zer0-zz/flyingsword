import { useImperativeHandle, useRef, useState, type Ref } from "react";

const labels = {
  sword: "剑指",
  fist: "握拳",
  palm: "张掌",
  rock: "结印",
  other: "其他手势",
};

type Label = keyof typeof labels;
type Point = { x: number; y: number; z: number };
type Clip = {
  participantId: string;
  clipId: string;
  label: Label;
  frames: { timestampMs: number; landmarks: Point[] }[];
};

export type CaptureHandle = {
  record: (hand: Point[], now: number) => void;
  finish: () => void;
};

type Props = {
  ref: Ref<CaptureHandle>;
  running: boolean;
  hasHand: boolean;
};

type SaveWindow = Window & {
  showSaveFilePicker?: (options: {
    id: string;
    suggestedName: string;
  }) => Promise<FileSystemFileHandle>;
};

async function saveClip(clip: Clip) {
  const name = `${clip.participantId}_${clip.label}_${clip.clipId}.json`;
  const blob = new Blob([JSON.stringify(clip)], { type: "application/json" });
  const browser = window as SaveWindow;
  if (browser.showSaveFilePicker) {
    const file = await browser.showSaveFilePicker({
      id: "flyingsword-data",
      suggestedName: name,
    });
    const writer = await file.createWritable();
    await writer.write(blob);
    await writer.close();
    return file.name;
  }

  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  return null;
}

export function CapturePanel({ ref, running, hasHand }: Props) {
  const [participant, setParticipant] = useState("");
  const [label, setLabel] = useState<Label>("sword");
  const [recording, setRecording] = useState(false);
  const [count, setCount] = useState(0);
  const [clip, setClip] = useState<Clip | null>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const active = useRef<{ start: number; clip: Clip } | null>(null);
  const participantId = participant.trim();
  const validId = /^[a-zA-Z0-9_-]{1,32}$/.test(participantId);

  function start() {
    if (!running || !validId || active.current || clip) return;
    active.current = {
      start: performance.now(),
      clip: { participantId, label, clipId: crypto.randomUUID(), frames: [] },
    };
    setCount(0);
    setMessage("");
    setRecording(true);
  }

  function finish() {
    const session = active.current;
    if (!session) return;
    active.current = null;
    setRecording(false);
    if (session.clip.frames.length) {
      setClip(session.clip);
      setMessage("请在刷新页面前导出本段。");
    } else {
      setMessage("未采集到完整的手部关键点，请重新录制。");
    }
  }

  useImperativeHandle(ref, () => ({
    finish,
    record(hand, now) {
      const session = active.current;
      if (!session || hand.length !== 21) return;
      const landmarks = [];
      for (const point of hand) {
        if (!point || ![point.x, point.y, point.z].every(Number.isFinite)) return;
        landmarks.push({ x: point.x, y: point.y, z: point.z });
      }
      session.clip.frames.push({ timestampMs: now - session.start, landmarks });
      setCount(session.clip.frames.length);
    },
  }));

  async function exportClip() {
    if (!clip || saving) return;
    setSaving(true);
    try {
      const fileName = await saveClip(clip);
      if (fileName) {
        setMessage("已保存 " + fileName);
        setClip(null);
        setCount(0);
      } else {
        setMessage("已请求下载，请确认保存成功后清除本段。");
      }
    } catch (error) {
      setMessage(error instanceof DOMException && error.name === "AbortError"
        ? "已取消，片段仍可导出。"
        : "保存失败，片段已保留，请重试。");
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    if (!window.confirm("清除本段录制数据？")) return;
    setClip(null);
    setCount(0);
    setMessage("");
  }

  return (
    <section className={`capture${open ? " capture-open" : ""}`} aria-label="手势采集">
      <div className="capture-heading">
        <button
          type="button"
          className="capture-toggle"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <h2>手势采集</h2>
          <span className="capture-caret" aria-hidden="true">
            {open ? "−" : "+"}
          </span>
        </button>
        <span className={recording ? "recording" : ""}>
          {recording && (hasHand ? "● 录制中 · " : "● 等待手部入镜 · ")}
          {count} 有效帧
        </span>
      </div>
      {open && (
        <>
      <div className="capture-controls">
        <label>
          参与者编号
          <input value={participant} placeholder="例如 P01" maxLength={32}
            disabled={recording || !!clip}
            onChange={(event) => setParticipant(event.target.value)} />
        </label>
        <label>
          手动标签
          <select value={label} disabled={recording || !!clip}
            onChange={(event) => setLabel(event.target.value as Label)}>
            {Object.entries(labels).map(([key, name]) => (
              <option key={key} value={key}>{name}</option>
            ))}
          </select>
        </label>
        {clip ? (
          <>
            <button className="button" disabled={saving} onClick={exportClip}>
              {saving ? "保存中…" : "导出 JSON"}
            </button>
            <button className="clear-clip" disabled={saving} onClick={discard}>
              清除本段
            </button>
          </>
        ) : recording ? (
          <button className="button button-stop" onClick={finish}>停止录制</button>
        ) : (
          <button className="button" disabled={!running || !validId} onClick={start}>
            开始录制
          </button>
        )}
      </div>
      <p role="status">
        {recording ? "保持所选手势，手离开画面时跳过该帧。" :
          participant && !validId ? "编号请使用字母、数字、下划线或短横线。" :
          message || "启动摄像头，填写匿名编号并选择手势。每段仅保存关键点和标注信息。"}
      </p>
        </>
      )}
    </section>
  );
}
