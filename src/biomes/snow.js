// 雪山：积雪的松林、漫天飘雪、雪人、垭口木屋（炊烟）、缆车、雪堆与路边雪杆。
import * as THREE from 'three';
import { instanced, vcol, swayMaterial, swayDepth, pineGeo, moundGeo, snowmanGeo, cabinGeo, snowPoleGeo, fenceGeo, signTexture, makeSign, glowSprite } from '../props.js';
import { toonMaterial } from '../materials.js';
import { mulberry32 } from '../util.js';
import { createWeather } from '../effects.js';
import { LAYOUT as LAY } from '../track.js';

export function setupSnow(ctx) {
  const { track, terrain, scene } = ctx;
  const { L } = track;
  const group = new THREE.Group();
  group.name = 'snow';
  scene.add(group);
  const rnd = mulberry32(404);
  const p = { x: 0, y: 0, z: 0 };
  const f = {};

  // ---------- 雪松 ----------
  {
    const items = [];
    for (let i = 0; i < 440; i++) {
      const s = (0.6 + rnd() * 0.21) * L;
      const side = rnd() < 0.5 ? 1 : -1;
      const d = side > 0 ? 9.5 + Math.pow(rnd(), 1.3) * 115 : -(9.5 + Math.pow(rnd(), 1.3) * 170);
      const y = terrain.heightAt(s, d) - 0.3;
      const sc = 1.1 + rnd() * 1.4;
      track.toWorld(s, d, y, p);
      items.push({ x: p.x, y, z: p.z, ry: rnd() * 6.28, s: [sc, sc * (0.9 + rnd() * 0.35), sc] });
      if (Math.abs(d) < 17) ctx.addCollider(p.x, p.z, 0.5 * sc);
    }
    const sway = swayMaterial(toonMaterial({ vertexColors: true }), 0.012);
    group.add(instanced(pineGeo(true), sway, items, { depthMat: swayDepth(0.012), name: 'snowPines' }));
  }

  // ---------- 路边雪堆与雪杆 ----------
  {
    const mounds = [], poles = [];
    for (let i = 0; i < 90; i++) {
      const s = (0.605 + rnd() * 0.2) * L;
      const d = (rnd() < 0.5 ? 1 : -1) * (6.7 + rnd() * 6);
      const sc = 0.8 + rnd() * 1.1;
      track.toWorld(s, d, terrain.heightAt(s, d) - 0.05, p);
      mounds.push({ x: p.x, y: p.y, z: p.z, ry: rnd() * 6.28, s: [sc, sc * (0.7 + rnd() * 0.6), sc] });
    }
    for (let s = 0.612 * L; s < 0.8 * L; s += 20) {
      for (const sd of [1, -1]) {
        track.toWorld(s, sd * 5.3, track.elevOf(s / L) - 0.35, p);
        poles.push({ x: p.x, y: p.y, z: p.z });
      }
    }
    group.add(instanced(moundGeo(), vcol, mounds, { cast: false, receive: true }));
    group.add(instanced(snowPoleGeo(), vcol, poles, { cast: false }));
  }

  // ---------- 雪人 ----------
  {
    const items = [];
    for (const [u, d, sc] of [[0.632, 9.2, 1.15], [0.698, -9.6, 1.3], [0.748, 8.8, 1.0], [0.776, -9.4, 1.2]]) {
      const s = u * L;
      const y = terrain.heightAt(s, d) - 0.1;
      track.toWorld(s, d, y, p);
      track.sample(s, f);
      const sd = Math.sign(d);
      items.push({ x: p.x, y, z: p.z, ry: Math.atan2(sd * f.nz, -sd * f.nx), s: sc });
      ctx.addCollider(p.x, p.z, 0.7 * sc);
    }
    group.add(instanced(snowmanGeo(), vcol, items));
  }

  // ---------- 垭口木屋 ----------
  const chimney = { x: 0, y: 0, z: 0 };
  {
    const s = (LAY.summit + 0.004) * L, d = -17;
    const y = terrain.heightAt(s, d) - 0.3;
    track.toWorld(s, d, y, p);
    track.sample(s, f);
    const cabin = new THREE.Group();
    cabin.position.set(p.x, y, p.z);
    cabin.rotation.y = Math.atan2(f.nx, f.nz);
    const body = new THREE.Mesh(cabinGeo(), vcol);
    body.castShadow = true;
    cabin.add(body);
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
    for (const x of [-2.1, 2.1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.9, 0.1), winMat);
      w.position.set(x, 1.9, 2.78);
      cabin.add(w);
      const g = glowSprite(0xffc060, 3.4, 0.45);
      g.position.set(x, 1.9, 3.1);
      cabin.add(g);
    }
    group.add(cabin);
    cabin.updateMatrixWorld(true);
    const c = new THREE.Vector3(1.9, 6.4, 1.0).applyMatrix4(cabin.matrixWorld);
    chimney.x = c.x; chimney.y = c.y; chimney.z = c.z;
    ctx.addCollider(p.x, p.z, 4.2);
  }

  // ---------- 缆车 ----------
  const gondolas = [];
  {
    const stops = [];
    const pts = [[0.739, -24, 5.5], [0.724, -62, 10], [0.711, -104, 11], [0.7, -150, 7]];
    for (const [u, d, h] of pts) {
      const s = u * L;
      const y = terrain.heightAt(s, d);
      track.toWorld(s, d, y + h, p);
      stops.push(new THREE.Vector3(p.x, p.y, p.z));
      if (h > 8) {
        // 支架
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, h + 1.5, 6), toonMaterial({ color: 0x6b7480 }));
        pole.position.set(p.x, y + (h + 1.5) / 2 - 0.5, p.z);
        pole.castShadow = true;
        group.add(pole);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, 0.25), toonMaterial({ color: 0x6b7480 }));
        bar.position.set(p.x, p.y + 0.15, p.z);
        bar.rotation.y = Math.atan2(stops[stops.length - 1].x - stops[0].x, stops[stops.length - 1].z - stops[0].z) + Math.PI / 2;
        group.add(bar);
      }
    }
    const curve = new THREE.CatmullRomCurve3(stops, false, 'catmullrom', 0.08);
    const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.07, 5), toonMaterial({ color: 0x3a3d44 }));
    group.add(cable);
    const len = curve.getLength();
    const cols = [0xe3262e, 0xf2b632];
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.9, 1.5), toonMaterial({ color: cols[i] }));
      box.position.y = -2.4;
      box.castShadow = true;
      g.add(box);
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.7, 1.54), toonMaterial({ color: 0x2b3a4a }));
      win.position.y = -2.0;
      g.add(win);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 5), toonMaterial({ color: 0x3a3d44 }));
      arm.position.y = -0.75;
      g.add(arm);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 1.7), toonMaterial({ color: 0xf4f8fc }));
      roof.position.y = -1.4;
      g.add(roof);
      g.rotation.y = Math.atan2(stops[3].x - stops[0].x, stops[3].z - stops[0].z);
      group.add(g);
      gondolas.push({ g, off: i * 0.5 });
    }
    ctx.addSystem({
      update(dt, c) {
        for (const gd of gondolas) {
          // 往返运行
          const ph = (c.time * 0.045 + gd.off) % 1;
          const t = ph < 0.5 ? ph * 2 : 2 - ph * 2;
          const tt = t * t * (3 - 2 * t);
          curve.getPointAt(tt * (len > 0 ? 1 : 0), gd.g.position);
          gd.g.rotation.z = Math.sin(c.time * 1.3 + gd.off * 6) * 0.04;
        }
      },
    });
  }

  // ---------- 垭口观景护栏、告示牌 ----------
  {
    const items = [];
    for (let s = 0.722 * L; s < 0.757 * L; s += 3) {
      const d = 7.4;
      track.toWorld(s, d, terrain.heightAt(s, d) - 0.05, p);
      track.sample(s, f);
      items.push({ x: p.x, y: p.y, z: p.z, ry: f.psi });
    }
    group.add(instanced(fenceGeo(), vcol, items));
    const sign = makeSign(
      signTexture([{ text: '雪山', size: 84 }, { text: '路面结冰 · 慢行', size: 30 }], { w: 384, h: 256, bg: '#e8f1fa', fg: '#2f5d8a', border: '#2f5d8a' }),
      { w: 2.6, h: 1.7 }
    );
    const s = 0.613 * L, d = 8.6;
    track.toWorld(s, d, terrain.heightAt(s, d), p);
    track.sample(s, f);
    sign.position.set(p.x, p.y, p.z);
    sign.rotation.y = f.psi - Math.PI / 2 - 0.2;
    group.add(sign);
    ctx.addCollider(p.x, p.z, 0.4);
  }

  // ---------- 飘雪 ----------
  const snow = createWeather(7500, { box: [110, 56, 110], vel: [2.4, -4.4, 1.0], size: 0.17, sway: 0.55, color: 0xffffff, seed: 9 });
  group.add(snow.points);
  ctx.pointUniforms.push(snow.uniforms);

  let smokeAcc = 0;
  function update(dt, c) {
    const w = c.weights[3];
    const op = Math.min(1, w * 1.25) * 0.92;
    snow.points.visible = op > 0.01;
    snow.uniforms.uOpacity.value = op;
    snow.uniforms.uTime.value = c.time;
    const cam = c.camera.position;
    snow.uniforms.uCenter.value.set(
      cam.x + Math.cos(c.st.psi) * 22,
      cam.y + 9,
      cam.z - Math.sin(c.st.psi) * 22
    );
    // 炊烟
    smokeAcc += dt;
    if (smokeAcc > 0.22 && Math.abs(c.st.s - (LAY.summit + 0.004) * L) < 260) {
      smokeAcc = 0;
      c.puffs.emit(chimney.x, chimney.y, chimney.z, 0.5 + Math.random() * 0.4, 1.5 + Math.random() * 0.6, 0.2, 0.7, 3.4, 3.2, 0xe9edf2, 0.5);
    }
  }
  return { update };
}
