import { useRef, useState } from "react";
import type { Formation } from "./game/types";
import "./GestureGuide.css";

const examples: {
  id: string;
  formation: Formation;
  title: string;
  formationLabel: string;
  instruction: string;
  image: string;
}[] = [
  {
    id: "dragon-sword",
    formation: "dragon",
    title: "双指剑诀",
    formationLabel: "游龙随行",
    instruction: "食指、中指伸直，其余手指弯曲。飞剑跟随食指指尖。",
    image: "dragon-sword.svg",
  },
  {
    id: "lotus",
    formation: "lotus",
    title: "张开手掌",
    formationLabel: "莲花现世",
    instruction: "自然张开手掌，四根长指伸直，掌心朝向摄像头。",
    image: "lotus.svg",
  },
  {
    id: "shield",
    formation: "shield",
    title: "握紧拳头",
    formationLabel: "剑盾护体",
    instruction: "四指收拢握拳，让手掌完整出现在画面中。",
    image: "shield.svg",
  },
  {
    id: "dageng",
    formation: "dageng",
    title: "摇滚手势",
    formationLabel: "大庚剑阵",
    instruction: "食指、小指伸直，中指、无名指弯曲，拇指自然收拢。",
    image: "dageng.svg",
  },
];

export function GestureGuide() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const openGuide = () => {
    dialogRef.current?.showModal();
    setIsOpen(true);
  };

  const closeGuide = () => dialogRef.current?.close();

  return (
    <>
      <button
        type="button"
        className="gesture-guide-trigger"
        onClick={openGuide}
        aria-haspopup="dialog"
        aria-controls="gesture-guide"
        aria-expanded={isOpen}
      >
        <span aria-hidden="true">✦</span> 手势示例
      </button>

      <dialog
        id="gesture-guide"
        ref={dialogRef}
        className="gesture-guide"
        aria-labelledby="gesture-guide-title"
        aria-describedby="gesture-guide-description"
        onClose={() => setIsOpen(false)}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          ) {
            closeGuide();
          }
        }}
      >
        <header className="gesture-guide-header">
          <div>
            <p className="gesture-guide-eyebrow">御剑入门</p>
            <h2 id="gesture-guide-title">以手结印，以意御剑</h2>
          </div>
          <button
            type="button"
            className="gesture-guide-close"
            aria-label="关闭手势示例"
            onClick={closeGuide}
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>

        <div className="gesture-guide-body">
          <p
            id="gesture-guide-description"
            className="gesture-guide-description"
          >
            对照下方示意结印，保持约 0.3 秒，即可切换剑阵。
          </p>

          <div className="gesture-guide-grid">
            {examples.map((example, index) => (
              <article
                className="gesture-example"
                data-gesture={example.id}
                data-mode={example.formation}
                key={example.id}
              >
                <div className="gesture-example-visual">
                  <span className="gesture-example-number" aria-hidden="true">
                    0{index + 1}
                  </span>
                  <img
                    src={`${import.meta.env.BASE_URL}gestures/${example.image}`}
                    alt={`${example.title}示意：${example.instruction}`}
                    width="320"
                    height="260"
                  />
                </div>
                <div className="gesture-example-copy">
                  <p className="gesture-example-formation">
                    {example.formationLabel}
                  </p>
                  <h3>{example.title}</h3>
                  <p className="gesture-example-instruction">
                    {example.instruction}
                  </p>
                </div>
              </article>
            ))}
          </div>

          <footer className="gesture-guide-tips">
            <p>单手完整入镜 · 光线充足 · 建议横屏</p>
            <p>游龙请用双指剑诀；手枪手势和仅伸食指不会触发剑阵。</p>
          </footer>
        </div>
      </dialog>
    </>
  );
}
