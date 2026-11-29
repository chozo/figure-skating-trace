// v5：コンビネーションの画面テスト（Playwright）： node tests/combo_screen.js → shots/17_*.png
//  検証用軌跡（14m → 8m → 8m → 12m、それぞれ前の直線から 8m 以内）をマウスドラッグで実際に描き、実クリックで演技スタート。
//  期待：トリプルアクセル＋ダブルトウループ＋ダブルループ（3 連結で打ち止め）→ 4 本目は単独判定でトリプルルッツ。
//  17_combo_strip_a.png / _b.png  着氷 → 間を置かず次の踏切 → … → 最後の着氷ポーズ の連続コマ（0.1 秒間隔。上＝ゲームカメラ、下＝進行方向の右側から）
//  17_combo_telop_*.png           コンビ中のテロップ（連結名）・着氷後の合計点
//  17_combo_result.png            結果画面（コンビは 1 行・「＋」連結・合計点）
const path = require('path'), fs = require('fs');
const { chromium } = require('./pw.js');
const OUT = path.resolve(__dirname, '../shots'); fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '../index.html') + '?debug';
let fail = 0; const errors = [];
const check = (n, ok, d) => { if (!ok) fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? '  ' + d : ''}`); };
const isBack = d => d >= 150 && d <= 210;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 2 });
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { await p.screenshot({ path: path.join(OUT, n + '.png') }); console.log('    [shot] ' + n + '.png'); };
  await p.goto(URL); await p.waitForFunction(() => window.__ice); await p.waitForTimeout(800);

  // 検証用軌跡（tests/combo.test.js (d) と同じ）
  const trace = await p.evaluate(() => {
    const L = __ice.L, { line, arc } = L.gen, P = (x, y) => ({ x, y });
    function turtle(x, y, hDeg) { const pts = [P(x, y)]; let h = hDeg * Math.PI / 180; const T = { pts, fwd(len) { const a = pts[pts.length - 1]; line(a, P(a.x + len * Math.cos(h), a.y + len * Math.sin(h)), pts); return T; }, turn(r, deg) { const a = pts[pts.length - 1], sg = Math.sign(deg), c = P(a.x - sg * r * Math.sin(h), a.y + sg * r * Math.cos(h)); const a0 = Math.atan2(a.y - c.y, a.x - c.x); arc(c, r, a0, a0 + deg * Math.PI / 180, pts); h += deg * Math.PI / 180; return T; } }; return T; }
    return turtle(-9, 27, -90).fwd(11).turn(6, 30).fwd(8).turn(6, -30).fwd(8).turn(6, 30).fwd(12).turn(6, -60).turn(6, -60).pts;
  });
  // 実際の描画：タイトル →「描く」→ マウスドラッグ →「演技スタート」
  await p.click('#goDraw'); await p.waitForTimeout(300);
  const pts = trace.filter((q, i, a) => i % 2 === 0 || i === a.length - 1);
  const s0 = await p.evaluate(q => __ice.toScreen(q), pts[0]);
  await p.mouse.move(s0.x, s0.y); await p.mouse.down();
  for (let i = 1; i < pts.length; i++) { const s = await p.evaluate(q => __ice.toScreen(q), pts[i]); await p.mouse.move(s.x, s.y, { steps: 2 }); }
  await p.mouse.up(); await p.waitForTimeout(300);
  const drawn = await p.evaluate(() => { const L = __ice.L, a = L.analyze(__ice.path()); return a.elements.map(e => e.name + ':' + e.status + ':' + e.base); }); // [v6更新] 得点（GOE 込み）ではなく基礎点で比較
  check('[v6更新] マウスで描いた線の解析：トリプルアクセル＋ダブルトウループ＋ダブルループ（3 連結）、4 本目は単独トリプルルッツ', JSON.stringify(drawn) === JSON.stringify(['トリプルアクセル＋ダブルトウループ＋ダブルループ:ok:11', 'トリプルルッツ:ok:5.9']), drawn.join(', '));
  await p.click('#startBtn'); await p.waitForTimeout(300);
  check('演技フェーズへ遷移', await p.evaluate(() => __ice.phase()) === 'perf');
  await p.evaluate(() => __ice.pause(true));
  const plan = await p.evaluate(() => {
    const pr = __ice.prog(), ps = pr.pieces, airs = ps.filter(x => x.kind === 'air' && x.el === 0), links = ps.filter(x => x.sub === 'link');
    return { airs: airs.map(a => ({ t0: a.t0, t1: a.t1, jump: a.jump })), links: links.map(l => [l.t0, l.t1]), total: pr.an.total, dur: pr.duration };
  });
  check('（前提）コンビの空中区間 3 つ（A・T・Lo）とつなぎ 2 つ', plan.airs.map(a => a.jump).join(',') === 'A,T,Lo' && plan.links.length === 2, plan.airs.map(a => `${a.jump} ${a.t0.toFixed(2)}-${a.t1.toFixed(2)}`).join(' / '));

  // ---------- 連続コマ ----------
  async function frame(t) {
    const st = await p.evaluate(x => __ice.seek(x), t);
    await p.waitForTimeout(90);
    const ps = await p.evaluate(() => __ice.pose());
    const tel = await p.evaluate(() => ({ show: document.getElementById('telop').classList.contains('show'), nm: document.getElementById('telopNm').textContent, sb: document.getElementById('telopSb').textContent, lab: document.getElementById('telopLab').textContent, cam: document.getElementById('camTag').textContent }));
    const c = await p.evaluate(h => __ice.proj(1.0 + h), st.h || 0);
    const W = 170, H = 230;
    const game = (await p.screenshot({ clip: { x: Math.max(0, Math.min(390 - W, c.x - W / 2)), y: Math.max(0, Math.min(693 - H, c.y - H * 0.5)), width: W, height: H } })).toString('base64');
    await p.evaluate(() => __ice.travelView(9, 90, 1.0)); await p.waitForTimeout(50);
    const c2 = await p.evaluate(h => __ice.proj(1.0 + h), st.h || 0);
    const side = (await p.screenshot({ clip: { x: Math.max(0, Math.min(390 - 200, c2.x - 100)), y: Math.max(0, Math.min(693 - 300, c2.y - 150)), width: 200, height: 300 } })).toString('base64');
    return { t, st, ps, tel, game, side, scr: c };
  }
  const A = plan.airs, t0 = A[0].t1 - 0.3, t1 = A[2].t1 + 1.2, DT = 0.1, frames = [];
  for (let t = t0; t <= t1 + 1e-9; t += DT) frames.push(await frame(t));
  const phaseOf = t => { for (let k = 0; k < 3; k++) { if (t >= A[k].t0 && t < A[k].t1) return `空中${k + 1}(${A[k].jump})`; } for (let k = 0; k < 2; k++) if (t >= plan.links[k][0] && t < plan.links[k][1]) return `つなぎ${k + 1}`; return t >= A[2].t1 ? '最後の着氷+' + (t - A[2].t1).toFixed(1) + 's' : ''; };
  frames.forEach(f => {
    f.lab = `t=${f.t.toFixed(2)} ${phaseOf(f.t)}<br>${f.st.kind}/${f.ps.loco || ''} ${f.ps.facingDeg.toFixed(0)}°`;
    f.lab2 = `${f.tel.cam} 高さ${(f.st.h || 0).toFixed(2)}m<br>左足h=${f.ps.footL.h.toFixed(2)} 右足h=${f.ps.footR.h.toFixed(2)}${f.ps.toePick > 0.5 ? ' トウ' : ''}${f.ps.landPose ? ' 着氷ポーズ' : ''}`;
  });
  async function sheet(file, title, fr) {
    const w = 112, h1 = 152, h2 = 224;
    const pg = await b.newPage({ viewport: { width: w * fr.length, height: 420 } });
    await pg.setContent('<body style="margin:0;background:#000;color:#fff;font:9px sans-serif"><div style="padding:3px 6px;font-size:11px">' + title + '</div><div style="display:flex">' +
      fr.map(f => `<div style="width:${w}px;text-align:center;border-right:1px solid #333"><div style="height:24px;color:#ffd56b;line-height:11px">${f.lab}</div><img src="data:image/png;base64,${f.game}" style="width:${w}px;height:${h1}px;display:block;object-fit:cover"><img src="data:image/png;base64,${f.side}" style="width:${w}px;height:${h2}px;display:block;object-fit:cover"><div style="color:#9cf;line-height:11px">${f.lab2}</div></div>`).join('') + '</div></body>');
    await pg.screenshot({ path: path.join(OUT, file), fullPage: true }); await pg.close(); console.log('    [shot] ' + file);
  }
  const half = Math.ceil(frames.length / 2);
  await sheet('17_combo_strip_a.png', `コンビネーション連続コマ（前半・0.1 秒間隔）：3A 着氷 → つなぎ（着氷ポーズを取らず右足で次の踏切へ・左トウ）→ 2T → 着氷 → つなぎ。上＝ゲームカメラ／下＝進行方向の右側から（進行方向は画面左→右）`, frames.slice(0, half));
  await sheet('17_combo_strip_b.png', `コンビネーション連続コマ（後半）：… → 2Lo（トウなしエッジ）→ 最後の着氷でだけ通常の着氷ポーズ（フリーレッグ高く・約 1 秒）`, frames.slice(half));
  console.log('    frames:\n      ' + frames.map(f => `${f.t.toFixed(2)} ${phaseOf(f.t).padEnd(10)} ${f.st.kind}/${(f.ps.loco || '').padEnd(10)} ${f.ps.facingDeg.toFixed(0).padStart(3)}° L.h=${f.ps.footL.h.toFixed(2)} R.h=${f.ps.footR.h.toFixed(2)} toe=${f.ps.toePick.toFixed(2)} land=${f.ps.landPose} cam=${f.tel.cam}`).join('\n      '));

  // 画面に適用した姿勢（__ice.pose = 実際に骨格へ当てた補間後の値）での判定
  const linkF = frames.filter(f => f.ps.loco === 'comboLink');
  check('[画面] つなぎのコマが 2 区間ぶんある（着氷 → 次の踏切の間）', linkF.length >= 3 && plan.links.every(l => frames.some(f => f.t >= l[0] && f.t < l[1])), `${linkF.length} コマ／つなぎ ${plan.links.map(l => (l[1] - l[0]).toFixed(2) + 's').join(', ')}`);
  check('[画面] つなぎ中は後ろ向き・右足が氷上・着氷ポーズなし（フリーレッグ高く上げない：左足 <0.5m）', linkF.every(f => isBack(f.ps.facingDeg) && f.ps.footR.h < 0.04 && !f.ps.landPose && f.ps.footL.h < 0.5), linkF.map(f => `${f.ps.facingDeg.toFixed(0)}°/L${f.ps.footL.h.toFixed(2)}`).join(' '));
  const firstLinkLen = plan.links[0][1] - plan.links[0][0];
  check('[画面] 3A 着氷 → 2T 踏切の間が短い（≤0.5 秒）', firstLinkLen <= 0.5, firstLinkLen.toFixed(2) + 's');
  const before2T = frames.filter(f => f.t < A[1].t0 && f.t > A[1].t0 - 0.12);
  check('[画面] 2T 踏切直前のコマ：左トウをつく（toePick > 0.5・左足が氷の近く）', before2T.length > 0 && before2T.every(f => f.ps.toePick > 0.5 && f.ps.footL.h < 0.1), before2T.map(f => `toe=${f.ps.toePick.toFixed(2)} L.h=${f.ps.footL.h.toFixed(2)}`).join(' '));
  const midLand = frames.filter(f => (f.t >= A[0].t1 && f.t < A[1].t0) || (f.t >= A[1].t1 && f.t < A[2].t0));
  check('[画面] 1・2 つ目の着氷後は着氷ポーズを取らない（全コマ landPose=false）', midLand.length >= 3 && midLand.every(f => !f.ps.landPose), `${midLand.length} コマ`);
  const fin = frames.filter(f => f.t >= A[2].t1 + 0.25 && f.t <= A[2].t1 + 1.05);
  check('[画面] 最後の着氷後 0.25〜1.05 秒は通常の着氷ポーズ（後ろ向き・右足 1 本・左足 ≥0.5m）', fin.length >= 7 && fin.every(f => f.ps.landPose && isBack(f.ps.facingDeg) && f.ps.footR.h < 0.04 && f.ps.footL.h >= 0.5), fin.map(f => f.ps.footL.h.toFixed(2)).join(' '));
  // ゲームカメラでスケーター（腰の高さ）が画面内（左右 15% 以上内側）に映っている。v5 初版ではコンビ全体を 1 構図にしたため画面左端で見切れていた
  const offs = frames.filter(f => !(f.scr.x > 390 * 0.15 && f.scr.x < 390 * 0.85 && f.scr.y > 0 && f.scr.y < 693));
  check('[画面] コンビ中もゲームカメラの画面内にスケーターが映る（全コマで画面の左右 15〜85% に収まる）', offs.length === 0, `x 範囲 ${Math.min(...frames.map(f => f.scr.x)).toFixed(0)}〜${Math.max(...frames.map(f => f.scr.x)).toFixed(0)}px / 390px` + (offs.length ? ` 外れ ${offs.map(f => f.t.toFixed(2)).join(',')}` : ''));
  check('[画面] カメラは 3A 着氷から最後の着氷までローアングルのまま（切り替わらない）', frames.filter(f => f.t < A[2].t1).every(f => f.tel.cam === 'LOW ANGLE'));
  const combTel = frames.filter(f => f.t >= A[0].t1 && f.t < A[2].t1);
  check('[画面] コンビ中のテロップ：連結名「トリプルアクセル＋ダブルトウループ＋ダブルループ」・ラベルに COMBINATION・基礎点はまだ出ない', combTel.every(f => f.tel.show && f.tel.nm === 'トリプルアクセル＋ダブルトウループ＋ダブルループ' && /COMBINATION/.test(f.tel.lab) && f.tel.sb === ''), combTel[0] && JSON.stringify(combTel[0].tel));
  const afterTel = frames.filter(f => f.t >= A[2].t1 + 0.05);
  check('[画面] 最後の着氷後のテロップに合計基礎点 11.00', afterTel.length > 0 && afterTel.every(f => f.tel.sb === '11.00'), afterTel[0] && afterTel[0].tel.sb);

  // テロップの見た目（全画面）
  await p.evaluate(x => __ice.seek(x), (A[1].t0 + A[1].t1) / 2); await p.waitForTimeout(900);
  const box = await p.evaluate(() => { const r = document.getElementById('telopNm').getBoundingClientRect(), bx = document.querySelector('#telop .box').getBoundingClientRect(); return { h: r.height, w: r.width, boxR: bx.right, nmR: r.right, lines: Math.round(r.height / parseFloat(getComputedStyle(document.getElementById('telopNm')).lineHeight)) }; });
  check('[画面] 連結名がテロップの枠内に収まる（はみ出しなし・2 行以内）', box.nmR <= box.boxR + 0.5 && box.lines <= 2, JSON.stringify(box));
  await shot('17_combo_telop_air2');
  await p.evaluate(x => __ice.seek(x), A[2].t1 + 0.4); await p.waitForTimeout(900);
  await shot('17_combo_telop_landed');
  const score = await p.evaluate(() => document.getElementById('scoreV').textContent);
  const g0 = await p.evaluate(() => __ice.prog().an.elements[0].goe);
  check('[v6更新] [画面] 最後の着氷後の HUD スコア = 11.00＋GOE（コンビの合計基礎点＋出来栄え）', score === (11 + g0).toFixed(2), `${score}（GOE ${g0}）`);

  // 実時間でコンビを再生（一時停止解除）してもエラーなく進む
  await p.evaluate(x => { __ice.seek(x); __ice.pause(false); }, A[0].t0 - 0.5);
  await p.waitForTimeout(4000);
  const rt = await p.evaluate(() => __ice.state());
  check('[画面] 実時間再生でコンビ区間を通過（時刻が進む・エラーなし）', rt.t > A[0].t0 - 0.5 + 0.1 && errors.length === 0, `t=${rt.t.toFixed(2)} kind=${rt.kind}`);

  // ---------- 結果画面 ----------
  await p.evaluate(x => __ice.seek(x), plan.dur - 0.5);
  await p.waitForFunction(() => __ice.phase() === 'result', null, { timeout: 20000 });
  await p.waitForTimeout(500);
  const res = await p.evaluate(() => ({ total: document.getElementById('total').innerText, rows: [...document.querySelectorAll('#tbody tr')].map(r => [...r.querySelectorAll('td')].map(td => td.innerText.replace(/\s+/g, ''))) }));
  console.log('    result rows: ' + JSON.stringify(res.rows));
  const cr = res.rows.find(r => /＋/.test(r[1]));
  check('[画面] 結果画面：コンビは 1 行に「トリプルアクセル＋ダブルトウループ＋ダブルループ」・成功・11.00', res.rows.length === 2 && cr && cr[1] === 'トリプルアクセル＋ダブルトウループ＋ダブルループ' && cr[2] === '成功' && cr[3] === '11.00', JSON.stringify(cr));
  // [v6更新] 基礎点列：コンビ 11.00（3A 8.00 + 2T 1.30 + 2Lo 1.70、前半）・3Lz 5.90×1.1 = 6.49（後半）。合計 = Σ得点列 = Σ(基礎点＋GOE)
  const num = t => parseFloat(t.replace('−', '-').replace('+', ''));
  const sumPts = res.rows.reduce((s, r) => s + num(r[5]), 0), sumBG = res.rows.reduce((s, r) => s + num(r[3]) + num(r[4]), 0);
  const lz = res.rows.find(r => r[1].startsWith('トリプルルッツ'));
  check('[v6更新] [画面] 結果画面：基礎点列 = コンビ 11.00＋3Lz 6.49（5.90×1.1、後半注記あり）、合計点 = Σ得点列 = Σ(基礎点＋GOE) = 解析値', lz && lz[3] === '6.49×1.1' && /後半×1\.1/.test(lz[1]) && res.total.startsWith(plan.total.toFixed(2)) && Math.abs(sumPts - plan.total) < 1e-9 && Math.abs(sumBG - plan.total) < 1e-9, `${res.total.replace(/\s+/g, '')} / Σ得点 ${sumPts.toFixed(2)} / Σ(基礎点+GOE) ${sumBG.toFixed(2)} / 3Lz ${lz && lz[3]}`);
  await shot('17_combo_result');

  check('ページエラー・console.error なし', errors.length === 0, errors.slice(0, 5).join(' | '));
  await b.close();
  console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
