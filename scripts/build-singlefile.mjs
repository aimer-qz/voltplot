/**
 * VoltPlot 零依赖单文件离线 HTML 打包脚本
 * -------------------------------------------------------------------
 * 读取 vite build 产出的 dist/index.html，将本地 CSS / JS 资源全部内联进单个 HTML，
 * 方便无网络 / 无代理环境直接双击浏览器运行与国内平台分发。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const indexPath = path.join(distDir, 'index.html');

if (!fs.existsSync(indexPath)) {
  console.error('未找到 dist/index.html，请先运行 vite build');
  process.exit(1);
}

let html = fs.readFileSync(indexPath, 'utf8');

// 内联 <link rel="stylesheet" href="./assets/...">
html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'](\.[^"']+|\/[^"']+)["'][^>]*>/gi, (full, href) => {
  const cleanRel = href.replace(/^\.?\//, '');
  const assetPath = path.join(distDir, cleanRel);
  if (!fs.existsSync(assetPath)) return full;
  const css = fs.readFileSync(assetPath, 'utf8');
  return `<style>\n${css}\n</style>`;
});

// 内联 <script type="module" ... src="./assets/...">
// 同时转义脚本体内的 </script> 防止提前闭合标签
html = html.replace(/<script\b[^>]*type=["']module["'][^>]*src=["'](\.[^"']+|\/[^"']+)["'][^>]*><\/script>/gi, (full, src) => {
  const cleanRel = src.replace(/^\.?\//, '');
  const assetPath = path.join(distDir, cleanRel);
  if (!fs.existsSync(assetPath)) return full;
  const js = fs.readFileSync(assetPath, 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script type="module">\n${js}\n</script>`;
});

// 去掉多余的 modulepreload 提示（已全部内联）
html = html.replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*>\s*/gi, '');

// 输出两份：dist/voltplot-offline.html 与仓库外 d:\未定任务\VoltPlot_v0.4_Offline.html
const distOut = path.join(distDir, 'voltplot-offline.html');
const outerOut = path.resolve(rootDir, '..', 'VoltPlot_v0.4_Offline.html');
fs.writeFileSync(distOut, html, 'utf8');
fs.writeFileSync(outerOut, html, 'utf8');

const sizeKb = Math.round(Buffer.byteLength(html, 'utf8') / 1024);
console.log(`OFFLINE_SINGLEFILE_OK size=${sizeKb}KB`);
console.log(`  -> ${distOut}`);
console.log(`  -> ${outerOut}`);
