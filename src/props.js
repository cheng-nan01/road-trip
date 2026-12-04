// 通用道具：低多边形几何体 + 实例化工具。全部程序化生成，不依赖任何外部资源。
import * as THREE from 'three';
import { xf, paint, paintGradientY, merge, flat, jitter, toonMaterial } from './materials.js';
import { hexToLinear } from './util.js';

const _d = new THREE.Object3D();

/** 所有需要随风摆动的材质共享的时间 uniform */
export const uTime = { value: 0 };

/** 顶点色卡通材质（大多数道具共用） */
export const vcol = toonMaterial({ vertexColors: true });
export const vcolDouble = toonMaterial({ vertexColors: true, side: THREE.DoubleSide });

/**
 * 用一组变换数据生成 InstancedMesh。
 * items: [{ x, y, z, ry, rx, rz, s | [sx, sy, sz], color }]
 */
export function instanced(geo, mat, items, opts = {}) {
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    _d.position.set(it.x, it.y, it.z);
    _d.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
    if (Array.isArray(it.s)) _d.scale.set(it.s[0], it.s[1], it.s[2]);
    else _d.scale.setScalar(it.s === undefined ? 1 : it.s);
    _d.updateMatrix();
    mesh.setMatrixAt(i, _d.matrix);
    if (it.color !== undefined) mesh.setColorAt(i, it.color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = !!opts.receive;
  mesh.computeBoundingSphere();
  if (opts.depthMat) mesh.customDepthMaterial = opts.depthMat;
  if (opts.name) mesh.name = opts.name;
  return mesh;
}

/** 给材质注入随风摆动（树冠、草等），保持实例位置不变 */
export function swayMaterial(mat, amp = 0.03) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader =
      'uniform float uTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = vec3(0.0);
        #endif
        float ph = ip.x * 0.21 + ip.z * 0.17;
        float sw = sin(uTime * 1.3 + ph) * ${amp.toFixed(4)} + sin(uTime * 2.7 + ph * 1.7) * ${(amp * 0.4).toFixed(4)};
        float hh = max(transformed.y - 1.5, 0.0);
        transformed.x += sw * hh;
        transformed.z += cos(uTime * 1.1 + ph * 1.3) * ${(amp * 0.7).toFixed(4)} * hh;`
      );
  };
  mat.customProgramCacheKey = () => 'sway' + amp;
  return mat;
}
/** 与 swayMaterial 配套的阴影深度材质，让影子也跟着摆动 */
export function swayDepth(amp = 0.03) {
  const m = new THREE.MeshDepthMaterial();
  swayMaterial(m, amp);
  return m;
}

// ---------- 植物 ----------
export function mapleTrunkGeo() {
  const g = new THREE.CylinderGeometry(0.17, 0.3, 2.6, 6);
  g.translate(0, 1.3, 0);
  return flat(paint(g, 0x6e4b36));
}
export function mapleCanopyGeo(variant = 0) {
  const blobs =
    variant === 0
      ? [[0, 4.1, 0, 2.0, 0.82], [1.15, 3.4, 0.45, 1.35, 0.8], [-1.0, 3.5, -0.55, 1.4, 0.8], [0.2, 5.0, -0.2, 1.2, 0.8]]
      : [[0, 3.9, 0, 1.9, 0.9], [-1.1, 3.3, 0.5, 1.3, 0.85], [1.0, 3.6, -0.6, 1.25, 0.85]];
  const parts = blobs.map(([x, y, z, r, sy]) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.scale(1, sy, 1);
    g.translate(x, y, z);
    return g;
  });
  const g = merge(parts);
  paintGradientY(g, 0x8f8f8f, 0xffffff, 2.2, 5.6);
  return flat(g);
}

export function pineGeo(snow = false) {
  const trunk = paint(xf(new THREE.CylinderGeometry(0.14, 0.22, 1.4, 6), 0, 0.7, 0), 0x6b4a35);
  const tiers = [[1.55, 2.3, 2.1], [1.2, 2.0, 3.25], [0.82, 1.7, 4.35]];
  const parts = [trunk];
  for (const [r, h, y] of tiers) {
    const g = new THREE.ConeGeometry(r, h, 7);
    g.translate(0, y, 0);
    if (snow) paintGradientY(g, 0x2c6647, 0xf4f8fc, y - h * 0.2, y + h * 0.3);
    else paintGradientY(g, 0x2a6044, 0x3f8257, y - h / 2, y + h / 2);
    parts.push(g);
  }
  return flat(merge(parts));
}

export function bushGeo(hex = 0x6f9a4b) {
  const g = new THREE.IcosahedronGeometry(0.9, 0);
  g.scale(1.2, 0.8, 1.0);
  g.translate(0, 0.55, 0);
  paintGradientY(g, 0x777777, 0xffffff, 0, 1.2);
  return flat(paint(g, hex));
}

export function cactusGeo(variant = 0) {
  const green = 0x4f9a55, dark = 0x3d7f47;
  const parts = [];
  const body = new THREE.CylinderGeometry(0.34, 0.38, 2.8, 8);
  body.translate(0, 1.4, 0);
  parts.push(paintGradientY(body, dark, green, 0, 2.8));
  const top = new THREE.SphereGeometry(0.34, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  top.translate(0, 2.8, 0);
  parts.push(paint(top, green));
  const arm = (side, y, len) => {
    const h = new THREE.CylinderGeometry(0.2, 0.2, 0.62, 6);
    h.rotateZ(Math.PI / 2);
    h.translate(side * 0.5, y, 0);
    const v = new THREE.CylinderGeometry(0.2, 0.21, len, 6);
    v.translate(side * 0.8, y + len / 2, 0);
    const cap = new THREE.SphereGeometry(0.2, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.translate(side * 0.8, y + len, 0);
    return [paint(h, dark), paint(v, green), paint(cap, green)];
  };
  parts.push(...arm(1, 1.3, 1.1));
  if (variant === 1) parts.push(...arm(-1, 1.75, 0.85));
  const fl = new THREE.SphereGeometry(0.13, 6, 4);
  fl.translate(0, 3.18, 0);
  parts.push(paint(fl, 0xff7fb0));
  return flat(merge(parts));
}

function frondGeo() {
  const L = 2.7, w = 0.55, N = 4;
  const a = hexToLinear(0x56ad4e), b = hexToLinear(0x3a8440);
  const pos = [], col = [];
  const p = (t, side) => {
    const ww = w * (1 - t * 0.85) * side;
    return [t * L, 0.5 * Math.sin(t * Math.PI * 0.9) - 1.3 * t * t + Math.abs(ww) * 0.35, ww];
  };
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N;
    const A = p(t0, -1), B = p(t0, 1), C = p(t1, -1), D = p(t1, 1);
    pos.push(...A, ...B, ...C, ...C, ...B, ...D);
    const c = i % 2 ? a : b;
    for (let k = 0; k < 6; k++) col.push(c[0], c[1], c[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function palmGeo() {
  const parts = [];
  const segs = 6, pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push([1.1 * t * t, 5.2 * t]);
  }
  for (let i = 0; i < segs; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const g = new THREE.CylinderGeometry(0.2 - i * 0.012, 0.24 - i * 0.012, len * 1.06, 6);
    g.rotateZ(-Math.atan2(x1 - x0, y1 - y0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
    parts.push(paint(g, i % 2 ? 0x9a7448 : 0x86623c));
  }
  const [tx, ty] = pts[segs];
  for (let i = 0; i < 7; i++) {
    const g = frondGeo();
    g.rotateY((i / 7) * Math.PI * 2 + 0.3);
    g.translate(tx, ty, 0);
    parts.push(g);
  }
  for (let i = 0; i < 3; i++) {
    const c = new THREE.SphereGeometry(0.17, 6, 5);
    c.translate(tx + Math.cos(i * 2.1) * 0.25, ty - 0.25, Math.sin(i * 2.1) * 0.25);
    parts.push(paint(c, 0x5a3d28));
  }
  return flat(merge(parts));
}

export function reedGeo() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.CylinderGeometry(0.02, 0.035, 1.1 + (i % 3) * 0.25, 4);
    g.translate(0, 0.55 + (i % 3) * 0.12, 0);
    g.rotateZ((i - 2) * 0.09);
    g.translate((i - 2) * 0.12, 0, (i % 2) * 0.1);
    parts.push(paint(g, i % 2 ? 0x6f9a4b : 0x86b05a));
    const tip = new THREE.CylinderGeometry(0.05, 0.05, 0.24, 5);
    tip.translate(0, 1.2 + (i % 3) * 0.25, 0);
    tip.rotateZ((i - 2) * 0.09);
    tip.translate((i - 2) * 0.12, 0, (i % 2) * 0.1);
    parts.push(paint(tip, 0x7a5236));
  }
  return flat(merge(parts));
}

// ---------- 岩石、积雪 ----------
export function rockGeo(seed = 1, detail = 1, lo = 0x7d7468, hi = 0xb3a898) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  jitter(g, 0.2, seed);
  g.scale(1, 0.78, 1);
  paintGradientY(g, lo, hi, -0.8, 0.9);
  return flat(g);
}
export function moundGeo() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  g.scale(1.5, 0.45, 1.1);
  g.translate(0, 0.1, 0);
  paintGradientY(g, 0xd9e4f0, 0xffffff, -0.2, 0.5);
  return flat(g);
}

// ---------- 雪人、木屋 ----------
export function snowmanGeo() {
  const parts = [];
  const ball = (r, y) => {
    const g = new THREE.SphereGeometry(r, 10, 8);
    g.translate(0, y, 0);
    return paint(g, 0xf6f9fc);
  };
  parts.push(ball(0.62, 0.55), ball(0.45, 1.35), ball(0.32, 2.0));
  const nose = new THREE.ConeGeometry(0.06, 0.34, 6);
  nose.rotateZ(-Math.PI / 2);
  nose.translate(0.45, 2.02, 0);
  parts.push(paint(nose, 0xf28c28));
  for (const [x, y, z] of [[0.285, 2.1, 0.11], [0.285, 2.1, -0.11], [0.449, 1.45, 0], [0.439, 1.25, 0]]) {
    const e = new THREE.SphereGeometry(0.045, 5, 4);
    e.translate(x, y, z);
    parts.push(paint(e, 0x2b2b30));
  }
  const scarf = new THREE.TorusGeometry(0.3, 0.08, 6, 12);
  scarf.rotateX(Math.PI / 2);
  scarf.translate(0, 1.76, 0);
  parts.push(paint(scarf, 0xe3262e));
  const tail = new THREE.BoxGeometry(0.1, 0.42, 0.16);
  tail.translate(0.24, 1.56, 0.2);
  parts.push(paint(tail, 0xe3262e));
  const brim = new THREE.CylinderGeometry(0.34, 0.34, 0.04, 10);
  brim.translate(0, 2.29, 0);
  parts.push(paint(brim, 0x2b2b30));
  const hat = new THREE.CylinderGeometry(0.22, 0.22, 0.34, 10);
  hat.translate(0, 2.47, 0);
  parts.push(paint(hat, 0x2b2b30));
  for (const sz of [1, -1]) {
    const a = new THREE.CylinderGeometry(0.03, 0.03, 0.8, 5);
    a.rotateX(sz * 1.0);
    a.translate(0, 1.5, sz * 0.62);
    parts.push(paint(a, 0x6b4a35));
  }
  return merge(parts);
}

export function cabinGeo() {
  const parts = [];
  const walls = new THREE.BoxGeometry(7, 3.2, 5.5);
  walls.translate(0, 1.6, 0);
  parts.push(paintGradientY(walls, 0x7a4f33, 0x9a6842, 0, 3.2));
  const sh = new THREE.Shape();
  sh.moveTo(-4.3, 0);
  sh.lineTo(4.3, 0);
  sh.lineTo(0, 2.5);
  sh.closePath();
  const roof = new THREE.ExtrudeGeometry(sh, { depth: 6.3, bevelEnabled: false });
  roof.translate(0, 3.15, -3.15);
  parts.push(paint(roof, 0xf4f8fc));
  const chim = new THREE.BoxGeometry(0.8, 1.9, 0.8);
  chim.translate(1.9, 5.3, 1.0);
  parts.push(paint(chim, 0xa8553f));
  const door = new THREE.BoxGeometry(1.1, 2.0, 0.12);
  door.translate(0, 1.0, 2.76);
  parts.push(paint(door, 0x5a3a28));
  // 原木纹理：几道横条
  for (let i = 0; i < 4; i++) {
    const log = new THREE.BoxGeometry(7.1, 0.08, 5.6);
    log.translate(0, 0.6 + i * 0.72, 0);
    parts.push(paint(log, 0x6a4229));
  }
  return flat(merge(parts));
}

// ---------- 桥上的灯柱、护栏 ----------
export function lamppostGeo() {
  const pole = new THREE.CylinderGeometry(0.07, 0.1, 4.6, 6);
  pole.translate(0, 2.3, 0);
  const arm = new THREE.BoxGeometry(0.9, 0.08, 0.08);
  arm.translate(0.4, 4.55, 0);
  const cap = new THREE.ConeGeometry(0.28, 0.2, 6);
  cap.translate(0.8, 4.5, 0);
  return flat(merge([paint(pole, 0x2f8f84), paint(arm, 0x2f8f84), paint(cap, 0x2f8f84)]));
}
export function fenceGeo() {
  const post = new THREE.BoxGeometry(0.16, 1.1, 0.16);
  post.translate(0, 0.55, 0);
  const r1 = new THREE.BoxGeometry(3.0, 0.1, 0.06);
  r1.translate(1.5, 0.85, 0);
  const r2 = new THREE.BoxGeometry(3.0, 0.1, 0.06);
  r2.translate(1.5, 0.45, 0);
  return flat(merge([paint(post, 0x7a5a3c), paint(r1, 0x8f6c48), paint(r2, 0x8f6c48)]));
}
export function snowPoleGeo() {
  const p = new THREE.CylinderGeometry(0.05, 0.05, 1.9, 5);
  p.translate(0, 0.95, 0);
  const band = new THREE.CylinderGeometry(0.056, 0.056, 0.22, 5);
  band.translate(0, 1.6, 0);
  return flat(merge([paint(p, 0xf28c28), paint(band, 0x2b2b30)]));
}

// ---------- 船、热气球、灯塔、风车、金字塔 ----------
export function boatGeo(sailColor = 0xffffff) {
  const hull = new THREE.BoxGeometry(1.5, 0.7, 4.2, 1, 1, 4);
  const p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const t = z > 0 ? 1 - Math.pow(z / 2.1, 2) * 0.9 : 1 - Math.pow(-z / 2.1, 4) * 0.25;
    p.setX(i, p.getX(i) * t * (p.getY(i) < 0 ? 0.6 : 1));
  }
  hull.translate(0, 0.2, 0);
  paintGradientY(hull, 0xc23b2a, 0xf4f1e8, -0.15, 0.55);
  const mast = paint(xf(new THREE.CylinderGeometry(0.05, 0.05, 4.6, 5), 0, 2.9, 0.2), 0x8a6a48);
  const tri = (pts, hex) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    g.computeVertexNormals();
    return paint(g, hex);
  };
  const main = tri([[0, 0.9, 0.15], [0, 5.0, 0.15], [0, 0.9, -1.9]], sailColor);
  const jib = tri([[0, 0.8, 0.3], [0, 4.4, 0.25], [0, 0.8, 2.0]], 0xfff4d6);
  const flag = tri([[0, 5.1, 0.2], [0, 5.35, 0.2], [0, 5.22, -0.35]], 0xe3262e);
  return flat(merge([hull, mast, main, jib, flag]));
}

export function balloonGeo(colA, colB) {
  const env = new THREE.SphereGeometry(1, 12, 10);
  const p = env.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 0) {
      const k = 1 + y * 0.55;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
  }
  const g = env.toNonIndexed();
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Color(colA), b = new THREE.Color(colB);
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const ang = Math.atan2(cz, cx) + Math.PI;
    const c = Math.floor(ang / (Math.PI / 6)) % 2 === 0 ? a : b;
    for (let k = 0; k < 3; k++) {
      col[(i + k) * 3] = c.r;
      col[(i + k) * 3 + 1] = c.g;
      col[(i + k) * 3 + 2] = c.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const parts = [g];
  const basket = new THREE.BoxGeometry(0.46, 0.36, 0.46);
  basket.translate(0, -2.25, 0);
  parts.push(paint(basket, 0x9a6c3e));
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const rope = new THREE.CylinderGeometry(0.012, 0.012, 0.95, 4);
    rope.translate(sx * 0.2, -1.62, sz * 0.2);
    parts.push(paint(rope, 0x6b4a35));
  }
  return merge(parts);
}

export function lighthouseGeo() {
  const parts = [];
  const bands = [[1.9, 1.7, 2.2, 0xe94f3a], [1.7, 1.5, 2.2, 0xf4f1e8], [1.5, 1.3, 2.2, 0xe94f3a], [1.3, 1.15, 2.0, 0xf4f1e8]];
  let y = 0;
  for (const [r0, r1, h, c] of bands) {
    const g = new THREE.CylinderGeometry(r1, r0, h, 10);
    g.translate(0, y + h / 2, 0);
    parts.push(paint(g, c));
    y += h;
  }
  const gal = new THREE.CylinderGeometry(1.6, 1.6, 0.25, 10);
  gal.translate(0, y + 0.12, 0);
  parts.push(paint(gal, 0x3a3d44));
  const roof = new THREE.ConeGeometry(1.15, 1.0, 8);
  roof.translate(0, y + 2.05, 0);
  parts.push(paint(roof, 0xe94f3a));
  const lamp = new THREE.CylinderGeometry(0.8, 0.8, 1.3, 8);
  lamp.translate(0, y + 0.9, 0);
  return { body: flat(merge(parts)), lamp, lampY: y + 0.9 };
}

export function windmillGeo() {
  const tower = new THREE.CylinderGeometry(1.4, 2.3, 9, 8);
  tower.translate(0, 4.5, 0);
  const cap = new THREE.ConeGeometry(1.9, 2.3, 8);
  cap.translate(0, 10.1, 0);
  const door = new THREE.BoxGeometry(0.2, 1.8, 1.0);
  door.translate(2.2, 0.9, 0);
  const win = new THREE.BoxGeometry(0.2, 0.8, 0.7);
  win.translate(1.85, 5.2, 0);
  const body = flat(merge([paint(tower, 0xf4efe2), paint(cap, 0x9a5a3c), paint(door, 0x7a4a30), paint(win, 0x5a7f96)]));
  const parts = [];
  const hub = new THREE.CylinderGeometry(0.3, 0.3, 0.5, 8);
  hub.rotateX(Math.PI / 2);
  parts.push(paint(hub, 0x6b4a35));
  for (let i = 0; i < 4; i++) {
    const spar = new THREE.BoxGeometry(0.16, 5.6, 0.12);
    spar.translate(0, 2.9, 0);
    const sail = new THREE.BoxGeometry(1.2, 4.4, 0.06);
    sail.translate(0.65, 3.3, 0);
    const g = merge([paint(spar, 0x6b4a35), paint(sail, 0xf7f1e1)]);
    g.rotateZ((i * Math.PI) / 2);
    parts.push(g);
  }
  const blades = flat(merge(parts));
  return { body, blades };
}

export function pyramidGeo() {
  const parts = [];
  const sizes = [44, 35, 26, 17, 8];
  for (let i = 0; i < sizes.length; i++) {
    const g = new THREE.BoxGeometry(sizes[i], 6.2, sizes[i]);
    g.translate(0, 3.1 + i * 6.2, 0);
    parts.push(paint(g, i % 2 ? 0xd9a955 : 0xe6bd6c));
  }
  const door = new THREE.BoxGeometry(3, 4.4, 0.6);
  door.translate(0, 2.2, 22.1);
  parts.push(paint(door, 0x7a5236));
  const cap = new THREE.ConeGeometry(4.6, 5.5, 4);
  cap.rotateY(Math.PI / 4);
  cap.translate(0, 31 + 2.75, 0);
  parts.push(paint(cap, 0xf4d98a));
  return flat(merge(parts));
}

// ---------- 鸟 ----------
export function birdParts(bodyHex = 0xffffff, wingHex = 0xf2f2f2, span = 1.1) {
  const body = new THREE.ConeGeometry(0.11, 0.75, 5);
  body.rotateZ(-Math.PI / 2);
  const head = new THREE.SphereGeometry(0.09, 5, 4);
  head.translate(0.36, 0.03, 0);
  const tail = new THREE.ConeGeometry(0.1, 0.3, 4);
  tail.rotateZ(Math.PI / 2);
  tail.translate(-0.46, 0, 0);
  const bodyGeo = flat(merge([paint(body, bodyHex), paint(head, bodyHex), paint(tail, bodyHex)]));
  const wing = new THREE.BufferGeometry();
  wing.setAttribute('position', new THREE.Float32BufferAttribute([0.22, 0, 0, -0.2, 0, 0, -0.06, 0, span, -0.06, 0, span, 0.1, 0, span * 0.55, 0.22, 0, 0], 3));
  wing.computeVertexNormals();
  paint(wing, wingHex);
  return { bodyGeo, wingGeo: wing };
}

// ---------- 洞穴里的发光蘑菇 ----------
export function mushroomGeo() {
  const stem = new THREE.CylinderGeometry(0.05, 0.08, 0.34, 5);
  stem.translate(0, 0.17, 0);
  const cap = new THREE.SphereGeometry(0.2, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.translate(0, 0.3, 0);
  return { stem: flat(paint(stem, 0xd9efe9)), cap: flat(paint(cap, 0xffffff)) };
}

/** 简易告示牌：立柱 + 带文字的牌面（牌面贴图画在 canvas 上） */
export function signTexture(lines, opts = {}) {
  const c = document.createElement('canvas');
  c.width = opts.w || 256;
  c.height = opts.h || 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = opts.bg || '#f4c542';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = opts.border || '#2d2a32';
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
  ctx.fillStyle = opts.fg || '#2d2a32';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const n = lines.length;
  lines.forEach((t, i) => {
    const size = t.size || 64;
    ctx.font = `900 ${size}px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif`;
    ctx.fillText(t.text || t, c.width / 2, (c.height * (i + 0.5)) / n + 4);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}


/** 路边告示牌：立柱 + 木框 + 双面牌面（牌面不受光照影响，保证文字清晰） */
export function makeSign(tex, opts = {}) {
  const { w = 2.4, h = 1.6, post = 2.0, wood = 0x8a6a48 } = opts;
  const g = new THREE.Group();
  const woodMat = toonMaterial({ color: wood });
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, post + h / 2, 6), woodMat);
  p.position.y = (post + h / 2) / 2;
  p.castShadow = true;
  g.add(p);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, h + 0.18, 0.1), woodMat);
  frame.position.y = post + h / 2;
  frame.castShadow = true;
  g.add(frame);
  const face = new THREE.MeshBasicMaterial({ map: tex });
  const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), [woodMat, woodMat, woodMat, woodMat, face, face]);
  board.position.y = post + h / 2;
  g.add(board);
  return g;
}

/** 一群绕圈盘旋的鸟（海鸥、鹰、秃鹫等） */
export function createBirds(count, opts) {
  const { bodyGeo, wingGeo } = birdParts(opts.bodyHex, opts.wingHex, opts.span || 1.1);
  const group = new THREE.Group();
  const birds = [];
  for (let i = 0; i < count; i++) {
    const b = new THREE.Group();
    b.add(new THREE.Mesh(bodyGeo, vcol));
    const wl = new THREE.Mesh(wingGeo, vcolDouble);
    const wr = new THREE.Mesh(wingGeo, vcolDouble);
    wr.scale.z = -1;
    b.add(wl, wr);
    b.scale.setScalar(opts.scale || 1);
    group.add(b);
    const c = opts.centers[i % opts.centers.length];
    birds.push({
      b, wl, wr, cx: c.x, cy: c.y, cz: c.z,
      r: opts.radius[0] + ((opts.radius[1] - opts.radius[0]) * ((i * 0.618) % 1)),
      speed: (opts.speed || 0.5) * (0.75 + 0.5 * ((i * 0.37) % 1)) * (i % 2 ? 1 : -1),
      ph: i * 1.7, flap: opts.flap || 7, bob: opts.bob === undefined ? 1.5 : opts.bob,
    });
  }
  function update(time) {
    for (const o of birds) {
      const a = time * o.speed + o.ph;
      o.b.position.set(o.cx + Math.cos(a) * o.r, o.cy + Math.sin(time * 0.7 + o.ph) * o.bob, o.cz + Math.sin(a) * o.r);
      o.b.rotation.y = Math.atan2(-Math.cos(a) * Math.sign(o.speed), -Math.sin(a) * Math.sign(o.speed));
      const f = Math.sin(time * o.flap + o.ph * 3);
      o.wl.rotation.x = -f * 0.55 - 0.1;
      o.wr.rotation.x = f * 0.55 + 0.1;
    }
  }
  return { group, update };
}

/** 柔光圆斑贴图（灯笼、灯塔等的辉光） */
let _glowTex = null;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c);
  _glowTex.colorSpace = THREE.SRGBColorSpace;
  return _glowTex;
}
export function glowSprite(hex, size, opacity = 0.8) {
  const m = new THREE.SpriteMaterial({
    map: glowTexture(), color: hex, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  return s;
}
