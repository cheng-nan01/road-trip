// 输入：键盘 + 触屏按钮。
export function createInput(target = window) {
  const keys = new Set();
  const touch = { left: false, right: false, gas: false, brake: false };
  const handlers = {};
  const state = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  const on = (name, fn) => { handlers[name] = fn; };
  const fire = (name, arg) => { if (handlers[name]) handlers[name](arg); };

  const MAP = {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
    Space: 'hand',
  };
  const ACTIONS = {
    KeyC: 'camera', KeyR: 'reset', KeyM: 'mute', KeyP: 'pause', Escape: 'pause',
    KeyH: 'horn', KeyI: 'help', KeyF: 'fullscreen', KeyT: 'autopilot',
    Digit1: 'goto0', Digit2: 'goto1', Digit3: 'goto2', Digit4: 'goto3', Digit5: 'goto4',
    Numpad1: 'goto0', Numpad2: 'goto1', Numpad3: 'goto2', Numpad4: 'goto3', Numpad5: 'goto4',
  };

  target.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (MAP[e.code]) { keys.add(MAP[e.code]); e.preventDefault(); fire('any'); return; }
    if (ACTIONS[e.code]) { e.preventDefault(); if (!e.repeat) { fire('any'); fire(ACTIONS[e.code]); } }
  });
  target.addEventListener('keyup', (e) => {
    if (MAP[e.code]) { keys.delete(MAP[e.code]); e.preventDefault(); }
  });
  target.addEventListener('blur', () => keys.clear());

  /** 绑定触屏按钮：元素带 data-touch="left|right|gas|brake" */
  function bindTouch(root) {
    root.querySelectorAll('[data-touch]').forEach((el) => {
      const k = el.dataset.touch;
      const set = (v) => (e) => { touch[k] = v; el.classList.toggle('on', v); e.preventDefault(); fire('any'); };
      el.addEventListener('pointerdown', set(true));
      el.addEventListener('pointerup', set(false));
      el.addEventListener('pointercancel', set(false));
      el.addEventListener('pointerleave', set(false));
    });
  }

  function read() {
    state.throttle = keys.has('up') || touch.gas ? 1 : 0;
    state.brake = keys.has('down') || touch.brake ? 1 : 0;
    state.steer = (keys.has('left') || touch.left ? 1 : 0) - (keys.has('right') || touch.right ? 1 : 0);
    state.handbrake = keys.has('hand');
    return state;
  }

  return { read, on, bindTouch, keys };
}
