// v6：検証用軌跡（Node のテストと Playwright の画面テストで共用）
const path = require('path');
const L = require(path.resolve(__dirname, '../src/logic.js'));
const { line, arc } = L.gen;
const P = (x, y) => ({ x, y });

function turtle(x, y, hDeg) {
  const pts = [P(x, y)]; let h = hDeg * Math.PI / 180;
  const T = {
    pts,
    fwd(len) { const a = pts[pts.length - 1]; line(a, P(a.x + len * Math.cos(h), a.y + len * Math.sin(h)), pts); return T; },
    turn(r, deg) { const a = pts[pts.length - 1], sg = Math.sign(deg), c = P(a.x - sg * r * Math.sin(h), a.y + sg * r * Math.cos(h));
      const a0 = Math.atan2(a.y - c.y, a.x - c.x); arc(c, r, a0, a0 + deg * Math.PI / 180, pts); h += deg * Math.PI / 180; return T; },
    corner(deg) { h += deg * Math.PI / 180; return T; },
    // 進行方向に沿った正弦の小刻みカーブ（n ローブ、振幅 amp、波長 wl）
    wig(n, amp, wl) { const a = pts[pts.length - 1], ux = Math.cos(h), uy = Math.sin(h);
      for (let i = 1; i <= n * 40; i++) { const d = wl / 2 * n * i / (n * 40), s = amp * Math.sin(Math.PI * d / (wl / 2)); pts.push(P(a.x + ux * d - uy * s, a.y + uy * d + ux * s)); } return T; },
  };
  return T;
}

// 「上手い」検証用軌跡（約 297m）：クワッド中心・入りはゆるいカーブ・助走長め・スピンは大きな真円・ステップはローブ多め・交差は深い角度
//   1) 4A+2T（左レーン下り） 2) スピン（下の U ターン中） 3) 4Lz+2T（右レーン上り） 4) 3F（上から斜めに横切る＝左レーンと 64° で交差 → コレオ）
//   5) 4Lo（左端を下る） 6) 3S（下を横切る） 7) スピン 8) ステップ（右端を上る） 9) スピン 10) 3T（締め）
function goodTrace() { return goodTurtle().pts; }
// v7：約 322m の検証用軌跡 = goodTrace の後ろに U ターン＋直線＋鋭いカーブ（トリプルアクセル、離氷 305m 付近＝旧上限 300m の先）を足したもの
function trace320() { return goodTurtle().turn(5, 120).fwd(10).turn(3, 90).pts; }
function goodTurtle() {
  const t = turtle(-8, 23, -90);
  const lane = s => t.fwd(27).turn(5, 22 * s).turn(5, -22 * s).fwd(7);
  lane(1); t.turn(10, 90).turn(2.9, 360).turn(10, 90);
  lane(-1); t.turn(6, 115).fwd(14).turn(11, 65).fwd(21).turn(7, 90).fwd(14);
  t.turn(2.9, 360).turn(3, 90).wig(5, 0.9, 4.0).turn(5, 90).turn(2.9, 360).turn(12, 30).fwd(13).turn(3, 90);
  return t;
}

module.exports = { L, P, turtle, goodTrace, trace320 };
