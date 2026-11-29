// v8：スピン 3 種の画面テスト（Playwright）： node tests/v8_screen.js → shots/20_v8_*.png
//  1) スピン 3 つを含む「上手い」検証用軌跡をマウスで描き、実クリックで演技スタート
//  2) 3 種それぞれの回転中の停止コマ：実際のゲーム画面（SPIN CAM＋テロップ）を全画面で 1 枚ずつ
//  3) 3 種の連続コマ（入り → 開いた姿勢 → 種類の姿勢 ×3 → 流れ出し）：上段 = ゲームカメラ切り出し、中段 = 体の真横、下段 = 体の正面
//  4) 3 種の姿勢比較シート（同じ縮尺・体基準カメラ：横・正面・斜め）
//  5) 結果画面に 3 種の名前が出る
const path = require('path'), fs = require('fs');
const { chromium } = require('./pw.js');
const { goodTrace } = require('./traces_v6.js');
const OUT = path.resolve(__dirname, '../shots'); fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '../index.html') + '?debug';
let fail = 0; const errors = [];
const check = (n, ok, d) => { if (!ok) fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? '  ' + d : ''}`); };
const NAMES = ['キャメルスピン', 'シットスピン', 'アップライトスピン'];

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 2 });
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { await p.screenshot({ path: path.join(OUT, n + '.png') }); console.log('    [shot] ' + n + '.png'); };
  await p.goto(URL); await p.waitForFunction(() => window.__ice); await p.waitForTimeout(800);

  // ---------- 1) 軌跡をマウスで描いて演技スタート ----------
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
    return { dur: pr.duration, spins: pr.pieces.filter(x => x.kind === 'spin').map(x => ({ t0: x.t0, t1: x.t1, kind: x.spinKind, name: an.elements[x.el].name })) };
  });
  check('描いた線のスピンは 3 つ、出現順に camel / sit / upright', plan.spins.length === 3 && plan.spins.map(s => s.kind).join() === 'camel,sit,upright', plan.spins.map(s => `${s.kind}(${s.name}) ${s.t0.toFixed(1)}s`).join(' / '));

  const tAt = (s, u) => s.t0 + (s.t1 - s.t0) * u;
  async function seekPose(t) {
    const st = await p.evaluate(x => __ice.seek(x), t); await p.waitForTimeout(120);
    const ps = await p.evaluate(() => __ice.pose());
    return { st, ps };
  }
  async function crop(cx, cy, W, H) { return (await p.screenshot({ clip: { x: Math.max(0, Math.min(390 - W, cx - W / 2)), y: Math.max(0, Math.min(693 - H, cy - H / 2)), width: W, height: H } })).toString('base64'); }
  async function bodyShot(ang, dist, hgt) {
    await p.evaluate(a => __ice.bodyView(a[0], a[1], a[2]), [ang, dist, hgt]); await p.waitForTimeout(60);
    const c = await p.evaluate(() => __ice.proj(1.0));
    return crop(c.x, c.y, 300, 354);
  }

  // ---------- 2) 3 種の停止コマ（実際のゲーム画面） ----------
  const holdInfo = [];
  for (let k = 0; k < 3; k++) {
    const s = plan.spins[k], { st, ps } = await seekPose(tAt(s, 0.65)); await p.waitForTimeout(800); // テロップのスライドイン完了を待つ
    const tel = await p.evaluate(() => ({ show: document.getElementById('telop').classList.contains('show'), nm: document.getElementById('telopNm').textContent, cam: document.getElementById('camTag').textContent }));
    check(`[画面] ${NAMES[k]} 回転中（u=0.65）：SPIN CAM・テロップ「${NAMES[k]}」`, st.kind === 'spin' && st.cam === 'spin' && tel.show && tel.nm === NAMES[k], JSON.stringify(tel));
    holdInfo.push({ k, ps });
    console.log(`      ${s.kind}: lean ${ps.lean.toFixed(2)} hipL ${ps.hipL.toFixed(2)} kneeL ${ps.kneeL.toFixed(2)} hipR ${ps.hipR.toFixed(2)} kneeR ${ps.kneeR.toFixed(2)} armLz ${ps.armLz.toFixed(2)} armLx ${ps.armLx.toFixed(2)} elL ${ps.elL.toFixed(2)} 右足 h=${ps.footR.h.toFixed(2)} z=${ps.footR.z.toFixed(2)} 左足 h=${ps.footL.h.toFixed(2)} 回転 ${(ps.spinRate / 6.283).toFixed(2)}/s`);
    await shot(`20_v8_spin${k + 1}_${s.kind}_game`);
  }
  const [C, S, U] = holdInfo.map(h => h.ps);
  check('[画面に適用中の姿勢] キャメル：上体水平（lean ≥1.3）・右脚後方水平（hipR ≥1.4、右足が腰の高さ付近で後方）・腕を横（armZ ≥1.3）', C.lean >= 1.3 && C.hipR >= 1.4 && C.footR.z < -0.8 && C.footR.h > 0.9 && C.armLz >= 1.3);
  check('[画面に適用中の姿勢] シット：軸膝 ≥1.8・右脚前方水平（hipR ≤−1.3、右足が前方で浮く）・腕を前（armX ≤−1.8）', S.kneeL >= 1.8 && S.hipR <= -1.3 && S.footR.z > 0.7 && S.footR.h > 0.15 && S.armLx <= -1.8);
  check('[画面に適用中の姿勢] アップライト：直立（|lean|<0.1・軸膝 ≤0.3）・右足が左足の前で交差・腕を胸の前（肘 ≥1.5）', Math.abs(U.lean) < 0.1 && U.kneeL <= 0.3 && U.footR.z > U.footL.z + 0.05 && U.footR.x >= U.footL.x && U.elL >= 1.5);
  check('[画面] 回転速度（画面のポーズ取得時）キャメル < シット < アップライト', C.spinRate < S.spinRate && S.spinRate < U.spinRate, [C, S, U].map(x => (x.spinRate / 6.283).toFixed(2)).join(' < '));

  // ---------- 3) 連続コマ ----------
  async function sheet(file, title, frames, rows) {
    const w = 120;
    const pg = await b.newPage({ viewport: { width: w * frames.length, height: 600 } });
    await pg.setContent('<body style="margin:0;background:#000;color:#fff;font:9.5px sans-serif"><div style="padding:3px 6px;font-size:12px">' + title + '</div><div style="display:flex">' +
      frames.map(f => `<div style="width:${w}px;text-align:center;border-right:1px solid #333"><div style="height:26px;color:#ffd56b;line-height:12px;padding-top:1px">${f.lab}</div>` +
        rows.map(r => `<img src="data:image/png;base64,${f[r]}" style="width:${w}px;height:${Math.round(w * 260 / 220)}px;display:block;object-fit:cover;border-top:1px solid #222">`).join('') +
        `<div style="color:#9cf;line-height:12px">${f.lab2 || ''}</div></div>`).join('') + '</div></body>');
    await pg.screenshot({ path: path.join(OUT, file), fullPage: true }); await pg.close(); console.log('    [shot] ' + file);
  }
  const US = [0.08, 0.25, 0.48, 0.6, 0.72, 0.84, 0.95];
  for (let k = 0; k < 3; k++) {
    const s = plan.spins[k], frames = [];
    for (const u of US) {
      const { st, ps } = await seekPose(tAt(s, u));
      const c = await p.evaluate(() => __ice.proj(0.9));
      const game = await crop(c.x, c.y, 220, 260);
      const side = await bodyShot(90, 6.5, 0.9), front = await bodyShot(0, 6.5, 0.9);
      frames.push({ game, side, front, lab: `u=${u.toFixed(2)}<br>${(ps.spinRate / 6.283).toFixed(2)}回転/秒`, lab2: `前傾${ps.lean.toFixed(2)} 軸膝${ps.kneeL.toFixed(2)}<br>右hip${ps.hipR.toFixed(2)} 肘${ps.elL.toFixed(2)}` });
    }
    await sheet(`20_v8_strip${k + 1}_${s.kind}.png`, `${NAMES[k]}（${k + 1} つ目）：上 = ゲームカメラ、中 = 体の真横（左側）、下 = 体の正面`, frames, ['game', 'side', 'front']);
  }

  // ---------- 4) 3 種の比較シート（体基準カメラ・同じ距離） ----------
  const cmp = [];
  for (let k = 0; k < 3; k++) {
    const s = plan.spins[k]; await seekPose(tAt(s, 0.65));
    cmp.push({ lab: NAMES[k], side: await bodyShot(90, 6.5, 0.9), front: await bodyShot(0, 6.5, 0.9), diag: await bodyShot(135, 6.5, 2.6) });
  }
  {
    const w = 200, h = Math.round(w * 260 / 220);
    const pg = await b.newPage({ viewport: { width: w * 3, height: 900 } });
    await pg.setContent('<body style="margin:0;background:#000;color:#fff;font:12px sans-serif"><div style="padding:4px 6px">v8 スピン 3 種（回転中 u=0.65 の停止コマ）上 = 体の真横（左） / 中 = 体の正面 / 下 = 斜め後ろ上</div><div style="display:flex">' +
      cmp.map(f => `<div style="width:${w}px;text-align:center;border-right:1px solid #333"><div style="color:#ffd56b;padding:2px">${f.lab}</div>` + ['side', 'front', 'diag'].map(r => `<img src="data:image/png;base64,${f[r]}" style="width:${w}px;height:${h}px;display:block;object-fit:cover;border-top:1px solid #222">`).join('') + '</div>').join('') + '</div></body>');
    await pg.screenshot({ path: path.join(OUT, '20_v8_compare3.png'), fullPage: true }); await pg.close(); console.log('    [shot] 20_v8_compare3.png');
  }

  // ---------- 5) 結果画面 ----------
  await p.evaluate(x => { __ice.seek(x); __ice.pause(false); }, plan.dur - 0.3);
  await p.waitForFunction(() => __ice.phase() === 'result', null, { timeout: 30000 });
  await p.waitForTimeout(600);
  const rows = await p.evaluate(() => [...document.querySelectorAll('#tbody tr')].map(r => [...r.querySelectorAll('td')].map(td => td.innerText.replace(/\s+/g, ''))));
  const spinRows = rows.filter(r => /スピン/.test(r[1]));
  rows.forEach(r => console.log('      ' + r.join(' | ')));
  check('[画面] 結果画面のスピン行 = キャメルスピン → シットスピン → アップライトスピン（出現順）、いずれも基礎点 3.00', spinRows.length === 3 && spinRows.map(r => r[1]).join() === NAMES.join() && spinRows.every(r => r[3] === '3.00'), spinRows.map(r => r.join('|')).join(' / '));
  check('[画面] 結果画面に「スピン」単独の要素名はない', rows.every(r => r[1] !== 'スピン'));
  // スピン行が見える位置までスクロールして撮影
  await p.evaluate(() => { const tr = [...document.querySelectorAll('#tbody tr')].find(r => /キャメル/.test(r.innerText)); tr && tr.scrollIntoView({ block: 'start' }); }); await p.waitForTimeout(300);
  await shot('20_v8_result_spins');
  await p.evaluate(() => { const w = document.getElementById('tblWrap'); w.scrollTop = w.scrollHeight; }); await p.waitForTimeout(300);
  await shot('20_v8_result_bottom');

  check('ページエラー・console.error なし', errors.length === 0, errors.slice(0, 5).join(' | '));
  await b.close();
  console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
