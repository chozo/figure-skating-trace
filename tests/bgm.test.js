// v11 BGM（オリジナルワルツ「氷上のワルツ」）の論理テスト： node tests/bgm.test.js
// 検査対象の logic.js は環境変数 LOGIC で差し替え可能（わざと 1 音変えた版で落ちることの確認用：tests/bgm_mutation.js）。
// 期待値は SPEC_v11.md の表をそのまま音名で書き写したもの（logic.js のデータは参照しない）。♯ は # と書く。
const path = require('path');
const L = require(path.resolve(process.env.LOGIC || path.resolve(__dirname, '../src/logic.js')));
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? '  — ' + d : ''}`); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// ---- SPEC_v11 のメロディ表（音名:拍数）。C4 = 中央ド ----
const SPEC = {
  1: 'D5:1 F#5:1 A5:1',
  2: 'D6:2 A5:1',
  3: 'B5:1 A5:1 G5:1',
  4: 'F#5:3',
  5: 'E5:1 G5:1 B5:1',
  6: 'A5:2 F#5:1',
  7: 'G5:1 E5:1 C#5:1',
  8: 'D5:3',
  9: 'A5:1 D6:1 F#6:1',
  10: 'E6:2 D6:1',
  11: 'C#6:1 E6:1 A5:1',
  12: 'B5:3',
  13: 'C#6:1 B5:1 A5:1',
  14: 'B5:1 G5:1 E5:1',
  15: 'F#5:1 E5:1 C#5:1',
  16: 'D5:3'
};
// ---- SPEC_v11 の和音表（小節ごと） ----
const SPEC_CH = 'D D G D Em D A7 D D A7 A7 G A7 G A7 D'.split(' ');
const CH_PC = { D: [2, 6, 9], G: [7, 11, 2], Em: [4, 7, 11], A7: [9, 1, 4, 7] }; // 構成音のピッチクラス
const ROOT_PC = { D: 2, G: 7, Em: 4, A7: 9 };
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const noteMidi = n => { const m = n.match(/^([A-G])(#?)(\d)$/); return 12 * (+m[3] + 1) + PC[m[1]] + (m[2] ? 1 : 0); };
const BPM = 150, BEAT = 60 / BPM, BAR = 3 * BEAT, NB = 16, SONG = NB * BAR;
// 期待イベント列（19.2 秒・16 小節）：{ midi, t（秒）, len（秒）}
const expected = [];
for (let b = 1; b <= NB; b++) { let pos = 0; for (const tok of SPEC[b].split(' ')) { const [nm, bt] = tok.split(':'); expected.push({ bar: b, name: nm, midi: noteMidi(nm), t: (b - 1) * BAR + pos * BEAT, len: +bt * BEAT }); pos += +bt; } }

const S = L.WALTZ_BGM;
console.log('0) 基本定数');
check('♩=150・3/4・1 小節 1.2 秒・16 小節 19.2 秒・フェード 1.5 秒', S.bpm === 150 && S.beatsPerBar === 3 && near(S.beatsPerBar * 60 / S.bpm, 1.2) && S.bars === 16 && near(SONG, 19.2) && S.fade === 1.5);
check('音名換算の確認：C4=60・D5=74・F#6=90・C#5=73、A4=440Hz', noteMidi('C4') === 60 && noteMidi('D5') === 74 && noteMidi('F#6') === 90 && noteMidi('C#5') === 73 && near(L.midiHz(69), 440));
check('期待表の各小節がちょうど 3 拍・和音表が 16 小節', Object.keys(SPEC).length === 16 && Object.values(SPEC).every(s => near(s.split(' ').reduce((a, t) => a + +t.split(':')[1], 0), 3)) && SPEC_CH.length === 16);
check('旧 BGM（白鳥の湖）は削除済み', L.SWAN_BGM === undefined && L.swanBarEvents === undefined && L.swanMelody === undefined);

console.log('(a) メロディのイベント列 = SPEC の表（音高・開始時刻・長さ）');
// waltzBarEvents を 16 小節連続で生成（ゲームのスケジューラと同じく t0 += 1.2 秒）
const run = (n, start = 0) => { const o = []; for (let b = 0; b < n; b++) o.push(...L.waltzBarEvents(b, start + b * BAR)); return o; };
const ev = run(NB);
const mel = ev.filter(e => e.part === 'mel');
const main = mel.filter(e => e.layer === 'main').sort((a, b) => a.t - b.t), over = mel.filter(e => e.layer === 'over').sort((a, b) => a.t - b.t);
const sig = a => a.map(e => `${e.midi}@${e.t.toFixed(6)}+${e.len.toFixed(6)}`);
const want = sig(expected);
function compare(got, w) { for (let i = 0; i < Math.max(got.length, w.length); i++) if (got[i] !== w[i]) return i; return -1; }
const d1 = compare(sig(main), want);
check(`メロディ（本体）${want.length} 音が表と完全一致`, d1 === -1, d1 === -1 ? `${main.length} 音` : `#${d1}: 期待 ${want[d1]} (${expected[d1] && expected[d1].name}) / 実際 ${sig(main)[d1]}`);
const wantOver = sig(expected.map(e => ({ ...e, midi: e.midi + 12 })));
const d2 = compare(sig(over), wantOver);
check('重ねの sine は同じ時刻・長さで 1 オクターブ上', d2 === -1, d2 === -1 ? '' : `#${d2}: 期待 ${wantOver[d2]} / 実際 ${sig(over)[d2]}`);
check('音色：1 音につき triangle（本体）＋ sine（重ね）の 2 本だけ・sine は本体より小さい', mel.length === 2 * want.length && main.every(e => e.type === 'triangle') && over.every(e => e.type === 'sine' && e.peak < main[0].peak));
check('小節ごとの音数 3,2,3,1,3,2,3,1,3,2,3,1,3,3,3,1（計 37）', [...Array(NB).keys()].map(b => main.filter(e => e.bar === b).length).join() === '3,2,3,1,3,2,3,1,3,2,3,1,3,3,3,1' && want.length === 37);
check('waltzMelody（拍単位）も表と一致', [...Array(NB).keys()].every(b => L.waltzMelody(b).map(n => `${n.midi}:${n.beats}`).join(' ') === SPEC[b + 1].split(' ').map(t => `${noteMidi(t.split(':')[0])}:${t.split(':')[1]}`).join(' ')));
check('音が隙間なく並ぶ（前の音の終わり = 次の音の頭、19.2 秒で終わる）', main.every((e, i) => i === 0 ? near(e.t, 0) : near(e.t, main[i - 1].t + main[i - 1].len)) && near(main[main.length - 1].t + main[main.length - 1].len, 19.2));
check('調号どおり：使う音はニ長調の音階内（F#・C# あり、F・C ナチュラルなし）', main.every(e => [2, 4, 6, 7, 9, 11, 1].includes(e.midi % 12)));
check('ピアノ風エンベロープ：立ち上がり速め（≤ 0.02 秒）・音の長さの間に減衰（sus < 1）・余韻 r > 0 で次の音に重なる（レガート）', mel.every(e => e.env === 'piano' && e.a <= 0.02 && e.sus > 0 && e.sus < 1 && e.r > 0 && e.dur > e.len + e.r - 1e-9));
check('ビブラートは長い音（2 拍以上）だけ・ごく軽い（≤ 15 セント）', mel.every(e => (e.beats >= 2) === !!e.vib && (!e.vib || e.vib.cents <= 15)));

console.log('(b) ループ（16 小節周期）');
{
  const ev2 = run(32, 0.1).filter(e => e.part === 'mel' && e.layer === 'main').sort((a, b) => a.t - b.t);
  const first = ev2.slice(0, 37).map(e => `${e.midi}@${(e.t - 0.1).toFixed(6)}+${e.len.toFixed(6)}`), second = ev2.slice(37).map(e => `${e.midi}@${(e.t - 0.1 - 19.2).toFixed(6)}+${e.len.toFixed(6)}`);
  check('17〜32 小節目は 1〜16 小節目と同じ（19.2 秒後ろにずれるだけ）', JSON.stringify(first) === JSON.stringify(want) && JSON.stringify(second) === JSON.stringify(want));
  check('つなぎ目：16 小節目の D5 の終わり = 17 小節目頭の D5（19.3 秒）', near(ev2[36].t + ev2[36].len, ev2[37].t) && ev2[37].midi === 74 && near(ev2[37].t, 19.3));
  const ch2 = run(32).filter(e => e.part === 'bass').sort((a, b) => a.t - b.t).map(e => e.chord);
  check('和音もループする（17〜32 小節 = 1〜16 小節）', ch2.join(' ') === SPEC_CH.concat(SPEC_CH).join(' '));
}

console.log('(c) 伴奏（3/4 ワルツ型：1 拍目 = 低音、2・3 拍目 = 和音）');
{
  const bass = ev.filter(e => e.part === 'bass').sort((a, b) => a.t - b.t), chord = ev.filter(e => e.part === 'chord');
  const acc = ev.filter(e => e.part !== 'mel');
  check('伴奏の種類は低音と和音だけ', acc.every(e => e.part === 'bass' || e.part === 'chord'));
  const harmSeq = [...Array(NB).keys()].map(b => [...new Set(acc.filter(e => e.bar === b).map(e => e.harm))].join('/'));
  check('和音列が SPEC の表と一致：' + SPEC_CH.join(' '), harmSeq.join(' ') === SPEC_CH.join(' '), harmSeq.join(' '));
  // 拍ごとの伴奏型（各小節）：拍 0 = 低音 1 発だけ、拍 1・2 = 和音だけ
  const beatOf = e => Math.round((e.t - e.bar * BAR) / BEAT * 1e6) / 1e6;
  const pattern = [...Array(NB).keys()].map(b => [0, 1, 2].map(k => acc.filter(e => e.bar === b && beatOf(e) === k).map(e => e.part === 'bass' ? 'B' : 'C').sort().join('')).join('|'));
  check('全 16 小節で「低音｜和音｜和音」（拍の途中に伴奏なし）', pattern.every(p => /^B\|C{3,4}\|C{3,4}$/.test(p)) && acc.every(e => Number.isInteger(beatOf(e))), [...new Set(pattern)].join(' , '));
  check('低音：各小節の 1 拍目に和音の根音、D2(38)〜A2(45) の範囲、sine で柔らかく', bass.length === NB && bass.every((e, i) => near(e.t, i * BAR) && e.midi % 12 === ROOT_PC[SPEC_CH[i]] && e.midi >= 38 && e.midi <= 45 && e.type === 'sine' && e.a >= 0.005),
    bass.map(e => e.midi).join(' '));
  check('2・3 拍目の和音は表の和音の構成音（A7 は 7 度の G を含む）', [...Array(NB).keys()].every(b => { const pcs = chord.filter(e => e.bar === b).map(e => e.midi % 12); return pcs.every(p => CH_PC[SPEC_CH[b]].includes(p)) && (SPEC_CH[b] !== 'A7' || pcs.includes(7)); }));
  check('和音はスタッカート（発音 ≤ 0.3 秒）で小さく（peak < 低音・メロディの 1/2）', chord.every(e => e.env === 'pluck' && e.a + e.d <= 0.3 && e.peak < S.bass.peak / 2 && e.peak < main[0].peak / 2));
  check('すべての発音が自分の小節内で始まる', ev.every(e => e.t >= e.bar * BAR - 1e-9 && e.t < (e.bar + 1) * BAR - 1e-9));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
