// v8：スピンの種類（出現順にキャメル → シット → アップライト）の論理テスト： node tests/v8.test.js
const { L, turtle, goodTrace } = require('./traces_v6.js');
// 2026-11-29：旧版（v7_backup）との突き合わせは外した（backup は VM 側にのみあり、Mac mini には無い）。v8 単体で決まる検査だけを残す
let pass = 0, fail = 0;
function check(name, ok, detail) { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? '  — ' + detail : ''}`); }
const of = (an, t) => an.elements.filter(e => e.type === t);
const NAMES = { camel: 'キャメルスピン', sit: 'シットスピン', upright: 'アップライトスピン' };
const deg = f => L.facingDeg(f), isBack = d => d >= 150 && d <= 210;

// 6 連続の小ループ（logic.test.js の上限テストと同じ形）
function sixLoops() { const tt = turtle(-8, 26, -90).fwd(3); for (let i = 0; i < 6; i++) tt.turn(1.4, 360).fwd(3.5); tt.turn(8, 180); return tt.pts; }

console.log('(a) 出現順の割り当て');
{
  const an = L.analyze(goodTrace()), sp = of(an, 'spin');
  check('上手い軌跡（スピン 3 つ）→ 出現順に camel / sit / upright', sp.length === 3 && sp.map(e => e.spinKind).join() === 'camel,sit,upright', sp.map(e => `${e.spinKind}@${(e.i0 * L.P.STEP).toFixed(0)}m`).join(' '));
  check('種類名が結果データ（elements[].name）に載る：キャメルスピン／シットスピン／アップライトスピン', sp.map(e => e.name).join() === 'キャメルスピン,シットスピン,アップライトスピン', sp.map(e => e.name).join(' '));
  check('出現位置の順（i0 昇順）と割り当て順が一致', sp.every((e, k) => e.spinOrder === k && (k === 0 || sp[k - 1].i0 < e.i0)));
  check('「スピン」単独の表記は結果データに残らない', an.elements.every(e => e.name !== 'スピン'));
  const an6 = L.analyze(sixLoops()), s6 = of(an6, 'spin');
  check('小ループ 6 回 → camel, sit, upright, upright, upright, upright（4 つ目以降はアップライト）', s6.length === 6 && s6.map(e => e.spinKind).join() === 'camel,sit,upright,upright,upright,upright', s6.map(e => e.name).join(' '));
  check('4 つ目以降は回数上限超過（0 点・GOE なし）のまま、名前はアップライトスピン', s6.slice(3).every(e => e.status === 'over' && e.points === 0 && e.goe === 0 && e.name === 'アップライトスピン'));
  const one = L.analyze(turtle(0, 20, -90).fwd(4).turn(1.5, 360).fwd(4).turn(6, 270).pts), s1 = of(one, 'spin');
  check('スピン 1 つだけ → キャメルスピン', s1.length === 1 && s1[0].spinKind === 'camel' && s1[0].name === 'キャメルスピン');
  const two = L.analyze(turtle(0, 22, -90).fwd(4).turn(1.2, -720).fwd(4).turn(6, 270).pts), s2 = of(two, 'spin');
  check('スピン 2 つ → キャメル → シット', s2.map(e => e.spinKind).join() === 'camel,sit');
  check('割り当ては決定的（同じ軌跡を 2 回解析して一致）', JSON.stringify(of(L.analyze(goodTrace()), 'spin').map(e => [e.i0, e.spinKind])) === JSON.stringify(sp.map(e => [e.i0, e.spinKind])));
  check('spinKindOf(0..5) = camel, sit, upright, upright, upright, upright', [0, 1, 2, 3, 4, 5].map(L.spinKindOf).join() === 'camel,sit,upright,upright,upright,upright');
}

console.log('(b) 得点（基礎点一律 3.0・上限 3）');
{
  const sp = of(L.analyze(goodTrace()), 'spin');
  check('3 種とも基礎点 3.0', sp.every(e => e.base === 3.0 && L.BASE.spin === 3.0));
  check('回数上限は 3 のまま', L.P.CAP.spin === 3);
}

console.log('(c) 演技プログラム・テロップ');
const anG = L.analyze(goodTrace()), prG = L.buildProgram(anG), spP = prG.pieces.filter(p => p.kind === 'spin');
{
  check('スピンの演技区間にも種類（camel / sit / upright）が載る', spP.map(p => p.spinKind).join() === 'camel,sit,upright');
  const tl = spP.map(p => L.telopAt(prG, (p.t0 + p.t1) / 2));
  check('回転中のテロップ = 種類名', tl.map(w => w && w.text).join() === 'キャメルスピン,シットスピン,アップライトスピン', tl.map(w => w && w.text).join(' '));
  const pr6 = L.buildProgram(L.analyze(sixLoops())), sp6 = pr6.pieces.filter(p => p.kind === 'spin');
  check('6 ループの演技：4〜6 つ目はアップライトの動き', sp6.length === 6 && sp6.slice(3).every(p => p.spinKind === 'upright'));
}

console.log('(d) 回転中の姿勢（関節角度で 3 種を区別）');
const hold = (pr, p, u) => { const t = p.t0 + (p.t1 - p.t0) * u, st = L.sampleAt(pr, t), ps = L.poseAt(pr, t, st); return { st, ps, fL: L.footPos(ps, 'L'), fR: L.footPos(ps, 'R') }; };
const hip = ps => L.LEG.SC * (L.LEG.HIP - ps.drop); // 腰（股関節）の高さ [m]
{
  const [C, S, U] = spP.map(p => hold(prG, p, 0.65));
  const f = (x, n = 2) => x.toFixed(n);
  check('キャメル：上体を前へ倒して水平（lean ≥1.3 rad ≈75°以上）', C.ps.lean >= 1.3, `lean ${f(C.ps.lean)}`);
  check('キャメル：フリーレッグ（右）を後方へ水平（hip ≥1.4・膝ほぼ伸展・足が腰の高さ付近で後方 0.8m 以上）', C.ps.hipR >= 1.4 && C.ps.kneeR < 0.2 && C.fR.z < -0.8 && Math.abs(C.fR.h - hip(C.ps)) < 0.3, `hipR ${f(C.ps.hipR)} 足 h=${f(C.fR.h)} z=${f(C.fR.z)} 腰 ${f(hip(C.ps))}`);
  check('キャメル：腕は横へ広げる（armZ ≥1.3・肘ほぼ伸展）', C.ps.armLz >= 1.3 && C.ps.armRz >= 1.3 && C.ps.elL < 0.3, `armZ ${f(C.ps.armLz)} el ${f(C.ps.elL)}`);
  check('シット：軸足（左）を深く曲げる（膝 ≥1.8 rad・腿がほぼ水平 hip ≤−1.3）', S.ps.kneeL >= 1.8 && S.ps.hipL <= -1.3, `kneeL ${f(S.ps.kneeL)} hipL ${f(S.ps.hipL)}`);
  check('シット：腰を落とす（腰の高さがアップライトの 6 割以下）', hip(S.ps) <= 0.6 * hip(U.ps), `腰 ${f(hip(S.ps))}m / アップライト ${f(hip(U.ps))}m`);
  check('シット：フリーレッグ（右）を前方へ水平（hip ≤−1.3・足が前方 0.7m 以上・氷から浮く）', S.ps.hipR <= -1.3 && S.fR.z > 0.7 && S.fR.h > 0.15 && Math.abs(S.fR.h - hip(S.ps)) < 0.25, `hipR ${f(S.ps.hipR)} 足 h=${f(S.fR.h)} z=${f(S.fR.z)}`);
  check('シット：腕は前へ（肩の前方回転 armX ≤−1.8）', S.ps.armLx <= -1.8 && S.ps.armRx <= -1.8, `armX ${f(S.ps.armLx)}`);
  check('アップライト：まっすぐ立つ（lean ≈0・軸足の膝 ≤0.3）', Math.abs(U.ps.lean) < 0.1 && U.ps.kneeL <= 0.3, `lean ${f(U.ps.lean)} kneeL ${f(U.ps.kneeL)}`);
  check('アップライト：フリーレッグを軸足の前で交差（右足が左足より前・左右は左足の線を越えて軸足側・氷から浮く）', U.fR.z > U.fL.z + 0.05 && U.fR.x >= U.fL.x && U.fR.h > 0.1, `右足 x=${f(U.fR.x)} z=${f(U.fR.z)} h=${f(U.fR.h)} / 左足 x=${f(U.fL.x)} z=${f(U.fL.z)}`);
  check('アップライト：腕を胸の前へ引き寄せる（肘 ≥1.5・armPull ≈1）', U.ps.elL >= 1.5 && U.ps.armPull > 0.95, `el ${f(U.ps.elL)} armPull ${f(U.ps.armPull)}`);
  const hL = L.handLocal(U.ps, 'L'), hR = L.handLocal(U.ps, 'R');
  check('アップライト：両手は胸の前（体の中心線から 0.1 以内・胸の高さ 0.25〜0.45・前方 0.1〜0.35）で、肘は横へ張る', [hL, hR].every(h => Math.abs(h.x) < 0.1 && h.y > 0.25 && h.y < 0.45 && h.z > 0.1 && h.z < 0.35 && Math.abs(h.elbow.x) > 0.25), `左手 (${f(hL.x)}, ${f(hL.y)}, ${f(hL.z)}) 右手 (${f(hR.x)}, ${f(hR.y)}, ${f(hR.z)}) 肘 x ${f(hL.elbow.x)}/${f(hR.elbow.x)}`);
  const hC = L.handLocal(C.ps, 'L'), hS = L.handLocal(S.ps, 'L');
  check('キャメル：手は体の横へ遠く（|x| ≥0.6）／シット：手は前方へ（z ≥0.4）', Math.abs(hC.x) >= 0.6 && hS.z >= 0.4, `キャメル左手 x=${f(hC.x)} / シット左手 z=${f(hS.z)}`);
  check('3 種とも軸足は左・軸足のブレードが氷に乗る（h≈0）', [C, S, U].every(o => o.ps.support === 'L' && Math.abs(o.fL.h) < 1e-6), [C, S, U].map(o => f(o.fL.h, 3)).join(' / '));
  // 3 種の区別：どの 2 つを取っても主要な関節が 0.8 rad 以上違う
  const keys = ['lean', 'hipR', 'kneeL', 'armLx', 'elL'];
  const dist = (a, b) => Math.max(...keys.map(k => Math.abs(a.ps[k] - b.ps[k])));
  check('どの 2 種でも主要関節（上体前傾・フリーレッグ・軸膝・腕）のいずれかが 0.8 rad 以上異なる', dist(C, S) >= 0.8 && dist(S, U) >= 0.8 && dist(C, U) >= 0.8, `C-S ${f(dist(C, S))} S-U ${f(dist(S, U))} C-U ${f(dist(C, U))}`);
  // 姿勢を取っている区間（キャメル・シット 0.42〜0.79、アップライト 0.52〜0.86）全体で保たれる
  let okC = true, okS = true, okU = true;
  for (let u = 0.43; u <= 0.78; u += 0.01) { const c = hold(prG, spP[0], u), s = hold(prG, spP[1], u); if (c.ps.lean < 1.3 || c.ps.hipR < 1.4) okC = false; if (s.ps.kneeL < 1.8 || s.ps.hipR > -1.3) okS = false; }
  for (let u = 0.53; u <= 0.85; u += 0.01) { const o = hold(prG, spP[2], u); if (o.ps.elL < 1.5 || Math.abs(o.ps.lean) > 0.1) okU = false; }
  check('姿勢は回転の中盤で保たれる（キャメル・シット u 0.43〜0.78、アップライト u 0.53〜0.85）', okC && okS && okU, `C ${okC} S ${okS} U ${okU}`);
  // 氷にめり込まない
  let minH = 1e9; for (const p of spP) for (let u = 0; u <= 1; u += 0.005) { const o = hold(prG, p, u); minH = Math.min(minH, o.fL.h, o.fR.h); }
  check('スピン全体で足が氷面より下に行かない（ground）', minH > -1e-6, `最低 ${minH.toFixed(4)}m`);
}

console.log('(e) 回転速度（キャメル < シット < アップライト、極端な差なし）・共通の流れ');
{
  for (const [nm, pr] of [['good', prG], ['six', L.buildProgram(L.analyze(sixLoops()))]]) {
    const ps = pr.pieces.filter(p => p.kind === 'spin').slice(0, 3);
    const peak = ps.map(p => hold(pr, p, 0.65).st.spinRate / (2 * Math.PI)), avg = ps.map(p => p.revs / (p.t1 - p.t0));
    check(`${nm}：姿勢を取った後の回転速度 キャメル < シット < アップライト`, peak[0] < peak[1] && peak[1] < peak[2], peak.map(x => x.toFixed(2)).join(' < ') + ' 回転/秒');
    check(`${nm}：差は極端でない（姿勢中の最速 / 最遅 ≤ 2.2、スピン全体の平均で ≤ 1.8）`, peak[2] / peak[0] <= 2.2 && avg[2] / avg[0] <= 1.8, `姿勢中 ${(peak[2] / peak[0]).toFixed(2)} / 平均 ${(avg[2] / avg[0]).toFixed(2)}`);
    check(`${nm}：スピン全体の平均回転数もキャメル ≤ シット ≤ アップライト`, avg[0] <= avg[1] + 1e-9 && avg[1] <= avg[2] + 1e-9, avg.map(x => x.toFixed(2)).join(' / ') + ' 回転/秒');
  }
  for (const p of spP) {
    const a = hold(prG, p, 0.3), b = hold(prG, p, 0.65), end = L.sampleAt(prG, p.t1 - 1e-6), nxt = prG.pieces[prG.pieces.indexOf(p) + 1];
    check(`${NAMES[p.spinKind]}：姿勢を取ると加速（開いた姿勢 → 種類の姿勢で速度 1.3 倍以上）`, b.st.spinRate >= 1.3 * a.st.spinRate, `${(a.st.spinRate / 6.283).toFixed(2)} → ${(b.st.spinRate / 6.283).toFixed(2)} 回転/秒`);
    check(`${NAMES[p.spinKind]}：後ろ向きで流れ出る（終了 150〜210°、続きは後ろ向き滑走）`, isBack(deg(end.spin)) && nxt.kind === 'move' && nxt.plan[0].type === 'back', `開始の向き ${deg(p.f0).toFixed(0)}° 終了 ${deg(end.spin).toFixed(0)}° 続き ${nxt.plan[0].type}`);
    let mono = true; for (let u = 0.15; u < 0.86; u += 0.01) if (hold(prG, p, u + 0.01).st.spin <= hold(prG, p, u).st.spin) mono = false;
    check(`${NAMES[p.spinKind]}：回転は止まらず同じ向き`, mono);
  }
  // 姿勢の連続性（5ms ごとの関節変化）。スピン開始の 1 コマ目のつなぎは v7 から既存の段差なので対象外
  let maxJ = 0, at = '';
  for (const p of spP) {
    for (let t = p.t0 + 0.001; t + 0.005 <= p.t1; t += 0.005) {
      const a = L.poseAt(prG, t), b = L.poseAt(prG, t + 0.005);
      for (const k of L.POSE_KEYS) { const d = Math.abs(a[k] - b[k]); if (d > maxJ) { maxJ = d; at = `${p.spinKind} ${k} t=${(t - p.t0).toFixed(2)}`; } }
    }
  }
  check('スピン区間内（開始直後〜終了）の関節角度は連続（5ms あたりの変化 ≤ 0.08 rad）', maxJ <= 0.08, `最大 ${maxJ.toFixed(3)}（${at}）`);
}

console.log('(f) 多数の軌跡で速度の順序が崩れない');
{
  // ループの半径（短い／長いスピン）と前後のつなぎを変えた 3 ループ軌跡 × 多数
  let n = 0, bad = [];
  for (const r1 of [1.0, 1.4, 2.0, 2.8]) for (const r2 of [1.0, 1.6, 2.6]) for (const r3 of [1.1, 2.2, 2.9]) for (const g of [3, 6, 9]) {
    const tt = turtle(-8, 24, -90).fwd(3).turn(r1, 360).fwd(g).turn(r2, 360).fwd(g).turn(r3, 360).fwd(3).turn(8, 180);
    const an = L.analyze(tt.pts), sp = of(an, 'spin');
    if (sp.length !== 3) continue;
    const pr = L.buildProgram(an), ps = pr.pieces.filter(p => p.kind === 'spin');
    const peak = ps.map(p => hold(pr, p, 0.65).st.spinRate), avg = ps.map(p => p.revs / (p.t1 - p.t0)); n++;
    if (!(ps.map(p => p.spinKind).join() === 'camel,sit,upright' && peak[0] < peak[1] && peak[1] < peak[2] && avg[0] <= avg[1] && avg[1] <= avg[2] && peak[2] / peak[0] <= 2.2)) bad.push(`${r1}/${r2}/${r3}/${g}`);
  }
  check(`3 ループ軌跡 ${n} 本：すべて camel→sit→upright、姿勢中・平均の回転速度ともキャメル < シット < アップライト、最速/最遅 ≤ 2.2`, n >= 50 && bad.length === 0, bad.slice(0, 5).join(' '));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
