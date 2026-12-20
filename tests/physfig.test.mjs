// v0.16 の図の部品（電気力線・等電位線・回路の素子・P-V サイクル・薄いレンズの光線）の正しさ
//   期待値は図の部品の計算を写さず、独立の式で出す：
//     電気力線 … 2 つの点電荷の力線に沿って一定になる流れの関数 q₁cosθ₁ + q₂cosθ₂（軸対称の場のストークスの流れ関数）
//     等電位線 … 1 個の点電荷なら半径 q/V の円
//     サイクル … カルノー効率 1 − T_C/T_H、オットー効率 1 − r^{1−γ}、細かく取った折れ線の面積（靴ひもの公式）
//     光線     … レンズの式 1/a + 1/b = 1/f と倍率 −b/a、2 枚なら 1 枚目の像を 2 枚目の物体として
import { fieldAt, potentialAt, traceFieldLine, fieldLines, contourSegments, joinSegments, cycleProblems, cycleWork, cycleLegs, legPoints, traceRay, lensImage } from '../js/explain/physfig.js';
import { layoutFigure } from '../js/explain/figure.js';
import { validateExplanation } from '../js/explain/validate.js';
import { loadContext } from '../tools/check_explanations.mjs';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

// ---------------------------------------------------------------- 静電場
{
  // E = −∇V（中心差分で独立に）
  const C = [{ at: [-1, 0.3], q: 2 }, { at: [1.2, -0.4], q: -1 }, { at: [0, 1.5], q: 0.5 }];
  let worst = 0;
  for (const p of [[0.3, 0.2], [-2, 1], [2, 2], [0.5, -1.3]]) {
    const h = 1e-5, E = fieldAt(C, p);
    const gx = -(potentialAt(C, [p[0] + h, p[1]]) - potentialAt(C, [p[0] - h, p[1]])) / (2 * h);
    const gy = -(potentialAt(C, [p[0], p[1] + h]) - potentialAt(C, [p[0], p[1] - h])) / (2 * h);
    worst = Math.max(worst, Math.hypot(E[0] - gx, E[1] - gy) / Math.hypot(gx, gy));
  }
  ok(worst < 1e-6, `電場は電位の勾配の −1 倍（相対誤差 ${worst.toExponential(1)}）`);

  // 1 個の点電荷：力線はまっすぐ（出発の角度のまま）
  const one = [{ at: [0, 0], q: 1 }];
  const L1 = fieldLines(one, { bounds: [-3, 3, -2, 2], density: 12 });
  let bend = 0;
  for (const L of L1) { const a0 = Math.atan2(L.points[1][1], L.points[1][0]); for (const p of L.points.slice(1)) bend = Math.max(bend, Math.abs(Math.atan2(Math.sin(Math.atan2(p[1], p[0]) - a0), Math.cos(Math.atan2(p[1], p[0]) - a0)))); }
  ok(L1.length === 12 && bend < 1e-9 && L1.every(L => L.end === 'out'), `点電荷 1 個：12 本がまっすぐ外へ（曲がり ${bend.toExponential(1)} rad）`);

  // 双極子（+1, −1）と（+2, −1）：流れの関数 Ψ = Σ q cosθ が力線に沿って一定
  for (const [q1, q2] of [[1, -1], [2, -1], [1, 1]]) {
    const C2 = [{ at: [-1, 0], q: q1 }, { at: [1, 0], q: q2 }];
    const psi = (p) => C2.reduce((s, c) => s + c.q * (p[0] - c.at[0]) / Math.hypot(p[0] - c.at[0], p[1] - c.at[1]), 0);
    const lines = fieldLines(C2, { bounds: [-4, 4, -3, 3], density: 8 });
    let drift = 0;
    for (const L of lines) {
      const body = L.points.slice(2, L.end === 'charge' ? -2 : undefined);
      const p0 = psi(body[0]);
      for (const p of body) drift = Math.max(drift, Math.abs(psi(p) - p0));
    }
    ok(drift < 2e-4, `電荷 ${q1}, ${q2}：力線に沿って流れの関数が一定（ずれ ${drift.toExponential(1)}）`);
    ok(lines.length === Math.round(8 * Math.max(...[q1, q2].filter(q => q > 0))) + (q2 > 0 ? 8 : 0), `電荷 ${q1}, ${q2}：本数は正の電荷の大きさに比例`);
    if (q2 < 0) {
      const toNeg = lines.filter(L => L.end === 'charge').length;
      // 双極子で負の電荷に入る力線の割合は、流れの関数から：Ψ が負の電荷の軸上の値の範囲に入る力線
      ok(toNeg > 0 && lines.filter(L => L.end === 'charge').every(L => near(L.points.at(-1)[0], 1, 1e-12)), `電荷 ${q1}, ${q2}：負の電荷で止まる力線は、その電荷の位置で終わる（${toNeg} 本）`);
    }
  }
  // 負の電荷のほうが大きければ、負の電荷から逆向きにたどる
  const neg = fieldLines([{ at: [0, 0], q: -2 }], { bounds: [-2, 2, -2, 2], density: 4 });
  ok(neg.length === 8 && neg.every(L => L.dir === -1), '負の電荷だけなら、そこから逆向きに 8 本');
  // 1 本の力線の各点で、接線が電場と平行
  {
    const C3 = [{ at: [-1, 0], q: 1 }, { at: [1, 0.5], q: -1.5 }];
    const L = traceFieldLine(C3, [-0.9, 0.05], 1, { bounds: [-4, 4, -4, 4] });
    let worstCos = 1;
    for (let k = 1; k < L.points.length - 2; k += 5) {
      const a = L.points[k], b = L.points[k + 1], E = fieldAt(C3, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      const c = ((b[0] - a[0]) * E[0] + (b[1] - a[1]) * E[1]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(E[0], E[1]));
      worstCos = Math.min(worstCos, c);
    }
    ok(worstCos > 0.9999, `力線の接線は電場の向き（cos の最小 ${worstCos.toFixed(6)}）`);
  }
  // 等電位線：点電荷 1 個なら半径 q/V の円
  for (const V of [0.5, 1, 2]) {
    const segs = contourSegments((x, y) => potentialAt(one, [x, y]), [-3, 3, -3, 3], V, { nx: 200, skip: (x, y) => Math.hypot(x, y) < 0.05 });
    const rs = segs.flat().map(p => Math.hypot(p[0], p[1]));
    const err = Math.max(...rs.map(r => Math.abs(r - 1 / V))) * V;
    ok(segs.length > 20 && err < 0.01, `等電位線 V=${V}：半径 ${1 / V} の円（相対誤差 ${err.toExponential(1)}）`);
  }
  // 双極子の V=0 は対称面 x=0
  const dip = [{ at: [-1, 0], q: 1 }, { at: [1, 0], q: -1 }];
  const z = contourSegments((x, y) => potentialAt(dip, [x, y]), [-3, 3, -2, 2], 0, { nx: 151 });
  ok(z.length > 10 && z.flat().every(p => Math.abs(p[0]) < 1e-9), '双極子の V=0 の等電位線は x=0');
  // 電場は等電位線に垂直
  {
    const segs = contourSegments((x, y) => potentialAt(dip, [x, y]), [-3, 3, -2, 2], 0.4, { nx: 240 });
    let worst2 = 0;
    for (const [a, b] of segs.filter((_, i) => i % 7 === 0)) {
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], E = fieldAt(dip, m), t = [b[0] - a[0], b[1] - a[1]];
      const tl = Math.hypot(...t); if (tl < 1e-6) continue;
      worst2 = Math.max(worst2, Math.abs(t[0] * E[0] + t[1] * E[1]) / (tl * Math.hypot(...E)));
    }
    ok(worst2 < 0.03, `電場は等電位線に垂直（|cos| の最大 ${worst2.toFixed(4)}）`);
  }
}

// ---------------------------------------------------------------- 導体の外だけを描く（region）・鏡像電荷（ghost）（v0.17）
{
  // 接地導体平面 y = 0 の上の点電荷：鏡像 −q を置いた 2 電荷の場を、y ≥ 0 だけ描く
  const ch = [{ at: [0, 1], q: 1 }, { at: [0, -1], q: -1 }];
  const L = layoutFigure({ view: [-3, 3, -1.2, 2.6], items: [{ kind: 'fieldlines', charges: ch, density: 16, region: [-3, 3, 0, 2.6] }, { kind: 'equipotential', charges: ch, levels: [0.3, 0.8], region: [-3, 3, 0, 2.6] }, { kind: 'charge', at: [0, -1], q: -1, ghost: true }] });
  const pts = L.lines.flatMap(l => l.visible.flat());
  ok(pts.length > 100 && pts.every(p => p[1] >= -1e-9), '力線は region（導体の外 y ≥ 0）の中だけを描く');
  ok(L.contours.every(c => c.segs.flat().every(p => p[1] >= -0.05)), '等電位線も region の中だけ');
  // 導体面に着く力線は面に垂直（導体の表面の電場は面に垂直）：面の近く（y < 0.02）での向き
  let worst = 0, n = 0;
  for (const l of L.lines) {   // 面 y = 0 をまたぐ区間の向き
    const k = l.points.findIndex(p => p[1] < 0);
    if (k > 0 && Math.abs(l.points[k][0]) < 2.5) { const a = l.points[k - 1], b = l.points[k]; worst = Math.max(worst, Math.abs(b[0] - a[0]) / Math.hypot(b[0] - a[0], b[1] - a[1])); n++; }
  }
  ok(n >= 8 && worst < 0.04, `導体面に着く ${n} 本の力線は面に垂直（面をまたぐ 1 歩の弦の傾きの sin の最大 ${worst.toFixed(4)}。弦なので曲がりの分だけ傾く）`);
  ok(/stroke-dasharray/.test(L.svg.at(-1)) && !/glyph/.test(L.svg.at(-1)), '鏡像電荷（ghost）は破線の円で、塗らない');
}

// ---------------------------------------------------------------- 等電位線の破線（v0.17.2 の不具合の回帰テスト）
// 不具合：等電位線を短い線分の集まり（M…L… を線分ごとに）で描いていたため、SVG の破線の模様が線分ごとに最初からになり、
//         線分が模様の 1 周期（14 + 9 = 23px）より短いと、破線のはずが実線に見えた（EM-02-002 の 2 枚目の図）
{
  const key = (p) => p.map(v => v.toFixed(9)).join();
  const edges = (pls) => pls.flatMap(pl => pl.slice(1).map((q, i) => [key(pl[i]), key(q)].sort().join('|'))).sort();
  const segEdges = (segs) => segs.map(([a, b]) => [key(a), key(b)].sort().join('|')).sort();
  // 1. つないでも線分は 1 本も増えず減らない（同じ線分の集まり）
  const one = [{ at: [0, 0], q: 1 }];
  const segs = contourSegments((x, y) => potentialAt(one, [x, y]), [-3, 3, -3, 3], 1, { nx: 120, skip: (x, y) => Math.hypot(x, y) < 0.05 });
  const pls = joinSegments(segs, 6e-9);
  ok(JSON.stringify(edges(pls)) === JSON.stringify(segEdges(segs)), `つないだ折れ線は元の線分と同じ集まり（${segs.length} 本）`);
  ok(pls.length === 1 && key(pls[0][0]) === key(pls[0].at(-1)) && pls[0].length === segs.length + 1, '点電荷の等電位線（円）は 1 本の閉じた折れ線');
  // 2. 線分の順番と向きをばらばらにしても同じ
  const shuffled = segs.map(([a, b], i) => (i % 3 ? [b, a] : [a, b])).sort((u, v) => Math.sin(u[0][0] * 97) - Math.sin(v[0][0] * 97));
  const pl2 = joinSegments(shuffled, 6e-9);
  ok(pl2.length === 1 && JSON.stringify(edges(pl2)) === JSON.stringify(segEdges(segs)), '線分の順番・向きがばらばらでもつながる');
  // 3. 浮動小数点のわずかなずれ（隣り合うセルの計算の差）は同じ点とみなす。eps より大きく離れた点はつながない
  const jit = [[[0, 0], [1, 0]], [[1 + 1e-13, 1e-13], [2, 0]], [[2.5, 0], [3, 0]]];
  const pj = joinSegments(jit, 1e-9);
  ok(pj.length === 2 && pj.some(p => p.length === 3), 'わずかなずれはつなぎ、離れた線分はつながない');
  // 4. 図の描画データ：線ごとに 1 つの「M」で始まる折れ線、破線の指定あり、各折れ線は模様の 1 周期より長い
  const dip = [{ at: [0, 1], q: 1 }, { at: [0, -1], q: -1 }];
  const levels = [-1.2, -0.5, -0.2, 0, 0.2, 0.5, 1.2];
  const L = layoutFigure({ view: [-3, 3, -2.3, 2.3], items: [{ kind: 'equipotential', charges: dip, levels }] });
  const paths = L.svg.filter(x => x.startsWith('<path'));
  ok(paths.length === levels.length && paths.every(x => /stroke-dasharray="14 9"/.test(x) && /class="[^"]*stroke thin[^"]*tone-aux/.test(x)), '既定は破線（14 9）・紫（tone-aux）・細い線のまま');
  const nM = paths.map(x => (x.match(/M/g) || []).length), nPl = L.contours.map(c => c.paths.length);
  ok(JSON.stringify(nM) === JSON.stringify(nPl) && nM.every(n => n <= 2), `各等電位線は 1〜2 本の折れ線で描く（M の数 ${nM.join(',')}。直す前は線分の数 ${L.contours.map(c => c.segs.length).join(',')}）`);
  const pxLen = (pl) => pl.slice(1).reduce((s, q, i) => s + Math.hypot((q[0] - pl[i][0]) / 6 * 1000, (q[1] - pl[i][1]) / 4.6 * L.H), 0);
  ok(L.contours.every(c => c.paths.every(pl => pxLen(pl) > 23 * 4)), '各折れ線は破線の模様の 4 周期より長い（破線として見える）');
  // 5. 実線の指定は破線にしない。描く範囲（region）で切れた線は、範囲の端で止まる開いた折れ線
  const S = layoutFigure({ view: [-3, 3, -2.3, 2.3], items: [{ kind: 'equipotential', charges: dip, levels: [0.3], style: 'solid' }] });
  ok(!/stroke-dasharray/.test(S.svg[0]), '実線の指定なら破線にしない');
  const R = layoutFigure({ view: [-3, 3, -2.3, 2.3], items: [{ kind: 'equipotential', charges: dip, levels: [0.3, 0.8], region: [-3, 3, 0.5, 2.3] }] });
  const touches = (pl) => pl.some(q => q[1] < 0.56);   // 範囲の端（y = 0.5）に届く折れ線
  ok(R.contours.every(c => c.paths.every(pl => pl.every(q => q[1] >= 0.45))) && R.contours.flatMap(c => c.paths).filter(touches).length > 0
     && R.contours.flatMap(c => c.paths).every(pl => !touches(pl) || key(pl[0]) !== key(pl.at(-1))), '描く範囲で切れた等電位線は範囲の中だけで、端に届く線は開いた折れ線（範囲の中で閉じる線は閉じたまま）');
  // 格子の角をちょうど通る等高線（点電荷・格子 0.05 で半径 1 の円）でも、長さ 0 の線分を作らない
  ok(segs.every(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-9), '格子の角をちょうど通っても、長さがほぼ 0 の線分を作らない');
  const deg = new Map(); for (const [a, b] of segs) for (const q of [a, b]) deg.set(key(q), (deg.get(key(q)) || 0) + 1);
  ok([...deg.values()].every(n => n === 2), '閉じた等高線のどの点にも、ちょうど 2 本の線分が着く（分かれ道ができない）');
  // 6. 等電位線を使う解説（EM-02-002）とテンプレートも同じ描き方になる
  const ex = JSON.parse(readFileSync(new URL('../content/explanations/EM-02-002.json', import.meta.url), 'utf8'));
  const fig = ex.blocks.find(b => b.id === 'fig-image').figure, LE = layoutFigure(fig);
  const ep = LE.svg.filter(x => /tone-aux/.test(x) && x.startsWith('<path'));
  ok(ep.length === 7 && ep.every(x => /stroke-dasharray="14 9"/.test(x) && (x.match(/M/g) || []).length <= 2), 'EM-02-002 の 2 枚目の図：7 本の等電位線がそれぞれ 1〜2 本の破線の折れ線');
}

// ---------------------------------------------------------------- 熱力学のサイクル
{
  // カルノー（理想気体 n R = 1、γ = 1.4）：T_H = 400、T_C = 300、V1 = 1、V2 = 2
  const g = 1.4, TH = 400, TC = 300, V1 = 1, V2 = 2;
  const V3 = V2 * (TH / TC) ** (1 / (g - 1)), V4 = V1 * (TH / TC) ** (1 / (g - 1));
  const carnot = { kind: 'cycle', gamma: g, states: [[V1, TH / V1], [V2, TH / V2], [V3, TC / V3], [V4, TC / V4]], processes: ['isothermal', 'adiabatic', 'isothermal', 'adiabatic'] };
  ok(cycleProblems(carnot).length === 0, 'カルノー・サイクルは整合している');
  const QH = TH * Math.log(V2 / V1);
  ok(near(cycleWork(carnot) / QH, 1 - TC / TH, 1e-12), `カルノー：W/Q_H = 1 − T_C/T_H = ${(1 - TC / TH).toFixed(4)}`);
  // 細かい折れ線の面積（靴ひも）と比べる
  const poly = cycleLegs(carnot).flatMap(L => legPoints(L, g, 4000).slice(0, -1));
  let area = 0; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; }
  ok(near(-area / 2, cycleWork(carnot), 1e-6), `カルノー：∮P dV が折れ線の面積と一致（時計回りで正、${cycleWork(carnot).toFixed(6)}）`);
  // オットー：r = 8
  const r = 8, Ta = 300, Tb = Ta * r ** (g - 1), Tc = 1500, Td = Tc / r ** (g - 1);
  const otto = { kind: 'cycle', gamma: g, states: [[r, Ta / r], [1, Tb], [1, Tc], [r, Td / r]], processes: ['adiabatic', 'isochoric', 'adiabatic', 'isochoric'] };
  const Qin = (Tc - Tb) / (g - 1);
  ok(cycleProblems(otto).length === 0 && near(cycleWork(otto) / Qin, 1 - r ** (1 - g), 1e-12), `オットー：効率 1 − r^{1−γ} = ${(1 - r ** (1 - g)).toFixed(4)}`);
  // 整合しないサイクルは見つける
  const bad = { kind: 'cycle', states: [[1, 2], [2, 1.2], [2, 0.5], [1, 0.5]], processes: ['isothermal', 'isochoric', 'isobaric', 'isochoric'] };
  const msg = cycleProblems(bad);
  ok(msg.length === 1 && /等温/.test(msg[0]), '等温なのに PV が合わない過程を見つける');
  ok(/過程の数/.test(cycleProblems({ states: [[1, 1], [2, 1]], processes: ['isobaric'] })[0] || ''), '閉じたサイクルで過程の数が足りない');
  ok(cycleProblems({ states: [[1, 1], [2, 1]], processes: ['isobaric'], closed: false }).length === 0, '開いた経路は状態の数 − 1 の過程');
  // 図：aspect で縦横の縮尺を変えても、状態は図の中・角の点に合う
  const L = layoutFigure({ view: [0, 16, 0, 450], aspect: 0.7, items: [{ ...carnot, names: ['A', 'B', 'C', 'D'] }] });
  ok(near(L.H, 700, 1e-12) && L.legs.length === 4 && L.labels.length === 4 && L.labels.every(l => l.x > 0 && l.x < 100 && l.y > 0 && l.y < 100), 'P-V 図：aspect の高さ、4 過程、状態の名前は図の中');
  ok(L.legs.every(x => near(x.points[0][0], x.a[0], 1e-12) && near(x.points.at(-1)[1], x.b[1], 1e-12)), '各過程の曲線は両端の状態を通る');
}

// ---------------------------------------------------------------- 薄いレンズの光線
{
  // 凸レンズ f = 1、物体 a = 3、高さ 1 → 像 b = 1.5、倒立で高さ −0.5
  const f = 1, a = 3, h = 1, b = 1 / (1 / f - 1 / a);
  const lens = [{ x: 0, f }];
  const rays = [{ slope: 0 }, { through: [0, 0] }, { through: [-f, 0] }].map(o => traceRay({ from: [-a, h], lenses: lens, until: 4, ...o }));
  const yAt = (R, x) => { const p = R.points.at(-2); return p[1] + R.slope * (x - p[0]); };
  ok(near(lensImage(a, f), b, 1e-12) && rays.every(R => near(yAt(R, b), -h * b / a, 1e-12)), `凸レンズ：平行光線・中心・焦点を通る光線が像 (${b}, ${-h * b / a}) で交わる`);
  ok(near(rays[0].points[1][1], h, 1e-12) && near(yAt(rays[0], f), 0, 1e-12), '光軸に平行な光線は高さを保ってレンズに入り、後ろの焦点を通る');
  // 凹レンズ f = −1、a = 2 → 虚像 b = −2/3（レンズの前）。出た光線を逆にのばすと交わる
  const fc = -1, bc = 1 / (1 / fc - 1 / 2);
  const rc = [{ slope: 0 }, { through: [0, 0] }, { slope: 0.2 }].map(o => traceRay({ from: [-2, 1], lenses: [{ x: 0, f: fc }], until: 3, ...o }));
  ok(bc < 0 && rc.every(R => near(yAt(R, bc), 1 * (-bc) / 2, 1e-12)), `凹レンズ：出た光線を逆にのばすと虚像（x = ${bc.toFixed(4)}）で交わる`);
  // 2 枚：f1 = 1 (x=0)、f2 = 2 (x=4)。1 枚目の像を 2 枚目の物体に
  const b1 = 1 / (1 / 1 - 1 / 3), a2 = 4 - b1, b2 = 1 / (1 / 2 - 1 / a2), m = (-b1 / 3) * (-b2 / a2);
  const two = [{ slope: 0 }, { slope: -0.3 }, { through: [0, 0] }].map(o => traceRay({ from: [-3, 1], lenses: [{ x: 0, f: 1 }, { x: 4, f: 2 }], until: 20, ...o }));
  ok(two.every(R => near(yAt(R, 4 + b2), m, 1e-9)), `2 枚のレンズ：像は x = ${(4 + b2).toFixed(4)}、倍率 ${m.toFixed(4)}`);
}

// ---------------------------------------------------------------- 回路の素子・電荷の描画
{
  const items = ['resistor', 'capacitor', 'inductor', 'battery', 'acsource', 'switch'].map((el, i) => ({ kind: 'element', el, from: [0, i], to: [4, i], label: 'X' }));
  items.push({ kind: 'element', el: 'resistor', shape: 'zigzag', from: [0, 7], to: [0, 9] }, { kind: 'charge', at: [6, 1], q: 1 }, { kind: 'charge', at: [6, 3], q: -1 });
  const L = layoutFigure({ view: [-1, 8, -1, 10], items });
  ok(L.warnings.length === 0 && L.svg.length === items.length && L.svg.every(s => !/NaN|Infinity|undefined/.test(s)), '回路の素子 6 種・抵抗のギザギザ・電荷：数値がすべて有限、警告なし');
  ok(L.labels.filter(l => l.src === 'element').every(l => l.px[1] < (layoutFigure({ view: [-1, 8, -1, 10], items: [] }).H)), '素子のラベルは図の中');
  // 水平の素子（左→右）のラベルは上（物理の座標で左＝上）
  const one = layoutFigure({ view: [-1, 5, -2, 2], items: [{ kind: 'element', el: 'capacitor', from: [0, 0], to: [4, 0], label: 'C' }] });
  ok(one.labels[0].px[1] < one.H / 2, '左から右の素子のラベルは素子の上');
  ok(/M [\d.]+ [\d.]+ H [\d.]+ M [\d.]+ [\d.]+ V/.test(L.svg.at(-2)) && !/ V /.test(L.svg.at(-1).split('glyph')[1]), '正の電荷は「+」、負の電荷は「−」');
}

// ---------------------------------------------------------------- 検査（意味）：v0.16 の部品の誤りを見つける
{
  const ctx = loadContext();
  const ex = (items) => ({ schema: 'spinoza.explanation/1', problemId: 'PM-03-001', version: 1, review: { status: 'ai-draft', author: 't', human: null }, blocks: [{ type: 'diagram', id: 'd', alt: 'x', figure: { view: [0, 4, 0, 4], items } }] });
  const errs = (items) => validateExplanation(ex(items), ctx.schema, ctx).map(e => e.msg).join(' / ');
  ok(errs([{ kind: 'charge', at: [1, 1], q: 1 }, { kind: 'fieldlines', charges: [{ at: [1, 1], q: 1 }, { at: [3, 1], q: -1 }] }, { kind: 'equipotential', charges: [{ at: [1, 1], q: 1 }], levels: [1] }]) === '', '正しい電荷・力線・等電位線は通る');
  ok(/0 です/.test(errs([{ kind: 'fieldlines', charges: [{ at: [1, 1], q: 0 }] }])), '電荷 0 を見つける');
  ok(/同じ位置/.test(errs([{ kind: 'fieldlines', charges: [{ at: [1, 1], q: 1 }, { at: [1, 1], q: -1 }] }])), '同じ位置の電荷を見つける');
  ok(/等温/.test(errs([{ kind: 'cycle', states: [[1, 2], [2, 2], [2, 0.5]], processes: ['isobaric', 'isochoric', 'isothermal'] }])), 'サイクルの不整合を見つける');
  ok(errs([{ kind: 'cycle', states: [[1, 2], [2, 2], [2, 1]], processes: ['isobaric', 'isochoric', 'isothermal'] }]) === '', '整合したサイクルは通る');
  ok(/names/.test(errs([{ kind: 'cycle', states: [[1, 2], [2, 2], [2, 1]], processes: ['isobaric', 'isochoric', 'line'], names: ['A'] }])), '状態の名前の数の不一致');
  ok(/slope か/.test(errs([{ kind: 'ray', from: [0, 1], until: 3 }])), '傾きの無い光線');
  ok(/until/.test(errs([{ kind: 'ray', from: [2, 1], slope: 0, until: 1 }])), '右から左の光線');
  ok(/同じ点/.test(errs([{ kind: 'element', el: 'resistor', from: [1, 1], to: [1, 1] }])), '両端が同じ素子');
  ok(/知らない項目|値/.test(errs([{ kind: 'element', el: 'diode', from: [0, 0], to: [1, 0] }])), '未対応の素子はスキーマで止まる');
  ok(/型が違います|以上/.test(errs([{ kind: 'lens', x: 1, h: -1, f: 1 }])), 'レンズの高さは正');
  ok(/region/.test(errs([{ kind: 'fieldlines', charges: [{ at: [1, 1], q: 1 }], region: [3, 0, 0, 3] }])), '描く範囲の向きが逆');
}

console.log(`physfig: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
