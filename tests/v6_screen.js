// v6：上限 300m・後半ボーナス・GOE の画面テスト（Playwright）： node tests/v6_screen.js → shots/18_v6_*.png
// v7：上限 350m に更新（[v7更新]）。322m 軌跡をマウスで描く確認を追加（[v7追加]）→ shots/19_v7_*.png
// v13：上限 500m に更新（[v13更新]）。上限確認の楕円を約 5 周（≈590m）に延長
//  1) 「上手い」検証用軌跡（約 297m）をマウスドラッグで実際に描く → 260m を超えても打ち切られない・長さ表示
//  2) 350m を超えてドラッグしても 350m で止まること（上限表示）。v7：322m 軌跡が切られず解析されること
//  3) 実クリックで演技スタート → 演技中のテロップに GOE が小さく出る
//  4) 結果画面：GOE 列・後半×1.1 注記・合計が表示と計算で一致
const path = require('path'), fs = require('fs');
const { chromium } = require('./pw.js');
const { goodTrace, trace320 } = require('./traces_v6.js');
const OUT = path.resolve(__dirname, '../shots'); fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '../index.html') + '?debug';
let fail = 0; const errors = [];
const check = (n, ok, d) => { if (!ok) fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? '  ' + d : ''}`); };
const num = t => parseFloat(String(t).replace('−', '-').replace('+', ''));
const r2 = v => Math.round(v * 100) / 100;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 2 });
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { await p.screenshot({ path: path.join(OUT, n + '.png') }); console.log('    [shot] ' + n + '.png'); };
  await p.goto(URL); await p.waitForFunction(() => window.__ice); await p.waitForTimeout(800);

  async function drag(pts, keepDown) {
    const scr = await p.evaluate(qs => qs.map(q => __ice.toScreen(q)), pts);
    await p.mouse.move(scr[0].x, scr[0].y); await p.mouse.down();
    for (let i = 1; i < scr.length; i++) await p.mouse.move(scr[i].x, scr[i].y);
    if (!keepDown) await p.mouse.up();
    return scr.length;
  }

  // ---------- 2) まず上限の確認：500m を超える線（楕円を約 5 周 ≈ 590m）を描いて 500m で止まるか ----------
  await p.click('#goDraw'); await p.waitForTimeout(300);
  const lenTxt0 = await p.evaluate(() => document.getElementById('lenTxt').textContent);
  check('[v13更新] 描く画面の長さ表示に上限 500m が出る（描く前）', /上限 500m/.test(lenTxt0) && !/350/.test(lenTxt0), JSON.stringify(lenTxt0));
  const ell = []; for (let i = 0; i <= 1500; i++) { const t = 10 * Math.PI * i / 1500; ell.push({ x: 11 * Math.cos(t), y: 25 * Math.sin(t) }); }
  let ellLen = 0; for (let i = 1; i < ell.length; i++) ellLen += Math.hypot(ell[i].x - ell[i - 1].x, ell[i].y - ell[i - 1].y);
  await drag(ell, true);
  await p.waitForTimeout(200);
  const cap = await p.evaluate(() => ({ len: __ice.L.polyLength(__ice.path()), txt: document.getElementById('lenTxt').textContent, max: __ice.L.P.MAX_LEN }));
  check('[v13更新] 約 ' + ellLen.toFixed(0) + 'm ぶんドラッグ（指を離す前）→ 描いた線は 500m で止まる（499〜500m）・表示「（上限 500m）」', ellLen > 540 && cap.max === 500 && cap.len <= 500 && cap.len > 499 && /（上限 500m）/.test(cap.txt), `${cap.len.toFixed(1)}m 表示="${cap.txt}"`);
  await shot('19_v13_draw_cap500');
  await p.mouse.up(); await p.waitForTimeout(200);
  const capUp = await p.evaluate(() => ({ len: __ice.L.polyLength(__ice.path()), txt: document.getElementById('lenTxt').textContent, dim: document.getElementById('startBtn').classList.contains('dim') }));
  check('[v13更新] 指を離した後も 500m のまま・表示「（上限 500m）」・スタート有効', capUp.len <= 500 && capUp.len > 499 && /（上限 500m）/.test(capUp.txt) && !capUp.dim, `${capUp.len.toFixed(1)}m 表示="${capUp.txt}"`);

  // ---------- v7：約 322m の軌跡をマウスで描く → 途中で切られず解析される ----------
  await p.click('#redrawBtn'); await p.waitForTimeout(200);
  const h = trace320();
  await drag(h.filter((q, i, a) => i % 2 === 0 || i === a.length - 1));
  await p.waitForTimeout(300);
  const d3 = await p.evaluate(() => { const L = __ice.L, pa = __ice.path(), an = L.analyze(pa); return { len: L.polyLength(pa), alen: an.length, ok: an.ok, txt: document.getElementById('lenTxt').textContent, dim: document.getElementById('startBtn').classList.contains('dim'), total: an.total, past: an.elements.filter(e => e.i0 * L.P.STEP > 300).map(e => `${e.name}:${e.status}:${e.points}@${(e.i0 * L.P.STEP).toFixed(1)}m`) }; });
  check('[v7追加] 約 322m の軌跡をマウスで描画：300m を超えても打ち切られない（315〜350m）・表示は「上限 500m」のまま（上限到達表示なし）・スタート有効', d3.len > 315 && d3.len < 349 && /　上限 500m/.test(d3.txt) && !/（上限/.test(d3.txt) && !d3.dim, `${d3.len.toFixed(1)}m 表示="${d3.txt}"`);
  check('[v7追加] 描いた 322m 級の線が全長解析され、300m より先のトリプルアクセルも成功判定', d3.ok && Math.abs(d3.alen - d3.len) < 2.5 && d3.past.length === 1 && /^トリプルアクセル:ok:/.test(d3.past[0]), `解析長 ${d3.alen}m / 300m 以降: ${d3.past.join(', ')} / 計 ${d3.total}`);
  await shot('19_v7_draw_322m');

  // ---------- 1) 検証用軌跡（約 297m）を描き直す ----------
  await p.click('#redrawBtn'); await p.waitForTimeout(200);
  const g = goodTrace();
  const nMoves = await drag(g.filter((q, i, a) => i % 2 === 0 || i === a.length - 1));
  await p.waitForTimeout(300);
  const drawn = await p.evaluate(() => { const L = __ice.L, pa = __ice.path(), an = L.analyze(pa); return { len: L.polyLength(pa), txt: document.getElementById('lenTxt').textContent, dim: document.getElementById('startBtn').classList.contains('dim'), total: an.total, els: an.elements.map(e => `${e.name}:${e.status}:${e.baseValue}${e.bonus ? '(×1.1)' : ''}:${e.goe}`) }; });
  check('[v7更新] 約 297m の検証用軌跡をマウスで描画：260m を超えても打ち切られない（≥ 290m・上限 500m 以内）・スタート有効', drawn.len > 290 && drawn.len <= 500 && !drawn.dim, `${nMoves} 回の移動 → ${drawn.len.toFixed(1)}m 表示="${drawn.txt}"`);
  console.log('    描いた線の解析: ' + drawn.els.join(' / ') + ` 計 ${drawn.total}`);
  // v12：1 要素目が 4A+2T → 3A+2T（アクセルはトリプルまで）になり 82.60 → 78.60。80 点超の目安は下回る
  check('[v12更新] マウスで描いた線の合計 = 78.60（v11 は 82.60。差 −4.00 は 1 要素目のアクセル上限）', drawn.total === 78.6, `${drawn.total}`);
  await shot('18_v6_draw_297m');

  // ---------- 3) 演技：テロップの GOE ----------
  await p.click('#startBtn'); await p.waitForTimeout(300);
  check('演技フェーズへ遷移', await p.evaluate(() => __ice.phase()) === 'perf');
  await p.evaluate(() => __ice.pause(true));
  const plan = await p.evaluate(() => {
    const pr = __ice.prog(), an = pr.an, ei = an.elements.findIndex(e => e.bonus && e.type === 'jump' && e.status === 'ok');
    const tw = pr.telops.find(w => w.el === ei && w.resultAt != null);
    const sp = pr.telops.find(w => an.elements[w.el].type === 'spin');
    return { dur: pr.duration, total: an.total, bonusEl: ei, bonusName: an.elements[ei].name, tLanded: tw.resultAt + 0.4, tSpin: (sp.t0 + sp.t1) / 2, n: an.elements.length };
  });
  await p.evaluate(x => __ice.seek(x), plan.tLanded); await p.waitForTimeout(900);
  const tel = await p.evaluate(() => ({ show: document.getElementById('telop').classList.contains('show'), nm: document.getElementById('telopNm').textContent, sb: document.getElementById('telopSb').textContent, goe: document.getElementById('telopGoe').textContent }));
  const exp = await p.evaluate(i => { const e = __ice.prog().an.elements[i]; return { sb: e.baseValue.toFixed(2), goe: 'GOE ' + (e.goe > 0 ? '+' : '') + e.goe.toFixed(2) + ' · 後半×1.1' }; }, plan.bonusEl);
  check('[画面] 後半のジャンプ着氷後テロップ：基礎点（×1.1 後）と「GOE +x.xx · 後半×1.1」が小さく出る', tel.show && tel.nm === plan.bonusName && tel.sb === exp.sb && tel.goe === exp.goe, JSON.stringify(tel));
  await shot('18_v6_telop_goe_bonus');
  await p.evaluate(x => __ice.seek(x), plan.tSpin); await p.waitForTimeout(900);
  const telS = await p.evaluate(() => ({ nm: document.getElementById('telopNm').textContent, sb: document.getElementById('telopSb').textContent, goe: document.getElementById('telopGoe').textContent }));
  check('[v8更新][画面] スピンのテロップにも GOE（後半注記なし）・名前は 1 つ目のスピン＝キャメルスピン', telS.nm === 'キャメルスピン' && /^GOE [+±−]?\d\.\d\d$/.test(telS.goe), JSON.stringify(telS));
  await shot('18_v6_telop_goe_spin');

  // ---------- 4) 結果画面 ----------
  await p.evaluate(x => { __ice.seek(x); __ice.pause(false); }, plan.dur - 0.3);
  await p.waitForFunction(() => __ice.phase() === 'result', null, { timeout: 30000 });
  await p.waitForTimeout(600);
  const res = await p.evaluate(() => {
    const an = __ice.prog().an;
    return {
      head: [...document.querySelectorAll('#tbl thead th')].map(th => th.innerText.trim()),
      total: document.getElementById('total').innerText.replace(/\s+/g, ''),
      rows: [...document.querySelectorAll('#tbody tr')].map(r => ({ td: [...r.querySelectorAll('td')].map(td => td.innerText.replace(/\s+/g, '')), bonusNote: !!r.querySelector('.bonus'), x11: !!r.querySelector('td.bv small') })),
      an: an.elements.map(e => ({ name: e.name, status: e.status, baseValue: e.baseValue, goe: e.goe, points: e.points, bonus: e.bonus })), anTotal: an.total
    };
  });
  check('[画面] 結果の表の列：要素／判定／基礎点／GOE／得点', JSON.stringify(res.head) === JSON.stringify(['', '要素', '判定', '基礎点', 'GOE', '得点']), JSON.stringify(res.head));
  let rowOK = res.rows.length === res.an.length, bad = '';
  res.rows.forEach((r, i) => {
    const e = res.an[i]; if (!e) { rowOK = false; return; }
    const bv = num(r.td[3]), goe = r.td[4] === '—' ? 0 : num(r.td[4]), pt = num(r.td[5]);
    const good = bv === e.baseValue && goe === e.goe && pt === e.points && r2(bv + goe) === pt && r.bonusNote === e.bonus && r.x11 === e.bonus;
    if (!good) { rowOK = false; bad = JSON.stringify({ row: r, el: e }); }
    console.log(`      ${r.td.join(' | ')}${r.bonusNote ? '  ← 後半注記' : ''}`);
  });
  check('[画面] 各行：基礎点列・GOE 列・得点列が解析値と一致し、得点 = 基礎点＋GOE', rowOK, bad || `${res.rows.length} 行`);
  const nB = res.rows.filter(r => r.bonusNote).length;
  check('[画面] 「後半×1.1」注記（要素名の下）と基礎点の「×1.1」が後半ボーナス対象の 3 要素にだけ付く', nB === 3 && res.an.filter(e => e.bonus).length === 3, `注記 ${nB} 行`);
  const sumPts = r2(res.rows.reduce((s, r) => s + num(r.td[5]), 0)), sumBG = r2(res.rows.reduce((s, r) => s + num(r.td[3]) + (r.td[4] === '—' ? 0 : num(r.td[4])), 0));
  check('[v12更新] [画面] 合計点表示 = Σ得点列 = Σ(基礎点列＋GOE 列) = 解析の合計（78.60。v11 は 82.60）', res.total.startsWith(res.anTotal.toFixed(2)) && sumPts === res.anTotal && sumBG === res.anTotal && res.anTotal === 78.6, `表示 ${res.total} / Σ得点 ${sumPts} / Σ(基礎点+GOE) ${sumBG} / 解析 ${res.anTotal}`);
  check('[画面] コレオの得点に「+」接頭辞が付かない（GOE 列導入で廃止）', res.rows.filter(r => r.td[1].startsWith('コレオ')).every(r => !r.td[5].startsWith('+')), JSON.stringify(res.rows.filter(r => r.td[1].startsWith('コレオ')).map(r => r.td)));
  await shot('18_v6_result_top');
  await p.evaluate(() => { const w = document.getElementById('tblWrap'); w.scrollTop = w.scrollHeight; }); await p.waitForTimeout(300);
  await shot('18_v6_result_bottom');
  const fit = await p.evaluate(() => { const t = document.getElementById('tbl').getBoundingClientRect(), w = document.getElementById('tblWrap').getBoundingClientRect(); return { tw: t.width, ww: w.width }; });
  check('[画面] 6 列の表が横にはみ出さない（390px 幅）', fit.tw <= fit.ww + 0.5, JSON.stringify(fit));

  check('ページエラー・console.error なし', errors.length === 0, errors.slice(0, 5).join(' | '));
  await b.close();
  console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
