// 山谷：两侧崖壁上的松树与巨石、可穿越的山洞（隧道）、从崖壁滚落的落石、盘旋的鹰。
import * as THREE from 'three';
import { instanced, vcol, pineGeo, bushGeo, rockGeo, signTexture, makeSign, createBirds, glowSprite, mushroomGeo } from '../props.js';
import { toonMaterial, paintGradientY } from '../materials.js';
import { mulberry32, noise2 } from '../util.js';
import { LAYOUT as LAY } from '../track.js';

function outline(a, wallH, rise, floorY) {
  const M = 12;
  const pts = [[a, floorY], [a, wallH]];
  for (let k = 1; k < M; k++) {
    const t = (k * Math.PI) / M;
    pts.push([a * Math.cos(t), wallH + rise * Math.sin(t)]);
  }
  pts.push([-a, wallH], [-a, floorY]);
  return pts;
}

function archShape(a, wallH, rise, floorY) {
  const M = 14;
  const sh = new THREE.Shape();
  sh.moveTo(a, floorY);
  sh.lineTo(a, wallH);
  for (let k = 1; k < M; k++) {
    const t = (k * Math.PI) / M;
    sh.lineTo(a * Math.cos(t), wallH + rise * Math.sin(t));
  }
  sh.lineTo(-a, wallH);
  sh.lineTo(-a, floorY);
  sh.closePath();
  return sh;
}

export function setupValley(ctx) {
  const { track, terrain, scene } = ctx;
  const { L } = track;
  const group = new THREE.Group();
  group.name = 'valley';
  scene.add(group);
  const rnd = mulberry32(202);
  const p = { x: 0, y: 0, z: 0 };
  const f = {};

  // ---------- 山洞 ----------
  const s0 = LAY.tubeStart * L, s1 = LAY.tubeEnd * L;
  const lanterns = [];
  {
    let side = 1;
    for (let s = s0 + 9; s < s1 - 8; s += 13) {
      lanterns.push({ s, d: side * 6.5, y: 3.5 });
      side = -side;
    }
  }
  {
    const inner = outline(7.0, 4.2, 3.6, -0.35);
    const outer = outline(8.3, 4.2, 4.9, -1.6);
    const N = inner.length;
    const R = Math.round((s1 - s0) / 2) + 1;
    const posI = [], colI = [], posO = [], idxI = [], idxO = [];
    for (let i = 0; i < R; i++) {
      const s = s0 + ((s1 - s0) * i) / (R - 1);
      track.sample(s, f);
      const depth = Math.min(1, Math.min(s - s0, s1 - s) / 16); // 0 = 洞口，1 = 洞内
      for (let j = 0; j < N; j++) {
        const d = inner[j][0], y = inner[j][1];
        posI.push(f.x + f.nx * d, f.y + y, f.z + f.nz * d);
        // 烘焙光照：洞内整体偏暗，洞口有天光，灯笼附近有暖色辉光
        const n = noise2(s * 0.33 + j * 1.7, j * 0.9);
        const k = (0.5 + 0.5 * n) * (0.3 + 0.7 * (1 - depth) * (1 - depth));
        let r = 0.2 * k, g = 0.17 * k, b = 0.16 * k;
        const day = (1 - depth) * (1 - depth) * 0.06;
        r += day; g += day * 1.1; b += day * 1.3;
        for (const lt of lanterns) {
          const ds = s - lt.s, dd = d - lt.d, dy = y - lt.y;
          const gl = Math.exp(-(ds * ds + dd * dd + dy * dy) / (2 * 5.2 * 5.2));
          r += 1.0 * gl * 0.62; g += 0.6 * gl * 0.62; b += 0.26 * gl * 0.62;
        }
        colI.push(r, g, b);
        posO.push(f.x + f.nx * outer[j][0], f.y + outer[j][1], f.z + f.nz * outer[j][0]);
      }
      if (i < R - 1) {
        for (let j = 0; j < N; j++) {
          const j1 = (j + 1) % N;
          const a = i * N + j, b = i * N + j1, c = (i + 1) * N + j, e = (i + 1) * N + j1;
          idxI.push(a, c, b, c, e, b);
          idxO.push(a, b, c, c, b, e);
        }
      }
    }
    const gi = new THREE.BufferGeometry();
    gi.setAttribute('position', new THREE.Float32BufferAttribute(posI, 3));
    gi.setAttribute('color', new THREE.Float32BufferAttribute(colI, 3));
    gi.setIndex(idxI);
    const innerMesh = new THREE.Mesh(gi, new THREE.MeshBasicMaterial({ vertexColors: true }));
    innerMesh.name = 'caveInner';
    group.add(innerMesh);

    const go = new THREE.BufferGeometry();
    go.setAttribute('position', new THREE.Float32BufferAttribute(posO, 3));
    go.setIndex(idxO);
    go.computeVertexNormals();
    const outerMesh = new THREE.Mesh(go, toonMaterial({ color: 0x9c9080 }));
    outerMesh.castShadow = true;
    outerMesh.name = 'caveOuter';
    group.add(outerMesh);

    // 洞口石拱
    const shape = archShape(9.4, 4.2, 6.0, -1.8);
    shape.holes.push(archShape(7.0, 4.2, 3.6, -0.35));
    const band = new THREE.ExtrudeGeometry(shape, { depth: 1.5, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.14, bevelSegments: 1, curveSegments: 10 });
    band.translate(0, 0, -0.75);
    paintGradientY(band, 0x8f8474, 0xc9beaa, -1, 9);
    const bandMat = toonMaterial({ vertexColors: true });
    for (const [s, dir] of [[s0, -1], [s1, 1]]) {
      track.sample(s, f);
      const m = new THREE.Mesh(band, bandMat);
      m.position.set(f.x, f.y, f.z);
      m.rotation.y = f.psi + Math.PI / 2;
      m.translateZ(dir * 0.5);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }

    // 灯笼
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
    const frameMat = toonMaterial({ color: 0x4a3a2c });
    for (const lt of lanterns) {
      track.toWorld(lt.s, lt.d, 0, p);
      const y = track.elevOf(lt.s / L) + lt.y;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.3), lampMat);
      lamp.position.set(p.x, y, p.z);
      group.add(lamp);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.42), frameMat);
      cap.position.set(p.x, y + 0.26, p.z);
      group.add(cap);
      const g = glowSprite(0xffb85a, 3.2, 0.75);
      g.position.set(p.x, y, p.z);
      group.add(g);
    }

    // 发光蘑菇
    const mg = mushroomGeo();
    const caps = [], stems = [];
    for (let i = 0; i < 26; i++) {
      const s = s0 + 10 + rnd() * (s1 - s0 - 20);
      const sd = rnd() < 0.5 ? 1 : -1;
      const d = sd * (6.35 + rnd() * 0.35);
      const k = 2 + Math.floor(rnd() * 3);
      for (let j = 0; j < k; j++) {
        track.toWorld(s + (rnd() - 0.5) * 1.2, d - sd * rnd() * 0.3, 0, p);
        const y = track.elevOf(s / L) - 0.1 + rnd() * 0.05;
        const sc = 0.8 + rnd() * 1.3;
        caps.push({ x: p.x, y, z: p.z, s: [sc, sc, sc], ry: rnd() * 6 });
        stems.push({ x: p.x, y, z: p.z, s: [sc, sc, sc], ry: rnd() * 6 });
      }
      if (i % 2 === 0) {
        track.toWorld(s, d - sd * 0.1, 0, p);
        const g = glowSprite(0x5ff0e0, 1.9, 0.5);
        g.position.set(p.x, track.elevOf(s / L) + 0.3, p.z);
        group.add(g);
      }
    }
    group.add(instanced(mg.cap, new THREE.MeshBasicMaterial({ color: 0x7ff5e6 }), caps, { cast: false }));
    group.add(instanced(mg.stem, vcol, stems, { cast: false }));
  }

  // ---------- 松树、巨石、灌木 ----------
  {
    const pines = [], rocks = [], bushes = [];
    const pineGeoG = pineGeo(false);
    for (let i = 0; i < 300; i++) {
      const s = (0.203 + rnd() * 0.2) * L;
      if (s > LAY.ridgeStart * L - 6 && s < LAY.ridgeEnd * L + 6 && rnd() < 0.5) continue;
      const side = rnd() < 0.5 ? 1 : -1;
      const d = side * (29 + rnd() * 78);
      const y = terrain.heightAt(s, d) - 0.3;
      const sc = 0.9 + rnd() * 1.0;
      track.toWorld(s, d, y, p);
      pines.push({ x: p.x, y, z: p.z, ry: rnd() * 6.28, s: [sc, sc * (0.9 + rnd() * 0.4), sc] });
    }
    for (let i = 0; i < 46; i++) {
      const s = (0.205 + rnd() * 0.19) * L;
      const side = rnd() < 0.55 ? 1 : -1;
      // 右侧是溪流，巨石放在溪流外侧或左岸
      const d = side > 0 ? 8.5 + rnd() * 14 : rnd() < 0.5 ? -(8 + rnd() * 3) : -(26 + rnd() * 16);
      const sc = 0.6 + rnd() * 1.5;
      const y = terrain.heightAt(s, d) - 0.3 * sc;
      track.toWorld(s, d, y, p);
      rocks.push({ x: p.x, y, z: p.z, ry: rnd() * 6.28, s: [sc * (0.8 + rnd() * 0.5), sc * (0.7 + rnd() * 0.5), sc * (0.8 + rnd() * 0.5)] });
      if (Math.abs(d) < 16) ctx.addCollider(p.x, p.z, 0.85 * sc);
    }
    const bushCols = [0x5f8f45, 0x7fa64f, 0x6b9a4a].map((c) => new THREE.Color(c));
    for (let i = 0; i < 60; i++) {
      const s = (0.205 + rnd() * 0.19) * L;
      const side = rnd() < 0.5 ? 1 : -1;
      const d = side > 0 ? 8 + rnd() * 16 : -(25 + rnd() * 10);
      const y = terrain.heightAt(s, d) - 0.1;
      track.toWorld(s, d, y, p);
      const sc = 0.7 + rnd() * 0.9;
      bushes.push({ x: p.x, y, z: p.z, ry: rnd() * 6.28, s: [sc, sc, sc], color: bushCols[Math.floor(rnd() * 3)] });
    }
    group.add(instanced(pineGeoG, vcol, pines, { name: 'valleyPines' }));
    group.add(instanced(rockGeo(5, 1, 0x6f675e, 0xaea493), vcol, rocks));
    group.add(instanced(bushGeo(), vcol, bushes));
  }

  // ---------- 告示牌 ----------
  {
    const warn = makeSign(signTexture([{ text: '注意落石', size: 60 }, { text: '⚠', size: 70 }], { w: 320, h: 256, bg: '#f4c542', fg: '#2d2a32', border: '#2d2a32' }), { w: 2.4, h: 1.9, post: 1.8 });
    const s = 0.262 * L, d = 8.6;
    track.toWorld(s, d, terrain.heightAt(s, d), p);
    track.sample(s, f);
    warn.position.set(p.x, p.y, p.z);
    warn.rotation.y = f.psi - Math.PI / 2 - 0.2;
    group.add(warn);
    ctx.addCollider(p.x, p.z, 0.4);

    const cave = makeSign(signTexture([{ text: '山洞', size: 96 }, { text: '请开灯 · 慢行', size: 30 }], { w: 320, h: 256, bg: '#3b4a5a', fg: '#fff3c4', border: '#fff3c4' }), { w: 2.4, h: 1.9, post: 1.8 });
    const s2 = (LAY.tubeStart - 0.004) * L, d2 = -8.4;
    track.toWorld(s2, d2, terrain.heightAt(s2, d2), p);
    track.sample(s2, f);
    cave.position.set(p.x, p.y, p.z);
    cave.rotation.y = f.psi - Math.PI / 2 + 0.2;
    group.add(cave);
    ctx.addCollider(p.x, p.z, 0.4);
  }

  // ---------- 鹰 ----------
  {
    track.toWorld(0.27 * L, 40, 0, p);
    const birds = createBirds(2, {
      bodyHex: 0x6b4a32, wingHex: 0x7d5a3e, span: 1.5, scale: 1.5, radius: [22, 46], speed: 0.42, flap: 4.2, bob: 3,
      centers: [{ x: p.x, y: terrain.heightAt(0.27 * L, 0) + 62, z: p.z }],
    });
    group.add(birds.group);
    ctx.addSystem({ update(dt, c) { birds.update(c.time); } });
  }

  // ---------- 落石 ----------
  const MAXR = 16;
  const rockMesh = new THREE.InstancedMesh(rockGeo(9, 0, 0x6b635a, 0xa89e8f), vcol, MAXR);
  rockMesh.castShadow = true;
  rockMesh.frustumCulled = false;
  rockMesh.name = 'fallingRocks';
  group.add(rockMesh);
  const rocks = [];
  for (let i = 0; i < MAXR; i++) rocks.push({ on: false, s: 0, d: 0, y: 0, vy: 0, vd: 0, vs: 0, r: 1, rx: 0, ry: 0, rz: 0, sx: 0, sy: 0, sz: 0, rest: 0, scale: 1, side: 1, stop: 0, fric: 1.7, cool: 0 });
  const dObj = new THREE.Object3D();
  let spawnAcc = 0;
  const inValley = (u) => (u > 0.212 && u < 0.283) || (u > 0.343 && u < 0.4);

  function spawn(c) {
    const r = rocks.find((k) => !k.on);
    if (!r) return;
    for (let tries = 0; tries < 8; tries++) {
      const s = c.st.s + 28 + Math.random() * 170;
      const u = (s / L) % 1;
      if (!inValley(u)) continue;
      r.side = Math.random() < 0.5 ? 1 : -1;
      r.s = s;
      r.d = r.side * (62 + Math.random() * 34);
      r.r = 0.5 + Math.random() * 0.45;
      r.y = terrain.heightAt(r.s, r.d) + r.r + 0.5;
      r.vy = 0;
      r.vd = -r.side * 2;
      r.vs = (Math.random() - 0.5) * 3;
      r.rx = Math.random() * 6; r.ry = Math.random() * 6; r.rz = Math.random() * 6;
      const sp = 2.5 + Math.random() * 4;
      r.sx = (Math.random() - 0.5) * sp; r.sy = (Math.random() - 0.5) * sp; r.sz = (Math.random() - 0.5) * sp;
      // 多数落石停在路边；约三成会滚到路面上，其中少数正好停在路中间
      r.fric = Math.random() < 0.25 ? 0.5 : 1.7;
      r.stop = Math.random() < 0.2 ? 1.2 : 5.5 + Math.random() * 7;
      r.cool = 0;
      r.rest = 0;
      r.scale = 1;
      r.cool = 0;
      r.on = true;
      return;
    }
  }

  function updateRocks(dt, c) {
    const st = c.st;
    if (c.weights[1] > 0.12) {
      spawnAcc += dt;
      if (spawnAcc > 0.7) { spawnAcc = 0; spawn(c); }
    }
    for (let i = 0; i < MAXR; i++) {
      const r = rocks[i];
      if (!r.on) {
        dObj.position.set(0, -999, 0);
        dObj.scale.setScalar(0.001);
        dObj.updateMatrix();
        rockMesh.setMatrixAt(i, dObj.matrix);
        continue;
      }
      const moving = Math.abs(r.vd) > 0.25 || Math.abs(r.vy) > 0.6;
      if (moving) {
        r.vd -= r.side * 10 * dt;
        r.vd = Math.max(-17, Math.min(17, r.vd));
        r.d += r.vd * dt;
        r.s += r.vs * dt;
        r.vy -= 24 * dt;
        r.y += r.vy * dt;
        r.rx += r.sx * dt; r.ry += r.sy * dt; r.rz += r.sz * dt;
        const g = terrain.surfaceAt(r.s, r.d) + r.r * 0.62;
        if (r.y < g) {
          r.y = g;
          if (r.vy < -3.5) {
            const imp = Math.min(1, -r.vy / 14);
            r.vy = -r.vy * 0.4;
            track.toWorld(r.s, r.d, r.y - r.r * 0.5, p);
            for (let k = 0; k < 3; k++) {
              c.puffs.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3, 1.0, 3.6, 0.9 + Math.random() * 0.5, 0xb9a98f, 0.55 * imp + 0.2);
            }
            if (c.audio && Math.abs(r.s - st.s) < 90) c.audio.thud(imp);
          } else r.vy = 0;
          const flat = Math.abs(r.d) < 26 ? r.fric : 0.7;
          r.vd *= Math.max(0, 1 - flat * dt);
          r.vs *= Math.max(0, 1 - flat * dt);
          r.sx *= 0.9; r.sy *= 0.9; r.sz *= 0.9;
        }
        // 滚过道路后在对岸停住
        if (r.side * r.d < -r.stop) { r.d = -r.side * r.stop; r.vd = 0; }
        if (r.side * r.d <= r.stop + 0.01 && Math.abs(r.vd) < 0.25 && r.vy === 0) r.vd = 0;
      } else {
        r.rest += dt;
        if (r.rest > 5) {
          r.scale -= dt * 1.4;
          if (r.scale <= 0) { r.on = false; continue; }
        }
      }
      track.toWorld(r.s, r.d, r.y, p);
      // 与车辆碰撞（每次撞击后有冷却，避免连续多次）
      if (r.cool > 0) r.cool -= dt;
      if ((moving || r.rest < 0.3) && r.cool <= 0) {
        const dx = p.x - st.x, dz = p.z - st.z, dy = r.y - (st.y + 0.6);
        const dist = Math.hypot(dx, dz);
        if (dist < r.r + 1.25 && Math.abs(dy) < 1.8) {
          c.vehicle.bumpUp(4.5 + Math.min(4, Math.abs(r.vd) * 0.35));
          r.vd = r.side * 7; // 把石头弹回路边
          r.vy = 4;
          r.cool = 1.6;
          if (c.audio) c.audio.thud(1);
          if (c.hud) c.hud.toast('💥 被落石砸中了！');
        }
      }
      dObj.position.set(p.x, p.y, p.z);
      dObj.rotation.set(r.rx, r.ry, r.rz);
      dObj.scale.setScalar(r.r * Math.max(0.001, r.scale));
      dObj.updateMatrix();
      rockMesh.setMatrixAt(i, dObj.matrix);
    }
    rockMesh.instanceMatrix.needsUpdate = true;
  }

  function update(dt, c) {
    updateRocks(dt, c);
  }
  return { update };
}
