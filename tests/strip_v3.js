// v3：ジャンプ・アクセル・クロスオーバーの連続コマ： node tests/strip_v3.js → shots/15_strip_*.png
//  各コマ 2 段：上 = 実際のゲームカメラ（スケーター周辺を切り出し）、下 = 検証用カメラ（進行方向に対して固定の真横。体の向きの前後が分かる）
//  15_strip_jump_flip.png   サンプル軌跡の4回転フリップ：前向き → ターンで後ろ向き → トウつき → 離氷 → 空中 → 後ろ向き着氷＋フリーレッグ高く
//  15_strip_axel.png        サンプル軌跡のトリプルアクセル：前向きのまま踏切（右脚の蹴り上げ）→ 3.5 回転 → 後ろ向き着氷
//  15_strip_salchow.png     検証用 6 ジャンプ軌跡のトリプルサルコウ（エッジジャンプ：トウをつかない）
//  15_strip_crossover.png   サンプル軌跡のカーブ（半径 6m）：クロスオーバー 1 周期強（後方から）
const path = require('path');
const { chromium } = require('./pw.js');
const OUT = path.resolve(__dirname, '../shots');
let fail = 0; const check = (n, ok, d) => { if (!ok) fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? '  ' + d : ''}`); };
const isBack = d => d >= 150 && d <= 210, isFwd = d => d <= 30 || d >= 330;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 2 });
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('file://' + path.resolve(__dirname, '../index.html') + '?debug&auto=demo');
  await p.waitForFunction(() => window.__ice && __ice.prog());
  await p.evaluate(() => __ice.pause(true));

  // 1 コマ撮影：ゲームカメラの切り出し＋進行方向基準の真横（sideAng 90 = 進行方向の右側から、180 = 後ろから）
  async function frame(t, sideAng, sideH, sideDist) {
    const st = await p.evaluate(x => __ice.seek(x), t);
    await p.waitForTimeout(100);
    const ps = await p.evaluate(() => __ice.pose());
    const c = await p.evaluate(h => __ice.proj(1.0 + h), st.h || 0);
    const W = 170, H = 230;
    const game = (await p.screenshot({ clip: { x: Math.max(0, Math.min(390 - W, c.x - W / 2)), y: Math.max(0, Math.min(693 - H, c.y - H * 0.5)), width: W, height: H } })).toString('base64');
    await p.evaluate(a => __ice.travelView(a[2], a[0], a[1]), [sideAng, sideH, sideDist || 9]);
    await p.waitForTimeout(60);
    const c2 = await p.evaluate(h => __ice.proj(1.0 + h), st.h || 0);
    const side = (await p.screenshot({ clip: { x: Math.max(0, Math.min(390 - 200, c2.x - 100)), y: Math.max(0, Math.min(693 - 300, c2.y - 150)), width: 200, height: 300 } })).toString('base64');
    return { st, ps, game, side };
  }
  async function sheet(file, title, frames) {
    const w = 118, h1 = 160, h2 = 236;
    const pg = await b.newPage({ viewport: { width: w * frames.length, height: 400 } });
    await pg.setContent('<body style="margin:0;background:#000;color:#fff;font:9.5px sans-serif"><div style="padding:3px 6px;font-size:11.5px">' + title + '</div><div style="display:flex">' +
      frames.map(f => `<div style="width:${w}px;text-align:center;border-right:1px solid #333"><div style="height:26px;color:#ffd56b;line-height:12px;padding-top:1px">${f.lab}</div><img src="data:image/png;base64,${f.game}" style="width:${w}px;height:${h1}px;display:block;object-fit:cover"><img src="data:image/png;base64,${f.side}" style="width:${w}px;height:${h2}px;display:block;object-fit:cover"><div style="color:#9cf;line-height:12px">${f.lab2}</div></div>`).join('') + '</div></body>');
    await pg.screenshot({ path: path.join(OUT, file), fullPage: true }); await pg.close(); console.log('    [shot] ' + file);
  }
  const fmt = (f, extra) => `${f.st.kind}/${f.ps.loco || ''} 向き${f.ps.facingDeg.toFixed(0)}°`;

  // ---------- ジャンプ（非アクセル）：サンプルの4回転フリップ ----------
  const J = await p.evaluate(() => {
    const pr = __ice.prog(), L = __ice.L, ps = pr.pieces, airs = ps.filter(x => x.kind === 'air');
    const a = airs.find(x => x.jump === 'F'), run = ps[ps.indexOf(a) - 1], tb = run.plan.find(s => s.type === 'turnB');
    const tAt = d => { let lo = run.t0, hi = run.t1; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (L.sampleAt(pr, m).dist < d) lo = m; else hi = m; } return (lo + hi) / 2; };
    return { a: [a.t0, a.t1], end: pr.duration, ts: [tAt(tb.d0 - 0.6), tAt(tb.d0 + (tb.d1 - tb.d0) * 0.35), tAt(tb.d0 + (tb.d1 - tb.d0) * 0.7), tAt(tb.d1 + 0.8), a.t0 - 0.2, a.t0 - 0.03] };
  });
  const jTimes = [...J.ts.map(t => ({ t, ph: 'entry' })), ...[0.2, 0.5, 0.8].map(u => ({ t: J.a[0] + (J.a[1] - J.a[0]) * u, ph: 'air' })), ...[0.05, 0.3, 0.6, 1.0, 1.4].map(dt => ({ t: J.a[1] + dt, ph: 'land' }))];
  const jf = []; const jf0 = await p.evaluate(t => __ice.L.sampleAt(__ice.prog(), t).spin, J.a[0]);
  for (const x of jTimes) {
    const f = await frame(x.t, 90, 1.0); f.ph = x.ph;
    const fr = f.ps.footL, ffoot = f.ps.footR;
    f.lab = `${fmt(f)}<br>${x.ph === 'land' ? '着氷+' + (x.t - J.a[1]).toFixed(2) + 's' : x.ph === 'air' ? '空中' : '踏切' + (J.a[0] - x.t).toFixed(2) + 's前'}`;
    f.lab2 = x.ph === 'air' ? `空中 高さ${f.st.h.toFixed(2)}m<br>回転${((f.st.spin - jf0) / 6.283).toFixed(2)}周` : `toe=${f.ps.toePick.toFixed(2)} 左足h=${fr.h.toFixed(2)}m<br>右足h=${ffoot.h.toFixed(2)}m`;
    jf.push(f);
  }
  console.log('flip:', jf.map(f => `t=${f.st.t.toFixed(2)} ${f.st.kind}/${f.ps.loco} ${f.ps.facingDeg.toFixed(0)}° toe=${f.ps.toePick.toFixed(2)} L.h=${f.ps.footL.h.toFixed(2)} R.h=${f.ps.footR.h.toFixed(2)} land=${f.ps.landPose}`).join('\n      '));
  await sheet('15_strip_jump_flip.png', '4回転フリップ（サンプル軌跡）：前向き → ターンで後ろ向き → 後ろ向き滑走 → 右トウをつく → 離氷 → 空中（腕を引き寄せ脚を交差）→ 後ろ向き着氷・左脚を後方へ高く。上＝ゲームカメラ／下＝進行方向の右側から（進行方向は画面左→右）', jf);
  check('[画面に適用した姿勢] フリップ：入りの最初は前向き、ターン後の後ろ向き滑走は 150〜210°', isFwd(jf[0].ps.facingDeg) && isBack(jf[3].ps.facingDeg) && !isBack(jf[1].ps.facingDeg), jf.slice(0, 4).map(f => f.ps.facingDeg.toFixed(0) + '°').join(' → '));
  check('[画面に適用した姿勢] フリップ：離氷 30ms 前に後ろ向き・トウつき（右足のトウが氷上）', isBack(jf[5].ps.facingDeg) && jf[5].ps.toePick > 0.9 && jf[5].ps.footR.h < 0.04, `${jf[5].ps.facingDeg.toFixed(0)}° toe=${jf[5].ps.toePick.toFixed(2)} 右足h=${jf[5].ps.footR.h.toFixed(3)}`);
  const lands = jf.filter(f => f.ph === 'land').slice(1, 4);
  check('[画面に適用した姿勢] フリップ：着氷後 0.3〜1.0 秒は後ろ向き・右足 1 本・左足（フリーレッグ）の高さ ≥0.5m', lands.every(f => isBack(f.ps.facingDeg) && f.ps.footR.h < 0.03 && f.ps.footL.h >= 0.5 && f.ps.landPose), lands.map(f => `${f.ps.facingDeg.toFixed(0)}°/${f.ps.footL.h.toFixed(2)}m`).join(' '));

  // ---------- アクセル：サンプルのトリプルアクセル ----------
  const A = await p.evaluate(() => { const ps = __ice.prog().pieces, a = ps.find(x => x.kind === 'air' && x.jump === 'A'); return [a.t0, a.t1]; });
  const aTimes = [A[0] - 0.6, A[0] - 0.3, A[0] - 0.12, A[0] - 0.02, ...[0.15, 0.4, 0.65, 0.9].map(u => A[0] + (A[1] - A[0]) * u), A[1] + 0.05, A[1] + 0.4, A[1] + 0.8];
  const af = [];
  for (const t of aTimes) {
    const f = await frame(t, 90, 1.0);
    f.lab = `${fmt(f)}<br>${t < A[0] ? '踏切' + (A[0] - t).toFixed(2) + 's前' : t <= A[1] ? '空中' : '着氷+' + (t - A[1]).toFixed(2) + 's'}`;
    f.lab2 = `右脚hip=${f.ps.hipR.toFixed(2)}<br>回転${((f.st.spin) / 6.283).toFixed(2)}周`;
    af.push(f);
  }
  console.log('axel:', af.map(f => `t=${f.st.t.toFixed(2)} ${f.st.kind}/${f.ps.loco} ${f.ps.facingDeg.toFixed(0)}° hipR=${f.ps.hipR.toFixed(2)}`).join(' | '));
  await sheet('15_strip_axel.png', 'トリプルアクセル（サンプル軌跡）：前向きのまま左足で深く沈み、右脚を前へ蹴り上げて踏切 → 3.5 回転 → 後ろ向き着氷。上＝ゲームカメラ／下＝進行方向の右側から（進行方向は画面左→右）', af);
  check('[画面に適用した姿勢] アクセル：踏切直前まで前向き（±30°）・右脚を前へ蹴り上げ（hipR < -0.6）', af.slice(0, 4).every(f => isFwd(f.ps.facingDeg)) && af[3].ps.hipR < -0.6, af.slice(0, 4).map(f => f.ps.facingDeg.toFixed(0) + '°').join(' ') + ` hipR=${af[3].ps.hipR.toFixed(2)}`);
  check('[画面に適用した姿勢] アクセル：着氷後は後ろ向き＋着氷ポーズ', isBack(af[9].ps.facingDeg) && af[9].ps.landPose && af[9].ps.footL.h >= 0.5, `${af[9].ps.facingDeg.toFixed(0)}° 左足h=${af[9].ps.footL.h.toFixed(2)}`);

  // ---------- クロスオーバー：サンプルのカーブ（転倒後の半径 6m） ----------
  const C = await p.evaluate(() => {
    const pr = __ice.prog(), L = __ice.L, S = L.P.STEP;
    let best = null;
    pr.pieces.filter(x => x.kind === 'move' && x.sub === 'glide').forEach(x => x.plan.forEach(sg => { if (sg.type !== 'stroke') return; let a = null; for (let d = sg.d0; d <= sg.d1; d += S) { const ok = d < sg.d1 && pr.cross.w[Math.round(d / S)] >= 0.999; if (ok && a == null) a = d; if (!ok && a != null) { if (!best || d - a > best.b - best.a) best = { x, a, b: d }; a = null; } } }));
    const x = best.x, tAt = d => { let lo = x.t0, hi = x.t1; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (L.sampleAt(pr, m).dist < d) lo = m; else hi = m; } return (lo + hi) / 2; };
    const d0 = best.a, n = 12, span = Math.min(best.b - best.a - 0.05, L.CROSS.LEN * 1.25);
    return { a: best.a, b: best.b, frames: Array.from({ length: n }, (_, i) => ({ d: d0 + span * i / (n - 1), t: tAt(d0 + span * i / (n - 1)) })) };
  });
  const cf = [];
  for (const x of C.frames) {
    const f = await frame(x.t, 180, 1.6, 7);
    const dx = f.ps.footL.x - f.ps.footR.x;
    f.crossed = dx < 0;
    f.lab = `${fmt(f)}<br>d=${x.d.toFixed(1)}m 外脚${f.ps.outside || '-'}`;
    f.lab2 = `${f.crossed ? '<b style="color:#ff9">交差</b>' : '—'} 左右差${dx.toFixed(2)}m<br>w=${f.ps.crossW.toFixed(2)}`;
    cf.push(f);
  }
  console.log(`crossover 区間 ${C.a.toFixed(1)}〜${C.b.toFixed(1)}m:`, cf.map(f => `${f.st.t.toFixed(2)}:${f.crossed ? 'X' : '-'}(${(f.ps.footL.x - f.ps.footR.x).toFixed(2)})`).join(' '));
  await sheet('15_strip_crossover.png', 'カーブのクロスオーバー（サンプル軌跡の半径 6m のカーブ）：外脚で蹴る → 外脚が内脚の前を交差 → 交差したまま着氷 → 内脚が下をくぐって蹴る → 戻す。上＝ゲームカメラ／下＝真後ろから（進行方向は奥）', cf);
  check('[画面に適用した姿勢] クロスオーバー：交差したコマと交差していないコマの両方がある（左右の足の横位置が入れ替わる）', cf.some(f => f.crossed) && cf.some(f => !f.crossed) && cf.every(f => f.ps.loco === 'stroke' && f.ps.crossW > 0.99), `交差 ${cf.filter(f => f.crossed).length}/${cf.length} コマ`);

  // ---------- エッジジャンプ：検証用 6 ジャンプ軌跡のトリプルサルコウ（v4 まではダブルサルコウ） ----------
  const six = await p.evaluate(() => {
    const L = __ice.L, { line, arc } = L.gen, P = (x, y) => ({ x, y });
    function turtle(x, y, hDeg) { const pts = [P(x, y)]; let h = hDeg * Math.PI / 180; const T = { pts, fwd(len) { const a = pts[pts.length - 1]; line(a, P(a.x + len * Math.cos(h), a.y + len * Math.sin(h)), pts); return T; }, turn(r, deg) { const a = pts[pts.length - 1], sg = Math.sign(deg), c = P(a.x - sg * r * Math.sin(h), a.y + sg * r * Math.cos(h)); const a0 = Math.atan2(a.y - c.y, a.x - c.x); arc(c, r, a0, a0 + deg * Math.PI / 180, pts); h += deg * Math.PI / 180; return T; } }; return T; }
    // [v5更新] v4 の軌跡（11m＝ダブル・間隔 約 8.4m）は v5 ではコンビに連結されるため、tests/logic.test.js と同じ「単独トリプル 6 つ」の軌跡に変更
    const o = turtle(-4, 22, -90).fwd(11).turn(5, -60).turn(5, 60).fwd(11).turn(4.5, 180).fwd(11).turn(5, 60).turn(5, -60).fwd(11).turn(4.5, -180).fwd(11).turn(5, -60).turn(5, 60).fwd(11).turn(5, 180).pts;
    __ice.startWith(o); __ice.pause(true);
    const ps = __ice.prog().pieces, a = ps.find(x => x.kind === 'air' && x.jump === 'S');
    return { a: [a.t0, a.t1], names: __ice.prog().an.elements.map(e => e.name) };
  });
  console.log('six:', six.names.join(' / '));
  const sTimes = [six.a[0] - 0.9, six.a[0] - 0.5, six.a[0] - 0.2, six.a[0] - 0.03, ...[0.25, 0.6].map(u => six.a[0] + (six.a[1] - six.a[0]) * u), six.a[1] + 0.05, six.a[1] + 0.4, six.a[1] + 0.8];
  const sf = [];
  for (const t of sTimes) {
    const f = await frame(t, 90, 1.0);
    f.lab = `${fmt(f)}<br>${t < six.a[0] ? '踏切' + (six.a[0] - t).toFixed(2) + 's前' : t <= six.a[1] ? '空中' : '着氷+' + (t - six.a[1]).toFixed(2) + 's'}`;
    f.lab2 = `toe=${f.ps.toePick.toFixed(2)} 右足h=${f.ps.footR.h.toFixed(2)}m<br>左足h=${f.ps.footL.h.toFixed(2)}m`;
    sf.push(f);
  }
  console.log('salchow:', sf.map(f => `${f.st.kind}/${f.ps.loco} ${f.ps.facingDeg.toFixed(0)}° toe=${f.ps.toePick.toFixed(2)} R.h=${f.ps.footR.h.toFixed(2)}`).join(' | '));
  await sheet('15_strip_salchow.png', 'トリプルサルコウ（検証用軌跡）：後ろ向き滑走から、トウをつかずに左足のエッジで踏切（右脚を横から前へ振り上げる）→ 後ろ向き着氷。上＝ゲームカメラ／下＝進行方向の右側から', sf);
  check('[画面に適用した姿勢] サルコウ：離氷直前は後ろ向き・トウつきなし（右足は氷から浮いている）', isBack(sf[3].ps.facingDeg) && sf[3].ps.toePick === 0 && sf[3].ps.footR.h > 0.08, `${sf[3].ps.facingDeg.toFixed(0)}° 右足h=${sf[3].ps.footR.h.toFixed(2)}`);

  check('ページエラーなし', errors.length === 0, errors.join(' / '));
  await b.close();
  console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
