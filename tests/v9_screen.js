// v9：4 回転ジャンプの表示名「4回転」の画面テスト（Playwright）： node tests/v9_screen.js → shots/21_v9_*.png
//  1) 4 回転ジャンプを含む「上手い」検証用軌跡（v12：3A+2T / 4Lz+2T / 4Lo。アクセルはトリプルまで）をマウスで描き、実クリックで演技スタート
//  2) テロップ：コンビ滞空中・着氷後、単独 4Lo の着氷後を撮影し、表示文字列を確認
//  3) 演技全体を 0.25 秒刻みでシークし、画面に出ている文字（innerText）に「クワッド」が一度も出ないこと
//  4) 実再生で結果画面へ → 要素名に「4回転…」、画面全体に「クワッド」なし
//  5) 急カーブ直後の 4 回転（格下げ・転倒）の軌跡：テロップの試技名と結果画面の注記
const path = require('path'), fs = require('fs');
const { chromium } = require('./pw.js');
const { L, goodTrace, turtle } = require('./traces_v6.js');
// 2026-11-29：結果画面の得点の比較相手を v8_backup の logic から現行の src/logic.js に変更（backup は VM 側にのみあり、Mac mini には無い）
const OUT = path.resolve(__dirname, '../shots'); fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '../index.html') + '?debug';
let fail = 0; const errors = [];
const check = (n, ok, d) => { if (!ok) fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? '  ' + d : ''}`); };
const visText = () => document.body.innerText; // 表示中の要素のみ（display:none は含まれない）

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 2 });
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { await p.screenshot({ path: path.join(OUT, n + '.png') }); console.log('    [shot] ' + n + '.png'); };
  const tel = () => p.evaluate(() => ({ show: document.getElementById('telop').classList.contains('show'), lab: document.getElementById('telopLab').textContent, nm: document.getElementById('telopNm').textContent, sb: document.getElementById('telopSb').textContent, goe: document.getElementById('telopGoe').textContent }));
  await p.goto(URL); await p.waitForFunction(() => window.__ice); await p.waitForTimeout(800);

  // ---------- 1) 描いて演技スタート ----------
  await p.click('#goDraw'); await p.waitForTimeout(300);
  const g = goodTrace(), pts = g.filter((q, i, a) => i % 2 === 0 || i === a.length - 1);
  const scr = await p.evaluate(qs => qs.map(q => __ice.toScreen(q)), pts);
  await p.mouse.move(scr[0].x, scr[0].y); await p.mouse.down();
  for (let i = 1; i < scr.length; i++) await p.mouse.move(scr[i].x, scr[i].y);
  await p.mouse.up(); await p.waitForTimeout(300);
  await p.click('#startBtn'); await p.waitForTimeout(300);
  check('マウスで描いた軌跡で演技フェーズへ', await p.evaluate(() => __ice.phase()) === 'perf');
  await p.evaluate(() => __ice.pause(true));
  const plan = await p.evaluate(() => {
    const pr = __ice.prog(), an = pr.an;
    return { dur: pr.duration, names: an.elements.map(e => e.name),
      jt: pr.telops.filter(w => an.elements[w.el].type === 'jump').map(w => ({ t0: w.t0, t1: w.t1, resultAt: w.resultAt, text: w.text, combo: !!w.combo })),
      airs: pr.pieces.filter(x => x.kind === 'air').map(x => ({ t0: x.t0, t1: x.t1 })) };
  });
  console.log('    描いた線の要素: ' + plan.names.join(' / '));
  // v12：アクセルはトリプルまで → 1 要素目は 3A+2T。4 回転は 4Lz+2T / 4Lo の 2 つ
  check('[v12更新] 描いた線に 4 回転ジャンプ 2 つ（4Lz+2T / 4Lo）＋ 1 要素目は 3A+2T（4回転アクセルなし）', ['トリプルアクセル＋ダブルトウループ', '4回転ルッツ＋ダブルトウループ', '4回転ループ'].every(n => plan.names.includes(n)) && !plan.names.some(n => /4回転アクセル/.test(n)), plan.names.filter(n => /4回転|アクセル/.test(n)).join(' / '));

  // ---------- 2) テロップ ----------
  const airIn = w => plan.airs.find(a => a.t0 >= w.t0 && a.t1 <= w.t1);
  const seekTel = async t => { await p.evaluate(x => __ice.seek(x), t); await p.waitForTimeout(800); return tel(); };
  const c1 = plan.jt.find(w => w.text === 'トリプルアクセル＋ダブルトウループ'), a1 = airIn(c1);
  let tl = await seekTel((a1.t0 + a1.t1) / 2);
  check('[v12更新] [画面] 3A+2T 1 つ目の滞空中：テロップ「トリプルアクセル＋ダブルトウループ」', tl.show && tl.nm === 'トリプルアクセル＋ダブルトウループ', JSON.stringify(tl));
  await shot('21_v9_telop_3A_air');
  tl = await seekTel(c1.resultAt + 0.4);
  check('[v12更新] [画面] 3A+2T 着氷後：同じ名前＋基礎点・GOE', tl.show && tl.nm === 'トリプルアクセル＋ダブルトウループ' && /\d\.\d\d/.test(tl.sb), JSON.stringify(tl));
  await shot('21_v9_telop_3A_landed');
  const c2 = plan.jt.find(w => w.text === '4回転ルッツ＋ダブルトウループ');
  tl = await seekTel(c2.resultAt + 0.4);
  check('[画面] 4Lz+2T 着氷後：テロップ「4回転ルッツ＋ダブルトウループ」', tl.show && tl.nm === '4回転ルッツ＋ダブルトウループ', JSON.stringify(tl));
  await shot('21_v9_telop_4Lz_landed');
  const s1 = plan.jt.find(w => w.text === '4回転ループ'), as1 = airIn(s1);
  tl = await seekTel((as1.t0 + as1.t1) / 2);
  check('[画面] 単独 4Lo 滞空中：テロップ「4回転ループ」', tl.show && tl.nm === '4回転ループ', JSON.stringify(tl));
  await shot('21_v9_telop_4Lo_air');

  // ---------- 3) 演技全体のスイープ ----------
  {
    let hits = [], n = 0, seen4 = new Set();
    for (let t = 0; t <= plan.dur; t += 0.25) {
      await p.evaluate(x => __ice.seek(x), t); n++;
      const s = await p.evaluate(visText);
      if (s.includes('クワッド')) hits.push(t.toFixed(2));
      (s.match(/4回転[^\s＋]*/g) || []).forEach(m => seen4.add(m));
    }
    check(`[画面] 演技全体（${plan.dur.toFixed(1)} 秒）を 0.25 秒刻み ${n} 点でシーク：表示文字に「クワッド」なし`, hits.length === 0, hits.length ? 'hit@' + hits.join(',') : '表示された 4回転表記: ' + [...seen4].join(' / '));
  }

  // ---------- 4) 実再生で結果画面へ ----------
  await p.evaluate(x => { __ice.seek(x); __ice.pause(false); }, plan.dur - 0.3);
  await p.waitForFunction(() => __ice.phase() === 'result', null, { timeout: 30000 });
  await p.waitForTimeout(600);
  const rows = await p.evaluate(() => [...document.querySelectorAll('#tbody tr')].map(r => [...r.querySelectorAll('td')].map(td => td.innerText.replace(/\s+/g, ''))));
  rows.forEach(r => console.log('      ' + r.join(' | ')));
  const nm = rows.map(r => r[1]);
  check('[v12更新] [画面] 結果画面：1 = トリプルアクセル＋ダブルトウループ、3 = 4回転ルッツ＋ダブルトウループ、6 = 4回転ループ（後半×1.1）', /^トリプルアクセル＋ダブルトウループ/.test(nm[0]) && /^4回転ルッツ＋ダブルトウループ/.test(nm[2]) && /^4回転ループ/.test(nm[5]), [nm[0], nm[2], nm[5]].join(' / '));
  const total = await p.evaluate(() => document.getElementById('total').innerText.replace(/\s+/g, ''));
  const drawnPath = await p.evaluate(() => __ice.path()), refAn = L.analyze(drawnPath);
  const refRows = refAn.elements.map(e => (e.points < 0 ? '−' : '') + Math.abs(e.points).toFixed(2));
  check('[画面] 結果画面の合計・各行の得点 = 同じ描画軌跡を Node 側の src/logic.js で解析した値', total.startsWith(refAn.total.toFixed(2)) && rows.length === refRows.length && rows.every((r, i) => r[5] === refRows[i]), `画面 ${total} / logic ${refAn.total.toFixed(2)}`);
  check('[画面] 結果画面の表示文字に「クワッド」なし', !(await p.evaluate(visText)).includes('クワッド'));
  await p.evaluate(() => { document.getElementById('tblWrap').scrollTop = 0; }); await p.waitForTimeout(300);
  await shot('21_v9_result_top');
  await p.evaluate(() => { const w = document.getElementById('tblWrap'); w.scrollTop = w.scrollHeight; }); await p.waitForTimeout(300);
  check('[画面] 結果画面（下までスクロール後）も「クワッド」なし', !(await p.evaluate(visText)).includes('クワッド'));
  await shot('21_v9_result_bottom');

  // ---------- 5) 格下げ・転倒（試技名・注記） ----------
  const cases = [
    // v12：1 つ目＝アクセルはトリプルまでなので、4 回転の格下げ・転倒は 2 つ目＝ルッツ（1 つ目は 12m のトリプルアクセル）で確認する
    ['downgrade', turtle(6, 0, -105).fwd(12).turn(5, 160).fwd(4).corner(90).fwd(23).turn(6, 180).pts, '格下げ', '4回転ルッツ', /4回転ルッツ→トリプルルッツに格下げ/],
    ['fall', turtle(6, 0, -105).fwd(12).turn(5, 160).fwd(4).corner(150).fwd(23).turn(6, -90).pts, '転倒', '4回転ルッツ', /急カーブ直後の4回転ルッツ：転倒/],
  ];
  for (const [key, tr, lab, resName, noteRe] of cases) {
    await p.evaluate(q => { __ice.startWith(q); __ice.pause(true); }, tr); await p.waitForTimeout(300);
    const w = await p.evaluate(() => { const pr = __ice.prog(); const a = pr.pieces.find(x => x.kind === 'air' && x.jump === 'Lz'); return { t: (a.t0 + a.t1) / 2 }; });
    tl = await seekTel(w.t);
    check(`[v12更新] [画面] ${lab}の軌跡：ルッツの滞空中テロップ = 試技名「${resName}」`, tl.show && tl.nm === resName, JSON.stringify(tl));
    await shot(`21_v9_${key}_telop_air`);
    const sweep = []; const dur = await p.evaluate(() => __ice.prog().duration);
    for (let t = 0; t <= dur; t += 0.25) { await p.evaluate(x => __ice.seek(x), t); if ((await p.evaluate(visText)).includes('クワッド')) sweep.push(t.toFixed(2)); }
    check(`[画面] ${lab}の軌跡：演技中の表示文字に「クワッド」なし（0.25 秒刻み）`, sweep.length === 0, sweep.join(','));
    await p.evaluate(() => __ice.result()); await p.waitForTimeout(600);
    const r = await p.evaluate(() => [...document.querySelectorAll('#tbody tr')].map(r => r.querySelectorAll('td')[1].innerText.replace(/\s+/g, '')));
    console.log('      結果: ' + r.join(' / '));
    const rz = r.find(x => x.startsWith(resName)) || '';
    check(`[v12更新] [画面] ${lab}の結果画面：要素名（試技名）「${resName}」＋注記 ${noteRe.source}、「クワッド」なし（1 行目は 3A）`, r.length === 3 && r[0].startsWith('トリプルアクセル') && noteRe.test(rz) && !(await p.evaluate(visText)).includes('クワッド'), r.join(' / '));
    await shot(`21_v9_${key}_result`);
  }

  check('ページエラー・console.error なし', errors.length === 0, errors.join(' | '));
  await b.close();
  console.log(fail ? `\n${fail} FAIL` : '\nALL PASS');
  process.exit(fail ? 1 : 0);
})();
