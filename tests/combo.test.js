// v5：ジャンプ構成（トリプル中心・シングル無し・クワッドは長い助走）とコンビネーションの論理テスト： node tests/combo.test.js
const path = require('path');
const L = require(path.resolve(__dirname, '../src/logic.js'));
const { line, arc } = L.gen;
let pass = 0, fail = 0;
function check(name, ok, detail) { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? '  — ' + detail : ''}`); }
const P = (x, y) => ({ x, y });
const of = (an, t) => an.elements.filter(e => e.type === t);
const summary = an => an.elements.map(e => `${e.name}${e.status !== 'ok' ? '(' + e.status + ')' : ''}=${e.points}`).join(', ') + ` 計${an.total}`;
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
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const B = L.BASE.jump;
const allJumpParts = an => of(an, 'jump').flatMap(e => e.parts);

console.log('(a) 直線長 → 回転数：10m 未満はジャンプなし／10〜21m 未満はトリプル／21m 以上はクワッド／シングルは出ない');
{
  const mk = len => turtle(-10, 27, -90).fwd(len).turn(10, 270).pts;
  const rows = [];
  let ok = true;
  for (let len = 4; len <= 27.01; len += 0.5) {
    const o = mk(len); if (!inRink(o)) continue; // 短い直線ではつなぎの輪がリンク外にはみ出すので除外
    const an = L.analyze(o), js = of(an, 'jump'), measured = an.lines.length ? an.lines[0].len : 0;
    const want = measured >= 10 ? 3 : 0; // v12：この単独直線は 1 つ目＝アクセルで、アクセルはトリプルまで（21m 以上でも 3）
    const got = js.length ? js[0].rot : 0;
    if (got !== want || js.length > 1 || (js[0] && (js[0].status !== 'ok' || js[0].combo))) ok = false;
    rows.push(`${len}m(計${measured})→${got || '-'}`);
  }
  check('[v12更新] 直線 7〜27m（0.5m 刻み。判定は解析が計測した直線長）：<10m なし／10m 以上トリプル（1 つ目＝アクセルは ≥21m でもトリプルまで。他の種類の ≥21m 4 回転は v12.test で境界を確認）', ok && rows.length >= 38, rows.join(' '));
  // 描いた直線は、つなぎのカーブへの端点延長で計測長が 1〜1.5m 長くなる（v4 から同じ）。以下は計測長を併記
  const n9 = L.analyze(mk(7.5)), n10 = L.analyze(mk(9.5)), n20 = L.analyze(mk(18.5)), n22 = L.analyze(mk(20));
  const ml = an => an.lines[0].len + 'm';
  check('計測 9.5m 未満（10m 未満）の直線 → 要素なし（滑走として流す。要素として数えない）', n9.ok && n9.lines[0].len < 10 && n9.elements.length === 0 && n9.total === 0, ml(n9) + ' ' + summary(n9));
  check('[v6更新] 計測 10m 以上 → トリプル（1 つ目＝トリプルアクセル 基礎点 8.00、合計 = 8.00＋GOE）', n10.lines[0].len >= 10 && of(n10, 'jump').length === 1 && of(n10, 'jump')[0].name === 'トリプルアクセル' && of(n10, 'jump')[0].baseValue === 8 && n10.total === Math.round((8 + of(n10, 'jump')[0].goe) * 100) / 100, ml(n10) + ' ' + summary(n10));
  check('[v12更新] 計測 21m 未満 → トリプル／21m 以上 → アクセルなのでトリプルのまま（トリプルアクセル）', n20.lines[0].len < 21 && of(n20, 'jump')[0].rot === 3 && n22.lines[0].len >= 21 && of(n22, 'jump')[0].rot === 3 && of(n22, 'jump')[0].name === 'トリプルアクセル', `${ml(n20)} ${summary(n20)} / ${ml(n22)} ${summary(n22)}`);
  // ランダム軌跡 300 本：どの入力でもシングル（回転数 1）が生成されない。単独ダブルは格下げのときだけ
  const r = rng(20261128); let nJ = 0, nSingle = 0, nBadDouble = 0, nTraces = 0, nCombo = 0, nDouble = 0;
  for (let k = 0; k < 300; k++) {
    const t = turtle((r() - 0.5) * 16, 20 + r() * 6, -90 + (r() - 0.5) * 40);
    for (let s = 0; s < 9; s++) {
      const c = r();
      if (c < 0.45) t.fwd(3 + r() * 20);
      else if (c < 0.6) t.corner((r() - 0.5) * 200);
      else if (c < 0.75) t.turn(1 + r() * 2, (r() < 0.5 ? -1 : 1) * 360);
      else t.turn(3 + r() * 9, (r() - 0.5) * 240);
    }
    const o = t.pts.map(p => L.clampToRink(p)), an = L.analyze(o);
    if (!an.ok) continue;
    nTraces++;
    for (const e of of(an, 'jump')) {
      if (e.combo) nCombo++;
      e.parts.forEach((pt, i) => {
        nJ++;
        if (pt.rot === 1 || pt.rotDone === 1 || /シングル/.test(pt.name + pt.attempt)) nSingle++;
        if (pt.rotDone === 2) { nDouble++; if (!(i > 0 || e.status === 'downgrade')) nBadDouble++; }
      });
      if (/シングル/.test(e.name + e.attempt)) nSingle++;
    }
  }
  check('ランダム軌跡：シングルは 1 つも生成されない', nTraces > 200 && nJ > 200 && nSingle === 0, `${nTraces} 本・ジャンプ ${nJ}（うちダブル ${nDouble}・コンビ ${nCombo} 組）・シングル ${nSingle}`);
  check('ランダム軌跡：ダブルはコンビの 2 つ目以降か、格下げの 1 つ目だけ', nBadDouble === 0, `該当外のダブル ${nBadDouble}`);
}

// コンビの基本形：トリプル（14m）→ 寄り（半径 6m・30°）→ 8m → 寄り → 8m
const comboTr = (l2 = 8, l3 = 8, bend = 30) => turtle(-8, 26, -90).fwd(14).turn(6, bend).fwd(l2).turn(6, -bend).fwd(l3).turn(8, 180).fwd(4).pts;

console.log('(b) 着氷から 8m 以内に始まる 6m 以上の直線 → ダブルの T/Lo として連結・1 要素・基礎点は合計');
{
  const o2 = turtle(-8, 26, -90).fwd(14).turn(6, 30).fwd(8).turn(8, 180).fwd(4).turn(8, 60).pts, an2 = L.analyze(o2), j2 = of(an2, 'jump');
  check('トリプル＋（間隔 ≤8m の 8m 直線）→ 「トリプルアクセル＋ダブルトウループ」1 要素', inRink(o2) && j2.length === 1 && j2[0].combo && j2[0].name === 'トリプルアクセル＋ダブルトウループ' && j2[0].parts.length === 2, summary(an2));
  check('  2 つ目はダブル（rot 2）のトウループ・間隔は軌跡沿い 8m 以内', j2[0].parts[1].rotDone === 2 && j2[0].parts[1].kind === 'T' && j2[0].parts[1].gap <= 8, `間隔 ${j2[0].parts[1].gap}m`);
  check('[v6更新]   基礎点 = 3A 8.00 + 2T 1.30 = 9.30（合計点 = 9.30＋GOE）', j2[0].base === Math.round((B.A[3] + B.T[2]) * 100) / 100 && j2[0].baseValue === 9.3 && an2.total === Math.round((9.3 + j2[0].goe) * 100) / 100, `${j2[0].base} / GOE ${j2[0].goe} / ${an2.total}`);
  const o3 = comboTr(), an3 = L.analyze(o3), j3 = of(an3, 'jump');
  check('3 連続 → 「トリプルアクセル＋ダブルトウループ＋ダブルループ」（2 つ目 T・3 つ目 Lo の交互）', inRink(o3) && j3.length === 1 && j3[0].name === 'トリプルアクセル＋ダブルトウループ＋ダブルループ' && j3[0].parts.map(p => p.kind + p.rotDone).join(',') === 'A3,T2,Lo2', summary(an3));
  check('[v6更新]   基礎点 = 8.00 + 1.30 + 1.70 = 11.00・要素数 1', j3[0].baseValue === 11 && an3.elements.length === 1, `${j3[0].baseValue}`);
  // 2 つ目が 10m 以上でもトリプルにはならず、コンビの続き（ダブル）として連結
  const o4 = turtle(-12, 27, -90).fwd(14).turn(6, 30).fwd(13).turn(6, -30).fwd(8).turn(8, 180).fwd(4).pts, j4 = of(L.analyze(o4), 'jump');
  check('2 つ目の直線が 13m（単独ならトリプル）でも、間隔 ≤8m ならダブルトウループとして連結', inRink(o4) && j4.length === 1 && j4[0].parts[1].rotDone === 2 && j4[0].parts[1].kind === 'T', summary(L.analyze(o4)));
  // 6m 未満の直線は続きにならない
  const o5 = turtle(-8, 26, -90).fwd(14).turn(6, 30).fwd(3).turn(8, 180).fwd(4).turn(8, 90).pts, an5 = L.analyze(o5);
  check('着氷直後でも 6m 未満の直線は連結しない（単独トリプルのまま）', inRink(o5) && of(an5, 'jump').length === 1 && !of(an5, 'jump')[0].combo, `直線 ${an5.lines.map(l => l.len + 'm').join('/')}（6m 未満は候補外）・${summary(an5)}`);
  // 種類の割り当て：出現順 A→Lz→F… はジャンプ要素の 1 つ目だけが消費する
  const o6 = turtle(-8, 27, -90).fwd(11).turn(6, 30).fwd(7).turn(6, -30).turn(5, -60).turn(5, 60).fwd(11).turn(8, 180).fwd(4).pts, an6 = L.analyze(o6), j6 = of(an6, 'jump');
  check('コンビの後の単独ジャンプは 2 番目の種類（ルッツ）：連結した T は出現順を消費しない', inRink(o6) && j6.length === 2 && j6[0].combo && j6[1].kind === 'Lz' && !j6[1].combo, summary(an6));
}

console.log('(c) 間隔が 8m を超えると連結されず、それぞれ単独判定');
{
  // 寄りの角度を変えて間隔を連続的に変え、「計測間隔 ≤8m ⇔ 連結」を確かめる
  const rows = []; let ok = true, sawIn = 0, sawOut = 0;
  for (let bend = 20; bend <= 120; bend += 5) {
    const o = turtle(-6, 26, -90).fwd(14).turn(5, bend).turn(5, -bend).fwd(12).turn(8, 180).fwd(4).pts;
    if (!inRink(o)) continue;
    const an = L.analyze(o), ln = an.lines, gap = ln.length >= 2 ? (ln[1].i0 - ln[0].i1) * L.P.STEP : null, js = of(an, 'jump');
    if (gap == null) continue;
    const linked = js.length === 1 && js[0].combo;
    const sep = js.length === 2 && js.every(e => !e.combo && e.rot === 3);
    if (gap <= 8 ? !linked : !sep) ok = false;
    gap <= 8 ? sawIn++ : sawOut++;
    rows.push(`${gap}m:${linked ? '連結' : sep ? '別々' : '?'}`);
  }
  check('2 本目が 12m：計測間隔 ≤8m → 連結（3+2T）、>8m → 単独トリプル 2 つ', ok && sawIn >= 2 && sawOut >= 2, rows.join(' '));
  const oF = turtle(-11, 26, -90).fwd(14).turn(5, 80).turn(5, -80).fwd(8).turn(8, 180).fwd(6).pts, anF = L.analyze(oF), gF = (anF.lines[1].i0 - anF.lines[0].i1) * L.P.STEP;
  check('間隔 >8m の 8m 直線 → 連結されず、単独判定でもジャンプにならない（トリプル 1 つだけ）', inRink(oF) && gF > 8 && of(anF, 'jump').length === 1 && !of(anF, 'jump')[0].combo, `間隔 ${gF}m・${summary(anF)}`);
}

console.log('(d) 連結は最大 3 つまで（4 つ目は単独判定に戻す）');
{
  const mk4 = l4 => turtle(-9, 27, -90).fwd(11).turn(6, 30).fwd(8).turn(6, -30).fwd(8).turn(6, 30).fwd(l4).turn(6, -60).turn(6, -60).pts;
  const o8 = mk4(8), an8 = L.analyze(o8), j8 = of(an8, 'jump'), g4 = (an8.lines[3].i0 - an8.lines[2].i1) * L.P.STEP;
  check('（前提）4 本の直線が、どれも前の直線から 8m 以内', inRink(o8) && an8.lines.length === 4 && g4 <= 8, an8.lines.map(l => l.len + 'm').join(' / ') + ` 4 本目の間隔 ${g4}m`);
  check('4 本目が 8m：コンビは 3 つで止まり、4 本目は単独判定（10m 未満）でジャンプにならない', j8.length === 1 && j8[0].parts.length === 3, summary(an8));
  const o12 = mk4(12), an12 = L.analyze(o12), j12 = of(an12, 'jump');
  check('4 本目が 12m：コンビ（3 つ）＋ 4 本目は単独トリプル（2 番目の種類＝ルッツ）', inRink(o12) && j12.length === 2 && j12[0].parts.length === 3 && !j12[1].combo && j12[1].rot === 3 && j12[1].kind === 'Lz', summary(an12));
  check('どの軌跡でもコンビの長さは 3 以下（P.COMBO.MAX = 3）', L.P.COMBO.MAX === 3 && [an8, an12].every(an => of(an, 'jump').every(e => e.parts.length <= 3)));
}

console.log('(e) 回数上限：コンビ全体で 1 要素（コンビ＋単独 6 = 7 で上限内、もう 1 つで超過）');
{
  // 縦 4 レーンを U ターンでつなぐ。1 本目の直線だけ 11m＋7m のコンビ、ほかは 11m の単独トリプル（寄り 半径 5m・60°×2 で間隔 >8m）
  const mk = extra => {
    const t = turtle(-4, 28, -90).fwd(11).turn(6, 25).fwd(7).turn(6, -25).turn(5, -60).turn(5, 60).fwd(11).turn(4.5, 180)
      .fwd(11).turn(5, 60).turn(5, -60).fwd(11).turn(4.5, -180)
      .fwd(11).turn(5, -60).turn(5, 60).fwd(11).turn(4.5, 180).fwd(11);
    if (extra) t.turn(5, 60).turn(5, -60).fwd(11);
    t.turn(6, 60);
    return t.pts;
  };
  const o7 = mk(false), an7 = L.analyze(o7), j7 = of(an7, 'jump');
  check('（前提）軌跡はリンク内・ジャンプ要素 7（1 つ目がコンビ）', inRink(o7) && j7.length === 7 && j7[0].combo && j7.slice(1).every(e => !e.combo && e.rot === 3), summary(an7));
  check('[v6更新] コンビ＋単独 6 = 7 要素：すべて上限内（over なし）・合計 = Σ(基礎点×後半ボーナス＋GOE)', j7.every(e => e.status !== 'over') && Math.abs(an7.total - an7.elements.reduce((s, e) => s + Math.round(e.base * (e.bonus ? 1.1 : 1) * 100) / 100 + e.goe, 0)) < 1e-9, `計 ${an7.total}`);
  const o8 = mk(true), an8 = L.analyze(o8), j8 = of(an8, 'jump');
  check('もう 1 つ単独ジャンプを足すと 8 要素目が「回数上限超過」0 点（コンビは 1 つとして数えている）', inRink(o8) && j8.length === 8 && j8.slice(0, 7).every(e => e.status !== 'over') && j8[7].status === 'over' && j8[7].points === 0, summary(an8));
  const jumpsCounted = j8.filter(e => e.status !== 'over').reduce((s, e) => s + e.parts.length, 0);
  check('  上限内の 7 要素に含まれる個々のジャンプは 8 本（コンビ 2 本 + 単独 6 本）', jumpsCounted === 8, `${jumpsCounted} 本`);
}

console.log('(f) 1 つ目が転倒するとコンビは成立しない');
{
  // 半径 6m の弧 → 5m 直線 → 鋭角 150° → 12m（トリプル・転倒）→ 寄り → 続きの直線
  const mk = l2 => turtle(-12, 6, -90).turn(6, 150).fwd(5).corner(-150).fwd(12).turn(6, 30).fwd(l2).turn(6, -90).pts;
  const o8 = mk(8), an8 = L.analyze(o8), j8 = of(an8, 'jump'), g = (an8.lines[1].i0 - an8.lines[0].i1) * L.P.STEP;
  check('転倒の着氷点から 8m 以内の 8m 直線：連結されず、通常判定（10m 未満）でジャンプにならない', inRink(o8) && g <= 8 && j8.length === 1 && j8[0].status === 'fall' && !j8[0].combo && j8[0].parts.length === 1 && j8[0].points === -1, `[v6更新：転倒は −1.00] 間隔 ${g}m・${summary(an8)}`);
  const o12 = mk(12), an12 = L.analyze(o12), j12 = of(an12, 'jump');
  check('同じ位置の 12m 直線：連結されず単独トリプル（2 番目の種類＝ルッツ・成功）', inRink(o12) && j12.length === 2 && j12[0].status === 'fall' && !j12[0].combo && !j12[1].combo && j12[1].rot === 3 && j12[1].kind === 'Lz' && j12[1].status === 'ok', summary(an12));
  const pr = L.buildProgram(an8);
  check('転倒の演技：fall ピースあり・つなぎ（link）や 2 つ目の空中区間は無い', pr.pieces.some(p => p.kind === 'fall') && !pr.pieces.some(p => p.sub === 'link' || p.cont));
  // 格下げはコンビを止めない（1 つ目だけ回転数 −1）。コンビの 2 つ目以降は急カーブ判定の対象外
  const oD = turtle(-13, 24, 0).fwd(5).corner(-90).fwd(12).turn(6, 30).fwd(8).turn(7, 90).turn(7, 60).pts, anD = L.analyze(oD), jD = of(anD, 'jump');
  check('1 つ目が格下げ（90° の角の直後）でもコンビは成立：ダブルアクセル＋ダブルトウループ 3.30+1.30', inRink(oD) && jD.length === 1 && jD[0].combo && jD[0].status === 'downgrade' && jD[0].name === 'ダブルアクセル＋ダブルトウループ' && jD[0].points === 4.6, summary(anD));
  const oS = turtle(-10, 26, -90).fwd(14).corner(100).fwd(8).turn(8, -90).turn(10, -60).pts, anS = L.analyze(oS), jS = of(anS, 'jump');
  check('2 つ目の直前が 100° の角でも、2 つ目は格下げ・転倒の判定を受けない', inRink(oS) && jS[0] && jS[0].combo && jS[0].status === 'ok' && jS[0].parts[1].rotDone === 2, summary(anS) + ` 2 本目の入り ${anS.lines[1] && anS.lines[1].entryDeg.toFixed(0)}°`);
}

console.log('(g) コンビの演技タイムライン：着氷 → 間を置かず次の踏切 → 最後だけ着氷ポーズ');
{
  const an = L.analyze(comboTr()), pr = L.buildProgram(an), ps = pr.pieces;
  const airs = ps.filter(p => p.kind === 'air'), links = ps.filter(p => p.sub === 'link');
  check('空中区間 3 つ（3A・2T・2Lo）、その間につなぎ（link）が 2 つ', airs.map(a => a.jump + a.revs).join(',') === 'A3.5,T2,Lo2' && links.length === 2 && ps.indexOf(links[0]) === ps.indexOf(airs[0]) + 1 && ps.indexOf(airs[1]) === ps.indexOf(links[0]) + 1, airs.map(a => `${a.jump}:${a.t0.toFixed(2)}-${a.t1.toFixed(2)}`).join(' '));
  const gaps = links.map(l => l.t1 - l.t0);
  check('着氷 → 次の踏切までの時間が短い（1 本目のつなぎ ≤0.5 秒、どちらも ≤ (距離/6.4m/s)+0.15 秒）', gaps[0] <= 0.5 && links.every(l => l.t1 - l.t0 <= (l.i1 - l.i0) * L.P.STEP / L.COMBO_T.LINK_SPEED + 0.15), gaps.map(g => g.toFixed(2) + 's').join(' / '));
  // つなぎ中：後ろ向き・右足 1 本で氷上・着氷ポーズ（フリーレッグ高く）は取らない
  let linkOK = true, maxFreeH = 0;
  for (const l of links) for (let t = l.t0 + 0.005; t < l.t1; t += 0.005) {
    const st = L.sampleAt(pr, t), p = L.poseAt(pr, t, st), d = L.facingDeg(st.spin), fR = L.footPos(p, 'R'), fL = L.footPos(p, 'L');
    if (!(d >= 150 && d <= 210) || fR.h > 0.02 || p.landPose || st.loco !== 'comboLink') linkOK = false;
    if (t > l.t0 + L.COMBO_T.ABSORB) maxFreeH = Math.max(maxFreeH, fL.h);
  }
  check('つなぎ中は後ろ向き・右足（着氷した足）で氷上・着氷ポーズを取らない', linkOK);
  check('つなぎ中（吸収の後）はフリーレッグを高く上げない（左足の高さ <0.5m：通常の着氷ポーズは ≥0.5m）', maxFreeH < 0.5, `最大 ${maxFreeH.toFixed(2)}m`);
  const p2 = L.poseAt(pr, airs[1].t0 - 0.03), p3 = L.poseAt(pr, airs[2].t0 - 0.03);
  check('2T の踏切 30ms 前：右足で滑りながら左トウをつく（toePick ≥0.9・左足が氷上）／2Lo：トウなし', p2.toePick >= 0.9 && L.footPos(p2, 'L').h <= 0.03 && L.footPos(p2, 'R').h <= 0.02 && p3.toePick === 0 && L.footPos(p3, 'R').h <= 0.02, `2T toe=${p2.toePick.toFixed(2)} 2Lo toe=${p3.toePick}`);
  // 最後の着氷：通常の着氷ポーズ（右足 1 本・左足高さ ≥0.5m・後方 ≥0.7m）が約 1 秒
  let tA = null, tB = null;
  for (let t = airs[2].t1; t < airs[2].t1 + 3; t += 0.005) {
    const st = L.sampleAt(pr, t), p = L.poseAt(pr, t, st), fL = L.footPos(p, 'L'), fR = L.footPos(p, 'R'), d = L.facingDeg(st.spin);
    const ok = d >= 150 && d <= 210 && fR.h <= 0.02 && fL.h >= 0.5 && fL.z <= -0.7;
    if (ok && tA == null) tA = t; if (tA != null && !ok) break; if (ok) tB = t;
  }
  check('最後のジャンプの着氷でだけ通常の着氷ポーズ（0.3 秒以内に成立・0.8 秒以上持続）', tA != null && tA - airs[2].t1 <= 0.3 && tB - tA >= 0.8, tA == null ? 'なし' : `開始 +${(tA - airs[2].t1).toFixed(2)}s・持続 ${(tB - tA).toFixed(2)}s`);
  // カメラ：踏切前からコンビの終わりまでローアングルのまま、同じ構図（途中で切り替わらない）
  let camOK = true, shotOK = true;
  for (let t = airs[0].t0 - 0.5; t <= airs[2].t1 + 0.3; t += 0.01) { if (L.cameraAt(pr, t) !== 'low') camOK = false; const s = L.jumpShotAt(pr, t); if (!s || s.i0 !== airs[0].i0 || s.i1 !== airs[2].i1) shotOK = false; }
  check('カメラ：1 つ目の踏切 0.5 秒前から最後の着氷まで low のまま・構図（対象区間）も一定', camOK && shotOK);
  // テロップ：連結名を通しで表示、基礎点（合計）は最後の着氷後に出る
  const tl1 = L.telopAt(pr, airs[1].t0 + 0.1), tl2 = L.telopAt(pr, airs[2].t1 + 0.3);
  check('テロップ：コンビ中は「トリプルアクセル＋ダブルトウループ＋ダブルループ」、最後の着氷後に合計 11.00', tl1 && tl1.text === 'トリプルアクセル＋ダブルトウループ＋ダブルループ' && tl1.sub === '' && tl2 && tl2.sub === '11.00', `${tl1 && tl1.text} / ${tl2 && tl2.sub}`);
  check('[v6更新] スコア：最後の着氷で 11.00＋GOE が一度に加算（途中は 0）', L.scoreAt(pr, airs[1].t1) === 0 && L.scoreAt(pr, airs[2].t1 + 0.01) === Math.round((11 + pr.an.elements[0].goe) * 100) / 100, `${L.scoreAt(pr, airs[2].t1 + 0.01)}（GOE ${pr.an.elements[0].goe}）`);
  let maxF = 0, maxP = 0, prev = L.sampleAt(pr, 0);
  for (let t = 0.005; t <= pr.duration; t += 0.005) { const s = L.sampleAt(pr, t); maxF = Math.max(maxF, Math.abs(((L.facingDeg(s.spin) - L.facingDeg(prev.spin) + 540) % 360) - 180)); maxP = Math.max(maxP, Math.hypot(s.x - prev.x, s.y - prev.y)); prev = s; }
  check('体の向き・位置は連続（5ms あたり ≤10°・≤0.1m）', maxF <= 10 && maxP <= 0.1, `向き ${maxF.toFixed(2)}°・位置 ${maxP.toFixed(3)}m`);
}

{
  // コンビの最後の着氷のすぐ後（1.5m）に単独ジャンプが続く軌跡（(d) の 4 本目 12m）でも、最後の着氷ポーズが約 1 秒保たれる
  const an4 = L.analyze(turtle(-9, 27, -90).fwd(11).turn(6, 30).fwd(8).turn(6, -30).fwd(8).turn(6, 30).fwd(12).turn(6, -60).turn(6, -60).pts), pr4 = L.buildProgram(an4);
  const a4 = pr4.pieces.filter(p => p.kind === 'air')[2];
  let tA4 = null, tB4 = null, maxStep = 0, prevFL = null, fwdDuring = false;
  for (let t = a4.t1; t < a4.t1 + 2; t += 0.005) {
    const st = L.sampleAt(pr4, t), p = L.poseAt(pr4, t, st), fL = L.footPos(p, 'L'), d = L.facingDeg(st.spin);
    const ok = p.landPose && fL.h >= 0.5 && d >= 150 && d <= 210;
    if (ok && tA4 == null) tA4 = t; if (tA4 != null && tB4 == null && !ok) tB4 = t;
    // 滑走ピース → 次の助走ピースの境目（前後 0.1 秒）で着氷ポーズの足が跳ばないこと（保持の終わりのブレンドは従来の着氷と同じなので対象外）
    if (Math.abs(t - pr4.pieces.find(p => p.keepBack).t1) <= 0.1 && prevFL) maxStep = Math.max(maxStep, Math.abs(fL.h - prevFL.h), Math.abs(fL.z - prevFL.z)); prevFL = fL;
    if (tA4 != null && tB4 == null && !(d >= 150 && d <= 210)) fwdDuring = true;
  }
  check('コンビ直後に単独ジャンプが続いても、最後の着氷ポーズは 0.8 秒以上（前向きターンで削らず後ろ向きのまま次の踏切へ）', an4.elements.length === 2 && tA4 != null && tB4 - tA4 >= 0.8 && !fwdDuring && maxStep <= 0.01, `持続 ${tA4 == null ? '-' : (tB4 - tA4).toFixed(2)}s・境目 ±0.1 秒の左足の位置の変化 最大 ${maxStep.toFixed(4)}m/5ms（ピースの境目 t=${pr4.pieces.find(p => p.keepBack).t1.toFixed(2)}s を含む）`);
}

console.log('(h) サンプル軌跡（デモ）は v4 と同じ要素列');
{
  const an = L.analyze(L.sampleTrace());
  const seq = an.elements.map(e => `${e.type}:${e.name || ''}:${e.status}`).join(' | ');
  check('[v9更新] 3A 成功 → キャメルスピン（1 つ目のスピン） → ステップ → 3Lz 転倒 → 4F 成功 → コレオ・合計 33.40（v5 は 27.30。後半×1.1 と GOE を加算、コンビは発生しない）', seq === 'jump:トリプルアクセル:ok | spin:キャメルスピン:ok | step:ステップシークエンス:ok | jump:トリプルルッツ:fall | jump:4回転フリップ:ok | choreo:コレオシークエンス:ok' && an.total === 33.4, seq + ` 計${an.total}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
