// 环线公路：中心线由“曲率曲线”积分得到，保证首尾闭合且处处平滑。
// 约定：u = s / L ∈ [0,1) 为沿程归一化坐标；d 为横向偏移，d > 0 是行驶方向左侧（环线内侧）。
// 坐标：x 向右，y 向上，z 朝向观察者；航向角 psi 对应前进方向 (cos psi, 0, -sin psi)。
// 本文件不依赖 three.js，可以直接在 Node 里做数值验证。

import { clamp, smoothstep, periodicSpline } from './util.js';

export const BIOMES = ['maple', 'valley', 'bridge', 'snow', 'desert'];
export const BIOME_LABELS = { maple: '枫林', valley: '山谷', bridge: '桥', snow: '雪山', desert: '沙漠' };
export const BIOME_LABELS_EN = {
  maple: 'Maple Forest', valley: 'Valley', bridge: 'Bridge', snow: 'Snow Mountain', desert: 'Desert',
};
export const BIOME_ICONS = { maple: '🍁', valley: '⛰️', bridge: '🌉', snow: '🏔️', desert: '🏜️' };

/** 生物群系之间的过渡半宽（占全长比例，约 ±64m） */
export const BLEND = 0.02;
const EDGES = [0, 0.2, 0.4, 0.6, 0.8, 1];

/** 场景内关键地物的沿程位置（u） */
export const LAYOUT = {
  ridgeStart: 0.2885, ridgeEnd: 0.3355,   // 横亘山谷的山脊（隧道从其下方穿过）
  tubeStart: 0.2865, tubeEnd: 0.3375,     // 山洞（隧道）起止，比山脊两端各长约 6m
  gorgeStart: 0.418, gorgeEnd: 0.582,     // 河谷（地形下切到河床）
  deckStart: 0.416, deckEnd: 0.584,       // 桥面结构
  towerA: 0.464, towerB: 0.536,           // 两座桥塔
  streamStart: 0.212, streamEnd: 0.4135,  // 山谷溪流
  fallU: 0.41,                           // 溪流跌入河谷形成瀑布的位置
  summit: 0.74,                           // 雪山垭口
  oasisU: 0.885, oasisD: 46,              // 沙漠绿洲（左侧）
  archU: 0.945,                           // 沙漠石拱门
  gateU: 0.045,                           // 枫林入口木门
};

// 曲率关键帧 [u, κ]，κ > 0 表示左转（单位 1/m）
const CURV_KEYS = [
  [0.000, 0.0020],
  [0.040, 0.0042],
  [0.085, -0.0012],
  [0.130, 0.0040],
  [0.175, 0.0008],
  [0.215, 0.0046],
  [0.255, 0.0012],
  [0.285, -0.0010],
  [0.312, 0.0006],
  [0.345, 0.0030],
  [0.380, 0.0050],
  [0.418, 0.0010],
  [0.500, 0.0010],
  [0.582, 0.0012],
  [0.625, 0.0052],
  [0.670, -0.0015],
  [0.715, 0.0050],
  [0.755, 0.0012],
  [0.800, 0.0038],
  [0.850, -0.0010],
  [0.900, 0.0040],
  [0.950, 0.0014],
  [1.000, 0.0020],
];

// 路面高程关键帧 [u, y]（米，河水水面为 y = 0）
const ELEV_KEYS = [
  [0.000, 15.0],
  [0.050, 17.0],
  [0.100, 19.0],
  [0.150, 21.0],
  [0.200, 22.0],
  [0.250, 19.0],
  [0.300, 14.0],
  [0.345, 11.2],
  [0.362, 11.0],
  [0.386, 15.0],
  [0.410, 22.0],
  [0.435, 28.5],
  [0.455, 30.5],
  [0.500, 32.5],
  [0.555, 30.0],
  [0.575, 29.5],
  [0.600, 32.0],
  [0.650, 41.0],
  [0.700, 52.0],
  [0.730, 59.0],
  [0.750, 60.0],
  [0.780, 54.0],
  [0.820, 42.0],
  [0.860, 31.0],
  [0.900, 23.0],
  [0.950, 17.0],
  [1.000, 15.0],
];

export const WATER_Y = 0;
export const BASE_Y = -3; // 远处大地的基准高度

/** 五个生物群系的权重（和为 1），out 长度 5 */
export function biomeWeights(u, out) {
  u -= Math.floor(u);
  const h = BLEND, span = 0.2;
  for (let b = 0; b < 5; b++) {
    let x = u - EDGES[b];
    x -= Math.floor(x);
    const up = x > 0.5 ? smoothstep(-h, h, x - 1) : smoothstep(-h, h, x);
    const down = 1 - smoothstep(span - h, span + h, x);
    out[b] = up * down;
  }
  return out;
}

export function dominantBiome(u) {
  let best = 0, bw = -1;
  for (let b = 0; b < 5; b++) {
    let x = u - EDGES[b];
    x -= Math.floor(x);
    const up = x > 0.5 ? smoothstep(-BLEND, BLEND, x - 1) : smoothstep(-BLEND, BLEND, x);
    const down = 1 - smoothstep(0.2 - BLEND, 0.2 + BLEND, x);
    const w = up * down;
    if (w > bw) { bw = w; best = b; }
  }
  return best;
}

/** 沿程位置 u 是否落在周期区间 [a, b] 内 */
export function inRange(u, a, b) {
  u -= Math.floor(u);
  return a <= b ? u >= a && u <= b : u >= a || u <= b;
}

/** 在周期区间 [a,b] 内的归一化进度 0..1（区间外钳制） */
export function rangeT(u, a, b) {
  u -= Math.floor(u);
  let len = b - a;
  if (len < 0) len += 1;
  let x = u - a;
  if (x < -0.5) x += 1;
  if (x > 1.5) x -= 1;
  return clamp(x / len, 0, 1);
}

export function buildTrack() {
  const L0 = 3200;
  const kappaOf = periodicSpline(CURV_KEYS);
  const elevOf = periodicSpline(ELEV_KEYS);

  // 1) 沿曲率积分，得到开放曲线
  const h = 0.25;
  const N = Math.round(L0 / h);
  let sum = 0;
  for (let i = 0; i < N; i++) sum += kappaOf((i + 0.5) / N);
  const f = (2 * Math.PI) / (sum * h); // 总转角恰为 2π
  const px = new Float64Array(N + 1), pz = new Float64Array(N + 1);
  let psi = 0, x = 0, z = 0;
  for (let i = 0; i < N; i++) {
    const k = kappaOf((i + 0.5) / N) * f;
    const mid = psi + k * h * 0.5;
    x += Math.cos(mid) * h;
    z -= Math.sin(mid) * h;
    psi += k * h;
    px[i + 1] = x;
    pz[i + 1] = z;
  }
  // 2) 线性剪切消除闭合误差（对曲率影响可忽略）
  const gapX = px[N] - px[0], gapZ = pz[N] - pz[0];
  for (let i = 0; i <= N; i++) {
    px[i] -= (gapX * i) / N;
    pz[i] -= (gapZ * i) / N;
  }
  // 3) 按弧长等距重采样
  const cum = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) cum[i] = cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
  const L = cum[N];
  const n = Math.round(L / 2);
  const ds = L / n;

  const X = new Float32Array(n), Z = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const target = i * ds;
    while (j < N - 1 && cum[j + 1] < target) j++;
    const t = (target - cum[j]) / (cum[j + 1] - cum[j]);
    X[i] = px[j] + (px[j + 1] - px[j]) * t;
    Z[i] = pz[j] + (pz[j + 1] - pz[j]) * t;
  }
  // 居中：让环线中心位于原点
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += X[i]; cz += Z[i]; }
  cx /= n; cz /= n;
  for (let i = 0; i < n; i++) { X[i] -= cx; Z[i] -= cz; }

  const TX = new Float32Array(n), TZ = new Float32Array(n);
  const NX = new Float32Array(n), NZ = new Float32Array(n);
  const PSI = new Float32Array(n), K = new Float32Array(n);
  const Y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    let tx = X[b] - X[a], tz = Z[b] - Z[a];
    const len = Math.hypot(tx, tz);
    tx /= len; tz /= len;
    TX[i] = tx; TZ[i] = tz;
    NX[i] = tz; NZ[i] = -tx; // 左法线
    PSI[i] = Math.atan2(-tz, tx);
    Y[i] = elevOf(i / n);
  }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    let d = PSI[b] - PSI[a];
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    K[i] = d / (2 * ds);
  }

  // 4) 地形带状网格的横向范围：弯道内侧不能超过曲率半径，否则网格会自相交
  const DIN_MAX = 215, DOUT_MAX = 390;
  let din = new Float32Array(n), dout = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    din[i] = K[i] > 1e-4 ? Math.min(DIN_MAX, 0.82 / K[i]) : DIN_MAX;
    dout[i] = K[i] < -1e-4 ? Math.min(DOUT_MAX, 0.82 / -K[i]) : DOUT_MAX;
  }
  const smoothExtent = (arr) => {
    const tmp = new Float32Array(n);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        let m = Infinity;
        for (let o = -8; o <= 8; o++) m = Math.min(m, arr[(i + o + n) % n]);
        tmp[i] = m;
      }
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let o = -8; o <= 8; o++) s += tmp[(i + o + n) % n];
        arr[i] = s / 17;
      }
    }
  };
  smoothExtent(din);
  smoothExtent(dout);

  const wrapI = (i) => ((i % n) + n) % n;

  /** 连续参数 s 处的道路标架，写入 out */
  function sample(s, out) {
    let fi = s / ds;
    fi -= Math.floor(fi / n) * n;
    let i0 = Math.floor(fi);
    if (i0 >= n) i0 = n - 1;
    const t = fi - i0, i1 = (i0 + 1) % n;
    out.x = X[i0] + (X[i1] - X[i0]) * t;
    out.z = Z[i0] + (Z[i1] - Z[i0]) * t;
    out.tx = TX[i0] + (TX[i1] - TX[i0]) * t;
    out.tz = TZ[i0] + (TZ[i1] - TZ[i0]) * t;
    out.nx = NX[i0] + (NX[i1] - NX[i0]) * t;
    out.nz = NZ[i0] + (NZ[i1] - NZ[i0]) * t;
    out.y = Y[i0] + (Y[i1] - Y[i0]) * t;
    out.psi = PSI[i0] + (PSI[i1] - PSI[i0]) * t;
    out.k = K[i0] + (K[i1] - K[i0]) * t;
    out.din = din[i0] + (din[i1] - din[i0]) * t;
    out.dout = dout[i0] + (dout[i1] - dout[i0]) * t;
    out.u = (s / L) % 1;
    out.i = i0;
    return out;
  }

  const _f = {};
  /** 道路坐标 (s, d, y) → 世界坐标 */
  function toWorld(s, d, y, out) {
    sample(s, _f);
    out.x = _f.x + _f.nx * d;
    out.y = y === undefined ? _f.y : y;
    out.z = _f.z + _f.nz * d;
    return out;
  }

  /**
   * 世界坐标 → 道路坐标。hint 为上次的采样下标（-1 表示全局搜索）。
   * 返回 { s, d, i }，s 可能略超出 [0, L)，调用方可自行取模。
   */
  function locate(wx, wz, hint = -1, win = 40) {
    let best = 0, bd = Infinity;
    if (hint < 0) {
      for (let i = 0; i < n; i += 3) {
        const dx = wx - X[i], dz = wz - Z[i];
        const d2 = dx * dx + dz * dz;
        if (d2 < bd) { bd = d2; best = i; }
      }
      hint = best;
      win = 5;
    }
    for (let o = -win; o <= win; o++) {
      const i = wrapI(hint + o);
      const dx = wx - X[i], dz = wz - Z[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = i; }
    }
    const dx = wx - X[best], dz = wz - Z[best];
    const along = dx * TX[best] + dz * TZ[best];
    return { s: best * ds + along, d: dx * NX[best] + dz * NZ[best], i: best };
  }

  return {
    L, ds, n, X, Z, TX, TZ, NX, NZ, PSI, K, Y, din, dout,
    sample, toWorld, locate, elevOf,
    closeGap: Math.hypot(gapX, gapZ),
  };
}
