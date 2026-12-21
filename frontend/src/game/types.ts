export type Gesture = "sword" | "fist" | "palm" | "rock" | "unknown";

export type Formation = "dragon" | "shield" | "lotus" | "dageng";
export type FormationRef = { current: Formation };

export type HandState = {
  present: boolean;
  /** 食指指尖，归一化坐标（未镜像，0..1） */
  tipX: number;
  tipY: number;
  /** 手心（手腕与中指根部中点），归一化坐标 */
  centerX: number;
  centerY: number;
  gesture: Gesture;
};

export type HandStateRef = { current: HandState };

export const EMPTY_HAND_STATE: HandState = {
  present: false,
  tipX: 0.5,
  tipY: 0.5,
  centerX: 0.5,
  centerY: 0.5,
  gesture: "unknown",
};
