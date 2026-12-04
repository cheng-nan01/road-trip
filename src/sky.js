// 天空、太阳、环境光、雾与云。所有参数按五个场景的权重连续混合，
// 所以驶过场景边界时，天色、雾色、光照都是渐变的。
import * as THREE from 'three';

// 每个场景的环境参数。sunEl 为太阳高度角（弧度），太阳方位固定在 -z 方向。
const ENV = [
  { // 枫林：暖色斜阳
    top: 0x5aa9ea, horizon: 0xf8dcae, sun: 0xffd49a, hemiSky: 0xfff0d2, hemiGround: 0x9a7a4a, mount: 0xc79b78, cloud: 0xfff2dc,
    fogNear: 70, fogFar: 900, sunI: 3.0, hemiI: 1.25, sunEl: 0.52,
  },
  { // 山谷：清爽
    top: 0x4a9ae8, horizon: 0xd3ebf7, sun: 0xfff1d8, hemiSky: 0xe6f3ff, hemiGround: 0x7c8a62, mount: 0x7f9bb0, cloud: 0xffffff,
    fogNear: 80, fogFar: 850, sunI: 3.2, hemiI: 1.3, sunEl: 0.82,
  },
  { // 桥：通透
    top: 0x3c94ea, horizon: 0xdaf1fb, sun: 0xfffaf0, hemiSky: 0xeaf6ff, hemiGround: 0x7f9aa0, mount: 0x8fb0c8, cloud: 0xffffff,
    fogNear: 130, fogFar: 1500, sunI: 3.4, hemiI: 1.35, sunEl: 0.74,
  },
  { // 雪山：冷调、雾气重
    top: 0x9bb8d8, horizon: 0xf0f4f8, sun: 0xf0f5ff, hemiSky: 0xffffff, hemiGround: 0xc8d6e6, mount: 0xdbe5f0, cloud: 0xf4f8fc,
    fogNear: 35, fogFar: 600, sunI: 2.6, hemiI: 1.6, sunEl: 0.5,
  },
  { // 沙漠：烈日
    top: 0x4eb0f2, horizon: 0xfbe4b4, sun: 0xfff0c4, hemiSky: 0xfff3d0, hemiGround: 0xd6a868, mount: 0xc98f6a, cloud: 0xfff8ea,
    fogNear: 130, fogFar: 1500, sunI: 3.7, hemiI: 1.4, sunEl: 1.05,
  },
];
const COLOR_KEYS = ['top', 'horizon', 'sun', 'hemiSky', 'hemiGround', 'mount', 'cloud'];
const NUM_KEYS = ['fogNear', 'fogFar', 'sunI', 'hemiI', 'sunEl'];
for (const e of ENV) for (const k of COLOR_KEYS) e[k] = new THREE.Color(e[k]);

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uTop, uHorizon, uSunDir, uSunColor, uMount;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.62));
  // 远山剪影：两层，越远越淡
  vec2 c = normalize(d.xz + vec2(1e-5));
  float r1 = 0.045 + 0.075 * vnoise(c * 2.1 + 5.0) + 0.022 * vnoise(c * 6.3);
  float r2 = 0.022 + 0.05 * vnoise(c * 3.4 + 40.0) + 0.014 * vnoise(c * 11.0);
  float haze = smoothstep(0.0, 0.05, h);
  col = mix(col, mix(uHorizon, uMount, 0.5 * haze), smoothstep(r1 + 0.003, r1 - 0.003, h));
  col = mix(col, mix(uHorizon, uMount, 0.82 * haze), smoothstep(r2 + 0.003, r2 - 0.003, h));
  col = mix(col, uHorizon, smoothstep(0.0, -0.05, h));
  // 太阳
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 10.0) * 0.16 + pow(sd, 80.0) * 0.3);
  col = mix(col, vec3(1.0, 0.98, 0.9), smoothstep(0.9990, 0.9994, sd));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export function createEnvironment(scene) {
  const fog = new THREE.Fog(0xffffff, 100, 1000);
  scene.fog = fog;

  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.3);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -78; sc.right = 78; sc.top = 78; sc.bottom = -78;
  sc.near = 1; sc.far = 620;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.06;
  sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);

  const uniforms = {
    uTop: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color() },
    uMount: { value: new THREE.Color() },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(4000, 40, 20),
    new THREE.ShaderMaterial({
      uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    })
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // ---------- 云 ----------
  const cloudGroup = new THREE.Group();
  scene.add(cloudGroup);
  // 云用不受光照影响的材质：顶面纯白、底面略带灰蓝，避免被地面反光染成棕色
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, vertexColors: true });
  const clouds = [];
  {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const shapes = [];
    for (let v = 0; v < 4; v++) {
      const parts = [];
      const count = 4 + v;
      for (let i = 0; i < count; i++) {
        const g = new THREE.IcosahedronGeometry(1, 1);
        const r = 0.7 + rnd() * 0.6;
        g.scale(r * 1.25, r * 0.72, r);
        g.translate((i - (count - 1) / 2) * 1.05 + (rnd() - 0.5) * 0.4, (rnd() - 0.3) * 0.5, (rnd() - 0.5) * 0.9);
        parts.push(g);
      }
      shapes.push(parts);
    }
    // 每种形状一个合并网格
    const geos = shapes.map((parts) => {
      let total = 0;
      for (const g of parts) total += g.attributes.position.count;
      const pos = new Float32Array(total * 3);
      let o = 0;
      for (const g of parts) { pos.set(g.attributes.position.array, o); o += g.attributes.position.count * 3; g.dispose(); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const col = new Float32Array(total * 3);
      for (let i = 0; i < total; i++) {
        const t = Math.min(1, Math.max(0, (pos[i * 3 + 1] + 0.55) / 1.1));
        col[i * 3] = 0.78 + 0.22 * t;
        col[i * 3 + 1] = 0.83 + 0.17 * t;
        col[i * 3 + 2] = 0.9 + 0.1 * t;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return geo;
    });
    const R = 1500;
    for (let v = 0; v < 4; v++) {
      for (let i = 0; i < 8; i++) {
        const m = new THREE.Mesh(geos[v], cloudMat);
        const s = 16 + rnd() * 26;
        m.scale.setScalar(s);
        m.rotation.y = rnd() * Math.PI * 2;
        cloudGroup.add(m);
        clouds.push({
          mesh: m, s,
          bx: (rnd() * 2 - 1) * R, by: 150 + rnd() * 190, bz: (rnd() * 2 - 1) * R,
          speed: 1.6 + rnd() * 1.6, R,
        });
      }
    }
  }

  const cur = { sunEl: 0.6, fogNear: 100, fogFar: 1000, sunI: 3, hemiI: 1.3 };
  const sunDir = new THREE.Vector3();
  const right = new THREE.Vector3(), up = new THREE.Vector3(), snapped = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const blended = {};
  for (const k of COLOR_KEYS) blended[k] = new THREE.Color();

  /**
   * @param w      五个场景的权重
   * @param focus  阴影跟随的焦点（车前方一点）
   * @param camera 相机
   */
  function update(w, focus, camera, time, dt) {
    for (const k of COLOR_KEYS) {
      const c = blended[k];
      c.setRGB(0, 0, 0);
      for (let b = 0; b < 5; b++) {
        const e = ENV[b][k];
        c.r += e.r * w[b]; c.g += e.g * w[b]; c.b += e.b * w[b];
      }
    }
    for (const k of NUM_KEYS) {
      let v = 0;
      for (let b = 0; b < 5; b++) v += ENV[b][k] * w[b];
      cur[k] = v;
    }
    const el = cur.sunEl;
    sunDir.set(0, Math.sin(el), -Math.cos(el)).normalize();

    uniforms.uTop.value.copy(blended.top);
    uniforms.uHorizon.value.copy(blended.horizon);
    uniforms.uSunDir.value.copy(sunDir);
    uniforms.uSunColor.value.copy(blended.sun);
    uniforms.uMount.value.copy(blended.mount);

    fog.color.copy(blended.horizon);
    fog.near = cur.fogNear;
    fog.far = cur.fogFar;
    hemi.color.copy(blended.hemiSky);
    hemi.groundColor.copy(blended.hemiGround);
    hemi.intensity = cur.hemiI;
    sun.color.copy(blended.sun);
    sun.intensity = cur.sunI;
    cloudMat.color.copy(blended.cloud);

    // 阴影相机跟随车辆，并按纹素对齐，避免阴影边缘抖动
    right.crossVectors(UP, sunDir).normalize();
    up.crossVectors(sunDir, right).normalize();
    const texel = 156 / 2048;
    const px = Math.round(focus.dot(right) / texel) * texel;
    const py = Math.round(focus.dot(up) / texel) * texel;
    const pz = focus.dot(sunDir);
    snapped.set(0, 0, 0).addScaledVector(right, px).addScaledVector(up, py).addScaledVector(sunDir, pz);
    sun.target.position.copy(snapped);
    sun.position.copy(snapped).addScaledVector(sunDir, 300);
    sun.target.updateMatrixWorld();

    sky.position.copy(camera.position);

    // 云：围绕相机循环移动，靠近边界时缩小，避免突然出现
    for (const c of clouds) {
      const R2 = c.R * 2;
      let x = c.bx + c.speed * time - camera.position.x;
      let z = c.bz + c.speed * 0.35 * time - camera.position.z;
      x = ((((x + c.R) % R2) + R2) % R2) - c.R;
      z = ((((z + c.R) % R2) + R2) % R2) - c.R;
      c.mesh.position.set(camera.position.x + x, c.by, camera.position.z + z);
      const dist = Math.hypot(x, z);
      const fade = Math.min(1, (c.R - dist) / 260);
      c.mesh.scale.setScalar(Math.max(0.001, c.s * fade));
      c.mesh.visible = fade > 0.01;
    }
  }

  return { update, sun, hemi, fog, sunDir, sky };
}
