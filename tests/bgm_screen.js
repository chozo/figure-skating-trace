// v11 BGM（オリジナルワルツ「氷上のワルツ」）の画面テスト（Playwright）： node tests/bgm_screen.js → shots/16_*.png
// （v10 版を v11 の曲に合わせて書き換え。ライフサイクルの検査は v4/v10 と同じ）
// 実クリック「デモを見る」→ 演技中に AudioContext running・小節スケジュールが進む・実信号 RMS > 0 → 最終ポーズでフェード → 結果画面で停止
// 「同じ線でもう一度見る」で再開 → スキップで停止 →「もう一度描く」（描くフェーズ）で無音。OfflineAudioContext で 16 小節（19.2 秒）書き出し＋ループ境界（19.2 秒）と 24 秒地点の確認用に 21 小節（25.2 秒、フェードなし）。
const path = require('path'), fs = require('fs');
const { chromium } = require('./pw.js');
const OUT = path.resolve(__dirname, '../shots'); fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '../index.html') + '?debug';
let fail = 0; const errors = [];
const check = (n, ok, d) => { if (!ok) fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? '  ' + d : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 期待値は SPEC_v11 の表を音名で書き写したもの（実装データは参照しない）
const PCN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const noteMidi = n => { const m = n.match(/^([A-G])(#?)(\d)$/); return 12 * (+m[3] + 1) + PCN[m[1]] + (m[2] ? 1 : 0); };
const SPEC_MEL = ["D5 F#5 A5", "D6 A5", "B5 A5 G5", "F#5", "E5 G5 B5", "A5 F#5", "G5 E5 C#5", "D5", "A5 D6 F#6", "E6 D6", "C#6 E6 A5", "B5", "C#6 B5 A5", "B5 G5 E5", "F#5 E5 C#5", "D5"];
const W_MEL = SPEC_MEL.map(s => s.split(" ").map(noteMidi).join(","));
const W_CH = "D D G D Em D A7 D D A7 A7 G A7 G A7 D".split(" ");
const compOk = c => /^B\|C{3,4}\|C{3,4}$/.test(c);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { await page.screenshot({ path: path.join(OUT, n + '.png') }); console.log('    [shot] ' + n + '.png'); };
  const bgm = () => page.evaluate(() => __ice.bgm());
  const fmt = b => `state=${b.state} ctx=${b.ctxState} bars=${b.barsScheduled} now=${(b.now || 0).toFixed(2)} gain=${(b.gain ?? 0).toFixed(4)} rms=${(b.rms || 0).toFixed(4)} timer=${b.timer}`;

  await page.goto(URL); await page.waitForFunction(() => window.__ice); await page.waitForTimeout(1500);
  const t0 = await bgm();
  check('タイトル：BGM は鳴っていない（未開始）', t0.state === 'idle', fmt(t0));
  await page.click('#goDraw'); await page.waitForTimeout(800);
  const d0 = await bgm();
  check('描くフェーズ：BGM は鳴っていない', await page.evaluate(() => __ice.phase()) === 'draw' && d0.state === 'idle' && !d0.timer, fmt(d0));
  await page.reload(); await page.waitForFunction(() => window.__ice); await page.waitForTimeout(800);

  // --- デモ演技（実クリック） ---
  await page.click('#goDemo');
  await page.waitForTimeout(1200);
  const p1 = await bgm();
  check('演技開始後：phase=perf・AudioContext running・BGM playing', await page.evaluate(() => __ice.phase()) === 'perf' && p1.ctxState === 'running' && p1.state === 'playing', fmt(p1));
  const samples = []; for (let i = 0; i < 24; i++) { await sleep(250); samples.push(await bgm()); }
  const p2 = samples[samples.length - 1];
  check('演技中：小節スケジュールが進む（約 6 秒の待ちで +4 小節以上）・先読みは現在時刻の先 0〜2.5 秒', p2.barsScheduled >= p1.barsScheduled + 4 && p2.nextBarAt > p2.now && p2.nextBarAt - p2.now < 1.2 + 1.2 + 0.1, `${p1.barsScheduled} → ${p2.barsScheduled} 小節、次の小節頭まで ${(p2.nextBarAt - p2.now).toFixed(2)}s`);
  check('演技中：曲はワルツ（song=waltz）・和音が表どおり D D G D Em D A7 … の順', p2.song === 'waltz' && p2.chords.length >= 6 && p2.chords.every((c, i) => c === W_CH[i % 16]), p2.chords.join(' '));
  check('演技中：実際にスケジュールされたメロディが 1 小節目（D5 F#5 A5）から表どおり', p2.melody.length >= 6 && p2.melody.every((m, i) => m === W_MEL[i % 16]), p2.melody.join(' | '));
  check('演技中：実際にスケジュールされた伴奏が全小節「低音｜和音｜和音」（3/4 ワルツ型）', p2.comp.length >= 6 && p2.comp.every(compOk), [...new Set(p2.comp)].join(' , '));
  check('演技中：小節頭の間隔 = 1.2 秒（3/4・♩=150）', p2.bpm === 150 && p2.log.length >= 6 && p2.log.slice(1).every((l, i) => Math.abs(l.t - p2.log[i].t - 1.2) < 1e-9), p2.log.map(l => l.t.toFixed(3)).join(' '));
  // AnalyserNode の 1 窓（約 46ms）の瞬時 RMS。パッド・低音は減衰型なので拍の間で下がる → 24 回（0.25 秒おき）の平均と「ほぼゼロでない」回数で見る
  const rs = samples.map(s => s.rms), rmsMin = Math.min(...rs), rmsMax = Math.max(...rs), rmsAvg = rs.reduce((a, b) => a + b, 0) / rs.length, nz = rs.filter(r => r > 0.0005).length;
  check('演技中：BGM 出力の実信号（AnalyserNode）が鳴っている（24 回の平均 RMS > 0.005、全回 > 0.0005）・ゲイン 0.2', rmsAvg > 0.005 && nz === rs.length && Math.abs(p2.gain - 0.2) < 1e-3, `RMS 平均 ${rmsAvg.toFixed(4)}（${rmsMin.toFixed(4)}〜${rmsMax.toFixed(4)}）gain ${p2.gain.toFixed(3)}`);
  await shot('16_bgm_perf');

  // --- 最終ポーズでフェード → 結果画面で停止（終盤から実時間で再生して自然遷移） ---
  const endT0 = await page.evaluate(() => __ice.prog().pieces.find(p => p.kind === 'end').t0);
  const dur = await page.evaluate(() => __ice.prog().duration);
  // 終了ポーズの 1.5 秒前へ（旧 0.4 秒前は VM の遅い headless 前提。Mac の Chrome では 600ms 待つ間に end 区間へ入ってしまうため余裕を取る）
  await page.evaluate(t => __ice.seek(t), endT0 - 1.5);
  await page.waitForTimeout(600);
  const e0 = await bgm();
  check('最終ポーズ直前：まだ playing', e0.state === 'playing', fmt(e0));
  // headless では描画が重く演技時計が音声時計より遅れるので、BGM 状態が fading に変わる瞬間を 30ms 間隔で待つ
  await page.waitForFunction(() => __ice.bgm().state !== 'playing', null, { timeout: 60000, polling: 30 });
  const e1 = await bgm(), gt = await page.evaluate(() => ({ t: __ice.state().t, kind: __ice.state().kind }));
  await sleep(300); const e1b = await bgm();
  check('最終ポーズ（end 区間）に入った時点でフェードアウト開始（1.5 秒・ゲインが下がっていく）', e1.state === 'fading' && gt.kind === 'end' && Math.abs(e1.fadeEnd - e1.fadeAt - 1.5) < 1e-6 && e1b.gain < e1.gain && e1.gain <= 0.2,
    `演技 t=${gt.t.toFixed(2)}（end 開始 ${endT0.toFixed(2)}）gain ${e1.gain.toFixed(3)} → 0.3 秒後 ${e1b.gain.toFixed(3)}  fade ${e1.fadeAt.toFixed(2)}→${e1.fadeEnd.toFixed(2)}`);
  await shot('16_bgm_endpose_fading');
  await page.waitForFunction(() => __ice.phase() === 'result', null, { timeout: 60000 });
  await page.waitForTimeout(400);
  const r1 = await bgm(), r1rms = await page.evaluate(() => __ice.bgm().rms);
  check('結果画面（自然遷移）：BGM stopped・スケジューラ停止・ゲイン ≈ 0（フェード完了）・出力切断', r1.state === 'stopped' && !r1.timer && !r1.current && r1.gain < 0.001 && r1.now >= r1.fadeEnd, fmt(r1) + ` 最終ポーズ ${(dur - endT0).toFixed(2)}s > フェード 1.5s`);
  const bars1 = r1.barsScheduled; await sleep(2500); const r2 = await bgm();
  check('結果画面で 2.5 秒待っても小節が増えない', r2.barsScheduled === bars1 && r2.state === 'stopped', `${bars1} → ${r2.barsScheduled}`);
  await shot('16_bgm_result_stopped');

  // --- 同じ線でもう一度見る → 再開、スキップ → 停止 ---
  await page.click('#replayBtn'); await page.waitForTimeout(300);
  const qs = []; for (let i = 0; i < 12; i++) { await sleep(250); qs.push(await bgm()); }
  const q1 = qs[qs.length - 1], qAvg = qs.reduce((a, b) => a + b.rms, 0) / qs.length;
  check('「同じ線でもう一度見る」：新しい BGM が 1 小節目（D5 F#5 A5）から再開（playing・12 回の平均 RMS > 0.005）', q1.state === 'playing' && q1.current && q1.melody[0] === W_MEL[0] && q1.chords[0] === 'D' && Math.abs(q1.log[0].t - q1.startAt) < 1e-9 && q1.startAt > r1.now && qAvg > 0.005, fmt(q1) + ` 平均RMS ${qAvg.toFixed(4)}`);
  await page.click('#skipBtn'); await page.waitForTimeout(700);
  const q2 = await bgm();
  check('スキップで結果画面へ：BGM は短いフェード（0.25 秒）で stopped', await page.evaluate(() => __ice.phase()) === 'result' && q2.state === 'stopped' && !q2.timer && q2.gain < 0.001, fmt(q2));
  await page.click('#againBtn'); await page.waitForTimeout(800);
  const q3 = await bgm();
  check('「もう一度描く」→ 描くフェーズでも BGM なし', await page.evaluate(() => __ice.phase()) === 'draw' && q3.state === 'stopped' && !q3.timer, fmt(q3));

  // --- OfflineAudioContext：同じエンジンで 16 小節（19.2 秒）書き出し ---
  const off = await page.evaluate(() => __ice.bgmOffline(16));
  const expLen = Math.round(19.2 * 44100);
  check('Offline：長さが 16 小節ちょうど（19.2 秒 × 44100）', off.length === expLen && off.scheduledBars === 16, `${off.length} samples = ${off.duration.toFixed(4)}s（期待 ${expLen}）`);
  check('Offline：無音でない（ピーク > 0.05・全体 RMS > 0.005）・NaN なし', off.peak > 0.05 && off.rms > 0.005 && off.nan === 0, `peak ${off.peak.toFixed(3)} RMS ${off.rms.toFixed(4)}`);
  check('Offline：音量の目安（全体 RMS 0.02〜0.03 程度 → 0.015〜0.035 で判定）', off.rms >= 0.015 && off.rms <= 0.035, `RMS ${off.rms.toFixed(4)}`);
  check('Offline：音割れなし（ピーク < 0.5、BGM バス単体）', off.peak < 0.5, `peak ${off.peak.toFixed(3)}`);
  check('Offline：フェード前の各小節（1〜15）の RMS > 0.005', off.perBar.slice(0, 15).every(b => b.rms > 0.005), off.perBar.map(b => b.rms.toFixed(3)).join(' '));
  check('Offline：小節のつなぎ目（前後 50ms、15 か所）すべて RMS > 0.005', off.seams.length === 15 && off.seams.every(s => s > 0.005), off.seams.map(s => s.toFixed(3)).join(' '));
  check('Offline：フェード前の 20ms 窓の最小 RMS > 0.002（どこにも途切れがない）', off.minWin20 > 0.002, off.minWin20.toFixed(4));
  check('Offline：最後の 1.5 秒でフェード（最終小節の RMS < 15 小節目）', off.perBar[15].rms < off.perBar[14].rms, `${off.perBar[14].rms.toFixed(3)} → ${off.perBar[15].rms.toFixed(3)}`);
  check('Offline：和音列・メロディ列・伴奏型が表どおり', off.chords.join(' ') === W_CH.join(' ') && off.melody.join('|') === W_MEL.join('|') && off.comp.length === 16 && off.comp.every(compOk));
  // ループ境界（16 → 17 小節目 = 曲の頭に戻る所、19.2 秒）と 24 秒地点（21 小節目の頭）：21 小節（25.2 秒）をフェードなしで書き出す
  const offL = await page.evaluate(() => __ice.bgmOffline(21, 44100, true));
  const m192 = offL.marks.find(m => m.t === 19.2), m24 = offL.marks.find(m => m.t === 24);
  check('Offline（21 小節・フェードなし）：ループ境界 19.2 秒の前後 50ms RMS > 0.005・17 小節目は 1 小節目と同じメロディ・和音', m192.rms > 0.005 && offL.seams[15] > 0.005 && offL.melody[16] === W_MEL[0] && offL.chords[16] === 'D',
    `19.2 秒 RMS ${m192.rms.toFixed(3)}`);
  check('Offline（21 小節・フェードなし）：24 秒地点の前後 50ms RMS > 0.005・全体の 20ms 最小 RMS > 0.002・ピーク < 0.5', m24.rms > 0.005 && offL.minWin20 > 0.002 && offL.peak < 0.5 && offL.nan === 0,
    `24 秒 RMS ${m24.rms.toFixed(3)} 最小窓 ${offL.minWin20.toFixed(4)} peak ${offL.peak.toFixed(3)} 全体 RMS ${offL.rms.toFixed(4)}`);

  check('ページエラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
