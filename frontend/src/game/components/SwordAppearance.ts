import * as THREE from "three";

// Local +Z points along the flight path. Keep the original pivot and reach.
export function makeSwordGeometry() {
  const positions: number[] = [];
  const uvs: number[] = [];
  const surfaces: number[] = [];
  const indices: number[] = [];

  function vertex(x: number, y: number, z: number, u: number, part: number) {
    positions.push(x, y, z);
    uvs.push(u, z);
    surfaces.push(part);
  }

  // Join adjacent cross sections, including the duplicated seam of each ring.
  function connectRows(start: number, rows: number, stride: number) {
    for (let row = 0; row < rows - 1; row++) {
      for (let column = 0; column < stride - 1; column++) {
        const a = start + row * stride + column;
        const b = a + stride;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }

  // Fluted blade with a raised bamboo spine, recessed channels and a fine edge.
  const sections = [
    [-0.16, 0.074], [-0.10, 0.067], [-0.06, 0.104], [0, 0.105],
    [1.47, 0.082], [1.91, 0.069], [2.04, 0.058], [2.15, 0.034], [2.25, 0],
  ];
  const profile = [
    [-1, 0], [-0.83, 0.14], [-0.66, 0.18], [-0.39, 0.11], [-0.26, 0.26],
    [0, 0.36], [0.26, 0.26], [0.39, 0.11], [0.66, 0.18], [0.83, 0.14], [1, 0],
  ];
  for (const face of [-1, 1]) {
    const start = surfaces.length;
    for (const [z, width] of sections) {
      for (const [u, height] of profile) {
        vertex(-face * u * width, face * height * width, z, u, 0);
      }
    }
    connectRows(start, sections.length, profile.length);
  }

  function lathe(rings: number[][], segments: number, part: number) {
    const start = surfaces.length;
    for (const [z, radius] of rings) {
      for (let i = 0; i <= segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        vertex(radius * Math.cos(angle), radius * Math.sin(angle), z, i / segments, part);
      }
    }
    connectRows(start, rings.length, segments + 1);
  }

  // Flared pommel, two grip sections and the collar under the guard.
  lathe([
    [-0.95, 0], [-0.95, 0.092], [-0.938, 0.104], [-0.912, 0.103],
    [-0.9, 0.082], [-0.856, 0.062], [-0.59, 0.052], [-0.58, 0.065],
    [-0.559, 0.065], [-0.55, 0.052], [-0.278, 0.057], [-0.26, 0.083],
    [-0.22, 0.092], [-0.21, 0],
  ], 12, 1);
  lathe([
    [-0.24, 0], [-0.232, 0.105], [-0.219, 0.201], [-0.222, 0.216],
    [-0.212, 0.222], [-0.196, 0.219], [-0.192, 0.215], [-0.169, 0.215],
    [-0.165, 0.222], [-0.149, 0.221], [-0.143, 0.205], [-0.144, 0.105],
    [-0.117, 0.071], [-0.098, 0.058], [-0.085, 0],
  ], 20, 2);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("surface", new THREE.Float32BufferAttribute(surfaces, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const vertexShader = `
attribute float surface;
varying vec2 bladeUv;
varying float part;
varying float phase;
varying vec3 viewNormal;
varying vec3 localPosition;
void main() {
  bladeUv = uv;
  part = surface;
  localPosition = position;
  phase = dot(instanceMatrix[3].xy, vec2(0.78, 0.42));
  mat3 basis = mat3(instanceMatrix);
  vec3 scale2 = vec3(dot(basis[0],basis[0]), dot(basis[1],basis[1]), dot(basis[2],basis[2]));
  viewNormal = normalMatrix * basis * (normal / scale2);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
}`;

const fragmentShader = `
uniform float animationTime;
uniform float brightness;
uniform float whiteMode;
varying vec2 bladeUv;
varying float part;
varying float phase;
varying vec3 viewNormal;
varying vec3 localPosition;

// Average fine ornament at distance so narrow bands don't sparkle as swords move.
float band(float distanceToLine, float width, float pixel) {
  float blur = max(pixel * .5, .0001);
  return smoothstep(-blur, blur, distanceToLine + width)
       - smoothstep(-blur, blur, distanceToLine - width);
}

void main() {
  float u = bladeUv.x;
  float z = bladeUv.y;
  float x = abs(u);
  float du = fwidth(u);
  float dz = fwidth(z);
  vec3 n = normalize(viewNormal);
  float reflection = dot(n, normalize(vec3(-.35,.64,.72)));
  float shine = pow(max(0., reflection), 18.) + .45 * pow(abs(n.y), 14.);
  float sweep = pow(.5 + .5*cos(phase + animationTime * 1.45 - z * 3.), 10.);
  vec3 gold = mix(vec3(.95,.50,.105), vec3(.52,.76,1.), whiteMode) * (.71 + .54 * shine + .24 * sweep);
  vec3 jade = mix(vec3(.015,.49,.285), vec3(.2,.55,1.), whiteMode);
  vec3 glint = mix(vec3(.47,1.,.78), vec3(.88,.96,1.), whiteMode);
  vec3 dark = mix(vec3(.001,.018,.012), vec3(.02,.07,.14), whiteMode);
  vec3 darkHilt = mix(vec3(.001,.017,.012), vec3(.02,.07,.14), whiteMode);
  vec3 color;
  if (part < .5) {
    float spine = 1. - smoothstep(.18,.39,x);
    float jointPhase = 3.1*z + .64*z*z + .25 + .36*x*x;
    float joint = fract(jointPhase + .5) - .5;
    float detail = 1. - smoothstep(.14,.65, du);
    float node = band(joint, .049, fwidth(jointPhase)) * detail * spine;
    float flare = exp(-abs(joint)*13.) * detail;
    float rib = band(u + .12 + .068*flare, .048, du);
    float flute = band(x - .68, .033, du);
    float edge = band(x - .94, .062, du);
    float filigree = sin(225.*z + 5.*sin(77.*x)) * (1. - smoothstep(.004,.025,dz));
    color = dark + jade * (.11 + .22*spine + .09*u + .10*sweep);
    color *= 1. - .71 * band(x - .395, .059, du) - .58*node;
    color += glint * (.38*rib + .19*flute + .09*shine + .48*node*step(0.,joint));
    color = mix(color, gold * (1. + .28*filigree), edge);
  } else {
    float radius = length(localPosition.xy);
    float angle = 6.2831853*u;
    color = darkHilt + jade * (.16*max(0.,reflection) + .08*sweep) + glint*.14*shine;
    if (part < 1.5) {
      float t = fract((z + .9)/.33);
      float leaf = sin(3.*angle + 8.*t) + .68*cos(6.2831853*t);
      float engraving = band(leaf,.13,fwidth(leaf)) * smoothstep(.0,.18,t) * (1.-smoothstep(.82,1.,t));
      color += jade * engraving * .63;
      float trim = band(z+.928,.006,dz) + band(z+.57,.004,dz) + band(z+.247,.007,dz);
      color = mix(color,gold,min(1.,trim));
    } else {
      float braid = cos(40.*angle) * (1. - smoothstep(.003,.023,du));
      float rim = band(z+.181,.013,dz) * smoothstep(.19,.21,radius);
      float inlay = band(radius-.112,.008,fwidth(radius));
      color += jade * .24 * smoothstep(.18,.22,radius);
      color = mix(color,gold*(1.+.32*braid),max(rim,inlay));
    }
  }
  gl_FragColor = vec4(color * brightness, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeSwordMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { animationTime: { value: 0 }, brightness: { value: 1 }, whiteMode: { value: 0 } },
    vertexShader,
    fragmentShader,
    toneMapped: false,
  });
}
