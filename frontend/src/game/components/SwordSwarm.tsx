import { useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useHandStore, CONFIG } from '../store';
import { LotusFormation } from './LotusFormation';
import { makeSwordGeometry, makeSwordMaterial } from './SwordAppearance';
import { makeShieldOrb, makeSwordAura } from './swordEffects';


// 简化版 Simplex Noise
const simplex = {
  noise3D: (x: number, y: number, z: number) => {
    return (
      Math.sin(x * 1.2 + y * 0.8) *
      Math.cos(y * 1.1 + z * 0.9) *
      Math.sin(z * 0.7 + x * 1.3)
    );
  },
};

// 共享 positions 给 DivineLightning
declare global {
  interface Window {
    swordPositions?: THREE.Vector3[];
  }
}

type WhiteDagengSlot = {
  ring: number;
  radius: number;
  baseAngle: number;
  dir: number;
  z: number;
  scale: number;
  speed: number;
};

// 白剑大庚：正面同心漩涡剑环，剑身沿圆周切线排列
const WHITE_DAGENG_SLOTS: WhiteDagengSlot[] = (() => {
  const ringCount = 6;
  const inner = 8;
  const outer = 28;
  const radii = Array.from(
    { length: ringCount },
    (_, ring) => inner + ((outer - inner) * ring) / (ringCount - 1),
  );
  const total = radii.reduce((sum, radius) => sum + radius, 0);
  const counts = radii.map((radius) =>
    Math.max(1, Math.round((CONFIG.swordCount * radius) / total)),
  );
  counts[counts.length - 1] += CONFIG.swordCount - counts.reduce((a, b) => a + b, 0);
  const random = (salt: number, index: number) => {
    const value = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;
    return value - Math.floor(value);
  };
  const slots: WhiteDagengSlot[] = [];
  let index = 0;
  for (let ring = 0; ring < ringCount; ring++) {
    const dir = ring % 2 === 0 ? 1 : -1;
    const count = counts[ring];
    for (let k = 0; k < count; k++) {
      slots.push({
        ring,
        radius: radii[ring] + (random(1, index) - 0.5) * 0.6,
        baseAngle:
          (k / count) * Math.PI * 2 +
          ring * 0.52 +
          (random(2, index) - 0.5) * 0.035,
        dir,
        z: (random(3, index) - 0.5) * 1.1,
        scale: 0.95 + random(4, index) * 0.45,
        speed: 0.35 + ring * 0.045,
      });
      index++;
    }
  }
  return slots;
})();

type WhiteLotusSlot = {
  ring: number;
  radius: number;
  baseAngle: number;
  dir: number;
  z: number;
  scale: number;
  speed: number;
};

// 白剑莲花：由大庚剑环向外张开的放射剑阵
const WHITE_LOTUS_SLOTS: WhiteLotusSlot[] = (() => {
  const ringCount = 6;
  const inner = 6.5;
  const outer = 26.5;
  const radii = Array.from(
    { length: ringCount },
    (_, ring) => inner + ((outer - inner) * ring) / (ringCount - 1),
  );
  const total = radii.reduce((sum, radius) => sum + radius, 0);
  const counts = radii.map((radius) =>
    Math.max(1, Math.round((CONFIG.swordCount * radius) / total)),
  );
  counts[counts.length - 1] += CONFIG.swordCount - counts.reduce((a, b) => a + b, 0);
  const random = (salt: number, index: number) => {
    const value = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;
    return value - Math.floor(value);
  };
  const slots: WhiteLotusSlot[] = [];
  let index = 0;
  for (let ring = 0; ring < ringCount; ring++) {
    const dir = ring % 2 === 0 ? 1 : -1;
    const count = counts[ring];
    for (let k = 0; k < count; k++) {
      slots.push({
        ring,
        radius: radii[ring] + (random(1, index) - 0.5) * 0.55,
        baseAngle:
          (k / count) * Math.PI * 2 +
          ring * 0.47 +
          (random(2, index) - 0.5) * 0.022,
        dir,
        z: (random(3, index) - 0.5) * 0.9,
        scale: 1.0 + random(4, index) * 0.35,
        speed: 0.12 + ring * 0.025,
      });
      index++;
    }
  }
  return slots;
})();

export function SwordSwarm({ onOpeningComplete = () => {} }: { onOpeningComplete?: () => void }) {
  const showingWheel = useHandStore(
    (state) => state.gestureMode === 'LOTUS' && state.swordStyle !== 'white',
  );
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const auraMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const origin = useMemo(() => new THREE.Vector3(), []);
  const openingComplete = useRef(false);

  // 物理状态
  const positions = useRef<THREE.Vector3[]>([]);
  const velocities = useRef<THREE.Vector3[]>([]);
  const swordScales = useRef<number[]>([]);
  const lastModeRef = useRef<string | null>(null);
  const lastStyleRef = useRef<string | null>(null);

  // 初始化
  if (positions.current.length === 0) {
    for (let i = 0; i < CONFIG.swordCount; i++) {
      const angle = i * Math.PI * (3 - Math.sqrt(5));
      const radius = 1.2 + 4.8 * Math.sqrt(i / CONFIG.swordCount);
      positions.current.push(
        new THREE.Vector3(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          -3.0 + 2.5 * Math.sin(i * 1.91)
        )
      );
      const speed = 10 + (i % 13) * 0.85;
      velocities.current.push(new THREE.Vector3(Math.cos(angle) * speed,
        Math.sin(angle) * speed, 1.4 * Math.cos(i)));
    }
    window.swordPositions = positions.current;
    swordScales.current = new Array(CONFIG.swordCount).fill(1);
  }

  const geometry = useMemo(() => makeSwordGeometry(), []);
  const swarmToBlade = useMemo(() => new THREE.Matrix4(), []);
  const material = useMemo(() => makeSwordMaterial(), []);
  const aura = useMemo(() => makeSwordAura(), []);
  const shieldOrb = useMemo(
    () => makeShieldOrb(CONFIG.shieldRadius * CONFIG.shieldSizeScale * 0.58),
    [],
  );
  useLayoutEffect(() => {
    const mesh = meshRef.current!;
    const pose = new THREE.Object3D();
    const direction = new THREE.Vector3();
    positions.current.forEach((position, index) => {
      pose.position.copy(position);
      pose.lookAt(direction.copy(position).add(velocities.current[index]));
      pose.scale.setScalar(0.56 + (index % 11) * 0.027);
      pose.updateMatrix();
      mesh.setMatrixAt(index, pose.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    const auraMesh = aura.attach(mesh);
    auraMeshRef.current = auraMesh;
    return () => {
      mesh.remove(auraMesh);
      auraMesh.dispose();
      auraMeshRef.current = null;
    };
  }, [aura]);
  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
    aura.geometry.dispose();
    aura.material.dispose();
    shieldOrb.geometry.dispose();
    shieldOrb.material.dispose();
  }, [geometry, material, aura, shieldOrb]);

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const time = clock.getElapsedTime();
    material.uniforms.animationTime.value = time;

    const state = useHandStore.getState();
    const targetPosition = state.targetPosition;
    const isTracking = state.isTracking;
    const gestureMode = state.gestureMode;
    const pathHistory = state.pathHistory;
    const extendPath = state.extendPath;
    const previewDragon = gestureMode === 'DRAGON' && !isTracking;
    const whiteSword = state.swordStyle === 'white';

    const dragonMode = gestureMode === 'DRAGON';
    const whiteDageng = whiteSword && gestureMode === 'DAGENG';
    const whiteLotus = whiteSword && gestureMode === 'LOTUS';
    const modeChanged = gestureMode !== lastModeRef.current;
    const styleChanged = state.swordStyle !== lastStyleRef.current;
    lastModeRef.current = gestureMode;
    lastStyleRef.current = state.swordStyle;
    const snapWhite =
      whiteSword &&
      (gestureMode === 'LOTUS' || gestureMode === 'DAGENG') &&
      (modeChanged || styleChanged);


    aura.material.uniforms.time.value = time;
    aura.material.uniforms.dragon.value = dragonMode ? 1 : 0;
    aura.material.uniforms.auraStrength.value =
      dragonMode ? 0.3 : whiteDageng ? 0.68 : 1;
    aura.material.uniforms.boltStrength.value =
      dragonMode ? 0.4 : whiteDageng ? 0.55 : 1;
    material.uniforms.whiteMode.value = whiteSword ? 1 : 0;
    aura.material.uniforms.whiteMode.value = whiteSword ? 1 : 0;
    material.uniforms.brightness.value =
      dragonMode ? 1.25 : gestureMode === 'SHIELD' ? 1.15 : 1;

    shieldOrb.visible = gestureMode === 'SHIELD' && !showingWheel;
    if (shieldOrb.visible) {
      if (isTracking) {
        shieldOrb.position.copy(targetPosition);
      } else {
        shieldOrb.position.copy(origin.set(0, 0, 0));
      }
      shieldOrb.material.uniforms.time.value = time;
      shieldOrb.material.uniforms.strength.value = 0.42;
      shieldOrb.material.uniforms.whiteMode.value = whiteSword ? 1 : 0;
      shieldOrb.scale.setScalar(1 + 0.014 * Math.sin(time * 2.4));
    }

    if (showingWheel) return;
    meshRef.current.visible = true;
    meshRef.current.count = previewDragon ? 96 : CONFIG.swordCount;
    if (auraMeshRef.current) auraMeshRef.current.count = meshRef.current.count;

    const shieldScale = gestureMode === 'SHIELD' ? CONFIG.shieldSizeScale : 1;
    const delta = 1 / 60;

    // 未跟踪时以原点为目标；“游龙”待机时沿曲线展示剑流
    let currentTarget = targetPosition;
    if (!isTracking) {
      origin.set(0, 0, 0);
      currentTarget = origin;
      if (previewDragon) {
        for (let i = 0; i < pathHistory.length; i++) {
          const t = time * 0.58 - (i / pathHistory.length) * 4.8;
          pathHistory[i].set(
            13 * Math.sin(t),
            6 * Math.sin(2 * t),
            4 * Math.cos(t),
          );
        }
        currentTarget = pathHistory[0];
      }
    } else if (gestureMode === 'DRAGON') {
      extendPath();
    }

    // 根据模式计算目标
    for (let i = 0; i < CONFIG.swordCount; i++) {
      const pos = positions.current[i];
      const vel = velocities.current[i];
      const target = new THREE.Vector3();

      if (previewDragon) {
        // 待机游龙：沿曲线排成剑流，按轨迹切线定向
        const count = meshRef.current.count;
        const progress = (i % count) / count;
        const index = Math.floor(progress * (pathHistory.length - 1));
        const nextIndex = Math.min(index + 1, pathHistory.length - 1);
        target.copy(pathHistory[index]);
        const radius = 2.35 * Math.sqrt(progress);
        target.x += radius * Math.cos(i * 2.4 + time);
        target.y += radius * Math.sin(i * 2.4 + time);
        target.z += radius * Math.cos(i * 1.7);
        pos.lerp(target, 1 - Math.exp(-7 * delta));
        vel.subVectors(pathHistory[index], pathHistory[nextIndex]).setLength(8);
      } else if (gestureMode === 'SHIELD') {
        // ============ 护盾模式：球形轨道 ============
        // 使用斐波那契球面均匀分布
        const phi = Math.acos(1 - (2 * (i + 0.5)) / CONFIG.swordCount);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;

        // 基础轨道位置
        const orbitX =
          CONFIG.shieldRadius * shieldScale *
          Math.sin(phi) *
          Math.cos(theta + time * CONFIG.shieldOrbitSpeed);
        const orbitY =
          CONFIG.shieldRadius * shieldScale *
          Math.sin(phi) *
          Math.sin(theta + time * CONFIG.shieldOrbitSpeed);
        const orbitZ = CONFIG.shieldRadius * shieldScale * Math.cos(phi);

        // 添加轨道旋转动画
        const rotatedX =
          orbitX * Math.cos(time * 0.3) - orbitZ * Math.sin(time * 0.3);
        const rotatedZ =
          orbitX * Math.sin(time * 0.3) + orbitZ * Math.cos(time * 0.3);

        target.set(
          currentTarget.x + rotatedX,
          currentTarget.y + orbitY,
          currentTarget.z + rotatedZ
        );

        // 添加微小波动
        target.x += Math.sin(time * 3 + i) * 0.2 * shieldScale;
        target.y += Math.cos(time * 3 + i * 0.7) * 0.2 * shieldScale;
      } else if (whiteLotus) {
        // 白剑莲花：同心圆环上的放射飞剑
        const slot = WHITE_LOTUS_SLOTS[i];
        const theta = slot.baseAngle + time * slot.speed * slot.dir;
        target.set(
          currentTarget.x + Math.cos(theta) * slot.radius,
          currentTarget.y + Math.sin(theta) * slot.radius,
          currentTarget.z + slot.z,
        );
      } else if (gestureMode === 'DAGENG') {
        // ============ 大庚剑阵 ============
        if (whiteSword) {
          const slot = WHITE_DAGENG_SLOTS[i];
          const theta = slot.baseAngle + time * slot.speed * slot.dir;
          const pulse = Math.sin(time * 0.75 - slot.ring * 0.9) * 0.65;
          const radius = slot.radius + pulse;
          target.set(
            currentTarget.x + Math.cos(theta) * radius,
            currentTarget.y + Math.sin(theta) * radius,
            currentTarget.z + slot.z + Math.sin(time * 0.6 + slot.ring) * 0.3,
          );
        } else {
          // 特殊处理：第0号剑作为【镇派主剑】
          if (i === 0) {
            const centralHeight = currentTarget.y + 5; // 主剑稍微高一点
            target.set(currentTarget.x, centralHeight, currentTarget.z);
            // 主剑的 scale 在下面统一设置
          } else {
            // 其他剑：环绕主剑
            // 修正 i 索引，让分布计算不包含 0
            const effectiveI = i - 1;
            const effectiveCount = CONFIG.swordCount - 1;

            // 垂直圆柱/环形阵列，剑尖朝下
            const layerCount = 10;
            const perLayer = Math.max(1, Math.floor(effectiveCount / layerCount));
            const layerIdx = Math.floor(effectiveI / perLayer);
            const idxInLayer = effectiveI % perLayer;

            // 半径：多层同心圆 (基础半径 + 层间距)
            // 增加基础半径，给主剑留出空间
            const radius = CONFIG.dagengRadius + layerIdx * 1.5 + 2;

            // 角度：偶数层顺时针，奇数层逆时针
            const dir = layerIdx % 2 === 0 ? 1 : -1;
            const theta =
              (idxInLayer / perLayer) * Math.PI * 2 +
              time * CONFIG.dagengRotateSpeed * dir;

            // 高度：呈圆柱分布
            const hCenter = currentTarget.y - 10;
            const hRange = CONFIG.dagengHeight;
            const hRand = Math.sin(effectiveI * 13.1) * 0.5 + 0.5;
            const height = hCenter + (hRand - 0.5) * hRange;

            target.set(
              currentTarget.x + Math.cos(theta) * radius,
              height,
              currentTarget.z + Math.sin(theta) * radius
            );
          }
        }
      } else {
        // ============ 游龙模式 ============
        if (i < 5) {
          target.copy(currentTarget);
          target.x += Math.sin(time * 8 + i) * 0.3;
          target.y += Math.cos(time * 8 + i) * 0.3;
        } else {
          // 龙身：沿轨迹历史插值
          const pathIdx = i * 0.8; // 控制龙身长度 (0.5 -> 0.6 略微调大)
          const idxA = Math.min(Math.floor(pathIdx), pathHistory.length - 1);
          const idxB = Math.min(idxA + 1, pathHistory.length - 1);
          const alpha = pathIdx - Math.floor(pathIdx);

          if (pathHistory[idxA] && pathHistory[idxB]) {
            target.lerpVectors(pathHistory[idxA], pathHistory[idxB], alpha);
          } else if (pathHistory[idxA]) {
            target.copy(pathHistory[idxA]);
          } else {
            target.copy(currentTarget);
          }

          // 增加一些随机抖动，使龙身更自然
          target.x += Math.sin(time * 10 + i * 0.5) * 0.2;
          target.y += Math.cos(time * 10 + i * 0.5) * 0.2;

          const ns = CONFIG.noiseScale;
          const na =
            CONFIG.noiseStrength * (0.8 + Math.sin(time * 2 + i * 0.05) * 0.4);
          target.x += simplex.noise3D(pos.x * ns, pos.y * ns, time) * na;
          target.y += simplex.noise3D(pos.y * ns, pos.z * ns, time + 100) * na;
          target.z += simplex.noise3D(pos.z * ns, pos.x * ns, time + 200) * na;
        }
      }

      if (snapWhite || whiteLotus) {
        // 白玉莲花锁定在圆环上，只按环心旋转，不靠物理追目标而漂移
        pos.copy(target);
        vel.set(0, 0, 0);
      } else if (!previewDragon) {
        // 动态速度（护盾模式下速度更快以快速就位）
        const distance = target.distanceTo(pos) / shieldScale;
        let speed: number;
        if (whiteLotus) {
          // 快速平滑地进入莲花圆环，避免目标附近来回弹跳
          speed = Math.min(
            CONFIG.sprintSpeed * 2,
            Math.max(CONFIG.maxSpeed * 1.2, distance * 18),
          );
        } else {
          speed =
            gestureMode === 'SHIELD' ? CONFIG.sprintSpeed : CONFIG.maxSpeed;
          if (distance > 4) speed = CONFIG.sprintSpeed;
          else if (distance < 1) speed = distance * CONFIG.maxSpeed;
          if (whiteSword && gestureMode === 'DAGENG') {
            speed *= 2.0;
          }
          speed *= shieldScale;
        }

        // 计算转向力
        const desired = target.sub(pos);
        const d = desired.length();

        if (d > 0) {
          desired.normalize();
          // 靠近目标时减速（到达行为）
          if (distance < 10) {
            desired.multiplyScalar(speed * (distance / 10));
          } else {
            desired.multiplyScalar(speed);
          }
        }

        const steer = desired.sub(vel);
        // 护盾模式下需要更强的控制力
        const steerFactor =
          gestureMode === 'SHIELD' ? 3 :
            whiteSword && gestureMode === 'DAGENG' ? 2.4 :
              whiteLotus ? 2.6 : 1;
        steer.clampLength(0, CONFIG.steerForce * delta * steerFactor * shieldScale);

        vel.add(steer);

        // 护盾模式下禁用分离力
        if (
          i > 0 &&
          gestureMode !== 'SHIELD' &&
          !whiteLotus
        ) {
          const prev = positions.current[i - 1];
          const diff = pos.clone().sub(prev);
          const d = diff.length();
          if (d < CONFIG.separationDist && d > 0.01) {
            diff.normalize().multiplyScalar(CONFIG.separationForce * delta);
            vel.add(diff);
          }
        }

        // 更新位置
        pos.add(vel.clone().multiplyScalar(delta));
      }

      // 更新矩阵
      dummy.position.copy(pos);

      // 朝向：护盾模式下沿切线方向环绕，游龙模式下指向速度方向
      let lookTarget: THREE.Vector3;
      if (gestureMode === 'SHIELD') {
        // 护盾模式：直接使用当前速度方向作为剑的朝向
        // 速度向量代表了剑的实际运动方向
        if (vel.length() > 0.1) {
          lookTarget = pos.clone().add(vel.clone().normalize());
        } else {
          // 如果速度太小，使用切线方向作为备选
          const relPos = pos.clone().sub(currentTarget);
          // 绕Y轴的切线方向：(-z, 0, x) normalized
          const tangent = new THREE.Vector3(-relPos.z, 0, relPos.x).normalize();
          lookTarget = pos.clone().add(tangent);
        }
      } else if (whiteLotus) {
        const slot = WHITE_LOTUS_SLOTS[i];
        const theta = slot.baseAngle + time * slot.speed * slot.dir;
        lookTarget = pos.clone().add(
          new THREE.Vector3(Math.cos(theta), Math.sin(theta), 0),
        );
      } else if (gestureMode === 'DAGENG') {
        if (whiteSword) {
          const slot = WHITE_DAGENG_SLOTS[i];
          const theta = slot.baseAngle + time * slot.speed * slot.dir;
          lookTarget = pos.clone().add(
            new THREE.Vector3(
              -Math.sin(theta) * slot.dir,
              Math.cos(theta) * slot.dir,
              0,
            ),
          );
        } else {
          // 大庚剑阵：剑尖垂直向下，仿佛随时落下
          lookTarget = pos.clone().add(new THREE.Vector3(0, -1, 0));
        }
      } else {
        lookTarget = pos
          .clone()
          .add(vel.length() > 0.1 ? vel : new THREE.Vector3(0, 0, -1));
      }
      dummy.lookAt(lookTarget);

      // 大庚模式下剑体变大，增加压迫感（平滑过渡）
      // 2秒过渡：大约 0.02 的 lerp 速度 (60fps)
      let targetScale = 1;
      if (gestureMode === 'DAGENG') {
        if (whiteSword) targetScale = WHITE_DAGENG_SLOTS[i].scale;
        else if (i === 0) targetScale = 6; // 主剑巨大化
        else targetScale = 1.5; // 普通剑 1.5倍
      } else if (gestureMode === 'SHIELD') {
        targetScale = 1.35;
      } else if (whiteLotus) {
        targetScale = WHITE_LOTUS_SLOTS[i].scale;
      }

      let newScale: number;
      if (whiteSword) {
        if (snapWhite || whiteLotus) {
          newScale = targetScale;
        } else {
          const currentScale = swordScales.current[i] ?? 1;
          newScale = THREE.MathUtils.lerp(currentScale, targetScale, 0.02);
        }
        swordScales.current[i] = newScale;
      } else {
        const currentScale = meshRef.current.userData.currentScale || 1;
        const lerpSpeed = i === 0 && gestureMode === 'DAGENG' ? 0.01 : 0.02;
        newScale = THREE.MathUtils.lerp(currentScale, targetScale, lerpSpeed);
        meshRef.current.userData.currentScale = newScale;
      }

      dummy.scale.set(newScale, newScale, newScale);

      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);

    }

    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={meshRef} args={[geometry, undefined, CONFIG.swordCount]} frustumCulled={false}>
        <primitive attach="material" object={material} />
      </instancedMesh>
      <primitive object={shieldOrb} />
      {showingWheel && <LotusFormation positions={positions.current} velocities={velocities.current}
        swarm={meshRef} swarmToBlade={swarmToBlade} onSettled={() => {
          if (openingComplete.current) return;
          openingComplete.current = true;
          onOpeningComplete();
        }} />}
    </>
  );
}
