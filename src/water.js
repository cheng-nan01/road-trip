// 水体：河流、中心湖、山谷溪流、沙漠绿洲池塘、瀑布。
// 卡通风格的水面：按离岸距离由浅到深渐变，叠加噪声等高线形成的白色波纹和岸边泡沫。
import * as THREE from 'three';
import { LAYOUT as LAY, WATER_Y } from './track.js';
import { gorgeB, streamLevel, STREAM_D0, STREAM_D1 } from './terrain.js';
import { smoothstep, clamp } from './util.js';

const VERT = /* glsl */ `
attribute float aShore;
attribute vec2 aFlow;
varying vec3 vWorld;
varying float vShore;
varying vec2 vFlow;
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vShore = aShore;
  vFlow = aFlow;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform float uTime, uScale, uCrest;
uniform vec3 uDeep, uShallow, uFoam;
varying vec3 vWorld;
varying float vShore;
varying vec2 vFlow;
#include <common>
#include <fog_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec2 p = (vWorld.xz - vFlow * uTime) * uScale;
  float n = vnoise(p) * 0.55 + vnoise(p * 2.1 + 3.7) * 0.3 + vnoise(p * 4.3 + vec2(uTime * 0.12)) * 0.15;
  vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 0.8, vShore));
  // 卡通波纹：噪声等高线
  float line = abs(fract(n * 5.0 + uTime * 0.07) - 0.5);
  float crest = smoothstep(0.07, 0.02, line) * smoothstep(0.4, 0.58, n);
  col = mix(col, uFoam, crest * uCrest);
  // 岸边泡沫
  float sf = smoothstep(0.22, 0.03, vShore + (n - 0.5) * 0.18 + 0.03 * sin(uTime * 1.4 + vWorld.x * 0.6));
  col = mix(col, uFoam, sf * 0.9);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const FALL_VERT = /* glsl */ `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FALL_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uWater, uFoam;
varying vec2 vUv;
#include <common>
#include <fog_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float n = vnoise(vec2(vUv.x * 9.0, vUv.y * 2.4 - uTime * 1.7));
  float n2 = vnoise(vec2(vUv.x * 21.0 + 4.0, vUv.y * 5.0 - uTime * 3.0));
  float streak = smoothstep(0.38, 0.78, n * 0.65 + n2 * 0.35);
  float foam = clamp(streak + smoothstep(0.7, 1.0, vUv.y) * 0.8 + smoothstep(0.14, 0.0, vUv.y) * 0.5, 0.0, 1.0);
  gl_FragColor = vec4(mix(uWater, uFoam, foam), 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function waterMaterial(opts) {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(opts.deep) },
        uShallow: { value: new THREE.Color(opts.shallow) },
        uFoam: { value: new THREE.Color(opts.foam) },
        uScale: { value: opts.scale || 0.05 },
        uCrest: { value: opts.crest === undefined ? 0.55 : opts.crest },
      },
    ]),
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: true,
  });
}

export function createWater(ctx) {
  const { track, terrain } = ctx;
  const { L } = track;
  const group = new THREE.Group();
  const mats = [];
  const f = {};

  // ---------- 河流：沿道路坐标铺到桥下，并向远侧延伸到雾里 ----------
  {
    const mat = waterMaterial({ deep: 0x2f8fc4, shallow: 0x73d3d8, foam: 0xf4fbff, scale: 0.05, crest: 0.6 });
    mats.push(mat);
    const s0 = (LAY.gorgeStart - 0.0085) * L, s1 = (LAY.gorgeEnd + 0.0085) * L;
    const rows = Math.floor((s1 - s0) / 4) + 1;
    const outer = [0, -28, -65, -115, -180, -270, -390, -560, -800, -1150, -1650, -2400];
    const inner = [0, 18, 40, 70, 105, 145];
    const cols = inner.length + outer.length - 1;
    const pos = [], shore = [], flow = [], idx = [];
    for (let i = 0; i < rows; i++) {
      const s = s0 + (i * (s1 - s0)) / (rows - 1);
      track.sample(s, f);
      let bank = clamp((gorgeB(f.u) - 0.66) / 0.34, 0, 1);
      // 瀑布下的水潭：保持较深的水色，只在边缘留一圈泡沫
      bank = Math.max(bank, 0.6 * (1 - smoothstep(LAY.gorgeStart, LAY.gorgeStart + 0.012, f.u)));
      const ds = [f.din, ...inner.slice(1).reverse(), ...outer.slice(1)];
      for (let j = 0; j < cols; j++) {
        const d = ds[j];
        pos.push(f.x + f.nx * d, WATER_Y, f.z + f.nz * d);
        let sh = bank;
        if (d > 0) sh = Math.max(sh, smoothstep(f.din - 80, f.din - 10, d));
        shore.push(sh);
        flow.push(-f.nx * 3.0, -f.nz * 3.0);
      }
      if (i < rows - 1) {
        for (let j = 0; j < cols - 1; j++) {
          const a = i * cols + j, b = a + 1, c = a + cols, e = c + 1;
          idx.push(a, b, c, c, b, e);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
    geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, mat);
    m.name = 'river';
    group.add(m);
  }

  // ---------- 中心湖 ----------
  {
    const mat = waterMaterial({ deep: 0x2f8fc4, shallow: 0x73d3d8, foam: 0xf4fbff, scale: 0.05, crest: 0.6 });
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = 1;
    mat.polygonOffsetUnits = 1;
    mats.push(mat);
    const radii = [0, 60, 120, 180, 240, 300, 360, 420, 480, 545];
    const sectors = 72;
    const pos = [], shore = [], flow = [], idx = [];
    for (let r = 0; r < radii.length; r++) {
      for (let k = 0; k < sectors; k++) {
        const a = (k / sectors) * Math.PI * 2;
        pos.push(Math.cos(a) * radii[r], WATER_Y - 0.03, Math.sin(a) * radii[r]);
        shore.push(1);
        flow.push(0, 0);
      }
    }
    for (let r = 0; r < radii.length - 1; r++) {
      for (let k = 0; k < sectors; k++) {
        const k1 = (k + 1) % sectors;
        const a = r * sectors + k, b = (r + 1) * sectors + k, c = r * sectors + k1, d = (r + 1) * sectors + k1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
    geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, mat);
    m.name = 'lake';
    group.add(m);
  }

  // ---------- 山谷溪流 ----------
  {
    const mat = waterMaterial({ deep: 0x3aa0c8, shallow: 0x8fe0e0, foam: 0xf6fdff, scale: 0.13, crest: 0.7 });
    mats.push(mat);
    const s0 = LAY.streamStart * L, s1 = LAY.fallU * L + 0.5;
    const rows = Math.floor((s1 - s0) / 2) + 1;
    const dl = [STREAM_D1, -15, -18, -21, STREAM_D0];
    const sh = [0, 0.85, 1, 0.85, 0];
    const pos = [], shore = [], flow = [], idx = [];
    for (let i = 0; i < rows; i++) {
      const s = s0 + (i * (s1 - s0)) / (rows - 1);
      track.sample(s, f);
      const y = streamLevel(f.y, f.u);
      for (let j = 0; j < dl.length; j++) {
        pos.push(f.x + f.nx * dl[j], y, f.z + f.nz * dl[j]);
        shore.push(sh[j]);
        flow.push(f.tx * 2.4, f.tz * 2.4);
      }
      if (i < rows - 1) {
        for (let j = 0; j < dl.length - 1; j++) {
          const a = i * dl.length + j, b = a + 1, c = a + dl.length, e = c + 1;
          idx.push(a, b, c, c, b, e);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
    geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
    geo.setIndex(idx);
    group.add(new THREE.Mesh(geo, mat));
  }

  // ---------- 瀑布 ----------
  const fallMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uTime: { value: 0 }, uWater: { value: new THREE.Color(0x7fd4e6) }, uFoam: { value: new THREE.Color(0xffffff) } },
    ]),
    vertexShader: FALL_VERT,
    fragmentShader: FALL_FRAG,
    fog: true,
    side: THREE.DoubleSide,
  });
  mats.push(fallMat);
  const fallBase = { x: 0, z: 0, nx: 0, nz: 0, tx: 0, tz: 0 };
  {
    const sA = LAY.fallU * L + 0.5, sB = sA + 9.5;
    const y0 = streamLevel(f.y, f.u);
    track.sample(sB + 1.5, f);
    fallBase.x = f.x; fallBase.z = f.z; fallBase.nx = f.nx; fallBase.nz = f.nz; fallBase.tx = f.tx; fallBase.tz = f.tz;
    const rowsN = 12, colsN = 5;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i < rowsN; i++) {
      const t = i / (rowsN - 1);
      const s = sA + (sB - sA) * Math.pow(t, 0.8);
      track.sample(s, f);
      const y = y0 - (y0 - (WATER_Y + 0.1)) * Math.pow(t, 1.8);
      for (let j = 0; j < colsN; j++) {
        const d = -22.4 + (8.4 * j) / (colsN - 1);
        pos.push(f.x + f.nx * d, y, f.z + f.nz * d);
        uv.push(j / (colsN - 1), t);
      }
      if (i < rowsN - 1) {
        for (let j = 0; j < colsN - 1; j++) {
          const a = i * colsN + j, b = a + 1, c = a + colsN, e = c + 1;
          idx.push(a, b, c, c, b, e);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    group.add(new THREE.Mesh(geo, fallMat));
  }

  // ---------- 沙漠绿洲池塘 ----------
  {
    const mat = waterMaterial({ deep: 0x2aa7b8, shallow: 0x86e2cc, foam: 0xf6fffb, scale: 0.17, crest: 0.45 });
    mats.push(mat);
    const o = terrain.oasis;
    track.sample(LAY.oasisU * L, f);
    const y = f.y - 2.4;
    const radii = [0, 7, 14, 21, 27];
    const sectors = 24;
    const pos = [], shore = [], flow = [], idx = [];
    for (let r = 0; r < radii.length; r++) {
      for (let k = 0; k < sectors; k++) {
        const a = (k / sectors) * Math.PI * 2;
        pos.push(o.x + Math.cos(a) * radii[r], y, o.z + Math.sin(a) * radii[r]);
        shore.push(1 - radii[r] / 27);
        flow.push(-Math.sin(a) * 0.25, Math.cos(a) * 0.25);
      }
    }
    for (let r = 0; r < radii.length - 1; r++) {
      for (let k = 0; k < sectors; k++) {
        const k1 = (k + 1) % sectors;
        const a = r * sectors + k, b = (r + 1) * sectors + k, c = r * sectors + k1, d = (r + 1) * sectors + k1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
    geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, mat);
    m.name = 'oasis';
    group.add(m);
    ctx.oasisWaterY = y;
  }

  let mistAcc = 0;
  function update(dt, c) {
    for (const m of mats) m.uniforms.uTime.value = c.time;
    // 瀑布底部的水雾
    mistAcc += dt;
    if (mistAcc > 0.07 && c.puffs) {
      mistAcc = 0;
      const lat = -18.2 + (Math.random() - 0.5) * 8;
      const off = Math.random() * 2.5;
      c.puffs.emit(
        fallBase.x + fallBase.nx * lat + fallBase.tx * off,
        WATER_Y + 0.6 + Math.random() * 0.8,
        fallBase.z + fallBase.nz * lat + fallBase.tz * off,
        (Math.random() - 0.5) * 1.2, 1.6 + Math.random() * 1.6, (Math.random() - 0.5) * 1.2,
        1.6, 5.5, 1.5 + Math.random() * 0.8, 0xffffff, 0.5
      );
    }
  }
  return { group, update };
}
