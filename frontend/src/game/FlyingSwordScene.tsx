import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { HandState, HandStateRef } from "./types";

const SWORD_LENGTH = 0.95;
const TRAIL_POINTS = 24;

function makeGlowTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, "rgba(160, 250, 255, 1)");
  gradient.addColorStop(0.25, "rgba(34, 211, 238, 0.65)");
  gradient.addColorStop(1, "rgba(34, 211, 238, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSword() {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const textures: THREE.Texture[] = [];

  const bladeMaterial = new THREE.MeshStandardMaterial({
    color: "#dffbff",
    emissive: new THREE.Color("#22d3ee"),
    emissiveIntensity: 1.8,
    metalness: 0.75,
    roughness: 0.22,
  });
  materials.push(bladeMaterial);

  const bladeGeometry = new THREE.BoxGeometry(
    0.055,
    SWORD_LENGTH * 0.78,
    0.02,
  );
  geometries.push(bladeGeometry);
  const blade = new THREE.Mesh(bladeGeometry, bladeMaterial);
  blade.position.y = SWORD_LENGTH * 0.42;
  group.add(blade);

  const tipGeometry = new THREE.ConeGeometry(0.04, 0.18, 4);
  geometries.push(tipGeometry);
  const tip = new THREE.Mesh(tipGeometry, bladeMaterial);
  tip.position.y = SWORD_LENGTH * 0.82;
  group.add(tip);

  const goldMaterial = new THREE.MeshStandardMaterial({
    color: "#fbbf24",
    emissive: new THREE.Color("#f59e0b"),
    emissiveIntensity: 0.9,
    metalness: 0.9,
    roughness: 0.3,
  });
  materials.push(goldMaterial);

  const guardGeometry = new THREE.BoxGeometry(0.3, 0.035, 0.06);
  geometries.push(guardGeometry);
  group.add(new THREE.Mesh(guardGeometry, goldMaterial));

  const hiltGeometry = new THREE.CylinderGeometry(0.028, 0.032, 0.28, 8);
  geometries.push(hiltGeometry);
  const hilt = new THREE.Mesh(hiltGeometry, goldMaterial);
  hilt.position.y = -0.15;
  group.add(hilt);

  const pommelGeometry = new THREE.SphereGeometry(0.045, 12, 12);
  geometries.push(pommelGeometry);
  const pommel = new THREE.Mesh(pommelGeometry, goldMaterial);
  pommel.position.y = -0.3;
  group.add(pommel);

  const glowTexture = makeGlowTexture();
  textures.push(glowTexture);
  const glowMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: "#22d3ee",
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.push(glowMaterial);
  const glow = new THREE.Sprite(glowMaterial);
  glow.position.y = SWORD_LENGTH * 0.42;
  glow.scale.setScalar(1.05);
  group.add(glow);

  return { group, glow, materials, geometries, textures };
}

function createMagicCircle() {
  const group = new THREE.Group();
  const inner = new THREE.Group();
  group.add(inner);

  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: "#22d3ee",
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  materials.push(ringMaterial);

  const outerGeometry = new THREE.RingGeometry(0.56, 0.585, 96);
  geometries.push(outerGeometry);
  group.add(new THREE.Mesh(outerGeometry, ringMaterial));

  const innerGeometry = new THREE.RingGeometry(0.43, 0.445, 96);
  geometries.push(innerGeometry);
  group.add(new THREE.Mesh(innerGeometry, ringMaterial));

  const runeMaterial = new THREE.MeshBasicMaterial({
    color: "#fbbf24",
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  materials.push(runeMaterial);

  const runeGeometry = new THREE.PlaneGeometry(0.025, 0.09);
  geometries.push(runeGeometry);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const rune = new THREE.Mesh(runeGeometry, runeMaterial);
    rune.position.set(Math.cos(angle) * 0.49, Math.sin(angle) * 0.49, 0);
    rune.rotation.z = angle + Math.PI / 2;
    inner.add(rune);
  }

  return { group, inner, materials, geometries };
}

function createTrail() {
  const positions = new Float32Array(TRAIL_POINTS * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({
    color: "#22d3ee",
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const line = new THREE.Line(geometry, material);
  line.frustumCulled = false;
  line.visible = false;
  return { line, positions, geometry, material };
}

export function FlyingSwordScene({ handState }: { handState: HandStateRef }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 0, 5);

    scene.add(new THREE.AmbientLight(0xffffff, 1.0));
    const keyLight = new THREE.PointLight(0x67e8f9, 30, 30);
    keyLight.position.set(0, 0, 4);
    scene.add(keyLight);

    const sword = createSword();
    sword.group.scale.setScalar(0);
    scene.add(sword.group);

    const circle = createMagicCircle();
    circle.group.scale.setScalar(0);
    circle.group.position.z = -0.2;
    scene.add(circle.group);

    const trail = createTrail();
    scene.add(trail.line);

    const resize = () => {
      const width = container.clientWidth || 1;
      const height = container.clientHeight || 1;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    const target = new THREE.Vector3();
    const previousTarget = new THREE.Vector3();
    const velocity = new THREE.Vector2();
    let angle = 0;
    let initialized = false;

    const wrapAngle = (value: number) =>
      Math.atan2(Math.sin(value), Math.cos(value));

    let overrideHand: HandState | null = null;

    const getDebugState = () => {
      const current = overrideHand ?? handState.current;
      return {
        present: current.present,
        gesture: current.gesture,
        sword: {
          x: sword.group.position.x,
          y: sword.group.position.y,
          scale: sword.group.scale.x,
        },
        circle: {
          x: circle.group.position.x,
          y: circle.group.position.y,
          scale: circle.group.scale.x,
        },
      };
    };

    // 调试钩子：可以在控制台注入一只假手，验证坐标映射和动画
    const debugWindow = window as unknown as {
      __flyingsword?: {
        getState: typeof getDebugState;
        setHand: (state: HandState | null) => void;
      };
    };
    debugWindow.__flyingsword = {
      getState: getDebugState,
      setHand: (state) => {
        overrideHand = state;
      },
    };

    renderer.setAnimationLoop(() => {
      const delta = Math.min(clock.getDelta(), 0.05);
      const hs = overrideHand ?? handState.current;

      // 视口在 z=0 平面的世界尺寸
      const viewHeight =
        2 *
        Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) *
        camera.position.z;
      const viewWidth = viewHeight * camera.aspect;

      // 归一化坐标 → 世界坐标（摄像头画面是镜像的，x 取反）
      target.set(
        (0.5 - hs.tipX) * viewWidth,
        (0.5 - hs.tipY) * viewHeight,
        0,
      );
      const centerX = (0.5 - hs.centerX) * viewWidth;
      const centerY = (0.5 - hs.centerY) * viewHeight;

      if (!initialized && hs.present) {
        sword.group.position.copy(target);
        previousTarget.copy(target);
        initialized = true;
      }

      // 平滑跟随
      const follow = 1 - Math.exp(-14 * delta);
      sword.group.position.lerp(target, follow);

      // 握拳收剑、张掌展开、没手时隐藏
      const targetScale = !hs.present
        ? 0
        : hs.gesture === "fist"
          ? 0.2
          : hs.gesture === "palm"
            ? 1.25
            : 1;
      const scale = THREE.MathUtils.damp(
        sword.group.scale.x,
        targetScale,
        10,
        delta,
      );
      sword.group.scale.setScalar(scale);

      // 剑尖朝运动方向；静止时保持上一方向
      velocity.set(
        target.x - previousTarget.x,
        target.y - previousTarget.y,
      );
      if (velocity.lengthSq() > 1e-6) {
        const desired = Math.atan2(velocity.y, velocity.x) - Math.PI / 2;
        const difference = wrapAngle(desired - angle);
        angle = wrapAngle(angle + difference * (1 - Math.exp(-12 * delta)));
      }
      sword.group.rotation.z = angle;
      previousTarget.copy(target);

      // 捏合时剑光增强
      const glowMaterial = sword.glow.material as THREE.SpriteMaterial;
      glowMaterial.opacity = THREE.MathUtils.damp(
        glowMaterial.opacity,
        hs.gesture === "pinch" ? 0.95 : 0.55,
        8,
        delta,
      );

      // 法阵跟随手心
      circle.group.position.x = THREE.MathUtils.damp(
        circle.group.position.x,
        centerX,
        10,
        delta,
      );
      circle.group.position.y = THREE.MathUtils.damp(
        circle.group.position.y,
        centerY,
        10,
        delta,
      );
      circle.group.scale.setScalar(
        THREE.MathUtils.damp(circle.group.scale.x, hs.present ? 1 : 0, 8, delta),
      );
      circle.inner.rotation.z += delta * 0.6;
      circle.group.rotation.z -= delta * 0.25;

      // 拖尾
      const position = sword.group.position;
      const points = trail.positions;
      points.copyWithin(0, 3);
      points[points.length - 3] = position.x;
      points[points.length - 2] = position.y;
      points[points.length - 1] = position.z;
      trail.geometry.attributes.position.needsUpdate = true;
      trail.line.visible = hs.present && scale > 0.3;

      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      if (debugWindow.__flyingsword?.getState === getDebugState) {
        delete debugWindow.__flyingsword;
      }
      trail.geometry.dispose();
      trail.material.dispose();
      for (const geometry of sword.geometries) geometry.dispose();
      for (const material of sword.materials) material.dispose();
      for (const texture of sword.textures) texture.dispose();
      for (const geometry of circle.geometries) geometry.dispose();
      for (const material of circle.materials) material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [handState]);

  return <div ref={containerRef} className="sword-layer" />;
}
