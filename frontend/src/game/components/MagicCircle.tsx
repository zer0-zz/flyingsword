import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useHandStore } from '../store';

// 简单的光圈材质 Shader
const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = `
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

export function MagicCircle() {
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const gestureMode = useHandStore((state) => state.gestureMode);
  const isTracking = useHandStore((state) => state.isTracking);

  // 目标透明度
  const opacityRef = useRef(0);

  useFrame(({ clock }) => {
    if (!meshRef.current || !materialRef.current) return;

    const time = clock.getElapsedTime();
    if (gestureMode === 'LOTUS') {
      opacityRef.current = 0;
      meshRef.current.visible = false;
      return;
    }
    const targetOpacity = gestureMode === 'DAGENG' ? 1 : 0;

    // 平滑淡入淡出
    opacityRef.current = THREE.MathUtils.lerp(
      opacityRef.current,
      targetOpacity,
      0.05
    );

    materialRef.current.uniforms.uTime.value = time;
    materialRef.current.uniforms.uOpacity.value = opacityRef.current;

    // 旋转动画
    meshRef.current.rotation.z = time * 0.1;

    // 如果完全不可见，稍微优化一下
    meshRef.current.visible = opacityRef.current > 0.01;

    if (meshRef.current.visible) {
      // 固定在上方较高的位置
      const targetPos = useHandStore.getState().targetPosition;
      meshRef.current.position.set(
        isTracking ? targetPos.x : 0,
        (isTracking ? targetPos.y : 0) + 15,
        isTracking ? targetPos.z : 0,
      );
    }
  });

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    }),
    []
  );

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2 - 0.32, 0, 0]} scale={[49, 49, 1]}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        transparent={true}
        side={THREE.DoubleSide}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        uniforms={uniforms}
      />
    </mesh>
  );
}
