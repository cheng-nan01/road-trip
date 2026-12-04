// 通用数学工具：插值、随机数、噪声。不依赖 three.js。

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const saturate = (v) => clamp(v, 0, 1);

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 与帧率无关的指数阻尼 */
export function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** 可复现的伪随机数发生器 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 2D 值噪声，返回 0..1 */
export function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** 分形噪声，返回 0..1 */
export function fbm2(x, z, oct = 4) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * noise2(x * f, z * f);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / norm;
}

/**
 * 周期三次样条（Catmull-Rom 切线）。keys: [[u, v], ...]，u 从 0 到 1，
 * 最后一个键应与第一个键取值相同以保证首尾相接。
 */
export function periodicSpline(keys) {
  const n = keys.length - 1;
  const U = keys.map((k) => k[0]);
  const V = keys.map((k) => k[1]);
  const M = new Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const ip = i === 0 || i === n ? n - 1 : i - 1;
    const inx = i === 0 || i === n ? 1 : i + 1;
    let span = U[inx] - U[ip];
    if (span <= 0) span += 1;
    M[i] = (V[inx] - V[ip]) / span;
  }
  return function (u) {
    u = u - Math.floor(u);
    let i = 0;
    while (i < n - 1 && u >= U[i + 1]) i++;
    const h = U[i + 1] - U[i];
    const t = (u - U[i]) / h;
    const t2 = t * t, t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * V[i] +
      (t3 - 2 * t2 + t) * h * M[i] +
      (-2 * t3 + 3 * t2) * V[i + 1] +
      (t3 - t2) * h * M[i + 1]
    );
  };
}

/** 把 0xRRGGBB 转成线性空间的 [r,g,b]（顶点色需要线性值） */
export function hexToLinear(hex) {
  const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
  const f = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [f(r), f(g), f(b)];
}

export function mix3(a, b, t, out = [0, 0, 0]) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}
