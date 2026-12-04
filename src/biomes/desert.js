// 沙漠：仙人掌、棕榈环绕的绿洲（池塘、芦苇、帐篷、小木栈桥）、滚动的风滚草、
// 盘旋的秃鹫、漫天风沙、远处的金字塔，以及横跨公路的天然石拱门。
import * as THREE from 'three';
import { instanced, vcol, cactusGeo, palmGeo, reedGeo, rockGeo, signTexture, makeSign, createBirds, pyramidGeo } from '../props.js';
import { toonMaterial, jitter, paintGradientY, flat } from '../materials.js';
import { mulberry32 } from '../util.js';
import { createWeather } from '../effects.js';
import { LAYOUT as LAY } from '../track.js';

export function setupDesert(ctx) {
  const { track, terrain, scene } = ctx;
  const { L } = track;
  const group = new THREE.Group();
  group.name = 'desert';
  scene.add(group);
  const rnd = mulberry32(505);
  const p = { x: 0, y: 0, z: 0 };
  const f = {};
  const oasis = terrain.oasis;
  const nearOasis = (x, z, r) => Math.hypot(x - oasis.x, z - oasis.z) < r;
  const groundY = (x, z) => terrain.groundAt(x, z, -1);

  // ---------- 仙人掌 ----------
  {
    const a = [], b = [];
    for (let i = 0; i < 300; i++) {
      const s = (0.803 + rnd() * 0.192) * L;
      const d = (rnd() < 0.5 ? 1 : -1) * (9 + Math.pow(rnd(), 1.5) * 135);
      track.toWorld(s, d, 0, p);
      if (nearOasis(p.x, p.z, 48)) continue;
      if (Math.abs(s - LAY.archU * L) < 14 && Math.abs(d) < 16) continue;
      const y = terrain.heightAt(s, d) - 0.1;
      const sc = 0.8 + rnd() * 1.1;
      const it = { x: p.x, y, z: p.z, ry: rnd() * 6.28, s: [sc, sc * (0.85 + rnd() * 0.4), sc] };
      (rnd() < 0.6 ? a : b).push(it);
      if (Math.abs(d) < 17) ctx.addCollider(p.x, p.z, 0.5 * sc);
    }
    group.add(instanced(cactusGeo(0), vcol, a, { name: 'cactusA' }));
    group.add(instanced(cactusGeo(1), vcol, b, { name: 'cactusB' }));
  }

  // ---------- 绿洲：棕榈、芦苇、岩石、帐篷、木栈桥 ----------
  {
    const palms = [], reeds = [], rocks = [];
    for (let i = 0; i < 17; i++) {
      const ang = (i / 17) * Math.PI * 2 + rnd() * 0.3;
      const r = 25 + rnd() * 17;
      const x = oasis.x + Math.cos(ang) * r, z = oasis.z + Math.sin(ang) * r;
      const sc = 0.9 + rnd() * 0.6;
      palms.push({ x, y: groundY(x, z) - 0.15, z, ry: rnd() * 6.28, s: [sc, sc, sc] });
      ctx.addCollider(x, z, 0.45);
    }
    for (let i = 0; i < 46; i++) {
      const ang = rnd() * Math.PI * 2;
      const r = 19.5 + rnd() * 5;
      const x = oasis.x + Math.cos(ang) * r, z = oasis.z + Math.sin(ang) * r;
      const sc = 0.9 + rnd() * 0.8;
      reeds.push({ x, y: groundY(x, z) - 0.1, z, ry: rnd() * 6.28, s: [sc, sc, sc] });
    }
    for (let i = 0; i < 12; i++) {
      const ang = rnd() * Math.PI * 2;
      const r = 22 + rnd() * 20;
      const x = oasis.x + Math.cos(ang) * r, z = oasis.z + Math.sin(ang) * r;
      const sc = 0.5 + rnd() * 1.0;
      rocks.push({ x, y: groundY(x, z) - 0.25 * sc, z, ry: rnd() * 6.28, s: [sc * 1.2, sc, sc] });
    }
    group.add(instanced(palmGeo(), vcol, palms, { name: 'palms' }));
    group.add(instanced(reedGeo(), vcol, reeds, { cast: false }));
    group.add(instanced(rockGeo(11, 1, 0x9a6a48, 0xd9a070), vcol, rocks));

    // 帐篷
    const tx = oasis.x + 34, tz = oasis.z + 26;
    const ty = groundY(tx, tz);
    const tent = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(3.0, 3.4, 7), toonMaterial({ color: 0xf3e6c8 }));
    cone.position.y = 1.7;
    cone.castShadow = true;
    tent.add(cone);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 2.1, 0.5, 7, 1, true), toonMaterial({ color: 0xe94f3a, side: THREE.DoubleSide }));
    band.position.y = 1.45;
    tent.add(band);
    const door = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.9, 3), toonMaterial({ color: 0x5a3a28 }));
    door.position.set(2.25, 0.95, 0);
    door.rotation.z = -0.5;
    tent.add(door);
    tent.position.set(tx, ty, tz);
    tent.rotation.y = Math.atan2(oasis.x - tx, oasis.z - tz) - Math.PI / 2;
    group.add(tent);
    ctx.addCollider(tx, tz, 2.6);

    // 小木栈桥
    const wy = ctx.oasisWaterY + 0.35;
    const pier = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.18, 1.7), toonMaterial({ color: 0x9a7448 }));
    deck.castShadow = true;
    pier.add(deck);
    for (const x of [-3.2, 0, 3.2]) {
      for (const z of [-0.7, 0.7]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 5), toonMaterial({ color: 0x7a5a3c }));
        post.position.set(x, -1.1, z);
        pier.add(post);
      }
    }
    pier.position.set(oasis.x, wy, oasis.z);
    pier.rotation.y = Math.atan2(track.X[Math.floor(LAY.oasisU * track.n)] - oasis.x, track.Z[Math.floor(LAY.oasisU * track.n)] - oasis.z) - Math.PI / 2;
    group.add(pier);
  }

  // ---------- 散落的红岩 ----------
  {
    const rocks = [];
    for (let i = 0; i < 80; i++) {
      const s = (0.805 + rnd() * 0.19) * L;
      const d = (rnd() < 0.5 ? 1 : -1) * (9 + Math.pow(rnd(), 1.4) * 120);
      track.toWorld(s, d, 0, p);
      if (nearOasis(p.x, p.z, 44)) continue;
      const sc = 0.5 + rnd() * 1.6;
      const y = terrain.heightAt(s, d) - 0.3 * sc;
      rocks.push({ x: p.x, y, z: p.z, ry: rnd() * 6.28, s: [sc * (0.8 + rnd() * 0.6), sc * (0.7 + rnd() * 0.6), sc * (0.8 + rnd() * 0.6)] });
      if (Math.abs(d) < 17) ctx.addCollider(p.x, p.z, 0.85 * sc);
    }
    group.add(instanced(rockGeo(13, 1, 0x9a5a3c, 0xd9966a), vcol, rocks));
  }

  // ---------- 金字塔 ----------
  {
    const s = 0.905 * L, d = -178;
    const y = terrain.heightAt(s, d) - 1.5;
    track.toWorld(s, d, y, p);
    track.sample(s, f);
    const m = new THREE.Mesh(pyramidGeo(), vcol);
    m.position.set(p.x, y, p.z);
    m.rotation.y = Math.atan2(f.nx, f.nz);
    m.castShadow = true;
    group.add(m);
    const small = new THREE.Mesh(pyramidGeo(), vcol);
    small.scale.setScalar(0.5);
    track.toWorld(0.925 * L, -215, terrain.heightAt(0.925 * L, -215) - 1, p);
    small.position.set(p.x, p.y, p.z);
    small.rotation.y = m.rotation.y + 0.4;
    group.add(small);
  }

  // ---------- 天然石拱门 ----------
  {
    const s = LAY.archU * L;
    track.sample(s, f);
    const geo = new THREE.TorusGeometry(10.6, 2.5, 7, 16, Math.PI);
    jitter(geo, 0.38, 4);
    paintGradientY(geo, 0x9c5234, 0xdc8f5c, 0, 12.5);
    const arch = new THREE.Mesh(flat(geo), vcol);
    arch.position.set(f.x, f.y - 1.4, f.z);
    arch.rotation.y = f.psi + Math.PI / 2;
    arch.castShadow = true;
    arch.receiveShadow = true;
    group.add(arch);
    for (const sd of [1, -1]) {
      track.toWorld(s, sd * 10.6, 0, p);
      ctx.addCollider(p.x, p.z, 2.7);
    }
  }

  // ---------- 告示牌 ----------
  {
    const sign = makeSign(
      signTexture([{ text: '沙漠', size: 84 }, { text: '风沙路段 · 前方绿洲', size: 28 }], { w: 384, h: 256, bg: '#f6d98a', fg: '#8a4a22', border: '#8a4a22' }),
      { w: 2.6, h: 1.7 }
    );
    const s = 0.815 * L, d = -8.6;
    track.toWorld(s, d, terrain.heightAt(s, d), p);
    track.sample(s, f);
    sign.position.set(p.x, p.y, p.z);
    sign.rotation.y = f.psi - Math.PI / 2 + 0.2;
    group.add(sign);
    ctx.addCollider(p.x, p.z, 0.4);
  }

  // ---------- 风滚草 ----------
  const tumbles = [];
  {
    const geo = jitter(new THREE.IcosahedronGeometry(0.6, 1), 0.12, 8);
    const g = flat(geo);
    const mat = toonMaterial({ color: 0xa9854f });
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(g, mat);
      m.rotation.order = 'YXZ';
      m.castShadow = true;
      group.add(m);
      tumbles.push({ m, s: (0.81 + rnd() * 0.18) * L, off: rnd() * 150, speed: 3 + rnd() * 3, ph: rnd() * 6 });
    }
  }

  // ---------- 秃鹫 ----------
  {
    track.toWorld(0.87 * L, -30, 0, p);
    const birds = createBirds(3, {
      bodyHex: 0x4a3a30, wingHex: 0x5a463a, span: 1.5, scale: 1.5, radius: [26, 60], speed: 0.36, flap: 3.6, bob: 4,
      centers: [{ x: p.x, y: track.elevOf(0.87) + 48, z: p.z }],
    });
    group.add(birds.group);
    ctx.addSystem({ update(dt, c) { birds.update(c.time); } });
  }

  // ---------- 风沙 ----------
  const sand = createWeather(3600, { box: [80, 24, 80], vel: [10, -0.3, 3.5], size: 0.085, sway: 0.25, color: 0xf2d9a0, seed: 13 });
  group.add(sand.points);
  ctx.pointUniforms.push(sand.uniforms);

  function update(dt, c) {
    const t = c.time;
    for (const tb of tumbles) {
      const d = 72 - ((t * tb.speed + tb.off) % 150);
      track.sample(tb.s, f);
      const y = terrain.surfaceAt(tb.s, d) + 0.6 + Math.abs(Math.sin(t * 2.6 + tb.ph)) * 0.55;
      tb.m.position.set(f.x + f.nx * d, y, f.z + f.nz * d);
      tb.m.rotation.y = f.psi;
      tb.m.rotation.x = t * 3.2 + tb.ph;
    }
    const op = c.weights[4] * 0.5;
    sand.points.visible = op > 0.01;
    sand.uniforms.uOpacity.value = op;
    sand.uniforms.uTime.value = t;
    const cam = c.camera.position;
    sand.uniforms.uCenter.value.set(cam.x + Math.cos(c.st.psi) * 18, cam.y + 4, cam.z - Math.sin(c.st.psi) * 18);
  }
  return { update };
}
