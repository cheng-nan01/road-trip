// 车辆运动：街机风格的“自行车模型”，沿地形表面行驶。
import { clamp, damp, lerp, smoothstep, wrapAngle } from './util.js';
import { LAYOUT as LAY } from './track.js';
import { ROAD_HALF, VERGE_OUT } from './terrain.js';

const WHEELBASE = 2.56;
const TRACK_W = 1.68;
const WHEELS = [
  [1.28, 0.84], [1.28, -0.84], [-1.28, 0.84], [-1.28, -0.84], // 前左、前右、后左、后右（第二个分量：左为正）
];

export function createVehicle(track, terrain) {
  const { L } = track;
  const st = {
    x: 0, y: 0, z: 0, psi: 0, v: 0,
    steer: 0, steerAngle: 0, yawRate: 0, accel: 0,
    s: 0, d: 0, i: 0, u: 0,
    hop: 0, vy: 0, pitch: 0, roll: 0,
    braking: false, offroad: 0, shake: 0, scrape: 0,
  };
  const f = {};
  const p = { x: 0, y: 0, z: 0 };

  /** 把车放到道路坐标 (s, d) 处，车头顺着路的方向 */
  function place(s, d = 0) {
    s = ((s % L) + L) % L;
    track.sample(s, f);
    st.s = s; st.d = d; st.u = s / L; st.i = f.i;
    st.x = f.x + f.nx * d;
    st.z = f.z + f.nz * d;
    st.psi = f.psi;
    st.v = 0; st.steer = 0; st.steerAngle = 0; st.yawRate = 0; st.accel = 0;
    st.hop = 0; st.vy = 0; st.pitch = 0; st.roll = 0; st.shake = 0;
    st.y = terrain.surfaceAt(s, d);
  }

  /** 可行驶的横向范围：普通路段可以开下路肩，隧道/桥上有护栏，溪流一侧收紧 */
  function lateralLimit(u, d) {
    let lim = 14;
    const valley = smoothstep(0.18, 0.22, u) * (1 - smoothstep(0.38, 0.4, u));
    const desert = smoothstep(0.8, 0.82, u) * (1 - smoothstep(0.98, 1.0, u));
    lim = lerp(lim, 16.5, desert);
    if (d < 0) lim = lerp(lim, 10.5, valley);
    const deck = smoothstep(LAY.deckStart - 0.006, LAY.deckStart, u) * (1 - smoothstep(LAY.deckEnd, LAY.deckEnd + 0.006, u));
    lim = lerp(lim, 5.3, deck);
    const tube = smoothstep(LAY.tubeStart - 0.004, LAY.tubeStart, u) * (1 - smoothstep(LAY.tubeEnd, LAY.tubeEnd + 0.004, u));
    lim = lerp(lim, 5.6, tube);
    return lim;
  }

  /** 被落石等撞到：弹起并减速 */
  function bumpUp(strength) {
    st.vy = Math.max(st.vy, strength);
    st.v *= 0.62;
    st.shake = 1;
  }

  function update(dt, inp) {
    const v = st.v;
    const off = st.offroad;
    const maxF = 31 * (1 - 0.5 * off);
    let a = 0;
    st.braking = false;
    if (inp.throttle > 0) {
      if (v >= -0.5) a += inp.throttle * 9.5 * Math.max(0, 1 - Math.pow(Math.max(v, 0) / maxF, 1.6));
      else a += inp.throttle * 14;
    }
    if (inp.brake > 0) {
      if (v > 0.6) { a -= inp.brake * 21; st.braking = true; }
      else a -= inp.brake * 5.5 * Math.max(0, 1 - Math.abs(Math.min(v, 0)) / 8);
    }
    if (inp.handbrake) {
      a -= Math.sign(v) * Math.min(Math.abs(v) / dt, 14);
      st.braking = true;
    }
    a -= v * (0.12 + 0.9 * off);
    const coast = inp.throttle === 0 && inp.brake === 0;
    if (coast) a -= Math.sign(v) * Math.min(Math.abs(v) / dt, 0.9 + 2.5 * off);
    let nv = v + a * dt;
    if (coast && v * nv < 0) nv = 0;
    st.accel = (nv - v) / dt;
    st.v = nv;

    // 转向：速度越高可用转角越小
    st.steer = damp(st.steer, inp.steer, inp.steer === 0 ? 9 : 6, dt);
    const sp = Math.abs(st.v);
    const maxAng = lerp(0.5, 0.1, clamp(sp / 30, 0, 1));
    st.steerAngle = st.steer * maxAng;
    st.yawRate = (st.v / WHEELBASE) * Math.tan(st.steerAngle) * (1 - 0.35 * off) * (inp.handbrake ? 1.45 : 1);
    st.psi += st.yawRate * dt;
    st.x += Math.cos(st.psi) * st.v * dt;
    st.z -= Math.sin(st.psi) * st.v * dt;

    // 定位到道路坐标，并施加横向边界
    const loc = track.locate(st.x, st.z, st.i);
    let s = loc.s;
    if (s < 0) s += L;
    if (s >= L) s -= L;
    st.s = s; st.d = loc.d; st.i = loc.i; st.u = s / L;
    const lim = lateralLimit(st.u, st.d);
    st.scrape = 0;
    if (Math.abs(st.d) > lim) {
      const nd = Math.sign(st.d) * lim;
      track.toWorld(s, nd, 0, p);
      st.x = p.x; st.z = p.z; st.d = nd;
      track.sample(s, f);
      const diff = wrapAngle(f.psi - st.psi);
      const align = st.v >= 0 ? diff : wrapAngle(diff + Math.PI);
      st.psi += clamp(align, -1.2, 1.2) * Math.min(1, Math.abs(st.v) / 6) * 3.2 * dt;
      st.v *= 1 - Math.min(1, 1.6 * dt);
      st.scrape = Math.min(1, sp / 12);
    }
    st.offroad = damp(st.offroad, smoothstep(ROAD_HALF + 0.4, VERGE_OUT + 1.5, Math.abs(st.d)), 8, dt);

    // 贴地：四个车轮分别采样地面高度
    const c = Math.cos(st.psi), sn = Math.sin(st.psi);
    const h = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const fx = WHEELS[k][0], lz = WHEELS[k][1];
      h[k] = terrain.groundAt(st.x + c * fx - sn * lz, st.z - sn * fx - c * lz, st.i);
    }
    const ground = (h[0] + h[1] + h[2] + h[3]) / 4;
    const pitchT = Math.atan2((h[0] + h[1]) / 2 - (h[2] + h[3]) / 2, WHEELBASE);
    const rollT = Math.atan2((h[0] + h[2]) / 2 - (h[1] + h[3]) / 2, TRACK_W);
    st.pitch = damp(st.pitch, pitchT, 14, dt);
    st.roll = damp(st.roll, rollT, 14, dt);

    // 弹跳
    st.vy -= 26 * dt;
    st.hop += st.vy * dt;
    if (st.hop <= 0) {
      st.hop = 0;
      st.vy = st.vy < -5 ? -st.vy * 0.22 : 0;
    }
    const rumble = st.offroad * Math.abs(Math.sin(st.s * 0.9)) * 0.045 * Math.min(1, sp / 8);
    st.y = ground + st.hop + rumble;
    st.shake = Math.max(0, st.shake - dt * 2.2);
  }

  return { st, place, update, bumpUp, lateralLimit };
}
