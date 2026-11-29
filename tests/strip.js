// 連続コマ（ジャンプ 6 コマ・スピン 6 コマ・ステップ 4 コマ）を撮って 1 枚のコンタクトシートにする： node tests/strip.js → shots/13_strip_*.png
const path = require('path'), fs = require('fs');
const { chromium } = require('./pw.js');
const OUT = path.resolve(__dirname, '../shots');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 693 } });
  await p.goto('file://' + path.resolve(__dirname, '../index.html') + '?debug&auto=demo'); await p.waitForFunction(() => window.__ice && __ice.prog());
  await p.evaluate(() => __ice.pause(true));
  const plan = await p.evaluate(() => { const ps = __ice.prog().pieces; const a = ps.find(x => x.kind === 'air'), s = ps.find(x => x.kind === 'spin'), st = ps.find(x => x.kind === 'move' && x.sub === 'step'); return { a: [a.t0, a.t1], s: [s.t0, s.t1], st: [st.t0, st.t1] }; });
  const sets = { jump: [-0.25, 0.1, 0.3, 0.5, 0.7, 0.95].map(u => plan.a[0] + (plan.a[1] - plan.a[0]) * u), spin: [0.05, 0.2, 0.35, 0.5, 0.65, 0.8].map(u => plan.s[0] + (plan.s[1] - plan.s[0]) * u), step: [0.3, 0.33, 0.36, 0.39].map(u => plan.st[0] + (plan.st[1] - plan.st[0]) * u) };
  for (const [name, ts] of Object.entries(sets)) {
    const imgs = [];
    for (const t of ts) { const st = await p.evaluate(x => __ice.seek(x), t); await p.waitForTimeout(150); imgs.push({ b64: (await p.screenshot({ clip: { x: 40, y: 140, width: 310, height: 480 } })).toString('base64'), lab: `t=${t.toFixed(2)} ${st.kind} h=${st.h.toFixed(2)} 回転=${(st.spin / 6.283).toFixed(2)}周` }); }
    const sheet = await b.newPage({ viewport: { width: 155 * imgs.length, height: 262 } });
    await sheet.setContent('<body style="margin:0;display:flex;background:#000;font:10px sans-serif;color:#fff">' + imgs.map(i => `<div style="width:155px;text-align:center"><img src="data:image/png;base64,${i.b64}" style="width:155px;height:240px;display:block"><div>${i.lab}</div></div>`).join('') + '</body>');
    await sheet.screenshot({ path: path.join(OUT, `13_strip_${name}.png`) }); await sheet.close();
    console.log(name, imgs.map(i => i.lab).join(' | '));
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
