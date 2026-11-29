// v2：通常滑走のストローク連続コマ： node tests/strip_glide.js
//  → shots/14_strip_glide_track.png（実際のトラッキングカメラ・スケーター周辺を切り出し）
//    shots/14_strip_glide_side.png （同じ時刻を真横から：脚の形の確認用・検証専用カメラ）
//    shots/04c_perf_glide_stroke.png（片脚滑走中の通常滑走の単独スクショ・画面全体）
// 最も長い通常滑走区間の中で、ストローク境界 d0 から 1 ストローク＋次の蹴り出しまでを距離で刻んで撮る。
const path = require('path');
const { chromium } = require('./pw.js');
const OUT = path.resolve(__dirname, '../shots');
let fail = 0; const check = (n, ok, d) => { if (!ok) fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? '  ' + d : ''}`); };
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 2 });
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../index.html') + '?debug&auto=demo');
  await p.waitForFunction(() => window.__ice && __ice.prog());
  await p.evaluate(() => __ice.pause(true));
  const plan = await p.evaluate(() => {
    const pr = __ice.prog(), L = __ice.L, S = L.P.STEP, SL = L.STROKE.LEN;
    // v3：カーブはクロスオーバーになったため、直線のストローク区間（loco=stroke・クロスオーバー重み 0）のうち最長の所を撮る。v3 でジャンプ前のローアングルが 1.2 秒前からになったため、終盤のコマはローアングルになることがある（カメラは記録のみ）
    let gl = null, dA = 0, dB = 0;
    pr.pieces.filter(x => x.kind === 'move' && x.sub !== 'step').forEach(x => x.plan.forEach(sg => {
      if (sg.type !== 'stroke') return;
      let a = null;
      for (let d = sg.d0; d <= sg.d1 + 1e-9; d += S) { const ok = d < sg.d1 - 1e-9 && pr.cross.w[Math.round(d / S)] === 0; if (ok && a == null) a = d; if (!ok && a != null) { if (d - a > dB - dA) { gl = x; dA = a; dB = d; } a = null; } }
    }));
    const d0 = Math.ceil((dA + 0.5) / SL) * SL;
    // 距離 → 時刻（sampleAt の dist は時刻に対して単調）
    const tAt = d => { let lo = gl.t0, hi = gl.t1; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (L.sampleAt(pr, m).dist < d) lo = m; else hi = m; } return (lo + hi) / 2; };
    const off = [0.02, 0.35, 0.7, 1.4, 2.2, 3.0, 3.7, 4.15, 4.5, 4.8, 5.02, 5.35, 5.7];
    return { dA, dB, d0, sub: gl.sub, ok: d0 + 5.7 <= dB, frames: off.map(o => ({ d: d0 + o, t: tAt(d0 + o) })) };
  });
  console.log(`直線のストローク区間（${plan.sub}） ${plan.dA.toFixed(1)}〜${plan.dB.toFixed(1)}m、ストローク境界 d0=${plan.d0}m から撮影`);
  check('1 ストローク＋次の蹴り出しが通常滑走区間に収まる', plan.ok);
  const track = [], side = [], rows = [];
  for (const f of plan.frames) {
    const st = await p.evaluate(t => __ice.seek(t), f.t);
    await p.waitForTimeout(120);
    const ps = await p.evaluate(() => __ice.pose());
    const c = await p.evaluate(() => __ice.proj(1.05));
    const fh = ps.side === 'L' ? ps.hipR : ps.hipL, fk = ps.side === 'L' ? ps.kneeR : ps.kneeL;
    const lab = `${ps.phase} 支持${ps.side} u=${ps.u.toFixed(2)}`, lab2 = `t=${st.t.toFixed(2)} d=${ps.dist.toFixed(1)}m 後脚${fh.toFixed(2)}`;
    rows.push({ ...f, cam: st.cam, kind: st.kind, sub: st.sub, loco: ps.loco, crossW: ps.crossW, side: ps.side, phase: ps.phase, u: ps.u, fh, fk });
    const W = 170, H = 230;
    track.push({ b64: (await p.screenshot({ clip: { x: c.x - W * 0.55, y: c.y - H * 0.45, width: W, height: H } })).toString('base64'), lab, lab2 });
    await p.evaluate(() => __ice.sideView(7.5));
    await p.waitForTimeout(80);
    const c2 = await p.evaluate(() => __ice.proj(1.05));
    side.push({ b64: (await p.screenshot({ clip: { x: c2.x - 85, y: c2.y - 160, width: 210, height: 320 } })).toString('base64'), lab, lab2 });
  }
  console.log(rows.map(r => `  d=${r.d.toFixed(2)} t=${r.t.toFixed(2)} ${r.kind}/${r.sub}/${r.loco} cam=${r.cam} ${r.phase} 支持${r.side} u=${r.u.toFixed(2)} freeHip=${r.fh.toFixed(2)} freeKnee=${r.fk.toFixed(2)}`).join('\n'));
  check('全コマが直線のストローク（loco=stroke・クロスオーバーなし）', rows.every(r => r.kind === 'move' && r.loco === 'stroke' && r.crossW === 0), 'カメラ: ' + rows.map(r => r.cam).join(','));
  const g = rows.filter(r => r.phase === 'glide');
  check('画面に適用された姿勢：滑走フェーズのコマはすべてフリーレッグ後方伸展（hip≥0.6・膝≤0.15）', g.length >= 4 && g.every(r => r.fh >= 0.6 && r.fk <= 0.15), `${g.length} コマ`);
  const s0 = rows[0].side, sw = rows.findIndex(r => r.side !== s0);
  check('ストローク 1 本の間は同じ支持脚、境界（+5m）で反対の脚に切り替わる', sw > 0 && rows.slice(0, sw).every(r => r.side === s0) && rows.slice(sw).every(r => r.side !== s0) && Math.abs(rows[sw].d - plan.d0 - 5) < 0.05, `切替コマ d=${rows[sw] && rows[sw].d.toFixed(2)}`);
  const sheet = async (imgs, w, h, file, title) => {
    const pg = await b.newPage({ viewport: { width: w * 7, height: (h + 30) * 2 + 22 } });
    await pg.setContent('<body style="margin:0;background:#000;color:#fff;font:10px sans-serif"><div style="padding:4px 6px;font-size:12px">' + title + '</div><div style="display:flex;flex-wrap:wrap">' +
      imgs.map(i => `<div style="width:${w}px;text-align:center"><img src="data:image/png;base64,${i.b64}" style="width:${w}px;height:${h}px;display:block;object-fit:cover"><div>${i.lab}</div><div style="color:#9cf">${i.lab2}</div></div>`).join('') + '</div></body>');
    await pg.screenshot({ path: path.join(OUT, file), fullPage: true }); await pg.close(); console.log('    [shot] ' + file);
  };
  await sheet(track, 120, 162, '14_strip_glide_track.png', '通常滑走（トラッキングカメラ・スケーター周辺を切り出し）：push 蹴り出し → glide 片脚滑走 → recover 回収 → 次のストローク（反対の脚）');
  await sheet(side, 120, 183, '14_strip_glide_side.png', '同じ時刻を真横から（検証用カメラ）：push → glide → recover → 切替');
  // 単独スクショ：片脚滑走の中盤（実カメラ・画面全体）
  const mid = plan.frames[4];
  await p.evaluate(t => __ice.seek(t), mid.t); await p.waitForTimeout(150);
  await p.screenshot({ path: path.join(OUT, '04c_perf_glide_stroke.png') }); console.log('    [shot] 04c_perf_glide_stroke.png');
  check('ページエラーなし', errors.length === 0, errors.join(' / '));
  await b.close();
  console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
