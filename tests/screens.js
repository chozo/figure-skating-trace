// Playwright 画面テスト： node tests/screens.js  → shots/
// タイトル → 実クリック「描く」→ 短い線（警告）→ マウスドラッグでサンプル軌跡を描画 → 実クリック「演技スタート」
// → 時刻を止めて各要素中を撮影（?debug の window.__ice.seek）→ 終盤から実時間で再生して結果画面へ自然遷移 → 「もう一度描く」
const path = require('path');
const fs = require('fs');
const { chromium } = require('./pw.js');
const OUT = path.resolve(__dirname, '../shots'); fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '../index.html') + '?debug';
let fail = 0; const errors = [], requests = [];
const check = (n, ok, d) => { if (!ok) fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? '  ' + d : ''}`); };

(async () => {
  // 既定フラグ：WebGL は SwiftShader(Vulkan) で動く。--use-angle=swiftshader を付けると 2D キャンバスのスクショが極端に遅くなるため付けない
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) requests.push(r.url()); });
  const shot = async n => { await page.screenshot({ path: path.join(OUT, n + '.png') }); console.log('    [shot] ' + n + '.png'); };
  const vis = async sel => page.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; }, sel);

  await page.goto(URL); await page.waitForFunction(() => window.__ice); await page.waitForTimeout(2500);
  const t = await page.evaluate(() => ({ h1: document.querySelector('#title h1').innerText.replace(/\s+/g, ''), tab: document.title }));
  check('[v16更新] タイトル表示「フィギュアスケートの軌跡 〜線を描けば滑る〜」', t.h1 === 'フィギュアスケートの軌跡〜線を描けば滑る〜' && t.tab === 'フィギュアスケートの軌跡 〜線を描けば滑る〜', JSON.stringify(t));
  check('「描く」「デモを見る」ボタンが見える', await vis('#goDraw') && await vis('#goDemo'));
  const app = await page.evaluate(() => { const r = document.getElementById('app').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  check('プレイ領域が 9:16', Math.abs(app.w / app.h - 9 / 16) < 0.01, JSON.stringify(app));
  await shot('01_title');

  await page.click('#goDraw'); await page.waitForTimeout(300);
  check('描くフェーズへ遷移', await page.evaluate(() => __ice.phase()) === 'draw');
  // 短い線 → 警告
  const drag = async (pts, stepsPer) => {
    const s0 = await page.evaluate(p => __ice.toScreen(p), pts[0]);
    await page.mouse.move(s0.x, s0.y); await page.mouse.down();
    for (let i = 1; i < pts.length; i++) { const s = await page.evaluate(p => __ice.toScreen(p), pts[i]); await page.mouse.move(s.x, s.y, { steps: stepsPer || 1 }); }
    await page.mouse.up();
  };
  await drag([{ x: 0, y: 10 }, { x: 0, y: 5 }, { x: 3, y: 0 }], 6);
  await page.waitForTimeout(250);
  const msg = await page.evaluate(() => ({ t: document.getElementById('msg').textContent, show: document.getElementById('msg').classList.contains('show'), dim: document.getElementById('startBtn').classList.contains('dim') }));
  check('短い線で「もう少し長く描いて」が出る・スタートは無効表示', msg.show && msg.t === 'もう少し長く描いて' && msg.dim, JSON.stringify(msg));
  await shot('02a_draw_short');
  await page.click('#startBtn'); await page.waitForTimeout(200);
  check('短いままスタートを押しても演技に進まない', await page.evaluate(() => __ice.phase()) === 'draw');

  // サンプル軌跡をマウスドラッグで描く（2 点おきに間引き、各区間 2 ステップ）
  const sample = await page.evaluate(() => __ice.L.sampleTrace().filter((p, i, a) => i % 2 === 0 || i === a.length - 1));
  await drag(sample, 2);
  await page.waitForTimeout(300);
  const drawn = await page.evaluate(() => { const p = __ice.path(), L = __ice.L, a = L.analyze(p), b = L.analyze(L.sampleTrace()); return { n: p.length, len: L.polyLength(p), got: a.elements.map(e => e.name + ':' + e.status), want: b.elements.map(e => e.name + ':' + e.status), total: a.total, txt: document.getElementById('lenTxt').textContent, dim: document.getElementById('startBtn').classList.contains('dim') }; });
  check('ドラッグした線がリアルタイムに記録される（長さ ≥ 40m・スタート有効）', drawn.len >= 40 && !drawn.dim, `${drawn.n}点 ${drawn.len.toFixed(1)}m 表示="${drawn.txt}"`);
  check('マウス描画の線の解析結果がサンプル軌跡と同じ要素列', JSON.stringify(drawn.got) === JSON.stringify(drawn.want), `got=${drawn.got.join(', ')}`);
  await shot('02_draw_sample');

  await page.click('#startBtn'); await page.waitForTimeout(200);
  check('演技フェーズへ遷移', await page.evaluate(() => __ice.phase()) === 'perf');
  await page.evaluate(() => __ice.pause(true));
  const plan = await page.evaluate(() => {
    const pr = __ice.prog(), ps = pr.pieces, an = pr.an;
    const air = ps.filter(p => p.kind === 'air'), sp = ps.find(p => p.kind === 'spin'), st = ps.find(p => p.kind === 'move' && p.sub === 'step');
    const gl = ps.filter(p => p.kind === 'move' && p.sub === 'glide').sort((a, b) => (b.t1 - b.t0) - (a.t1 - a.t0))[0];
    const fl = ps.find(p => p.kind === 'fall'), en = ps.find(p => p.kind === 'end');
    const run = ps.find(p => p.kind === 'move' && p.sub === 'run');
    return { dur: pr.duration, air: air.map(a => [a.t0, a.t1, a.el, a.fall]), spin: [sp.t0, sp.t1], step: [st.t0, st.t1], glide: [gl.t0, gl.t1], fall: fl ? [fl.t0, fl.t1] : null, end: [en.t0, en.t1], run: [run.t0, run.t1], els: an.elements.map(e => e.name) };
  });
  const S = async (name, tt, expect) => {
    const st = await page.evaluate(x => __ice.seek(x), tt); await page.waitForTimeout(900); // テロップのスライドイン（0.35s）完了を待つ（ソフトウェア描画で低 fps のため余裕を持たせる）
    const tel = await page.evaluate(() => ({ show: document.getElementById('telop').classList.contains('show'), nm: document.getElementById('telopNm').textContent, sb: document.getElementById('telopSb').textContent, cam: document.getElementById('camTag').textContent, score: document.getElementById('scoreV').textContent, bonus: document.getElementById('bonus').classList.contains('show') ? document.getElementById('bonus').textContent : '' }));
    await shot(name);
    if (expect) expect(st, tel);
    return { st, tel };
  };
  await S('03_perf_start_wide', 1.0, (st, tel) => check('開始：ワイド・テロップなし', st.cam === 'wide' && !tel.show, JSON.stringify({ cam: st.cam, tel })));
  await S('04_perf_glide_tracking', (plan.glide[0] + plan.glide[1]) / 2, (st, tel) => check('通常滑走：トラッキング', st.cam === 'track' && st.kind === 'move', JSON.stringify({ cam: st.cam, sub: st.sub, x: st.x.toFixed(1), y: st.y.toFixed(1) })));
  await S('05a_perf_run_up', (plan.run[0] + plan.run[1]) / 2, (st, tel) => check('助走（直線）：トラッキング', st.sub === 'run' && st.cam === 'track', JSON.stringify({ cam: st.cam, tel: tel.nm })));
  const a0 = plan.air[0];
  await S('05_perf_jump_lowangle', a0[0] + (a0[1] - a0[0]) * 0.5, (st, tel) => check('[v9更新] ジャンプ滞空中：ローアングル・高さ>0・テロップ=ジャンプ名（v3：回転数＋種類）', st.cam === 'low' && st.kind === 'air' && st.h > 0.3 && tel.show && /^(シングル|ダブル|トリプル|4回転)(アクセル|ルッツ|フリップ|ループ|サルコウ|トウループ)$/.test(tel.nm), JSON.stringify({ cam: st.cam, h: st.h.toFixed(2), spin: st.spin.toFixed(2), tel: tel.nm })));
  await S('05b_perf_jump_landed', a0[1] + 0.3, (st, tel) => check('着氷後：テロップに基礎点', /\d\.\d\d/.test(tel.sb), JSON.stringify(tel)));
  await S('06_perf_spin', plan.spin[0] + (plan.spin[1] - plan.spin[0]) * 0.5, (st, tel) => check('[v8更新] スピン：スピンカメラ・テロップ「キャメルスピン」（サンプルの 1 つ目のスピン）', st.cam === 'spin' && st.kind === 'spin' && tel.nm === 'キャメルスピン', JSON.stringify({ cam: st.cam, tel: tel.nm, spin: st.spin.toFixed(1) })));
  await S('07_perf_step_side', plan.step[0] + (plan.step[1] - plan.step[0]) * 0.4, (st, tel) => check('ステップ：横からの引き・テロップ「ステップシークエンス」', st.cam === 'side' && tel.nm === 'ステップシークエンス', JSON.stringify({ cam: st.cam, tel: tel.nm })));
  if (plan.fall) {
    const fa = plan.air.find(a => a[3]);
    await S('08a_perf_failjump_air', fa[0] + (fa[1] - fa[0]) * 0.6, (st, tel) => check('失敗ジャンプ滞空中：ローアングル', st.cam === 'low' && st.kind === 'air', JSON.stringify({ cam: st.cam, tel: tel.nm })));
    await S('08_perf_fall', plan.fall[0] + (plan.fall[1] - plan.fall[0]) * 0.45, (st, tel) => check('転倒：ローアングル・テロップに「転倒」', st.cam === 'low' && st.kind === 'fall' && tel.sb === '転倒', JSON.stringify({ cam: st.cam, tel })));
  }
  const last = plan.air[plan.air.length - 1];
  await S('09_perf_quad_choreo', last[0] + (last[1] - last[0]) * 0.55, (st, tel) => check('最後のジャンプ：ローアングル（コレオ加点バッジ併記）', st.cam === 'low' && st.kind === 'air', JSON.stringify({ cam: st.cam, tel: tel.nm, bonus: tel.bonus })));
  await S('10_perf_end_pose', plan.end[0] + (plan.end[1] - plan.end[0]) * 0.9, (st, tel) => check('最終ポーズ：ワイド・終点で静止', st.cam === 'wide' && st.kind === 'end', JSON.stringify({ cam: st.cam, x: st.x.toFixed(2), y: st.y.toFixed(2) })));

  // 実時間再生：一時停止を解除して時刻が進むこと
  await page.evaluate(x => { __ice.seek(x); __ice.pause(false); window.__fr = 0; (function c() { __fr++; requestAnimationFrame(c); })(); }, plan.glide[0]);
  const tA = await page.evaluate(() => __ice.state().t); const w0 = Date.now(); await page.waitForTimeout(3000);
  const rt = await page.evaluate(() => ({ t: __ice.state().t, fr: __fr })); const sec = (Date.now() - w0) / 1000, fps = rt.fr / sec;
  // dt は 1 フレーム最大 0.05 秒に制限しているため、期待進行量 = min(実時間, フレーム数×0.05)
  const expect = Math.min(sec, rt.fr * 0.05);
  check('一時停止解除で演技時刻が進む（フレーム数と整合）', rt.t - tA > 0.6 * expect && rt.t > tA, `${tA.toFixed(2)} → ${rt.t.toFixed(2)}（${sec.toFixed(1)}秒で ${rt.fr} フレーム ＝ ${fps.toFixed(1)} fps、期待 ≈${expect.toFixed(2)}秒）`);
  await shot('04b_perf_realtime');
  // 終盤から自然に結果画面へ
  await page.evaluate(x => __ice.seek(x), plan.dur - 0.6);
  await page.waitForFunction(() => __ice.phase() === 'result', null, { timeout: 15000 });
  await page.waitForTimeout(400);
  const res = await page.evaluate(() => ({ total: document.getElementById('total').innerText, rows: [...document.querySelectorAll('#tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()), an: __ice.prog().an.total }));
  check('演技終了で結果画面に自動遷移・合計点＝解析値', res.total.startsWith(res.an.toFixed(2)), JSON.stringify(res.total));
  check('内訳表に要素ごとの行（転倒の表示あり）', res.rows.length === plan.els.length && res.rows.some(r => /転倒/.test(r)), '\n      ' + res.rows.join('\n      '));
  check('「もう一度描く」ボタンが見える', await vis('#againBtn'));
  await shot('11_result');
  await page.click('#againBtn'); await page.waitForTimeout(300);
  check('「もう一度描く」で描くフェーズに戻り線が空', await page.evaluate(() => __ice.phase() === 'draw' && __ice.path().length === 0));
  await shot('12_draw_again');

  // デモボタン（タイトル）経由・スキップ
  await page.goto(URL); await page.waitForFunction(() => window.__ice); await page.waitForTimeout(300);
  await page.click('#goDemo'); await page.waitForTimeout(1500);
  check('デモボタンで自動演技開始', await page.evaluate(() => __ice.phase()) === 'perf');
  await page.click('#skipBtn'); await page.waitForTimeout(300);
  check('スキップで結果画面', await page.evaluate(() => __ice.phase()) === 'result');
  // v15：「タイトルへ戻る」
  check('[v15] 「タイトルへ戻る」ボタンが見える（画面内）', await vis('#titleBtn') && await page.evaluate(() => { const r = document.getElementById('titleBtn').getBoundingClientRect(), a = document.getElementById('app').getBoundingClientRect(); return r.bottom <= a.bottom && r.top >= a.top; }));
  await page.click('#titleBtn'); await page.waitForTimeout(600);
  const back = await page.evaluate(() => ({ phase: __ice.phase(), title: getComputedStyle(document.getElementById('title')).display !== 'none', result: getComputedStyle(document.getElementById('result')).display !== 'none', draw: document.getElementById('draw').style.visibility, gl: document.getElementById('gl').style.visibility, bgm: __ice.bgm().state }));
  check('[v15] 「タイトルへ戻る」でタイトル画面へ（結果は非表示・2D リンク表示・3D 非表示・BGM 停止）', back.phase === 'title' && back.title && !back.result && back.draw === 'visible' && back.gl === 'hidden' && back.bgm !== 'playing' && back.bgm !== 'fading', JSON.stringify(back));
  await shot('11b_back_to_title');
  await page.click('#goDraw'); await page.waitForTimeout(300);
  check('[v15] 戻ったタイトルから「描く！」で描くフェーズ（線は空）', await page.evaluate(() => __ice.phase() === 'draw' && __ice.path().length === 0));

  const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
  check('成果物に a+href のリンクタグなし', !/<a\s+href\s*=/i.test(html));
  check('外部リクエストなし', requests.length === 0, requests.join(', '));
  check('ページエラー・console.error なし', errors.length === 0, errors.slice(0, 5).join(' | '));
  await browser.close();
  console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
