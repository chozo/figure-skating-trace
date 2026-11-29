// v6：上限 300m・後半ボーナス ×1.1・GOE（出来栄え）の論理テスト： node tests/v6.test.js
// v7：上限を 350m に引き上げ。上限に依存する (a) を [v7更新]、322m 軌跡のテストを [v7追加] とした
// v13：上限を 500m に引き上げ。上限の値に依存する検査を [v13更新]、約 480m 軌跡のテストを [v13追加] とした
const { L, P, turtle, goodTrace, trace320 } = require('./traces_v6.js');
let pass = 0, fail = 0;
function check(name, ok, detail) { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? '  — ' + detail : ''}`); }
const of = (an, t) => an.elements.filter(e => e.type === t);
const inRink = pts => pts.every(L.insideRink);
const r2 = v => Math.round(v * 100) / 100;
const sgn = v => (v > 0 ? '+' : '') + v.toFixed(2);
const desc = e => `${e.name}${e.status !== 'ok' ? '(' + e.status + ')' : ''} 基${e.baseValue}${e.bonus ? '(×1.1)' : ''} GOE${sgn(e.goe)} =${e.points}`;
const summary = an => an.elements.map(desc).join(', ') + ` 計${an.total}`;

console.log('(a) [v13] MAX_LEN = 500m：500m まで描けて解析が通る・260m／300m／350m 超が打ち切られない');
{
  check('[v13更新] P.MAX_LEN = 500（MIN_LEN 40 は据え置き）', L.P.MAX_LEN === 500 && L.P.MIN_LEN === 40, `${L.P.MAX_LEN} / ${L.P.MIN_LEN}`);
  const g = goodTrace(), an = L.analyze(g), rawLen = L.polyLength(g);
  check('[v7更新] 約 297m の検証用軌跡（リンク内）がそのまま解析される（ok・解析長 ≥ 290m・上限 500m 以内）', inRink(g) && an.ok && rawLen > 290 && rawLen <= 500 && an.length >= 290, `描いた長さ ${rawLen.toFixed(1)}m → 解析長 ${an.length}m`);
  const after = an.elements.filter(e => e.i1 * L.P.STEP > 260);
  check('260m より先の区間にも要素が判定される（打ち切りなし）', after.length >= 1 && after.some(e => e.type === 'jump' && e.status === 'ok'), after.map(e => `${e.name}@${(e.i0 * L.P.STEP).toFixed(1)}〜${(e.i1 * L.P.STEP).toFixed(1)}m`).join(', '));
  // 300m 近い長い周回軌跡（楕円を約 2.3 周）
  const o = []; for (let i = 0; i <= 4600; i++) { const t = 4.6 * Math.PI * i / 4600; o.push(P(12 * Math.cos(t), 27 * Math.sin(t))); }
  const L0 = L.polyLength(o), an2 = L.analyze(o);
  check('[v7更新] 楕円 約 2.3 周（≈' + L0.toFixed(0) + 'm）も解析が通る（打ち切られず全長を解析・上限 500m 以内）', inRink(o) && L0 > 260 && L0 <= 500 && an2.ok && Math.abs(an2.length - L0) < 1.5, `${L0.toFixed(1)}m → ${an2.length}m`);
  const prog = L.buildProgram(an);
  check('300m 級の軌跡でも演技プログラムが生成され、終点まで滑る（有限時間）', prog.duration > 30 && prog.duration < 200 && prog.pieces[prog.pieces.length - 1].kind === 'end', `演技 ${prog.duration.toFixed(1)} 秒`);
  // v7：322m 級（旧上限 300m を超える）軌跡
  const h = trace320(), hLen = L.polyLength(h), an3 = L.analyze(h);
  check('[v7追加] 約 322m の検証用軌跡（リンク内・300m 超 500m 以内）がそのまま解析される（打ち切られず全長を解析）', inRink(h) && hLen > 315 && hLen <= 500 && an3.ok && Math.abs(an3.length - hLen) < 2.5, `描いた長さ ${hLen.toFixed(1)}m → 解析長 ${an3.length}m`);
  const past300 = an3.elements.filter(e => e.i0 * L.P.STEP > 300);
  check('[v7追加] 300m より先の区間の要素も判定される（トリプルアクセルが成功・得点に入る）', past300.length === 1 && past300[0].name === 'トリプルアクセル' && past300[0].status === 'ok' && past300[0].points > 0, past300.map(e => `${e.name}@${(e.i0 * L.P.STEP).toFixed(1)}〜${(e.i1 * L.P.STEP).toFixed(1)}m ${e.status} ${e.points}`).join(', '));
  const prog3 = L.buildProgram(an3);
  check('[v7追加] 322m 級の軌跡でも演技プログラムが生成され、終点まで滑る（有限時間）', prog3.duration > 30 && prog3.duration < 220 && prog3.pieces[prog3.pieces.length - 1].kind === 'end', `演技 ${prog3.duration.toFixed(1)} 秒 / 合計 ${an3.total}`);
  // v13：約 480m（旧上限 350m を超える）長い周回軌跡：楕円を約 3.7 周
  const o5 = []; for (let i = 0; i <= 7400; i++) { const t = 7.4 * Math.PI * i / 7400; o5.push(P(12 * Math.cos(t), 27 * Math.sin(t))); }
  const L5 = L.polyLength(o5), an5 = L.analyze(o5), prog5 = L.buildProgram(an5);
  check('[v13追加] 楕円 約 3.7 周（≈' + L5.toFixed(0) + 'm、350m 超 500m 以内）も打ち切られず全長を解析', inRink(o5) && L5 > 450 && L5 <= 500 && an5.ok && Math.abs(an5.length - L5) < 1.5, `${L5.toFixed(1)}m → ${an5.length}m`);
  check('[v13追加] 480m 級の軌跡でも演技プログラムが生成され、終点まで滑る（有限時間・2 分未満）', prog5.duration > 60 && prog5.duration < 120 && prog5.pieces[prog5.pieces.length - 1].kind === 'end', `演技 ${prog5.duration.toFixed(1)} 秒 / 要素 ${an5.elements.length}`);
  const half5 = an5.length * L.P.BONUS.HALF, bon5 = an5.elements.filter(e => e.bonus);
  check('[v13追加] 後半ボーナスの基準は全長の半分のまま（480m 級なら約 240m より後ろの踏切だけ ×1.1）', bon5.every(e => e.parts[0].i1 * L.P.STEP > half5), `基準 ${half5.toFixed(1)}m / ×1.1 ${bon5.length} 要素`);
}

console.log('(b) 後半ボーナス：総長の 50% 超で離氷するジャンプ要素の最後の 3 つまで ×1.1、コンビ全体に掛かる');
{
  // 同じ単独クワッドで、離氷位置が 50% の前／後になる 2 本（直線の後ろのつなぎで総長が決まる）
  //   前：22m の直線の後ろに長いつなぎ（U ターン＋大きな弧）、後：25m の直線の後ろは短いつなぎ
  const aPre = L.analyze(turtle(-12, 27, -90).fwd(3).corner(20).fwd(22).turn(7, 180).turn(10, -90).pts), aPost = L.analyze(turtle(-12, 27, -90).fwd(3).corner(20).fwd(25).turn(7, 180).fwd(3).pts), jPre = of(aPre, 'jump')[0], jPost = of(aPost, 'jump')[0];
  // v12：単独直線の 1 つ目はアクセル＝トリプルまでなので、この 2 本は 22m／25m でもトリプルアクセル（8.00）
  check('[v12更新] 離氷位置 < 総長の 50% → ボーナスなし（基礎点 8.00 のまま。v11 までは 4回転アクセル 12.50）', jPre && jPre.takeoffAt <= aPre.length / 2 && !jPre.bonus && jPre.name === 'トリプルアクセル' && jPre.baseValue === 8, `離氷 ${jPre.takeoffAt}m / 総長 ${aPre.length}m → ${desc(jPre)}`);
  check('[v12更新] 離氷位置 > 総長の 50% → ×1.1（8.00 → 8.80。v11 までは 12.50 → 13.75）', jPost && jPost.takeoffAt > aPost.length / 2 && jPost.bonus && jPost.name === 'トリプルアクセル' && jPost.baseValue === 8.8, `離氷 ${jPost.takeoffAt}m / 総長 ${aPost.length}m → ${desc(jPost)}`);
  // 検証用軌跡：後半に 4 要素（3F・4Lo・3S・3T）。最後の 3 つ（4Lo・3S・3T）だけ ×1.1、3F は後半でも対象外
  const an = L.analyze(goodTrace()), js = of(an, 'jump'), half = an.length / 2;
  const late = js.filter(e => e.takeoffAt > half), early = js.filter(e => e.takeoffAt <= half);
  check('（前提）検証用軌跡：後半に離氷するジャンプ要素が 4 つ（3 を超える）', late.length === 4, late.map(e => `${e.name}@${e.takeoffAt}m`).join(', ') + ` / 半分 ${half}m`);
  check('後半 4 要素のうち最後の 3 要素だけ ×1.1（最初の 1 つ＝トリプルフリップは後半でも付かない）', late.slice(-3).every(e => e.bonus) && !late[0].bonus && late[0].name === 'トリプルフリップ', late.map(e => `${e.name}:${e.bonus ? '×1.1' : '-'}`).join(', '));
  check('前半に離氷するジャンプ（コンビ 2 つ）には付かない', early.length === 2 && early.every(e => !e.bonus), early.map(e => `${e.name}@${e.takeoffAt}m`).join(', '));
  check('ボーナス対象は全体で 3 要素まで（P.BONUS.LAST = 3）', js.filter(e => e.bonus).length === 3 && L.P.BONUS.LAST === 3 && L.P.BONUS.RATE === 1.1);
  check('ボーナス後の基礎点 = round(基礎点 × 1.1, 2)（4Lo 10.50 → 11.55、3S 4.30 → 4.73、3T 4.20 → 4.62）', late.slice(-3).map(e => e.baseValue).join(',') === '11.55,4.73,4.62' && late.slice(-3).every(e => e.baseValue === r2(e.base * 1.1)), late.slice(-3).map(e => `${e.base}→${e.baseValue}`).join(', '));
  // コンビ：前置きのゆるい大きなカーブ（要素なし）で、コンビの離氷を後半に置く
  const oc = turtle(0, 0, 0).turn(8, 270).fwd(14).turn(6, 30).fwd(8).turn(6, -90).fwd(2).pts;
  const ac = L.analyze(oc), jc = of(ac, 'jump')[0];
  check('後半のコンビネーションはコンビ全体の基礎点合計に ×1.1（3A+2T 9.30 → 10.23）', inRink(oc) && jc && jc.combo && jc.bonus && jc.base === 9.3 && jc.baseValue === 10.23, jc && `離氷 ${jc.takeoffAt}m / 総長 ${ac.length}m → ${desc(jc)}`);
  check('上限超過のジャンプはボーナス対象（最後の 3 つ）に数えない', (() => {
    const t = turtle(-4, 28, -90).fwd(11).turn(6, 25).fwd(7).turn(6, -25).turn(5, -60).turn(5, 60).fwd(11).turn(4.5, 180)
      .fwd(11).turn(5, 60).turn(5, -60).fwd(11).turn(4.5, -180).fwd(11).turn(5, -60).turn(5, 60).fwd(11).turn(4.5, 180).fwd(11).turn(5, 60).turn(5, -60).fwd(11).turn(6, 60);
    const a = L.analyze(t.pts), j = of(a, 'jump'), over = j.filter(e => e.status === 'over');
    const counted = j.filter(e => e.status !== 'over' && e.takeoffAt > a.length / 2);
    const ok = inRink(t.pts) && over.length === 1 && !over[0].bonus && over[0].points === 0 && j.filter(e => e.bonus).length === 3 && counted.slice(-3).every(e => e.bonus) && j.filter(e => e.bonus).every(e => e.i0 < over[0].i0); // 超過分を数えていたら最後の 3 つから 1 つ押し出される
    console.log(`      ジャンプ ${j.length}（上限超過 ${over.length}）：${j.map(e => `${e.name}${e.status === 'over' ? '(over)' : ''}${e.bonus ? '×1.1' : ''}`).join(', ')}`);
    return ok;
  })());
}

console.log('(c) ジャンプの GOE：入り角度 +1.00/+0.50/0、助走余裕 +0.50/+1.00、頭打ち +2.00、格下げ 0、転倒 −1.00');
{
  // 入り：5m → 角（deg）→ 14m（助走余裕 < 5m で助走加点なし）
  const entryTr = c => turtle(-12, 26, -30).fwd(5).corner(-c).fwd(14).turn(6, 90).turn(6, 90).turn(6, 60).pts;
  const rows = [];
  const expEntry = { 15: 1, 25: 1, 30: 1, 31: 0.5, 50: 0.5, 69: 0.5 };
  let ok = true;
  for (const c of Object.keys(expEntry).map(Number)) {
    const o = entryTr(c), an = L.analyze(o), j = of(an, 'jump')[0];
    const good = inRink(o) && j && j.status === 'ok' && j.len - 10 < 5 && j.goe === expEntry[c] && Math.abs(j.entryDeg - c) < 0.6;
    if (!good) ok = false;
    rows.push(`${c}°(計${j && j.entryDeg.toFixed(1)}°)→${j && sgn(j.goe)}`);
  }
  check('入り 30° 以下 → +1.00、31〜69° → +0.50（助走加点なしの 14m で単独検証）', ok, rows.join(' '));
  const o70 = entryTr(72), a70 = L.analyze(o70), j70 = of(a70, 'jump')[0];
  check('入り 72°（70° 以上＝格下げ帯）→ 格下げ・GOE 0（加点なし）', j70 && j70.status === 'downgrade' && j70.goe === 0 && j70.points === j70.baseValue, desc(j70) + ` 入り ${j70 && j70.entryDeg.toFixed(1)}°`);
  // 助走余裕：角 20°（入り +1.00）→ len の直線。閾値はトリプル 10m／クワッド 21m（計測長）
  const runTr = len => turtle(-12, 27, -90).fwd(3).corner(20).fwd(len).turn(7, 180).fwd(3).pts;
  const rr = []; let okR = true; const seen = new Set();
  for (const len of [13, 14, 16, 18, 19, 20, 24, 25, 29, 30, 31]) {
    const an = L.analyze(runTr(len)), j = of(an, 'jump')[0];
    if (!j) { okR = false; continue; }
    const thr = j.rot === 4 ? 21 : 10, run = j.len - thr, want = 1 + (run >= 10 ? 1 : run >= 5 ? 0.5 : 0);
    if (j.goe !== want || j.status !== 'ok' || j.entryDeg > 30) okR = false;
    seen.add(want);
    rr.push(`${j.rot === 4 ? '4' : '3'}A ${j.len}m(余裕${run.toFixed(1)})→${sgn(j.goe)}`);
  }
  check('[v12注記] 助走余裕：閾値+5m 未満 0／+5m 以上 +0.50／+10m 以上 +1.00（入り +1.00 と合算）。単独直線＝アクセルはトリプルまでなので全長でトリプル閾値 10m で各帯を確認（4 回転要素の閾値 21m の扱いは不変：v12.test で 4 回転要素が v11 と全フィールド一致することを確認）', okR && seen.has(1) && seen.has(1.5) && seen.has(2), rr.join(' / '));
  const j2 = of(L.analyze(runTr(30)), 'jump')[0];
  check('入り +1.00 ＋ 助走 +1.00 = +2.00（最大）', j2.goe === 2 && j2.goeItems.map(x => x.label + x.v).join(',') === '入り1,助走1', desc(j2));
  // 頭打ち：表の配点のままでは合計がちょうど 2.00 に収まるので、一時的に配点を上げて上限処理そのものを確認する
  const saved = L.P.GOE.jump.RUN; L.P.GOE.jump.RUN = [[10, 1.75], [5, 0.5]];
  const jc = of(L.analyze(runTr(30)), 'jump')[0]; L.P.GOE.jump.RUN = saved;
  check('合計が +2.00 を超える場合は +2.00 で頭打ち（配点を一時的に 1.00+1.75 にして確認）', jc.goe === 2 && jc.goeItems.reduce((s, x) => s + x.v, 0) === 2.75, `内訳計 ${jc.goeItems.reduce((s, x) => s + x.v, 0)} → GOE ${jc.goe}`);
  // 転倒・格下げ
  const oF = turtle(-12, 6, -90).turn(6, 150).fwd(5).corner(-150).fwd(23).turn(6, -90).pts, jF = of(L.analyze(oF), 'jump')[0];
  check('転倒 → GOE −1.00（基礎点 0、得点 −1.00）', jF.status === 'fall' && jF.goe === -1 && jF.baseValue === 0 && jF.points === -1, desc(jF));
  const oD = turtle(-13, 24, 0).fwd(5).corner(-90).fwd(23).turn(7, 90).turn(7, 60).pts, jD = of(L.analyze(oD), 'jump')[0];
  check('格下げ → GOE 0（助走が長くても加点しない）', jD.status === 'downgrade' && jD.goe === 0 && jD.len - 21 >= 0, desc(jD) + ` 助走 ${jD.len}m`);
  // コンビは全体で 1 回だけ
  const oc = turtle(-8, 26, -90).fwd(14).turn(6, 30).fwd(8).turn(6, -30).fwd(8).turn(8, 180).fwd(4).pts, jc3 = of(L.analyze(oc), 'jump')[0];
  check('コンビネーションの GOE は全体で 1 回（1 つ目の入りと助走で判定）', jc3.combo && jc3.parts.length === 3 && jc3.goeItems.length <= 2 && jc3.goe === r2(Math.min(2, (jc3.entryDeg <= 30 ? 1 : 0.5) + (jc3.parts[0].len - 10 >= 10 ? 1 : jc3.parts[0].len - 10 >= 5 ? 0.5 : 0))), desc(jc3) + ` 1 本目 ${jc3.parts[0].len}m 入り ${jc3.entryDeg.toFixed(0)}°`);
  // 上限超過は GOE なし
  const sp6 = turtle(-8, 26, -90).fwd(3); for (let i = 0; i < 6; i++) sp6.turn(1.4, 360).fwd(3.5); sp6.turn(8, 180);
  const over = L.analyze(sp6.pts).elements.filter(e => e.status === 'over');
  check('上限超過の要素は 0 点・GOE も付けない', over.length === 3 && over.every(e => e.points === 0 && e.goe === 0 && e.goeItems.length === 0));
}

console.log('(d) スピン・ステップ・コレオの GOE 帯');
{
  const spinTr = r => turtle(-8, 20, -90).fwd(4).turn(r, 360).fwd(4).turn(8, 180).fwd(10).pts;
  const rectTr = (a, b, r) => turtle(-8, 20, -90).fwd(4).fwd(a).turn(r, 90).fwd(b).turn(r, 90).fwd(a).turn(r, 90).fwd(b).turn(r, 90).fwd(4).turn(8, 180).fwd(10).pts;
  const cases = [['円 r1.4', spinTr(1.4)], ['円 r1.6', spinTr(1.6)], ['円 r2.0', spinTr(2.0)], ['円 r2.9', spinTr(2.9)], ['長方形 3×5', rectTr(3, 5, 0.5)], ['長方形 2×6', rectTr(2, 6, 0.4)], ['長方形 1×5', rectTr(1, 5, 0.5)], ['長方形 1×7', rectTr(1, 7, 0.4)]];
  const rows = []; let ok = true; const cvB = new Set(), szB = new Set();
  for (const [nm, o] of cases) {
    const s = of(L.analyze(o), 'spin')[0];
    if (!s || !inRink(o)) { ok = false; rows.push(nm + ':なし'); continue; }
    const c = s.cv <= 0.15 ? 1 : s.cv <= 0.30 ? 0.5 : 0, z = s.len >= 18 ? 1 : s.len >= 12 ? 0.5 : 0;
    cvB.add(c); szB.add(z);
    if (s.goe !== Math.min(2, c + z)) ok = false;
    rows.push(`${nm}(変動係数${s.cv.toFixed(3)}・周長${s.len}m)→${sgn(s.goe)}`);
  }
  check('スピン：変動係数 ≤0.15 +1.00／≤0.30 +0.50／それ以上 0、周長 ≥12m +0.50／≥18m +1.00（全帯を確認）', ok && cvB.size === 3 && szB.size === 3, rows.join(' / '));
  const sMax = of(L.analyze(spinTr(2.9)), 'spin')[0];
  check('大きな真円のスピン（周長 18m）→ +2.00（最大）', sMax.goe === 2, desc(sMax));

  const stepTr = (n, wl, amp) => turtle(-8, 26, -90).fwd(4).wig(n, amp, wl).fwd(4).turn(8, 180).fwd(8).pts;
  const sc = [[1, 4, 1], [2, 4, 1], [3, 3, 0.8], [4, 4, 1], [6, 6, 1.0], [8, 4, 1.0]];
  const srow = []; let okS = true; const lb = new Set(), ln = new Set();
  for (const [n, wl, amp] of sc) {
    const st = of(L.analyze(stepTr(n, wl, amp)), 'step')[0];
    if (!st) { okS = false; continue; }
    const a = st.lobes >= 5 ? 1.5 : st.lobes === 4 ? 1 : st.lobes === 3 ? 0.5 : 0, b = st.len >= 20 ? 0.5 : 0;
    lb.add(st.lobes >= 5 ? 5 : st.lobes); ln.add(b);
    if (st.goe !== Math.min(2, a + b)) okS = false;
    srow.push(`ローブ${st.lobes}・${st.len}m→${sgn(st.goe)}`);
  }
  check('ステップ：ローブ 3 +0.50／4 +1.00／5 以上 +1.50、全長 ≥20m +0.50（全帯を確認・最大 +2.00）', okS && lb.has(3) && lb.has(4) && lb.has(5) && ln.has(0) && ln.has(0.5), srow.join(' / '));

  const crossTr = th => { const R = 10, V = P(R * Math.cos(th * Math.PI / 180), R * Math.sin(th * Math.PI / 180)), o = [P(-12, 0)];
    L.gen.line(P(-12, 0), P(12, 0), o); L.gen.line(P(12, 0), P(12, 20), o); L.gen.line(P(12, 20), V, o); L.gen.line(V, P(-V.x, -V.y), o); return o; };
  const crow = []; let okC = true; const cb = new Set();
  for (const th of [15, 29, 35, 45, 59, 65, 80]) {
    const ch = of(L.analyze(crossTr(th)), 'choreo')[0];
    if (!ch) { okC = false; continue; }
    const want = ch.crossDeg >= 60 ? 1 : ch.crossDeg >= 30 ? 0.5 : 0; cb.add(want);
    if (ch.goe !== want || Math.abs(ch.crossDeg - th) > 0.5) okC = false;
    crow.push(`${th}°(計${ch.crossDeg.toFixed(1)}°)→${sgn(ch.goe)}`);
  }
  check('コレオ：交差 60° 以上 +1.00／30〜59° +0.50／30° 未満 0（最大 +1.00）', okC && cb.size === 3 && L.P.GOE.choreo.MAX === 1, crow.join(' '));
}

console.log('(e) 集計：合計 = Σ(基礎点×ボーナス＋GOE)');
{
  const traces = [['サンプル軌跡', L.sampleTrace()], ['検証用 300m 軌跡', goodTrace()]];
  // ランダム軌跡（ランダムウォーク）も混ぜる
  let s = 7; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let k = 0; k < 60; k++) {
    const t = turtle(-10 + 20 * rnd(), -20 + 40 * rnd(), 360 * rnd());
    for (let m = 0; m < 10; m++) { const c = rnd(); if (c < 0.4) t.fwd(4 + 20 * rnd()); else if (c < 0.6) t.turn(1.2 + 2 * rnd(), 360); else if (c < 0.75) t.wig(2 + Math.floor(5 * rnd()), 0.9, 4); else t.turn(3 + 8 * rnd(), (rnd() < 0.5 ? -1 : 1) * (40 + 140 * rnd())); }
    traces.push(['乱' + k, t.pts.map(p => L.clampToRink(p))]);
  }
  let ok = true, nEl = 0, nB = 0, nG = 0, bad = '';
  for (const [nm, o] of traces) {
    const an = L.analyze(o); if (!an.ok) continue;
    let sum = 0;
    for (const e of an.elements) {
      nEl++; if (e.bonus) nB++; if (e.goe) nG++;
      const bv = (e.status === 'fall' || e.status === 'over') ? 0 : e.base;
      const want = r2(r2(bv * (e.bonus ? 1.1 : 1)) + e.goe);
      if (e.points !== want || e.baseValue !== r2(bv * (e.bonus ? 1.1 : 1))) { ok = false; bad = `${nm}: ${desc(e)}`; }
      if (e.goe > (e.type === 'choreo' ? 1 : 2) || (e.status === 'fall' && e.goe !== -1) || (e.status === 'downgrade' && e.goe !== 0)) { ok = false; bad = `${nm}: GOE 範囲外 ${desc(e)}`; }
      sum += want;
    }
    if (Math.abs(an.total - r2(sum)) > 1e-9) { ok = false; bad = `${nm}: 合計 ${an.total} ≠ ${r2(sum)}`; }
  }
  check(`合計 = Σ(round(基礎点×ボーナス, 2) + GOE)（${traces.length} 本・要素 ${nEl}・ボーナス ${nB}・GOE≠0 ${nG}）`, ok && nB > 5 && nG > 20, bad || 'すべて一致');
  const an = L.analyze(L.sampleTrace()), pr = L.buildProgram(an);
  check('演技終了時のスコア表示（scoreAt）= 合計', L.scoreAt(pr, pr.duration) === an.total, `${L.scoreAt(pr, pr.duration)} / ${an.total}`);
  check('サンプル軌跡の新しい合計 = 33.40（v5 は 27.30）', an.total === 33.4, summary(an));
  const tl = pr.telops.find(w => w.el === an.elements.findIndex(e => e.name === '4回転フリップ'));
  check('[v9更新] テロップ（任意）：確定した要素に GOE と後半ボーナスを小さく添える（例：4F「12.10」「GOE +0.50 · 後半×1.1」）', tl && tl.resultSub === '12.10' && tl.goe === 'GOE +0.50 · 後半×1.1', tl && `${tl.resultSub} / ${tl.goe}`);
  const tlF = pr.telops.find(w => w.el === an.elements.findIndex(e => e.status === 'fall'));
  check('転倒のテロップは従来どおり「転倒」（GOE −1.00 は小さく添える）', tlF && tlF.resultSub === '転倒' && tlF.goe === 'GOE −1.00 · 後半×1.1', tlF && `${tlF.resultSub} / ${tlF.goe}`);
}

console.log('(f) 目安：クワッド中心の長い「上手い」検証用軌跡（300m 級）で 80 点超');
{
  const g = goodTrace(), an = L.analyze(g);
  an.elements.forEach((e, i) => console.log(`      ${String(i + 1).padStart(2)} ${desc(e)}  [${e.goeItems.map(x => x.label + sgn(x.v)).join(' ') || '-'}]`));
  const base = an.elements.reduce((s, e) => s + e.baseValue, 0), goe = an.elements.reduce((s, e) => s + e.goe, 0);
  // v12：1 要素目が 4A+2T → 3A+2T になり 83.10 → 79.10（−4.00 = 基礎点 −4.50、助走余裕の閾値がトリプル 10m になり GOE +0.50）。目安 80 点は下回る
  check('[v12更新] 合計 = 79.10（v11 は 83.10、80 点超の目安はアクセル上限で下回る）', an.total === 79.1, `合計 ${an.total}（基礎点 ${r2(base)} ＋ GOE ${r2(goe)}、軌跡 ${L.polyLength(g).toFixed(1)}m）`);
  check('[v12更新] 全要素が成功（転倒・格下げ・上限超過なし）、ジャンプ 6 要素 = 4 回転 2（4Lz+2T・4Lo）＋トリプル 4（うち 3A+2T）、コンビ 2', an.elements.every(e => e.status === 'ok') && of(an, 'jump').length === 6 && of(an, 'jump').filter(e => e.rot === 4).length === 2 && of(an, 'jump')[0].name === 'トリプルアクセル＋ダブルトウループ' && of(an, 'jump').filter(e => e.combo).length === 2, of(an, 'jump').map(e => e.name).join(' / '));
  check('スピン 3・ステップ 1・コレオ 1（回数上限いっぱい）', of(an, 'spin').length === 3 && of(an, 'step').length === 1 && of(an, 'choreo').length === 1);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
