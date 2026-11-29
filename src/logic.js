// 氷の軌跡、描けば滑る — 純ロジック（軌跡解析・演技プログラム生成・時刻サンプリング）
// ブラウザでは window.IceLogic、Node では module.exports。DOM / Three.js に依存しない。
// 座標系：リンク中心を原点とするメートル単位。x = 横（-15..15）、y = 縦（-30..30、画面下向きが +）。
(function (root) {
  'use strict';

  var RINK = { w: 30, h: 60, r: 8.5, margin: 0.6 };

  var P = {
    STEP: 0.5,            // リサンプル間隔 [m]
    MIN_LEN: 40,          // 最低長さ [m]
    MAX_LEN: 500,         // 最大長さ [m]（描画はここで止める）。v6：260 → 300、v7：300 → 350、v13：350 → 500
    // v5：単独ジャンプはトリプル中心・シングル無し。直線 ≥10m トリプル / ≥21m 4回転 / 10m 未満は単独ジャンプにしない
    JUMP_LEN: { triple: 10, quad: 21 },
    // v12：種類ごとの回転数の上限（ゲームのルール）。アクセルはトリプルまで（助走 21m 以上でも 3回転アクセル）。他の 5 種は上限なし（4回転まで）
    ROT_MAX: { A: 3 },
    // v5：コンビネーション。着氷点から軌跡沿い GAP m 以内に始まる MIN m 以上の直線は、ダブル（T/Lo）として連結（最大 MAX 個）
    COMBO: { GAP: 8, MIN: 6, MAX: 3, KINDS: ['T', 'Lo'] },
    DEV_MIN: 0.25,        // 直線判定：弦からの最大ずれ [m]（下限）
    DEV_RATE: 0.025,      // 直線判定：長さに比例して許容するずれ
    HEAD_TOL: 9,          // 直線判定：局所方位と弦方向の許容差 [deg]
    EXT_DEV: 0.06,        // 直線端点の延長：延長線からの許容ずれ [m]
    KS: 0.05,             // 直線判定：大域曲率の上限 [1/m]（半径 20m より緩い区間のみ直線候補）
    SPIN_MIN_LEN: 3,      // スピン（小ループ）の周長下限 [m]
    SPIN_MAX_LEN: 20,     // スピンの周長上限 [m]（半径 ≈3m まで）。これより大きいループの交差はコレオ扱い
    SPIN_CLOSE: 1.2,      // ループが閉じたとみなす距離 [m]
    SPIN_TURN: 5.0,       // ループ内の累積方向転換 [rad]（≈286°）
    KW: 0.2,              // ステップ用の「小刻みカーブ」曲率閾値 [1/m]（半径 5m 未満）
    LOBE_MAX: 8,          // ステップの 1 カーブ（ローブ）の最大長 [m]
    LOBE_GAP: 2,          // ローブ間の許容すき間 [m]
    STEP_LOBES: 3,        // 符号反転 2 回以上 = ローブ 3 つ以上
    ENTRY_WIN: 4,         // ジャンプ直線の手前で急カーブを調べる範囲 [m]
    SHARP_DOWN: 70,       // 入りの方向転換がこれ以上 → 1 回転格下げ [deg]
    SHARP_FALL: 120,      // これ以上かつトリプル以上 → 転倒 [deg]
    CAP: { jump: 7, spin: 3, step: 1, choreo: 1 },
    // v6：後半ボーナス。総長の HALF を超えた位置で離氷するジャンプ要素のうち最後の LAST 要素まで、基礎点 ×RATE（コンビは全体に）
    BONUS: { HALF: 0.5, LAST: 3, RATE: 1.1 },
    // v6：GOE（出来栄え）。成功要素のみ加点、格下げ 0、転倒 FALL、上限超過は付けない
    GOE: {
      FALL: -1.0,
      jump: { MAX: 2.0, ENTRY: [[30, 1.0], [70, 0.5]], RUN: [[10, 1.0], [5, 0.5]] }, // 入り角度 ≤30° +1 / <70° +0.5、助走余裕 ≥+10m +1 / ≥+5m +0.5
      spin: { MAX: 2.0, CV: [[0.15, 1.0], [0.30, 0.5]], SIZE: [[18, 1.0], [12, 0.5]] },  // 中心距離の変動係数、周長 [m]
      step: { MAX: 2.0, LOBES: [[5, 1.5], [4, 1.0], [3, 0.5]], LEN: 20, LEN_PT: 0.5 },
      choreo: { MAX: 1.0, ANG: [[60, 1.0], [30, 0.5]] }                                 // 交差角（鋭角側）[deg]
    }
  };

  // v3：ジャンプは実在の 6 種。基礎点は ISU 基礎点表の概数（index = 回転数 1..4）
  var BASE = { jump: {
    T:  [0, 0.40, 1.30, 4.20, 9.50],
    S:  [0, 0.40, 1.30, 4.30, 9.70],
    Lo: [0, 0.50, 1.70, 4.90, 10.50],
    F:  [0, 0.50, 1.80, 5.30, 11.00],
    Lz: [0, 0.60, 2.10, 5.90, 11.50],
    A:  [0, 1.10, 3.30, 8.00, 12.50] }, spin: 3.0, step: 3.3, choreo: 2.0 };
  // 出現順に割り当てる種類（決定的）。takeoff = 踏切脚、toe = トウジャンプ、fwd = 前向き踏切（アクセルのみ）
  // 回転方向は反時計回り（上から見て）を想定：着氷は全種とも右足バックアウト、フリーレッグは左
  var JUMP_ORDER = ['A', 'Lz', 'F', 'Lo', 'S', 'T'];
  var JUMP_KIND = {
    A:  { name: 'アクセル', toe: false, fwd: true,  takeoff: 'L' },
    Lz: { name: 'ルッツ',   toe: true,  fwd: false, takeoff: 'L' },
    F:  { name: 'フリップ', toe: true,  fwd: false, takeoff: 'L' },
    Lo: { name: 'ループ',   toe: false, fwd: false, takeoff: 'R' },
    S:  { name: 'サルコウ', toe: false, fwd: false, takeoff: 'L' },
    T:  { name: 'トウループ', toe: true, fwd: false, takeoff: 'R' }
  };
  var ROT_SHORT = ['', 'シングル', 'ダブル', 'トリプル', '4回転']; // v9：回転数 4 の表示名は「4回転」（例：4回転アクセル。v8 までは英語読みのカタカナ表記）
  var JUMP_NAME = ROT_SHORT; // 回転数の呼び名（v3 で表示名は「回転数＋種類」になった）
  function jumpName(rot, kind) { return ROT_SHORT[rot] + JUMP_KIND[kind].name; }
  function jumpRevs(rot, kind) { return rot + (JUMP_KIND[kind].fwd ? 0.5 : 0); } // アクセルは前向き踏切のため +0.5 回転
  var NAME = { spin: 'スピン', step: 'ステップシークエンス', choreo: 'コレオシークエンス' };
  // v8：スピンの種類。出現順に camel → sit → upright を割り当て、4 つ目以降（上限超過）は upright を繰り返す
  //   rate = 回転の目安 [回転/秒]（キャメルやや遅め・シット中間・アップライト最速）、w2 = 姿勢を取った後の回転速度の形（入りの開いた姿勢 = 1）
  var SPIN_ORDER = ['camel', 'sit', 'upright'];
  var SPIN_KIND = {
    camel:   { name: 'キャメルスピン',     rate: 1.38, w2: 1.35, pos0: 0.30, posD: 0.12 },
    sit:     { name: 'シットスピン',       rate: 1.70, w2: 1.70, pos0: 0.30, posD: 0.12 },
    upright: { name: 'アップライトスピン', rate: 2.02, w2: 2.10, pos0: 0.42, posD: 0.10 }
  };
  function spinKindOf(order) { return SPIN_ORDER[Math.min(order, SPIN_ORDER.length - 1)]; }

  // ---------- 幾何ユーティリティ ----------
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
  function polyLength(pts) { var L = 0; for (var i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]); return L; }

  // 角丸長方形リンクの内側（余白 margin）へ点を押し込む
  function clampToRink(p, margin) {
    var m = margin == null ? RINK.margin : margin;
    var hw = RINK.w / 2 - m, hh = RINK.h / 2 - m, r = Math.max(0.1, RINK.r - m);
    var x = Math.max(-hw, Math.min(hw, p.x)), y = Math.max(-hh, Math.min(hh, p.y));
    var cx = hw - r, cy = hh - r;
    if (Math.abs(x) > cx && Math.abs(y) > cy) {
      var ox = Math.sign(x) * cx, oy = Math.sign(y) * cy, dx = x - ox, dy = y - oy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > r) { x = ox + dx / d * r; y = oy + dy / d * r; }
    }
    return { x: x, y: y };
  }
  function insideRink(p) { var c = clampToRink(p, 0); return Math.abs(c.x - p.x) < 1e-9 && Math.abs(c.y - p.y) < 1e-9; }

  // 等間隔リサンプル（端数は捨てる）
  function resample(pts, step) {
    var out = [];
    if (!pts || pts.length < 2) return pts ? pts.slice() : [];
    out.push({ x: pts[0].x, y: pts[0].y });
    var need = step, prev = pts[0];
    for (var i = 1; i < pts.length; i++) {
      var cur = pts[i], seg = dist(prev, cur);
      while (seg >= need && seg > 0) {
        var f = need / seg;
        var np = { x: prev.x + (cur.x - prev.x) * f, y: prev.y + (cur.y - prev.y) * f };
        out.push(np); prev = np; seg = dist(prev, cur); need = step;
      }
      need -= seg; prev = cur;
    }
    return out;
  }
  function smooth(pts, k) {
    var n = pts.length, out = new Array(n);
    for (var i = 0; i < n; i++) {
      var a = Math.max(0, i - k), b = Math.min(n - 1, i + k), sx = 0, sy = 0;
      // 端点付近は窓を対称に縮めて端点を動かさない
      var w = Math.min(i - a, b - i); a = i - w; b = i + w;
      for (var j = a; j <= b; j++) { sx += pts[j].x; sy += pts[j].y; }
      out[i] = { x: sx / (b - a + 1), y: sy / (b - a + 1) };
    }
    return out;
  }
  function segIntersect(a, b, c, d) {
    function cr(p, q, r) { return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); }
    var d1 = cr(c, d, a), d2 = cr(c, d, b), d3 = cr(a, b, c), d4 = cr(a, b, d);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  }

  // ---------- v6：GOE（出来栄え）。決定的ルール ----------
  function round2(v) { return Math.round(v * 100) / 100; }
  function band(v, tbl, ge) { // tbl = [[閾値, 加点], ...]（加点の大きい順）。ge: v ≥ 閾値で該当、そうでなければ v ≤ 閾値で該当
    for (var i = 0; i < tbl.length; i++) if (ge ? v >= tbl[i][0] - 1e-9 : v <= tbl[i][0] + 1e-9) return tbl[i][1];
    return 0;
  }
  function goeDetail(e) {
    var G = P.GOE, d = { items: [], total: 0 };
    function add(label, v) { if (v) d.items.push({ label: label, v: v }); d.total += v; }
    if (e.status === 'over') return d;
    if (e.status === 'fall') { add('転倒', G.FALL); return d; }
    if (e.status === 'downgrade') return d;
    if (e.type === 'jump') { // コンビは全体で 1 回：1 つ目のジャンプの入りと助走で判定
      var en = e.entryDeg, enPt = en <= G.jump.ENTRY[0][0] + 1e-9 ? G.jump.ENTRY[0][1] : en < G.jump.ENTRY[1][0] - 1e-9 ? G.jump.ENTRY[1][1] : 0;
      var thr = e.rot >= 4 ? P.JUMP_LEN.quad : P.JUMP_LEN.triple, run = e.parts[0].len - thr;
      add('入り', enPt); add('助走', band(run, G.jump.RUN, true)); d.max = G.jump.MAX; d.run = run;
    } else if (e.type === 'spin') {
      add('円', band(e.cv, G.spin.CV, false)); add('大きさ', band(e.len, G.spin.SIZE, true)); d.max = G.spin.MAX;
    } else if (e.type === 'step') {
      add('ローブ', band(e.lobes, G.step.LOBES, true)); add('長さ', e.len >= G.step.LEN - 1e-9 ? G.step.LEN_PT : 0); d.max = G.step.MAX;
    } else if (e.type === 'choreo') {
      add('交差', band(e.crossDeg, G.choreo.ANG, true)); d.max = G.choreo.MAX;
    }
    if (d.total > d.max) d.total = d.max;
    d.total = round2(d.total);
    return d;
  }
  function goeOf(e) { var d = goeDetail(e); e.goeItems = d.items; return d.total; }

  // ---------- 解析 ----------
  function prepare(raw) {
    var fine = resample(raw, 0.25);
    if (fine.length < 3) return fine;
    return resample(smooth(fine, 2), P.STEP);
  }

  function analyze(raw) {
    var S = P.STEP;
    var rawLen = raw && raw.length > 1 ? polyLength(raw) : 0;
    var pts = raw && raw.length > 1 ? prepare(raw) : [];
    var n = pts.length, length = n > 1 ? (n - 1) * S : 0;
    var res = { ok: false, reason: null, length: length, rawLength: rawLen, pts: pts, n: n, elements: [], total: 0, crossing: null };
    if (length < P.MIN_LEN) { res.reason = 'short'; return res; }
    res.ok = true;

    // 方位・方向転換・曲率
    var head = new Array(n), dth = new Array(n), k = new Array(n), kS = new Array(n), cum = new Array(n);
    for (var i = 0; i < n - 1; i++) head[i] = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
    head[n - 1] = head[n - 2];
    dth[0] = 0; dth[n - 1] = 0;
    for (i = 1; i < n - 1; i++) dth[i] = wrap(head[i] - head[i - 1]);
    for (i = 0; i < n; i++) { k[i] = dth[i] / S; cum[i] = (i ? cum[i - 1] : 0) + dth[i]; }
    for (i = 0; i < n; i++) { var s = 0, c = 0; for (var j = i - 2; j <= i + 2; j++) if (j >= 0 && j < n) { s += k[j]; c++; } kS[i] = s / c; }
    res.head = head; res.dth = dth; res.k = k; res.kS = kS;
    function turn(a, b) { return b - 1 > a ? cum[b - 1] - cum[a] : 0; } // a..b 間の内点の方向転換合計

    var used = new Uint8Array(n), els = [];

    // 1) スピン：小さな範囲で大きく方向転換して自己近接（閉じる）ループ
    for (i = 0; i < n; i++) {
      for (j = i + 1; j < n && (j - i) * S <= P.SPIN_MAX_LEN; j++) {
        if ((j - i) * S < P.SPIN_MIN_LEN) continue;
        if (dist(pts[i], pts[j]) < P.SPIN_CLOSE && Math.abs(turn(i, j)) >= P.SPIN_TURN) break;
      }
      if (j < n && (j - i) * S <= P.SPIN_MAX_LEN && dist(pts[i], pts[j]) < P.SPIN_CLOSE && Math.abs(turn(i, j)) >= P.SPIN_TURN) {
        for (var q = i; q <= j; q++) used[q] = 1;
        var cx = 0, cy = 0; for (q = i; q <= j; q++) { cx += pts[q].x; cy += pts[q].y; }
        cx /= (j - i + 1); cy /= (j - i + 1);
        var rs = 0, rs2 = 0; for (q = i; q <= j; q++) { var rr = Math.hypot(pts[q].x - cx, pts[q].y - cy); rs += rr; rs2 += rr * rr; }
        var rm = rs / (j - i + 1), rsd = Math.sqrt(Math.max(0, rs2 / (j - i + 1) - rm * rm)); // v6：円らしさ = 中心からの距離の変動係数
        els.push({ type: 'spin', name: NAME.spin, base: BASE.spin, i0: i, i1: j, cx: cx, cy: cy, len: (j - i) * S, cv: rm > 0 ? rsd / rm : 1 });
        i = j;
      }
    }
    res.spinUsed = used.slice();

    // 2) ジャンプ：長い低曲率区間（弦からのずれが小さい区間を貪欲に伸ばす）
    function chordOK(a, b) {
      var L = (b - a) * S, A = pts[a], B = pts[b], ch = dist(A, B);
      if (ch < 0.96 * L) return false;
      var dev = Math.max(P.DEV_MIN, P.DEV_RATE * L), ux = (B.x - A.x) / ch, uy = (B.y - A.y) / ch;
      for (var m = a + 1; m < b; m++) {
        var d = Math.abs((pts[m].x - A.x) * uy - (pts[m].y - A.y) * ux);
        if (d > dev) return false;
      }
      // 方位の一貫性（S字の変曲点や緩い弧を直線と誤認しない）：内側の点の局所方位が弦方向から HEAD_TOL 以内
      var cd = Math.atan2(uy, ux), tol = P.HEAD_TOL * Math.PI / 180;
      for (m = a + H2; m <= b - H2; m++) if (Math.abs(wrap(Hc[m] - cd)) > tol) return false;
      return true;
    }
    function lineDist(a, b, m) { var A = pts[a], B = pts[b], ch = dist(A, B), ux = (B.x - A.x) / ch, uy = (B.y - A.y) / ch;
      return { d: Math.abs((pts[m].x - A.x) * uy - (pts[m].y - A.y) * ux), t: (pts[m].x - A.x) * ux + (pts[m].y - A.y) * uy, ch: ch }; }
    // 大域曲率 kL：前後 1m の弦の方位差 / 2m（手ぶれに強い）。|kL| < KS の点だけが直線候補
    var Hc = new Array(n), kL = new Array(n), H2 = Math.round(1 / S);
    for (i = 0; i < n; i++) { var ia = Math.max(0, i - H2), ib = Math.min(n - 1, i + H2); Hc[i] = Math.atan2(pts[ib].y - pts[ia].y, pts[ib].x - pts[ia].x); }
    for (i = 0; i < n; i++) { var ja = Math.max(0, i - 2 * H2), jb = Math.min(n - 1, i + 2 * H2); kL[i] = jb > ja ? wrap(Hc[jb] - Hc[ja]) / ((jb - ja) * S) : 0; }
    res.kL = kL;
    var flat = new Uint8Array(n); for (i = 0; i < n; i++) flat[i] = !used[i] && Math.abs(kL[i]) < P.KS ? 1 : 0;
    var lines = [];
    i = 0;
    while (i < n - 1) {
      if (!flat[i]) { i++; continue; }
      var best = -1;
      for (j = i + 1; j < n && flat[j]; j++) { if (chordOK(i, j)) best = j; else break; }
      var a0 = i;
      if (best > 0 && (best - i) * S >= 3) {
        // 端点の精密な延長：角・カーブの手前まで、弦の延長線から EXT_DEV 以内の点を取り込む（大域曲率の窓で削られた分を戻す）
        var a1 = i, b1 = best;
        while (b1 + 1 < n && !used[b1 + 1]) { var r1 = lineDist(a1, b1, b1 + 1); if (r1.d <= P.EXT_DEV && r1.t > r1.ch) b1++; else break; }
        while (a1 - 1 >= 0 && !used[a1 - 1]) { var r2 = lineDist(b1, a1, a1 - 1); if (r2.d <= P.EXT_DEV && r2.t > r2.ch) a1--; else break; }
        a0 = a1; best = b1;
      }
      var L = best > 0 ? (best - a0) * S : 0;
      if (L >= P.COMBO.MIN - 1e-9) { // ジャンプ候補として拾う最小長 = コンビの続きの下限（単独は 10m 以上で別途判定）
        i = a0;
        // 入りの方向転換：直線開始点で終わる窓（最大 ENTRY_WIN m）の符号付き累積の最大絶対値。スピン区間は除く
        var w = Math.round(P.ENTRY_WIN / S), acc = 0, entry = 0;
        for (q = Math.min(n - 1, i + 1); q >= Math.max(1, i - w); q--) { if (!res.spinUsed[q]) acc += dth[q]; entry = Math.max(entry, Math.abs(acc)); }
        lines.push({ i0: i, i1: best, len: L, entryDeg: entry * 180 / Math.PI });
        for (q = i; q <= best; q++) used[q] = 1; // 走査中は従来どおり占有（後続直線の延長が食い込まないように）
        i = best + 1;
      } else i++;
    }
    res.lines = lines;
    lines.forEach(function (l) { for (var m = l.i0; m <= l.i1; m++) used[m] = 0; }); // 占有はジャンプになった区間だけに付け直す
    // v5：候補直線 → ジャンプ要素（単独はトリプル／4回転のみ、着氷直後の直線はダブルの T/Lo でコンビネーションに連結）
    function rotOf(len) { return len >= P.JUMP_LEN.quad - 1e-9 ? 4 : len >= P.JUMP_LEN.triple - 1e-9 ? 3 : 0; }
    function spinBetween(a, b) { for (var m = a + 1; m < b; m++) if (res.spinUsed[m]) return true; return false; }
    for (var li = 0; li < lines.length; li++) {
      var ln = lines[li], rot = rotOf(ln.len);
      if (!rot) continue; // 10m 未満：単独ジャンプにしない（滑走として流す）
      var e = { type: 'jump', rot: rot, i0: ln.i0, i1: ln.i1, len: ln.len, entryDeg: ln.entryDeg, status: 'ok', rotDone: rot, note: '' };
      if (ln.entryDeg >= P.SHARP_FALL && rot >= 3) e.status = 'fall';
      else if (ln.entryDeg >= P.SHARP_DOWN) { e.status = 'downgrade'; e.rotDone = rot - 1; }
      var parts = [{ rot: rot, rotDone: e.rotDone, i0: ln.i0, i1: ln.i1, len: ln.len }];
      if (e.status !== 'fall') { // 1 つ目が転倒したらコンビは成立しない
        while (parts.length < P.COMBO.MAX && li + 1 < lines.length) {
          var nx = lines[li + 1], last = parts[parts.length - 1], gap = (nx.i0 - last.i1) * S;
          if (nx.len >= P.COMBO.MIN - 1e-9 && gap <= P.COMBO.GAP + 1e-9 && !spinBetween(last.i1, nx.i0)) {
            parts.push({ rot: 2, rotDone: 2, i0: nx.i0, i1: nx.i1, len: nx.len, gap: gap, kind: P.COMBO.KINDS[(parts.length - 1) % P.COMBO.KINDS.length] });
            li++;
          } else break;
        }
      }
      if (parts.length > 1) { e.combo = true; e.i1 = parts[parts.length - 1].i1; }
      e.parts = parts;
      els.push(e); // 種類・名前・基礎点は並べ替え後に出現順で付ける
      for (q = e.i0; q <= e.i1; q++) used[q] = 1; // コンビはジャンプ間のつなぎも含めて 1 要素の区間
    }

    // 3) ステップ：曲率の符号反転が短区間に複数回（小刻みなローブの連鎖）
    var sign = new Array(n);
    for (i = 0; i < n; i++) sign[i] = used[i] ? 0 : (kS[i] > P.KW ? 1 : kS[i] < -P.KW ? -1 : 0);
    var lobes = [], cur = null;
    for (i = 0; i < n; i++) {
      if (sign[i] === 0) continue;
      if (cur && cur.s === sign[i] && i - cur.b - 1 <= P.LOBE_GAP / S && !anyUsed(cur.b + 1, i - 1)) cur.b = i;
      else { cur = { s: sign[i], a: i, b: i }; lobes.push(cur); }
    }
    function anyUsed(a, b) { for (var m = a; m <= b; m++) if (used[m]) return true; return false; }
    var chain = [];
    function flush() {
      if (chain.length >= P.STEP_LOBES) {
        var a = chain[0].a, b = chain[chain.length - 1].b;
        els.push({ type: 'step', name: NAME.step, base: BASE.step, i0: a, i1: b, len: (b - a) * S, lobes: chain.length });
        for (var m = a; m <= b; m++) used[m] = 1;
      }
      chain = [];
    }
    for (i = 0; i < lobes.length; i++) {
      var lb = lobes[i], lbLen = (lb.b - lb.a + 1) * S;
      if (lbLen > P.LOBE_MAX) { flush(); continue; }
      var prev = chain[chain.length - 1];
      if (prev && (prev.s === lb.s || (lb.a - prev.b - 1) * S > P.LOBE_GAP || anyUsed(prev.b + 1, lb.a - 1))) flush();
      chain.push(lb);
    }
    flush();

    // 4) 交差／8の字 → コレオシークエンス加点（最初の 1 回）。同一スピンループ内の交差は除く
    var spinOf = new Int32Array(n).fill(-1);
    els.forEach(function (e, ei) { if (e.type === 'spin') for (var m = e.i0; m <= e.i1; m++) spinOf[m] = ei; });
    var gapIdx = Math.ceil(P.SPIN_MAX_LEN / S);
    outer:
    for (var b2 = gapIdx; b2 < n - 1; b2++) {
      for (var a2 = 0; a2 + gapIdx <= b2; a2++) {
        if (spinOf[a2] >= 0 && spinOf[a2] === spinOf[b2]) continue;
        if (segIntersect(pts[a2], pts[a2 + 1], pts[b2], pts[b2 + 1])) {
          var ux1 = pts[a2 + 1].x - pts[a2].x, uy1 = pts[a2 + 1].y - pts[a2].y, ux2 = pts[b2 + 1].x - pts[b2].x, uy2 = pts[b2 + 1].y - pts[b2].y;
          var cang = Math.acos(Math.min(1, Math.abs(ux1 * ux2 + uy1 * uy2) / (Math.hypot(ux1, uy1) * Math.hypot(ux2, uy2)))) * 180 / Math.PI; // 交差の角度（鋭角側 0〜90°）
          res.crossing = { a: a2, b: b2, x: pts[b2].x, y: pts[b2].y, angle: cang };
          els.push({ type: 'choreo', name: NAME.choreo, base: BASE.choreo, i0: b2, i1: b2, len: 0, crossDeg: cang });
          break outer;
        }
      }
    }

    // 並べ替え・回数上限・得点
    els.sort(function (a, b) { return a.i0 - b.i0 || (a.type === 'choreo' ? 1 : -1); });
    // v3：ジャンプの種類を出現順に [A, Lz, F, Lo, S, T] で繰り返し割り当てる。格下げは回転数だけ 1 つ下げ、種類は維持
    var jn = 0;
    els.forEach(function (e) {
      if (e.type !== 'jump') return;
      var kd = JUMP_ORDER[jn++ % JUMP_ORDER.length]; // 出現順の割り当ては各ジャンプ要素の 1 つ目だけが消費する
      e.kind = kd; e.kindName = JUMP_KIND[kd].name;
      // v12：種類が決まった時点で回転数の上限を適用（アクセルは 3 まで）。格下げ・転倒の扱いは上限後の回転数で従来どおり
      //   （3A の格下げ = 2A、急カーブ転倒は rot ≥ 3 なので 3A でも転倒）。コンビの先頭がアクセルでも同じ
      var cap = P.ROT_MAX[kd];
      if (cap && e.rot > cap) {
        var cut = e.rot - cap;
        e.rot = cap; e.rotDone -= cut;
        e.parts[0].rot = cap; e.parts[0].rotDone = e.rotDone;
      }
      // v5：コンビネーションは各ジャンプの名前を「＋」で連結、基礎点は合計
      e.parts.forEach(function (pt, pi) {
        if (pi === 0) pt.kind = kd;
        pt.name = jumpName(pt.rotDone, pt.kind); pt.attempt = jumpName(pt.rot, pt.kind);
        pt.base = BASE.jump[pt.kind][pt.rotDone]; pt.revs = jumpRevs(pt.rotDone, pt.kind);
      });
      var p0 = e.parts[0];
      e.name = e.parts.map(function (pt) { return pt.name; }).join('＋');
      e.attempt = e.parts.map(function (pt) { return pt.attempt; }).join('＋');
      e.base = Math.round(e.parts.reduce(function (s, pt) { return s + pt.base; }, 0) * 100) / 100;
      e.revs = p0.revs;
      if (e.status === 'fall') e.note = '急カーブ直後の' + p0.attempt + '：転倒';
      else if (e.status === 'downgrade') e.note = '急カーブ直後：' + p0.attempt + '→' + p0.name + 'に格下げ';
    });
    // v8：スピンの種類を出現順に割り当て（種類名で従来の「スピン」表記を置き換え）。基礎点は 3 種とも一律
    var sn = 0;
    els.forEach(function (e) {
      if (e.type !== 'spin') return;
      e.spinOrder = sn; e.spinKind = spinKindOf(sn++); e.name = SPIN_KIND[e.spinKind].name; e.kindName = e.name;
    });
    var count = { jump: 0, spin: 0, step: 0, choreo: 0 }, total = 0;
    els.forEach(function (e) {
      if (!e.status) e.status = 'ok';
      if (!e.note) e.note = '';
      count[e.type]++;
      if (count[e.type] > P.CAP[e.type]) { e.status = 'over'; e.note = '回数上限超過'; }
    });
    // v6：後半ボーナス。離氷位置 = 1 つ目のジャンプの踏切（助走直線の終点）。上限超過は要素に数えない（転倒は数える）
    var half = length * P.BONUS.HALF;
    var late = els.filter(function (e) { return e.type === 'jump' && e.status !== 'over' && e.parts[0].i1 * S > half + 1e-9; });
    late.slice(-P.BONUS.LAST).forEach(function (e) { e.bonus = true; });
    els.forEach(function (e) {
      e.takeoffAt = e.type === 'jump' ? e.parts[0].i1 * S : null;
      if (!e.bonus) e.bonus = false;
      var bv = (e.status === 'fall' || e.status === 'over') ? 0 : e.base; // 転倒・上限超過は基礎点 0（v1 からのルール）
      e.baseValue = round2(e.bonus ? bv * P.BONUS.RATE : bv);
      e.goe = goeOf(e);
      e.points = round2(e.baseValue + e.goe);
      total += e.points;
    });
    res.elements = els;
    res.total = Math.round(total * 100) / 100;
    return res;
  }

  // ---------- 演技プログラム（タイムライン） ----------
  var T = { START: 2.0, END: 3.6, SPIN: 3.4, SPIN_LONG: 4.4, SPIN_LONG_LEN: 8, FALL: 1.4, AIR_LEN: 3.0, LOW_LEAD: 1.2, LOW_TAIL: 0.5, END_HOLD: 1.0 };
  // v3：滑走区間の「動き方」（距離 m）。land = 着氷ポーズで後ろ向きに滑る、back = スピン後の後ろ向き滑走、
  // turnF = 後ろ→前のターン、turnB = 前→後ろのターン（アクセル以外の踏切前）、backRun = 後ろ向きのまま踏切へ、axelRun = アクセルの前向き踏切
  // v5：コンビネーションのつなぎ。LINK_MIN = 着氷から次の踏切までの最短距離 [m]、LINK_SPEED = つなぎの目標速度 [m/s]、
  // ABSORB = 着氷の衝撃を膝で吸収する時間 [s]（この後すぐ次の踏切の準備へ移る。通常の着氷ポーズ約 1 秒は取らない）
  var COMBO_T = { LINK_MIN: 1.0, LINK_SPEED: 6.4, ABSORB: 0.16 };
  var LOCO = { LAND: 6.0, EXIT: 1.2, TURN: 2.6, TURN_B: 4.0, BACK_RUN: 3.0, AXEL_RUN: 1.8, BLEND: 0.7, PRE: 0.38, LAND_HIP: 1.2 };
  // v3：カーブのクロスオーバー。前後 WIN m の平均曲率 |k| ≥ K（半径 ≈11m 未満）が MIN m 以上続く通常滑走区間で、LEN m 周期
  var CROSS = { K: 0.09, WIN: 2.0, MIN: 3.0, LEN: 3.0, RAMP: 1.0 };
  // ---------- 通常滑走のストローク（v2）：距離基準で「片脚で蹴る → 片脚で長く滑る → 回収・切り替え」 ----------
  // d = 軌跡上の距離 [m]（st.idx × STEP）。1 ストローク = STROKE.LEN m、ストロークごとに支持脚（滑る脚）が左右交互に入れ替わる。
  // u ∈ [0,1) をストローク内の位置として  push（蹴り出し）[0, PUSH) → glide（片脚滑走）[PUSH, REC) → recover（回収）[REC, 1)。
  var STROKE = { LEN: 5.0, PUSH: 0.14, REC: 0.80, SURGE: 0.04 };
  function smooth01(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  function strokeAt(d) {
    var q = Math.max(0, d) / STROKE.LEN, k = Math.floor(q), u = q - k;
    var phase = u < STROKE.PUSH ? 'push' : u < STROKE.REC ? 'glide' : 'recover';
    // 速度のゆらぎ係数：蹴り出しでわずかに増速 → 滑走中になめらかに減衰（平均 ≈1、±数%）
    var g = u < STROKE.PUSH ? u / STROKE.PUSH : Math.exp(-(u - STROKE.PUSH) / 0.3);
    return { k: k, u: u, side: k % 2 === 0 ? 'L' : 'R', phase: phase, surge: 1 + STROKE.SURGE * (g - 0.35) };
  }
  // ストロークの脚ポーズ（ラジアン。hip 正 = 脚が後方、knee 正 = 膝を曲げる、spread 正 = 外へ開く）。
  // 支持脚 S と フリーレッグ F の値はストローク境界で役割を入れ替えても連続になるように組んである。
  function strokePose(d) {
    var s = strokeAt(d), u = s.u, PU = STROKE.PUSH, RE = STROKE.REC;
    var Fh, Fk, Fs, Sk, w;
    // 境界の連続性：F の終値（hip -0.25, knee 0.5, spread 0）= 次の S の初期値、S の終値（hip -0.2, knee 0.4）= 次の F の初期値
    // 滑走中のフリーレッグは「後方＋やや外」に保つ（後方トラッキングカメラからも脚が伸びているのが見えるように）
    if (u < PU) { var e = smooth01(u / PU); Fh = -0.2 + (0.82 + 0.2) * e; Fk = 0.4 + (0.06 - 0.4) * e; Fs = 0.32 * e; Sk = 0.5; w = e; }
    else if (u < RE) { var gl = (u - PU) / (RE - PU); Fh = 0.82 - 0.07 * gl; Fk = 0.06; Fs = 0.32 - 0.1 * smooth01(gl); Sk = 0.5 - 0.25 * smooth01(gl); w = 1; }
    else { var rl = (u - RE) / (1 - RE), r = smooth01(rl); Fh = 0.75 + (-0.25 - 0.75) * r; Fk = 0.06 + (0.5 - 0.06) * r + 0.3 * Math.sin(Math.PI * rl); Fs = 0.22 * (1 - r); Sk = 0.25 + 0.15 * r; w = 1 - r; }
    var Sh = -0.5 * Sk; // 支持脚：膝の曲げの半分だけ股関節を前に曲げ、足を腰の真下に保つ
    var sg = s.side === 'L' ? 1 : -1;
    var p = {};
    p.hipL = s.side === 'L' ? Sh : Fh; p.hipR = s.side === 'L' ? Fh : Sh;
    p.kneeL = s.side === 'L' ? Sk : Fk; p.kneeR = s.side === 'L' ? Fk : Sk;
    p.spreadL = s.side === 'L' ? 0 : Fs; p.spreadR = s.side === 'L' ? Fs : 0;
    // 膝の曲げ分だけ腰を下げる（applyPose の簡易しゃがみ量との差を crouch で補う）→ 蹴り出しで沈み、滑走で伸び上がる上下動
    var want = 0.88 * (1 - Math.cos(Sk * 0.5)), have = 0.44 * (1 - Math.cos(Math.max(p.kneeL, p.kneeR) * 0.5));
    p.crouch = Math.max(0, want - have);
    p.shift = -sg * 0.055 * w; // 重心を支持脚の上へ（体全体を横へ少し寄せる）
    p.roll = -sg * 0.06 * w;   // 上体を支持脚側へわずかに傾ける
    p.armLx = -0.1 + 0.15 * sg * w; p.armRx = -0.1 - 0.15 * sg * w;
    p.side = s.side; p.phase = s.phase; p.u = u; p.k = s.k;
    p.free = s.side === 'L' ? 'R' : 'L'; p.freeHip = Fh; p.freeKnee = Fk;
    return p;
  }

  // ---------- v3：クロスオーバー（カーブ）の脚ポーズ ----------
  // O = 外側の脚、I = 内側の脚。値は [u, Oh, Ok, Os, Ih, Ik, Is]（hip 正=後方、knee 正=曲げ、spread 正=その脚の外側へ／負=体の内側へ）。
  // 0→0.28 外脚で蹴る → 0.42〜0.55 外脚が内脚の前を交差して運ばれる → 0.65 交差したまま着氷（体重が外脚へ）
  // → 0.85 内脚が下をくぐって外側へ蹴る（クロスアンダー）→ 0.93 内脚を戻す → 1.0 = 0.0（次の周期）
  var CROSS_KEYS = [
    [0.00, 0.10, 0.40, 0.00, -0.22, 0.45, 0.00],
    [0.28, 0.30, 0.05, 0.30, -0.37, 0.75, 0.02],
    [0.42, -0.30, 0.85, 0.05, -0.30, 0.60, 0.02],
    [0.55, -0.50, 0.60, -0.34, -0.25, 0.50, 0.00],
    [0.65, -0.25, 0.50, -0.26, 0.10, 0.55, -0.08],
    [0.85, -0.30, 0.65, -0.22, 0.30, 0.05, -0.30],
    [0.93, -0.15, 0.50, -0.10, 0.05, 0.75, -0.05],
    [1.00, 0.10, 0.40, 0.00, -0.22, 0.45, 0.00]
  ];
  // dir = +1：右へ曲がる（内側＝右脚、外側＝左脚）／ -1：左へ曲がる
  function crossPose(u, dir) {
    u = u - Math.floor(u);
    var j = 0; while (j < CROSS_KEYS.length - 2 && u >= CROSS_KEYS[j + 1][0]) j++;
    var a = CROSS_KEYS[j], b = CROSS_KEYS[j + 1], f = smooth01((u - a[0]) / (b[0] - a[0])), v = [];
    for (var q = 1; q < 7; q++) v[q] = a[q] + (b[q] - a[q]) * f;
    var O = dir > 0 ? 'L' : 'R', I = dir > 0 ? 'R' : 'L', p = basePose();
    setLeg(p, O, v[1], v[2], v[3]); setLeg(p, I, v[4], v[5], v[6]);
    // 肩はサークルに沿わせる：内側の腕を後ろ・外側の腕を前、上体は内側へ少しひねる
    p.armLz = p.armRz = 1.2; p.elL = p.elR = 0.2;
    p['arm' + I + 'x'] = 0.35; p['arm' + O + 'x'] = -0.35;
    p.twist = 0.18 * (dir > 0 ? -1 : 1); p.lean = 0.24; p.headUp = 0.1;
    p.cross = u; p.outside = O;
    return p;
  }

  // ---------- v3：姿勢パラメータと脚の順運動学（画面の applyPose と同じ骨格・同じ回転順） ----------
  var POSE_KEYS = ['hipL', 'hipR', 'kneeL', 'kneeR', 'armLz', 'armRz', 'armLx', 'armRx', 'elL', 'elR', 'lean', 'twist', 'crouch', 'spreadL', 'spreadR', 'headUp', 'shift', 'roll', 'drop', 'armLy', 'armRy']; // v8：armLy/armRy（肩のひねり、既定 0）を追加
  var LEG = { HIP: 0.92, TH: 0.44, SH: 0.51, X: 0.09, SC: 1.3, FOOT0: -0.03 }; // 体のスケール 1.3 倍前の寸法。直立時の足（ブレード中心）の高さ = FOOT0
  function basePose() { var p = {}; for (var i = 0; i < POSE_KEYS.length; i++) p[POSE_KEYS[i]] = 0; return p; }
  function setLeg(p, side, h, k, s) { p['hip' + side] = h; p['knee' + side] = k; p['spread' + side] = s; }
  function mixPose(a, b, w) {
    var o = {}, k;
    for (k in (w < 0.5 ? a : b)) o[k] = (w < 0.5 ? a : b)[k];
    for (var i = 0; i < POSE_KEYS.length; i++) { k = POSE_KEYS[i]; o[k] = a[k] + (b[k] - a[k]) * w; }
    o.toePick = (a.toePick || 0) + ((b.toePick || 0) - (a.toePick || 0)) * w;
    o.armPull = (a.armPull || 0) + ((b.armPull || 0) - (a.armPull || 0)) * w;
    return o;
  }
  // 腰（股関節）基準の足の位置（体スケール前）。three.js の Euler XYZ（hip.rotation.set(hip, 0, ±spread)、knee.rotation.x）と同じ計算
  function footLocal(p, side) {
    var h = p['hip' + side], k = p['knee' + side], s = p['spread' + side];
    var vy = -(LEG.TH + LEG.SH * Math.cos(k)), vz = -LEG.SH * Math.sin(k);
    var xr = -vy * Math.sin(s), yr = vy * Math.cos(s);
    return { x: (side === 'L' ? 1 : -1) * (LEG.X + xr), y: yr * Math.cos(h) - vz * Math.sin(h), z: yr * Math.sin(h) + vz * Math.cos(h) };
  }
  // v8：手の位置（胴体基準・体スケール前、x = 体の左方向、y = 腰からの高さ、z = 前方）。画面の腕と同じ Euler XYZ（sh.rotation.set(armX, ±armY, ±armZ)、el.rotation.x = −el）
  function handLocal(p, side) {
    var sg = side === 'L' ? 1 : -1, ax = p['arm' + side + 'x'], ay = sg * (p['arm' + side + 'y'] || 0), az = sg * p['arm' + side + 'z'], el = p['el' + side];
    function rot(v) { // Rx(ax)·Ry(ay)·Rz(az)·v
      var x = v[0] * Math.cos(az) - v[1] * Math.sin(az), y = v[0] * Math.sin(az) + v[1] * Math.cos(az), z = v[2];
      var x2 = x * Math.cos(ay) + z * Math.sin(ay), z2 = -x * Math.sin(ay) + z * Math.cos(ay);
      return [x2, y * Math.cos(ax) - z2 * Math.sin(ax), y * Math.sin(ax) + z2 * Math.cos(ax)];
    }
    var e = rot([0, -0.3, 0]), f = rot([0, -0.29 * Math.cos(-el), -0.29 * Math.sin(-el)]);
    return { x: sg * 0.2 + e[0] + f[0], y: 0.47 + e[1] + f[1], z: e[2] + f[2], elbow: { x: sg * 0.2 + e[0], y: 0.47 + e[1], z: e[2] } };
  }
  // 足の位置 [m]：x = 体の左方向、h = 氷面からの高さ（ブレードが氷に乗っていると 0）、z = 体の前方向（負 = 後方）
  function footPos(p, side) {
    var f = footLocal(p, side);
    return { x: (p.shift || 0) + LEG.SC * f.x, h: LEG.SC * (LEG.HIP - p.drop + f.y - LEG.FOOT0), z: LEG.SC * f.z };
  }
  // 氷上の姿勢：低い方の足がちょうど氷に乗るように腰の高さ（drop）を決める
  function ground(p) {
    var yl = footLocal(p, 'L').y, yr = footLocal(p, 'R').y;
    p.drop = LEG.HIP - LEG.FOOT0 + Math.min(yl, yr);
    p.support = p.support || (yl < yr - 0.01 ? 'L' : yr < yl - 0.01 ? 'R' : (p.support || null));
    return p;
  }
  function airDrop(p) { p.drop = 0.44 * (1 - Math.cos(Math.max(p.kneeL, p.kneeR) * 0.5)) + p.crouch; return p; }

  function airTime(rev) { return 0.62 + 0.2 * rev; }
  function airHeight(rot) { return 0.7 + 0.15 * rot; } // 演出上の滞空高さ（スタイライズ）
  var TAU = 2 * Math.PI;
  function isBack(f) { return Math.cos(f) < 0; }

  // カーブ区間（クロスオーバー）の距離マップ：w = 重み 0..1（端 RAMP m でなめらかに出入り）、dir、d0 = 区間の開始距離（周期の原点）
  function crossMap(an, region) {
    var n = an.n, S = P.STEP, W = Math.round(CROSS.WIN / S), k = an.k;
    var w = new Float32Array(n), dir = new Int8Array(n), d0 = new Float32Array(n), km = new Float32Array(n);
    for (var i = 0; i < n; i++) { var s = 0, c = 0; for (var j = i - W; j <= i + W; j++) if (j >= 0 && j < n) { s += k[j]; c++; } km[i] = s / c; }
    var on = function (i) { return Math.abs(km[i]) >= CROSS.K && (i >= n - 1 || region[i] === -1); };
    i = 0;
    while (i < n) {
      if (!on(i)) { i++; continue; }
      var a = i, sum = 0; while (i < n && on(i) && (i === a || Math.sign(km[i]) === Math.sign(km[a]))) { sum += km[i]; i++; }
      var b = i - 1;
      if ((b - a) * S < CROSS.MIN) continue;
      for (j = a; j <= b; j++) { w[j] = Math.min(1, (j - a) * S / CROSS.RAMP, (b - j) * S / CROSS.RAMP); dir[j] = sum > 0 ? 1 : -1; d0[j] = a * S; }
    }
    return { w: w, dir: dir, d0: d0, km: km };
  }

  // 1 つの滑走ピースの「動き方」の段取り（距離区間の列）と体の向き（進行方向からの回転角 f、0 = 前向き、π = 後ろ向き）
  var LOCO_MIN = { land: 2.5, back: 0.6, turnF: 1.6, turnB: 2.5, backRun: 1.5, axelRun: 1.0 }, LOCO_ORDER = ['turnF', 'back', 'axelRun', 'backRun', 'turnB', 'land'];
  function makePlan(pc, prev, jumpKind, isLast, keepBack) {
    var S = P.STEP, dA = pc.i0 * S, dB = pc.i1 * S, Lp = Math.max(0, dB - dA);
    var fIn = prev && prev.fEnd != null ? prev.fEnd : 0, back0 = isBack(fIn);
    var landing = !!(prev && prev.kind === 'air' && !prev.fall);
    // v5：keepBack の滑走で着氷ポーズが LAND m に満たないまま次の助走に入るときは、残りを助走の頭で続ける（landT0 を引き継ぎポーズを連続に）
    var prevLandLen = prev && prev.kind === 'move' && prev.keepBack && prev.landing ? (prev.i1 - prev.i0) * S : 0;
    var landCont = prevLandLen > 0 && prevLandLen < LOCO.LAND - 0.05;
    // keepBack（v5）：コンビの最後の着氷のすぐ後に後ろ向き踏切のジャンプが続くとき、前向きへのターンを入れず後ろ向きのまま流す
    var jk = pc.sub === 'run' ? JUMP_KIND[jumpKind] : null, back1 = jk ? !jk.fwd : !!keepBack;
    var segs = [];
    var tailBack = isLast && back0 && !jk && pc.sub !== 'step' && Lp < LOCO.LAND + LOCO.TURN + 2; // 終点の直前で着氷（残りが短い）→ 終点まで着氷ポーズ（または後ろ向き滑走）のまま
    if (back0 && !tailBack) segs.push({ type: landing || landCont ? 'land' : 'back', len: landing ? LOCO.LAND : landCont ? LOCO.LAND - prevLandLen : LOCO.EXIT });
    if (back0 && !back1 && !isLast) segs.push({ type: 'turnF', len: LOCO.TURN }); // 終点まで後ろ向きのままなら向き直らない（終点で着氷ポーズ保持）
    segs.push({ type: tailBack ? (landing ? 'land' : 'backGlide') : pc.sub === 'step' ? 'step' : (back0 && back1 ? 'backGlide' : 'stroke'), len: 0, flex: true });
    if (jk && back1) { if (!back0) segs.push({ type: 'turnB', len: LOCO.TURN_B }); segs.push({ type: 'backRun', len: LOCO.BACK_RUN }); }
    if (jk && !back1) segs.push({ type: 'axelRun', len: LOCO.AXEL_RUN });
    // 長さが足りないとき：ターン・助走の順に最小長まで縮め、着氷ポーズは最後に縮める。それでも足りなければ最小長を比例縮小
    var fixed = 0; segs.forEach(function (s) { fixed += s.len; });
    var excess = fixed - Lp, sc = 1;
    LOCO_ORDER.forEach(function (ty) { segs.forEach(function (s) { if (excess > 0 && !s.flex && s.type === ty) { var cut = Math.max(0, Math.min(excess, s.len - LOCO_MIN[ty])); s.len -= cut; excess -= cut; } }); });
    if (excess > 0) { var mn = 0; segs.forEach(function (s) { if (!s.flex) mn += s.len; }); sc = Math.min(1, Lp / mn); }
    fixed = 0; segs.forEach(function (s) { fixed += s.len; });
    var flex = Math.max(0, Lp - fixed * sc);
    var d = dA, f = fIn, out = [];
    segs.forEach(function (s) {
      var len = s.flex ? flex : s.len * sc;
      if (len <= 1e-6 && s.type !== 'turnF' && s.type !== 'turnB') return;
      var o = { type: s.type, d0: d, d1: d + len, f0: f, f1: f };
      if (s.type === 'turnF' || s.type === 'turnB') o.f1 = f + Math.PI; // ターンは常に同じ回転方向（反時計回り）で半回転
      d += len; f = o.f1; out.push(o);
    });
    if (out.length) out[out.length - 1].d1 = dB;
    pc.plan = out; pc.fIn = fIn; pc.fEnd = f; pc.landing = landing || landCont; pc.jump = jumpKind || null;
    pc.landT0 = landCont ? prev.landT0 : pc.t0; pc.keepBack = !!keepBack;
    return pc;
  }

  // スピンの回転速度の形（us = スピン内の進行 0..1、kind = camel / sit / upright）。
  // 入り → 開いた姿勢（w1）→ 種類ごとの姿勢を取ると加速（w2：キャメル < シット < アップライト）→ 終わりで減速して後ろ向きに流れ出る
  function spinShape(us, kind) {
    var K = SPIN_KIND[kind] || SPIN_KIND.upright, w1 = 1, w2 = K.w2;
    if (us < 0.15) return w1 * smooth01(us / 0.15);
    if (us < K.pos0) return w1;
    if (us < K.pos0 + K.posD) return w1 + (w2 - w1) * smooth01((us - K.pos0) / K.posD);
    if (us < 0.86) return w2;
    return w2 * (1 - smooth01((us - 0.86) / 0.10));
  }
  // v8：スピン姿勢の重み（0 = 開いた姿勢、1 = 種類ごとの姿勢）。キャメル・シットは流れ出しの前に体を起こす
  function spinPosW(us, kind) {
    var K = SPIN_KIND[kind] || SPIN_KIND.upright, w = smooth01((us - K.pos0) / K.posD);
    if (kind !== 'upright') w *= 1 - smooth01((us - 0.79) / 0.08);
    return w;
  }

  function buildProgram(an) {
    var pts = an.pts, n = pts.length, S = P.STEP, kS = an.kS;
    var region = new Array(Math.max(0, n - 1)).fill(-1);
    an.elements.forEach(function (e, ei) { if (e.type !== 'choreo') for (var s = e.i0; s < e.i1; s++) region[s] = ei; });
    var pieces = [], t = 0, v = 1.6, telops = [], done = new Array(an.elements.length);
    pieces.push({ kind: 'start', t0: 0, t1: T.START, fEnd: 0 }); t = T.START;
    var cross = crossMap(an, region);

    function move(s0, s1, sub, ei, jumpKind, keepBack) {
      var prev = pieces[pieces.length - 1], landing = prev.kind === 'air' && !prev.fall;
      var times = [t], vs = [];
      for (var q = s0; q < s1; q++) {
        var kk = Math.abs(kS[q]), target, rate;
        if (sub === 'link') { target = COMBO_T.LINK_SPEED; rate = 0.1; } // v5：コンビのつなぎは着氷の勢いのまま次の踏切へ
        else if (landing && (q - s0) * S < LOCO.LAND) { target = 4.4; rate = 0.15; } // 着氷後：ランディングエッジで流れる（約 1 秒）
        else if (sub === 'run') { target = 8.6; rate = 0.1; }
        else if (sub === 'step') { target = 3.0; rate = 0.25; }
        else { target = Math.max(3.2, Math.min(7.0, 7.0 / (1 + 2.2 * kk))); rate = 0.12; }
        v += (target - v) * rate;
        // v2：通常滑走・助走はストロークに合わせて蹴り出しでわずかに増速（基調の速度カーブ v はそのまま、±数% の上乗せのみ）
        var vv = sub === 'step' ? v : v * strokeAt((q + 0.5) * S).surge;
        t += S / vv; times.push(t); vs.push(vv);
      }
      var pc = { kind: 'move', sub: sub, el: ei, i0: s0, i1: s1, times: times, vs: vs, t0: times[0], t1: t };
      if (sub === 'link') { // v5：コンビのつなぎ。後ろ向きのまま（着氷した右足のバックアウト）1 区間で次の踏切へ
        var fl = prev.fEnd || 0;
        pc.plan = [{ type: 'comboLink', d0: s0 * S, d1: s1 * S, f0: fl, f1: fl }]; pc.fIn = fl; pc.fEnd = fl; pc.landing = true; pc.jump = jumpKind;
      } else makePlan(pc, prev, jumpKind, s1 >= n - 1, keepBack);
      pieces.push(pc); return pc;
    }

    var s = 0;
    while (s < n - 1) {
      var ei = region[s], e = ei >= 0 ? an.elements[ei] : null;
      if (e && e.type === 'spin') {
        var prevS = pieces[pieces.length - 1], f0s = prevS.fEnd || 0, long = e.len >= T.SPIN_LONG_LEN, dur = long ? T.SPIN_LONG : T.SPIN, skd = e.spinKind || 'upright';
        // 回転量：速度の形を積分し、終わりで後ろ向き（f ≡ π）になるように整数回転＋端数へ合わせる
        var NS = 400, cum = new Float64Array(NS + 1);
        for (var q = 1; q <= NS; q++) cum[q] = cum[q - 1] + (spinShape((q - 0.5) / NS, skd) / NS);
        var delta = ((Math.PI - f0s) % TAU + TAU) % TAU, REV = SPIN_KIND[skd].rate * dur, K = Math.max(1, Math.round((REV * TAU - delta) / TAU)); // v8：目安の回転数に最も近い「後ろ向きで終わる」回転数
        var total = K * TAU + delta, scale = total / cum[NS];
        for (q = 0; q <= NS; q++) cum[q] *= scale;
        pieces.push({ kind: 'spin', el: ei, a: e.i0, b: e.i1, cx: e.cx, cy: e.cy, t0: t, t1: t + dur, long: long, spinKind: skd, f0: f0s, fEnd: f0s + total, cum: cum, scale: scale, revs: total / TAU });
        telops.push({ t0: t, t1: t + dur, el: ei, text: e.name, sub: subText(e), goe: goeText(e) });
        t += dur; done[ei] = t; v = 2.6; s = e.i1; continue;
      }
      if (e && e.type === 'jump') {
        var p0 = e.parts[0], airN = Math.max(2, Math.round(Math.min(T.AIR_LEN, 0.4 * p0.len) / S)), kTo = p0.i1 - airN;
        var run = move(e.i0, kTo, 'run', ei, e.kind);
        var revs = jumpRevs(e.status === 'fall' ? e.rot : e.rotDone, e.kind);
        var animRot = e.status === 'fall' ? revs - 0.5 : revs; // 転倒：半回転足りずに降りる
        var at = airTime(revs);
        var air = { kind: 'air', el: ei, i0: kTo, i1: p0.i1, rot: animRot, revs: revs, jump: e.kind, height: airHeight(e.rot), fall: e.status === 'fall', t0: t, t1: t + at, f0: run.fEnd, part: 0 };
        air.fEnd = air.f0 + animRot * TAU;
        pieces.push(air); t += at;
        var airs = [air];
        // v5：コンビネーションの 2 つ目以降。着氷 → つなぎ（着氷を短く切り上げ、そのまま次の踏切の準備）→ ダブルの T/Lo。
        // 2 つ目以降の空中区間は次の直線の頭に置き（着氷した足からすぐ跳ぶ）、直線の残りは次のつなぎ／最後の着氷後の滑走になる
        for (var pi = 1; pi < e.parts.length; pi++) {
          var pt = e.parts[pi], prevAir = airs[airs.length - 1];
          var a0i = Math.max(pt.i0, prevAir.i1 + Math.round(COMBO_T.LINK_MIN / S));
          var revs2 = jumpRevs(pt.rotDone, pt.kind), at2 = airTime(revs2);
          // 空中の水平距離は滑走速度なり（LINK_SPEED × 滞空時間）。直線が短ければ直線の終わりまで
          var airN2 = Math.max(2, Math.round(COMBO_T.LINK_SPEED * at2 / S)), a1i = Math.min(pt.i1, a0i + airN2);
          var link = move(prevAir.i1, a0i, 'link', ei, pt.kind);
          var air2 = { kind: 'air', el: ei, i0: a0i, i1: a1i, rot: revs2, revs: revs2, jump: pt.kind, height: airHeight(pt.rotDone), fall: false, t0: t, t1: t + at2, f0: link.fEnd, part: pi, cont: true };
          air2.fEnd = air2.f0 + revs2 * TAU;
          pieces.push(air2); t += at2; airs.push(air2);
        }
        var lastAir = airs[airs.length - 1];
        if (airs.length > 1) {
          air.combo = { n: airs.length, i1: lastAir.i1, t1: lastAir.t1 };
          for (var rq = lastAir.i1; rq < e.i1; rq++) region[rq] = -1; // 最後の直線の残り → 通常滑走（着氷ポーズで流れる）
        }
        var tEnd = t;
        s = lastAir.i1;
        if (air.fall) {
          var sEnd = s; while (sEnd < n - 1 && sEnd - s < Math.round(1.2 / S) && region[sEnd] === -1) sEnd++; // 転倒後の滑り（後続要素には食い込まない）
          pieces.push({ kind: 'fall', el: ei, i: s, i1: sEnd, t0: t, t1: t + T.FALL, f0: air.fEnd, fEnd: Math.round(air.fEnd / TAU) * TAU }); t += T.FALL; v = 1.4; tEnd = t; s = sEnd;
        }
        else v = 6.2;
        telops.push({ t0: Math.max(run.t0, air.t0 - 1.1), t1: tEnd + 1.0, el: ei, text: e.attempt, sub: '', resultAt: lastAir.t1, resultSub: subText(e), goe: goeText(e), combo: airs.length > 1 });
        done[ei] = air.fall ? tEnd : lastAir.t1;
        continue;
      }
      var s1 = s; while (s1 < n - 1 && region[s1] === ei) s1++;
      // v5：コンビの最後の着氷 → 短い滑走 → 後ろ向き踏切のジャンプ、のときは後ろ向きのまま（着氷ポーズを前向きターンで削らない）
      var pv = pieces[pieces.length - 1], nx = s1 < n - 1 && region[s1] >= 0 ? an.elements[region[s1]] : null;
      var keepBack = !e && pv.kind === 'air' && pv.cont && nx && nx.type === 'jump' && !JUMP_KIND[nx.kind].fwd && (s1 - s) * S < LOCO.LAND + LOCO.TURN + LOCO.TURN_B;
      var pc = move(s, s1, e ? 'step' : 'glide', ei, null, keepBack);
      if (e) { telops.push({ t0: pc.t0, t1: pc.t1, el: ei, text: e.name, sub: subText(e), goe: goeText(e) }); done[ei] = pc.t1; }
      s = s1;
    }
    var lastP = pieces[pieces.length - 1], lastSeg = lastP.plan && lastP.plan[lastP.plan.length - 1];
    var hold = (lastSeg && lastSeg.type === 'land') || (lastP.kind === 'air' && !lastP.fall) ? T.END_HOLD : 0; // 着氷直後に終点 → 着氷ポーズを少し保ってから決めポーズ
    var endPiece = { kind: 'end', i: n - 1, t0: t, t1: t + T.END + hold, f0: lastP.fEnd || 0, hold: hold, landT0: lastP.kind === 'move' && lastP.landing ? lastP.t0 : t };
    pieces.push(endPiece);
    var prog = { an: an, pieces: pieces, telops: telops, duration: endPiece.t1, endT: endPiece.t0, done: done, cross: cross };
    // コレオ：交差点を通過する時刻
    an.elements.forEach(function (e, ei) {
      if (e.type !== 'choreo') return;
      var tc = timeAtIndex(prog, e.i0);
      done[ei] = tc;
      telops.push({ t0: tc, t1: tc + 2.0, el: ei, text: e.name, sub: subText(e), goe: goeText(e), low: true });
    });
    return prog;
  }
  // v6：テロップに小さく添える GOE と後半ボーナスの注記（上限超過は付けない）
  function goeText(e) { if (e.status === 'over') return ''; return 'GOE ' + (e.goe > 0 ? '+' : e.goe < 0 ? '−' : '±') + Math.abs(e.goe).toFixed(2) + (e.bonus ? ' · 後半×1.1' : ''); }
  function subText(e) {
    if (e.status === 'fall') return '転倒';
    if (e.status === 'downgrade') return '格下げ → ' + e.name;
    if (e.status === 'over') return '回数上限超過';
    return e.baseValue.toFixed(2); // v6：後半ボーナス適用後の基礎点。コレオの「+」接頭辞は廃止
  }
  function findPiece(prog, t) {
    var ps = prog.pieces;
    if (t <= 0) return ps[0];
    for (var i = 0; i < ps.length; i++) if (t < ps[i].t1) return ps[i];
    return ps[ps.length - 1];
  }
  function timeAtIndex(prog, idx) {
    var ps = prog.pieces;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      if (p.kind === 'move' && idx >= p.i0 && idx <= p.i1) return p.times[idx - p.i0];
      if (p.kind === 'air' && idx >= p.i0 && idx <= p.i1) return p.t0 + (p.t1 - p.t0) * (idx - p.i0) / (p.i1 - p.i0);
      if (p.kind === 'fall' && idx >= p.i && idx <= p.i1) return p.t0;
      if (p.kind === 'spin' && idx >= p.a && idx <= p.b) return p.t0 + (p.t1 - p.t0) * (idx - p.a) / Math.max(1, p.b - p.a);
    }
    return prog.endT;
  }
  function lerpAng(a, b, f) { return a + wrap(b - a) * f; }
  function headingAt(an, i) { // 点 i での滑らかな進行方位
    var h = an.head, n = an.n;
    if (i <= 0) return h[0];
    if (i >= n - 1) return h[n - 2];
    return lerpAng(h[i - 1], h[i], 0.5);
  }
  function ease(u) { return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; }

  // 時刻 t のスケーター状態。st.spin = 体の向きの進行方向からの回転角（v3：0 = 前向き、π = 後ろ向き。連続値）
  function sampleAt(prog, t) {
    var an = prog.an, pts = an.pts, p = findPiece(prog, t), st = { kind: p.kind, sub: p.sub || null, el: p.el != null ? p.el : -1, h: 0, spin: 0, bank: 0, speed: 0, fall: 0, u: 0, idx: 0 };
    var g = 9.8;
    if (p.kind === 'start') { st.x = pts[0].x; st.y = pts[0].y; st.heading = headingAt(an, 0); st.u = Math.min(1, Math.max(0, t / (p.t1 - p.t0))); st.loco = 'start'; return st; }
    if (p.kind === 'end') {
      var hEnd = headingAt(an, an.n - 1), te = Math.max(0, t - p.t0);
      st.x = pts[an.n - 1].x; st.y = pts[an.n - 1].y; st.heading = hEnd; st.u = Math.min(1, Math.max(0, (t - p.t0) / (p.t1 - p.t0))); st.idx = an.n - 1;
      st.holdLand = p.hold; st.endT = te; st.landT = t - p.landT0;
      var ue = Math.min(1, Math.max(0, (te - p.hold) / (p.t1 - p.t0 - p.hold)));
      st.endU = ue;
      st.spin = p.f0 + ease(Math.min(1, ue * 2.2)) * Math.PI * 0.75; // 決めポーズで観客側へ向き直る
      st.loco = te < p.hold ? 'land' : 'end';
      return st;
    }
    if (p.kind === 'move') {
      var tm = p.times, lo = 0, hi = tm.length - 1;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (tm[mid] <= t) lo = mid; else hi = mid; }
      var f = Math.max(0, Math.min(1, (t - tm[lo]) / Math.max(1e-6, tm[lo + 1] - tm[lo])));
      var i = p.i0 + lo, A = pts[i], B = pts[Math.min(an.n - 1, i + 1)];
      st.x = A.x + (B.x - A.x) * f; st.y = A.y + (B.y - A.y) * f; st.idx = i + f;
      st.heading = lerpAng(headingAt(an, i), headingAt(an, i + 1), f);
      st.speed = p.vs[lo] || 0;
      var kk = an.kS[i] * (1 - f) + an.kS[Math.min(an.n - 1, i + 1)] * f;
      st.k = kk;
      st.bank = Math.max(-0.5, Math.min(0.5, Math.atan(st.speed * st.speed * kk / g)));
      st.u = (t - p.t0) / Math.max(1e-6, p.t1 - p.t0);
      st.dist = st.idx * P.STEP; // ストローク位相の基準距離（v2）
      // v3：動き方の段取り・体の向き・クロスオーバー
      var pl = p.plan, j = 0; while (j < pl.length - 1 && st.dist >= pl[j].d1) j++;
      var sg = pl[j], su = sg.d1 > sg.d0 ? Math.max(0, Math.min(1, (st.dist - sg.d0) / (sg.d1 - sg.d0))) : 1;
      st.loco = sg.type; st.locoU = su; st.segIdx = j; st.plan = pl;
      st.spin = sg.f0 + (sg.f1 - sg.f0) * smooth01(su);
      if (p.landing) st.landT = t - (p.landT0 != null ? p.landT0 : p.t0);
      if (p.sub === 'run' || p.sub === 'link') { st.toTakeoff = p.t1 - t; st.jump = p.jump; }
      if (p.sub === 'link') { st.linkDur = p.t1 - p.t0; st.combo = true; }
      var cm = prog.cross, ia = Math.min(an.n - 1, i), ib = Math.min(an.n - 1, i + 1);
      st.crossW = cm.w[ia] * (1 - f) + cm.w[ib] * f; st.crossDir = cm.dir[ia] || cm.dir[ib]; st.crossD0 = cm.d0[ia] || cm.d0[ib];
      return st;
    }
    if (p.kind === 'air') {
      var u = Math.max(0, Math.min(1, (t - p.t0) / (p.t1 - p.t0)));
      var A2 = pts[p.i0], B2 = pts[p.i1];
      st.x = A2.x + (B2.x - A2.x) * u; st.y = A2.y + (B2.y - A2.y) * u; st.idx = p.i0 + (p.i1 - p.i0) * u;
      st.heading = Math.atan2(B2.y - A2.y, B2.x - A2.x);
      st.h = 4 * p.height * u * (1 - u);
      st.airRot = p.rot * TAU * Math.min(1, Math.max(0, (u - 0.06) / 0.86));
      st.spin = p.f0 + st.airRot;
      st.speed = (p.i1 - p.i0) * P.STEP / (p.t1 - p.t0); st.u = u; st.rot = p.rot; st.revs = p.revs; st.fallJump = p.fall; st.jump = p.jump; st.loco = 'air';
      return st;
    }
    if (p.kind === 'fall') {
      var uf = (t - p.t0) / (p.t1 - p.t0);
      var fi = p.i + (p.i1 - p.i) * (1 - Math.pow(1 - Math.min(1, uf * 2), 2)), i0f = Math.floor(fi), i1f = Math.min(an.n - 1, i0f + 1), ff = fi - i0f;
      st.x = pts[i0f].x + (pts[i1f].x - pts[i0f].x) * ff; st.y = pts[i0f].y + (pts[i1f].y - pts[i0f].y) * ff;
      var hh = headingAt(an, i0f); st.heading = hh; st.idx = fi;
      st.fall = uf < 0.15 ? uf / 0.15 : uf < 0.7 ? 1 : Math.max(0, 1 - (uf - 0.7) / 0.3);
      st.spin = p.f0 + (p.fEnd - p.f0) * ease(Math.max(0, Math.min(1, (uf - 0.62) / 0.38))); // 回り切れずに落ち、起き上がりながら前向きへ向き直る
      st.u = uf; st.loco = 'fall';
      return st;
    }
    if (p.kind === 'spin') {
      var us = (t - p.t0) / (p.t1 - p.t0), Ap = pts[p.a], Bp = pts[p.b], c = { x: p.cx, y: p.cy };
      var h0 = headingAt(an, p.a), h1 = headingAt(an, p.b);
      st.idx = p.a + (p.b - p.a) * us;
      if (us < 0.15) { var f1 = ease(us / 0.15); st.x = Ap.x + (c.x - Ap.x) * f1; st.y = Ap.y + (c.y - Ap.y) * f1; }
      else if (us < 0.88) { st.x = c.x; st.y = c.y; }
      else { var f2 = ease((us - 0.88) / 0.12); st.x = c.x + (Bp.x - c.x) * f2; st.y = c.y + (Bp.y - c.y) * f2; }
      st.heading = lerpAng(h0, h1, Math.min(1, Math.max(0, (us - 0.85) / 0.15)));
      var NS = p.cum.length - 1, qf = Math.max(0, Math.min(1, us)) * NS, q0 = Math.min(NS - 1, Math.floor(qf));
      st.spinAngle = p.cum[q0] + (p.cum[q0 + 1] - p.cum[q0]) * (qf - q0);
      st.spin = p.f0 + st.spinAngle;
      st.spinRate = p.scale * spinShape(Math.max(0, Math.min(1, us)), p.spinKind) / (p.t1 - p.t0); // rad/s
      st.spinLong = p.long; st.spinKind = p.spinKind; st.u = us; st.loco = 'spin';
      return st;
    }
    return st;
  }

  // ---------- v3：姿勢（logic 側の純関数。画面はこの値をそのまま骨格に当てる） ----------
  function poseLand(r, kS) { // 着氷ポーズ：右足バックアウトで片脚支持、左（フリーレッグ）を後方へ高く、腕を横に開く
    var p = basePose();
    setLeg(p, 'R', -0.5 * kS, kS, 0);
    setLeg(p, 'L', 0.6 + (LOCO.LAND_HIP - 0.6) * r, 0.06 + 0.25 * (1 - r), 0.12);
    p.armLz = p.armRz = 1.0 + 0.45 * r; p.armLx = -0.2; p.armRx = 0.15; p.elL = p.elR = 0.1;
    p.lean = 0.22 + 0.1 * (1 - r); p.headUp = 0.15; p.roll = 0.05; p.shift = 0.05;
    p.support = 'R'; p.landPose = r > 0.99;
    return p;
  }
  function poseBackGlide() { // 後ろ向き滑走（スピンの抜け・着氷後に後ろ向きのまま次のジャンプへ）
    var p = basePose();
    setLeg(p, 'R', -0.22, 0.45, 0); setLeg(p, 'L', 0.75, 0.1, 0.1);
    p.armLz = p.armRz = 1.25; p.armLx = -0.1; p.armRx = 0.1; p.elL = p.elR = 0.15; p.lean = 0.2; p.headUp = 0.12; p.roll = 0.04; p.shift = 0.04;
    p.support = 'R';
    return p;
  }
  function poseTurn(sup, u, dirSign) { // ターン（片脚でのスリーターン風）：膝で抜重して回り、腕と肩でチェック
    var p = basePose(), fr = sup === 'L' ? 'R' : 'L', ks = 0.5 - 0.22 * Math.sin(Math.PI * u);
    setLeg(p, sup, -0.5 * ks, ks, 0); setLeg(p, fr, 0.18, 0.6, 0.04);
    p.armLz = p.armRz = 1.0; p.armLx = 0.45 * dirSign * (1 - 2 * u); p.armRx = -p.armLx; p.elL = p.elR = 0.25;
    p.twist = 0.35 * Math.sin(Math.PI * u) * dirSign; p.lean = 0.2; p.headUp = 0.1;
    p.support = sup;
    return p;
  }
  function poseBackRun(kind, c) { // 後ろ向き滑走から踏切。c = 踏切前の準備量（0→1、最後の PRE 秒）
    var K = JUMP_KIND[kind], sup = K.takeoff, fr = sup === 'L' ? 'R' : 'L', p = basePose(), e = smooth01(c);
    var ks = 0.55 + 0.4 * e, hs = -0.45 * ks;
    setLeg(p, sup, hs, ks, 0);
    if (K.toe) {
      // トウつき：フリーレッグを後方（＝進行方向）へ伸ばし、トウが氷に届く角度まで下ろす
      var reach = LEG.TH * Math.cos(hs) + LEG.SH * Math.cos(hs + ks), kf = 0.02;
      var hf = Math.acos(Math.min(1, reach / (LEG.TH + LEG.SH * Math.cos(kf))));
      var tp = smooth01((c - 0.3) / 0.5);
      setLeg(p, fr, 0.55 + (hf - 0.55) * tp, 0.1 - 0.08 * tp, 0.08 * (1 - tp));
      p.toePick = tp;
    } else if (kind === 'Lo') {
      // ループ：両脚をそろえ気味に、フリーレッグを支持脚の前で交差させたまま深く沈んでエッジで跳ぶ
      setLeg(p, fr, -0.35 - 0.5 * e, 0.9 + 0.35 * e, -0.06 - 0.06 * e);
      p.toePick = 0;
    } else {
      // サルコウ：後方に伸ばしたフリーレッグを横から前へ振り上げ、エッジで跳ぶ
      setLeg(p, fr, 0.55 - 1.55 * e, 0.4 + 0.6 * e, 0.08 + 0.27 * e);
      p.toePick = 0;
    }
    p.armLz = p.armRz = 0.9 - 0.4 * e; p.armLx = p.armRx = 0.2 + 0.5 * e; p.elL = p.elR = 0.2;
    p.lean = 0.3 + 0.12 * e; p.headUp = 0.1; p.support = sup;
    return p;
  }
  function poseAxelRun(c) { // アクセル：左足前向きで深く沈み、右脚（フリーレッグ）を前へ蹴り上げ、腕を前上へ振って跳ぶ
    var p = basePose(), kick = smooth01((c - 0.2) / 0.8);
    var ks = c < 0.6 ? 0.6 + 0.4 * smooth01(c / 0.6) : 1.0 - 0.6 * smooth01((c - 0.6) / 0.4);
    setLeg(p, 'L', -0.5 * ks, ks, 0); setLeg(p, 'R', 0.5 - 1.6 * kick, 0.2 + 0.7 * kick, 0.04);
    p.armLz = p.armRz = 0.7 - 0.25 * kick; p.armLx = p.armRx = 0.6 - 1.7 * kick; p.elL = p.elR = 0.25;
    p.lean = 0.3 - 0.2 * kick; p.headUp = 0.1 + 0.15 * kick; p.support = 'L'; p.kick = kick;
    return p;
  }
  // v8：スピン。入り（左足に乗りフリーレッグを後ろから回し込む）→ 開いた姿勢 → 種類ごとの姿勢 → 後ろ向き滑走へ流れ出る
  //   camel：上体を前へ倒して水平、フリーレッグを後方へ水平（T 字）、腕は横へ
  //   sit：軸足を深く曲げて腰を落とし、フリーレッグを前方へ水平、腕は前へ
  //   upright：まっすぐ立ち、フリーレッグを軸足の前で交差、腕を胸の前へ引き寄せる
  function spinOpenPose(en) {
    var p = basePose(), ks = 0.5 + (0.3 - 0.5) * en;
    setLeg(p, 'L', -0.5 * ks, ks, 0);
    setLeg(p, 'R', 0.5 + (-0.45 - 0.5) * en, 0.1 + (0.35 - 0.1) * en, 0.1 + (0.55 - 0.1) * en);
    p.armLz = p.armRz = 1.45; p.armLx = p.armRx = -0.25; p.elL = p.elR = 0;
    p.lean = -0.06 * en; p.headUp = 0.25 * en;
    return p;
  }
  function spinHoldPose(kind) {
    var p = basePose();
    if (kind === 'camel') {
      setLeg(p, 'L', -0.12, 0.22, 0); setLeg(p, 'R', 1.52, 0.04, 0.02);
      p.lean = 1.45; p.headUp = 0.95;
      p.armLz = p.armRz = 1.5; p.armLx = p.armRx = 0.1; p.elL = p.elR = 0.08;
    } else if (kind === 'sit') {
      setLeg(p, 'L', -1.45, 2.1, 0.06); setLeg(p, 'R', -1.5, 0.05, 0.08);
      p.lean = 0.75; p.headUp = 0.35;
      p.armLz = p.armRz = 0.25; p.armLx = p.armRx = -2.15; p.elL = p.elR = 0.15;
    } else {
      setLeg(p, 'L', -0.08, 0.15, 0); setLeg(p, 'R', -0.7, 1.05, -0.3); // 右足を左脚の前へ交差（右足が左足より軸足側・前方、すね下部の高さ）
      p.lean = 0; p.headUp = 0.25;
      // 腕を胸の前へ引き寄せる：肘を横に張り、両手を胸の中央の前で合わせる（肩のひねり armY を使用）
      p.armLz = p.armRz = 0.65; p.armLx = p.armRx = 0.05; p.armLy = p.armRy = -0.95; p.elL = p.elR = 2.1;
    }
    return p;
  }
  function poseSpin(st) {
    var us = st.u, kind = st.spinKind || 'upright', en = smooth01(us / 0.15), w = spinPosW(us, kind), ex = smooth01((us - 0.86) / 0.08);
    var p = mixPose(spinOpenPose(en), spinHoldPose(kind), w);
    p.support = 'L'; p.spinKind = kind; p.spinPos = w; p.armPull = kind === 'upright' ? w : 0;
    if (ex > 0) { var bp = poseBackGlide(), m = mixPose(p, bp, ex); m.spinKind = kind; m.spinPos = w; m.armPull = p.armPull * (1 - ex); m.support = ex >= 0.5 ? 'R' : 'L'; p = m; }
    return ground(p);
  }
  // v5：コンビネーションのつなぎ。着氷（右足バックアウト）の衝撃を膝で短く吸収 → そのまま同じ右足で次の踏切の準備（T：左トウをつく／Lo：エッジで沈む）。
  // c（踏切準備量）はつなぎ全体で 0→1。着氷ポーズ（フリーレッグ高く）は取らない
  function poseComboLink(st) {
    var lt = st.landT || 0, dur = Math.max(1e-3, st.linkDur || 0.3), ab = Math.min(COMBO_T.ABSORB, dur * 0.4);
    var c = Math.max(0, Math.min(1, lt / dur));
    var land = poseLand(smooth01(lt / 0.22) * 0.4, 0.48 + 0.32 * Math.exp(-lt / 0.12)), prep = poseBackRun(st.jump, c);
    var p = mixPose(land, prep, smooth01(lt / ab));
    p.support = 'R'; p.landPose = false; p.comboLink = true;
    return p;
  }
  function poseStroke(st) { // v2 のストローク（直線・ゆるいカーブ）＋ v3 のクロスオーバー（カーブ）
    var run = st.sub === 'run', sp = strokePose(st.dist), p = basePose();
    ['hipL', 'hipR', 'kneeL', 'kneeR', 'spreadL', 'spreadR', 'shift', 'roll', 'armLx', 'armRx'].forEach(function (key) { p[key] = sp[key]; });
    p.armLz = run ? 0.8 : 1.15; p.armRz = run ? 0.8 : 1.15; p.elL = p.elR = 0.25;
    if (run) { p.armLx += 0.15 * (sp.side === 'L' ? 1 : -1); p.armRx -= 0.15 * (sp.side === 'L' ? 1 : -1); }
    p.lean = 0.22 + 0.06 * (sp.phase === 'push' ? 1 : 0) * (1 - Math.abs(sp.u / STROKE.PUSH - 0.5) * 2); p.headUp = 0.1;
    p.support = sp.side; p.stroke = sp;
    var w = st.crossW || 0;
    if (w > 0 && st.crossDir) {
      var cp = crossPose((st.dist - st.crossD0) / CROSS.LEN, st.crossDir);
      var o = mixPose(p, cp, w); o.crossW = w; o.cross = cp.cross; o.outside = cp.outside; o.support = null;
      return o;
    }
    return p;
  }
  function poseStep(t) { // ステップ（v1 のまま：上体のひねり・小刻みな足の入れ替え）
    var p = basePose(), q = t * 11;
    p.twist = Math.sin(q) * 0.55; p.hipL = -0.35 * Math.max(0, Math.sin(q)); p.hipR = -0.35 * Math.max(0, -Math.sin(q));
    p.kneeL = 0.3 + 0.5 * Math.max(0, Math.sin(q)); p.kneeR = 0.3 + 0.5 * Math.max(0, -Math.sin(q));
    p.armLz = 1.2 + Math.sin(q * 0.5) * 0.6; p.armRz = 1.2 - Math.sin(q * 0.5) * 0.6; p.armLx = -0.3; p.armRx = 0.3; p.elL = p.elR = 0.4; p.lean = 0.15;
    return p;
  }
  function segPose(sg, st, t) {
    var u = sg.d1 > sg.d0 ? Math.max(0, Math.min(1, (st.dist - sg.d0) / (sg.d1 - sg.d0))) : 1;
    var c = st.toTakeoff != null ? Math.max(0, Math.min(1, 1 - st.toTakeoff / LOCO.PRE)) : 0;
    switch (sg.type) {
      case 'land': { var T0 = st.landT || 0; return poseLand(smooth01(T0 / 0.22), 0.48 + 0.32 * Math.exp(-T0 / 0.12)); }
      case 'back': case 'backGlide': return poseBackGlide();
      case 'turnF': return poseTurn('R', u, 1);
      case 'turnB': return poseTurn(JUMP_KIND[st.jump].takeoff, u, -1);
      case 'backRun': return poseBackRun(st.jump, c);
      case 'axelRun': return poseAxelRun(c);
      case 'comboLink': return poseComboLink(st);
      case 'step': return poseStep(t);
      default: return poseStroke(st);
    }
  }
  // 時刻 t の姿勢。POSE_KEYS の数値（画面の骨格へそのまま適用）＋判定用のメタ情報
  //   facing = 体の向き（進行方向から、rad）、support = 支持脚、toePick = トウつき量、armPull = スピンの腕の引き寄せ量、landPose = 着氷ポーズ
  function poseAt(prog, t, stIn) {
    var st = stIn || sampleAt(prog, t), k = st.kind, p;
    if (k === 'start') { p = basePose(); p.armLz = 0.5; p.armRz = 0.5; p.kneeL = p.kneeR = 0.15; p.headUp = 0.1; ground(p); }
    else if (k === 'move') {
      var pl = st.plan, j = st.segIdx, sg = pl[j], BL = LOCO.BLEND;
      p = segPose(sg, st, t);
      // 区間の境目は BLEND m かけてなめらかにつなぐ
      if (j > 0 && st.dist - sg.d0 < BL / 2) p = mixPose(segPose(pl[j - 1], st, t), p, smooth01(0.5 + (st.dist - sg.d0) / BL));
      else if (j < pl.length - 1 && sg.d1 - st.dist < BL / 2) p = mixPose(p, segPose(pl[j + 1], st, t), smooth01(0.5 - (sg.d1 - st.dist) / BL));
      p.loco = sg.type;
      ground(p);
    } else if (k === 'air') {
      var u = st.u, tuck = Math.min(1, Math.min(u, 1 - u) * 7), op = smooth01((u - 0.8) / 0.2);
      p = basePose();
      // 回転姿勢：腕を胸に引き寄せ、左脚を右脚の前で交差（バックスピン姿勢）。終盤は着氷に向けて左脚を後ろへ・腕を開く
      setLeg(p, 'L', -0.12 * tuck * (1 - op) + 0.6 * op, 0.15 * (1 - op) + 0.06 * op, -0.1 * tuck * (1 - op) + 0.12 * op);
      setLeg(p, 'R', 0.04, 0.08 + 0.12 * (1 - tuck), -0.1 * tuck * (1 - op));
      // 腕は胸の前にたたむ（上腕を体側に下ろし、前腕を胸の前へ）
      p.armLz = p.armRz = 1.0 - 0.85 * tuck + 0.4 * op; p.armLx = p.armRx = -0.45 * tuck; p.elL = p.elR = 1.95 * tuck;
      p.lean = 0.05; p.headUp = 0.05; p.armPull = tuck;
      airDrop(p);
    } else if (k === 'spin') {
      p = poseSpin(st);
    } else if (k === 'fall') {
      var fl = st.fall; p = basePose();
      p.hipL = -1.1 * fl; p.hipR = -1.0 * fl; p.kneeL = 0.25 * fl; p.kneeR = 0.6 * fl; p.spreadL = p.spreadR = 0.15 * fl; p.armLz = 0.35 + 0.3 * (1 - fl); p.armRz = 0.35 + 0.3 * (1 - fl); p.armLx = 0.7 * fl; p.armRx = 0.7 * fl; p.lean = 0.15 * fl; p.headUp = -0.2 * fl;
      airDrop(p);
    } else { // end
      var ep = basePose(), e2 = Math.min(1, (st.endU || 0) * 3);
      ep.armRz = 0.6 + 2.2 * e2; ep.armLz = 0.6 + 0.7 * e2; ep.armLx = -0.4 * e2; ep.elR = 0.1; ep.hipR = 0.45 * e2; ep.kneeR = 0.05; ep.kneeL = 0.12; ep.headUp = 0.35 * e2; ep.lean = -0.1 * e2; ep.twist = 0.25 * e2;
      if (st.holdLand > 0) {
        var lp = poseLand(1, 0.48), wE = smooth01((st.endT - st.holdLand) / 0.5);
        p = wE <= 0 ? lp : mixPose(lp, ep, wE);
        if (wE <= 0) p.loco = 'land';
      } else p = ep;
      ground(p);
    }
    p.facing = st.spin; p.kind = k; p.loco = p.loco || st.loco;
    if (p.toePick == null) p.toePick = 0;
    if (p.armPull == null) p.armPull = 0;
    return p;
  }
  // 体の向きの、進行方向に対する角度 [deg, 0..360)（0 = 前向き、180 = 後ろ向き）
  function facingDeg(f) { var d = (f * 180 / Math.PI) % 360; return d < 0 ? d + 360 : d; }

  // カメラの種類：wide / track / low / spin / side
  function cameraAt(prog, t) {
    var ps = prog.pieces, p = findPiece(prog, t), idx = ps.indexOf(p);
    if (p.kind === 'start' || p.kind === 'end') return 'wide';
    if (p.kind === 'spin') return 'spin';
    if (p.kind === 'air' || p.kind === 'fall') return 'low';
    if (p.kind === 'move') {
      var next = ps[idx + 1], prevP = ps[idx - 1];
      if (p.sub === 'link') return 'low'; // v5：コンビは着氷 → 次の踏切までローアングルのまま
      if (p.sub === 'run' && next && next.kind === 'air' && t > p.t1 - T.LOW_LEAD) return 'low';
      if (prevP && (prevP.kind === 'air' || prevP.kind === 'fall') && t < p.t0 + T.LOW_TAIL) return 'low';
      if (p.sub === 'step') return 'side';
      return 'track';
    }
    return 'track';
  }
  // 現在の低アングル用ジャンプ（カメラ配置用）
  function jumpShotAt(prog, t) {
    var ps = prog.pieces, best = null;
    for (var i = 0; i < ps.length; i++) {
      var a = ps[i];
      if (a.kind !== 'air' || a.cont) continue; // v5：コンビは先頭のジャンプがまとめて受け持つ（途中でカメラが切り替わらない）
      var tEndA = a.combo ? a.combo.t1 : a.t1;
      if (t >= a.t0 - T.LOW_LEAD - 0.01 && t <= tEndA + T.FALL + T.LOW_TAIL + 0.01) { best = a.combo ? { kind: 'air', i0: a.i0, i1: a.combo.i1, t0: a.t0, t1: a.combo.t1, head: a, combo: a.combo } : a; break; }
    }
    return best;
  }
  // テロップ：最も新しく始まった有効なもの
  function telopAt(prog, t) {
    var best = null, bonus = null;
    prog.telops.forEach(function (w) {
      if (!(t >= w.t0 && t < w.t1)) return;
      if (w.low) { bonus = w; return; }
      if (!best || w.t0 >= best.t0) best = w;
    });
    if (!best && !bonus) return null;
    var out = best ? { text: best.text, sub: best.resultAt != null ? (t >= best.resultAt ? best.resultSub : '') : best.sub, goe: best.resultAt != null ? (t >= best.resultAt ? best.goe : '') : best.goe, el: best.el } : { text: '', sub: '', goe: '', el: -1 };
    if (bonus) out.bonus = { text: bonus.text, sub: bonus.sub, goe: bonus.goe, el: bonus.el };
    return out;
  }
  function scoreAt(prog, t) {
    var s = 0; prog.an.elements.forEach(function (e, ei) { if (prog.done[ei] != null && t >= prog.done[ei]) s += e.points; });
    return Math.round(s * 100) / 100;
  }

  // ---------- サンプル軌跡（デモ／テスト／スクショ用） ----------
  function line(a, b, out) { var L = dist(a, b), m = Math.max(1, Math.ceil(L / 0.2)); for (var i = 1; i <= m; i++) out.push({ x: a.x + (b.x - a.x) * i / m, y: a.y + (b.y - a.y) * i / m }); }
  function arc(c, r, a0, a1, out) { var L = Math.abs(a1 - a0) * r, m = Math.max(2, Math.ceil(L / 0.2)); for (var i = 1; i <= m; i++) { var a = a0 + (a1 - a0) * i / m; out.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }); } }
  function bez(p0, p1, p2, out) { for (var i = 1; i <= 80; i++) { var u = i / 80, v = 1 - u; out.push({ x: v * v * p0.x + 2 * v * u * p1.x + u * u * p2.x, y: v * v * p0.y + 2 * v * u * p1.y + u * u * p2.y }); } }
  function sampleTrace() {
    var o = [{ x: -10, y: 22 }];
    line({ x: -10, y: 22 }, { x: -10, y: 4 }, o);                    // 18m 直線 → トリプル
    arc({ x: -5, y: 4 }, 5, Math.PI, 1.5 * Math.PI, o);               // 右へ大きく曲がる
    line({ x: -5, y: -1 }, { x: -3, y: -1 }, o);
    arc({ x: -3, y: -2.6 }, 1.6, Math.PI / 2, Math.PI / 2 - 2 * Math.PI, o); // 小ループ → スピン
    line({ x: -3, y: -1 }, { x: -1, y: -1 }, o);
    arc({ x: -1, y: -4 }, 3, Math.PI / 2, 0, o);                      // 上へ
    for (var i = 1; i <= 160; i++) { var d = 16 * i / 160; o.push({ x: 2 + 1.0 * Math.sin(2 * Math.PI * d / 4), y: -4 - d }); } // S字連続 → ステップ
    line({ x: 2, y: -20 }, { x: 3, y: -24 }, o);
    line({ x: 3, y: -24 }, { x: 12, y: -6 }, o);                      // 鋭角ターン直後の長い直線 → 転倒
    var h = Math.atan2(18, 9), h2 = 2.88, c = { x: 12 - 6 * Math.sin(h), y: -6 + 6 * Math.cos(h) };
    arc(c, 6, h - Math.PI / 2, h2 - Math.PI / 2, o);                  // 大きく回り込む
    var e = o[o.length - 1], f = { x: e.x + 20.8 * Math.cos(h2), y: e.y + 20.8 * Math.sin(h2) };
    line(e, f, o);                                                    // 最初の直線と交差 → コレオ、長い直線 → 4回転
    arc({ x: f.x - 2 * Math.sin(h2), y: f.y + 2 * Math.cos(h2) }, 2, h2 - Math.PI / 2, h2, o); // 締めのカール
    return o;
  }

  // ---------- v11 BGM：オリジナルワルツ「氷上のワルツ」（SPEC_v11.md のために書き下ろし、既存曲ではない）を WebAudio で合成 ----------
  // ニ長調 3/4 ♩=150、1 小節 = 3 拍 = 1.2 秒、16 小節 19.2 秒でループ。メロディ・和音は SPEC_v11 の表どおり。
  // 発音イベントは純粋関数 waltzBarEvents（テスト対象）。画面側（game.html の WaltzBGM）が小節単位に先読みして鳴らす。
  // MIDI 番号（C4=60）：C#5=73 D5=74 E5=76 F#5=78 G5=79 A5=81 B5=83 C#6=85 D6=86 E6=88 F#6=90
  // v10 の SWAN_BGM／swanBarEvents／swanMelody（白鳥の湖）は削除。
  var WALTZ_MEL = [
    [[74, 1], [78, 1], [81, 1]], [[86, 2], [81, 1]], [[83, 1], [81, 1], [79, 1]], [[78, 3]],
    [[76, 1], [79, 1], [83, 1]], [[81, 2], [78, 1]], [[79, 1], [76, 1], [73, 1]], [[74, 3]],
    [[81, 1], [86, 1], [90, 1]], [[88, 2], [86, 1]], [[85, 1], [88, 1], [81, 1]], [[83, 3]],
    [[85, 1], [83, 1], [81, 1]], [[83, 1], [79, 1], [76, 1]], [[78, 1], [76, 1], [73, 1]], [[74, 3]]
  ];
  // 和音：根音（低音、D2〜A2）と 2・3 拍目のスタッカート和音（中音域）
  var WCH = {
    D: { name: 'D', bass: 38, tones: [62, 66, 69] },        // D2 ／ D4 F#4 A4
    G: { name: 'G', bass: 43, tones: [62, 67, 71] },        // G2 ／ D4 G4 B4
    Em: { name: 'Em', bass: 40, tones: [64, 67, 71] },      // E2 ／ E4 G4 B4
    A7: { name: 'A7', bass: 45, tones: [61, 64, 67] }       // A2 ／ C#4 E4 G4（根音は低音が担当）
  };
  var WALTZ_BGM = {
    bpm: 150, gain: 0.2, fade: 1.5, beatsPerBar: 3, bars: 16,
    melody: WALTZ_MEL,
    names: ['D', 'D', 'G', 'D', 'Em', 'D', 'A7', 'D', 'D', 'A7', 'A7', 'G', 'A7', 'G', 'A7', 'D'],
    chords: WCH,
    // メロディ＝ピアノ風：triangle＋sine（1 オクターブ上の sine を薄く）、速い立ち上がり・緩やかな減衰、余韻で次の音に重ねてレガート
    mel: { tri: 0.24, sine: 0.075, a: 0.008, sus: 0.45, r: 0.35, lowpass: 3200, vibHz: 5.5, vibCents: 7, vibDelay: 0.45 },
    bass: { type: 'sine', peak: 0.28, a: 0.012, d: 0.9 },
    chord: { type: 'triangle', peak: 0.062, a: 0.006, d: 0.16 },
    hall: { delay: 0.19, fb: 0.25, wet: 0.2 }
  };
  function midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  // 小節 b（0 始まり、16 小節でループ）のメロディ：[{midi, beat(小節内の開始拍), beats(長さ)}]
  function waltzMelody(b) {
    var bar = WALTZ_BGM.melody[((b % 16) + 16) % 16], out = [], pos = 0;
    bar.forEach(function (n) { out.push({ midi: n[0], beat: pos, beats: n[1] }); pos += n[1]; });
    return out;
  }
  // b = 演奏開始からの小節番号、t0 = その小節頭の時刻（秒）
  function waltzBarEvents(b, t0, bpm) {
    var S = WALTZ_BGM, beat = 60 / (bpm || S.bpm), li = ((b % 16) + 16) % 16, ev = [], name = S.names[li], c = S.chords[name];
    function osc(o) { o.src = 'osc'; o.f = midiHz(o.midi); o.bar = b; o.loopBar = li; o.chord = name; o.detune = o.detune || 0; ev.push(o); }
    // メロディ：1 音 = triangle（本体）＋ sine（1 オクターブ上、薄く）。len = 楽譜上の長さ（秒）、r = 余韻（次の音に重なる＝レガート）
    waltzMelody(b).forEach(function (n, i) {
      var t = t0 + n.beat * beat, len = n.beats * beat, M = S.mel, vib = n.beats >= 2 ? { hz: M.vibHz, cents: M.vibCents, delay: M.vibDelay } : null;
      osc({ part: 'mel', layer: 'main', env: 'piano', type: 'triangle', midi: n.midi, t: t, len: len, beat: n.beat, beats: n.beats, note: i, peak: M.tri, a: M.a, sus: M.sus, r: M.r, dur: len + M.r + 0.05, bus: 'mel', vib: vib });
      osc({ part: 'mel', layer: 'over', env: 'piano', type: 'sine', midi: n.midi + 12, t: t, len: len, beat: n.beat, beats: n.beats, note: i, peak: M.sine, a: M.a, sus: M.sus * 0.7, r: M.r, dur: len + M.r + 0.05, bus: 'mel', vib: vib });
    });
    // ワルツの伴奏型「ズン・チャッ・チャッ」：1 拍目に低音（根音）、2・3 拍目に和音のスタッカート
    osc({ part: 'bass', env: 'pluck', type: S.bass.type, midi: c.bass, t: t0, beat: 0, peak: S.bass.peak, a: S.bass.a, d: S.bass.d, dur: S.bass.a + S.bass.d + 0.05, bus: 'out', harm: name });
    [1, 2].forEach(function (k) {
      c.tones.forEach(function (m) {
        osc({ part: 'chord', env: 'pluck', type: S.chord.type, midi: m, t: t0 + k * beat, beat: k, peak: S.chord.peak, a: S.chord.a, d: S.chord.d, dur: S.chord.a + S.chord.d + 0.05, bus: 'out', harm: name });
      });
    });
    return ev;
  }

  var IceLogic = {
    WALTZ_BGM: WALTZ_BGM, waltzMelody: waltzMelody, waltzBarEvents: waltzBarEvents, midiHz: midiHz,
    RINK: RINK, P: P, BASE: BASE, T: T, JUMP_NAME: JUMP_NAME,
    clampToRink: clampToRink, insideRink: insideRink, resample: resample, polyLength: polyLength, segIntersect: segIntersect,
    analyze: analyze, goeDetail: goeDetail, goeText: goeText, buildProgram: buildProgram, sampleAt: sampleAt, cameraAt: cameraAt, telopAt: telopAt, scoreAt: scoreAt,
    jumpShotAt: jumpShotAt, timeAtIndex: timeAtIndex, findPiece: findPiece, headingAt: headingAt,
    STROKE: STROKE, strokeAt: strokeAt, strokePose: strokePose,
    JUMP_ORDER: JUMP_ORDER, JUMP_KIND: JUMP_KIND, ROT_SHORT: ROT_SHORT, jumpName: jumpName, jumpRevs: jumpRevs,
    LOCO: LOCO, CROSS: CROSS, COMBO_T: COMBO_T, crossPose: crossPose, POSE_KEYS: POSE_KEYS, LEG: LEG, basePose: basePose, footPos: footPos, footLocal: footLocal, handLocal: handLocal,
    poseAt: poseAt, facingDeg: facingDeg, spinShape: spinShape, spinPosW: spinPosW, SPIN_KIND: SPIN_KIND, SPIN_ORDER: SPIN_ORDER, spinKindOf: spinKindOf,
    sampleTrace: sampleTrace, gen: { line: line, arc: arc, bez: bez }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = IceLogic;
  else root.IceLogic = IceLogic;
})(typeof window !== 'undefined' ? window : this);
