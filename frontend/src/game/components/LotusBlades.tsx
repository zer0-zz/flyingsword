import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeSwordGeometry, makeSwordMaterial } from './SwordAppearance';

const TAU = Math.PI * 2;

const tiers = [
  { name: 'outer', count: 18, radius: 5.65, length: 1.36, width: 1.46, depth: .42, offset: .04, period: -30 },
  { name: 'inner', count: 24, radius: 3.5, length: .96, width: .95, depth: -.26, offset: .18, period: 20 },
  { name: 'short', count: 18, radius: 3.46, length: .57, width: .71, depth: .62, offset: .04 + Math.PI / 18, period: 11 },
];

function SwordTier({ tier, geometry, orbitTime }: {
  tier: typeof tiers[number]; geometry: THREE.BufferGeometry; orbitTime: RefObject<number>;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => makeSwordMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const pose = new THREE.Object3D();
    for (let i = 0; i < tier.count; i++) {
      const variation = Math.sin(i * 2.4 + tier.offset);
      const angle = tier.offset + i * TAU / tier.count + 0.023 * variation;
      const radius = tier.radius + .16 * Math.sin(i * 1.72);
      pose.position.set(radius * Math.cos(angle), radius * Math.sin(angle), tier.depth + .22 * variation);
      pose.rotation.set(0, 0, angle - Math.PI / 2 + variation * .035);
      pose.scale.set(tier.width * (1 + .12 * variation), tier.length * (1 + .22 * variation), 1);
      pose.updateMatrix();
      mesh.current.setMatrixAt(i, pose.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [tier]);
  useFrame(({ clock }) => {
    if (!mesh.current) return;
    mesh.current.rotation.z = orbitTime.current * TAU / tier.period;
    material.uniforms.animationTime.value = clock.elapsedTime;
  }, -1);
  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, tier.count]}>
      <primitive attach="material" object={material} />
    </instancedMesh>
  );
}

const centerBoltSlots = 5;
const boltSlots = centerBoltSlots + 2;
const boltSegments = 12;
const boltPeriod = 0.36;
const boltColor = new THREE.Color().setRGB(1.55, 0.83, 0.21);

function SwordLightning({ wheel, elapsed }: {
  wheel: RefObject<THREE.Group | null>; elapsed: RefObject<number>;
}) {
  const lines = useRef<THREE.LineSegments>(null);
  const [positions, colors] = useMemo(() => [
    new THREE.Float32BufferAttribute(new Float32Array(boltSlots * boltSegments * 6), 3),
    new THREE.Float32BufferAttribute(new Float32Array(boltSlots * boltSegments * 6), 3),
  ], []);
  const slots = useRef(Array.from({ length: boltSlots }, () => ({
    cycle: -1, from: 0, to: 0, bends: Array.from({ length: 9 }, () => 0),
  })));
  const anchors = useMemo(() => tiers.flatMap(tier =>
    Array.from({ length: tier.count }, () => new THREE.Vector3())), []);
  const { matrix, normal, previous, current, fork, end } = useMemo(() => ({
    matrix: new THREE.Matrix4(), normal: new THREE.Vector3(), previous: new THREE.Vector3(),
    current: new THREE.Vector3(), fork: new THREE.Vector3(), end: new THREE.Vector3(),
  }), []);

  useFrame(() => {
    if (!wheel.current || !lines.current) return;
    const time = elapsed.current - 0.7;
    lines.current.visible = time > 0;
    if (time <= 0) return;

    const outerBladeCount = tiers[0].count;
    let anchor = 0;
    for (const child of wheel.current.children) {
      if (!(child instanceof THREE.InstancedMesh)) continue;
      child.updateMatrix();
      for (let i = 0; i < child.count; i++) {
        child.getMatrixAt(i, matrix);
        const bladePoint = anchor < outerBladeCount ? 2.35 : 0.25;
        anchors[anchor++].set(0.06, bladePoint, 0.04).applyMatrix4(matrix).applyMatrix4(child.matrix);
      }
    }

    let vertex = 0;
    function writeSegment(start: THREE.Vector3, finish: THREE.Vector3, intensity: number) {
      positions.setXYZ(vertex, start.x, start.y, start.z);
      colors.setXYZ(vertex++, boltColor.r * intensity, boltColor.g * intensity, boltColor.b * intensity);
      positions.setXYZ(vertex, finish.x, finish.y, finish.z);
      colors.setXYZ(vertex++, boltColor.r * intensity, boltColor.g * intensity, boltColor.b * intensity);
    }

    slots.current.forEach((slot, index) => {
      const nearCenter = index < centerBoltSlots;
      const period = nearCenter ? boltPeriod + index * 0.018 : 0.53;
      const localTime = time + index * 0.083;
      const cycle = Math.floor(localTime / period);
      const age = localTime - cycle * period;
      if (slot.cycle !== cycle) {
        slot.cycle = cycle;
        const poolStart = nearCenter ? outerBladeCount : 0;
        const poolSize = nearCenter ? anchors.length - outerBladeCount : outerBladeCount;
        slot.from = poolStart + Math.floor(Math.random() * poolSize);
        const origin = anchors[slot.from];
        const neighbors = anchors.flatMap((point, i) => {
          if ((i >= outerBladeCount) !== nearCenter) return [];
          const distance = origin.distanceToSquared(point);
          return distance > 0.85 && distance < (nearCenter ? 16.0 : 14.0) ? [i] : [];
        });
        slot.to = neighbors[Math.floor(Math.random() * neighbors.length)] ?? slot.from;
        slot.bends = slot.bends.map(() => Math.random() - 0.5);
      }
      const start = anchors[slot.from];
      const finish = anchors[slot.to];
      normal.set(start.y - finish.y, finish.x - start.x, 0).normalize();
      const pulse = 0.5 + 0.5 * Math.cos(age * (nearCenter ? 139 : 112));
      const brightness = (1 - THREE.MathUtils.smoothstep(age, 0.045, 0.18)) *
        (0.44 + 0.56 * pulse) * (nearCenter ? 1.27 : 1.0);
      previous.copy(start);
      for (let step = 1; step <= 9; step++) {
        const fraction = step / 9;
        current.lerpVectors(start, finish, fraction)
          .addScaledVector(normal, slot.bends[step - 1] * 0.64 * Math.sin(Math.PI * fraction));
        writeSegment(previous, current, brightness);
        if (step === 4) fork.copy(current);
        previous.copy(current);
      }
      previous.copy(fork);
      for (let step = 1; step <= 3; step++) {
        end.copy(fork).lerp(finish, step * 0.22)
          .addScaledVector(normal, step * 0.17 + slot.bends[step] * 0.29);
        writeSegment(previous, end, brightness * (1 - step * 0.23));
        previous.copy(end);
      }
    });
    positions.needsUpdate = colors.needsUpdate = true;
  });

  return (
    <lineSegments ref={lines} frustumCulled={false} visible={false}>
      <bufferGeometry>
        <primitive attach="attributes-position" object={positions} />
        <primitive attach="attributes-color" object={colors} />
      </bufferGeometry>
      <lineBasicMaterial vertexColors transparent depthWrite={false}
        blending={THREE.AdditiveBlending} toneMapped={false} />
    </lineSegments>
  );
}

export function LotusBlades({ orbitTime, rotationTime }: {
  orbitTime: RefObject<number>; rotationTime: RefObject<number>;
}) {
  const geometry = useMemo(makeSwordGeometry, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const wheel = useRef<THREE.Group>(null);
  return (
    <group ref={wheel} name="lotus-sword-wheel" scale-x={1.27}>
      {tiers.map(tier => <SwordTier key={tier.name} tier={tier} geometry={geometry}
        orbitTime={rotationTime} />)}
      <SwordLightning wheel={wheel} elapsed={orbitTime} />
    </group>
  );
}
