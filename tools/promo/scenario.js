// 「フィギュアスケートの軌跡 〜線を描けば滑る〜」の告知動画の台本（npm run promo）。
// 構成：つかみ（4回転ルッツをスロー）→ タイトル → 線を描く → その線どおりに演技（×3 早送り）
//       → 惜しい失敗（急カーブ直後の転倒）→ 最終ポーズと結果の合計点 → エンドカード
// BGM はゲームと同じオリジナルワルツ「氷上のワルツ」（__game.audio.music で冒頭から通して流し、最後にフェードアウト）。
// 軌跡は tests/traces_v6.js の「上手い軌跡」（約 297m）と、ゲームのサンプル軌跡（転倒を含む）を使う。
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { goodTrace } = require('../../tests/traces_v6.js');

export const config = {
  slug: 'figure-skating-trace',
  url: 'https://game.chozo.net/figure-skating-trace', // エンドカードで 1 行に収まるよう末尾のスラッシュなし
  orientation: 'portrait',
  game: { width: 390, height: 693 },
  serveDir: '.', // ビルド済みの index.html をそのまま配信する
  gamePath: '/',
  music: false, // BGM はゲームのワルツを __game.audio.render で書き出す（make-bgm.mjs の曲は使わない）
};

const TITLE = 'フィギュア\nスケートの軌跡';
const SUB = '〜線を描けば滑る〜';
// ワルツの音量の倍率。ワルツ単体 -29.1 LUFS → ×0.36 で約 -38 LUFS（効果音 -25 LUFS より約 13 dB 小さく）
const BGM_GAIN = 0.36;

export default async function scenario(p) {
  await p.seed(34);
  const good = goodTrace().map(({ x, y }) => ({ x, y }));

  // ゲームの出来事に合わせた演出。区間ごとに on / off する
  let fxOn = false;
  const telopFx = async (fallback) => {
    if (!fxOn) return;
    const s = await p.state();
    const name = (s && s.telop) || fallback;
    p.fx(name.length > 9 ? name.replace('＋', '＋\n') : name, { y: 0.3, size: name.length > 7 ? 46 : 60, dur: 0.9 });
  };
  p.on('land', () => telopFx('着氷！'));
  p.on('spin', () => fxOn && p.fx('くるくる〜', { y: 0.3, size: 56, dur: 0.9, color: '#7ff0ff' }));
  p.on('steps', () => fxOn && p.fx('ステップ！', { y: 0.3, size: 56, dur: 0.9, color: '#ff8cc6' }));

  // ---------- 0〜2.5秒 つかみ：4回転ルッツの滞空をスローで ----------
  await p.call('startWith', good);
  const quad = await p.eval((_, w) => {
    const g = w.__game, s = g.state();
    for (const pc of s.pieces) {
      if (pc.kind !== 'air' || pc.fall) continue;
      g.seek((pc.t0 + pc.t1) / 2);
      const st = g.state();
      if (st.telop && /^4回転/.test(st.telop)) return pc;
    }
    return null;
  });
  if (!quad) throw new Error('4回転の滞空が見つからない');
  await p.call('seek', quad.t0 - 0.25);
  await p.skip(0.05);
  p.zoom(1.3, 0.01, { x: 0.5, y: 0.52 });
  await p.call('audio.music', 'start', 0, BGM_GAIN); // 撮る区間で呼ぶ（p.skip 中の呼び出しは捨てられる）
  await p.wait(0.3);
  p.speed(0.62, { badge: false });
  p.caption('4回転ルッツ！', { y: 0.16, size: 58, dur: 1.6 });
  await p.until((s) => s && s.t >= quad.t1, { max: 3 });
  p.speed(1, { badge: false });
  p.flash({ strength: 0.8 });
  p.shake(10, 0.3);
  p.zoom(1, 0.3);
  await p.wait(0.4);

  // ---------- タイトルと一言 ----------
  p.title({ title: TITLE, sub: SUB, dur: 2.8 });
  await p.wait(3.1);

  // ---------- 線を描く（本物と同じ入口でなぞる） ----------
  await p.eval((_, w) => { w.document.getElementById('againBtn').click(); });
  await p.skip(0.2);
  p.caption('指でリンクに\n1本の線を描く', { y: 0.12, size: 50, dur: 4.4 });
  const px = await p.eval((pts, w) => pts.map((q) => w.__game.toPx(q)), good);
  const frames = 132; // 4.4 秒で描き切る
  await p.call('touchDown', ...px[0]);
  for (let i = 1; i <= frames; i++) {
    const a = Math.floor(((i - 1) / frames) * (px.length - 1)) + 1, b = Math.floor((i / frames) * (px.length - 1)) + 1;
    await p.call('touchPath', px.slice(a, b));
    await p.wait(1 / 30);
  }
  await p.call('touchUp');
  await p.wait(0.4);

  // ---------- その線どおりに演技（×3 早送り） ----------
  await p.call('click', 'startBtn');
  await p.skip(0.1);
  p.caption('その通りに滑って\n自動で演技！', { y: 0.12, size: 50, dur: 1.5 });
  await p.wait(1.5);
  fxOn = true;
  p.speed(3);
  await p.wait(6.6);
  fxOn = false;
  p.speed(1);

  // ---------- 惜しい失敗：急カーブ直後のジャンプは転倒 ----------
  const fallTrace = await p.call('sampleTrace');
  await p.call('startWith', fallTrace);
  const fall = await p.eval((_, w) => w.__game.state().pieces.find((pc) => pc.kind === 'air' && pc.fall) || null);
  if (!fall) throw new Error('転倒する滞空が見つからない');
  await p.call('seek', fall.t0 - 0.9);
  await p.skip(0.05);
  p.caption('急カーブの直後は…', { y: 0.12, size: 50, dur: 2.4 });
  p.speed(0.7, { badge: false });
  p.on('fall', () => { p.fx('ドテッ！', { y: 0.36, size: 84, dur: 1.0, color: '#ff8cc6' }); p.shake(16, 0.4); });
  await p.until((s) => s && s.t >= fall.t1 + 0.5, { max: 4 });
  p.off('fall');
  p.speed(1);

  // ---------- 最終ポーズ → 結果の合計点 ----------
  await p.call('startWith', good);
  const g = await p.state();
  const endPiece = g.pieces.find((pc) => pc.kind === 'end');
  await p.call('seek', endPiece.t0 - 0.4);
  await p.skip(0.05);
  p.caption('線しだいで\n高得点！', { y: 0.12, size: 54, dur: 1.7 });
  p.speed(2, { badge: false });
  await p.until((s) => s && s.phase === 'result', { max: 4 });
  p.speed(1);
  p.flash({ strength: 0.6 });
  p.zoom(1.15, 0.4, { x: 0.5, y: 0.2 });
  await p.wait(1.6);
  p.zoom(1, 0.3);
  await p.wait(0.3);

  // ---------- エンドカード ----------
  p.endCard({ title: TITLE, sub: SUB, cta: '今すぐ遊べる！' });
  await p.wait(1);
  await p.call('audio.music', 'fade', 2);
  await p.wait(2);
}
