import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useHandStore } from "../store";
import type { GestureMode } from "../store";
import type { FormationRef, HandState, HandStateRef } from "../types";

const MODE_BY_FORMATION: Record<string, GestureMode> = {
  dragon: "DRAGON",
  shield: "SHIELD",
  lotus: "LOTUS",
  dageng: "DAGENG",
};

/**
 * 把 App 中的手势状态桥接到 TheSwordArray 的 store，
 * 目标点计算与路径更新逻辑与 TheSwordArray HandController 一致。
 */
export function HandController({
  handState,
  formation,
}: {
  handState: HandStateRef;
  formation: FormationRef;
}) {
  const { camera } = useThree();
  const lastHandState = useRef<HandState | null>(null);

  useFrame(() => {
    const state = handState.current;
    const mode = MODE_BY_FORMATION[formation.current] ?? "LOTUS";
    const store = useHandStore.getState();

    if (store.gestureMode !== mode) store.setGestureMode(mode);
    if (store.isTracking !== state.present) store.setTracking(state.present);

    // 只在新的手部检测帧更新目标，避免相机移动时逐帧重算导致漂移
    if (state === lastHandState.current) return;
    lastHandState.current = state;
    if (!state.present) return;

    const useCenter = mode === "SHIELD" || mode === "LOTUS";
    const targetPoint = useCenter
      ? { x: state.centerX, y: state.centerY }
      : { x: state.tipX, y: state.tipY };

    const ndcX = (1 - targetPoint.x) * 2 - 1;
    const ndcY = -(targetPoint.y * 2 - 1);

    const vec = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera);
    const dir = vec.sub(camera.position).normalize();
    const dist = -camera.position.z / dir.z;
    const worldPos = camera.position
      .clone()
      .add(dir.multiplyScalar(dist));

    store.setTarget(worldPos);
    if (mode === "DRAGON") store.updatePath(worldPos);
  });

  return null;
}
