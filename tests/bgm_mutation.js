// v11：bgm.test.js が「わざと 1 音変えた」logic.js で落ちることの確認： node tests/bgm_mutation.js
// src/logic.js を一時ディレクトリにコピーしてメロディ表（または和音表）を 1 か所だけ書き換え、LOGIC=そのコピー で bgm.test.js を走らせる。
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const src = fs.readFileSync(path.resolve(__dirname, '../src/logic.js'), 'utf8');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waltzmut-'));
// [名前, 置換元, 置換先, 落ちるべき検査の目印]
const cases = [
  ['音高：小節 9 の F#6(90) → G6(91)', '[[81, 1], [86, 1], [90, 1]]', '[[81, 1], [86, 1], [91, 1]]', '表と完全一致'],
  ['音高：小節 7 の C#5(73) → C5(72)', '[[79, 1], [76, 1], [73, 1]]', '[[79, 1], [76, 1], [72, 1]]', '表と完全一致'],
  ['長さ：小節 2 の D6 2 拍＋A5 1 拍 → D6 1 拍＋A5 2 拍（小節の合計は 3 拍のまま）', '[[86, 2], [81, 1]]', '[[86, 1], [81, 2]]', '表と完全一致'],
  ['和音：小節 10 の A7 → D', "'D', 'D', 'A7', 'A7', 'G'", "'D', 'D', 'D', 'A7', 'G'", '和音列が SPEC の表と一致']
];
let bad = 0;
// 対照：無改変コピーではパスすること
const f0 = path.join(dir, 'logic_orig.js'); fs.writeFileSync(f0, src);
const r0 = spawnSync(process.execPath, [path.resolve(__dirname, 'bgm.test.js')], { env: { ...process.env, LOGIC: f0 }, encoding: 'utf8' });
console.log(`  ${r0.status === 0 ? 'PASS' : 'FAIL'} 対照（無改変コピー）で bgm.test.js がパス  — exit ${r0.status}`); if (r0.status !== 0) bad++;
cases.forEach(([name, from, to, mark], i) => {
  if (src.split(from).length !== 2) { console.log(`  FAIL ${name}：置換元が 1 か所に特定できない`); bad++; return; }
  const f = path.join(dir, `logic_mut${i}.js`); fs.writeFileSync(f, src.replace(from, to));
  const r = spawnSync(process.execPath, [path.resolve(__dirname, 'bgm.test.js')], { env: { ...process.env, LOGIC: f }, encoding: 'utf8' });
  const failed = (r.stdout.match(/^\s+FAIL .*$/mg) || []).map(s => s.trim());
  const ok = r.status !== 0 && failed.some(s => s.includes(mark));
  if (!ok) bad++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'} 改変「${name}」で bgm.test.js が落ちる  — exit ${r.status}`);
  failed.slice(0, 3).forEach(s => console.log('       ' + s));
});
fs.rmSync(dir, { recursive: true, force: true });
console.log(bad ? `\n${bad} FAILED` : '\nALL PASS');
process.exit(bad ? 1 : 0);
