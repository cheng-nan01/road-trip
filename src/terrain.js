// 地形：以公路为中心的“曲线坐标带状网格”。
// 所有场景的地形都是同一个连续曲面的一部分，高度 = 路面高程 + 各生物群系横向剖面的加权混合，
// 因此从一个场景驶入下一个场景时没有任何接缝或加载。
import * as THREE from 'three';
import { lerp, smoothstep, fbm2, noise2, hexToLinear, mix3 } from './util.js';
import { biomeWeights, LAYOUT as LAY, BASE_Y } from './track.js';
import { toonMaterial, softGradientMap, canvasTexture } from './materials.js';

export const ROAD_HALF = 3.6;
/** 谷底（道路右侧）高程上限、溪流水深 */
export const FLOOR_CAP = 10.85;
export const STREAM_DEPTH = 1.65;
export const STREAM_DROP = 0.75;
/** 溪流所在横向范围（道路右侧） */
export const STREAM_D0 = -23.5, STREAM_D1 = -12.5;
/** 溪流水面高度（沿程） */
export function tubeFactor(u) {
  return smoothstep(LAY.tubeStart - 0.0004, LAY.tubeStart + 0.0012, u) * (1 - smoothstep(LAY.tubeEnd - 0.0012, LAY.tubeEnd + 0.0004, u));
}
/** 道路右侧谷底的高程：山谷入口处与路面齐平，随后逐渐低于路面，上桥引道处保持在 FLOOR_CAP */
export function floorLevel(roadY, u) {
  const top = roadY - 0.15;
  return top - (top - FLOOR_CAP) * smoothstep(0.23, 0.362, u);
}
/** 溪流水面高度（沿程） */
export function streamLevel(roadY, u) {
  return floorLevel(roadY, u) - STREAM_DROP;
}
export const VERGE_OUT = 6.2;

// 横向网格线：近处等间距加密，远处逐渐稀疏
const FIXED = [4, 7, 11, 16, 23, 30, 38, 47, 57, 68, 80, 93, 108];
const NFAR = 13;
const SIDE = FIXED.length + NFAR;
const RING = 1 + SIDE * 2;
const FIXED_LAST = FIXED[FIXED.length - 1];

const C = (h) => hexToLinear(h);
const COL = {
  mapleA: C(0x86a84e), mapleB: C(0xa9b458), litterA: C(0xc8772f), litterB: C(0xdfa03c),
  valFloor: C(0x76a352), valRockA: C(0xa69a88), valRockB: C(0x8a7e70), valTop: C(0x6d9a4b),
  gorgeA: C(0xc2ae8e), gorgeB: C(0x9f8c74), bed: C(0x4f8a86), plateauA: C(0x9aa860), plateauB: C(0xb7a678),
  snowA: C(0xf4f8fc), snowB: C(0xdbe6f3), snowRock: C(0x8791a4),
  sandA: C(0xecc67e), sandB: C(0xf7dfa8), mesaA: C(0xcf7d4e), mesaB: C(0xa85d3b), oasisGrass: C(0x7fb452),
  far: [C(0x8fae52), C(0x8d9a66), C(0xb3a287), C(0xe9eff5), C(0xe9c480)],
  verge: [C(0x8aa850), C(0x8c9a5c), C(0xc9cdd0), C(0xeef3f8), C(0xe6c27e)],
};

/** 河谷下切系数：0 = 岸上，1 = 河床 */
export function gorgeB(u) {
  return smoothstep(LAY.gorgeStart, LAY.gorgeStart + 0.02, u) * (1 - smoothstep(LAY.gorgeEnd - 0.02, LAY.gorgeEnd, u));
}
/** 横跨山谷的山脊（隧道从下面穿过） */
export function ridgeW(u) {
  return smoothstep(LAY.ridgeStart, LAY.ridgeStart + 0.0028, u) * (1 - smoothstep(LAY.ridgeEnd - 0.0028, LAY.ridgeEnd, u));
}
/** 山谷溪流 */
export function streamW(u) {
  return smoothstep(LAY.streamStart, LAY.streamStart + 0.01, u) * (1 - smoothstep(LAY.streamEnd - 0.004, LAY.streamEnd, u));
}

export function createTerrain(track) {
  const { L, ds, n } = track;
  const oasis = track.toWorld(LAY.oasisU * L, LAY.oasisD, 0, {});
  const island = track.toWorld(0.5 * L, 135, 0, {});
  const _f = {}, _w = [0, 0, 0, 0, 0];

  function evalAt(s, d, o) {
    track.sample(s, _f);
    const u = _f.u, x = _f.x + _f.nx * d, z = _f.z + _f.nz * d, ad = Math.abs(d), y = _f.y;
    biomeWeights(u, _w);

    // 枫林：缓缓起伏的丘陵
    const pMaple =
      (fbm2(x * 0.011, z * 0.011, 3) - 0.42) * 24 * smoothstep(9, 70, ad) +
      (noise2(x * 0.05, z * 0.05) - 0.5) * 1.8 * smoothstep(8, 22, ad);

    // 山谷：平坦谷底 + 两侧台阶状崖壁
    const wallH = d > 0 ? 96 : 78;
    let wall = Math.pow(smoothstep(26, 112, ad), 0.85) * wallH;
    wall += (fbm2(x * 0.028, z * 0.028, 3) - 0.5) * 18 * smoothstep(28, 70, ad);
    const stepH = 13, q = wall / stepH, fl = Math.floor(q), fr = q - fl;
    wall = lerp(wall, (fl + smoothstep(0.25, 0.75, fr)) * stepH, 0.55 * smoothstep(8, 26, wall));
    let pValley = wall + (noise2(x * 0.07, z * 0.07) - 0.5) * 0.8 * smoothstep(8, 20, ad);
    const ridge = ridgeW(u);
    const gap = d < 0 ? 1 - smoothstep(11, 13.5, ad) * (1 - smoothstep(23.5, 26, ad)) : 1;
    pValley += (24 + 7 * fbm2(x * 0.05, z * 0.05, 2)) * ridge * (1 - 0.45 * smoothstep(40, 110, ad)) * gap;

    // 雪山：外侧高山，内侧下坡到湖
    let pSnow;
    if (d < 0) {
      const summitBump = Math.exp(-Math.pow((u - LAY.summit) / 0.028, 2));
      const m = smoothstep(14, 200, ad);
      const taper = 1 - 0.86 * smoothstep(_f.dout - 215, _f.dout - 40, ad);
      pSnow =
        Math.pow(m, 1.15) * 150 * (0.42 + 1.0 * fbm2(x * 0.0065, z * 0.0065, 4)) * (1 - 0.82 * summitBump) * taper +
        (fbm2(x * 0.03, z * 0.03, 3) - 0.5) * 14 * smoothstep(14, 60, ad);
      // 几座主峰
      for (const pk of PEAKS) {
        const dsU = (u - pk[0]) * L, dd = d - pk[1];
        pSnow += pk[2] * Math.exp(-(dsU * dsU + dd * dd) / (2 * pk[3] * pk[3])) * taper;
      }
    } else {
      const m = smoothstep(9, 135, ad);
      pSnow = -(y - 2.5) * Math.pow(m, 0.9) + (fbm2(x * 0.02, z * 0.02, 3) - 0.5) * 16 * smoothstep(18, 70, ad);
    }

    // 沙漠：沙丘 + 平顶山 + 绿洲洼地
    const dunePh = (x * 0.8 + z * 0.6) / 46 + 2.2 * fbm2(x * 0.008, z * 0.008, 2);
    const dune = Math.pow(1 - Math.abs(Math.sin(dunePh)), 1.6) * 7.5 + Math.pow(1 - Math.abs(Math.sin(dunePh * 3.1 + 1.3)), 1.5) * 1.1;
    const swell = (fbm2(x * 0.0045 + 3, z * 0.0045 + 8, 3) - 0.45) * 26;
    const mesa = smoothstep(0.6, 0.66, fbm2(x * 0.0105 + 17, z * 0.0105 + 5, 3)) * smoothstep(30, 62, ad);
    const od = Math.hypot(x - oasis.x, z - oasis.z);
    let pDesert = (dune + swell) * smoothstep(9, 36, ad) * (0.15 + 0.85 * smoothstep(22, 62, od)) + mesa * 34;
    pDesert -= 4.6 * (1 - smoothstep(11, 30, od));

    // 桥：两岸是带岩石丘陵的台地，中间下切成河谷
    const pBridge =
      22 * smoothstep(0.52, 0.64, fbm2(x * 0.013 + 31, z * 0.013 + 7, 3)) * smoothstep(24, 55, ad) +
      (noise2(x * 0.05, z * 0.05) - 0.5) * 2.5 * smoothstep(8, 25, ad);

    const wSnow = smoothstep(0.565, 0.655, u) * (1 - smoothstep(0.785, 0.86, u));
    let p = _w[0] * pMaple + _w[1] * pValley + _w[2] * pBridge + wSnow * pSnow + _w[4] * pDesert;
    p *= smoothstep(6.5, 12, ad);
    // 溪流河道（不随场景权重衰减，一直延续到瀑布口）
    if (d < 0) p -= STREAM_DEPTH * smoothstep(11.5, 14, ad) * (1 - smoothstep(21.5, 24.5, ad)) * streamW(u);

    // 道路右侧的谷底保持在较低位置：上桥引道爬升时，溪流仍沿谷底向前
    const wFloor = smoothstep(0.2, 0.225, u);
    const base = d < 0 ? y - 0.15 - (y - 0.15 - floorLevel(y, u)) * smoothstep(7, 13, ad) * wFloor : y - 0.15;
    let H = base + p;
    if (H < 1.2) H = 1.2; // 河谷以外的地面都高于水面
    const B = gorgeB(u);
    if (B > 0) {
      let bed = -9 + 2.5 * noise2(x * 0.02, z * 0.02);
      const di = Math.hypot(x - island.x, z - island.z);
      bed += 15 * Math.exp(-(di * di) / (2 * 19 * 19)); // 湖心小岛
      // 台阶化的岸坡，形成层叠的峡谷岩壁
      const q4 = B * 4, f4 = q4 - Math.floor(q4);
      const Bt = lerp(B, (Math.floor(q4) + smoothstep(0.3, 0.7, f4)) / 4, 0.6 * Math.sin(Math.PI * B));
      H = lerp(H, bed, Bt);
      // 溪流汇入河谷处切出一道陡坎，形成瀑布
      if (d < 0) {
        const wn = smoothstep(10.5, 12.5, ad) * (1 - smoothstep(24, 26.5, ad)) * smoothstep(LAY.fallU, LAY.fallU + 0.0026, u);
        H = lerp(H, bed, wn);
      }
    }
    if (d > 0) {
      H = lerp(H, -6, smoothstep(_f.din - 42, _f.din - 4, d));
    } else {
      H = lerp(H, BASE_Y - 2.5, smoothstep(_f.dout - 70, _f.dout - 6, ad));
    }

    o.H = H; o.p = p; o.u = u; o.x = x; o.z = z; o.y = y; o.ad = ad;
    o.B = B; o.mesa = mesa; o.od = od; o.ridge = ridge; o.dout = _f.dout;
    return H;
  }

  const PEAKS = [
    [0.655, -165, 70, 42],
    [0.690, -215, 120, 52],
    [0.722, -150, 60, 40],
    [0.780, -185, 95, 48],
  ];

  const _info = {};
  /** 地形高度（道路坐标） */
  function heightAt(s, d) {
    return evalAt(s, d, _info);
  }
  /** 可行驶表面高度：路面 / 路肩 / 地形，桥上取桥面 */
  function surfaceAt(s, d) {
    track.sample(s, _f);
    const ad = Math.abs(d);
    if (ad <= ROAD_HALF) return _f.y;
    const u = _f.u;
    const h = u >= LAY.deckStart && u <= LAY.deckEnd ? _f.y - 0.32 : heightAt(s, d);
    if (ad < VERGE_OUT) return Math.max(h, _f.y - (0.4 * (ad - ROAD_HALF)) / (VERGE_OUT - ROAD_HALF));
    return h;
  }
  /** 世界坐标处的地面高度；hint 为上一次 locate 得到的采样下标 */
  function groundAt(x, z, hint) {
    const loc = track.locate(x, z, hint);
    return surfaceAt(loc.s, loc.d);
  }

  function groundColor(o, ny, out) {
    const { x, z, p } = o;
    const n1 = noise2(x * 0.02, z * 0.02), n2 = noise2(x * 0.075 + 9, z * 0.075 + 3);
    const slope = 1 - ny;
    // 枫林
    let c = mix3(COL.mapleA, COL.mapleB, n1, _c1);
    c = mix3(c, mix3(COL.litterA, COL.litterB, n1, _c2), smoothstep(0.52, 0.74, n2) * 0.5, _c1);
    let r = c[0], g = c[1], b = c[2];
    // 山谷
    let cv = mix3(COL.valFloor, COL.valTop, smoothstep(40, 75, p), _c1);
    const rk = Math.max(smoothstep(3, 12, p) * (1 - smoothstep(62, 84, p)), smoothstep(0.3, 0.5, slope));
    cv = mix3(cv, mix3(COL.valRockA, COL.valRockB, n2, _c2), rk, _c1);
    cv = mix3(cv, mix3(COL.valRockA, COL.valRockB, n2, _c2), o.ridge, _c1);
    r += (cv[0] - r) * _w[1]; g += (cv[1] - g) * _w[1]; b += (cv[2] - b) * _w[1];
    // 河谷（桥）：按高度分层的岩壁
    if (_w[2] > 0) {
      const band = (Math.floor(o.H / 2.6 + n2 * 1.4) & 1) === 0 ? 0 : 1;
      let cg = mix3(COL.gorgeA, COL.gorgeB, band * 0.8 + n1 * 0.2, _c1);
      cg = mix3(mix3(COL.plateauA, COL.plateauB, n1, _c2), cg, Math.max(smoothstep(0.03, 0.3, o.B), smoothstep(0.35, 0.55, slope)), _c1);
      cg = mix3(cg, COL.bed, smoothstep(1.2, -1.5, o.H), _c1);
      r += (cg[0] - r) * _w[2]; g += (cg[1] - g) * _w[2]; b += (cg[2] - b) * _w[2];
    }
    // 雪山
    const wS = Math.max(_w[3], smoothstep(48, 105, p) * (1 - _w[4]));
    if (wS > 0) {
      let cs = mix3(COL.snowA, COL.snowB, n1 * 0.7, _c1);
      cs = mix3(cs, COL.snowRock, smoothstep(0.42, 0.62, slope) * 0.85, _c1);
      r += (cs[0] - r) * wS; g += (cs[1] - g) * wS; b += (cs[2] - b) * wS;
    }
    // 沙漠
    if (_w[4] > 0) {
      let cd = mix3(COL.sandA, COL.sandB, smoothstep(1, 7, p) * 0.75 + n1 * 0.25, _c1);
      const strata = (Math.floor(o.H / 3.2 + n2) & 1) === 0 ? 0.15 : 0.85;
      cd = mix3(cd, mix3(COL.mesaA, COL.mesaB, strata, _c2), o.mesa, _c1);
      cd = mix3(cd, COL.oasisGrass, 1 - smoothstep(23, 40, o.od), _c1);
      r += (cd[0] - r) * _w[4]; g += (cd[1] - g) * _w[4]; b += (cd[2] - b) * _w[4];
    }
    // 远景过渡到各场景的“远景色”，与远处大地平面无缝衔接
    if (o.ad > o.dout - 110) {
      const k = smoothstep(o.dout - 110, o.dout - 25, o.ad);
      const fr = COL.far[0][0] * _w[0] + COL.far[1][0] * _w[1] + COL.far[2][0] * _w[2] + COL.far[3][0] * _w[3] + COL.far[4][0] * _w[4];
      const fg = COL.far[0][1] * _w[0] + COL.far[1][1] * _w[1] + COL.far[2][1] * _w[2] + COL.far[3][1] * _w[3] + COL.far[4][1] * _w[4];
      const fb = COL.far[0][2] * _w[0] + COL.far[1][2] * _w[1] + COL.far[2][2] * _w[2] + COL.far[3][2] * _w[3] + COL.far[4][2] * _w[4];
      r += (fr - r) * k; g += (fg - g) * k; b += (fb - b) * k;
    }
    // 水下的河床 / 湖床
    const uw = smoothstep(1.0, -1.2, o.H);
    if (uw > 0) { r += (COL.bed[0] - r) * uw; g += (COL.bed[1] - g) * uw; b += (COL.bed[2] - b) * uw; }
    out[0] = r; out[1] = g; out[2] = b;
  }
  const _c1 = [0, 0, 0], _c2 = [0, 0, 0];

  // ---------- 带状地形网格 ----------
  function buildMesh() {
    const step = 2; // 每 4m 一圈
    const rings = Math.ceil(n / step);
    const pos = new Float32Array(rings * RING * 3);
    const col = new Float32Array(rings * RING * 3);
    const meta = new Array(rings * RING);
    const offs = new Float32Array(SIDE);
    const o = {};
    for (let i = 0; i < rings; i++) {
      const s = i * step * ds;
      track.sample(s, _f);
      for (let j = 0; j < SIDE; j++) {
        offs[j] = j < FIXED.length ? FIXED[j] : FIXED_LAST + (_f.din - FIXED_LAST) * Math.pow((j - FIXED.length + 1) / NFAR, 1.5);
      }
      for (let j = 0; j < RING; j++) {
        const d = j < SIDE ? offs[SIDE - 1 - j] : j === SIDE ? 0 : -offs[j - SIDE - 1];
        const k = (i * RING + j) * 3;
        evalAt(s, d, o);
        pos[k] = o.x; pos[k + 1] = o.H; pos[k + 2] = o.z;
        meta[i * RING + j] = { ...o };
      }
    }
    const idx = [];
    const holeS0 = LAY.tubeStart * L + 1, holeS1 = LAY.tubeEnd * L - 1;
    const cIn = SIDE - 2, cOut = SIDE + 2; // |d| <= 7 的横向范围
    for (let i = 0; i < rings; i++) {
      const i1 = (i + 1) % rings;
      const sA = i * step * ds, sB = i1 === 0 ? L : sA + step * ds;
      const hole = sA >= holeS0 && sB <= holeS1;
      for (let j = 0; j < RING - 1; j++) {
        if (hole && j >= cIn && j < cOut) continue;
        const a = i * RING + j, b = i * RING + j + 1, c = i1 * RING + j, e = i1 * RING + j + 1;
        idx.push(a, b, c, c, b, e);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal;
    const c = [0, 0, 0];
    for (let v = 0; v < meta.length; v++) {
      biomeWeights(meta[v].u, _w);
      groundColor(meta[v], nrm.getY(v), c);
      col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2];
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = toonMaterial({ vertexColors: true, gradientMap: softGradientMap });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    return mesh;
  }

  // ---------- 远处的大地平面 ----------
  function buildBase() {
    const radii = [0, 150, 260, 340, 430, 540, 680, 860, 1100, 1450, 1900, 2600, 3600, 5200, 7500];
    const sectors = 96;
    const pos = [], col = [], idx = [];
    const c = [0, 0, 0];
    for (let r = 0; r < radii.length; r++) {
      for (let k = 0; k < sectors; k++) {
        const a = (k / sectors) * Math.PI * 2;
        const x = Math.cos(a) * radii[r], z = Math.sin(a) * radii[r];
        pos.push(x, BASE_Y, z);
        const loc = track.locate(x, z);
        biomeWeights(loc.s / L, _w);
        const fr = COL.far[0][0] * _w[0] + COL.far[1][0] * _w[1] + COL.far[2][0] * _w[2] + COL.far[3][0] * _w[3] + COL.far[4][0] * _w[4];
        const fg = COL.far[0][1] * _w[0] + COL.far[1][1] * _w[1] + COL.far[2][1] * _w[2] + COL.far[3][1] * _w[3] + COL.far[4][1] * _w[4];
        const fb = COL.far[0][2] * _w[0] + COL.far[1][2] * _w[1] + COL.far[2][2] * _w[2] + COL.far[3][2] * _w[3] + COL.far[4][2] * _w[4];
        c[0] = fr; c[1] = fg; c[2] = fb;
        col.push(c[0], c[1], c[2]);
      }
    }
    for (let r = 0; r < radii.length - 1; r++) {
      for (let k = 0; k < sectors; k++) {
        const k1 = (k + 1) % sectors;
        const a = r * sectors + k, b = (r + 1) * sectors + k, cc = r * sectors + k1, d = (r + 1) * sectors + k1;
        idx.push(a, cc, b, b, cc, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, toonMaterial({ vertexColors: true, gradientMap: softGradientMap }));
    mesh.name = 'base';
    return mesh;
  }

  // ---------- 公路与路肩 ----------
  function buildRoad() {
    const group = new THREE.Group();
    const lat = [-ROAD_HALF, -2.3, 0, 2.3, ROAD_HALF];
    const tintW = [1, 0.12, 0, 0.12, 1];
    const pos = [], uv = [], col = [], idx = [];
    const periods = Math.round(L / 6);
    const tint = [
      C(0xd98a3a), C(0xb9a98c), C(0xffffff), C(0xffffff), C(0xf0d59a),
    ];
    const tintAmt = [0.3, 0.18, 0, 0.6, 0.55];
    for (let i = 0; i < n; i++) {
      const s = i * ds;
      biomeWeights(i / n, _w);
      for (let j = 0; j < lat.length; j++) {
        const x = track.X[i] + track.NX[i] * lat[j], z = track.Z[i] + track.NZ[i] * lat[j];
        pos.push(x, track.Y[i], z);
        uv.push((lat[j] + ROAD_HALF) / (2 * ROAD_HALF), (i / n) * periods);
        const dark = 1 - 0.66 * tubeFactor(i / n);
        let r = dark, g = dark, b = dark;
        const k = tintW[j] * (tintAmt[0] * _w[0] + tintAmt[1] * _w[1] + tintAmt[2] * _w[2] + tintAmt[3] * _w[3] + tintAmt[4] * _w[4]);
        if (k > 0) {
          const tr = tint[0][0] * _w[0] + tint[1][0] * _w[1] + tint[2][0] * _w[2] + tint[3][0] * _w[3] + tint[4][0] * _w[4];
          const tg = tint[0][1] * _w[0] + tint[1][1] * _w[1] + tint[2][1] * _w[2] + tint[3][1] * _w[3] + tint[4][1] * _w[4];
          const tb = tint[0][2] * _w[0] + tint[1][2] * _w[1] + tint[2][2] * _w[2] + tint[3][2] * _w[3] + tint[4][2] * _w[4];
          r += (tr - r) * k; g += (tg - g) * k; b += (tb - b) * k;
        }
        col.push(r, g, b);
      }
      if (i < n - 1) {
        for (let j = 0; j < lat.length - 1; j++) {
          const a = i * 5 + j, b2 = a + 1, c = a + 5, d = c + 1;
          idx.push(a, c, b2, c, d, b2);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const tex = canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#4d525e';
      ctx.fillRect(0, 0, w, h);
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 2600; i++) {
        const v = 58 + rnd() * 44;
        ctx.fillStyle = `rgba(${v},${v + 4},${v + 12},0.35)`;
        ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
      }
      ctx.fillStyle = 'rgba(30,32,40,0.18)';
      ctx.fillRect(w * 0.2, 0, w * 0.14, h);
      ctx.fillRect(w * 0.66, 0, w * 0.14, h);
      ctx.fillStyle = '#f3f0e4';
      ctx.fillRect(18, 0, 11, h);
      ctx.fillRect(w - 29, 0, 11, h);
      ctx.fillStyle = '#ffd65c';
      ctx.fillRect(w / 2 - 5.5, 0, 11, h / 2);
    }, { repeat: true, anisotropy: 8 });
    const road = new THREE.Mesh(
      geo,
      toonMaterial({ map: tex, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    road.receiveShadow = true;
    road.name = 'road';
    group.add(road);

    // 路肩：两条从路缘向外下倾的色带
    for (const side of [1, -1]) {
      const vp = [], vc = [], vi = [];
      for (let i = 0; i < n; i++) {
        const s = i * ds;
        biomeWeights(i / n, _w);
        const onDeck = i / n >= LAY.deckStart && i / n <= LAY.deckEnd;
        const d0 = side * ROAD_HALF, d1 = side * VERGE_OUT;
        vp.push(track.X[i] + track.NX[i] * d0, track.Y[i] - 0.005, track.Z[i] + track.NZ[i] * d0);
        vp.push(track.X[i] + track.NX[i] * d1, track.Y[i] - 0.4, track.Z[i] + track.NZ[i] * d1);
        let r = 0, g = 0, b = 0;
        for (let k = 0; k < 5; k++) { r += COL.verge[k][0] * _w[k]; g += COL.verge[k][1] * _w[k]; b += COL.verge[k][2] * _w[k]; }
        if (onDeck) { r = COL.verge[2][0]; g = COL.verge[2][1]; b = COL.verge[2][2]; }
        const tf = tubeFactor(i / n);
        if (tf > 0) { r += (0.1 - r) * tf; g += (0.09 - g) * tf; b += (0.08 - b) * tf; }
        const dark = 1 - 0.66 * tubeFactor(i / n);
        vc.push(r * dark, g * dark, b * dark, r * dark, g * dark, b * dark);
        if (i < n - 1) {
          const a = i * 2, b2 = a + 1, c = a + 2, d = a + 3;
          if (side > 0) vi.push(a, c, b2, c, d, b2);
          else vi.push(a, b2, c, c, b2, d);
        }
      }
      const vg = new THREE.BufferGeometry();
      vg.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3));
      vg.setAttribute('color', new THREE.Float32BufferAttribute(vc, 3));
      vg.setIndex(vi);
      vg.computeVertexNormals();
      const verge = new THREE.Mesh(vg, toonMaterial({ vertexColors: true, gradientMap: softGradientMap }));
      verge.receiveShadow = true;
      group.add(verge);
    }
    return group;
  }

  const group = new THREE.Group();
  group.add(buildMesh());
  group.add(buildBase());
  group.add(buildRoad());

  return { group, heightAt, surfaceAt, groundAt, evalAt, oasis, island };
}
