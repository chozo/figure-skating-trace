// index.html を生成：src/game.html に Three.js（node_modules/three、読み取りのみ）と src/logic.js をインライン化する。
// sled-sonic/build.js と同じ方式：three r18x の ESM（three.core.js + three.module.js）から import/export を外し classic script（window.THREE）に変換。
const fs = require('fs');
const path = require('path');

const THREE_DIR = path.join(__dirname, 'node_modules/three/build');
const core = fs.readFileSync(path.join(THREE_DIR, 'three.core.js'), 'utf8');
const mod = fs.readFileSync(path.join(THREE_DIR, 'three.module.js'), 'utf8');
const threeVersion = require(path.resolve(THREE_DIR, '../package.json')).version;

function names(list) {
  return list.split(',').map(s => s.trim()).filter(Boolean).map(s => {
    const m = s.split(/\s+as\s+/);
    return { local: m[0].trim(), exported: (m[1] || m[0]).trim() };
  });
}
const coreExportRe = /^export\s*\{([^}]*)\};?\s*$/m;
const ce = core.match(coreExportRe);
if (!ce) throw new Error('core export not found');
const coreNames = names(ce[1]);
const coreBody = core.replace(coreExportRe, '');

let modBody = mod;
const imp = modBody.match(/^import\s*\{([^}]*)\}\s*from\s*'\.\/three\.core\.js';?\s*$/m);
if (!imp) throw new Error('module import not found');
const impNames = names(imp[1]);
if (impNames.some(n => n.local !== n.exported)) throw new Error('aliased import not supported');
modBody = modBody.replace(imp[0], 'var { ' + impNames.map(n => n.local).join(', ') + ' } = __core;');
modBody = modBody.replace(/^export\s*\{[^}]*\}\s*from\s*'\.\/three\.core\.js';?\s*$/m, '');
const me = modBody.match(/^export\s*\{([^}]*)\};?\s*$/m);
if (!me) throw new Error('module export not found');
const modNames = names(me[1]);
modBody = modBody.replace(me[0], '');
if (/^\s*(import|export)\s/m.test(coreBody + modBody)) throw new Error('leftover import/export');

const threeScript = [
  `/* three.js ${threeVersion} (MIT) — inlined from local node_modules, converted to classic script */`,
  'var THREE = (function () {',
  'var __core = (function () {', coreBody,
  'return {' + coreNames.map(n => `${n.exported}: ${n.local}`).join(',') + '};',
  '})();',
  '(function () {', modBody,
  modNames.map(n => `__core.${n.exported} = ${n.local};`).join('\n'),
  '})();',
  'return __core;',
  '})();'
].join('\n');

const logic = fs.readFileSync(path.join(__dirname, 'src/logic.js'), 'utf8');
const src = fs.readFileSync(path.join(__dirname, 'src/game.html'), 'utf8');
const safe = s => s.replace(/<\/script/gi, '<\\/script');
// v14：favicon（public/favicon.svg）を data URI にしてタブのアイコンとタイトル画面のシューズに使う（単一ファイルのまま）
const favicon = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(__dirname, 'public/favicon.svg')).toString('base64');
let html = src.replace('/*__THREE__*/', () => safe(threeScript)).replace('/*__LOGIC__*/', () => safe(logic)).split('__FAVICON__').join(favicon);

// 地雷チェック：リンクタグ（a＋href）はソースにも成果物にも置かない（配信先プレビューが真っ黒になる）
for (const [name, text] of [['src/game.html', src], ['src/logic.js', logic], ['index.html', html]]) {
  if (/<a\s+href\s*=/i.test(text)) { console.error(`ERROR: link tag (a+href) found in ${name} — build aborted`); process.exit(1); }
}
// 外部読み込み（script src / link href / http の src・href / CSS url(http) / 動的 import / @font-face）があれば失敗
if (/<script[^>]+src=|<link[^>]+href=(?!["']data:)|(src|href)\s*=\s*["']https?:|url\(\s*["']?https?:|import\s*\(\s*["']https?:|@font-face/i.test(html)) {
  console.error('ERROR: external reference found — build aborted'); process.exit(1);
}
if (html.includes('/*__THREE__*/') || html.includes('/*__LOGIC__*/') || html.includes('__FAVICON__')) { console.error('ERROR: placeholder left'); process.exit(1); }
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log(`built index.html (${(html.length / 1024 / 1024).toFixed(2)} MB, three r${threeVersion.split('.')[1]}, ${coreNames.length + modNames.length} exports)`);
