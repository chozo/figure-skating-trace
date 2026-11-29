// 軌跡解析の論理テスト： node tests/logic.test.js
const path = require('path');
const L = require(path.resolve(__dirname, '../src/logic.js'));
const { line, arc } = L.gen;
let pass = 0, fail = 0;
function check(name, ok, detail) { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? '  — ' + detail : ''}`); }
const P = (x, y) => ({ x, y });
function summary(an) { return an.elements.map(e => `${e.name}${e.status !== 'ok' ? '(' + e.status + ')' : ''}[${e.len}m]`).join(', ') + ` 計${an.total}`; }
const of = (an, t) => an.elements.filter(e => e.type === t);
// 決定的な疑似乱数（手ぶれ再現）
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function jitter(pts, amp, seed) { const r = rng(seed); return pts.map(p => ({ x: p.x + (r() - 0.5) * 2 * amp, y: p.y + (r() - 0.5) * 2 * amp })); }
// タートル：位置と向き（度、0=右・90=下・-90=上）から fwd（直進）/ turn（半径 r で deg 回る：+ は画面上で時計回り）/ corner（その場で角）
function turtle(x, y, hDeg) {
  const pts = [P(x, y)]; let h = hDeg * Math.PI / 180;
  const T = {
    pts,
    fwd(len) { const a = pts[pts.length - 1]; line(a, P(a.x + len * Math.cos(h), a.y + len * Math.sin(h)), pts); return T; },
    turn(r, deg) { const a = pts[pts.length - 1], sg = Math.sign(deg), c = P(a.x - sg * r * Math.sin(h), a.y + sg * r * Math.cos(h));
      const a0 = Math.atan2(a.y - c.y, a.x - c.x); arc(c, r, a0, a0 + deg * Math.PI / 180, pts); h += deg * Math.PI / 180; return T; },
    corner(deg) { h += deg * Math.PI / 180; return T; },
  };
  return T;
}
const inRink = pts => pts.every(L.insideRink);

console.log('1) 長い直線 → 高回転ジャンプ（v5：10m 未満はジャンプなし／10〜21m トリプル／21m 以上クワッド）');
{
  // 直線（下→上）の後、半径 10m の緩やかカーブ（つなぎ・要素にならない）で最低長さ 40m を満たす
  const mk = len => turtle(-10, 26, -90).fwd(len).turn(10, 270).pts;
  // v12：単独直線の 1 つ目はアクセルで、アクセルはトリプルまで → 23m もトリプル（4 回転は他の 5 種のみ。v12.test で確認）
  for (const [len, rot, tag] of [[11.5, 3, 'v5更新'], [16.5, 3, 'v5更新'], [23, 3, 'v12更新']]) {
    const o = mk(len), an = L.analyze(o), js = of(an, 'jump');
    check(`[${tag}] 直線 ${len}m → ${L.JUMP_NAME[rot]}${tag === 'v12更新' ? '（1 つ目＝アクセルは 21m 以上でもトリプルまで）' : ''}（他の要素なし）`, inRink(o) && an.ok && js.length === 1 && js[0].rot === rot && js[0].status === 'ok' && an.elements.length === 1, summary(an));
  }
  { const o = mk(7), an = L.analyze(o);
    check('[v5更新] 直線 7m → ジャンプにならない（要素なし。v4 まではシングル）', inRink(o) && an.ok && an.elements.length === 0, summary(an)); }
  const q = of(L.analyze(mk(23)), 'jump')[0];
  check('[v12更新] 単独の直線ジャンプは 1 つ目＝アクセル。23m でもトリプルアクセル（基礎点 8.00）。基礎点表の 4回転アクセル 12.50 > 8.00 は表として残す（ISU 概数）', q && q.kind === 'A' && q.name === 'トリプルアクセル' && q.base === 8.0 && L.BASE.jump.A[3] === 8.0 && L.BASE.jump.A[4] > L.BASE.jump.A[3], q && q.name + ' ' + q.base);
  const o2 = jitter(mk(23), 0.12, 7), an2 = L.analyze(o2);
  check('[v12更新] 手ぶれ（±0.12m）入りの 23m 直線でもジャンプ 1 つ（1 つ目＝アクセルなのでトリプル）', of(an2, 'jump').length === 1 && of(an2, 'jump')[0].rot === 3 && of(an2, 'jump')[0].kind === 'A', summary(an2));
}

console.log('2) 小さい円／ループ → スピン');
{
  const o = turtle(0, 20, -90).fwd(4).turn(1.5, 360).fwd(4).turn(6, 270).pts;
  const an = L.analyze(o);
  check('（前提）軌跡はリンク内', inRink(o));
  check('半径 1.5m の小ループ 1 つ → スピン 1 つ（3.0 点）', of(an, 'spin').length === 1 && of(an, 'spin')[0].base === 3.0, summary(an));
  check('小ループの入り・出（4m 直線）はジャンプにならない', of(an, 'jump').length === 0, summary(an));
  check('小ループの自己交差はコレオ扱いにしない', of(an, 'choreo').length === 0, summary(an));
  const o2 = turtle(0, 22, -90).fwd(4).turn(1.2, -720).fwd(4).turn(6, 270).pts;
  const an2 = L.analyze(o2);
  check('二重ループ（2 周）→ スピン 2 つ', inRink(o2) && of(an2, 'spin').length === 2, summary(an2));
  const tt = turtle(-8, 26, -90).fwd(3);
  for (let i = 0; i < 6; i++) tt.turn(1.4, 360).fwd(3.5);
  tt.turn(8, 180);
  const o3 = tt.pts, an3 = L.analyze(o3), sp = of(an3, 'spin');
  check('[v6更新] 小ループ 6 回 → スピン 3 回まで加点（基礎点 3.00＋GOE）・残り 3 回は上限超過で 0 点（GOE なし）', inRink(o3) && sp.length === 6 && sp.filter(e => e.status === 'ok' && e.baseValue === 3 && e.points === Math.round((3 + e.goe) * 100) / 100).length === 3 && sp.filter(e => e.status === 'over' && e.points === 0 && e.goe === 0).length === 3, summary(an3));
  const o4 = turtle(0, 20, -90).fwd(4).turn(4.5, 360).fwd(4).turn(6, 270).pts, an4 = L.analyze(o4);
  check('半径 4.5m の大きめのループはスピンにならない（交差 → コレオ）', of(an4, 'spin').length === 0 && of(an4, 'choreo').length === 1, summary(an4));
}

console.log('3) S字・小刻みカーブの連続 → ステップシークエンス');
{
  const o = [P(0, 26)];
  for (let i = 1; i <= 200; i++) { const d = 20 * i / 200; o.push(P(1.2 * Math.sin(2 * Math.PI * d / 5), 26 - d)); }
  arc(P(9, 6), 9, Math.PI, 2 * Math.PI, o);
  const an = L.analyze(o);
  check('S字連続（振幅 1.2m・波長 5m・20m）→ ステップ 1 つ（3.3 点）', of(an, 'step').length === 1 && of(an, 'step')[0].base === 3.3, summary(an));
  check('S字連続区間はジャンプにもスピンにもならない', of(an, 'jump').length === 0 && of(an, 'spin').length === 0, summary(an));
  // 手ぶれ入りでも
  const an2 = L.analyze(jitter(o, 0.08, 3));
  check('手ぶれ（±0.08m）入りでもステップ', of(an2, 'step').length === 1, summary(an2));
  // S字 1 回だけ（符号反転 1 回）はステップにならない
  const o3 = [P(-6, 26)]; arc(P(-3, 26), 3, Math.PI, 2 * Math.PI, o3); arc(P(3, 26), 3, Math.PI, 0, o3); arc(P(9 + 3, 26), 9, Math.PI, 1.5 * Math.PI, o3); line(P(12, 17), P(14, 17), o3);
  const an3 = L.analyze(o3.concat([]));
  check('S字 1 回（反転 1 回）だけではステップにならない', of(an3, 'step').length === 0, summary(an3));
}

console.log('4) 交差／8の字 → コレオシークエンス加点（1 回まで）');
{
  const o = [];
  for (let i = 0; i <= 600; i++) { const t = -0.2 + (2 * Math.PI + 0.4) * i / 600; o.push(P(7 * Math.sin(2 * t), 20 * Math.sin(t))); }
  const an = L.analyze(o);
  const ch = of(an, 'choreo');
  check('[v6更新] 8の字（レムニスケート）→ コレオ（基礎点 2.00＋GOE）が 1 回', ch.length === 1 && ch[0].baseValue === 2.0 && ch[0].points === Math.round((2 + ch[0].goe) * 100) / 100, summary(an) + ` 交差 ${ch[0] && ch[0].crossDeg.toFixed(0)}° GOE ${ch[0] && ch[0].goe}`);
  check('8の字の大ループはスピンにならない', of(an, 'spin').length === 0, summary(an));
  // 2 回交差しても加点は 1 回
  const o2 = []; for (let i = 0; i <= 900; i++) { const t = -0.2 + (3 * Math.PI) * i / 900; o2.push(P(7 * Math.sin(2 * t), 20 * Math.sin(t))); }
  const an2 = L.analyze(o2);
  check('交差が複数あってもコレオ加点は 1 回', of(an2, 'choreo').length === 1, summary(an2));
}

console.log('5) 急カーブ直後の無理なジャンプ → 格下げ／転倒（決定的ルール）');
{
  // [v5更新] 緩やかな弧（半径 6m）→ 5m 直線（v5 ではジャンプにならない）→ 角（turnDeg）→ len の直線 → 緩やかな弧
  //   v4 までは角の手前を 12m 直線（ダブル）にしていたが、v5 では 12m＝トリプルになり角の直後の直線がコンビの続きに連結されるため、
  //   角の手前を「ジャンプにならない短い直線」に変えて、急カーブ直後ルールを単独ジャンプ（＝コンビの 1 つ目）に対して検証する
  //   （角の手前が短くなって総延長が 40m を切る軌跡は、終わりのつなぎカーブを延ばして最低長さを満たした）
  const vee = (turnDeg, len) => turtle(-12, 6, -90).turn(6, 150).fwd(5).corner(turnDeg).fwd(len).turn(6, -90).pts;
  const oF = vee(-150, 23), anF = L.analyze(oF), jF = of(anF, 'jump');
  check('[v12更新] 鋭角 150° の角の直後の 23m 直線（アクセル＝トリプルまで）→ トリプルアクセル転倒・基礎点 0＋GOE −1.00（転倒演出つき）', inRink(oF) && jF.length === 1 && jF[0].rot === 3 && jF[0].kind === 'A' && jF[0].status === 'fall' && jF[0].baseValue === 0 && jF[0].goe === -1 && jF[0].points === -1, summary(anF));
  const prF = L.buildProgram(anF);
  check('  転倒は演技プログラムに fall ピースとして入る', prF.pieces.some(p => p.kind === 'fall' && p.el === anF.elements.indexOf(jF[0])));
  const oT = vee(-150, 16.5), jT = of(L.analyze(oT), 'jump');
  check('[v5更新] 鋭角 150° 直後の 16.5m（トリプル）→ 転倒', inRink(oT) && jT.length === 1 && jT[0].rot === 3 && jT[0].status === 'fall', summary(L.analyze(oT)));
  const oD = turtle(-13, 24, 0).fwd(5).corner(-90).fwd(23).turn(7, 90).turn(7, 60).pts, anD = L.analyze(oD), jD = of(anD, 'jump');
  const qd = jD.find(e => e.kind === 'A');
  check('[v12更新] 90° の角の直後の 23m 直線（1 つ目＝アクセル、トリプルまで）→ トリプルアクセル→ダブルアクセルに格下げ（基礎点 3.30・GOE 0。後半なら ×1.1、種類は維持）', inRink(oD) && qd && qd.status === 'downgrade' && qd.rot === 3 && qd.rotDone === 2 && qd.base === 3.3 && qd.goe === 0 && qd.points === (qd.bonus ? 3.63 : 3.3) && qd.name === 'ダブルアクセル' && qd.attempt === 'トリプルアクセル', summary(anD) + (qd && qd.bonus ? '（後半×1.1）' : ''));
  const oS = turtle(-13, 26, 0).fwd(2).turn(8, -90).fwd(23).turn(8, 90).pts, anS = L.analyze(oS), jS = of(anS, 'jump');
  check('[v12更新] 同じ 23m 直線でも半径 8m のカーブから入れば格下げなし（アクセルなのでトリプルアクセル成功）', inRink(oS) && jS.length === 1 && jS[0].rot === 3 && jS[0].rotDone === 3 && jS[0].status === 'ok', summary(anS));
  const r1 = JSON.stringify(L.analyze(oF).elements), r2 = JSON.stringify(L.analyze(oF).elements);
  check('同一入力 → 同一結果（確率要素なし）', r1 === r2);
  const o1 = vee(-150, 8), an1 = L.analyze(o1);
  check('[v5更新] 鋭角直後の短い直線（8m）はジャンプにならない（v4 まではシングル・格下げなし）', inRink(o1) && of(an1, 'jump').length === 0, summary(an1));
  const o2 = vee(-150, 11.5), j2 = of(L.analyze(o2), 'jump');
  check('[v6更新] 鋭角 150° 直後の 11.5m（トリプルアクセル）→ 転倒・−1.00（v4 まではダブル→シングルに格下げ）', inRink(o2) && j2.length === 1 && j2[0].rot === 3 && j2[0].status === 'fall' && j2[0].points === -1, summary(L.analyze(o2)));
  const o2b = turtle(-13, 24, 0).fwd(5).corner(-90).fwd(11.5).turn(7, 90).turn(7, 90).turn(7, 60).pts, j2b = of(L.analyze(o2b), 'jump');
  check('[v5更新] 90° の角の直後の 11.5m → トリプルアクセル→ダブルアクセルに格下げ（3.30 点。単独ダブルは格下げ時のみの承認済み例外）', inRink(o2b) && j2b.length === 1 && j2b[0].rot === 3 && j2b[0].status === 'downgrade' && j2b[0].rotDone === 2 && j2b[0].name === 'ダブルアクセル' && j2b[0].points === 3.3, summary(L.analyze(o2b)));
  const o6 = turtle(-12, 26, -30).fwd(5).corner(-60).fwd(23).turn(6, 90).turn(6, 60).pts, j6 = of(L.analyze(o6), 'jump');
  check('[v12更新] 60° の角（閾値 70° 未満）なら 23m は格下げなし（アクセルなのでトリプルアクセル成功）', inRink(o6) && j6.length === 1 && j6[0].rot === 3 && j6[0].rotDone === 3 && j6[0].status === 'ok', summary(L.analyze(o6)));
}

console.log('6) 緩やかな大きなカーブのみ → ジャンプにならない');
{
  const o = turtle(-8, -26, 90).turn(10, -60).turn(10, 120).turn(10, -120).turn(10, 60).pts; // 半径 10m の大きな S 字の連続
  const an = L.analyze(o);
  check('半径 10m の大きな S 字カーブの連続（約 63m）→ 要素なし・0 点', inRink(o) && an.ok && an.elements.length === 0 && an.total === 0, summary(an));
  const o2 = [P(-12, 14)]; arc(P(0, 14), 12, Math.PI, 2.2 * Math.PI, o2);
  const an2 = L.analyze(o2);
  check('半径 12m の大きな弧（約 45m）→ ジャンプなし', an2.ok && of(an2, 'jump').length === 0, summary(an2));
}

console.log('7) 最低長さ・リンク内クランプ');
{
  const o = [P(0, 0)]; line(P(0, 0), P(0, -20), o);
  const an = L.analyze(o);
  check('20m の線は「短い」判定（ok=false, reason=short）', !an.ok && an.reason === 'short');
  const c = L.clampToRink(P(40, -80));
  check('リンク外の点は角丸の内側へ押し込まれる', L.insideRink(c) && Math.abs(c.x) < 15 && Math.abs(c.y) < 30, JSON.stringify(c));
  check('リンク内の点はそのまま', JSON.stringify(L.clampToRink(P(3, 4))) === JSON.stringify(P(3, 4)));
}

console.log('8) 演技プログラム（タイムライン・カメラ・テロップ）');
{
  const an = L.analyze(L.sampleTrace()), pr = L.buildProgram(an);
  const types = an.elements.map(e => e.type + ':' + e.status);
  check('サンプル軌跡はリンク内', L.sampleTrace().every(L.insideRink));
  check('サンプル軌跡に ジャンプ・スピン・ステップ・転倒・コレオ が含まれる', ['jump:ok', 'spin:ok', 'step:ok', 'jump:fall', 'choreo:ok'].every(x => types.includes(x)), summary(an));
  check('合計点 = 要素点の和', Math.abs(an.total - an.elements.reduce((s, e) => s + e.points, 0)) < 1e-9, an.total);
  check('演技時間が有限（10〜120 秒）', pr.duration > 10 && pr.duration < 120, pr.duration.toFixed(1) + 's');
  check('開始はワイド', L.cameraAt(pr, 0.5) === 'wide');
  const end = L.sampleAt(pr, pr.duration), last = an.pts[an.n - 1];
  check('終了時は軌跡の終点で静止（ワイド）', end.kind === 'end' && Math.hypot(end.x - last.x, end.y - last.y) < 1e-9 && L.cameraAt(pr, pr.duration - 0.1) === 'wide');
  const air = pr.pieces.find(p => p.kind === 'air');
  const mid = (air.t0 + air.t1) / 2, sa = L.sampleAt(pr, mid);
  check('ジャンプ中はローアングル・滞空高さ > 0・空中回転', L.cameraAt(pr, mid) === 'low' && sa.h > 0.3 && sa.spin > 0, `h=${sa.h.toFixed(2)} spin=${sa.spin.toFixed(2)}`);
  check('ジャンプ直前（踏切 0.5 秒前）からローアングル', L.cameraAt(pr, air.t0 - 0.5) === 'low');
  const tp = L.telopAt(pr, mid);
  check('ジャンプ中のテロップは要素名', tp && tp.text === an.elements[air.el].attempt, tp && tp.text);
  const sp = pr.pieces.find(p => p.kind === 'spin');
  const s1 = L.sampleAt(pr, sp.t0 + (sp.t1 - sp.t0) * 0.4), s2 = L.sampleAt(pr, sp.t0 + (sp.t1 - sp.t0) * 0.6);
  check('スピン中はその場（位置不変）で回転角が増える', Math.hypot(s1.x - s2.x, s1.y - s2.y) < 1e-9 && s2.spin > s1.spin + 3 && L.cameraAt(pr, sp.t0 + 1) === 'spin');
  const st = pr.pieces.find(p => p.kind === 'move' && p.sub === 'step');
  check('ステップ中は横からの引き（side）カメラ', L.cameraAt(pr, (st.t0 + st.t1) / 2) === 'side');
  const gl = pr.pieces.find(p => p.kind === 'move' && p.sub === 'glide' && p.t1 - p.t0 > 1.2);
  check('通常滑走はトラッキング', L.cameraAt(pr, (gl.t0 + gl.t1) / 2) === 'track');
  const fl = pr.pieces.find(p => p.kind === 'fall');
  check('転倒演出のピースがあり、転倒中は fall 量 1', fl && L.sampleAt(pr, (fl.t0 + fl.t1) / 2).fall === 1);
  const runP = pr.pieces.find(p => p.kind === 'move' && p.sub === 'run');
  check('直線（助走）で加速する', runP.vs[runP.vs.length - 1] > runP.vs[0] + 1, `${runP.vs[0].toFixed(1)} → ${runP.vs[runP.vs.length - 1].toFixed(1)} m/s`);
  check('最終スコア表示 = 合計点', L.scoreAt(pr, pr.duration) === an.total);
  // 位置の連続性（ワープなし）
  let maxJump = 0, prev = L.sampleAt(pr, 0);
  for (let t = 0.02; t <= pr.duration; t += 0.02) { const s = L.sampleAt(pr, t); maxJump = Math.max(maxJump, Math.hypot(s.x - prev.x, s.y - prev.y)); prev = s; }
  check('20ms ごとの移動量が 0.4m 以下（ワープなし）', maxJump < 0.4, maxJump.toFixed(3) + 'm');
}

console.log('9) v2 通常滑走のストローク（1 蹴りごとの長いストローク）');
{
  // 通常滑走（glide）と助走（run）の区間を 5ms 刻みで実時刻サンプリングし、脚の状態（strokePose(st.dist)）を追う
  function walk(pr) {
    const runs = []; let cur = null;
    for (let t = 0; t <= pr.duration; t += 0.005) {
      const st = L.sampleAt(pr, t);
      const on = st.kind === 'move' && (st.sub === 'glide' || st.sub === 'run');
      if (!on) { if (cur) runs.push(cur), cur = null; continue; }
      const sp = L.strokePose(st.dist);
      if (!cur) cur = [];
      cur.push({ t, d: st.dist, side: sp.side, phase: sp.phase, k: sp.k, fh: sp.freeHip, fk: sp.freeKnee, sp, speed: st.speed });
    }
    if (cur) runs.push(cur);
    return runs;
  }
  const traces = {
    sample: L.sampleTrace(),
    bigS: turtle(-8, -26, 90).turn(10, -60).turn(10, 120).turn(10, -120).turn(10, 60).pts,
    longArc: (() => { const o = [P(-12, 14)]; arc(P(0, 14), 12, Math.PI, 2.2 * Math.PI, o); return o; })(),
  };
  let totD = 0, totSw = 0, holds = [], holdD = [], alternOK = true, swTimes = [];
  for (const [nm, o] of Object.entries(traces)) {
    const pr = L.buildProgram(L.analyze(o));
    for (const r of walk(pr)) {
      totD += r[r.length - 1].d - r[0].d;
      let lastSwT = null;
      for (let i = 1; i < r.length; i++) {
        if (r[i].side !== r[i - 1].side) { totSw++; if (r[i].k !== r[i - 1].k + 1) alternOK = false; if (lastSwT != null) swTimes.push(r[i].t - lastSwT); lastSwT = r[i].t; }
      }
      // フリーレッグ「後方に伸ばした」姿勢（hip ≥ 0.6rad ≈ 34° 後方・膝 ≤ 0.15rad でほぼ伸展）の連続持続
      let h0 = null;
      for (let i = 0; i < r.length; i++) {
        const ext = r[i].fh >= 0.6 && r[i].fk <= 0.15;
        if (ext && h0 == null) h0 = i;
        if ((!ext || i === r.length - 1) && h0 != null) {
          const a = r[h0], b = r[i], whole = h0 > 0 && i < r.length - 1; // 区間の端で切れたものは除外
          if (whole) { holds.push(b.t - a.t); holdD.push(b.d - a.d); }
          h0 = null;
        }
      }
    }
  }
  const per20 = totSw / totD * 20, strokeLen = totD / Math.max(1, totSw);
  const v1per20 = 20 / (Math.PI / 1.1 * L.P.STEP); // v1：sin(idx×1.1) の符号反転間隔 = π/1.1 点 × 0.5m
  check(`(a) 通常滑走 20m あたりの脚の切り替え回数 ≤ 6（目安 ≤ 5）`, per20 <= 6, `実測 ${per20.toFixed(2)} 回/20m（平均ストローク ${strokeLen.toFixed(2)}m、滑走計 ${totD.toFixed(1)}m・切替 ${totSw} 回。v1 は ${v1per20.toFixed(1)} 回/20m）`);
  check('(a) 目安：20m あたり 5 回以下（1 ストローク 4〜6m）', per20 <= 5 && strokeLen >= 4 && strokeLen <= 6, `${per20.toFixed(2)} 回 / ${strokeLen.toFixed(2)}m`);
  const swMed = swTimes.slice().sort((a, b) => a - b)[swTimes.length >> 1] || 0;
  check('(a) 脚の切り替え間隔（時間）が 0.5 秒以上', swTimes.length > 3 && Math.min(...swTimes) >= 0.5, `最短 ${Math.min(...swTimes).toFixed(2)}s・中央値 ${swMed.toFixed(2)}s・最長 ${Math.max(...swTimes).toFixed(2)}s（${swTimes.length} 区間）`);
  const hMin = Math.min(...holds), hdMin = Math.min(...holdD);
  check('(b) 滑走フェーズでフリーレッグを後方に伸ばした姿勢が 1 ストロークあたり 0.35 秒以上・3m 以上持続', holds.length > 3 && hMin >= 0.35 && hdMin >= 3, `${holds.length} ストローク：最短 ${hMin.toFixed(2)}s / ${hdMin.toFixed(2)}m、平均 ${(holds.reduce((s, x) => s + x, 0) / holds.length).toFixed(2)}s`);
  check('(c) ストロークごとに左右が交互に入れ替わる（同じ脚の連続なし・番号が 1 ずつ進む）', alternOK && totSw > 5);
  // 純関数としての性質
  const sides = []; for (let k = 0; k < 8; k++) sides.push(L.strokeAt(k * L.STROKE.LEN + 2).side);
  check('(c) strokeAt：L,R,L,R… と交互', sides.join('') === 'LRLRLRLR', sides.join(''));
  let maxDelta = 0, keyAt = '';
  const KEYS = ['hipL', 'hipR', 'kneeL', 'kneeR', 'spreadL', 'spreadR', 'shift', 'roll', 'crouch'];
  for (let d = 0.005; d < 40; d += 0.005) { const a = L.strokePose(d - 0.005), b = L.strokePose(d); for (const k of KEYS) { const dd = Math.abs(b[k] - a[k]); if (dd > maxDelta) { maxDelta = dd; keyAt = `${k}@${d.toFixed(3)}m`; } } }
  check('脚のポーズは距離に対して連続（5mm あたり変化 ≤ 0.03rad、ストローク境界で飛ばない）', maxDelta <= 0.03, `最大 ${maxDelta.toFixed(4)}（${keyAt}）`);
  const g = L.strokePose(2.5);
  check('滑走フェーズ中は支持脚 1 本：支持脚の hip は前寄り（≤0）、フリーレッグは後方（≥0.6）', g.phase === 'glide' && g.side === 'L' && g.hipL <= 0 && g.hipR >= 0.6 && g.kneeR <= 0.15, `hipL=${g.hipL.toFixed(2)} hipR=${g.hipR.toFixed(2)} kneeR=${g.kneeR.toFixed(2)}`);
  // 滑走中は脚を動かさない：glide フェーズ内でのフリーレッグ hip の変化幅
  let gmin = 9, gmax = -9; for (let d = 0; d < 5; d += 0.01) { const s = L.strokePose(d); if (s.phase === 'glide') { gmin = Math.min(gmin, s.freeHip); gmax = Math.max(gmax, s.freeHip); } }
  check('滑走フェーズ中のフリーレッグの動きは小さい（hip 変化幅 ≤ 0.1rad）', gmax - gmin <= 0.1, `${gmin.toFixed(2)}〜${gmax.toFixed(2)}`);
  // 蹴り出しの増速：ジャンプ助走は基調速度が上がり続けるので「最高速の位置」ではなく、0.5m ごとの速度増分で比べる。
  // 蹴り出し（u≈0.05→0.15）の増分が、同じストロークの滑走中（u≥0.25）の増分の最大より大きく、滑走中は減速しても緩やか（≥ -2%/0.5m）
  const prS = L.buildProgram(L.analyze(L.sampleTrace())), runs = prS.pieces.filter(p => p.kind === 'move' && p.sub === 'run');
  let surgeOK = true, nStroke = 0; const pushInc = [], glideInc = [];
  const byK = {};
  runs.forEach((rq, ri) => rq.vs.forEach((v, j) => { const d = (rq.i0 + j + 0.5) * L.P.STEP, s = L.strokeAt(d), key = ri + ':' + s.k; (byK[key] = byK[key] || []).push({ v, u: s.u }); }));
  for (const arr of Object.values(byK)) {
    if (arr.length < 10 || arr[0].v < 6) continue; // 1 ストローク丸ごと・速度が乗ってから
    nStroke++;
    const inc = arr.slice(1).map((x, i) => x.v / arr[i].v - 1), pi = inc[0], gl = inc.slice(2);
    pushInc.push(pi); glideInc.push(...gl);
    if (!(pi > Math.max(...gl) && Math.min(...gl) >= -0.02)) surgeOK = false;
  }
  const maxSurge = Math.max(...Array.from({ length: 500 }, (_, i) => L.strokeAt(i * 0.01).surge)), minSurge = Math.min(...Array.from({ length: 500 }, (_, i) => L.strokeAt(i * 0.01).surge));
  check('蹴り出しでわずかに増速・滑走中はなめらか（増速の上乗せは ±5% 以内）', nStroke >= 3 && surgeOK && maxSurge - 1 <= 0.05 && 1 - minSurge <= 0.05,
    `${nStroke} ストローク：蹴り出し時 +${(Math.min(...pushInc) * 100).toFixed(1)}〜${(Math.max(...pushInc) * 100).toFixed(1)}%/0.5m、滑走中 ${(Math.min(...glideInc) * 100).toFixed(1)}〜+${(Math.max(...glideInc) * 100).toFixed(1)}%/0.5m、係数 ${minSurge.toFixed(3)}〜${maxSurge.toFixed(3)}`);
  const st = prS.pieces.find(p => p.kind === 'move' && p.sub === 'step');
  let stepMono = true; for (let j = 1; j < st.vs.length; j++) if (Math.abs(st.vs[j] - 3.0) > Math.abs(st.vs[j - 1] - 3.0) + 1e-9) stepMono = false;
  check('ステップ区間の速度はストロークの増速を受けない（v1 と同じく 3.0m/s へ単調に収束）', stepMono);
}

console.log('10) v3 ジャンプの種類・後ろ向き離氷／着氷・トウつき・スピン・クロスオーバー');
{
  const deg = f => L.facingDeg(f), isBackDeg = d => d >= 150 && d <= 210, isFwdDeg = d => d <= 30 || d >= 330;
  // [v5更新] 6 種すべてが成功する検証用軌跡：縦 3 レーン × 2 本のトリプル（11m 直線）。
  //   v4 は 11m＝ダブル・間隔 約 8.4m だったが、v5 では間隔 8m 以内だとコンビに連結されるので、寄り（半径 5m・60°×2）で間隔を 9.5m 以上にした
  const six = turtle(-4, 22, -90).fwd(11).turn(5, -60).turn(5, 60).fwd(11).turn(4.5, 180)
    .fwd(11).turn(5, 60).turn(5, -60).fwd(11).turn(4.5, -180)
    .fwd(11).turn(5, -60).turn(5, 60).fwd(11).turn(5, 180).pts;
  const anSix = L.analyze(six), prSix = L.buildProgram(anSix), jSix = of(anSix, 'jump');
  check('[v5更新]（前提）検証用軌跡はリンク内・ジャンプ 6 つ（全部トリプル・単独・成功）', inRink(six) && jSix.length === 6 && jSix.every(e => e.rot === 3 && e.status === 'ok' && !e.combo), summary(anSix));
  // v5：コンビネーションの検証用軌跡（トリプルアクセル＋ダブルトウループ＋ダブルループ）。離氷・着氷・トウつきの共通チェックにも入れる
  const comboTr = turtle(-8, 26, -90).fwd(14).turn(6, 30).fwd(8).turn(6, -30).fwd(8).turn(8, 180).fwd(4).pts;
  const anC = L.analyze(comboTr), prC = L.buildProgram(anC);
  check('種類は出現順に アクセル→ルッツ→フリップ→ループ→サルコウ→トウループ', jSix.map(e => e.kind).join(',') === 'A,Lz,F,Lo,S,T', jSix.map(e => e.name).join(' / '));
  const anS = L.analyze(L.sampleTrace()), prS = L.buildProgram(anS), jS = of(anS, 'jump');
  check('[v9更新] サンプル軌跡の 3 ジャンプ = トリプルアクセル（成功）／トリプルルッツ（転倒）／4回転フリップ（成功）', jS.map(e => e.attempt + ':' + e.status).join(',') === 'トリプルアクセル:ok,トリプルルッツ:fall,4回転フリップ:ok', jS.map(e => `${e.attempt}:${e.status}:${e.points}`).join(', '));
  check('[v6更新] 基礎点は ISU 表の値（3A 8.00 / 4F 11.00、後半は ×1.1）・転倒は 0＋GOE −1.00・合計 = 要素点の和', jS[0].base === 8.0 && jS[2].base === 11.0 && jS[2].baseValue === (jS[2].bonus ? 12.1 : 11) && jS[1].baseValue === 0 && jS[1].points === -1 && Math.abs(anS.total - anS.elements.reduce((s, e) => s + e.points, 0)) < 1e-9, `合計 ${anS.total}`);
  const T4 = { T: [0.4, 1.3, 4.2, 9.5], S: [0.4, 1.3, 4.3, 9.7], Lo: [0.5, 1.7, 4.9, 10.5], F: [0.5, 1.8, 5.3, 11.0], Lz: [0.6, 2.1, 5.9, 11.5], A: [1.1, 3.3, 8.0, 12.5] };
  check('基礎点表（24 値）が SPEC_v3 の表と一致', Object.entries(T4).every(([k, a]) => a.every((v, i) => L.BASE.jump[k][i + 1] === v)));
  check('[v9更新] 表示名は「回転数＋種類」（例：トリプルルッツ、4回転は「4回転トウループ」）', L.jumpName(3, 'Lz') === 'トリプルルッツ' && L.jumpName(4, 'T') === '4回転トウループ' && L.jumpName(1, 'A') === 'シングルアクセル');

  const progs = [['sample', prS, anS], ['six', prSix, anSix], ['combo', prC, anC]];
  const airs = [];
  // [v5更新] e.kind はジャンプ要素（コンビは 1 つ目）の種類。各空中区間の種類は p.jump を使う（コンビの 2 つ目以降は T/Lo）
  for (const [nm, pr, an] of progs) pr.pieces.forEach((p, i) => { if (p.kind === 'air') airs.push({ nm, pr, an, p, i, e: Object.assign({}, an.elements[p.el], { kind: p.jump }) }); });

  // (a) 離氷時点の体の向き
  const aRows = airs.map(({ nm, pr, p, e }) => { const d = deg(L.sampleAt(pr, p.t0).spin), dPre = deg(L.sampleAt(pr, p.t0 - 0.02).spin); return { nm, k: e.kind, d, dPre }; });
  const nonA = aRows.filter(r => r.k !== 'A'), axs = aRows.filter(r => r.k === 'A');
  check('(a) アクセル以外は離氷時点（と 20ms 前）で後ろ向き 150〜210°（コンビの T/Lo を含む）', nonA.length >= 8 && nonA.every(r => isBackDeg(r.d) && isBackDeg(r.dPre)), nonA.map(r => `${r.k}:${r.d.toFixed(0)}°`).join(' '));
  check('(a) アクセルは離氷時点で前向き ±30° 以内', axs.length >= 3 && axs.every(r => isFwdDeg(r.d) && isFwdDeg(r.dPre)), axs.map(r => `${r.nm}:${r.d.toFixed(0)}°`).join(' '));
  // 前→後ろの切り替えはターンとして区間をかけて行う（一瞬の回転ではない）
  const turnRows = [];
  for (const { pr, p, i, e } of airs) {
    if (e.kind === 'A') continue;
    const run = pr.pieces[i - 1], tb = run.plan.find(s => s.type === 'turnB');
    if (!tb) continue;
    let t0 = null, t1 = null, maxStep = 0, prev = null;
    for (let t = run.t0; t <= run.t1; t += 0.005) {
      const st = L.sampleAt(pr, t), d = deg(st.spin);
      if (prev != null) maxStep = Math.max(maxStep, Math.abs(((d - prev + 540) % 360) - 180));
      prev = d;
      if (t0 == null && d > 5 && d < 355) t0 = t;
      if (t1 == null && d >= 175 && d <= 185) t1 = t;
    }
    turnRows.push({ k: e.kind, dist: tb.d1 - tb.d0, dur: t1 - t0, maxStep });
  }
  check('(a) 後ろ向きへの切り替えは 2.5m 以上・0.3 秒以上かけたターン（5ms あたり ≤ 3°）', turnRows.length >= 6 && turnRows.every(r => r.dist >= 2.5 && r.dur >= 0.3 && r.maxStep <= 3),
    turnRows.map(r => `${r.k}:${r.dist.toFixed(1)}m/${r.dur.toFixed(2)}s`).join(' '));

  // (b) 着氷：後ろ向き・片脚支持・フリーレッグ（左）を後方へ高く、の姿勢が持続
  const bRows = [];
  for (const { nm, pr, an, p, e } of airs) {
    if (p.fall) continue;
    if (pr.pieces[pr.pieces.indexOf(p) + 1].sub === 'link') continue; // [v5更新] コンビの途中の着氷は着氷ポーズを取らず次の踏切へ（tests/combo.test.js で検証）
    const st0 = L.sampleAt(pr, p.t1 + 1e-6), d0 = deg(st0.spin);
    let tA = null, tB = null, dA = 0, dB = 0, minH = 9, minBack = 9;
    for (let t = p.t1; t <= Math.min(pr.duration, p.t1 + 3); t += 0.005) {
      const st = L.sampleAt(pr, t), ps = L.poseAt(pr, t, st), fL = L.footPos(ps, 'L'), fR = L.footPos(ps, 'R');
      const ok = isBackDeg(deg(st.spin)) && fR.h <= 0.02 && fL.h >= 0.5 && fL.z <= -0.7;
      if (ok && tA == null) { tA = t; dA = st.idx * L.P.STEP; }
      if (tA != null && !ok) break;
      if (ok) { tB = t; dB = st.idx * L.P.STEP; minH = Math.min(minH, fL.h); minBack = Math.min(minBack, -fL.z); }
    }
    bRows.push({ nm, k: e.kind, d0, start: tA == null ? 99 : tA - p.t1, dur: tA == null ? 0 : tB - tA, dist: dB - dA, minH, minBack, atEnd: pr.pieces.indexOf(p) >= pr.pieces.length - 3 });
  }
  check('(b) 着氷の瞬間は後ろ向き 150〜210°（全成功ジャンプ。コンビは最後の着氷）', bRows.length >= 9 && bRows.every(r => isBackDeg(r.d0)), bRows.map(r => `${r.k}:${r.d0.toFixed(0)}°`).join(' '));
  check('(b) 着氷後 0.3 秒以内に着氷ポーズ（右足 1 本で氷上・左足の高さ ≥0.5m・後方 ≥0.7m）が成立し 0.8 秒以上持続', bRows.every(r => r.start <= 0.3 && r.dur >= 0.8),
    bRows.map(r => `${r.nm}/${r.k}:${r.dur.toFixed(2)}s`).join(' '));
  check('(b) 終点直前以外の着氷ではポーズ持続中に 4m 以上滑る（終点直前の着氷は残りの滑走＋終点で保持）', bRows.filter(r => !r.atEnd).every(r => r.dist >= 4),
    bRows.map(r => `${r.k}:${r.dist.toFixed(1)}m${r.atEnd ? '(終点)' : ''} 足高≥${r.minH.toFixed(2)}m 後方≥${r.minBack.toFixed(2)}m`).join(' / '));
  const fallAir = airs.find(a => a.p.fall), fallPose = fallAir && L.poseAt(fallAir.pr, fallAir.pr.pieces[fallAir.i + 1].t0 + 0.5);
  check('(b) 転倒ジャンプは着氷ポーズを取らない（転倒演出）', fallAir && fallAir.pr.pieces[fallAir.i + 1].kind === 'fall' && !fallPose.landPose && fallPose.kind === 'fall');

  // (c) トウつき：トウジャンプは離氷直前にフリーレッグのトウが氷に届き、エッジジャンプ・アクセルは届かない
  const cRows = airs.map(({ nm, pr, p, e }) => {
    const ps = L.poseAt(pr, p.t0 - 0.03), sup = L.JUMP_KIND[e.kind].takeoff, fr = sup === 'L' ? 'R' : 'L', ff = L.footPos(ps, fr), fs = L.footPos(ps, sup);
    let maxToe = 0; for (let t = p.t0 - 0.4; t < p.t0; t += 0.01) maxToe = Math.max(maxToe, L.poseAt(pr, t).toePick);
    return { nm, k: e.kind, toe: L.JUMP_KIND[e.kind].toe, tp: ps.toePick, maxToe, fh: ff.h, fz: ff.z, sh: fs.h };
  });
  const toeR = cRows.filter(r => r.toe), edgeR = cRows.filter(r => !r.toe);
  check('(c) トウジャンプ（Lz/F/T）：離氷 30ms 前にトウつき（toePick ≥0.9・フリーレッグの足が氷上 ≤3cm・体の後方 ≥0.3m）、踏切脚も氷上（コンビの 2T を含む）', toeR.length >= 5 && toeR.every(r => r.tp >= 0.9 && r.fh <= 0.03 && r.fz <= -0.3 && r.sh <= 0.02),
    toeR.map(r => `${r.k}:tp=${r.tp.toFixed(2)} h=${r.fh.toFixed(3)} z=${r.fz.toFixed(2)}`).join(' '));
  check('(c) エッジジャンプ（Lo/S）とアクセル：踏切前 0.4 秒間トウつきなし（toePick=0）・フリーレッグは氷から 8cm 以上（コンビの 2Lo を含む）', edgeR.length >= 5 && edgeR.every(r => r.maxToe === 0 && r.fh >= 0.08),
    edgeR.map(r => `${r.k}:h=${r.fh.toFixed(2)}`).join(' '));

  // (d) アクセルの空中回転量
  const rotOf = ({ pr, p }) => (L.sampleAt(pr, p.t1 - 1e-6).spin - L.sampleAt(pr, p.t0).spin) / (2 * Math.PI);
  const sixAirs = airs.filter(a => a.nm === 'six'), axR = rotOf(sixAirs[0]), others = sixAirs.slice(1).map(rotOf);
  check('[v5更新] (d) トリプルアクセルの空中回転 3.5 周 = 他のトリプル（3.0 周）＋0.5', Math.abs(axR - 3.5) < 0.01 && others.every(r => Math.abs(r - 3.0) < 0.01), `A=${axR.toFixed(2)} 他=${others.map(r => r.toFixed(2)).join(',')}`);
  const s3A = rotOf(airs[0]);
  check('(d) サンプルのトリプルアクセルは 3.5 周（4回転フリップは 4.0 周）', Math.abs(s3A - 3.5) < 0.01 && Math.abs(rotOf(airs[2]) - 4.0) < 0.01, `3A=${s3A.toFixed(2)} 4F=${rotOf(airs[2]).toFixed(2)}`);

  // (e) クロスオーバー：カーブ区間で左右の足の横位置が入れ替わる、直線のストロークでは入れ替わらない
  let curveD = 0, swaps = 0, cyc = 0, overFront = true, straightD = 0, straightSwap = 0;
  for (const [nm, pr] of progs) {
    for (const pc of pr.pieces) {
      if (pc.kind !== 'move' || pc.sub === 'step') continue;
      let prevSign = null, prevW = 0;
      for (let t = pc.t0; t < pc.t1; t += 0.004) {
        const st = L.sampleAt(pr, t); if (st.loco !== 'stroke') { prevSign = null; continue; }
        const ps = L.poseAt(pr, t, st), xL = L.footPos(ps, 'L').x, xR = L.footPos(ps, 'R').x, sg = Math.sign(xL - xR);
        const full = st.crossW >= 0.999, flat = st.crossW === 0;
        if (full && prevSign != null) curveD += st.speed * 0.004;
        if (prevSign != null && sg !== prevSign && sg !== 0) {
          if (full) { swaps++; if (sg < 0) { const O = ps.outside, I = O === 'L' ? 'R' : 'L'; if (!(L.footPos(ps, O).z > L.footPos(ps, I).z)) overFront = false; } }
          if (flat && prevW === 0) straightSwap++;
        }
        prevSign = sg; prevW = st.crossW;
      }
    }
  }
  // 直線のストローク区間の距離
  for (const [nm, pr] of progs) for (const pc of pr.pieces) if (pc.kind === 'move') for (const s of pc.plan) if (s.type === 'stroke') for (let d = s.d0; d < s.d1; d += 0.5) { const i = Math.round(d / L.P.STEP); if (pr.cross.w[i] === 0) straightD += 0.5; }
  cyc = curveD / L.CROSS.LEN;
  check('(e) カーブ区間でクロスオーバーの脚交差が発生（1 周期あたり 交差→戻り の 2 回入れ替わる）', swaps >= 6 && swaps / cyc >= 1.5, `入れ替わり ${swaps} 回／カーブのクロスオーバー区間 ${curveD.toFixed(1)}m（周期 ${L.CROSS.LEN}m → ${cyc.toFixed(1)} 周期）`);
  check('(e) 交差する瞬間、外側の脚が内側の脚の前（前方）を通る', overFront);
  check('(e) 直線のストローク区間では脚は交差しない（v2 の長いストローク維持）', straightD > 30 && straightSwap === 0, `直線ストローク ${straightD.toFixed(0)}m・交差 ${straightSwap} 回`);
  const curvy = prS.pieces.find(p => p.kind === 'move' && p.sub === 'glide' && p.plan.some(s => s.type === 'stroke') && Array.from({ length: p.i1 - p.i0 }, (_, j) => prS.cross.w[p.i0 + j]).some(w => w === 1));
  check('(e) サンプル軌跡のカーブにクロスオーバー区間がある', !!curvy, curvy && `${(curvy.i0 * 0.5).toFixed(1)}〜${(curvy.i1 * 0.5).toFixed(1)}m`);

  // (f) スピン：v8 で種類別。腕の引き寄せで加速するのはアップライト（3 つ目のスピン）。サンプル軌跡の 1 つ目はキャメル
  const sp = prS.pieces.find(p => p.kind === 'spin'), at = u => { const t = sp.t0 + (sp.t1 - sp.t0) * u; const st = L.sampleAt(prS, t); return { st, ps: L.poseAt(prS, t, st) }; };
  const prG = L.buildProgram(L.analyze(require('./traces_v6.js').goodTrace())), spU = prG.pieces.filter(p => p.kind === 'spin')[2];
  const atU = u => { const t = spU.t0 + (spU.t1 - spU.t0) * u; const st = L.sampleAt(prG, t); return { st, ps: L.poseAt(prG, t, st) }; };
  const b4 = atU(0.3), af = atU(0.56);
  check('[v8更新] (f) アップライトスピン：腕の引き寄せ後に回転速度が上がる（引き寄せ前 armPull≈0 → 後 ≈1、速度 1.5 倍以上）', spU.spinKind === 'upright' && b4.ps.armPull < 0.05 && af.ps.armPull > 0.95 && af.st.spinRate >= 1.5 * b4.st.spinRate,
    `${(b4.st.spinRate / 6.283).toFixed(2)} → ${(af.st.spinRate / 6.283).toFixed(2)} 回転/秒`);
  let dirOK = true; for (let u = 0.15; u < 0.86; u += 0.01) if (at(u + 0.01).st.spin <= at(u).st.spin) dirOK = false;
  check('(f) 回転は止まらず同じ向き（反時計回り）に進む', dirOK);
  const cm = at(0.6), c0 = at(0.25);
  check('[v8更新] (f) サンプルの 1 つ目＝キャメルスピン：開いた姿勢から上体前傾・フリーレッグ後方水平の姿勢へ 1 回変化（lean ≥1.3・右脚 hip ≥1.3）', sp.spinKind === 'camel' && cm.ps.lean > 1.3 && cm.ps.hipR >= 1.3 && c0.ps.lean < 0.1, `lean ${c0.ps.lean.toFixed(2)} → ${cm.ps.lean.toFixed(2)}、hipR ${cm.ps.hipR.toFixed(2)}`);
  const spEnd = L.sampleAt(prS, sp.t1 - 1e-6), nxt = prS.pieces[prS.pieces.indexOf(sp) + 1], nxtSt = L.sampleAt(prS, nxt.t0 + 0.05);
  check('(f) スピンの終わりは後ろ向き（150〜210°）で、続く滑走は後ろ向きの流れ出し→前向きへのターン', isBackDeg(deg(spEnd.spin)) && nxt.kind === 'move' && nxt.plan[0].type === 'back' && nxt.plan[1].type === 'turnF' && isBackDeg(deg(nxtSt.spin)) && nxtSt.speed > 1,
    `終了 ${deg(spEnd.spin).toFixed(0)}°、続き ${nxt.plan.map(s => s.type).join('→')}`);
  const sMid = at(0.5).st, sMid2 = at(0.7).st;
  check('(f) スピンの回転中は中心で静止（v1 の中心維持）', Math.hypot(sMid.x - sMid2.x, sMid.y - sMid2.y) < 1e-9);

  // 共通：体の向き・位置が連続（ワープ・急な向き変化なし）
  for (const [nm, pr] of progs) {
    let maxF = 0, maxP = 0, prev = L.sampleAt(pr, 0);
    for (let t = 0.005; t <= pr.duration; t += 0.005) { const s = L.sampleAt(pr, t); maxF = Math.max(maxF, Math.abs(((deg(s.spin) - deg(prev.spin) + 540) % 360) - 180)); maxP = Math.max(maxP, Math.hypot(s.x - prev.x, s.y - prev.y)); prev = s; }
    check(`体の向きは連続（${nm}：5ms あたりの変化 ≤ 10°・空中とスピンの回転を含む）`, maxF <= 10, `最大 ${maxF.toFixed(2)}°`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
