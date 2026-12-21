import type { Gesture, HandState } from "./types";

type Point = { x: number; y: number; z?: number };

function angleBetween(a: Point, b: Point, c: Point) {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v1z = (a.z ?? 0) - (b.z ?? 0);
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const v2z = (c.z ?? 0) - (b.z ?? 0);
  const dot = v1x * v2x + v1y * v2y + v1z * v2z;
  const mag1 = Math.sqrt(v1x * v1x + v1y * v1y + v1z * v1z) || 1e-9;
  const mag2 = Math.sqrt(v2x * v2x + v2y * v2y + v2z * v2z) || 1e-9;
  const cos = Math.max(-1, Math.min(1, dot / (mag1 * mag2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * 基于手指关节夹角的规则版手势判断（参考修改版 TheSwordArray）。
 * 不包含手枪手势；模型离线时作为本地回退。
 */
export function buildHandState(hand: Point[]): HandState {
  const isExtended = (fingerIndex: number) => {
    // 拇指用 1-2-3 三个点；其余手指用 MCP-PIP-DIP
    const [p1, p2, p3] =
      fingerIndex === 0
        ? [hand[1], hand[2], hand[3]]
        : [
            hand[fingerIndex * 4 + 1],
            hand[fingerIndex * 4 + 2],
            hand[fingerIndex * 4 + 3],
          ];
    return angleBetween(p1, p2, p3) > 150;
  };

  const [, index, middle, ring, pinky] = [0, 1, 2, 3, 4].map(isExtended);

  let gesture: Gesture = "unknown";
  if (!index && !middle && !ring && !pinky) {
    gesture = "fist";
  } else if (index && pinky && !middle && !ring) {
    gesture = "rock";
  } else if (index && middle && !pinky) {
    gesture = "sword";
  } else if (index && middle && ring && pinky) {
    gesture = "palm";
  }
  // 其余情况（包括拇指+食指的手枪手势、单指）保持 unknown

  const centerX = (hand[0].x + hand[9].x) / 2;
  const centerY = (hand[0].y + hand[9].y) / 2;

  return {
    present: true,
    tipX: hand[8].x,
    tipY: hand[8].y,
    centerX,
    centerY,
    gesture,
  };
}
