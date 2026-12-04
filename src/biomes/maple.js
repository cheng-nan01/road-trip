// 枫林：成片的红枫、飘落的枫叶、斜阳的光柱与光斑、路面落叶、木门与木栅栏。
import * as THREE from 'three';
import { instanced, swayMaterial, swayDepth, vcol, mapleTrunkGeo, mapleCanopyGeo, bushGeo, rockGeo, fenceGeo, signTexture, makeSign } from '../props.js';
import { createLeaves, createWeather } from '../effects.js';
import { toonMaterial, canvasTexture, leafGeometry } from '../materials.js';
import { mulberry32 } from '../util.js';
import { biomeWeights, LAYOUT as LAY } from '../track.js';

export function setupMaple(ctx) {
  const { track, terrain, scene } = ctx;
  const { L } = track;
  const group = new THREE.Group();
  group.name = 'maple';
  scene.add(group);
  const rnd = mulberry32(101);
  const p = { x: 0, y: 0, z: 0 };
  const f = {};
  const w = [0, 0, 0, 0, 0];

  // ---------- 枫树 ----------
  const trunks = [], canA = [], canB = [];
  const palette = [0xd9412b, 0xe8642c, 0xf2a23a, 0xc9302a, 0xe98a2a, 0xf4b942].map((c) => new THREE.Color(c));
  const addTree = (s, d) => {
    const y = terrain.heightAt(s, d) - 0.15;
    track.toWorld(s, d, y, p);
    const sc = 0.95 + rnd() * 0.8;
    const ry = rnd() * Math.PI * 2;
    trunks.push({ x: p.x, y, z: p.z, ry, s: sc });
    const col = palette[Math.floor(rnd() * palette.length)].clone().multiplyScalar(0.82 + rnd() * 0.3);
    const item = {
      x: p.x, y, z: p.z, ry,
      s: [sc * (0.9 + rnd() * 0.25), sc * (0.9 + rnd() * 0.3), sc * (0.9 + rnd() * 0.25)],
      color: col,
    };
    (rnd() < 0.55 ? canA : canB).push(item);
    ctx.addCollider(p.x, p.z, 0.42 * sc);
  };
  for (let s = 0.004 * L; s < 0.2 * L; s += 4.2) {
    biomeWeights(s / L, w);
    for (const side of [1, -1]) {
      const count = rnd() < 0.8 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        if (rnd() > w[0] * 1.15) continue;
        addTree(s + rnd() * 3, side * (9.5 + Math.pow(rnd(), 1.6) * 100));
      }
    }
  }
  const trunkMesh = instanced(mapleTrunkGeo(), vcol, trunks, { name: 'mapleTrunks' });
  const sway = swayMaterial(toonMaterial({ vertexColors: true }), 0.028);
  const depthMat = swayDepth(0.028);
  const canAMesh = instanced(mapleCanopyGeo(0), sway, canA, { depthMat, name: 'mapleCanopyA' });
  const canBMesh = instanced(mapleCanopyGeo(1), sway, canB, { depthMat, name: 'mapleCanopyB' });
  group.add(trunkMesh, canAMesh, canBMesh);

  // ---------- 灌木与岩石 ----------
  const bushes = [], rocks = [];
  const bushCols = [0xd9772e, 0x8aa64a, 0xe0a23a, 0xb8b04a].map((c) => new THREE.Color(c));
  for (let i = 0; i < 90; i++) {
    const s = (0.005 + rnd() * 0.19) * L;
    const d = (rnd() < 0.5 ? 1 : -1) * (7.8 + rnd() * 16);
    const y = terrain.heightAt(s, d) - 0.1;
    track.toWorld(s, d, y, p);
    const sc = 0.7 + rnd() * 0.9;
    bushes.push({
      x: p.x, y, z: p.z, ry: rnd() * 6.28,
      s: [sc, sc * (0.8 + rnd() * 0.4), sc],
      color: bushCols[Math.floor(rnd() * bushCols.length)],
    });
    if (Math.abs(d) < 16) ctx.addCollider(p.x, p.z, 0.5 * sc);
  }
  for (let i = 0; i < 26; i++) {
    const s = (0.005 + rnd() * 0.19) * L;
    const d = (rnd() < 0.5 ? 1 : -1) * (8.5 + rnd() * 30);
    const sc = 0.5 + rnd() * 1.1;
    const y = terrain.heightAt(s, d) - 0.25 * sc;
    track.toWorld(s, d, y, p);
    rocks.push({ x: p.x, y, z: p.z, ry: rnd() * 6.28, s: [sc * (0.8 + rnd() * 0.5), sc, sc * (0.8 + rnd() * 0.5)] });
    if (Math.abs(d) < 16) ctx.addCollider(p.x, p.z, 0.8 * sc);
  }
  group.add(instanced(bushGeo(), sway, bushes, { depthMat }));
  group.add(instanced(rockGeo(3, 1), vcol, rocks));

  // ---------- 路面上的落叶 ----------
  {
    const items = [];
    for (let i = 0; i < 700; i++) {
      const s = rnd() * 0.2 * L;
      const edge = rnd() < 0.62;
      const d = (rnd() < 0.5 ? 1 : -1) * (edge ? 3.0 + rnd() * 2.9 : rnd() * 3.0);
      track.toWorld(s, d, 0, p);
      items.push({
        x: p.x, y: track.elevOf(s / L) + 0.02, z: p.z,
        rx: -Math.PI / 2, ry: 0, rz: rnd() * 6.28,
        s: 0.2 + rnd() * 0.16,
        color: palette[Math.floor(rnd() * palette.length)],
      });
    }
    const mat = toonMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    group.add(instanced(leafGeometry(), mat, items, { cast: false, receive: true, name: 'leafLitter' }));
  }

  // ---------- 斜阳的光柱与地面光斑 ----------
  const shafts = [];
  let shaftMesh, poolMesh;
  {
    const el = 0.52;
    const dir = new THREE.Vector3(0, Math.sin(el), -Math.cos(el));
    const len = 26;
    const geo = new THREE.CylinderGeometry(1, 1, len, 8, 1, true);
    geo.translate(0, len / 2, 0);
    const tex = canvasTexture(8, 128, (c, cw, ch) => {
      const g = c.createLinearGradient(0, 0, 0, ch);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.3, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.8, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, cw, ch);
    });
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.FrontSide, fog: false,
    });
    const poolTex = canvasTexture(64, 64, (c, cw, ch) => {
      const g = c.createRadialGradient(cw / 2, ch / 2, 2, cw / 2, ch / 2, cw / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, cw, ch);
    });
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    });
    const poolGeo = new THREE.PlaneGeometry(1, 1);
    poolGeo.rotateX(-Math.PI / 2);
    const items = [], pools = [];
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    for (let i = 0; i < 30; i++) {
      const s = (0.012 + (i + rnd()) * 0.0061) * L;
      const d = (rnd() < 0.5 ? 1 : -1) * (2.5 + rnd() * 20);
      const y = terrain.surfaceAt(s, d);
      track.toWorld(s, d, y, p);
      const r = 0.5 + rnd() * 0.8;
      items.push({ x: p.x, y, z: p.z, ry: 0, s: [r, 1, r] });
      pools.push({ x: p.x, y: y + 0.05, z: p.z, ry: 0, s: [r * 3.2, 1, r * 5.6] });
      shafts.push({ ph: rnd() * 6.28, speed: 0.4 + rnd() * 0.5, base: 0.5 + rnd() * 0.5 });
    }
    shaftMesh = instanced(geo, mat, items, { cast: false });
    poolMesh = instanced(poolGeo, poolMat, pools, { cast: false });
    // 手动写入朝向（沿太阳方向倾斜）
    const m = new THREE.Matrix4(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const black = new THREE.Color(0, 0, 0);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      m.compose(pos.set(it.x, it.y, it.z), q, scl.set(it.s[0], 1, it.s[2]));
      shaftMesh.setMatrixAt(i, m);
      shaftMesh.setColorAt(i, black);
      poolMesh.setColorAt(i, black);
    }
    shaftMesh.instanceMatrix.needsUpdate = true;
    shaftMesh.frustumCulled = false;
    poolMesh.frustumCulled = false;
    shaftMesh.renderOrder = 3;
    poolMesh.renderOrder = 2;
    group.add(shaftMesh, poolMesh);
  }

  // ---------- 入口木门 ----------
  {
    const gate = new THREE.Group();
    const red = toonMaterial({ color: 0xc8402f });
    const dark = toonMaterial({ color: 0x3b3536 });
    for (const sz of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 7.2, 8), red);
      col.position.set(0, 3.6, sz * 7.4);
      col.castShadow = true;
      gate.add(col);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.5, 8), dark);
      foot.position.set(0, 0.25, sz * 7.4);
      gate.add(foot);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 18.4), dark);
    top.position.set(0, 7.45, 0);
    top.castShadow = true;
    gate.add(top);
    const top2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.4, 17.2), red);
    top2.position.set(0, 6.95, 0);
    top2.castShadow = true;
    gate.add(top2);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 16.2), red);
    beam.position.set(0, 5.75, 0);
    beam.castShadow = true;
    gate.add(beam);
    const tex = signTexture([{ text: '枫 林', size: 96 }], { w: 512, h: 192, bg: '#3b2a22', fg: '#f6d27a', border: '#f6d27a' });
    const face = new THREE.MeshBasicMaterial({ map: tex });
    const wood = toonMaterial({ color: 0x3b2a22 });
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.3, 3.6), [face, face, wood, wood, wood, wood]);
    plaque.position.set(0, 6.35, 0);
    gate.add(plaque);
    const s = LAY.gateU * L;
    track.sample(s, f);
    gate.position.set(f.x, f.y - 0.2, f.z);
    gate.rotation.y = f.psi;
    group.add(gate);
    for (const sz of [-1, 1]) {
      track.toWorld(s, sz * 7.4, 0, p);
      ctx.addCollider(p.x, p.z, 0.6);
    }
  }

  // ---------- 木栅栏与告示牌 ----------
  {
    const items = [];
    for (let s = 0.062 * L; s < 0.118 * L; s += 3) {
      const d = 7.4;
      const y = terrain.heightAt(s, d) - 0.05;
      track.toWorld(s, d, y, p);
      track.sample(s, f);
      items.push({ x: p.x, y, z: p.z, ry: f.psi });
    }
    group.add(instanced(fenceGeo(), vcol, items));
    const sign = makeSign(
      signTexture([{ text: '枫林', size: 84 }, { text: '落叶路段 · 慢行', size: 30 }], { w: 384, h: 256, bg: '#f6e7c1', fg: '#b3402a', border: '#7a5236' }),
      { w: 2.6, h: 1.7 }
    );
    const s = 0.016 * L, d = -8.2;
    track.toWorld(s, d, terrain.heightAt(s, d), p);
    track.sample(s, f);
    sign.position.set(p.x, p.y, p.z);
    sign.rotation.y = f.psi - Math.PI / 2 + 0.25;
    group.add(sign);
    ctx.addCollider(p.x, p.z, 0.4);
  }

  // ---------- 动态效果 ----------
  const leaves = createLeaves(ctx, 440);
  group.add(leaves.mesh);
  const motes = createWeather(520, {
    box: [60, 22, 60], vel: [0.25, 0.12, 0.1], size: 0.07, sway: 1.1, color: 0xffe2a6, seed: 5, additive: true,
  });
  group.add(motes.points);

  const col = new THREE.Color();
  function update(dt, c) {
    leaves.update(dt, c);
    const wgt = c.weights[0];
    // 光柱明暗呼吸
    for (let i = 0; i < shafts.length; i++) {
      const sh = shafts[i];
      const k = sh.base * (0.55 + 0.45 * Math.sin(c.time * sh.speed + sh.ph)) * (0.35 + 0.65 * wgt);
      col.setRGB(1.0 * k * 0.1, 0.82 * k * 0.1, 0.5 * k * 0.1);
      shaftMesh.setColorAt(i, col);
      col.setRGB(1.0 * k * 0.16, 0.8 * k * 0.16, 0.45 * k * 0.16);
      poolMesh.setColorAt(i, col);
    }
    shaftMesh.instanceColor.needsUpdate = true;
    poolMesh.instanceColor.needsUpdate = true;
    // 光尘
    const op = wgt * 0.75;
    motes.points.visible = op > 0.01;
    motes.uniforms.uOpacity.value = op;
    motes.uniforms.uTime.value = c.time;
    motes.uniforms.uCenter.value.set(c.camera.position.x, c.camera.position.y + 4, c.camera.position.z);
  }
  return { update };
}
