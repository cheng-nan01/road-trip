// 声音：全部用 WebAudio 实时合成（引擎、风噪、各场景环境声、喇叭、落石撞击声），不需要任何音频文件。
// 浏览器要求用户先有一次按键 / 点击才能出声，所以在第一次操作时才真正启动。
export function createAudio() {
  let ac = null, master = null, muted = false;
  let eng = null, road = null, amb = null;
  let nextChirp = 2;

  function noiseBuffer(seconds) {
    const buf = ac.createBuffer(1, ac.sampleRate * seconds, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function ensure() {
    if (ac) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ac = new AC();
    } catch {
      return false;
    }
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ac.destination);
    const noise = noiseBuffer(2.5);

    // 引擎：两个略微失谐的振荡器 + 低通
    const o1 = ac.createOscillator(), o2 = ac.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'square';
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    const g = ac.createGain();
    g.gain.value = 0;
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(master);
    o1.start();
    o2.start();
    eng = { o1, o2, lp, g };

    // 路噪 / 风噪
    const mk = (type, freq, q) => {
      const src = ac.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const f = ac.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const gn = ac.createGain();
      gn.gain.value = 0;
      src.connect(f);
      f.connect(gn);
      gn.connect(master);
      src.start();
      return { f, g: gn };
    };
    road = mk('bandpass', 600, 0.6);
    amb = mk('bandpass', 900, 0.8);
    return true;
  }

  function unlock() {
    if (!ensure()) return;
    if (ac.state === 'suspended') ac.resume().catch(() => {});
  }

  function blip(type, f0, f1, dur, vol, delay = 0) {
    if (!ac || muted) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function horn() {
    unlock();
    if (!ac || muted) return;
    for (const [f, d] of [[392, 0], [494, 0], [392, 0.3], [494, 0.3]]) {
      const t = ac.currentTime + d;
      const o = ac.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1400;
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.02);
      g.gain.setValueAtTime(0.09, t + 0.2);
      g.gain.linearRampToValueAtTime(0, t + 0.27);
      o.connect(lp);
      lp.connect(g);
      g.connect(master);
      o.start(t);
      o.stop(t + 0.3);
    }
  }

  function thud(strength = 1) {
    if (!ac || muted) return;
    const t = ac.currentTime;
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.3);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.5 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.4);
    blip('triangle', 320, 90, 0.18, 0.12 * strength);
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.55;
    return muted;
  }

  function update(dt, c) {
    if (!ac || ac.state !== 'running') return;
    const st = c.st, w = c.weights, tun = c.tunnel;
    const sp = Math.abs(st.v);
    const t = ac.currentTime;
    // 引擎
    const f = 42 + sp * 3.6 + (st.accel > 0 ? 8 : 0);
    eng.o1.frequency.setTargetAtTime(f, t, 0.08);
    eng.o2.frequency.setTargetAtTime(f * 0.502, t, 0.08);
    eng.lp.frequency.setTargetAtTime(260 + sp * 26, t, 0.1);
    eng.g.gain.setTargetAtTime((0.035 + Math.min(0.06, sp * 0.0028)) * (1 + 0.9 * tun), t, 0.1);
    // 路噪
    road.f.frequency.setTargetAtTime(350 + sp * 34, t, 0.15);
    road.g.gain.setTargetAtTime(Math.min(0.075, sp * 0.0026) * (1 + st.offroad * 0.9), t, 0.15);
    // 环境声：溪水 / 江水 / 风声
    const freq = 700 * w[0] + 1900 * w[1] + 1100 * w[2] + 520 * w[3] + 2300 * w[4];
    const vol = 0.014 * w[0] + 0.03 * w[1] + 0.034 * w[2] + 0.05 * w[3] + 0.02 * w[4];
    amb.f.frequency.setTargetAtTime(freq, t, 0.4);
    amb.g.gain.setTargetAtTime(vol * (1 - 0.7 * tun) + 0.05 * tun, t, 0.4);
    // 随机点缀：鸟鸣、海鸥、洞内滴水
    nextChirp -= dt;
    if (nextChirp <= 0) {
      nextChirp = 0.6 + Math.random() * 2.6;
      const r = Math.random();
      if (tun > 0.5) {
        if (r < 0.5) blip('sine', 1700 + Math.random() * 500, 900, 0.09, 0.05);
      } else if (w[0] > 0.5 && r < 0.65) {
        const b = 2300 + Math.random() * 1200;
        blip('sine', b, b * 1.35, 0.08, 0.03);
        blip('sine', b * 1.1, b * 1.5, 0.07, 0.025, 0.11);
      } else if (w[1] > 0.5 && r < 0.3) {
        const b = 2600 + Math.random() * 900;
        blip('sine', b, b * 1.25, 0.07, 0.022);
      } else if (w[2] > 0.5 && r < 0.3) {
        blip('sawtooth', 1250, 820, 0.26, 0.016);
        blip('sawtooth', 1180, 760, 0.22, 0.012, 0.3);
      }
    }
  }

  return { unlock, horn, thud, toggleMute, update, get muted() { return muted; } };
}
