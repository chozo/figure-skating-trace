// OGP 画像（public/ogp.png、1200×630）を作る： npm run ogp
//   1) 実際のゲーム（index.html?debug）を playwright-core ＋ インストール済み Chrome で開き、
//      描く画面（サンプル軌跡をマウスで描いた状態）と、演技中のジャンプ（ローアングル＋テロップ）を撮る
//   2) その 2 枚をスマホの枠に入れ、ポップな背景・タイトル・一言・公開 URL・シューズ（public/favicon.svg）と合成して撮る
//   演技は ?debug の window.__ice.seek で時刻を止めて撮るので、毎回同じ絵になる（タイトル画面と同じく装飾は静止）。
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = require(path.join(ROOT, 'tests/pw.js'));
const OUT = path.join(ROOT, 'public/ogp.png');
const URL_LABEL = 'game.chozo.net/figure-skating-trace';

const b64 = buf => 'data:image/png;base64,' + buf.toString('base64');
const favicon = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(ROOT, 'public/favicon.svg')).toString('base64');

const browser = await chromium.launch();
try {
  // ---------- 1) ゲーム画面を撮る ----------
  const page = await browser.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + path.join(ROOT, 'index.html') + '?debug');
  await page.waitForFunction(() => window.__ice);
  await page.click('#goDraw'); await page.waitForTimeout(300);
  // サンプル軌跡をマウスで描く（指を離した状態で撮る）
  const pts = await page.evaluate(() => { const t = __ice.L.sampleTrace(); return t.filter((q, i) => i % 2 === 0 || i === t.length - 1).map(q => __ice.toScreen(q)); });
  await page.mouse.move(pts[0].x, pts[0].y); await page.mouse.down();
  for (const q of pts.slice(1)) await page.mouse.move(q.x, q.y);
  await page.mouse.up(); await page.waitForTimeout(300);
  const drawShot = await page.screenshot();
  // 演技：最初のジャンプの滞空の真ん中で止める
  await page.click('#startBtn');
  await page.waitForFunction(() => __ice.phase() === 'perf' && __ice.prog());
  await page.evaluate(() => __ice.pause(true));
  const tAir = await page.evaluate(() => { const p = __ice.prog().pieces.find(q => q.kind === 'air'); return p.t0 + (p.t1 - p.t0) * 0.5; });
  await page.evaluate(t => __ice.seek(t), tAir); await page.waitForTimeout(800);
  await page.evaluate(t => __ice.seek(t), tAir); await page.waitForTimeout(400);
  const perfShot = await page.screenshot();
  const tel = await page.evaluate(() => document.getElementById('telopNm').textContent);
  await page.close();
  if (errors.length) throw new Error('ゲーム画面でエラー: ' + errors.join(' / '));

  // ---------- 2) 合成 ----------
  const chars = (t, cls) => [...t].map((c, i) => `<span class="c ${cls}" style="--r:${[-4, 3, -2, 4, -3, 2][i % 6]}deg">${c}</span>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; color: #1b2350;
    font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans CJK JP", sans-serif;
    background: linear-gradient(120deg, #ff5fa8 0%, #b06eff 34%, #5abeff 64%, #46e1e6 84%, #ffd65a 100%); }
  .rays { position: absolute; inset: 0; background: repeating-conic-gradient(from 0deg at 76% 52%, rgba(255,255,255,.13) 0 9deg, rgba(255,255,255,0) 9deg 18deg); }
  .deco i { position: absolute; display: block; }
  .st { width: 30px; height: 30px; background: #fff4a8; clip-path: polygon(50% 0, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0 50%, 39% 39%); }
  .dot { width: 14px; height: 14px; border-radius: 50%; background: rgba(255,255,255,.75); }
  .sn { font-style: normal; font-size: 30px; color: rgba(255,255,255,.85); line-height: 1; }
  .left { position: absolute; left: 56px; top: 40px; width: 620px; }
  h1 { margin: 0; font-weight: 900; line-height: 1.12; color: #fff; letter-spacing: .01em; }
  h1 .ln { display: block; white-space: nowrap; }
  h1 .l1 { font-size: 62px; } h1 .l2 { font-size: 104px; margin-top: 2px; }
  h1 .sub { display: inline-block; margin-top: 14px; padding: 6px 22px; border-radius: 999px; background: #1b2350; color: #fff15c; font-size: 34px; letter-spacing: .08em; transform: rotate(-2deg); box-shadow: 0 6px 0 rgba(27,35,80,.35); }
  .c { display: inline-block; transform: rotate(var(--r));
    text-shadow: 0 5px 0 #1b2350, 5px 0 0 #1b2350, 0 -5px 0 #1b2350, -5px 0 0 #1b2350, 3.6px 3.6px 0 #1b2350, -3.6px 3.6px 0 #1b2350, 3.6px -3.6px 0 #1b2350, -3.6px -3.6px 0 #1b2350, 5px 12px 0 var(--sh); }
  .c:nth-child(3n+1) { --sh: #ff3d8b; } .c:nth-child(3n+2) { --sh: #ffb800; } .c:nth-child(3n) { --sh: #19c3e6; }
  .l2 .c { color: #fff7b0; }
  .lead { display: inline-block; margin-top: 22px; padding: 12px 22px; border-radius: 22px; background: #fff; font-size: 27px; font-weight: 900; line-height: 1.4;
    box-shadow: 0 0 0 4px #1b2350, 0 9px 0 4px #1b2350; }
  .lead b { color: #ff3d8b; }
  .tag { display: flex; gap: 10px; align-items: center; margin-top: 22px; }
  .tag span { padding: 6px 16px; border-radius: 999px; font-size: 20px; font-weight: 900; letter-spacing: .14em; box-shadow: 0 0 0 3px #1b2350, 0 5px 0 3px #1b2350; transform: rotate(var(--r)); }
  .tag span:nth-child(1) { background: #fff15c; --r: -4deg; } .tag span:nth-child(3) { background: #ff8cc6; --r: 3deg; } .tag span:nth-child(5) { background: #7ff0ff; --r: -3deg; }
  .tag em { font-style: normal; font-weight: 900; color: #fff; font-size: 24px; text-shadow: 0 0 4px #1b2350; }
  .url { position: absolute; left: 62px; bottom: 40px; padding: 10px 22px; border-radius: 999px; background: #1b2350; color: #fff; font-size: 25px; font-weight: 800; letter-spacing: .02em; }
  .url b { color: #ffd23f; }
  .phone { position: absolute; width: 238px; height: 423px; border-radius: 34px; padding: 9px; background: #1b2350; box-shadow: 0 16px 0 rgba(27,35,80,.35); }
  .phone img { display: block; width: 100%; height: 100%; border-radius: 26px; object-fit: cover; }
  .p1 { left: 690px; top: 120px; transform: rotate(-9deg); }
  .p2 { left: 900px; top: 70px; transform: rotate(7deg); }
  .trail { position: absolute; left: 640px; top: 420px; width: 560px; height: 200px; overflow: visible; }
  .trail path { fill: none; stroke: #fff; stroke-width: 9; stroke-linecap: round; stroke-dasharray: 3 22; }
  .shoe { position: absolute; width: 190px; height: 190px; left: 800px; top: 410px; transform: rotate(-10deg); filter: drop-shadow(0 10px 0 rgba(27,35,80,.35)); }
  </style></head><body>
  <div class="rays"></div>
  <div class="deco">
    <i class="st" style="left:30px;top:28px"></i><i class="st" style="left:610px;top:40px;transform:scale(.7)"></i><i class="st" style="left:1140px;top:30px;transform:scale(.8)"></i>
    <i class="st" style="left:660px;top:560px;transform:scale(.6)"></i><i class="dot" style="left:575px;top:330px"></i><i class="dot" style="left:1150px;top:380px"></i>
    <i class="sn" style="left:520px;top:22px">❄</i><i class="sn" style="left:850px;top:22px">❄</i>
  </div>
  <div class="left">
    <h1><span class="ln l1">${chars('フィギュアスケート', 'a')}</span><span class="ln l2">${chars('の軌跡', 'b')}</span><span class="sub">〜線を描けば滑る〜</span></h1>
    <div class="lead">線を描くと、スケーターが<br><b>その通りに滑って演技！</b></div>
    <div class="tag"><span>DRAW</span><em>›</em><span>SKATE</span><em>›</em><span>SCORE</span></div>
  </div>
  <div class="url">▶ <b>${URL_LABEL}</b></div>
  <div class="phone p1"><img src="${b64(drawShot)}"></div>
  <div class="phone p2"><img src="${b64(perfShot)}"></div>
  <svg class="trail" viewBox="0 0 560 200"><path d="M10 150 C90 150 110 90 170 96 C230 102 220 170 280 168 C350 166 340 70 420 76 C480 80 500 140 552 130"/></svg>
  <img class="shoe" src="${favicon}">
  </body></html>`;
  const og = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await og.setContent(html); await og.waitForTimeout(400);
  await og.screenshot({ path: OUT });
  await og.close();
  console.log(`wrote ${path.relative(ROOT, OUT)}（1200×630、テロップ「${tel}」）`);
} finally {
  await browser.close();
}
