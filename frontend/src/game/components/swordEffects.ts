import * as THREE from "three";

// Project a ribbon along each blade, even when the cutting edge faces the camera.
export function makeSwordAura() {
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, dragon: { value: 0 }, boltStrength: { value: 1 }, auraStrength: { value: 1 }, whiteMode: { value: 0 } },
    vertexShader: `
      uniform float dragon;
      varying vec2 blade;
      varying float seed;
      void main() {
        seed = float(gl_InstanceID) * 17.31;
        mat4 pose = modelViewMatrix * instanceMatrix;
        vec3 axis = pose[2].xyz;
        vec2 side = vec2(-axis.y,axis.x);
        side /= max(length(side), .0001);
        blade = vec2(position.x * (1. + .65*dragon), mix(-.22 - 3.1*dragon, 2.4, uv.y));
        vec4 p = pose[3] + pose[2]*blade.y;
        p.xy += side * blade.x * length(pose[0].xyz);
        p.z += .09 * length(pose[0].xyz);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float time, dragon, boltStrength, auraStrength, whiteMode;
      varying vec2 blade;
      varying float seed;
      float jitter(float t) {
        vec2 knots = floor(t) + vec2(0.,1.);
        vec2 values = fract(sin(knots*24.73 + seed)*738.12) - .5;
        return mix(values.x, values.y, fract(t));
      }
      void main() {
        float x = blade.x, z = blade.y;
        float phase = seed + time*5.;
        float pulse = .5 + .5*sin(phase - z*3.);
        float bend = jitter(z*6. - time*2.)*.24 + jitter(z*23.+time*4.)*.10;
        float arc = x - bend - .085*sin(phase+z*4.);
        float width = max(.012, .5*fwidth(x));
        float bolt = exp(-abs(arc)/width) * (.012/width);
        float fork = arc - (.33 + .13*sin(seed))*sin(z*4.+phase) + .45*bend;
        bolt += .62*exp(-abs(fork)/width)*(.012/width)*pow(pulse,3.);
        float mask = smoothstep(-.2,.12,z)*(1.-smoothstep(1.94,2.32,z));
        vec3 boltColor = mix(vec3(1.9,1.42,.72), vec3(.82,1.25,1.75), whiteMode);
        vec3 light = boltColor*bolt*boltStrength*(.46+.88*pulse);
        light += mix(vec3(.015,.095,.085), vec3(.02,.08,.18), whiteMode)*exp(-abs(x)*6.);
        light *= mask;
        if (dragon > .5) {
          float fade = smoothstep(-3.32,-.25,z)*(1.-smoothstep(1.85,2.4,z));
          float wave = sin(z*3.+phase + .6*sin(9.*z+phase));
          float mist = exp(-abs(x-.16*wave)*5.)*(.65+.35*wave);
          float stream = exp(-abs(abs(x)-.19-.095*wave)*32.);
          light += mix(vec3(.055,.95,.68), vec3(.32,.66,1.), whiteMode)*fade*(.24*mist+.13*stream);
        }
        gl_FragColor = vec4(light * auraStrength, 1.);
      }`,
  });
  material.forceSinglePass = true;
  function attach(mesh: THREE.InstancedMesh) {
    const aura = new THREE.InstancedMesh(geometry, material, mesh.count);
    aura.instanceMatrix = mesh.instanceMatrix;
    aura.frustumCulled = false;
    mesh.add(aura);
    return aura;
  }
  return { geometry, material, attach };
}

export function makeShieldOrb(radius: number) {
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, strength: { value: 1 }, whiteMode: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 n, eye;
      void main() {
        vec4 p = modelViewMatrix*vec4(position,1.);
        n = normalMatrix*normal;
        eye = -p.xyz;
        gl_Position = projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 n, eye;
      uniform float time, strength, whiteMode;
      void main() {
        vec3 p = normalize(n);
        float rim = 1.-max(0.,dot(p, normalize(eye)));
        float t = time*.78;
        vec3 q = p + .12*sin(p.yzx*5.+t) + .045*cos(p.zxy*13.-2.*t);
        float fire = .5+.5*sin(5.*q.y+2.*q.x+sin(7.*q.z+t)+t);
        vec3 baseA = mix(vec3(.01,.16,.21), vec3(.02,.10,.23), whiteMode);
        vec3 baseB = mix(vec3(.43,.67,.07), vec3(.42,.72,1.), whiteMode);
        vec3 lineA = mix(vec3(.13,.8,.85), vec3(.55,.82,1.), whiteMode);
        vec3 lineB = mix(vec3(1.,.94,.32), vec3(1.,1.,1.), whiteMode);
        vec3 rimColor = mix(vec3(.36,1.,.73), vec3(.72,.9,1.), whiteMode);
        vec3 light = mix(baseA,baseB,fire)*(.68+.1*sin(3.*t));
        for(int i=0;i<5;i++) {
          float a = float(i)*2.4+t*.6;
          float d = dot(q,vec3(cos(a),sin(a),.5))-.55*sin(a*3.+t);
          light += mix(lineA,lineB,fire)
            *(.55*exp(-85.*abs(d))+.22*exp(-10.*abs(d)));
        }
        light += rimColor*(pow(rim,2.)+1.8*pow(rim,7.));
        gl_FragColor = vec4(light * strength, .73 * strength);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 80, 56), material);
}
