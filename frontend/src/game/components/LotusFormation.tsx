import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useHandStore } from '../store';
import { LotusBlades } from './LotusBlades';
import { WhiteBurst } from './WhiteBurst';
import { LotusHalo } from './LotusHalo';

type SwarmState = {
  positions: THREE.Vector3[];
  velocities: THREE.Vector3[];
  swarm: RefObject<THREE.InstancedMesh | null>;
  swarmToBlade: THREE.Matrix4;
  onSettled: () => void;
};

const formationTime = 1.28;
const trailSteps = 8;
const trailLimit = 60;
const trailGold = new THREE.Color().setRGB(1.2, 0.71, 0.19);
const trailJade = new THREE.Color().setRGB(0.08, 0.96, 0.65);
const trailWhite = new THREE.Color().setRGB(1.55, 2.0, 2.35);
const trailCyan = new THREE.Color().setRGB(0.24, 1.08, 1.78);

type Turn = { point: THREE.Vector3; tangent: THREE.Vector3; time: number; arrival: number };

function flightPoint(result: THREE.Vector3, start: THREE.Vector3, end: THREE.Vector3,
  turn: Turn, velocity: THREE.Vector3, age: number) {
  const outward = age <= turn.time;
  const duration = outward ? turn.time : turn.arrival - turn.time;
  const t = THREE.MathUtils.clamp((outward ? age : age - turn.time) / duration, 0, 1);
  const tail = 1 - t;
  // Both curves share the same tangent at the turn, so the blade keeps moving through it.
  result.lerpVectors(outward ? start : turn.point, outward ? turn.point : end, t * t * (3 - 2 * t));
  return outward
    ? result.addScaledVector(velocity, duration * t * tail * tail)
      .addScaledVector(turn.tangent, -duration * t * t * tail)
    : result.addScaledVector(turn.tangent, duration * t * tail * tail);
}

function matchSwords(sources: THREE.Vector3[], targets: THREE.Vector3[]) {
  const occupied = new Set<number>();
  const assignments = new Array<number>(sources.length).fill(-1);
  // Reserve one nearby flying sword for each final sword position.
  targets.forEach((target, slot) => {
    let nearest = -1;
    let distance = Infinity;
    sources.forEach((source, i) => {
      if (occupied.has(i)) return;
      const candidate = source.distanceToSquared(target);
      if (candidate >= distance) return;
      nearest = i;
      distance = candidate;
    });
    if (nearest < 0) return;
    occupied.add(nearest);
    assignments[nearest] = slot;
  });
  // Remaining swords converge on nearby slots and fold into the formation.
  return assignments.map((slot, i) => ({
    slot: slot >= 0 ? slot : targets.reduce((nearest, target, index) =>
      sources[i].distanceToSquared(target) < sources[i].distanceToSquared(targets[nearest]) ? index : nearest, 0),
    remains: slot >= 0,
  }));
}

export function LotusFormation({ positions, velocities, swarm, swarmToBlade, onSettled }: SwarmState) {
  const wheel = useRef<THREE.Group>(null);
  const burst = useRef(
    useHandStore.getState().swordStyle === 'white' &&
      useHandStore.getState().previousGestureMode === 'DAGENG',
  ).current;
  const transitionDuration = burst ? 1.85 : formationTime;
  const trailGeometry = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    for (const attribute of ['position', 'color']) {
      geometry.setAttribute(attribute, new THREE.BufferAttribute(
        new Float32Array(trailLimit * trailSteps * 2 * 3), 3,
      ).setUsage(THREE.DynamicDrawUsage));
    }
    geometry.setDrawRange(0, 0);
    return geometry;
  }, []);
  useEffect(() => () => trailGeometry.dispose(), [trailGeometry]);
  const orbitTime = useRef(0);
  const rotationTime = useRef(0);
  const orbitStart = useRef<number | null>(null);
  const haloElapsed = useRef(0);
  const target = useRef(new THREE.Vector3());
  const lastSeen = useRef(-Infinity);
  const gathering = useRef(true);
  const transition = useRef<{
    sources: THREE.Matrix4[];
    targets: THREE.Matrix4[];
    directions: number[];
    velocities: THREE.Vector3[];
    assignments: ReturnType<typeof matchSwords>;
    turns: Turn[];
  } | null>(null);
  const blend = useMemo(() => ({
    from: new THREE.Object3D(), to: new THREE.Object3D(), pose: new THREE.Object3D(),
    radial: new THREE.Vector3(), forward: new THREE.Vector3(),
    flight: new THREE.Object3D(), trailPoint: new THREE.Vector3(), previous: new THREE.Vector3(),
  }), []);

  // 切换阵型时，从屏幕上各剑的实际位置释放原有剑群。
  useLayoutEffect(() => {
    const group = wheel.current!;
    return () => {
      if (useHandStore.getState().gestureMode === 'LOTUS') return;
      const source = swarm.current;
      if (source && gathering.current) {
        const matrix = new THREE.Matrix4();
        positions.forEach((position, i) => {
          source.getMatrixAt(i, matrix);
          position.setFromMatrixPosition(matrix);
          velocities[i].setScalar(0);
        });
        return;
      }
      const transforms: THREE.Matrix4[] = [];
      group.traverse(child => {
        if (!(child instanceof THREE.InstancedMesh)) return;
        for (let i = 0; i < child.count; i++) {
          const matrix = new THREE.Matrix4();
          child.getMatrixAt(i, matrix);
          transforms.push(matrix.premultiply(child.matrixWorld));
        }
      });
      if (!transforms.length) return;
      positions.forEach((position, i) => {
        position.set(0, 0, 2.4 * i / positions.length - 0.3).applyMatrix4(transforms[i % transforms.length]);
        velocities[i].setScalar(0);
      });
    };
  }, [positions, velocities, swarm]);

  useFrame(({ camera, viewport, clock }, delta) => {
    const group = wheel.current!;
    const { targetPosition, isTracking } = useHandStore.getState();
    const now = clock.elapsedTime;
    orbitStart.current ??= now;
    if (isTracking) {
      lastSeen.current = now;
    }
    orbitTime.current = now - orbitStart.current;
    const returnTime = Math.max(0, orbitTime.current - 0.32);
    rotationTime.current = orbitTime.current + 0.92 * (1 - Math.exp(-returnTime / 0.27));
    haloElapsed.current = orbitTime.current - 0.46;
    const { width, height } = viewport.getCurrentViewport(camera);
    const span = Math.min(width, height);
    const center = target.current;
    if (isTracking) {
      center.set(targetPosition.x * 0.58, targetPosition.y * 0.32, 0);
    } else if (now - lastSeen.current > 0.35) {
      center.set(0, 0, 0);
    }
    group.position.lerp(center, 1 - Math.exp(-9 * delta));
    group.quaternion.copy(camera.quaternion);
    const unfold = THREE.MathUtils.smoothstep(orbitTime.current, 0, 0.8);
    group.scale.setScalar(span / 21.5 * (0.78 + 0.22 * unfold));
  }, -2);

  useFrame(() => {
    const source = swarm.current;
    const blades = wheel.current?.getObjectByName('lotus-sword-wheel');
    if (!source || !blades || !gathering.current) return;
    blades.visible = false;
    blades.updateWorldMatrix(true, true);
    if (!transition.current) {
      const sources = Array.from({ length: source.count }, (_, i) => {
        const matrix = new THREE.Matrix4();
        source.getMatrixAt(i, matrix);
        return matrix;
      });
      const targets: THREE.Matrix4[] = [];
      const directions: number[] = [];
      blades.children.forEach(child => {
        if (!(child instanceof THREE.InstancedMesh)) return;
        const direction = directions.length === 0 ? -1 : 1;
        for (let i = 0; i < child.count; i++) {
          targets.push(new THREE.Matrix4());
          directions.push(direction);
        }
      });
      transition.current = { sources, targets, directions, assignments: [], turns: [],
        velocities: velocities.map(velocity => velocity.clone().clampLength(0, 52)) };
    }
    const { sources, targets, directions, velocities: initialVelocities } = transition.current;
    const group = wheel.current!;
    let slot = 0;
    for (const child of blades.children) {
      if (!(child instanceof THREE.InstancedMesh)) continue;
      for (let i = 0; i < child.count; i++) {
        const matrix = targets[slot++];
        child.getMatrixAt(i, matrix);
        matrix.premultiply(child.matrixWorld).multiply(swarmToBlade);
      }
    }
    if (!transition.current.assignments.length) {
      const origin = (matrix: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(matrix);
      const starts = sources.map(origin);
      const ends = targets.map(origin);
      const assignments = matchSwords(starts, ends);
      transition.current.assignments = assignments;
      const center = group.position;
      const localRotation = group.quaternion.clone().invert();
      const sourceAngles = starts.map(start => {
        const local = start.clone().sub(center).applyQuaternion(localRotation);
        return Math.atan2(local.y, local.x);
      });
      const ordered = sources.map((_, i) => i).sort((a, b) => sourceAngles[a] - sourceAngles[b]);
      const ranks = ordered.map(() => 0);
      ordered.forEach((index, rank) => { ranks[index] = rank; });
      const radius = group.scale.x * 12.2;
      transition.current.turns = assignments.map(({ slot, remains }, i) => {
        const spread = ranks[i] / sources.length * Math.PI * 2 - Math.PI;
        const goal = ends[slot].clone().sub(center).applyQuaternion(localRotation);
        const direction = directions[slot];
        const variation = (i * 73 % 113) / 112;
        const bearing = remains
          ? Math.atan2(goal.y, goal.x) - direction * (0.52 + 0.40 * variation)
          : spread + direction * (0.24 + 0.36 * variation);
        const range = radius * (0.93 + 0.33 * variation) * (burst ? 1.38 : 1);
        const point = new THREE.Vector3(Math.cos(bearing) * range, Math.sin(bearing) * range * 0.79,
          (variation - 0.5) * radius * 0.55).applyQuaternion(group.quaternion).add(center);
        const tangent = new THREE.Vector3(-Math.sin(bearing), Math.cos(bearing) * 0.79, 0)
          .applyQuaternion(group.quaternion).multiplyScalar(radius * direction * (2 + 0.85 * variation));
        return { point, tangent,
          time: (0.36 + 0.13 * variation) * (burst ? 1.05 : 1),
          arrival: (remains ? 1.02 + 0.23 * variation : 0.92 + 0.30 * variation) * (burst ? 1.25 : 1) };
      });
    }

    const age = orbitTime.current;
    const progress = age / transitionDuration;
    if (progress >= 1) {
      gathering.current = false;
      source.visible = false;
      blades.visible = true;
      trailGeometry.setDrawRange(0, 0);
      transition.current = null;
      onSettled();
      return;
    }
    const { from, to, pose, radial, forward, flight, trailPoint, previous } = blend;
    const turns = transition.current.turns;
    const trailPositions = trailGeometry.getAttribute('position');
    const trailColors = trailGeometry.getAttribute('color');
    let vertex = 0;
    transition.current.assignments.forEach(({ slot, remains }, i) => {
      sources[i].decompose(from.position, from.quaternion, from.scale);
      targets[slot].decompose(to.position, to.quaternion, to.scale);
      const turn = turns[i];
      const returnProgress = THREE.MathUtils.clamp((age - turn.time) / (turn.arrival - turn.time), 0, 1);
      const arrival = THREE.MathUtils.smoothstep(returnProgress, 0, 1);
      if (!remains) to.position.addScaledVector(radial.copy(to.position).sub(group.position), -0.42);
      const initialVelocity = initialVelocities[i];
      flightPoint(pose.position, from.position, to.position, turn, initialVelocity, age);
      flightPoint(forward, from.position, to.position, turn, initialVelocity, age + 0.012);
      pose.quaternion.copy(from.quaternion);
      if (forward.distanceToSquared(pose.position) > 0.0001) {
        flight.position.copy(pose.position);
        flight.lookAt(forward);
        pose.quaternion.slerp(flight.quaternion, THREE.MathUtils.smoothstep(age, 0.018, 0.17));
      }
      pose.quaternion.slerp(to.quaternion, THREE.MathUtils.smoothstep(returnProgress, 0.50, 0.98));
      pose.scale.lerpVectors(from.scale, to.scale, arrival);
      if (!remains) {
        const escort = i % 4 === 0;
        pose.scale.multiplyScalar(1 - THREE.MathUtils.smoothstep(returnProgress,
          escort ? 0.28 : 0.05, escort ? 0.91 : 0.63));
      }
      pose.updateMatrix();
      source.setMatrixAt(i, pose.matrix);
      if (!remains || age <= 0 || returnProgress >= 1 || vertex >= trailLimit * trailSteps * 2) return;
      const whiteStyle = useHandStore.getState().swordStyle === 'white';
      const color = whiteStyle
        ? (slot % 4 === 0 ? trailWhite : trailCyan)
        : (slot % 4 === 0 ? trailGold : trailJade);
      const strength = 1.32 * THREE.MathUtils.smoothstep(age, 0.02, 0.16) * (1 - arrival);
      previous.copy(pose.position);
      for (let step = 1; step <= trailSteps; step++) {
        const fraction = step / trailSteps;
        flightPoint(trailPoint, from.position, to.position, turn, initialVelocity, age - 0.22 * fraction);
        const brightness = strength * (1 - fraction);
        trailPositions.setXYZ(vertex, previous.x, previous.y, previous.z);
        trailColors.setXYZ(vertex++, color.r * brightness, color.g * brightness, color.b * brightness);
        trailPositions.setXYZ(vertex, trailPoint.x, trailPoint.y, trailPoint.z);
        trailColors.setXYZ(vertex++, color.r * brightness, color.g * brightness, color.b * brightness);
        previous.copy(trailPoint);
      }
    });
    trailGeometry.setDrawRange(0, vertex);
    trailPositions.needsUpdate = trailColors.needsUpdate = true;
    source.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <group ref={wheel}>
        <LotusHalo elapsed={haloElapsed} />
        {burst && <WhiteBurst elapsed={orbitTime} duration={transitionDuration} />}
        <LotusBlades orbitTime={orbitTime} rotationTime={rotationTime} />
      </group>
      <lineSegments geometry={trailGeometry} frustumCulled={false}>
        <lineBasicMaterial vertexColors transparent depthWrite={false} toneMapped={false}
          blending={THREE.AdditiveBlending} />
      </lineSegments>
    </>
  );
}
