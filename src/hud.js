// HUD：场景卡片、车速、小地图、提示条等 DOM 界面。
import { BIOMES, BIOME_LABELS, BIOME_LABELS_EN, BIOME_ICONS, dominantBiome } from './track.js';
import { SKINS } from './car.js';

const $ = (id) => document.getElementById(id);
const BIOME_COLORS = ['#e8642c', '#6f9a4b', '#2bb3a3', '#8fb8dc', '#e8c37a'];

export function createHud(track) {
  const el = {
    card: $('scene-card'), icon: $('scene-icon'), name: $('scene-name'), sub: $('scene-sub'),
    speed: $('speed'), skinDot: $('skin-dot'), skinName: $('skin-name'), skinDeco: $('skin-deco'),
    banner: $('banner'), bannerBig: $('banner-big'), bannerSmall: $('banner-small'),
    toast: $('toast'), help: $('help'), fade: $('fade'), pause: $('pause'), loading: $('loading'),
    map: $('minimap'),
  };
  let current = -1;
  let toastTimer = 0;
  let helpTimer = 0;

  // ---------- 小地图（静态底图 + 车辆标记） ----------
  const mctx = el.map.getContext('2d');
  const bg = document.createElement('canvas');
  bg.width = el.map.width;
  bg.height = el.map.height;
  let toMapX = () => 0, toMapY = () => 0;
  {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < track.n; i++) {
      minX = Math.min(minX, track.X[i]); maxX = Math.max(maxX, track.X[i]);
      minZ = Math.min(minZ, track.Z[i]); maxZ = Math.max(maxZ, track.Z[i]);
    }
    const pad = 30;
    const scale = Math.min((bg.width - pad * 2) / (maxX - minX), (bg.height - pad * 2) / (maxZ - minZ));
    const ox = (bg.width - (maxX - minX) * scale) / 2 - minX * scale;
    const oz = (bg.height - (maxZ - minZ) * scale) / 2 - minZ * scale;
    toMapX = (x) => x * scale + ox;
    toMapY = (z) => z * scale + oz;
    const c = bg.getContext('2d');
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const path = (w, style) => {
      c.beginPath();
      for (let i = 0; i <= track.n; i += 2) {
        const k = i % track.n;
        const x = toMapX(track.X[k]), y = toMapY(track.Z[k]);
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
      c.lineWidth = w;
      c.strokeStyle = style;
      c.stroke();
    };
    path(22, 'rgba(45,42,50,0.85)');
    // 分场景着色
    for (let i = 0; i < track.n; i += 3) {
      const k = (i + 3) % track.n;
      const b = dominantBiome((i + 1.5) / track.n);
      c.beginPath();
      c.moveTo(toMapX(track.X[i]), toMapY(track.Z[i]));
      c.lineTo(toMapX(track.X[k]), toMapY(track.Z[k]));
      c.lineWidth = 14;
      c.strokeStyle = BIOME_COLORS[b];
      c.stroke();
    }
    // 场景图标
    c.font = '24px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let b = 0; b < 5; b++) {
      const k = Math.round(((b + 0.5) / 5) * track.n) % track.n;
      const dx = track.X[k], dz = track.Z[k];
      const len = Math.hypot(dx, dz) || 1;
      const x = toMapX(dx + (dx / len) * 62), y = toMapY(dz + (dz / len) * 62);
      c.fillStyle = 'rgba(255,255,255,0.92)';
      c.beginPath();
      c.arc(x, y, 19, 0, Math.PI * 2);
      c.fill();
      c.fillText(BIOME_ICONS[BIOMES[b]], x, y + 1);
    }
  }
  function drawMap(x, z, psi) {
    mctx.clearRect(0, 0, el.map.width, el.map.height);
    mctx.drawImage(bg, 0, 0);
    const mx = toMapX(x), my = toMapY(z);
    const fx = Math.cos(psi), fy = -Math.sin(psi);
    mctx.beginPath();
    mctx.moveTo(mx, my);
    mctx.lineTo(mx + fx * 26, my + fy * 26);
    mctx.lineWidth = 7;
    mctx.lineCap = 'round';
    mctx.strokeStyle = '#fff';
    mctx.stroke();
    mctx.beginPath();
    mctx.arc(mx, my, 11, 0, Math.PI * 2);
    mctx.fillStyle = '#e3262e';
    mctx.fill();
    mctx.lineWidth = 4;
    mctx.strokeStyle = '#fff';
    mctx.stroke();
  }

  function setBiome(b, announce = true) {
    if (b === current) return;
    current = b;
    const key = BIOMES[b];
    el.icon.textContent = BIOME_ICONS[key];
    el.name.textContent = BIOME_LABELS[key];
    el.sub.textContent = BIOME_LABELS_EN[key];
    el.card.classList.remove('pop');
    void el.card.offsetWidth;
    el.card.classList.add('pop');
    if (announce) {
      el.bannerBig.textContent = BIOME_ICONS[key] + ' ' + BIOME_LABELS[key];
      el.bannerSmall.textContent = SKINS[b].label + ' · ' + SKINS[b].deco;
      el.banner.classList.remove('show');
      void el.banner.offsetWidth;
      el.banner.classList.add('show');
    }
  }

  let lastSpeed = -1, lastSkin = -1, mapTick = 0;
  function update(st, w, dt) {
    const kmh = Math.round(Math.abs(st.v) * 3.6);
    if (kmh !== lastSpeed) { el.speed.textContent = kmh; lastSpeed = kmh; }
    let b = 0;
    for (let i = 1; i < 5; i++) if (w[i] > w[b]) b = i;
    if (b !== lastSkin) {
      lastSkin = b;
      el.skinName.textContent = SKINS[b].label;
      el.skinDeco.textContent = SKINS[b].deco;
      el.skinDot.style.background = '#' + SKINS[b].color.getHexString();
    }
    mapTick += dt;
    if (mapTick > 0.05) { mapTick = 0; drawMap(st.x, st.z, st.psi); }
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) el.toast.classList.remove('show'); }
    if (helpTimer > 0) { helpTimer -= dt; if (helpTimer <= 0) el.help.classList.add('min'); }
  }

  function toast(text, sec = 2.2) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    toastTimer = sec;
  }
  function toggleHelp(force) {
    const min = force === undefined ? !el.help.classList.contains('min') : !force;
    el.help.classList.toggle('min', min);
    helpTimer = 0;
  }
  function hideHelpLater(sec) { helpTimer = sec; }
  function setPaused(p) { el.pause.classList.toggle('on', p); }
  function fade(on) { el.fade.classList.toggle('on', on); }
  function loaded() { el.loading.classList.add('done'); setTimeout(() => el.loading.remove(), 800); }

  return { setBiome, update, toast, toggleHelp, hideHelpLater, setPaused, fade, loaded, drawMap };
}
