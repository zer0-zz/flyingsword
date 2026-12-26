import { useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  varying vec2 vUv;
  uniform float progress;
  uniform float opacity;

  float band(float distanceToLine, float width) {
    return smoothstep(width, 0.0, abs(distanceToLine));
  }

  void main() {
    vec2 p = 2.0 * vUv - 1.0;
    float r = length(p);
    float a = atan(p.y, p.x);
    float fade = smoothstep(0.0, 0.08, progress) * (1.0 - smoothstep(0.72, 1.0, progress));

    float light = 0.0;
    // Concentric shockwave rings expanding outward at staggered phases.
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float phase = clamp(progress * 1.35 - fi * 0.14, 0.0, 1.0);
      float radius = mix(0.12, 1.12, smoothstep(0.0, 1.0, phase));
      float edge = band(r - radius, 0.012 + 0.03 * phase);
      float ripple = band(r - (radius - 0.03), 0.02);
      light += edge * (1.0 - phase * 0.55) * 1.25 + ripple * 0.35;
    }

    // Radial blade-likes streaks bursting through the ring gaps.
    float burst = smoothstep(0.22, 0.42, progress) * (1.0 - smoothstep(0.78, 0.98, progress));
    float rays = pow(max(0.0, cos(a * 40.0 + sin(a * 7.0 + progress * 6.0) * 0.4)), 26.0);
    float streak = band(fract(r * 2.4 - progress * 1.8) - 0.5, 0.08);
    streak *= smoothstep(0.12, 0.35, r);
    light += rays * burst * (0.35 + 0.55 * streak) * (1.0 - smoothstep(0.65, 1.05, r));

    vec3 color = vec3(0.35, 0.85, 1.35);
    gl_FragColor = vec4(color * light, opacity * clamp(light, 0.0, 1.0) * fade);
  }
`;

export function WhiteBurst({
  elapsed,
  duration,
}: {
  elapsed: RefObject<number>;
  duration: number;
}) {
  const uniforms = useMemo(
    () => ({ progress: { value: 0 }, opacity: { value: 1 } }),
    [],
  );
  useFrame(() => {
    uniforms.progress.value = THREE.MathUtils.clamp(
      elapsed.current / duration,
      0,
      1,
    );
  });

  return (
    <mesh position-z={-0.35} renderOrder={1}>
      <planeGeometry args={[24, 24]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </mesh>
  );
}
