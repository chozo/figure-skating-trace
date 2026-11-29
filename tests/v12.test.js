// v12：アクセルはトリプルまで（回転数の上限）の論理テスト： node tests/v12.test.js
//   ・助走 21m 以上でもアクセルは 3 回転（トリプルアクセル＝3回転アクセル、基礎点 8.00）。他の 5 種は 4 回転のまま
//   ・コンビの先頭がアクセルでも同じ／格下げは 3A→2A／転倒は従来どおり
//   ・回転アニメーションは助走の短いトリプルアクセルと同じ（3.5 回転・同じ滞空時間・同じ高さ）
//   ・2026-11-29：v11（v11_backup）との突き合わせは外した（backup は VM 側にのみあり、Mac mini には無い）。
//     代わりに、ランダム軌跡で「4回転アクセル」が一度も出ないことを確認する
const { L, turtle, goodTrace, trace320 } = require('./traces_v6.js');
let pass = 0, fail = 0;
function check(name, ok, detail) { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? '  — ' + detail : ''}`); }
const of = (an, t) => an.elements.filter(e => e.type === t);
const inRink = pts => pts.every(L.insideRink);
const r2 = v => Math.round(v * 100) / 100;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// 長い直線 7 本（23m、半径 4m・170° の折り返しでつなぐ）：ジャンプ 7 要素 = A, Lz, F, Lo, S, T, A（7 つ目は 2 回目のアクセル、回数上限 7 以内）
const sevenTrace = () => { const t = turtle(-8, 0, 285); for (let i = 0; i < 7; i++) t.fwd(23).turn(4, 170); return t.pts; };
// コンビの先頭がアクセル：23m の直線 → 小さな寄り → 7m → 寄り → 7m（3A+2T+2Lo）
const comboTrace = () => { const t = turtle(-10, 24, -90); t.fwd(23).turn(5, 22).turn(5, -22).fwd(7).turn(5, -22).turn(5, 22).fwd(7).turn(6, 180); return t.pts; };
const downTrace = () => turtle(-8, 26, -90).fwd(4).corner(90).fwd(23).turn(6, 180).pts;
const fallTrace = () => turtle(-8, 26, -90).fwd(4).corner(150).fwd(23).turn(6, 180).pts;
const sixLoops = () => { const tt = turtle(-8, 26, -90).fwd(3); for (let i = 0; i < 6; i++) tt.turn(1.4, 360).fwd(3.5); tt.turn(8, 180); return tt.pts; };
const mk = len => turtle(-10, 27, -90).fwd(len).turn(10, 270).pts; // combo.test と同じ単独直線

console.log('(a) 上限の定義と表示名');
check('ROT_MAX = { A: 3 }（アクセルだけに上限、他の 5 種は上限なし）', JSON.stringify(L.P.ROT_MAX) === '{"A":3}', JSON.stringify(L.P.ROT_MAX));
check('基礎点・表示名（3A=8.00、2A=3.30、名前は「トリプルアクセル」「ダブルアクセル」）',
  L.jumpName(3, 'A') === 'トリプルアクセル' && L.jumpName(2, 'A') === 'ダブルアクセル' && L.BASE.jump.A[3] === 8 && L.BASE.jump.A[2] === 3.3);

console.log('(b) 助走 21m 以上の直線：アクセルは 3 回転、他の 5 種は 4 回転');
{
  const o = sevenTrace(), an = L.analyze(o), js = of(an, 'jump');
  const rows = js.map(j => `${j.kind}:${j.name}(${j.len}m) 基${j.base}`);
  check('（前提）7 本とも計測 21m 以上・単独・成功・リンク内', inRink(o) && js.length === 7 && js.every(j => j.len >= 21 && !j.combo && j.status === 'ok'), js.map(j => j.len).join(','));
  check('種類の並び = A, Lz, F, Lo, S, T, A（出現順の割り当ては v11 のまま）', js.map(j => j.kind).join() === 'A,Lz,F,Lo,S,T,A');
  const axels = js.filter(j => j.kind === 'A'), others = js.filter(j => j.kind !== 'A');
  check('アクセル（1 つ目・7 つ目）= トリプルアクセル（rot 3、基礎点 8.00）', axels.length === 2 && axels.every(j => j.rot === 3 && j.rotDone === 3 && j.name === 'トリプルアクセル' && j.attempt === 'トリプルアクセル' && j.base === 8), rows.join(' / '));
  check('他の 5 種 = 4回転（4回転ルッツ 11.50／フリップ 11.00／ループ 10.50／サルコウ 9.70／トウループ 9.50）',
    others.map(j => j.name + ':' + j.base).join() === '4回転ルッツ:11.5,4回転フリップ:11,4回転ループ:10.5,4回転サルコウ:9.7,4回転トウループ:9.5' && others.every(j => j.rot === 4));
  // 境界：アクセル単独の直線を 7〜27m で掃引
  const sweep = []; let okS = true;
  for (let len = 7; len <= 27.01; len += 0.5) {
    const p = mk(len); if (!inRink(p)) continue;
    const a = L.analyze(p), j = of(a, 'jump')[0], m = a.lines.length ? a.lines[0].len : 0, want = m >= 10 ? 3 : 0;
    if ((j ? j.rot : 0) !== want || (j && j.name !== 'トリプルアクセル')) okS = false;
    if (j && m >= 21 && !(j.base === 8 && j.status === 'ok')) okS = false;
    sweep.push(`${m}→${j ? j.rot : '-'}`);
  }
  check('アクセル単独の直線 7〜27m 掃引：計測 10m 以上は長さに関係なく 3 回転（21m 以上でも 4 にならない）', okS && sweep.length >= 38, sweep.join(' '));
  // 境界：2 つ目のジャンプ（ルッツ）の直線を掃引 → 計測 21m 未満はトリプル、21m 以上は 4 回転（アクセル以外は従来どおり）
  const lzRows = []; let okLz = true, n3 = 0, n4 = 0;
  for (let len = 17; len <= 25.01; len += 0.5) {
    const p = turtle(-8, -15, -60).fwd(12).turn(5, 160).fwd(len).turn(6, 60).pts; if (!inRink(p)) { okLz = false; continue; }
    const a = L.analyze(p), js = of(a, 'jump'), j = js[1]; if (!j || js[0].kind !== 'A' || j.kind !== 'Lz' || j.status !== 'ok') { okLz = false; continue; }
    const want = j.len >= 21 - 1e-9 ? 4 : 3; if (j.rot !== want) okLz = false; want === 4 ? n4++ : n3++;
    lzRows.push(`${j.len}→${j.rot}`);
  }
  check('（対照）ルッツの直線 17〜25m 掃引：計測 21m 未満はトリプル、21m 以上は 4回転ルッツ', okLz && n3 > 0 && n4 > 0, lzRows.join(' '));
}

console.log('(c) コンビの先頭がアクセル');
{
  const o = comboTrace(), an = L.analyze(o), j = of(an, 'jump')[0];
  check('3A+2T+2Lo = 「トリプルアクセル＋ダブルトウループ＋ダブルループ」、基礎点 8.00+1.30+1.70 = 11.00', inRink(o) && j && j.combo && j.parts.length === 3 && j.parts[0].len >= 21 && j.name === 'トリプルアクセル＋ダブルトウループ＋ダブルループ' && j.base === 11 && j.status === 'ok',
    j && `${j.name} 基${j.base}（先頭 ${j.parts[0].len}m）`);
  // goodTrace の 1 要素目（4A+2T → 3A+2T）
  const g = of(L.analyze(goodTrace()), 'jump')[0];
  check('goodTrace 1 要素目 = トリプルアクセル＋ダブルトウループ（9.30）', g.name === 'トリプルアクセル＋ダブルトウループ' && g.base === 9.3, g.name + ' ' + g.base);
}

console.log('(d) 格下げ・転倒は上限後の回転数で従来どおり');
{
  const d = of(L.analyze(downTrace()), 'jump')[0];
  check('90° の角の直後の 23m（アクセル）→ トリプルアクセル→ダブルアクセルに格下げ（基礎点 3.30、GOE 0）', d.status === 'downgrade' && d.rot === 3 && d.rotDone === 2 && d.name === 'ダブルアクセル' && d.attempt === 'トリプルアクセル' && d.base === 3.3 && d.goe === 0 && d.note === '急カーブ直後：トリプルアクセル→ダブルアクセルに格下げ', `${d.attempt}→${d.name} ${d.base} ${d.note}`);
  const f = of(L.analyze(fallTrace()), 'jump')[0];
  check('150° の角の直後の 23m（アクセル）→ トリプルアクセル転倒（基礎点 0＋GOE −1.00、注記「急カーブ直後のトリプルアクセル：転倒」）', f.status === 'fall' && f.rot === 3 && f.points === -1 && f.note === '急カーブ直後のトリプルアクセル：転倒', `${f.name} ${f.points} ${f.note}`);
  // 他の種類の格下げは不変：1 つ目 = 12m のトリプルアクセル、2 つ目（ルッツ）を 90° の角の直後の 23m にした軌跡
  const t2 = turtle(6, 0, -105); t2.fwd(12).turn(5, 160).fwd(4).corner(90).fwd(23).turn(6, 180);
  const a2 = L.analyze(t2.pts), lz = of(a2, 'jump')[1];
  check('（対照）ルッツの格下げは従来どおり 4回転ルッツ→トリプルルッツ', inRink(t2.pts) && lz && lz.status === 'downgrade' && lz.attempt === '4回転ルッツ' && lz.name === 'トリプルルッツ', lz && `${lz.attempt}→${lz.name}`);
}

console.log('(e) 回転アニメーション：短い助走のトリプルアクセルと同じ動き');
{
  const airOf = (Lx, tr) => { const an = Lx.analyze(tr), pr = Lx.buildProgram(an); return pr.pieces.find(p => p.kind === 'air' && p.jump === 'A' && p.part === 0); };
  const a24 = airOf(L, mk(24)), a15 = airOf(L, mk(15));
  const sig = p => ({ rot: p.rot, revs: p.revs, h: p.height, dur: r2(p.t1 - p.t0), fall: p.fall });
  check('24m のアクセルの滞空 = 3.5 回転・高さ・滞空時間が 15m のトリプルアクセルと同一', JSON.stringify(sig(a24)) === JSON.stringify(sig(a15)) && a24.revs === 3.5, `24m ${JSON.stringify(sig(a24))} / 15m ${JSON.stringify(sig(a15))}`);
  // 他の種類の滞空は不変（sevenTrace の 2〜6 本目）
  const p12 = L.buildProgram(L.analyze(sevenTrace()));
  const airs = pr => pr.pieces.filter(p => p.kind === 'air' && p.jump !== 'A').map(sig);
  check('他の 5 種の滞空は 4 回転', airs(p12).length === 5 && airs(p12).every(s => s.revs === 4), airs(p12).map(s => s.revs + '回転/' + s.dur + 's').join(' '));
  const tl = p12.telops.filter(w => /アクセル/.test(w.text)).map(w => w.text);
  check('テロップの文字列 = 「トリプルアクセル」（特別な注記なし）、「4回転アクセル」なし', tl.length === 2 && tl.every(s => s === 'トリプルアクセル') && !JSON.stringify(p12.telops).includes('4回転アクセル'), tl.join(' / '));
}

console.log('(f) 代表軌跡とランダム軌跡で「4回転アクセル」が出ない');
{
  const traces = [['sample', L.sampleTrace()], ['good(297m)', goodTrace()], ['322m', trace320()], ['six loops', sixLoops()], ['downgrade', downTrace()], ['fall', fallTrace()], ['seven(v12)', sevenTrace()], ['combo 3A(v12)', comboTrace()]];
  const noQA = an => !JSON.stringify(an).includes('4回転アクセル') && an.elements.every(e => !(e.type === 'jump' && e.kind === 'A' && e.rot > 3));
  let okAll = true;
  for (const [nm, tr] of traces) { const an = L.analyze(tr); if (!noQA(an)) okAll = false; console.log(`      ${nm.padEnd(14)} | 合計 ${String(an.total).padStart(6)}`); }
  check('代表 8 軌跡：アクセルはすべて 3 回転以下・「4回転アクセル」の表示なし', okAll);
  // ランダム 300 本（combo.test と同型の生成）
  const r = rng(20261129); let nT = 0, nA = 0, bad = [];
  for (let k = 0; k < 300; k++) {
    const t = turtle((r() - 0.5) * 16, 20 + r() * 6, -90 + (r() - 0.5) * 40);
    for (let s = 0; s < 9; s++) { const len = 6 + r() * 22; t.fwd(len); t.turn(3 + r() * 6, (r() < 0.5 ? -1 : 1) * (60 + r() * 140)); }
    const pts = t.pts.filter(L.insideRink); if (pts.length < 100) continue;
    const an = L.analyze(pts); if (!an.ok) continue; nT++;
    const pr = L.buildProgram(an);
    nA += an.elements.filter(e => e.type === 'jump' && e.kind === 'A' && (e.parts ? e.parts[0].len : e.len) >= 21).length;
    if (!noQA(an) || JSON.stringify(pr.telops).includes('4回転アクセル')) bad.push(k);
  }
  check(`ランダム ${nT} 本：結果データ・テロップとも「4回転アクセル」なし（助走 21m 以上のアクセル ${nA} 本を含む）`, bad.length === 0 && nT > 100 && nA > 0, bad.length ? 'NG: ' + bad.join(',') : '');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
