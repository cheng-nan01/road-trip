// 入口：渲染器、主循环、镜头、HUD 接线。
import * as THREE from 'three';
import { buildTrack, biomeWeights, dominantBiome, LAYOUT as LAY } from './track.js';
import { createTerrain } from './terrain.js';
import { createEnvironment } from './sky.js';
import { createCar } from './car.js';
import { createVehicle } from './vehicle.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { setupBiomes } from './biomes.js';
import { createAudio } from './audio.js';
import { damp, clamp, smoothstep, wrapAngle } from './util.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.5, 9000);
scene.add(camera);

// 初始位置：枫林
const START_U = 0.03;
const GOTO_U = [0.03, 0.235, 0.445, 0.64, 0.84];

function boot() {
  const t0 = performance.now();
  const track = buildTrack();
  const terrain = createTerrain(track);
  scene.add(terrain.group);
  const env = createEnvironment(scene);
  const car = createCar();
  scene.add(car.root);
  const vehicle = createVehicle(track, terrain);
  vehicle.place(START_U * track.L, 0);
  const hud = createHud(track);
  const input = createInput(window);
  input.bindTouch(document);

  const weights = [1, 0, 0, 0, 0];
  const ctx = {
    THREE, scene, track, terrain, env, car, vehicle, camera, renderer, weights,
    time: 0, dt: 0, tunnel: 0, st: vehicle.st,
    colliders: [],          // 静态障碍 { x, z, r }
    addCollider(x, z, r) { this.colliders.push({ x, z, r }); },
    onRockHit: null,        // 落石模块挂接：车辆被落石撞击时回调
    pointUniforms: [],      // 粒子着色器里表示“像素 / 米”的 uScale
  };
  ctx.hud = hud;
  ctx.audio = createAudio();
  const systems = [];
  ctx.addSystem = (sys) => { systems.push(sys); return sys; };
  setupBiomes(ctx);
  ctx.addSystem(ctx.audio);

  // ---------- 镜头 ----------
  const MODES = [
    { name: '追尾视角', a: -9.5, b: 4.2, c: 6, d: 1.3, fov: 58 },
    { name: '远景视角', a: -19, b: 9.5, c: 9, d: 1.6, fov: 52 },
    { name: '车头视角', a: 0.3, b: 1.66, c: 30, d: 1.2, fov: 68 },
  ];
  const rig = { mode: 0, a: MODES[0].a, b: MODES[0].b, c: MODES[0].c, d: MODES[0].d, psi: vehicle.st.psi, yaw: 0, pitch: 0, zoom: 1, dragging: false, lastDrag: -10, cy: 0 };
  const f = {};
  canvas.addEventListener('pointerdown', (e) => {
    rig.dragging = true;
    canvas.classList.add('drag');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!rig.dragging) return;
    rig.yaw = wrapAngle(rig.yaw - e.movementX * 0.005);
    rig.pitch = clamp(rig.pitch + e.movementY * 0.004, -0.45, 0.9);
    rig.lastDrag = ctx.time;
  });
  const endDrag = () => { rig.dragging = false; rig.lastDrag = ctx.time; canvas.classList.remove('drag'); };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    rig.zoom = clamp(rig.zoom * (e.deltaY > 0 ? 1.08 : 0.92), 0.6, 2.0);
    e.preventDefault();
  }, { passive: false });

  function snapCamera() {
    rig.psi = vehicle.st.psi;
    rig.yaw = 0;
    rig.pitch = 0;
  }

  function updateCamera(dt) {
    const st = vehicle.st;
    rig.psi += wrapAngle(st.psi - rig.psi) * (1 - Math.exp(-5.5 * dt));
    if (!rig.dragging && ctx.time - rig.lastDrag > 1.4) {
      rig.yaw = damp(rig.yaw, 0, 3, dt);
      rig.pitch = damp(rig.pitch, 0, 3, dt);
    }
    const m = MODES[rig.mode];
    const sf = clamp(Math.abs(st.v) / 30, 0, 1);
    const chase = m.a < -2;
    const zoom = chase ? rig.zoom : 1;
    rig.a = damp(rig.a, m.a * (chase ? zoom : 1) - (chase ? 1.8 * sf : 0), 5, dt);
    rig.b = damp(rig.b, m.b * (chase ? 0.6 + 0.4 * zoom : 1), 5, dt);
    rig.c = damp(rig.c, m.c, 5, dt);
    rig.d = damp(rig.d, m.d, 5, dt);

    // 隧道里收窄环顾角度，避免镜头穿出洞壁
    const yaw = rig.psi + rig.yaw * (1 - 0.75 * ctx.tunnel);
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    let cx = st.x + fx * rig.a, cz = st.z + fz * rig.a;
    let cy = st.y + rig.b + rig.pitch * 6 * (chase ? 1 : 0.2);
    if (ctx.tunnel > 0) {
      const loc = track.locate(cx, cz, st.i);
      const lim = 4.4;
      if (Math.abs(loc.d) > lim) {
        const nd = Math.sign(loc.d) * lim;
        const px = cx + track.NX[loc.i] * (nd - loc.d), pz = cz + track.NZ[loc.i] * (nd - loc.d);
        cx += (px - cx) * ctx.tunnel;
        cz += (pz - cz) * ctx.tunnel;
      }
      const top = 5.4;
      if (cy - st.y > top) cy = st.y + top + (cy - st.y - top) * (1 - ctx.tunnel);
    }
    const g = terrain.groundAt(cx, cz, st.i) + (ctx.tunnel > 0.5 ? 0.6 : 1.1);
    if (cy < g) cy = g;
    rig.cy = Math.abs(rig.cy - cy) > 6 ? cy : damp(rig.cy, cy, 12, dt);
    camera.position.set(cx, rig.cy, cz);
    if (st.shake > 0) {
      const k = st.shake * 0.22;
      camera.position.x += (Math.random() - 0.5) * k;
      camera.position.y += (Math.random() - 0.5) * k;
      camera.position.z += (Math.random() - 0.5) * k;
    }
    const lx = st.x + fx * rig.c, lz = st.z + fz * rig.c, ly = st.y + rig.d;
    camera.lookAt(lx, ly, lz);
    const fov = damp(camera.fov, m.fov + 7 * sf, 4, dt);
    if (Math.abs(fov - camera.fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  // ---------- 静态障碍碰撞 ----------
  const CELL = 24;
  const grid = new Map();
  const cellKey = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  function buildColliders() {
    grid.clear();
    for (const c of ctx.colliders) {
      const k = cellKey(c.x, c.z);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(c);
    }
  }
  function collide() {
    const st = vehicle.st;
    const cx = Math.floor(st.x / CELL), cz = Math.floor(st.z / CELL);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = grid.get((cx + i) + ',' + (cz + j));
        if (!list) continue;
        for (const c of list) {
          const dx = st.x - c.x, dz = st.z - c.z;
          const dist = Math.hypot(dx, dz), min = c.r + 1.15;
          if (dist < min && dist > 1e-4) {
            const push = min - dist;
            st.x += (dx / dist) * push;
            st.z += (dz / dist) * push;
            const vn = (dx / dist) * Math.cos(st.psi) - (dz / dist) * Math.sin(st.psi);
            if (Math.abs(st.v) > 2) st.shake = Math.max(st.shake, Math.min(1, Math.abs(st.v) / 14));
            st.v *= vn * st.v < 0 ? 0.45 : 0.9;
          }
        }
      }
    }
  }

  // ---------- 状态 ----------
  let paused = false, autopilot = false, time = 0;
  const focus = new THREE.Vector3();
  const inp = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  function tunnelFactor(u) {
    return smoothstep(LAY.tubeStart - 0.001, LAY.tubeStart + 0.003, u) * (1 - smoothstep(LAY.tubeEnd - 0.003, LAY.tubeEnd + 0.001, u));
  }

  function autopilotInput() {
    const st = vehicle.st;
    track.sample(st.s + 10 + st.v * 0.55, f);
    const want = Math.atan2(-(f.z - st.z), f.x - st.x);
    inp.steer = clamp(wrapAngle(want - st.psi) * 2.4, -1, 1);
    inp.throttle = st.v < 19 ? 1 : 0;
    inp.brake = 0;
    inp.handbrake = false;
  }

  function step(dt) {
    time += dt;
    ctx.time = time;
    ctx.dt = dt;
    const st = vehicle.st;
    const user = input.read();
    if (autopilot && user.throttle === 0 && user.brake === 0 && user.steer === 0) autopilotInput();
    else Object.assign(inp, user);
    vehicle.update(dt, inp);
    collide();

    biomeWeights(st.u, weights);
    ctx.tunnel = tunnelFactor(st.u);
    car.root.position.set(st.x, st.y, st.z);
    car.root.rotation.set(st.roll, st.psi, st.pitch);
    car.update(dt, time, weights, ctx.tunnel, st.v, st.steerAngle, st.yawRate, st.accel, st.braking, st.hop);

    focus.set(st.x + Math.cos(st.psi) * 24, st.y, st.z - Math.sin(st.psi) * 24);
    env.update(weights, focus, camera, time, dt);

    for (const sys of systems) sys.update(dt, ctx);

    updateCamera(dt);
    const pxPerUnit = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    for (const u of ctx.pointUniforms) u.uScale.value = pxPerUnit;

    const b = dominantBiome(st.u);
    hud.setBiome(b, true);
    hud.update(st, weights, dt);
  }

  // ---------- 事件 ----------
  let travelTimer = 0;
  function travel(b) {
    if (travelTimer) return;
    hud.fade(true);
    travelTimer = setTimeout(() => {
      vehicle.place(GOTO_U[b] * track.L, 0);
      snapCamera();
      hud.fade(false);
      travelTimer = 0;
    }, 300);
  }
  function setPaused(p) {
    paused = p;
    hud.setPaused(p);
  }
  input.on('camera', () => {
    rig.mode = (rig.mode + 1) % MODES.length;
    hud.toast('📷 ' + MODES[rig.mode].name);
  });
  input.on('reset', () => {
    vehicle.place(vehicle.st.s, 0);
    snapCamera();
    hud.toast('↩ 已回到路中央');
  });
  input.on('pause', () => setPaused(!paused));
  input.on('autopilot', () => {
    autopilot = !autopilot;
    hud.toast(autopilot ? '🛣️ 自动巡航已开启 · 按 T 关闭' : '🛣️ 自动巡航已关闭', 2.6);
  });
  input.on('help', () => hud.toggleHelp());
  input.on('mute', () => { if (ctx.audio) hud.toast(ctx.audio.toggleMute() ? '🔇 已静音' : '🔊 已开启声音'); });
  input.on('horn', () => { if (ctx.audio) ctx.audio.horn(); });
  input.on('fullscreen', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  });
  for (let b = 0; b < 5; b++) input.on('goto' + b, () => travel(b));
  input.on('any', () => { hud.hideHelpLater(14); if (ctx.audio) ctx.audio.unlock(); });

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  buildColliders();
  ctx.buildColliders = buildColliders;
  ctx.travel = travel;
  const setAutopilot = (v) => { autopilot = v; };
  ctx.setAutopilot = setAutopilot;

  // 首帧
  step(0.016);
  renderer.render(scene, camera);
  hud.setBiome(dominantBiome(vehicle.st.u), false);
  hud.hideHelpLater(16);
  hud.loaded();
  console.log(`[boot] world ready in ${(performance.now() - t0).toFixed(0)} ms, L=${track.L.toFixed(0)} m`);

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (!paused) step(dt);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  // 调试 / 自动化测试用
  window.__game = {
    ctx, track, terrain, env, car, vehicle, camera, renderer, scene, rig, step, travel, setPaused, setAutopilot,
    jump(u, d = 0) { vehicle.place(u * track.L, d); snapCamera(); },
  };
}

function showError(e) {
  const box = document.createElement('pre');
  box.id = 'err';
  box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:99;margin:0;padding:12px;background:rgba(120,20,20,.92);color:#fff;font:12px/1.5 monospace;white-space:pre-wrap;border-radius:10px';
  box.textContent = '启动失败：' + (e && e.stack ? e.stack : e);
  document.body.appendChild(box);
  console.error(e);
}
requestAnimationFrame(() => setTimeout(() => {
  try {
    boot();
    document.documentElement.dataset.boot = 'ok';
  } catch (e) {
    document.documentElement.dataset.boot = 'failed';
    showError(e);
  }
}, 30));
