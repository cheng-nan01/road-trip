// 打包脚本：把 three.js 与全部游戏代码打成一个自包含的 HTML（dist/road-trip.html），
// 双击即可在浏览器里运行，无需服务器、无需联网。
//   用法：npm install   然后   npm run build
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2020',
  write: false,
  legalComments: 'inline',
  logLevel: 'warning',
});

// 内联脚本里不能出现 "</script"
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const before = html.length;
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '');
html = html.replace(
  /<script type="module" src="\.\/src\/main\.js"><\/script>/,
  () => `<script type="module">\n${js}\n</script>`
);
if (html.length === before || html.includes('importmap')) {
  throw new Error('index.html 的结构与预期不符，未能完成内联');
}

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', 'road-trip.html');
fs.writeFileSync(out, html);
console.log(`已生成单文件版本: ${out}  (${(html.length / 1024).toFixed(0)} KB)`);
