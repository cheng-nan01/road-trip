// 桥：青绿色悬索桥（桥塔、主缆、吊索、护栏、灯柱），桥下是河流与中心湖，
// 河上有帆船，空中有海鸥和热气球，岛上有灯塔，岸上有风车。
import * as THREE from 'three';
import { instanced, vcol, vcolDouble, swayMaterial, swayDepth, lamppostGeo, boatGeo, balloonGeo, lighthouseGeo, windmillGeo, createBirds, glowSprite, mapleTrunkGeo, mapleCanopyGeo, bushGeo, rockGeo } from '../props.js';
import { toonMaterial } from '../materials.js';
import { mulberry32, hexToLinear } from '../util.js';
import { LAYOUT as LAY, WATER_Y } from '../track.js';

/** 沿道路扫掠一个闭合截面，生成带平直棱边的条状网格 */
function sweep(track, profile, s0, s1, step, colors) {
  const f = {};
  const rings = Math.max(2, Math.round((s1 - s0) / step) + 1);
  const n = profile.length;
  let cd = 0, cy = 0;
  for (const q of profile) { cd += q[0]; cy += q[1]; }
  cd /= n; cy /= n;
  const pos = [], col = [], idx = [];
  for (let e = 0; e < n; e++) {
    const a = profile[e], b = profile[(e + 1) % n];
    const base = pos.length / 3;
    const c = hexToLinear(Array.isArray(colors) ? colors[e] : colors);
    let flip = false;
    for (let i = 0; i < rings; i++) {
      const s = s0 + ((s1 - s0) * i) / (rings - 1);
      track.sample(s, f);
      pos.push(f.x + f.nx * a[0], f.y + a[1], f.z + f.nz * a[0]);
      pos.push(f.x + f.nx * b[0], f.y + b[1], f.z + f.nz * b[0]);
      col.push(c[0], c[1], c[2], c[0], c[1], c[2]);
      if (i === 0) {
        // 判定绕序：法线应背离截面重心
        const A = new THREE.Vector3(pos[base * 3], pos[base * 3 + 1], pos[base * 3 + 2]);
        const B = new THREE.Vector3(pos[base * 3 + 3], pos[base * 3 + 4], pos[base * 3 + 5]);
        const C = new THREE.Vector3(f.x + f.nx * a[0], f.y + a[1], f.z + f.nz * a[0]);
        const nrm = B.clone().sub(A).cross(C.sub(A));
        const out = new THREE.Vector3(f.nx, 0, f.nz).multiplyScalar((a[0] + b[0]) / 2 - cd);
        out.y = (a[1] + b[1]) / 2 - cy;
        flip = nrm.dot(out) < 0;
      }
      if (i < rings - 1) {
        const k = base + i * 2;
        if (flip) idx.push(k, k + 2, k + 1, k + 2, k + 3, k + 1);
        else idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function setupBridge(ctx) {
  const { track, terrain, scene } = ctx;
  const { L } = track;
  const group = new THREE.Group();
  group.name = 'bridge';
  scene.add(group);
  const rnd = mulberry32(303);
  const f = {}, p = { x: 0, y: 0, z: 0 };
  const sA = LAY.deckStart * L, sB = LAY.deckEnd * L;
  const sTA = LAY.towerA * L, sTB = LAY.towerB * L;
  const HALF = 7.4, TOP = -0.32, BOT = -1.9;
  const CABLE_D = 8.8, TOWER_H = 37.5;
  const TEAL = 0x2bb3a3, TEAL_D = 0x1f9e91, CREAM = 0xf4efe2, CONCRETE = 0xcfd4d8;

  const addMesh = (geo, mat, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const addInst = (geo, mat, items, opts = {}) => {
    const m = instanced(geo, mat, items, opts);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // ---------- 桥面箱梁 ----------
  addMesh(
    sweep(track, [[HALF, TOP], [-HALF, TOP], [-HALF, BOT], [HALF, BOT]], sA - 6, sB + 6, 2, [CONCRETE, TEAL, 0xb9c0c6, TEAL]),
    vcol
  ).name = 'deck';

  // ---------- 护栏 ----------
  {
    const posts = [];
    for (let s = sA; s <= sB; s += 4) {
      track.sample(s, f);
      for (const sd of [1, -1]) {
        posts.push({ x: f.x + f.nx * sd * 7.0, y: f.y - 0.3, z: f.z + f.nz * sd * 7.0, ry: f.psi });
      }
    }
    addInst(new THREE.BoxGeometry(0.2, 1.25, 0.2), toonMaterial({ color: CREAM }), posts, { cast: false });
    for (const sd of [1, -1]) {
      for (const h of [0.5, 1.0]) {
        const d = sd * 7.0, w = 0.06;
        const geo = sweep(track, [[d - w, h - w], [d + w, h - w], [d + w, h + w], [d - w, h + w]], sA, sB, 2, CREAM);
        addMesh(geo, toonMaterial({ color: CREAM }), false);
      }
    }
  }

  // ---------- 两岸的树、灌木、岩石 ----------
  {
    const trunks = [], canopies = [], bushes = [], rocks = [];
    const greens = [0x5f9a4a, 0x76a84e, 0x4f8a52, 0x8ab04a].map((c) => new THREE.Color(c));
    for (let i = 0; i < 120; i++) {
      const near = rnd() < 0.45;
      const s = (near ? 0.39 + rnd() * 0.024 : 0.59 + rnd() * 0.026) * L;
      const d = (rnd() < 0.5 ? 1 : -1) * (10 + Math.pow(rnd(), 1.4) * 90);
      const y = terrain.heightAt(s, d) - 0.15;
      track.toWorld(s, d, y, p);
      const sc = 0.9 + rnd() * 0.9;
      const ry = rnd() * 6.28;
      trunks.push({ x: p.x, y, z: p.z, ry, s: sc });
      canopies.push({ x: p.x, y, z: p.z, ry, s: [sc, sc, sc], color: greens[Math.floor(rnd() * 4)] });
      if (Math.abs(d) < 17) ctx.addCollider(p.x, p.z, 0.42 * sc);
    }
    for (let i = 0; i < 50; i++) {
      const near = rnd() < 0.45;
      const s = (near ? 0.39 + rnd() * 0.026 : 0.588 + rnd() * 0.028) * L;
      const d = (rnd() < 0.5 ? 1 : -1) * (8 + rnd() * 30);
      const y = terrain.heightAt(s, d) - 0.1;
      track.toWorld(s, d, y, p);
      const sc = 0.7 + rnd() * 1.0;
      bushes.push({ x: p.x, y, z: p.z, ry: rnd() * 6.28, s: [sc, sc, sc], color: greens[Math.floor(rnd() * 4)] });
    }
    for (let i = 0; i < 24; i++) {
      const s = (0.4 + rnd() * 0.2) * L;
      const d = (rnd() < 0.5 ? 1 : -1) * (30 + rnd() * 80);
      const sc = 1 + rnd() * 2.4;
      const y = terrain.heightAt(s, d) - 0.3 * sc;
      track.toWorld(s, d, y, p);
      rocks.push({ x: p.x, y, z: p.z, ry: rnd() * 6.28, s: [sc, sc * 0.8, sc] });
    }
    const sway = swayMaterial(toonMaterial({ vertexColors: true }), 0.024);
    const depthMat = swayDepth(0.024);
    group.add(instanced(mapleTrunkGeo(), vcol, trunks));
    group.add(instanced(mapleCanopyGeo(0), sway, canopies, { depthMat, name: 'bankTrees' }));
    group.add(instanced(bushGeo(), sway, bushes, { depthMat }));
    group.add(instanced(rockGeo(17, 1, 0x8a7e6c, 0xc2b49c), vcol, rocks));
  }

  // ---------- 桥塔 ----------
  const yA = track.elevOf(LAY.towerA), yB = track.elevOf(LAY.towerB);
  const tealMat = toonMaterial({ color: TEAL });
  const creamMat = toonMaterial({ color: CREAM });
  const concMat = toonMaterial({ color: 0xd9dde0 });
  for (const [s, yr] of [[sTA, yA], [sTB, yB]]) {
    track.sample(s, f);
    const t = new THREE.Group();
    t.position.set(f.x, 0, f.z);
    t.rotation.y = f.psi;
    const top = yr + TOWER_H, bottom = -8;
    for (const sd of [1, -1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(2.4, top - bottom, 2.4), tealMat);
      leg.position.set(0, (top + bottom) / 2, sd * CABLE_D);
      leg.castShadow = true;
      t.add(leg);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.0, 2.9), creamMat);
      cap.position.set(0, top + 0.5, sd * CABLE_D);
      t.add(cap);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff5a4a }));
      beacon.position.set(0, top + 1.5, sd * CABLE_D);
      t.add(beacon);
      const g = glowSprite(0xff6a5a, 4.5, 0.6);
      g.position.copy(beacon.position);
      t.add(g);
    }
    for (const y of [yr + 15, yr + 33, yr - 10]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.7, CABLE_D * 2), tealMat);
      beam.position.set(0, y, 0);
      beam.castShadow = true;
      t.add(beam);
    }
    const pier = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.4, CABLE_D * 2 + 5), concMat);
    pier.position.set(0, 0.4, 0);
    t.add(pier);
    group.add(t);
    for (const sd of [1, -1]) ctx.addCollider(f.x + f.nx * sd * CABLE_D, f.z + f.nz * sd * CABLE_D, 1.8);
  }

  // ---------- 主缆与吊索 ----------
  const cableY = (s) => {
    const topA = yA + TOWER_H, topB = yB + TOWER_H;
    const yS = track.elevOf(s / L);
    if (s < sTA) {
      const h = (s - sA) / (sTA - sA);
      return yS + 1.3 + (topA - (yS + 1.3)) * h * h - 0;
    }
    if (s > sTB) {
      const h = (sB - s) / (sB - sTB);
      return yS + 1.3 + (topB - (yS + 1.3)) * h * h;
    }
    const h = (s - sTA) / (sTB - sTA);
    const top = topA + (topB - topA) * h;
    return top - 29 * 4 * h * (1 - h);
  };
  const sideSpanSag = (s) => {
    // 边跨略带垂度
    const yS = track.elevOf(s / L) + 1.3;
    if (s < sTA) {
      const h = (s - sA) / (sTA - sA);
      return yS + (yA + TOWER_H - yS) * h * h - 5 * 4 * h * (1 - h);
    }
    if (s > sTB) {
      const h = (sB - s) / (sB - sTB);
      return yS + (yB + TOWER_H - yS) * h * h - 5 * 4 * h * (1 - h);
    }
    return cableY(s);
  };
  {
    const cableMat = toonMaterial({ color: TEAL_D });
    const hangers = [];
    for (const sd of [1, -1]) {
      const pts = [];
      for (let s = sA + 1; s <= sB - 1; s += 4) {
        track.toWorld(s, sd * CABLE_D, sideSpanSag(s), p);
        pts.push(new THREE.Vector3(p.x, p.y, p.z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      addMesh(new THREE.TubeGeometry(curve, 140, 0.36, 6), cableMat);
      for (let s = sA + 8; s <= sB - 8; s += 7) {
        if (Math.abs(s - sTA) < 3 || Math.abs(s - sTB) < 3) continue;
        const yc = sideSpanSag(s), yd = track.elevOf(s / L) + 0.2;
        if (yc - yd < 0.6) continue;
        track.toWorld(s, sd * CABLE_D, 0, p);
        hangers.push({ x: p.x, y: (yc + yd) / 2, z: p.z, ry: 0, s: [1, yc - yd, 1] });
      }
    }
    addInst(new THREE.BoxGeometry(0.13, 1, 0.13), cableMat, hangers, { cast: false });
  }

  // ---------- 灯柱 ----------
  {
    const posts = [], bulbs = [];
    for (let s = sA + 12; s < sB; s += 30) {
      track.sample(s, f);
      for (const sd of [1, -1]) {
        const d = sd * 6.35;
        posts.push({ x: f.x + f.nx * d, y: f.y - 0.3, z: f.z + f.nz * d, ry: f.psi + (sd > 0 ? -Math.PI / 2 : Math.PI / 2) });
        bulbs.push({ x: f.x + f.nx * (d - sd * 0.8), y: f.y + 4.22, z: f.z + f.nz * (d - sd * 0.8) });
      }
    }
    addInst(lamppostGeo(), vcol, posts);
    addInst(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff3c8 }), bulbs, { cast: false });
  }

  // ---------- 桥塔顶的旗子 ----------
  const flags = [];
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.8, 0, 0, -0.8, 0, 2.6, 0, 0], 3));
    g.computeVertexNormals();
    const flagGeo = g;
    const cols = [0xff8a1f, 0xf4f1e8];
    for (const [s, yr] of [[sTA, yA], [sTB, yB]]) {
      track.sample(s, f);
      for (const sd of [1, -1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.4, 5), creamMat);
        pole.position.set(f.x + f.nx * sd * CABLE_D, yr + TOWER_H + 3.2, f.z + f.nz * sd * CABLE_D);
        group.add(pole);
        const fl = new THREE.Mesh(flagGeo, toonMaterial({ color: cols[sd > 0 ? 0 : 1], side: THREE.DoubleSide }));
        fl.position.set(f.x + f.nx * sd * CABLE_D, yr + TOWER_H + 4.6, f.z + f.nz * sd * CABLE_D);
        fl.rotation.y = f.psi;
        group.add(fl);
        flags.push({ m: fl, base: f.psi, ph: rnd() * 6 });
      }
    }
  }

  // ---------- 帆船 ----------
  const boats = [];
  {
    const sailCols = [0xffffff, 0xff8a5c, 0xffe27a, 0xf4f1e8];
    const lanes = [0.452, 0.482, 0.512, 0.545];
    for (let i = 0; i < lanes.length; i++) {
      const m = new THREE.Mesh(boatGeo(sailCols[i]), vcolDouble);
      m.scale.setScalar(1.7);
      m.rotation.order = 'YXZ';
      m.castShadow = true;
      group.add(m);
      boats.push({ m, s: lanes[i] * L, off: rnd() * 1700, speed: 5.5 + rnd() * 3.5, ph: rnd() * 6 });
    }
  }

  // ---------- 海鸥 ----------
  {
    track.toWorld(0.475 * L, 70, 0, p);
    const c1 = { x: p.x, y: track.elevOf(0.475) + 22, z: p.z };
    track.toWorld(0.525 * L, -90, 0, p);
    const c2 = { x: p.x, y: track.elevOf(0.525) + 30, z: p.z };
    const gulls = createBirds(9, {
      bodyHex: 0xffffff, wingHex: 0xf2f4f6, span: 1.25, scale: 1.25, radius: [16, 52], speed: 0.55, flap: 7.5, bob: 2,
      centers: [c1, c2],
    });
    group.add(gulls.group);
    ctx.addSystem({ update(dt, c) { gulls.update(c.time); } });
  }

  // ---------- 热气球 ----------
  const balloons = [];
  {
    const defs = [
      [0.44, -250, 92, 0xe94f3a, 0xf4f1e8, 8],
      [0.505, 330, 120, 0xf2b632, 0xf4845f, 9],
      [0.545, -430, 150, 0x2bb3a3, 0xf4f1e8, 10],
      [0.585, -150, 118, 0x8f6fd6, 0xffb3c7, 7.5],
    ];
    for (const [u, d, y, a, b, sc] of defs) {
      track.toWorld(u * L, d, 0, p);
      const m = new THREE.Mesh(balloonGeo(a, b), vcol);
      m.scale.setScalar(sc);
      group.add(m);
      balloons.push({ m, x: p.x, y, z: p.z, ph: rnd() * 6 });
    }
  }

  // ---------- 岛上的灯塔 ----------
  let beam;
  {
    const isl = terrain.island;
    const y = terrain.heightAt(0.5 * L, 135) - 0.4;
    const lh = lighthouseGeo();
    const body = new THREE.Mesh(lh.body, vcol);
    body.position.set(isl.x, y, isl.z);
    body.scale.setScalar(1.5);
    body.castShadow = true;
    group.add(body);
    const lamp = new THREE.Mesh(lh.lamp, new THREE.MeshBasicMaterial({ color: 0xfff0a8 }));
    lamp.position.copy(body.position);
    lamp.scale.setScalar(1.5);
    group.add(lamp);
    const g = glowSprite(0xffe27a, 9, 0.7);
    g.position.set(isl.x, y + lh.lampY * 1.5, isl.z);
    group.add(g);
    beam = new THREE.Group();
    beam.position.copy(g.position);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b0, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    for (const dir of [1, -1]) {
      const cone = new THREE.ConeGeometry(5, 70, 14, 1, true);
      cone.translate(0, -35, 0);
      cone.rotateZ(dir * Math.PI / 2);
      beam.add(new THREE.Mesh(cone, beamMat));
    }
    group.add(beam);
  }

  // ---------- 岸上的风车 ----------
  const mills = [];
  {
    const defs = [[0.604, -62], [0.622, -104], [0.402, 70]];
    for (const [u, d] of defs) {
      const s = u * L;
      const y = terrain.heightAt(s, d) - 0.3;
      track.toWorld(s, d, y, p);
      track.sample(s, f);
      const wm = windmillGeo();
      const g = new THREE.Group();
      g.position.set(p.x, y, p.z);
      const sd = Math.sign(d);
      g.rotation.y = Math.atan2(-sd * f.nx, -sd * f.nz);
      const body = new THREE.Mesh(wm.body, vcol);
      body.castShadow = true;
      g.add(body);
      const blades = new THREE.Mesh(wm.blades, vcol);
      blades.position.set(0, 8.7, 1.9);
      blades.castShadow = true;
      g.add(blades);
      group.add(g);
      mills.push({ blades, speed: 0.9 + rnd() * 0.6 });
    }
  }

  function update(dt, c) {
    const t = c.time;
    for (const b of boats) {
      // 船沿河流方向（由湖向外）航行，到雾里之后回到湖中
      const d = 175 - ((t * b.speed + b.off) % 1700);
      const fade = Math.min(1, (175 - d) / 60); // 从湖面远处淡入
      b.m.scale.setScalar(1.7 * Math.max(0.001, fade));
      track.toWorld(b.s, d, 0, p);
      track.sample(b.s, f);
      b.m.position.set(p.x, WATER_Y + 0.05 + Math.sin(t * 1.4 + b.ph) * 0.13, p.z);
      b.m.rotation.y = Math.atan2(-f.nx, -f.nz);
      b.m.rotation.z = Math.sin(t * 1.1 + b.ph) * 0.07;
    }
    for (const bl of balloons) {
      bl.m.position.set(bl.x + Math.sin(t * 0.05 + bl.ph) * 22, bl.y + Math.sin(t * 0.21 + bl.ph) * 5, bl.z + Math.cos(t * 0.04 + bl.ph) * 18);
      bl.m.rotation.y = t * 0.05 + bl.ph;
    }
    for (const m of mills) m.blades.rotation.z -= m.speed * dt;
    for (const fl of flags) fl.m.rotation.y = fl.base + Math.sin(t * 5 + fl.ph) * 0.3 + Math.sin(t * 2.3 + fl.ph) * 0.2;
    beam.rotation.y = t * 0.7;
  }
  return { update };
}
