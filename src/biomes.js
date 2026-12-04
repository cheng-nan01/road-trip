// 各场景的道具与动态效果的总装配。
import { setupMaple } from './biomes/maple.js';
import { setupValley } from './biomes/valley.js';
import { setupBridge } from './biomes/bridge.js';
import { setupSnow } from './biomes/snow.js';
import { setupDesert } from './biomes/desert.js';
import { createWater } from './water.js';
import { createPuffs } from './effects.js';
import { uTime } from './props.js';

export function setupBiomes(ctx) {
  // 烟尘团：落石扬尘、轮胎烟、炊烟、瀑布水雾共用
  const puffs = createPuffs(420);
  ctx.scene.add(puffs.points);
  ctx.puffs = puffs;
  ctx.pointUniforms.push(puffs.uniforms);

  const water = createWater(ctx);
  ctx.scene.add(water.group);
  ctx.addSystem(water);
  ctx.addSystem(setupMaple(ctx));
  ctx.addSystem(setupValley(ctx));
  ctx.addSystem(setupBridge(ctx));
  ctx.addSystem(setupSnow(ctx));
  ctx.addSystem(setupDesert(ctx));

  ctx.addSystem({
    update(dt, c) {
      uTime.value = c.time;
      puffs.update(dt);
    },
  });

  // 轮胎扬起的尘土 / 雪沫 / 沙尘
  let dustAcc = 0;
  ctx.addSystem({
    update(dt, c) {
      const st = c.st, sp = Math.abs(st.v), w = c.weights;
      if (sp < 5 || w[2] > 0.5 || c.tunnel > 0.4) return;
      dustAcc += dt * sp * 0.3;
      let hex = 0xcbb894, size = 0.55, alpha = 0.26, grow = 2.2;
      if (w[3] > 0.5) { hex = 0xffffff; size = 0.9; alpha = 0.5; grow = 3.4; }
      else if (w[4] > 0.5) { hex = 0xe8c98a; size = 0.95; alpha = 0.45; grow = 3.8; }
      const cs = Math.cos(st.psi), sn = Math.sin(st.psi);
      while (dustAcc > 1) {
        dustAcc -= 1;
        const side = Math.random() < 0.5 ? 1 : -1;
        const r = () => Math.random() - 0.5;
        c.puffs.emit(
          st.x - cs * 1.5 - sn * side * 0.84, st.y + 0.25, st.z + sn * 1.5 - cs * side * 0.84,
          -cs * sp * 0.12 + r(), 0.7 + Math.random() * 0.8, sn * sp * 0.12 + r(),
          size, grow, 0.9 + Math.random() * 0.6, hex, alpha
        );
      }
    },
  });
}
