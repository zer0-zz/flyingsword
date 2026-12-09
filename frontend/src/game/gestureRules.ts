import type { Gesture, HandState } from "./types";

type Point = { x: number; y: number };

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * 临时规则版手势判断。
 * 只用于 MVP 让飞剑先动起来；最终版本会替换成后端训练好的分类器。
 */
export function buildHandState(hand: Point[]): HandState {
  const wrist = hand[0];
  const middleMcp = hand[9];
  // 用手掌尺寸归一化，避免手离摄像头远近影响阈值
  const handSize = dist(wrist, middleMcp) || 1e-6;

  const pinch = dist(hand[4], hand[8]) / handSize;
  const extended = [8, 12, 16, 20].map(
    (tip) => dist(hand[tip], wrist) / handSize > 1.8,
  );

  let gesture: Gesture = "unknown";
  if (pinch < 0.45) {
    gesture = "pinch";
  } else if (!extended.some(Boolean)) {
    gesture = "fist";
  } else if (extended[0] && extended[1] && !extended[2] && !extended[3]) {
    gesture = "sword";
  } else if (extended.every(Boolean)) {
    gesture = "palm";
  }

  const center = hand.reduce(
    (acc, p) => ({
      x: acc.x + p.x / hand.length,
      y: acc.y + p.y / hand.length,
    }),
    { x: 0, y: 0 },
  );

  return {
    present: true,
    tipX: hand[8].x,
    tipY: hand[8].y,
    centerX: center.x,
    centerY: center.y,
    gesture,
  };
}
