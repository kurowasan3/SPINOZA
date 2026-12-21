// v0.17 の構造化解説 5 問（電磁気・光学・熱力学）の数学を、解説の式を写さずに独立の計算で確かめる
//   EM-02-002 鏡像電荷：2 電荷の場を数値で足して面密度・合計・力・仕事（数値積分）
//   EM-04-006 RC 回路：回路の方程式を RK4 で解いて、半分の時刻・発熱（数値積分）・表の値
//   WV-06-003 2 枚のレンズ：図の光線を近軸の行列で追って交点、間隔を変えたときの倍率
//   TD-01-006 長方形サイクル：表の ΔU・W・Q を第 1 法則から、図のサイクルの面積
//   TD-01-013 ブレイトン：状態の整合、∮p dV、仕事の最大（数値で探す）、効率
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, parse } from '../js/parser.js';
import { cycleProblems, cycleWork, traceRay } from '../js/explain/physfig.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const load = (id) => JSON.parse(readFileSync(join(ROOT, 'content/explanations', id + '.json'), 'utf8'));
const block = (ex, id) => ex.blocks.find(b => b.id === id);
const item = (ex, id, kind, k = 0) => block(ex, id).figure.items.filter(i => i.kind === kind)[k];
const series = (g, k) => { const s = g.series[k], f = compile(parse(s.fn)); return (x) => f({ ...(s.params || {}), x, t: x }); };
const simpson = (f, a, b, n = 20000) => { const h = (b - a) / n; let s = f(a) + f(b); for (let k = 1; k < n; k++) s += (k % 2 ? 4 : 2) * f(a + k * h); return s * h / 3; };

// 確認の状態：5 問とも AI 作成。人の確認は、記録（human）があるものだけ確認済み（v0.17.3 で EM-02-002 を Mitoka さんが確認）
for (const id of ['EM-02-002', 'EM-04-006', 'WV-06-003', 'TD-01-006', 'TD-01-013']) {
  const r = load(id).review;
  ok(/AI/.test(r.author) && (r.status === 'ai-draft' ? r.human === null : r.status === 'human-checked' && r.human && r.human.by && r.human.at), `${id}：AI 作成・確認の状態（${r.status}）と人の記録が一致`);
}
ok(['EM-04-006', 'WV-06-003', 'TD-01-006', 'TD-01-013'].every(id => load(id).review.status === 'ai-draft'), '確認していない 4 問は確認待ちのまま');

// ---------------------------------------------------------------- EM-02-002
{
  const ex = load('EM-02-002');
  const q = 1, d = 1, k = 1 / (4 * Math.PI);   // ε0 = 1 の単位
  // 面 z = 0 の電場の z 成分を 2 電荷から直接足す（σ = ε0 E_z）
  const Ez = (s) => { let e = 0; for (const [z0, qq] of [[d, q], [-d, -q]]) { const r = Math.hypot(s, z0); e += k * qq * (0 - z0) / r ** 3; } return e; };
  const sigmaAns = (s) => -q * d / (2 * Math.PI * (s * s + d * d) ** 1.5);
  ok([0, 0.3, 1, 2.5, 7].every(s => near(Ez(s), sigmaAns(s), 1e-12)), '面密度の式 = ε0 × 2 電荷の場の z 成分');
  const tot = simpson(s => 2 * Math.PI * s * Ez(s), 0, 2000, 400000);
  ok(near(tot, -q, 2e-3), `面全体の誘導電荷 = −q（数値積分 ${tot.toFixed(5)}）`);
  const g = block(ex, 'g-sigma'), f0 = series(g, 0), f1 = series(g, 1);
  ok([0, 0.5, 1, 3].every(u => near(f0(u), sigmaAns(u * d) / (q / (2 * Math.PI * d * d)), 1e-12)), 'グラフ：面密度の系列は σ/(q/(2πd²))');
  ok([0.5, 1, 6].every(u => near(f1(u), simpson(s => 2 * Math.PI * s * sigmaAns(s), 0, u * d, 20000) / q, 1e-8)), 'グラフ：合計の系列は σ を半径 s まで積分したもの');
  ok(near(-f1(6), 0.836, 1e-3), '説明文：半径 6d の内側で −0.84q');
  // 力と仕事（鏡像電荷が一緒に動くとして、力を数値積分）
  const F = (x) => k * q * q / (2 * x) ** 2;
  ok(near(F(d), q * q / (16 * Math.PI * d * d), 1e-12), '力 = q²/(16πε0 d²)');
  const W = simpson(x => F(x), d, 1e4, 400000) + F(1e4) * 1e4;   // 先の裾は 1/x² の積分で足す
  ok(near(W, q * q / (16 * Math.PI * d), 1e-5), `仕事 = q²/(16πε0 d)（数値 ${W.toFixed(6)}）`);
  // 図：電荷の位置が d = 1 の配置、導体の外だけを描く
  ok(item(ex, 'fig-real', 'fieldlines').region[2] === 0 && item(ex, 'fig-image', 'charge', 1).ghost === true && item(ex, 'fig-image', 'equipotential').levels.includes(0), '図：実際の配置は y ≥ 0 だけ、鏡像は破線、V = 0 の等電位線');
}

// ---------------------------------------------------------------- EM-04-006
{
  const ex = load('EM-04-006');
  const R = 1, C = 1, V = 1, h = 1e-4;
  // R dQ/dt + Q/C = V を RK4 で解く（解の式を使わない）
  let Q = 0, t = 0, heat = 0, tHalf = null;
  const dQ = (Q) => (V - Q / C) / R;
  while (t < 20) {
    const k1 = dQ(Q), k2 = dQ(Q + h / 2 * k1), k3 = dQ(Q + h / 2 * k2), k4 = dQ(Q + h * k3);
    const Qn = Q + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4);
    heat += h * R * ((dQ(Q) ** 2 + dQ(Qn) ** 2) / 2);
    if (tHalf === null && Qn >= C * V / 2) tHalf = t + h * (C * V / 2 - Q) / (Qn - Q);
    Q = Qn; t += h;
  }
  ok(near(tHalf, R * C * Math.log(2), 1e-6), `半分たまる時刻 = RC ln2（数値 ${tHalf.toFixed(6)}）`);
  ok(near(heat, C * V * V / 2, 1e-6), `抵抗の発熱 = CV²/2（数値 ${heat.toFixed(6)}）`);
  ok([0.3, 2, 7].every(Rr => { let Q = 0, H = 0; const hh = 1e-4 * Rr; for (let s = 0; s < 30 * Rr; s += hh) { const I = (V - Q / C) / Rr; H += Rr * I * I * hh; Q += I * hh; } return near(H, 0.5, 2e-3); }), '発熱は R によらない（R = 0.3, 2, 7 で数値積分）');
  const tb = block(ex, 't-q');
  ok(tb.rows.every(([x, q, i]) => near(+q, 1 - Math.exp(-x), 1e-3 / Math.max(1, +q)) && Math.abs(+i - Math.exp(-x)) < 6e-4), '表の Q/CV と I/(V/R) は 3 桁で正しい');
  const ge = block(ex, 'g-energy'), bat = series(ge, 0), ht = series(ge, 1), cap = series(ge, 2);
  ok([0.1, 0.69, 1, 3].every(x => near(ht(x) + cap(x), bat(x), 1e-12)), 'グラフ：熱＋コンデンサ＝電池の仕事（いつでも）');
  ok([0.01, 0.1, 0.5, 1, 2, 5, 10].every(x => ht(x) > cap(x)), 'グラフの説明：熱はどの時刻でもコンデンサのエネルギーより大きい（大小は入れ替わらない）');
  ok(/充電中を通じて/.test(ge.caption) && !/はじめのうちは/.test(ge.caption), 'グラフの説明：「はじめのうちは」（入れ替わりを示唆する言い方）を使わない（v0.17.7）');
  const fig = block(ex, 'fig').figure.items;
  ok(fig.some(i => i.kind === 'vector' && i.label === 'I' && i.d[0] > 0) && fig.some(i => i.kind === 'label' && i.tex === '+Q' && i.at[1] > 1.9) && fig.some(i => i.kind === 'label' && i.tex === '-Q' && i.at[1] < 1.9), '回路図：電流 I の矢印（充電の向き）と、上の極板に +Q・下の極板に −Q（v0.17.7）');
}

// ---------------------------------------------------------------- WV-06-003
{
  const ex = load('WV-06-003');
  const rays = block(ex, 'fig-rays').figure.items.filter(i => i.kind === 'ray');
  // 光線を 2×2 の光線行列で独立に追う（移動 [[1,L],[0,1]]、レンズ [[1,0],[-1/f,1]]）
  const track = (r) => {
    let x = r.from[0], y = r.from[1], m = r.slope != null ? r.slope : (r.through[1] - y) / (r.through[0] - x);
    const at = {};
    for (const L of r.lenses) { y += m * (L.x - x); x = L.x; m = -y / L.f + m; }
    return (X) => y + m * (X - x);
  };
  const ys = rays.map(track);
  ok(rays.length === 3 && ys.every(f => near(f(110), 12, 1e-9)), '図の 3 本の光線は x = 110 cm、高さ 12 cm（物体 2 cm の 6 倍・正立）で交わる');
  const r3 = rays.find(r => r.through && r.through[0] === -10);
  const m3 = (r3.through[1] - r3.from[1]) / (r3.through[0] - r3.from[0]), y3 = r3.from[1] + m3 * (0 - r3.from[0]);
  ok(near(y3, -4, 1e-12) && near(m3 - y3 / 10, 0, 1e-12), '3 本目は前の焦点 F₁（x = −10）を通り、レンズ 1 で高さ −4 に当たって、後ろは光軸に平行（傾き 0）');
  const labels = block(ex, 'fig-rays').figure.items.filter(i => i.kind === 'label').map(i => [i.tex, i.at[0]]);
  ok(['F_1', "F_1'", 'F_2', "F_2'"].every((t, k) => labels.some(([tx, x]) => tx === t && Math.abs(x - [-10, 10, 35, 65][k]) <= 2.5)), '焦点のラベル F₁・F₁′・F₂・F₂′ がそれぞれの焦点（x = −10・10・35・65）の近く');
  ok(labels.some(([t]) => /2\.3 倍/.test(t)) && /2\.3 倍/.test(block(ex, 'fig-rays').caption) && near((1000 * block(ex, 'fig-rays').figure.aspect / 28.5) / (1000 / 140), 2.3, 0.05), '縦の拡大（約 2.3 倍）を図の中とキャプションに書き、図の縮尺と合う');
  ok(rays.every(r => near(traceRay(r).points.at(-1)[1], track(r)(r.until), 1e-9)), '図の部品の光線の計算と、行列での計算が一致');
  const y1 = rays.map(r => { let x = r.from[0], y = r.from[1], m = r.slope != null ? r.slope : (r.through[1] - y) / (r.through[0] - x); y += m * (0 - x); m -= y / 10; return y + m * 30; });
  ok(y1.every(v => near(v, -4, 1e-9)), '像 1 は x = 30 cm、高さ −4 cm（2 倍・倒立）');
  // 間隔 L を変えたときの倍率：レンズの公式を 2 回（グラフの式を使わずに）
  const g = series(block(ex, 'g-m'), 0);
  for (const L of [47, 50, 60, 90]) {
    const b1 = 1 / (1 / 10 - 1 / 15), a2 = L - b1, b2 = 1 / (1 / 15 - 1 / a2), m = (-b1 / 15) * (-b2 / a2);
    ok(near(g(L), m, 1e-12), `グラフ：L = ${L} cm の合成倍率 ${m.toFixed(4)}`);
  }
}

// ---------------------------------------------------------------- TD-01-006
{
  const ex = load('TD-01-006');
  const cyc = item(ex, 'fig', 'cycle');
  ok(cycleProblems(cyc).length === 0 && near(cycleWork(cyc), 1, 1e-12), '図のサイクルは整合し、∮p dV = p0V0');
  // 第 1 法則で各過程を独立に（U = 3/2 pV）
  const S = { A: [1, 1], B: [1, 2], C: [2, 2], D: [2, 1] };   // [V, p]
  const leg = (a, b) => { const dU = 1.5 * (S[b][0] * S[b][1] - S[a][0] * S[a][1]); const W = S[a][1] === S[b][1] ? S[a][1] * (S[b][0] - S[a][0]) : 0; return [dU, W, dU + W]; };
  const legs = [leg('A', 'B'), leg('B', 'C'), leg('C', 'D'), leg('D', 'A')];
  const num = (s) => { const m = /\\frac(\d)(\d)/.exec(s); const v = m ? +m[1] / +m[2] : parseFloat(s.replace(/[^\d.\-−]/g, '').replace('−', '-')); return s.includes('-') || s.includes('−') ? -Math.abs(v) : v; };
  const rows = block(ex, 't-q').rows;
  ok(legs.every(([dU, W, Q], i) => near(num(rows[i][2]), dU, 1e-12) && near(num(rows[i][3]), W, 1e-12) && near(num(rows[i][4]), Q, 1e-12)), '表の ΔU・W・Q は第 1 法則の計算と一致');
  const Qin = legs.filter(l => l[2] > 0).reduce((s, l) => s + l[2], 0);
  ok(near(Qin, 6.5, 1e-12) && near(1 / Qin, 2 / 13, 1e-12), 'Q_in = 13/2、効率 = 2/13');
  const curves = block(ex, 'fig').figure.items.filter(i => i.kind === 'curve');
  ok(curves.map(c => c.params.c).join() === '1,2,4', '図の等温線は A・B と D・C の pV');
}

// ---------------------------------------------------------------- TD-01-013
{
  const ex = load('TD-01-013');
  const cyc = item(ex, 'fig', 'cycle'), g = cyc.gamma, R = 1, Cp = g * R / (g - 1);
  ok(cycleProblems(cyc).length === 0, '図の状態は断熱・定圧の式と整合');
  const T = cyc.states.map(([V, p]) => p * V / R);
  ok(near(T[0], 1, 1e-5) && near(T[1], 2, 1e-5) && near(T[2], 4, 1e-5) && near(T[3], 2, 1e-5), '状態の温度は 1・2・4・2（T2 = T4 = √(T1T3)）');
  ok(near(cycleWork(cyc), Cp * (Math.sqrt(4) - 1) ** 2, 1e-4), `∮p dV = C_p(√T3 − √T1)² = ${Cp}`);
  const Qin = Cp * (T[2] - T[1]);
  ok(near(cycleWork(cyc) / Qin, 0.5, 1e-4), '図の場合の効率 = 1 − √(T1/T3) = 0.5');
  // 仕事の最大を数値で探す（W = Qin − Qout を状態の温度から）
  const Wof = (rp) => { const x = rp ** ((g - 1) / g); return Cp * ((4 - x) - (4 / x - 1)); };
  let best = 1, bw = -1; for (let rp = 1; rp <= 128; rp += 0.001) { const w = Wof(rp); if (w > bw) { bw = w; best = rp; } }
  ok(near(best, 4 ** (g / (2 * (g - 1))), 2e-4) && near(best, 11.31, 1e-3), `仕事が最大の圧力比（数値で探索 ${best.toFixed(3)}）= (T3/T1)^{γ/(2(γ−1))}`);
  const gr = block(ex, 'g-w'), w = series(gr, 0), e = series(gr, 1);
  ok([1, 5, 11.31, 60, 128].every(rp => near(w(rp), Wof(rp) / Cp, 1e-5)), 'グラフ：仕事の系列は W/(C_p T1)');
  ok(near(e(128), 0.75, 1e-5) && near(w(128), 0, 1e-4), 'グラフ：r_p = 128 で効率 0.75（カルノー）、仕事 0');
}

console.log(`explain_v017: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
