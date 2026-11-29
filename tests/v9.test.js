// v9：4 回転ジャンプの表示名「クワッド」→「4回転」の論理テスト： node tests/v9.test.js
// 2026-11-29：旧版（v8_backup）との突き合わせ（得点・演技が v8 と完全一致）は外した（backup は VM 側にのみあり、Mac mini には無い）。
//   表示名と「クワッド」が残っていないことの検査だけを残す
const { L, turtle, goodTrace, trace320 } = require('./traces_v6.js');
let pass = 0, fail = 0;
function check(name, ok, detail) { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? '  — ' + detail : ''}`); }
const KINDS = ['A', 'Lz', 'F', 'Lo', 'S', 'T'];

function sixLoops() { const tt = turtle(-8, 26, -90).fwd(3); for (let i = 0; i < 6; i++) tt.turn(1.4, 360).fwd(3.5); tt.turn(8, 180); return tt.pts; }
// 90° の角の直後の 23m 直線（クワッド→トリプル格下げ）／150° の角の直後（クワッド転倒）
const downTrace = () => turtle(-8, 26, -90).fwd(4).corner(90).fwd(23).turn(6, 180).pts;
const fallTrace = () => turtle(-8, 26, -90).fwd(4).corner(150).fwd(23).turn(6, 180).pts;
// v12：上の 2 本は 1 つ目＝アクセル（トリプルまで）なので 4 回転の試技にならない。4 回転の格下げ・転倒の表示名は 2 つ目＝ルッツで確認する
const downLzTrace = () => turtle(6, 0, -105).fwd(12).turn(5, 160).fwd(4).corner(90).fwd(23).turn(6, 180).pts;
const fallLzTrace = () => turtle(6, 0, -105).fwd(12).turn(5, 160).fwd(4).corner(150).fwd(23).turn(6, -90).pts;

console.log('(a) 表示名');
{
  check('jumpName(4, *) = 4回転アクセル／4回転ルッツ／4回転フリップ／4回転ループ／4回転サルコウ／4回転トウループ',
    KINDS.map(k => L.jumpName(4, k)).join() === '4回転アクセル,4回転ルッツ,4回転フリップ,4回転ループ,4回転サルコウ,4回転トウループ', KINDS.map(k => L.jumpName(4, k)).join(' '));
  const KN = ['アクセル', 'ルッツ', 'フリップ', 'ループ', 'サルコウ', 'トウループ'];
  check('シングル／ダブル／トリプルの表記と種類名の綴り（v8 と同じ）', [1, 2, 3].every(r => KINDS.every((k, i) => L.jumpName(r, k) === ['', 'シングル', 'ダブル', 'トリプル'][r] + KN[i])) && KINDS.every((k, i) => L.JUMP_KIND[k].name === KN[i]));
  check('ROT_SHORT = ["", シングル, ダブル, トリプル, 4回転]', JSON.stringify(L.ROT_SHORT) === JSON.stringify(['', 'シングル', 'ダブル', 'トリプル', '4回転']));
}

const traces = [['sample', L.sampleTrace()], ['good(297m)', goodTrace()], ['322m', trace320()], ['six', sixLoops()], ['downgrade', downTrace()], ['fall', fallTrace()], ['downgrade Lz(v12)', downLzTrace()], ['fall Lz(v12)', fallLzTrace()]];
console.log('(b) 代表軌跡の表示名');
let quadSeen = 0, comboQuad = '', downSeen = '', fallSeen = '', axDown = '', axFall = '';
for (const [nm, tr] of traces) {
  const a9 = L.analyze(tr), p9 = L.buildProgram(a9);
  const noQuad = !JSON.stringify(a9).includes('クワッド') && !JSON.stringify(p9.telops).includes('クワッド');
  check(`${nm}：結果データとテロップに「クワッド」なし`, noQuad);
  for (const e of a9.elements) {
    if (/4回転/.test(e.name) || /4回転/.test(e.attempt || '')) quadSeen++;
    if (e.combo && /^4回転/.test(e.name) && !comboQuad) comboQuad = e.name;
    if (e.status === 'downgrade' && /^4回転/.test(e.attempt)) downSeen = `${e.attempt} → ${e.name}`;
    if (e.status === 'fall' && /^4回転/.test(e.attempt)) fallSeen = e.attempt;
    if (e.kind === 'A' && e.status === 'downgrade' && !axDown) axDown = `${e.attempt} → ${e.name}`;
    if (e.kind === 'A' && e.status === 'fall' && !axFall) axFall = e.attempt;
  }
  console.log(`      ${nm}: ` + a9.elements.map(e => `${e.name}${e.attempt && e.attempt !== e.name ? '(' + e.attempt + ')' : ''}:${e.status}:${e.points}`).join(' / '));
}
check('代表軌跡に 4 回転ジャンプが含まれる（検証が空振りでない）', quadSeen >= 5, `${quadSeen} 要素`);
check('コンビネーションの連結表示 = 「4回転…＋ダブル…」', /^4回転(アクセル|ルッツ|フリップ|ループ|サルコウ|トウループ)＋ダブル/.test(comboQuad), comboQuad);
check('[v12更新] 格下げの試技名は「4回転ルッツ」→ 認定名「トリプルルッツ」（v11 までは 4回転アクセル → トリプルアクセル）', downSeen === '4回転ルッツ → トリプルルッツ', downSeen);
check('[v12更新] 転倒の試技名も「4回転…」（4回転ルッツ）', fallSeen === '4回転ルッツ', fallSeen);
check('[v12追加] アクセルの格下げ・転倒は「トリプルアクセル → ダブルアクセル」「トリプルアクセル」（アクセルはトリプルまで）', axDown === 'トリプルアクセル → ダブルアクセル' && axFall === 'トリプルアクセル', axDown + ' / ' + axFall);

console.log('(c) 多数の軌跡で「クワッド」が出ない（ランダム 60 本）');
{
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  let ok = true, nQ = 0, bad = '';
  for (let n = 0; n < 60; n++) {
    const t = turtle(-8 + rnd() * 4, 24, -90);
    for (let k = 0; k < 6; k++) { const r = rnd(); if (r < 0.4) t.fwd(8 + rnd() * 20); else if (r < 0.6) t.turn(1.2 + rnd() * 2, 360 * (rnd() < 0.5 ? 1 : -1)); else if (r < 0.8) t.corner((rnd() - 0.5) * 160); else t.turn(4 + rnd() * 4, 120 * (rnd() < 0.5 ? 1 : -1)); }
    const a9 = L.analyze(t.pts); if (!a9.ok) continue; // 短すぎる線など（ゲームでも演技に進まない）は対象外
    const p9 = L.buildProgram(a9);
    const same = !JSON.stringify(a9).includes('クワッド') && !JSON.stringify(p9.telops).includes('クワッド');
    if (!same && !bad) bad = `#${n}: クワッドあり`;
    ok = ok && same; nQ += a9.elements.filter(e => /4回転/.test(e.attempt || e.name)).length;
  }
  check('60 本すべて結果データとテロップに「クワッド」なし（4回転の要素を含む）', ok && nQ > 0, bad || `4回転要素 ${nQ}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
