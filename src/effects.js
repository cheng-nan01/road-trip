// 粒子特效：天气粒子（雪 / 风沙 / 光尘）、飘落的枫叶、烟尘团。
import * as THREE from 'three';
import { toonMaterial, leafGeometry } from './materials.js';
import { mulberry32, smoothstep } from './util.js';

// ---------- 天气粒子：在着色器里围绕相机循环运动，几乎不占 CPU ----------
const WEATHER_VERT = /* glsl */ `
uniform float uTime, uSize, uScale, uSway;
uniform vec3 uCenter, uBox, uVel;
attribute vec3 aOffset;
attribute float aRand;
varying float vAlpha;
void main() {
  vec3 p = aOffset * uBox + uVel * uTime * (0.7 + 0.6 * aRand);
  p.x += sin(uTime * 0.9 + aRand * 40.0) * uSway;
  p.z += cos(uTime * 0.7 + aRand * 31.0) * uSway;
  p = mod(p - uCenter, uBox) - 0.5 * uBox;
  vec4 mv = viewMatrix * vec4(uCenter + p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.6 + 0.8 * aRand) * uScale / max(-mv.z, 0.1);
  float edge = min(min(0.5 * uBox.x - abs(p.x), 0.5 * uBox.y - abs(p.y)), 0.5 * uBox.z - abs(p.z));
  vAlpha = smoothstep(0.0, 0.07 * uBox.x, edge) * smoothstep(0.8, 3.5, -mv.z);
}`;
const WEATHER_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.3, r) * vAlpha * uOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}`;

export function createWeather(count, opts = {}) {
  const geo = new THREE.BufferGeometry();
  const off = new Float32Array(count * 3), rnd = new Float32Array(count);
  const r = mulberry32(opts.seed || 1);
  for (let i = 0; i < count; i++) {
    off[i * 3] = r(); off[i * 3 + 1] = r(); off[i * 3 + 2] = r();
    rnd[i] = r();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aOffset', new THREE.BufferAttribute(off, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
  const uniforms = {
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uBox: { value: new THREE.Vector3(...(opts.box || [120, 60, 120])) },
    uVel: { value: new THREE.Vector3(...(opts.vel || [0, -4, 0])) },
    uSize: { value: opts.size || 0.15 },
    uScale: { value: 600 },
    uSway: { value: opts.sway || 0 },
    uColor: { value: new THREE.Color(opts.color || 0xffffff) },
    uOpacity: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: WEATHER_VERT, fragmentShader: WEATHER_FRAG,
    transparent: true, depthWrite: false, fog: false,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 6;
  points.visible = false;
  return { points, uniforms };
}

// ---------- 飘落的枫叶 ----------
export function createLeaves(ctx, count = 440) {
  const mesh = new THREE.InstancedMesh(leafGeometry(), toonMaterial({ side: THREE.DoubleSide }), count);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  const palette = [0xd9412b, 0xe8642c, 0xf2a23a, 0xc9302a, 0xe98a2a, 0xf4c04a].map((c) => new THREE.Color(c));
  const r = mulberry32(2024);
  const L = [];
  for (let i = 0; i < count; i++) {
    mesh.setColorAt(i, palette[Math.floor(r() * palette.length)]);
    L.push({
      x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0,
      ph: r() * 6.283, size: 0.24 + r() * 0.2, state: 2, t: 0, hint: -1,
    });
  }
  mesh.instanceColor.needsUpdate = true;
  const d = new THREE.Object3D();

  function spawn(l, cx, cy, cz, initial) {
    l.x = cx + (r() - 0.5) * 84;
    l.z = cz + (r() - 0.5) * 84;
    l.y = cy + (initial ? r() * 20 : 11 + r() * 10);
    l.vx = 0.5 + r() * 1.2;
    l.vz = 0.2 + r() * 0.8;
    l.vy = -(1.0 + r() * 1.3);
    l.rx = r() * 6.283; l.ry = r() * 6.283; l.rz = r() * 6.283;
    l.wx = (r() - 0.5) * 5; l.wy = (r() - 0.5) * 4; l.wz = (r() - 0.5) * 5;
    l.state = 0;
    l.hint = -1;
  }

  function update(dt, c) {
    const active = Math.floor(count * smoothstep(0.02, 0.45, c.weights[0]));
    const st = c.st, time = c.time;
    const cx = st.x + Math.cos(st.psi) * 26, cz = st.z - Math.sin(st.psi) * 26, cy = st.y;
    for (let i = 0; i < count; i++) {
      const l = L[i];
      if (i >= active) {
        if (l.state !== 2) {
          l.state = 2;
          d.position.set(0, -999, 0);
          d.scale.setScalar(0.001);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
        }
        continue;
      }
      if (l.state === 2) spawn(l, cx, cy, cz, true);
      if (l.state === 0) {
        l.x += (l.vx + Math.sin(time * 1.7 + l.ph) * 0.9) * dt;
        l.z += (l.vz + Math.cos(time * 1.3 + l.ph) * 0.7) * dt;
        l.y += l.vy * dt;
        l.rx += l.wx * dt; l.ry += l.wy * dt; l.rz += l.wz * dt;
        const dx = l.x - cx, dz = l.z - cz;
        if (dx * dx + dz * dz > 48 * 48) spawn(l, cx, cy, cz, false);
        else if (l.y < cy + 3.5) {
          const g = c.terrain.groundAt(l.x, l.z, l.hint);
          l.hint = c.track.locate(l.x, l.z, l.hint).i;
          if (l.y <= g + 0.03) {
            l.y = g + 0.03;
            l.state = 1;
            l.t = 2 + ((l.ph * 7.3) % 4);
            l.rx = -Math.PI / 2 + (l.wx > 0 ? 0.12 : -0.12);
          }
        }
      } else if (l.state === 1) {
        l.t -= dt;
        if (l.t <= 0) spawn(l, cx, cy, cz, false);
      }
      d.position.set(l.x, l.y, l.z);
      d.rotation.set(l.rx, l.ry, l.rz);
      d.scale.setScalar(l.size);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update };
}

// ---------- 烟尘团（落石扬尘、轮胎烟、炊烟、瀑布水雾） ----------
const PUFF_VERT = /* glsl */ `
uniform float uScale;
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
  vAlpha = aAlpha;
  vColor = aColor;
}`;
const PUFF_FRAG = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.22, r) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}`;

export function createPuffs(max = 360) {
  const pos = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max), color = new Float32Array(max * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
  const uniforms = { uScale: { value: 600 } };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({ uniforms, vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG, transparent: true, depthWrite: false, fog: false })
  );
  points.frustumCulled = false;
  points.renderOrder = 5;
  const P = [];
  for (let i = 0; i < max; i++) P.push({ i, life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 1, s1: 2, a: 1 });
  let cursor = 0;
  const tmp = new THREE.Color();

  function emit(x, y, z, vx, vy, vz, s0, s1, life, hex, a = 0.6) {
    const p = P[cursor];
    cursor = (cursor + 1) % max;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.s0 = s0; p.s1 = s1; p.life = life; p.max = life; p.a = a;
    tmp.set(hex);
    const i = p.i * 3;
    color[i] = tmp.r; color[i + 1] = tmp.g; color[i + 2] = tmp.b;
    geo.attributes.aColor.needsUpdate = true;
  }

  function update(dt) {
    for (let i = 0; i < max; i++) {
      const p = P[i];
      if (p.life <= 0) { alpha[i] = 0; size[i] = 0; continue; }
      p.life -= dt;
      const t = 1 - Math.max(0, p.life) / p.max;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vx *= 1 - 1.5 * dt; p.vz *= 1 - 1.5 * dt;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      size[i] = p.s0 + (p.s1 - p.s0) * t;
      alpha[i] = p.a * (1 - t) * Math.min(1, t * 8);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }
  return { points, uniforms, emit, update };
}
