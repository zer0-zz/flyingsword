import { useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending } from 'three';
import { useHandStore } from '../store';

const vertexShader = `
  varying vec2 planePosition;

  void main() {
    planePosition = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  varying vec2 planePosition;
  uniform float elapsed;
  uniform float animationTime;
  uniform float whiteMode;
  const float TAU = 6.2831853;

  float stroke(float distanceToLine, float width, float pixel) {
    return 1.0 - smoothstep(max(width - pixel, 0.0), width + pixel, abs(distanceToLine));
  }

  float segment(vec2 p, vec2 a, vec2 b) {
    vec2 ab = b - a;
    return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
  }

  // Fold an annulus into equal cells. x follows the circumference, y the radius.
  vec2 ringCell(float angle, float radius, float count, float center) {
    float sector = TAU / count;
    float localAngle = (fract(angle / sector + 0.5) - 0.5) * sector;
    return vec2(localAngle * center, radius - center);
  }

  float softBand(float distanceToCenter, float width) {
    float x = distanceToCenter / width;
    return exp(-x * x);
  }

  void main() {
    vec3 gold = mix(vec3(1.0, 0.54, 0.073), vec3(0.34, 0.8, 1.0), whiteMode);
    vec3 jade = mix(vec3(0.09, 0.94, 0.59), vec3(0.58, 0.92, 1.0), whiteMode);
    float r = length(planePosition);
    float pixel = max(0.008, 0.65 * length(fwidth(planePosition)));
    float reveal = smoothstep(0.0, 0.14, elapsed - 0.065 * r);
    if (r > 12.0 || reveal <= 0.0) discard;
    float a = atan(planePosition.y, planePosition.x + 0.000001);
    float t = animationTime;
    vec3 light = vec3(0.0);

    if (r < 4.0) {
      float breath = 0.94 + 0.06 * sin(1.9 * t);
      float core = softBand(r, 0.15) + 0.13 * softBand(r, 0.43);
      light += jade * breath * (1.35 * core + stroke(r - 0.36, 0.026, pixel)
        + 0.54 * stroke(r - 0.57, 0.016, pixel) + 0.39 * stroke(r - 0.78, 0.019, pixel));

      float rayAngle = a + t * 0.045;
      vec2 ray = ringCell(rayAngle, r, 80.0, 1.3);
      float rayIndex = floor(rayAngle * 80.0 / TAU + 0.5);
      float rayEnd = 1.52 + 0.29 * mod(rayIndex, 2.0) + 0.09 * cos(rayIndex * TAU / 8.0);
      float rayMask = smoothstep(0.69, 0.96, r) * (1.0 - smoothstep(rayEnd - 0.19, rayEnd, r));
      light += gold * (0.90 * stroke(ray.x, 0.012, pixel) * rayMask);

      float scroll = a - t * 0.075;
      // Soft layers drift at different speeds and curl through the annulus.
      float drift = a - t * 0.54;
      float cloud = 0.52 + 0.28 * sin(5.0 * drift + 1.4 * sin(3.0 * drift))
        + 0.20 * cos(13.0 * drift + t * 0.42);
      float curl = r - 2.30 - 0.14 * sin(7.0 * drift) - 0.09 * cos(11.0 * drift + t);
      float haze = softBand(curl, 0.32) * (0.035 + 0.14 * cloud);
      float wisp = softBand(curl + 0.11 * sin(19.0 * drift - t), 0.095)
        * smoothstep(0.30, 0.95, cloud);
      float veil = softBand(r - 2.48 + 0.19 * sin(9.0 * a + t), 0.16)
        * smoothstep(-0.15, 0.96, cos(6.0 * a + t * 1.4));
      float sweep = a - t * 0.92;
      float arcHead = cos(4.0 * sweep + 0.42 * cos(3.0 * sweep));
      float arcGlow = smoothstep(0.36, 0.99, arcHead);
      float arcWave = r - 2.27 - 0.12 * sin(11.0 * sweep) - 0.06 * sin(27.0 * sweep + t);
      float greenArc = softBand(arcWave, 0.032 + 0.30 * pixel) * arcGlow;
      float greenEcho = softBand(arcWave - 0.17, 0.042)
        * smoothstep(0.40, 0.98, cos(5.0 * sweep + t * 0.42));
      float flicker = 0.63 + 0.37 * pow(0.5 + 0.5 * sin(t * 13.0 + 6.0 * sweep), 3.0);
      light += jade * (haze + 0.20 * wisp + 0.14 * veil
        + (0.78 * greenArc + 0.34 * greenEcho) * flicker);

      float rim = stroke(r - 3.63, 0.031, pixel) + 0.65 * stroke(r - 3.75, 0.014, pixel);
      rim += 0.76 * stroke(r - 3.19, 0.022, pixel) + 0.40 * stroke(r - 3.08, 0.014, pixel);
      light += gold * rim * (0.83 + 0.23 * cos(4.0 * a + t * 0.60));

      // Engrave the band with individual forked and stepped gold seals.
      vec2 seal = ringCell(a + t * 0.09, r, 24.0, 3.41);
      float sealIndex = floor((a + t * 0.09) * 24.0 / TAU + 0.5);
      seal.x *= mix(-1.0, 1.0, mod(sealIndex, 2.0));
      float mark = segment(seal, vec2(-0.11,-0.12), vec2(-0.11,0.12));
      mark = min(mark, segment(seal, vec2(-0.11,0.12), vec2(0.09,-0.05)));
      mark = min(mark, segment(seal, vec2(0.09,-0.05), vec2(0.17,0.07)));
      light += gold * 0.77 * stroke(mark, 0.019, pixel);

      vec2 clasp = ringCell(scroll, r, 8.0, 2.31);
      float diamond = abs(clasp.x) + 0.85 * abs(clasp.y);
      light += vec3(1.12, 0.79, 0.23) * (stroke(diamond - 0.13, 0.024, pixel)
        + 0.76 * exp(-dot(clasp, clasp) * 162.0));
    }
    if (r > 3.76) {
      // Golden streaks travel outward in staggered, fading bursts.
      float direction = a + 0.045 * t;
      float id = floor(direction * 153.0 / TAU + 0.5);
      float seed = fract(sin(id * 47.23) * 150.1);
      float age = fract(t * (0.21 + 0.34 * seed) + seed * 13.);
      float dr = r - (3.8 + age * (3.1 + 5.0 * seed));
      float dx = ringCell(direction, r, 153., r).x;
      float spark = exp(-abs(dr) * (5.0 + 10.0 * seed) - abs(dx) * 53.);
      light += gold * spark * 2.7 * sin(age * 3.14159);
      float ticks = stroke(ringCell(a - t * 0.08, r, 96., r).x, .009, pixel);
      light += gold * ticks * 0.48 * (1. - smoothstep(.06,.44,abs(r-4.16)));
      light += gold * 0.45 * stroke(r-4.21,.014,pixel);
    }
    if (r > 6.5) {
      // Thin arcs share a radius but split into strands where their paths diverge.
      float phase = a + t * 0.24;
      float radius = 8.24 + 0.115 * sin(4.0 * a) + 0.04 * sin(11.0 * a);
      float arc = r - radius;
      float breakMask = smoothstep(-0.36, 0.55, cos(5.0 * phase + sin(2.0 * phase)));
      float glint = pow(max(0.0, cos(3.0 * phase + 0.38 * sin(4.0 * phase))), 18.0);
      float mainArc = softBand(arc, 0.014 + pixel * 0.22);
      float firstThread = softBand(arc - 0.22 - 0.13 * sin(14.0 * phase), 0.010 + pixel * 0.22);
      float secondThread = softBand(arc + 0.34 + 0.16 * cos(17.0 * phase - t), 0.009 + pixel * 0.22);
      float fineSparks = softBand(arc - 0.62 + 0.23 * sin(23.0 * a + t), 0.031)
        * pow(max(0.0, cos(18.0 * phase - t)), 8.0);
      float gossamer = 0.0;
      for (int strand = 0; strand < 6; strand++) {
        float lane = float(strand);
        float thread = arc - (lane - 2.5) * 0.20
          - 0.14 * sin((9.0 + lane) * phase + lane * 2.31);
        float gap = smoothstep(-0.05, 0.89, cos((6.0 + lane) * phase - lane * 1.47 + t * 0.28));
        gossamer += softBand(thread, 0.008 + pixel * 0.23) * gap;
      }
      float thinMist = softBand(arc - 0.09 * sin(7.0 * phase), 0.40)
        * (0.026 + 0.06 * breakMask);
      light += gold * (mainArc * (0.42 * breakMask + 0.47 * glint)
        + thinMist + 0.19 * gossamer + 0.12 * softBand(arc, 0.11) * glint
        + 0.28 * firstThread * smoothstep(0.05, 0.82, sin(8.0 * phase))
        + 0.26 * secondThread * smoothstep(0.12, 0.88, cos(7.0 * phase - t))
        + 0.23 * fineSparks);
    }

    if (elapsed > 0.0 && elapsed < 0.93) {
      float front = elapsed * 12.7;
      float ripple = r - front - 0.065 * sin(17.0 * a + t * 3.0);
      float envelope = smoothstep(0.0, 0.12, elapsed) * (1.0 - smoothstep(0.45, 0.93, elapsed));
      float shards = 0.3 + 0.7 * pow(0.5 + 0.5 * cos(31.0 * a - 2.0 * t), 4.0);
      light += (jade * 0.63 * softBand(ripple + 0.16, 0.16)
        + gold * shards * (0.81 * softBand(ripple, 0.033 + pixel * 0.28)
        + 0.21 * softBand(ripple + 0.44, 0.078))) * envelope;
    }
    light *= mix(1.0, 0.78, whiteMode);
    gl_FragColor = vec4(light, reveal);
  }
`;

export function LotusHalo({ elapsed }: { elapsed: RefObject<number> }) {
  const uniforms = useMemo(() => ({
    elapsed: { value: 0 }, animationTime: { value: 0 }, whiteMode: { value: 0 },
  }), []);
  useFrame(({ clock }) => {
    uniforms.elapsed.value = elapsed.current;
    uniforms.animationTime.value = clock.elapsedTime;
    uniforms.whiteMode.value = useHandStore.getState().swordStyle === 'white' ? 1 : 0;
  });

  return (
    <mesh position-z={-0.22} scale={1.14}>
      <planeGeometry args={[24, 24]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
        toneMapped={false}
      />
    </mesh>
  );
}
