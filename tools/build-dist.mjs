// 公開用ファイルを dist/figure-skating-trace/ に書き出す： npm run build の後半
//   毎回 dist/ を空にしてから、ビルド済みの index.html と public/ の中身（favicon.svg・ogp.png）をコピーする。
//   公開 URL は https://game.chozo.net/figure-skating-trace/（wrangler.jsonc の routes と assets.directory=./dist）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SLUG = 'figure-skating-trace';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(DIST, SLUG);

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(OUT, 'index.html'));
fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });
for (const need of ['index.html', 'favicon.svg', 'ogp.png']) {
  if (!fs.existsSync(path.join(OUT, need))) { console.error(`ERROR: dist/${SLUG}/${need} がない`); process.exit(1); }
}
const files = fs.readdirSync(OUT);
console.log(`dist/${SLUG}/: ${files.map(f => `${f} (${(fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0)}KB)`).join(', ')}`);
