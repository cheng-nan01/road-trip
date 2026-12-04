// 共享材质与几何体小工具
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { hexToLinear } from './util.js';

/** 卡通分级光照：三段色阶（背光 / 半亮 / 全亮） */
export function makeGradientMap(tones) {
  const data = new Uint8Array(tones.length);
  for (let i = 0; i < tones.length; i++) data[i] = Math.round(tones[i] * 255);
  const tex = new THREE.DataTexture(data, tones.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
export const gradientMap = makeGradientMap([0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.78, 0.78, 1, 1, 1, 1]);
/** 更柔和的版本，用于地形等大面积表面 */
export const softGradientMap = makeGradientMap([0, 0, 0, 0, 0, 0, 0, 0, 0.55, 0.6, 0.8, 0.86, 1, 1, 1, 1]);

export function toonMaterial(opts = {}) {
  return new THREE.MeshToonMaterial({ gradientMap, ...opts });
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** 就地变换几何体：平移、欧拉旋转、缩放 */
export function xf(geo, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _m.compose(_p.set(px, py, pz), _q, _s.set(sx, sy, sz));
  geo.applyMatrix4(_m);
  return geo;
}

/** 给几何体写入统一的顶点色（线性空间） */
export function paint(geo, hex) {
  const [r, g, b] = hexToLinear(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = r;
    arr[i * 3 + 1] = g;
    arr[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** 按高度在两种颜色之间渐变（用于假环境光遮蔽 / 积雪） */
export function paintGradientY(geo, hexLow, hexHigh, y0, y1) {
  const a = hexToLinear(hexLow), b = hexToLinear(hexHigh);
  const pos = geo.attributes.position;
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - y0) / (y1 - y0)));
    arr[i * 3] = a[0] + (b[0] - a[0]) * t;
    arr[i * 3 + 1] = a[1] + (b[1] - a[1]) * t;
    arr[i * 3 + 2] = a[2] + (b[2] - a[2]) * t;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** 合并若干几何体（统一成非索引、只保留 position/normal/color） */
export function merge(parts) {
  const list = parts.map((g) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng.attributes.uv) ng.deleteAttribute('uv');
    if (!ng.attributes.normal) ng.computeVertexNormals();
    if (!ng.attributes.color) paint(ng, 0xffffff);
    return ng;
  });
  const out = mergeGeometries(list, false);
  for (const g of parts) g.dispose();
  return out;
}

/** 平面着色（低多边形质感）：非索引几何体重算法线 */
export function flat(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

/** 给几何体顶点加随机扰动（岩石、树冠等） */
export function jitter(geo, amount, seed = 1) {
  const pos = geo.attributes.position;
  const h = (i) => {
    const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  // 相同位置的顶点得到相同扰动，避免裂缝
  const cache = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let o = cache.get(key);
    if (!o) {
      o = [(h(pos.count + cache.size) - 0.5) * 2 * amount, (h(cache.size * 3 + 7) - 0.5) * 2 * amount, (h(cache.size * 5 + 13) - 0.5) * 2 * amount];
      cache.set(key, o);
    }
    pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
  }
  return geo;
}

/** 描边用几何体：沿平滑法线外扩，配合 BackSide 材质形成卡通描边 */
export function outlineGeometry(geo, thickness) {
  let g = geo.clone();
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position') g.deleteAttribute(name);
  }
  g = mergeVertices(g, 1e-3);
  g.computeVertexNormals();
  const p = g.attributes.position, nrm = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) + nrm.getX(i) * thickness, p.getY(i) + nrm.getY(i) * thickness, p.getZ(i) + nrm.getZ(i) * thickness);
  }
  return g;
}

export const outlineMaterial = new THREE.MeshBasicMaterial({ color: 0x3b2420, side: THREE.BackSide });

/** 画布纹理 */
export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = opts.anisotropy || 1;
  return tex;
}

/** 卡通枫叶：星形轮廓的扇形三角网，带一点折痕。位于 XY 平面，朝向 +z。 */
export function leafGeometry() {
  const pts = [
    [0, -0.55], [0.06, -0.2], [0.5, -0.25], [0.36, 0.0], [0.55, 0.22], [0.22, 0.2], [0.28, 0.5],
    [0, 0.36], [-0.28, 0.5], [-0.22, 0.2], [-0.55, 0.22], [-0.36, 0.0], [-0.5, -0.25], [-0.06, -0.2],
  ];
  const c = [0, 0.05, 0];
  const pos = [];
  const p3 = (p) => [p[0], p[1], Math.abs(p[0]) * 0.22];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    pos.push(...c, ...p3(a), ...p3(b));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}
