// 红色小轿车：低多边形卡通造型 + 随场景变化的“皮肤”。
// 车身漆色、粗糙度、清漆、 bumper 与玻璃颜色按五个场景的权重连续混合；
// 各场景专属的装饰（枫叶、越野护杠、巡航条纹、雪板、沙漠行李）则按权重平滑缩放出现/消失。
import * as THREE from 'three';
import { paint, merge, flat, outlineGeometry, outlineMaterial, toonMaterial, canvasTexture, leafGeometry } from './materials.js';
import { damp, smoothstep, clamp } from './util.js';

export const SKINS = [
  { key: 'maple', label: '枫糖红', deco: '落叶点缀', color: 0xe3262e, rough: 0.28, coat: 1.0, trim: 0x3a3d44, glass: 0x24384d },
  { key: 'valley', label: '砖红', deco: '越野套件', color: 0xb23a2c, rough: 0.62, coat: 0.15, trim: 0x2f3136, glass: 0x26323c },
  { key: 'bridge', label: '亮红', deco: '巡航条纹', color: 0xf02e2e, rough: 0.22, coat: 1.0, trim: 0xd8dde3, glass: 0x1f3a56 },
  { key: 'snow', label: '樱桃红', deco: '雪地装备', color: 0xd4203c, rough: 0.5, coat: 0.4, trim: 0x4a4f58, glass: 0x9fc3dd },
  { key: 'desert', label: '橙红', deco: '沙漠穿越', color: 0xe5562e, rough: 0.7, coat: 0.08, trim: 0x6b5a48, glass: 0x3a3f44 },
];
for (const s of SKINS) {
  s.color = new THREE.Color(s.color);
  s.trim = new THREE.Color(s.trim);
  s.glass = new THREE.Color(s.glass);
}

function bodyGeometry() {
  const sh = new THREE.Shape();
  sh.moveTo(-2.06, 0.44);
  sh.lineTo(-1.78, 0.36);
  sh.absarc(-1.28, 0.36, 0.5, Math.PI, 0, true);
  sh.lineTo(0.78, 0.36);
  sh.absarc(1.28, 0.36, 0.5, Math.PI, 0, true);
  sh.lineTo(1.96, 0.36);
  sh.quadraticCurveTo(2.1, 0.37, 2.1, 0.52);
  sh.lineTo(2.09, 0.7);
  sh.quadraticCurveTo(2.04, 0.83, 1.72, 0.86);
  sh.lineTo(0.98, 0.94);
  sh.lineTo(-1.36, 0.94);
  sh.lineTo(-1.94, 0.88);
  sh.quadraticCurveTo(-2.08, 0.86, -2.08, 0.72);
  sh.lineTo(-2.08, 0.52);
  sh.quadraticCurveTo(-2.08, 0.44, -2.06, 0.44);
  const g = new THREE.ExtrudeGeometry(sh, {
    depth: 1.72, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 2, curveSegments: 10,
  });
  g.translate(0, 0, -0.86);
  return g;
}

function cabinGeometry() {
  const sh = new THREE.Shape();
  sh.moveTo(1.02, 0.93);
  sh.lineTo(0.42, 1.4);
  sh.lineTo(-0.74, 1.42);
  sh.lineTo(-1.38, 0.93);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 1.4, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 });
  g.translate(0, 0, -0.7);
  return g;
}

function roofGeometry() {
  const sh = new THREE.Shape();
  sh.moveTo(-0.8, 1.39);
  sh.lineTo(0.48, 1.37);
  sh.lineTo(0.42, 1.47);
  sh.lineTo(-0.74, 1.49);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 1.46, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
  g.translate(0, 0, -0.73);
  return g;
}

function wheelGeometry() {
  const tire = paint(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16), 0x2b2c31);
  tire.rotateX(Math.PI / 2);
  const hub = paint(new THREE.CylinderGeometry(0.2, 0.2, 0.275, 10), 0xd5dae0);
  hub.rotateX(Math.PI / 2);
  const cap = paint(new THREE.CylinderGeometry(0.075, 0.075, 0.29, 8), 0xf2f2f2);
  cap.rotateX(Math.PI / 2);
  const parts = [tire, hub, cap];
  for (let i = 0; i < 5; i++) {
    const b = paint(new THREE.BoxGeometry(0.17, 0.05, 0.285), 0x7c838c);
    b.translate(0.11, 0, 0);
    b.rotateZ((i * Math.PI * 2) / 5);
    parts.push(b);
  }
  return flat(merge(parts));
}

export function createCar() {
  const root = new THREE.Group();
  root.rotation.order = 'YZX';
  const body = new THREE.Group();
  root.add(body);

  const paintMat = new THREE.MeshPhysicalMaterial({ color: 0xe3262e, roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x24384d, roughness: 0.15, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  const trimMat = toonMaterial({ color: 0x3a3d44 });
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x2b2523 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff2c2 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xc23a26 });
  const metalMat = toonMaterial({ color: 0x5b6068 });
  const whiteMat = toonMaterial({ color: 0xf4f4f0 });
  const partMat = toonMaterial({ vertexColors: true });

  const add = (geo, mat, parent = body, outline = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    parent.add(m);
    if (outline > 0) m.add(new THREE.Mesh(outlineGeometry(geo, outline), outlineMaterial));
    return m;
  };
  const box = (w, h, d, x, y, z, mat, parent = body) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // ---------- 车身 ----------
  add(bodyGeometry(), paintMat, body, 0.045);
  add(cabinGeometry(), glassMat, body, 0.035);
  add(roofGeometry(), paintMat, body, 0.03);
  // A / B / C 柱
  for (const sz of [-1, 1]) {
    const a = box(0.8, 0.075, 0.075, 0.72, 1.165, sz * 0.725, paintMat);
    a.rotation.z = Math.atan2(-0.47, 0.6);
    const c = box(0.84, 0.075, 0.075, -1.06, 1.175, sz * 0.725, paintMat);
    c.rotation.z = Math.atan2(0.49, 0.64);
    box(0.085, 0.5, 0.075, -0.2, 1.17, sz * 0.725, paintMat);
    // 后视镜、门把手、门缝
    box(0.13, 0.1, 0.17, 0.88, 1.02, sz * 0.99, paintMat);
    box(0.16, 0.035, 0.03, -0.32, 0.88, sz * 0.935, metalMat);
    box(0.018, 0.46, 0.012, 0.66, 0.7, sz * 0.934, darkMat);
    box(0.018, 0.46, 0.012, -0.78, 0.7, sz * 0.934, darkMat);
    // 轮拱内的深色衬板
    for (const wx of [1.28, -1.28]) box(0.96, 0.46, 0.26, wx, 0.6, sz * 0.6, darkMat);
  }
  // 前后保险杠、进气格栅、车牌
  box(0.22, 0.17, 1.86, 2.09, 0.42, 0, trimMat);
  box(0.22, 0.17, 1.86, -2.07, 0.42, 0, trimMat);
  box(0.05, 0.13, 0.82, 2.145, 0.62, 0, darkMat);
  box(0.03, 0.11, 0.4, 2.205, 0.42, 0, whiteMat);
  box(0.03, 0.11, 0.4, -2.185, 0.42, 0, whiteMat);
  // 车灯
  for (const sz of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), headMat);
    hl.scale.set(0.3, 0.72, 1.15);
    hl.position.set(2.135, 0.69, sz * 0.6);
    body.add(hl);
    box(0.06, 0.15, 0.4, -2.125, 0.75, sz * 0.56, tailMat);
  }
  // 天线
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.84, 5), metalMat);
  antenna.position.set(-1.56, 1.36, 0.6);
  antenna.rotation.z = 0.15;
  body.add(antenna);
  const topper = new THREE.Group();
  topper.position.set(-1.63, 1.78, 0.6);
  body.add(topper);

  // 车内照明（仅在隧道里点亮）
  const lamp = new THREE.PointLight(0xffd9a0, 0, 34, 1.6);
  lamp.position.set(1.3, 2.4, 0);
  root.add(lamp);

  // 车底的柔和投影
  const blobTex = canvasTexture(128, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.9)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, h / w);
    ctx.translate(-w / 2, -h / 2);
    ctx.fillRect(0, -h, w, h * 3);
    ctx.restore();
  });
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 3.0),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.04;
  blob.renderOrder = 1;
  root.add(blob);

  // ---------- 车轮 ----------
  const wheelGeo = wheelGeometry();
  const wheels = [];
  for (const [x, z, front] of [[1.28, -0.84, 1], [1.28, 0.84, 1], [-1.28, -0.84, 0], [-1.28, 0.84, 0]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.36, z);
    const mesh = new THREE.Mesh(wheelGeo, partMat);
    mesh.castShadow = true;
    pivot.add(mesh);
    root.add(pivot);
    wheels.push({ pivot, mesh, front });
  }

  // ---------- 场景装饰 ----------
  const kits = [];
  const leafGeo = leafGeometry();

  // 1) 枫林：车身上落着枫叶，天线上顶着一片
  {
    const kit = new THREE.Group();
    const cols = [0xd9412b, 0xe8642c, 0xf2a23a, 0xc9302a, 0xe98a2a, 0xd9412b];
    [[1.5, 0.965, 0.35, 0.5], [1.12, 0.995, -0.45, 2.1], [0.1, 1.525, 0.2, 1.0], [-0.5, 1.525, -0.3, 4.0], [-1.62, 0.995, 0.3, 3.0], [1.78, 0.945, -0.12, 5.2]]
      .forEach(([x, y, z, r], i) => {
        const m = new THREE.Mesh(leafGeo, toonMaterial({ color: cols[i], side: THREE.DoubleSide }));
        m.position.set(x, y, z);
        m.rotation.set(-Math.PI / 2, 0, r);
        m.scale.setScalar(0.3);
        kit.add(m);
      });
    const top = new THREE.Mesh(leafGeo, toonMaterial({ color: 0xe8642c, side: THREE.DoubleSide }));
    top.scale.setScalar(0.36);
    top.rotation.set(0, 0.5, 0.2);
    top.position.y = 0.12;
    topper.add(top);
    kit.userData.topper = top;
    body.add(kit);
    kits.push(kit);
  }

  // 2) 山谷：越野护杠 + 车顶探照灯 + 挡泥板
  {
    const kit = new THREE.Group();
    const tube = (r, len, x, y, z, alongZ) => {
      const g = new THREE.CylinderGeometry(r, r, len, 6);
      if (alongZ) g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, metalMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      kit.add(m);
    };
    tube(0.04, 0.64, 2.27, 0.68, 0.42, false);
    tube(0.04, 0.64, 2.27, 0.68, -0.42, false);
    tube(0.04, 1.36, 2.27, 0.98, 0, true);
    tube(0.035, 1.36, 2.27, 0.68, 0, true);
    tube(0.035, 1.2, 2.24, 0.46, 0, true);
    box(0.14, 0.06, 0.06, 2.19, 0.46, 0.42, metalMat, kit);
    box(0.14, 0.06, 0.06, 2.19, 0.46, -0.42, metalMat, kit);
    // 车顶灯架
    box(0.06, 0.06, 1.34, 0.26, 1.57, 0, metalMat, kit);
    for (const z of [-0.48, -0.16, 0.16, 0.48]) {
      const g = new THREE.CylinderGeometry(0.115, 0.115, 0.12, 10);
      g.rotateZ(Math.PI / 2);
      const m = new THREE.Mesh(g, metalMat);
      m.position.set(0.28, 1.7, z);
      m.castShadow = true;
      kit.add(m);
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.095, 10), new THREE.MeshBasicMaterial({ color: 0xffe27a }));
      face.rotation.y = Math.PI / 2;
      face.position.set(0.345, 1.7, z);
      kit.add(face);
    }
    // 挡泥板
    const flapMat = toonMaterial({ color: 0x4a3028 });
    for (const sz of [-1, 1]) {
      box(0.04, 0.28, 0.3, 0.76, 0.3, sz * 0.84, flapMat, kit);
      box(0.04, 0.28, 0.3, -1.8, 0.3, sz * 0.84, flapMat, kit);
    }
    body.add(kit);
    kits.push(kit);
  }

  // 3) 桥：白色双条纹 + 天线小旗
  let pennant;
  {
    const kit = new THREE.Group();
    for (const z of [-0.19, 0.19]) {
      const h = box(0.76, 0.016, 0.15, 1.36, 0.972, z, whiteMat, kit);
      h.rotation.z = -0.108;
      const r = box(1.16, 0.016, 0.15, -0.16, 1.512, z, whiteMat, kit);
      r.rotation.z = 0.017;
      const t = box(0.52, 0.016, 0.15, -1.65, 0.982, z, whiteMat, kit);
      t.rotation.z = 0.103;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.09, 0, 0, -0.09, 0, 0.42, 0, 0], 3));
    g.computeVertexNormals();
    pennant = new THREE.Mesh(g, toonMaterial({ color: 0x2bb3a3, side: THREE.DoubleSide }));
    pennant.position.set(0, 0.06, 0);
    topper.add(pennant);
    kit.userData.topper = pennant;
    body.add(kit);
    kits.push(kit);
  }

  // 4) 雪山：车顶积雪 + 滑雪板
  {
    const kit = new THREE.Group();
    const snowMat = toonMaterial({ color: 0xf6f9fc });
    const cap = (x, y, z, sx, sy, sz) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), snowMat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.castShadow = true;
      kit.add(m);
    };
    cap(-0.16, 1.5, 0, 0.66, 0.075, 0.7);
    cap(1.36, 0.975, 0, 0.44, 0.06, 0.74);
    cap(-1.66, 0.99, 0, 0.3, 0.055, 0.7);
    box(0.05, 0.05, 1.3, -0.5, 1.62, 0, metalMat, kit);
    box(0.05, 0.05, 1.3, 0.16, 1.62, 0, metalMat, kit);
    const skiCols = [0x2bb3a3, 0xf2b632];
    for (const sz of [-1, 1]) {
      box(1.95, 0.03, 0.11, -0.2, 1.665, sz * 0.34, toonMaterial({ color: skiCols[sz > 0 ? 1 : 0] }), kit);
      box(0.2, 0.06, 0.09, -0.2, 1.71, sz * 0.34, metalMat, kit);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 5), metalMat);
      pole.rotation.z = Math.PI / 2;
      pole.position.set(-0.2, 1.7, sz * 0.14);
      kit.add(pole);
    }
    body.add(kit);
    kits.push(kit);
  }

  // 5) 沙漠：车顶行李架 + 备胎 + 安全旗
  let flag;
  {
    const kit = new THREE.Group();
    for (const z of [-0.6, 0.6]) box(1.34, 0.05, 0.05, -0.2, 1.57, z, metalMat, kit);
    for (const x of [-0.86, 0.46]) box(0.05, 0.05, 1.25, x, 1.57, 0, metalMat, kit);
    // 卷起的毯子（条纹）
    const roll = new THREE.CylinderGeometry(0.17, 0.17, 0.92, 10, 6);
    roll.rotateX(Math.PI / 2);
    {
      const pos = roll.attributes.position;
      const col = new Float32Array(pos.count * 3);
      const a = new THREE.Color(0x2a9d8f), b = new THREE.Color(0xf1e9d2);
      for (let i = 0; i < pos.count; i++) {
        const c = Math.floor((pos.getZ(i) + 0.46) / 0.155) % 2 === 0 ? a : b;
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      roll.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    const rollMesh = new THREE.Mesh(roll, partMat);
    rollMesh.position.set(-0.62, 1.77, 0);
    rollMesh.castShadow = true;
    kit.add(rollMesh);
    box(0.3, 0.36, 0.2, 0.18, 1.78, 0.32, toonMaterial({ color: 0x6b7a3a }), kit);
    box(0.42, 0.26, 0.38, 0.16, 1.73, -0.28, toonMaterial({ color: 0xb08a5a }), kit);
    const spare = new THREE.Mesh(wheelGeo, partMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(-1.62, 1.115, 0);
    spare.castShadow = true;
    kit.add(spare);
    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 5), metalMat);
    whip.position.set(-1.86, 1.7, -0.62);
    kit.add(whip);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.12, 0, 0, -0.12, 0, 0.5, 0, 0], 3));
    g.computeVertexNormals();
    flag = new THREE.Mesh(g, toonMaterial({ color: 0xff8a1f, side: THREE.DoubleSide }));
    flag.position.set(-1.86, 2.33, -0.62);
    kit.add(flag);
    body.add(kit);
    kits.push(kit);
  }

  // 车身下部的尘土 / 泥点覆盖层
  const dustTex = canvasTexture(256, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 90; i++) {
      const y = h * (0.15 + rnd() * 0.8);
      ctx.globalAlpha = 0.25 + rnd() * 0.6;
      ctx.beginPath();
      ctx.arc(rnd() * w, y, 1 + rnd() * 3.5 * (y / h), 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const dustMat = new THREE.MeshBasicMaterial({ map: dustTex, color: 0xe6c48a, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const mudMat = new THREE.MeshBasicMaterial({ map: dustTex, color: 0x6b5138, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const addDust = (mat, w, h, x, y, z, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.renderOrder = 2;
    body.add(m);
  };
  for (const mat of [dustMat, mudMat]) {
    addDust(mat, 4.05, 0.5, 0, 0.6, 0.938, 0);
    addDust(mat, 4.05, 0.5, 0, 0.6, -0.938, Math.PI);
    addDust(mat, 1.76, 0.5, -2.152, 0.6, 0, -Math.PI / 2);
    addDust(mat, 1.76, 0.5, 2.172, 0.6, 0, Math.PI / 2);
  }

  // ---------- 运行时更新 ----------
  const kitScale = [0, 0, 0, 0, 0];
  let spin = 0, bodyRoll = 0, bodyPitch = 0;
  const col = new THREE.Color();

  /**
   * @param w        五个场景的权重
   * @param tunnel   隧道内程度 0..1
   * @param v        车速 m/s（带符号）
   * @param steer    前轮转角（弧度，左正）
   * @param yawRate  横摆角速度
   * @param accel    纵向加速度
   * @param braking  是否刹车
   * @param hop      离地高度
   */
  function update(dt, time, w, tunnel, v, steer, yawRate, accel, braking, hop) {
    spin -= (v * dt) / 0.36;
    for (const wh of wheels) {
      wh.mesh.rotation.z = spin;
      if (wh.front) wh.pivot.rotation.y = steer;
    }
    bodyRoll = damp(bodyRoll, clamp(yawRate * v * 0.011, -0.085, 0.085), 8, dt);
    bodyPitch = damp(bodyPitch, clamp(accel * 0.0045, -0.05, 0.05), 6, dt);
    body.rotation.x = bodyRoll;
    body.rotation.z = bodyPitch;
    body.position.y = Math.sin(time * 31) * 0.0035 * (0.3 + Math.min(1, Math.abs(v) / 12));
    blob.position.y = 0.04 - hop;
    blob.material.opacity = 0.4 * (1 - Math.min(1, hop / 1.5));

    // 漆面 / 饰条 / 玻璃：按权重混合
    const dim = 1 - 0.6 * tunnel;
    paintMat.color.setRGB(0, 0, 0);
    trimMat.color.setRGB(0, 0, 0);
    glassMat.color.setRGB(0, 0, 0);
    let rough = 0, coat = 0;
    for (let b = 0; b < 5; b++) {
      const s = SKINS[b];
      paintMat.color.r += s.color.r * w[b]; paintMat.color.g += s.color.g * w[b]; paintMat.color.b += s.color.b * w[b];
      trimMat.color.r += s.trim.r * w[b]; trimMat.color.g += s.trim.g * w[b]; trimMat.color.b += s.trim.b * w[b];
      glassMat.color.r += s.glass.r * w[b]; glassMat.color.g += s.glass.g * w[b]; glassMat.color.b += s.glass.b * w[b];
      rough += s.rough * w[b];
      coat += s.coat * w[b];
    }
    paintMat.color.multiplyScalar(dim);
    trimMat.color.multiplyScalar(dim);
    glassMat.color.multiplyScalar(dim);
    paintMat.roughness = rough;
    paintMat.clearcoat = coat;

    // 装饰：按权重平滑缩放
    for (let b = 0; b < 5; b++) {
      const target = smoothstep(0.42, 0.58, w[b]);
      kitScale[b] = damp(kitScale[b], target, 7, dt);
      const k = kits[b], s = kitScale[b];
      k.visible = s > 0.02;
      k.scale.setScalar(Math.max(0.001, s));
      if (k.userData.topper) k.userData.topper.visible = k.visible;
    }
    if (kits[0].userData.topper) kits[0].userData.topper.rotation.z = 0.2 + Math.sin(time * 4.3) * 0.25;
    pennant.rotation.y = Math.sin(time * 7) * 0.35 + Math.sin(time * 3.1) * 0.2;
    flag.rotation.y = Math.sin(time * 6.3) * 0.4 + Math.sin(time * 2.7) * 0.25;

    dustMat.opacity = 0.75 * w[4];
    mudMat.opacity = 0.55 * w[1];

    // 灯光
    lamp.intensity = tunnel * 46;
    headMat.color.setRGB(1, 0.95 - 0.12 * tunnel, 0.76 - 0.2 * tunnel);
    col.setRGB(0.76, 0.2, 0.13);
    if (braking) col.setRGB(1, 0.32, 0.2);
    tailMat.color.copy(col).multiplyScalar(dim * 0.9 + 0.1);
  }


  return { root, body, update, paintMat };
}
