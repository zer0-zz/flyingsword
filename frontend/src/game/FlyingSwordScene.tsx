// 剑阵算法与视觉参考/移植自：
// - TheSwordArray: https://github.com/NicoleZ-code/TheSwordArray
// - 修改版 TheSwordArray: https://github.com/65636/TheSwordArray
// MIT License, Copyright (c) 2026 The Sword Array contributors.
// 许可证全文见仓库根目录 THIRD_PARTY_NOTICES.md。
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { makeShieldOrb, makeSwordAura } from "./swordEffects";
import { createLotusHalo } from "./lotusHalo";
import {
  makeSwordGeometry,
  makeSwordMaterial,
} from "./swordAppearance";
import type { FormationRef, HandState, HandStateRef } from "./types";

const isMobile =
  typeof window !== "undefined" &&
  (window.innerWidth < 768 ||
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile/i.test(
      navigator.userAgent,
    ));

// 参数基本对齐原版 TheSwordArray
const CONFIG = {
  swordCount: isMobile ? 300 : 500,
  pathHistoryLength: 300,
  maxSpeed: 25,
  sprintSpeed: 50,
  steerForce: 28,
  separationDist: 3,
  separationForce: 10,
  noiseScale: 0.3,
  noiseStrength: 1,
  shieldRadius: 18,
  shieldSizeScale: 1.5,
  shieldOrbitSpeed: 2.5,
  dagengRadius: 30,
  dagengHeight: 20,
  dagengRotateSpeed: 0.2,
};

const SWORD_COUNT = CONFIG.swordCount;

// 原版里的“simplex noise”实际是三角函数乘积，这里保持一致
function simplexNoise(x: number, y: number, z: number) {
  return (
    Math.sin(x * 1.2 + y * 0.8) *
    Math.cos(y * 1.1 + z * 0.9) *
    Math.sin(z * 0.7 + x * 1.3)
  );
}

const MAGIC_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MAGIC_FRAGMENT = `
varying vec2 vUv;
uniform float uTime;
uniform float uOpacity;

float line(float d, float width, float pixel) {
  return 1. - smoothstep(width, width + pixel, abs(d));
}
void main() {
  vec2 p = 2.*vUv-1.;
  float r = length(p);
  float pixel = max(.001, fwidth(r));
  float a = atan(p.y,p.x);
  float rings = line(r-.93,.007,pixel) + line(r-.89,.002,pixel)
    + line(r-.76,.005,pixel) + line(r-.72,.002,pixel)
    + line(r-.48,.005,pixel) + line(r-.31,.004,pixel) + line(r-.23,.009,pixel);
  // Eight interlocking spear points and a counter-rotating inner seal.
  float sector = mod(a+.392699, .785398)-.392699;
  vec2 cell = r*vec2(cos(sector),abs(sin(sector)));
  float spear = line(cell.y+.39*cell.x-.38,.006,pixel)*step(.28,cell.x);
  spear += line(cell.y,.003,pixel)*smoothstep(.27,.55,r);
  float inner = mod(a-uTime*.27+.785398,1.570796)-.785398;
  float seal = line(r*cos(inner)-.357,.006,pixel)+line(r*cos(.785398-abs(inner))-.357,.004,pixel);
  float node = abs(cell.x-.59)+cell.y;
  float jewel = line(node-.068,.005,pixel)+exp(-node*43.);
  float id = (a+uTime*.19)*48./6.283185;
  vec2 glyph = vec2((fract(id+.5)-.5)*.108,r-.825);
  glyph.x *= mix(-1.,1.,mod(floor(id+.5),2.));
  float strokes = min(abs(glyph.x+.024),abs(glyph.y-.52*glyph.x));
  strokes = min(strokes,abs(abs(glyph.y)+.55*glyph.x-.029));
  float runes = line(strokes,.003,pixel)*step(max(abs(glyph.x)*1.27,abs(glyph.y)),.045);
  float glow = .24*exp(-abs(r-.83)*11.)+.37*exp(-r*3.)+.24*exp(-node*9.);
  vec3 gold = vec3(1.24,.83,.04);
  vec3 light = gold*(rings+spear+seal+jewel+runes+glow);
  light += vec3(1.,.84,.37)*exp(-abs(r-.23)*32.)*(.65+.3*sin(3.*uTime));
  gl_FragColor = vec4(light, uOpacity*(1.-smoothstep(.96,1.,r)));
}
`;

export function FlyingSwordScene({
  handState,
  formation,
}: {
  handState: HandStateRef;
  formation: FormationRef;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x030810, 1);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#030810");
    scene.fog = new THREE.Fog("#030810", 30, 100);

    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 250);
    camera.position.set(0, 3, 35);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    scene.add(new THREE.AmbientLight(0x4488ff, 0.1));

    // ---------- 星空 ----------
    const starCount = 2000;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const radius = 80 + Math.random() * 40;
      starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = radius * Math.cos(phi);

      const brightness = 0.5 + Math.random() * 0.5;
      starColors[i * 3] = brightness;
      starColors[i * 3 + 1] = brightness;
      starColors[i * 3 + 2] = brightness + Math.random() * 0.2;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(starPositions, 3),
    );
    starGeometry.setAttribute(
      "color",
      new THREE.BufferAttribute(starColors, 3),
    );
    const starMaterial = new THREE.PointsMaterial({
      size: 0.3,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      sizeAttenuation: true,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeometry, starMaterial);
    scene.add(stars);

    // ---------- 灵气粒子 ----------
    const particleCount = 200;
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      particlePositions[i * 3] = (Math.random() - 0.5) * 60;
      particlePositions[i * 3 + 1] = (Math.random() - 0.5) * 40;
      particlePositions[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(particlePositions, 3),
    );
    const particleMaterial = new THREE.PointsMaterial({
      size: 0.15,
      color: "#88ffaa",
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    // ---------- 青金飞剑（新剑体 + Shader） ----------
    const swordGeometry = makeSwordGeometry();
    const swordMaterial = makeSwordMaterial();
    const swords = new THREE.InstancedMesh(
      swordGeometry,
      swordMaterial,
      SWORD_COUNT,
    );
    swords.frustumCulled = false;
    swords.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(swords);
    const aura = makeSwordAura();
    const ribbons = [aura.attach(swords)];
    const shieldOrb = makeShieldOrb(CONFIG.shieldRadius * CONFIG.shieldSizeScale * 0.72);
    scene.add(shieldOrb);

    const positions: THREE.Vector3[] = [];
    const velocities: THREE.Vector3[] = [];
    const scales = new Float32Array(SWORD_COUNT);
    for (let i = 0; i < SWORD_COUNT; i++) {
      const angle = i * Math.PI * (3 - Math.sqrt(5));
      const radius = 1.2 + 4.8 * Math.sqrt(i / SWORD_COUNT);
      positions.push(
        new THREE.Vector3(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          -3.0 + 2.5 * Math.sin(i * 1.91),
        ),
      );
      const speed = 10 + (i % 13) * 0.85;
      velocities.push(
        new THREE.Vector3(
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          1.4 * Math.cos(i),
        ),
      );
      scales[i] = 1;
    }

    // ---------- 莲花剑轮 + 程序化法阵光晕 ----------
    const LOTUS_TAU = Math.PI * 2;
    const lotusTiers = [
      {
        count: 64,
        radius: 5.65,
        length: 1.36,
        width: 1.46,
        depth: 0.42,
        offset: 0.04,
        period: -30,
      },
      {
        count: 48,
        radius: 3.5,
        length: 0.96,
        width: 0.95,
        depth: -0.26,
        offset: 0.18,
        period: 20,
      },
      {
        count: 32,
        radius: 2.25,
        length: 0.57,
        width: 0.71,
        depth: 0.62,
        offset: 0.04 + Math.PI / 18,
        period: 11,
      },
    ];
    const lotusGroup = new THREE.Group();
    lotusGroup.visible = false;
    scene.add(lotusGroup);
    const lotusHalo = createLotusHalo();
    lotusGroup.add(lotusHalo.mesh);
    const lotusWheel = new THREE.Group();
    lotusWheel.scale.x = 1.04;
    lotusGroup.add(lotusWheel);
    const lotusMeshes: Array<{
      mesh: THREE.InstancedMesh;
      period: number;
    }> = [];
    const lotusPose = new THREE.Object3D();
    for (const tier of lotusTiers) {
      const mesh = new THREE.InstancedMesh(
        swordGeometry,
        swordMaterial,
        tier.count,
      );
      mesh.frustumCulled = false;
      for (let i = 0; i < tier.count; i++) {
        const variation = Math.sin(i * 2.4 + tier.offset);
        const angle =
          tier.offset + (i * LOTUS_TAU) / tier.count + 0.004 * variation;
        const radius = tier.radius + 0.16 * Math.sin(i * 1.72);
        lotusPose.position.set(
          radius * Math.cos(angle),
          radius * Math.sin(angle),
          tier.depth + 0.22 * variation,
        );
        lotusPose.rotation.set(
          -Math.PI / 2,
          0,
          angle - Math.PI / 2 + variation * 0.012,
          "ZXY",
        );
        lotusPose.scale.set(
          tier.width * (1 + 0.12 * variation),
          1,
          tier.length * (1 + 0.065 * variation),
        );
        lotusPose.updateMatrix();
        mesh.setMatrixAt(i, lotusPose.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      ribbons.push(aura.attach(mesh));
      lotusWheel.add(mesh);
      lotusMeshes.push({ mesh, period: tier.period });
    }

    const pathHistory: THREE.Vector3[] = Array.from(
      { length: CONFIG.pathHistoryLength },
      () => new THREE.Vector3(0, 0, 0),
    );
    const lastDirection = new THREE.Vector3(0, 0, 0);

    // ---------- 大庚法阵 ----------
    const magicGeometry = new THREE.PlaneGeometry(1, 1);
    const magicUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    };
    const magicMaterial = new THREE.ShaderMaterial({
      vertexShader: MAGIC_VERTEX,
      fragmentShader: MAGIC_FRAGMENT,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: magicUniforms,
    });
    const magicCircle = new THREE.Mesh(magicGeometry, magicMaterial);
    magicCircle.rotation.x = -Math.PI / 2 - 0.32;
    magicCircle.scale.set(49, 49, 1);
    magicCircle.visible = false;
    scene.add(magicCircle);
    let magicOpacity = 0;

    // ---------- 雷电 ----------
    const lightningSegmentCount = 100;
    const lightningPositions = new Float32Array(
      lightningSegmentCount * 3 * 2,
    );
    const lightningGeometry = new THREE.BufferGeometry();
    lightningGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(lightningPositions, 3),
    );
    const lightningMaterial = new THREE.LineBasicMaterial({
      color: 0xffdd44,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lightning = new THREE.LineSegments(
      lightningGeometry,
      lightningMaterial,
    );
    lightning.frustumCulled = false;
    lightning.visible = false;
    scene.add(lightning);
    let lightningIntensity = 0;

    // ---------- 后处理 ----------
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      0.105,
      0.35,
      0.46,
    );
    composer.addPass(bloomPass);

    const resize = () => {
      const width = container.clientWidth || 1;
      const height = container.clientHeight || 1;
      renderer.setSize(width, height, false);
      composer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    const dummy = new THREE.Object3D();
    const targetPoint = new THREE.Vector3();
    const currentTarget = new THREE.Vector3();
    const desired = new THREE.Vector3();
    const steer = new THREE.Vector3();
    const diff = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();
    const rel = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const unprojectVector = new THREE.Vector3();
    const unprojectDirection = new THREE.Vector3();
    const smoothTarget = new THREE.Vector3(0, 0, 0);
    const smoothCamPos = new THREE.Vector3(0, 3, 35);
    const smoothLookAt = new THREE.Vector3(0, 0, 0);
    const followPoint = new THREE.Vector3();
    const desiredCamPos = new THREE.Vector3();
    const desiredLookAt = new THREE.Vector3();
    const lotusPosition = new THREE.Vector3();

    let smoothZoom = 30;
    let elapsed = 0;
    let frameCount = 0;
    let overrideHand: HandState | null = null;
    let lotusStart: number | null = null;
    let wasLotus = false;

    const getDebugState = () => {
      const current = overrideHand ?? handState.current;
      const first = positions[0];
      const last = positions[positions.length - 1];
      return {
        present: current.present,
        gesture: current.gesture,
        formation: formation.current,
        swords: SWORD_COUNT,
        frames: frameCount,
        elapsed,
        center: {
          x: currentTarget.x,
          y: currentTarget.y,
          z: currentTarget.z,
        },
        first: { x: first.x, y: first.y, z: first.z },
        last: { x: last.x, y: last.y, z: last.z },
      };
    };

    const debugWindow = window as unknown as {
      __flyingsword?: {
        getState: typeof getDebugState;
        setHand: (state: HandState | null) => void;
        step?: (delta?: number) => void;
        advance?: (frames?: number, delta?: number) => void;
        project?: (
          x: number,
          y: number,
          z?: number,
        ) => { x: number; y: number; z: number };
        lastError?: string;
      };
    };
    debugWindow.__flyingsword = {
      getState: getDebugState,
      setHand: (state) => {
        overrideHand = state;
      },
      project: (x, y, z = 0) => {
        const projected = new THREE.Vector3(x, y, z).project(camera);
        return { x: projected.x, y: projected.y, z: projected.z };
      },
    };

    const tick = (delta: number, render = true) => {
      frameCount += 1;
      elapsed += delta;
      swordMaterial.uniforms.animationTime.value = elapsed;

      try {
        const hs = overrideHand ?? handState.current;
        const present = hs.present;
        const mode = formation.current;
        const previewDragon = mode === "dragon" && !present;
        const isLotus = mode === "lotus";
        const useCenter = mode === "shield" || mode === "lotus";
        const px = useCenter ? hs.centerX : hs.tipX;
        const py = useCenter ? hs.centerY : hs.tipY;

        // 归一化手势坐标 → 相机 z=0 平面上的世界坐标
        if (present) {
          const ndcX = (1 - px) * 2 - 1;
          const ndcY = -(py * 2 - 1);
          unprojectVector.set(ndcX, ndcY, 0.5).unproject(camera);
          unprojectDirection
            .copy(unprojectVector)
            .sub(camera.position)
            .normalize();
          const distance = -camera.position.z / unprojectDirection.z;
          currentTarget
            .copy(camera.position)
            .addScaledVector(unprojectDirection, distance);
        } else {
          currentTarget.set(0, 0, 0);
        }

        aura.material.uniforms.time.value = elapsed;
        aura.material.uniforms.dragon.value = mode === "dragon" ? 1 : 0;
        shieldOrb.visible = mode === "shield";
        if (shieldOrb.visible) {
          shieldOrb.position.copy(currentTarget);
          shieldOrb.material.uniforms.time.value = elapsed;
          shieldOrb.scale.setScalar(1 + 0.014 * Math.sin(elapsed * 2.4));
        }

        // 游龙轨迹：真实手部样本 + 沿最后方向的预测延伸
        if (present && mode === "dragon") {
          const last = pathHistory[0];
          diff.copy(currentTarget).sub(last);
          if (diff.length() > 0.1) {
            lastDirection.copy(diff.normalize());
            pathHistory.pop();
            pathHistory.unshift(currentTarget.clone());
          }
          if (lastDirection.lengthSq() > 0.01) {
            const newPoint = pathHistory[0]
              .clone()
              .addScaledVector(lastDirection, 0.3);
            pathHistory.pop();
            pathHistory.unshift(newPoint);
          }
        } else if (previewDragon) {
          for (let i = 0; i < pathHistory.length; i++) {
            const t = elapsed * 0.58 - (i / pathHistory.length) * 4.8;
            pathHistory[i].set(13 * Math.sin(t), 6 * Math.sin(2 * t), 4 * Math.cos(t));
          }
          currentTarget.copy(pathHistory[0]);
        }

        if (isLotus) {
          if (!wasLotus) {
            lotusStart = elapsed;
            wasLotus = true;
          }
          swords.visible = false;
          lotusGroup.visible = true;
          const lotusTime =
            lotusStart === null ? 0 : elapsed - lotusStart;

          const targetX = present ? currentTarget.x * 0.58 : 0;
          const targetY = present ? currentTarget.y * 0.32 : 0;
          lotusGroup.position.lerp(
            lotusPosition.set(targetX, targetY, 0),
            1 - Math.exp(-9 * delta),
          );
          lotusGroup.quaternion.copy(camera.quaternion);

          const viewHeight =
            2 *
            Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) *
            Math.max(1, camera.position.z);
          const viewWidth = viewHeight * camera.aspect;
          const span = Math.min(viewWidth, viewHeight);
          const unfold = THREE.MathUtils.smoothstep(lotusTime, 0, 0.8);
          lotusGroup.scale.setScalar(
            (span / 21.5) * (0.78 + 0.22 * unfold),
          );

          const returnTime = Math.max(0, lotusTime - 0.32);
          const rotationTime =
            lotusTime + 0.92 * (1 - Math.exp(-returnTime / 0.27));
          for (const tier of lotusMeshes) {
            tier.mesh.rotation.z =
              (rotationTime * Math.PI * 2) / tier.period;
          }

          lotusHalo.uniforms.elapsed.value = lotusTime - 0.46;
          lotusHalo.uniforms.animationTime.value = elapsed;
        } else {
          wasLotus = false;
          lotusStart = null;
          swords.visible = true;
          swords.count = previewDragon ? 96 : SWORD_COUNT;
          ribbons[0].count = swords.count;
          lotusGroup.visible = false;
          const shieldScale =
            mode === "shield"
              ? CONFIG.shieldSizeScale
              : 1;

        for (let i = 0; i < SWORD_COUNT; i++) {
          const pos = positions[i];
          const vel = velocities[i];

          // 待机游龙沿曲线排成剑流，按轨迹切线定向。
          if (previewDragon) {
            const progress = (i % swords.count) / swords.count;
            const index = Math.floor(progress * (pathHistory.length - 1));
            targetPoint.copy(pathHistory[index]);
            const radius = 2.35 * Math.sqrt(progress);
            targetPoint.x += radius * Math.cos(i * 2.4 + elapsed);
            targetPoint.y += radius * Math.sin(i * 2.4 + elapsed);
            targetPoint.z += radius * Math.cos(i * 1.7);
            pos.lerp(targetPoint, 1 - Math.exp(-7 * delta));
            vel.subVectors(pathHistory[index], pathHistory[index + 1]).setLength(8);
          } else if (mode === "shield") {
            // 护盾：斐波那契球壳
            const phi = Math.acos(
              1 - (2 * (i + 0.5)) / SWORD_COUNT,
            );
            const theta = Math.PI * (1 + Math.sqrt(5)) * i;

            const orbitX =
              CONFIG.shieldRadius *
              shieldScale *
              Math.sin(phi) *
              Math.cos(theta + elapsed * CONFIG.shieldOrbitSpeed);
            const orbitY =
              CONFIG.shieldRadius *
              shieldScale *
              Math.sin(phi) *
              Math.sin(theta + elapsed * CONFIG.shieldOrbitSpeed);
            const orbitZ =
              CONFIG.shieldRadius * shieldScale * Math.cos(phi);

            const rotatedX =
              orbitX * Math.cos(elapsed * 0.3) -
              orbitZ * Math.sin(elapsed * 0.3);
            const rotatedZ =
              orbitX * Math.sin(elapsed * 0.3) +
              orbitZ * Math.cos(elapsed * 0.3);

            targetPoint.set(
              currentTarget.x + rotatedX,
              currentTarget.y + orbitY,
              currentTarget.z + rotatedZ,
            );
            targetPoint.x += Math.sin(elapsed * 3 + i) * 0.2 * shieldScale;
            targetPoint.y +=
              Math.cos(elapsed * 3 + i * 0.7) * 0.2 * shieldScale;
          } else if (mode === "dageng") {
            // 大庚：主剑 + 十层反向旋转的圆柱剑阵
            if (i === 0) {
              targetPoint.set(
                currentTarget.x,
                currentTarget.y + 5,
                currentTarget.z,
              );
            } else {
              const effectiveIndex = i - 1;
              const effectiveCount = SWORD_COUNT - 1;
              const layerCount = 10;
              const perLayer = Math.max(
                1,
                Math.floor(effectiveCount / layerCount),
              );
              const layerIndex = Math.floor(effectiveIndex / perLayer);
              const indexInLayer = effectiveIndex % perLayer;

              const radius =
                CONFIG.dagengRadius + layerIndex * 1.5 + 2;
              const direction = layerIndex % 2 === 0 ? 1 : -1;
              const theta =
                (indexInLayer / perLayer) * Math.PI * 2 +
                elapsed * CONFIG.dagengRotateSpeed * direction;

              const heightCenter = currentTarget.y - 10;
              const heightRange = CONFIG.dagengHeight;
              const randomHeight =
                Math.sin(effectiveIndex * 13.1) * 0.5 + 0.5;
              const height =
                heightCenter + (randomHeight - 0.5) * heightRange;

              targetPoint.set(
                currentTarget.x + Math.cos(theta) * radius,
                height,
                currentTarget.z + Math.sin(theta) * radius,
              );
            }
          } else {
            // 游龙：前 5 把追手，其余沿轨迹
            if (i < 5) {
              targetPoint.copy(currentTarget);
              targetPoint.x += Math.sin(elapsed * 8 + i) * 0.3;
              targetPoint.y += Math.cos(elapsed * 8 + i) * 0.3;
            } else {
              const pathIndex =
                (i / (SWORD_COUNT - 1)) * (pathHistory.length - 1);
              const indexA = Math.min(
                Math.floor(pathIndex),
                pathHistory.length - 1,
              );
              const indexB = Math.min(
                indexA + 1,
                pathHistory.length - 1,
              );
              const alpha = pathIndex - Math.floor(pathIndex);

              targetPoint.lerpVectors(
                pathHistory[indexA],
                pathHistory[indexB],
                alpha,
              );
              targetPoint.x += Math.sin(elapsed * 10 + i * 0.5) * 0.2;
              targetPoint.y += Math.cos(elapsed * 10 + i * 0.5) * 0.2;

              const noiseScale = CONFIG.noiseScale;
              const noiseAmount =
                CONFIG.noiseStrength *
                (0.8 + Math.sin(elapsed * 2 + i * 0.05) * 0.4);
              targetPoint.x +=
                simplexNoise(pos.x * noiseScale, pos.y * noiseScale, elapsed) *
                noiseAmount;
              targetPoint.y +=
                simplexNoise(
                  pos.y * noiseScale,
                  pos.z * noiseScale,
                  elapsed + 100,
                ) * noiseAmount;
              targetPoint.z +=
                simplexNoise(
                  pos.z * noiseScale,
                  pos.x * noiseScale,
                  elapsed + 200,
                ) * noiseAmount;
            }
          }

          if (!previewDragon) {
            // ---------- 到达行为 + 转向力 ----------
            const distance = targetPoint.distanceTo(pos) / shieldScale;
            let speed =
              mode === "shield" ? CONFIG.sprintSpeed : CONFIG.maxSpeed;
            if (distance > 4) speed = CONFIG.sprintSpeed;
            else if (distance < 1) speed = distance * CONFIG.maxSpeed;
            speed *= shieldScale;

            desired.copy(targetPoint).sub(pos);
            const desiredLength = desired.length();
            if (desiredLength > 0) {
              desired.normalize();
              if (distance < 10) {
                desired.multiplyScalar(speed * (distance / 10));
              } else {
                desired.multiplyScalar(speed);
              }
            }

            steer.copy(desired).sub(vel);
            const steerFactor = mode === "shield" ? 3 : 1;
            const maxSteer =
              CONFIG.steerForce * delta * steerFactor * shieldScale;
            if (steer.length() > maxSteer) {
              steer.setLength(maxSteer);
            }
            vel.add(steer);

            // 与前一把剑的分离力
            if (i > 0 && mode !== "shield") {
              diff.copy(pos).sub(positions[i - 1]);
              const separation = diff.length();
              if (
                separation < CONFIG.separationDist &&
                separation > 0.01
              ) {
                diff
                  .normalize()
                  .multiplyScalar(CONFIG.separationForce * delta);
                vel.add(diff);
              }
            }

            pos.addScaledVector(vel, delta);
          }

          // ---------- 朝向 ----------
          dummy.position.copy(pos);
          if (mode === "shield") {
            if (vel.length() > 0.1) {
              lookTarget.copy(pos).addScaledVector(vel, 1 / vel.length());
            } else {
              rel.copy(pos).sub(currentTarget);
              tangent.set(-rel.z, 0, rel.x).normalize();
              lookTarget.copy(pos).add(tangent);
            }
          } else if (mode === "dageng") {
            lookTarget.copy(pos);
            lookTarget.y -= 1;
          } else {
            lookTarget.copy(pos);
            if (vel.length() > 0.1) {
              lookTarget.add(vel);
            } else {
              lookTarget.z -= 1;
            }
          }
          dummy.lookAt(lookTarget);

          // ---------- 缩放 ----------
          let targetScale = 1;
          if (mode === "dageng") {
            targetScale = i === 0 ? 6 : 1.5;
          }
          const scaleFactor = 1 - Math.exp(-1.2 * delta);
          const currentScale = THREE.MathUtils.lerp(
            scales[i],
            targetScale,
            scaleFactor,
          );
          scales[i] = currentScale;
          dummy.scale.setScalar(currentScale);
          dummy.updateMatrix();
          swords.setMatrixAt(i, dummy.matrix);
        }

          swords.instanceMatrix.needsUpdate = true;
        }

        // ---------- 相机自动缩放/跟随 ----------
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        let sumX = 0;
        let sumY = 0;
        let sumZ = 0;

        for (const pos of positions) {
          minX = Math.min(minX, pos.x);
          maxX = Math.max(maxX, pos.x);
          minY = Math.min(minY, pos.y);
          maxY = Math.max(maxY, pos.y);
          sumX += pos.x;
          sumY += pos.y;
          sumZ += pos.z;
        }

        const formationCenterX = sumX / SWORD_COUNT;
        const formationCenterY = sumY / SWORD_COUNT;
        const formationCenterZ = sumZ / SWORD_COUNT;
        const formationSize = Math.max(maxX - minX, maxY - minY) || 10;
        let framingSize = formationSize;
        if (previewDragon) framingSize = 15;
        else if (mode === "lotus") framingSize = 10;
        else if (mode === "shield") {
          framingSize = Math.max(42, formationSize / CONFIG.shieldSizeScale);
        }
        const targetZoom = THREE.MathUtils.clamp(
          framingSize * 1.2 + 18,
          22,
          mode === "dageng" ? 74 : 75,
        );

        const smooth = 1 - Math.exp(-1.2 * delta);
        smoothZoom = THREE.MathUtils.lerp(smoothZoom, targetZoom, smooth);

        if (mode === "lotus") {
          followPoint.set(0, 0, 0);
        } else if (present || mode !== "dragon") {
          followPoint.set(
            formationCenterX,
            formationCenterY,
            formationCenterZ,
          );
        } else {
          followPoint.set(
            Math.sin(elapsed * 0.5) * 6,
            Math.cos(elapsed * 0.4) * 4,
            0,
          );
        }
        smoothTarget.lerp(followPoint, smooth);

        desiredCamPos.set(
          smoothTarget.x * 0.25,
          smoothTarget.y * 0.15 + 3,
          smoothZoom,
        );
        smoothCamPos.lerp(desiredCamPos, smooth);
        camera.position.copy(smoothCamPos);

        desiredLookAt.set(
          smoothTarget.x * 0.4,
          smoothTarget.y * 0.25,
          4,
        );
        smoothLookAt.lerp(desiredLookAt, smooth);
        camera.lookAt(smoothLookAt);
        camera.updateMatrixWorld();

        // ---------- 大庚法阵 ----------
        magicOpacity = THREE.MathUtils.lerp(
          magicOpacity,
          mode === "dageng" ? 1 : 0,
          smooth,
        );
        magicUniforms.uTime.value = elapsed;
        magicUniforms.uOpacity.value = magicOpacity;
        magicCircle.visible = magicOpacity > 0.01;
        if (magicCircle.visible) {
          magicCircle.position.set(
            currentTarget.x,
            currentTarget.y + 15,
            currentTarget.z,
          );
          magicCircle.rotation.z = elapsed * 0.1;
        }

        // ---------- 雷电 ----------
        lightningIntensity = THREE.MathUtils.lerp(
          lightningIntensity,
          mode === "dageng" ? 1 : 0,
          smooth,
        );
        const flashSpeed = 15 + lightningIntensity * 10;
        const flashThreshold = 0.7 - lightningIntensity * 0.3;
        const flash =
          Math.sin(elapsed * flashSpeed) > flashThreshold;
        lightning.visible = flash && mode === "dageng";
        if (lightning.visible) {
          const count = Math.floor(30 + lightningIntensity * 70);
          const maxDistance = 5 + lightningIntensity * 20;
          const jitter = 0.2 + lightningIntensity * 0.3;
          const array = lightningPositions;
          let index = 0;

          for (let n = 0; n < count; n++) {
            const a = Math.floor(Math.random() * SWORD_COUNT);
            const b = Math.floor(Math.random() * SWORD_COUNT);
            if (a >= positions.length || b >= positions.length) continue;
            const pointA = positions[a];
            const pointB = positions[b];
            if (pointA.distanceTo(pointB) < maxDistance) {
              array[index++] =
                pointA.x + (Math.random() - 0.5) * jitter;
              array[index++] =
                pointA.y + (Math.random() - 0.5) * jitter;
              array[index++] =
                pointA.z + (Math.random() - 0.5) * jitter;
              array[index++] =
                pointB.x + (Math.random() - 0.5) * jitter;
              array[index++] =
                pointB.y + (Math.random() - 0.5) * jitter;
              array[index++] =
                pointB.z + (Math.random() - 0.5) * jitter;
            }
          }
          while (index < array.length) array[index++] = 0;
          lightningGeometry.attributes.position.needsUpdate = true;
        }

        // ---------- 星空 / 粒子 ----------
        stars.rotation.y = elapsed * 0.01;
        for (let i = 0; i < particleCount; i++) {
          particlePositions[i * 3 + 1] +=
            Math.sin(elapsed + i) * 0.01 * delta * 60;
          if (particlePositions[i * 3 + 1] > 20) {
            particlePositions[i * 3 + 1] = -20;
          }
        }
        particleGeometry.attributes.position.needsUpdate = true;

        if (render) composer.render();
      } catch (error) {
        console.error("[flyingsword] frame error", error);
        if (debugWindow.__flyingsword) {
          debugWindow.__flyingsword.lastError =
            error instanceof Error
              ? (error.stack ?? error.message)
              : String(error);
        }
      }
    };

    if (debugWindow.__flyingsword) {
      debugWindow.__flyingsword.step = (dt = 1 / 60) => tick(dt);
      debugWindow.__flyingsword.advance = (frames = 60, dt = 1 / 60) => {
        for (let i = 0; i < frames; i++) tick(dt, false);
        tick(dt, true);
      };
    }

    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      tick(Math.min(clock.getDelta(), 0.05));
    });

    return () => {
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      if (debugWindow.__flyingsword?.getState === getDebugState) {
        delete debugWindow.__flyingsword;
      }

      for (const ribbon of ribbons) ribbon.dispose();
      aura.geometry.dispose();
      aura.material.dispose();
      shieldOrb.geometry.dispose();
      shieldOrb.material.dispose();
      swords.dispose();
      swordGeometry.dispose();
      swordMaterial.dispose();
      for (const tier of lotusMeshes) {
        tier.mesh.dispose();
      }
      lotusHalo.geometry.dispose();
      lotusHalo.material.dispose();

      starGeometry.dispose();
      starMaterial.dispose();
      particleGeometry.dispose();
      particleMaterial.dispose();

      magicGeometry.dispose();
      magicMaterial.dispose();

      lightningGeometry.dispose();
      lightningMaterial.dispose();

      bloomPass.dispose();
      composer.dispose();

      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [handState, formation]);

  return <div ref={containerRef} className="sword-layer" />;
}
