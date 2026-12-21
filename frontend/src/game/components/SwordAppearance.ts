import * as THREE from 'three';

// Maps the shared +Y blade to the original swarm's +Z axes and bounds.
export function fitSwordToSwarm(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  return new THREE.Matrix4().makeTranslation(0, 0, 0.65)
    .multiply(new THREE.Matrix4().makeScale(0.5 / size.x, 0.24 / size.z, 3.2 / size.y))
    .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
}

// Local +Y points from the grip towards the tip. UV.x runs from -1 to 1
// across the blade, so its bright edges follow the taper down to a point.
export function makeSwordGeometry() {
  const positions: number[] = [], uvs: number[] = [], surfaces: number[] = [], indices: number[] = [];
  function vertex(x: number, y: number, z: number, u: number, surface: number) {
    positions.push(x, y, z);
    uvs.push(u, y);
    surfaces.push(surface);
    return positions.length / 3 - 1;
  }
  const sections = [[0, 0.075], [0.18, 0.13], [0.31, 0.105], [2.35, 0.18], [2.82, 0.13], [3.55, 0]];
  for (const [y, halfWidth] of sections) {
    for (const u of [-1, 0, 1]) vertex(u * halfWidth, y, (1 - Math.abs(u)) * halfWidth * 0.55, u, 0);
  }
  for (let row = 0; row < sections.length - 1; row++) {
    for (let side = 0; side < 2; side++) {
      const a = row * 3 + side;
      indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    }
  }
  // Inlaid grip, stepped collar, pommel, and upswept quillons.
  function diamond(x: number, y: number, w: number, h: number, surface: number) {
    const start = vertex(x, y - h, 0.01, 0, surface);
    vertex(x + w, y, 0.02, 1, surface);
    vertex(x, y + h, 0.01, 0, surface);
    vertex(x - w, y, 0.02, -1, surface);
    vertex(x, y, 0.07, 0, surface);
    for (let side = 0; side < 4; side++) indices.push(start + side, start + (side + 1) % 4, start + 4);
  }
  diamond(0, -0.31, 0.066, 0.35, 2);
  for (let wrap = 0; wrap < 4; wrap++) diamond(0, -0.18 - wrap * 0.09, 0.058, 0.022, 1);
  diamond(0, -0.61, 0.082, 0.095, 1);
  for (const sign of [-1, 1]) {
    diamond(sign * 0.105, -0.025, 0.145, 0.082, 1);
    diamond(sign * 0.223, 0.035, 0.056, 0.09, 1);
  }
  diamond(0, 0, 0.118, 0.14, 1);
  diamond(0, 0.02, 0.058, 0.07, 2);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('surface', new THREE.Float32BufferAttribute(surfaces, 1));
  geometry.setIndex(indices);
  return geometry;
}

const vertexShader = `
attribute float surface;
varying vec2 bladeUv;
varying float part;
varying float phase;
void main() {
  bladeUv = uv;
  part = surface;
  phase = dot(instanceMatrix[3].xy, vec2(0.78, 0.42));
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
}`;

const fragmentShader = `
uniform float animationTime;
varying vec2 bladeUv;
varying float part;
varying float phase;
void main() {
  float u = bladeUv.x, y = bladeUv.y;
  float bevel = smoothstep(.86, 1.0, abs(u));
  float ridge = 1.0 - smoothstep(.012, .12, abs(u));
  vec3 color;
  if (part < .5) {
    vec3 left = vec3(.012,.28,.18);
    vec3 right = vec3(.004,.095,.07);
    vec3 gold = vec3(1.55,.80,.13);
    vec3 jade = vec3(.12,.88,.58);
    float filament = .12 * pow(.5 + .5*cos(19.*u + 5.*y + 2.*sin(3.*y)), 7.);
    float highlight = pow(max(0.,cos(phase + animationTime*.82 - y*1.2)), 18.);
    vec3 face = mix(left,right,step(0.,u)) + jade * (.37*ridge + filament);
    // Match the staggered yellow flash on the other formations.
    float auraPulse = smoothstep(0.27, 0.82, sin(animationTime * 20.0 + phase * 2.8));
    float bodyGlow = (0.65 + 0.35 * ridge) * (1.0 - bevel);
    face += vec3(1.0, 0.73, 0.085) * (0.66 * bodyGlow * auraPulse);
    color = mix(face, gold * (.58 + .26 * highlight), .68 * bevel);
    color += jade * (highlight * .10 * (1. - bevel));
  } else if (part < 1.5) {
    color = mix(vec3(.38,.14,.012), vec3(1.23,.77,.16), abs(u-.18));
  } else {
    color = mix(vec3(.012,.13,.09),vec3(.13,.54,.32),1.-abs(u));
  }
  gl_FragColor = vec4(color, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeSwordMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      animationTime: { value: 0 },
    },
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}
