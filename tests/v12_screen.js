// v12：アクセルはトリプルまで — 画面テスト（Playwright）： node tests/v12_screen.js → shots/22_v12_*.png
//  1) 長い助走（24m）の直線を 1 本マウスで描き、実クリックで演技スタート → アクセルの滞空中・着氷後のテロップ、
//     空中の回転量（画面の状態で 3.5 回転）、演技全体で「4回転アクセル」が一度も表示されないこと、結果画面の行
//  2) 長い直線 7 本（A, Lz, F, Lo, S, T, A）：アクセル 2 本はトリプルアクセル、ルッツは 4回転ルッツのテロップ（対照）、結果画面
//  3) コンビの先頭がアクセル（3A+2T+2Lo）：滞空中テロップ
const path = require('path'), fs = require('fs');
const { chromium } = require('./pw.js');
const { turtle } = require('./traces_v6.js');
const OUT = path.resolve(__dirname, '../shots'); fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '../index.html') + '?debug';
let fail = 0; const errors = [];
const check = (n, ok, d) => { if (!ok) fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? '  ' + d : ''}`); };
const visText = () => document.body.innerText;
const TAU = Math.PI * 2;

const longAxel = () => turtle(-10, 27, -90).fwd(24).turn(10, 270).pts;
const sevenTrace = () => { const t = turtle(-8, 0, 285); for (let i = 0; i < 7; i++) t.fwd(23).turn(4, 170); return t.pts; };
const comboTrace = () => { const t = turtle(-10, 24, -90); t.fwd(23).turn(5, 22).turn(5, -22).fwd(7).turn(5, -22).turn(5, 22).fwd(7).turn(6, 180); return t.pts; };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 2 });
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { await p.screenshot({ path: path.join(OUT, n + '.png') }); console.log('    [shot] ' + n + '.png'); };
  const tel = () => p.evaluate(() => ({ show: document.getElementById('telop').classList.contains('show'), lab: document.getElementById('telopLab').textContent, nm: document.getElementById('telopNm').textContent, sb: document.getElementById('telopSb').textContent, goe: document.getElementById('telopGoe').textContent }));
  const seekTel = async t => { await p.evaluate(x => __ice.seek(x), t); await p.waitForTimeout(800); return tel(); };
  const resultRows = () => p.evaluate(() => [...document.querySelectorAll('#tbody tr')].map(r => [...r.querySelectorAll('td')].map(td => td.innerText.replace(/\s+/g, ''))));
  await p.goto(URL); await p.waitForFunction(() => window.__ice); await p.waitForTimeout(800);

  // ---------- 1) 長い助走のアクセル（マウスで描画 → 実クリックでスタート） ----------
  await p.click('#goDraw'); await p.waitForTimeout(300);
  const scr = await p.evaluate(qs => qs.map(q => __ice.toScreen(q)), longAxel());
  await p.mouse.move(scr[0].x, scr[0].y); await p.mouse.down();
  for (let i = 1; i < scr.length; i++) await p.mouse.move(scr[i].x, scr[i].y);
  await p.mouse.up(); await p.waitForTimeout(300);
  await p.click('#startBtn'); await p.waitForTimeout(300);
  check('マウスで描いた 24m 直線で演技フェーズへ', await p.evaluate(() => __ice.phase()) === 'perf');
  await p.evaluate(() => __ice.pause(true));
  const plan = await p.evaluate(() => {
    const pr = __ice.prog(), an = pr.an, j = an.elements.find(e => e.type === 'jump'), a = pr.pieces.find(x => x.kind === 'air' && x.jump === 'A'), w = pr.telops.find(x => an.elements[x.el] === j);
    return { dur: pr.duration, len: an.lines[0].len, name: j.name, rot: j.rot, base: j.base, goe: j.goe, air: { t0: a.t0, t1: a.t1, rot: a.rot }, resultAt: w.resultAt };
  });
  console.log(`    描いた直線の計測長 ${plan.len}m → ${plan.name}（rot ${plan.rot}・基礎点 ${plan.base}・GOE ${plan.goe}）`);
  check('（前提）描いた直線の計測長が 21m 以上（v11 なら 4回転アクセルになる長さ）', plan.len >= 21, `${plan.len}m`);
  let tl = await seekTel((plan.air.t0 + plan.air.t1) / 2);
  check('[画面] 滞空中テロップ =「トリプルアクセル」（4 回転にならない）', tl.show && tl.nm === 'トリプルアクセル', JSON.stringify(tl));
  await shot('22_v12_long_axel_air');
  // 空中の回転量：滞空の始め・終わりの体の向き（spin）の差 = 3.5 回転（v11 のトリプルアクセルと同じ動き）
  const s0 = await p.evaluate(t => __ice.seek(t), plan.air.t0 + 1e-3), s1 = await p.evaluate(t => __ice.seek(t), plan.air.t1 - 1e-3);
  const turns = (s1.spin - s0.spin) / TAU;
  check('[画面の状態] 空中の回転量 ≈ 3.5 回転（4.5 回転ではない）', Math.abs(turns - 3.5) < 0.05 && plan.air.rot === 3.5, `${turns.toFixed(3)} 回転（滞空 ${(plan.air.t1 - plan.air.t0).toFixed(2)} 秒）`);
  tl = await seekTel(plan.resultAt + 0.4);
  check('[画面] 着氷後テロップ =「トリプルアクセル」＋基礎点 8.00・GOE', tl.show && tl.nm === 'トリプルアクセル' && tl.sb === '8.00' && /GOE/.test(tl.goe), JSON.stringify(tl));
  await shot('22_v12_long_axel_landed');
  {
    const hits = []; let n = 0;
    for (let t = 0; t <= plan.dur; t += 0.25) { await p.evaluate(x => __ice.seek(x), t); n++; if (/4回転/.test(await p.evaluate(visText))) hits.push(t.toFixed(2)); }
    check(`[画面] 演技全体（${plan.dur.toFixed(1)} 秒）0.25 秒刻み ${n} 点：表示文字に「4回転」が一度も出ない`, hits.length === 0, hits.join(','));
  }
  await p.evaluate(x => { __ice.seek(x); __ice.pause(false); }, plan.dur - 0.3);
  await p.waitForFunction(() => __ice.phase() === 'result', null, { timeout: 30000 }); await p.waitForTimeout(600);
  let rows = await resultRows(); rows.forEach(r => console.log('      ' + r.join(' | ')));
  check('[画面] 結果画面：1 行目 = トリプルアクセル・基礎点 8.00・特別な注記なし、「4回転アクセル」なし', rows.length === 1 && rows[0][1] === 'トリプルアクセル' && rows[0][3] === '8.00' && !(await p.evaluate(visText)).includes('4回転アクセル'), rows[0] && rows[0].join(' | '));
  await shot('22_v12_long_axel_result');

  // ---------- 2) 長い直線 7 本：A=3A、Lz=4Lz（対照） ----------
  await p.evaluate(q => { __ice.startWith(q); __ice.pause(true); }, sevenTrace()); await p.waitForTimeout(300);
  const airs = await p.evaluate(() => { const pr = __ice.prog(); return { dur: pr.duration, a: pr.pieces.filter(x => x.kind === 'air').map(x => ({ j: x.jump, t: (x.t0 + x.t1) / 2, rot: x.rot })) }; });
  check('（前提）滞空 7 つ = A, Lz, F, Lo, S, T, A（回転 3.5, 4, 4, 4, 4, 4, 3.5）', airs.a.map(x => x.j).join() === 'A,Lz,F,Lo,S,T,A' && airs.a.map(x => x.rot).join() === '3.5,4,4,4,4,4,3.5', airs.a.map(x => x.j + x.rot).join(' '));
  const want = ['トリプルアクセル', '4回転ルッツ', '4回転フリップ', '4回転ループ', '4回転サルコウ', '4回転トウループ', 'トリプルアクセル'], got = [];
  for (let i = 0; i < airs.a.length; i++) { got.push((await seekTel(airs.a[i].t)).nm); if (i === 1) await shot('22_v12_seven_4Lz_air'); if (i === 6) await shot('22_v12_seven_3A_second_air'); }
  check('[画面] 7 本の滞空中テロップ = トリプルアクセル / 4回転ルッツ / 4回転フリップ / 4回転ループ / 4回転サルコウ / 4回転トウループ / トリプルアクセル', got.join() === want.join(), got.join(' / '));
  await p.evaluate(() => __ice.result()); await p.waitForTimeout(600);
  rows = await resultRows(); rows.forEach(r => console.log('      ' + r.join(' | ')));
  const jr = rows.filter(r => /アクセル|ルッツ|フリップ|ループ|サルコウ|トウループ/.test(r[1]));
  check('[画面] 結果画面：アクセル 2 行はトリプルアクセル（8.00 / 後半は既存書式で「8.80×1.1」）、他の 5 行は 4回転', jr.length === 7 && /^トリプルアクセル/.test(jr[0][1]) && /^トリプルアクセル/.test(jr[6][1]) && jr.slice(1, 6).every(r => /^4回転/.test(r[1])) && jr[0][3] === '8.00' && jr[6][3] === '8.80×1.1', jr.map(r => r[1] + ':' + r[3]).join(' / '));
  await p.evaluate(() => { document.getElementById('tblWrap').scrollTop = 0; }); await p.waitForTimeout(300);
  await shot('22_v12_seven_result');

  // ---------- 3) コンビの先頭がアクセル ----------
  await p.evaluate(q => { __ice.startWith(q); __ice.pause(true); }, comboTrace()); await p.waitForTimeout(300);
  const ca = await p.evaluate(() => { const pr = __ice.prog(); const a = pr.pieces.find(x => x.kind === 'air' && x.part === 0); return (a.t0 + a.t1) / 2; });
  tl = await seekTel(ca);
  check('[画面] コンビ先頭の滞空中テロップ =「トリプルアクセル＋ダブルトウループ＋ダブルループ」', tl.show && tl.nm === 'トリプルアクセル＋ダブルトウループ＋ダブルループ', JSON.stringify(tl));
  await shot('22_v12_combo_3A_air');

  check('ページエラー・console.error なし', errors.length === 0, errors.join(' | '));
  await b.close();
  console.log(fail ? `\n${fail} FAIL` : '\nALL PASS');
  process.exit(fail ? 1 : 0);
})();
