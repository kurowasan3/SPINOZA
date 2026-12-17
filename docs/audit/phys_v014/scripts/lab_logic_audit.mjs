// lab.js の計算部分（opts・solveNow・誤差の見積もり・収支）を同じ式で写して、表示される数の妥当性を調べる
// （lab.js 191-225 行・299-314 行の写し。画面の DOM は使わない）
import { solve, sample, METHODS } from '../../../../js/phys/ode.js';
import { modelById, defaults, cumTrapz } from '../../../../js/phys/models.js';
const log = (...a) => console.log(...a);
function mk(id, over = {}) {
  const M = modelById[id];
  const S = { params: { ...defaults(M), ...(over.params || {}) }, init: over.init || M.init.slice(), tEnd: over.tEnd ?? M.tEnd, method: over.method || 'rk4', h: over.h ?? M.h, rtol: over.rtol ?? 1e-6 };
  const opts = (extra = {}) => {
    const p = S.params, o = { method: S.method, h: S.h, rtol: S.rtol, atol: S.rtol * 1e-3 };
    if (M.accel) { o.accel = M.accel(p); o.n = M.n; }
    if (M.ground != null) o.stop = (t, y) => t > 0 && y[M.ground] < 0;
    if (!METHODS[S.method].adaptive) o.every = Math.max(1, Math.floor(S.tEnd / S.h / 4000));
    return { ...o, ...extra };
  };
  const solveNow = (extra) => {
    const s = solve(M.rhs(S.params), 0, S.init, S.tEnd, opts(extra));
    if (s.ok && s.stopped && M.ground != null && s.t.length > 1) {
      const i = s.t.length - 1, g = M.ground, y0 = s.y[i - 1][g], y1 = s.y[i][g], w = y0 / (y0 - y1);
      s.t[i] = s.t[i - 1] + w * (s.t[i] - s.t[i - 1]);
      s.y[i] = s.y[i - 1].map((v, k) => v + w * (s.y[i][k] - v));
    }
    return s;
  };
  return { M, S, solveNow };
}
// 真の着地点（抵抗 b の線形モデル）：解析解の y=0 を二分法で
function trueLanding(p, ic) {
  const A = modelById['drag-linear'].analytic(p, ic);
  let lo = 1e-9, hi = 50; if (A.f(lo)[1] < 0) return null;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (A.f(m)[1] > 0) lo = m; else hi = m; }
  return { t: lo, y: A.f(lo) };
}
log('--- 1. 地面で止める：着地点の補間の誤差（drag-linear、b=0.5）');
for (const [method, h, tEnd, label] of [['rk4', 0.01, 5, '既定'], ['rk4', 1e-4, 5, 'h=1e-4（every=12）'], ['rk4', 0.001, 400, 'tEnd=400（every=100）'], ['dp45', 0.01, 5, 'dp45 rtol 1e-6'], ['euler', 0.01, 5, 'euler']]) {
  const L = mk('drag-linear', { method, h, tEnd });
  const s = L.solveNow(); const tl = trueLanding(L.S.params, L.S.init);
  const i = s.t.length - 1;
  log(`${label}: 着地時刻 表示 ${s.t[i].toFixed(6)} / 真 ${tl.t.toFixed(6)}（差 ${(s.t[i] - tl.t).toExponential(1)}）、飛距離 ${s.y[i][0].toFixed(6)} / 真 ${tl.y[0].toFixed(6)}（差 ${(s.y[i][0] - tl.y[0]).toExponential(1)}）、直前の記録点との間隔 ${(s.t[i] - s.t[i - 1]).toFixed(4)}`);
  // 表示される「誤差」（厳密解との差の最大）と、補間をしない点での誤差の最大
  const A = L.M.analytic(L.S.params, L.S.init);
  const err = s.t.map((t, k) => Math.abs(s.y[k][0] - A.f(t)[0]));
  log(`    画面の「誤差 最大」${Math.max(...err).toExponential(2)}、最後の点を除いた最大 ${Math.max(...err.slice(0, -1)).toExponential(2)}`);
  const E = L.M.energy(L.S.params), Es = s.t.map((t, k) => E(t, s.y[k]));
  const Etrue = E(0, tl.y);
  log(`    最後の点の力学的エネルギー ${Es[i].toFixed(6)} / 真の着地時 ${Etrue.toFixed(6)}`);
}
log('--- 2. 地面より下から始める（y0 = −1、vy0 = 10 と −10）');
for (const vy of [10, -10]) {
  const L = mk('drag-linear', { init: [0, -1, 10, vy] }); const s = L.solveNow();
  log(`vy0=${vy}: 歩数 ${s.steps}、記録 t = [${s.t.map(t => t.toFixed(4))}]、最後の y = ${s.y.at(-1)[1].toFixed(4)}、x = ${s.y.at(-1)[0].toFixed(4)}`);
}
log('--- 3. 手法の比較（drawConvergence の endVal：every = Infinity）');
for (const method of ['euler', 'rk4']) {
  const L = mk('drag-linear'); L.S.method = method;
  const s = L.solveNow({ method, h: 0.01, every: Infinity });
  log(`${method}: 記録 t = [${s.t.map(t => t.toFixed(4))}]、返る x = ${s.y.at(-1)[0]}（着地点の真の x は ${trueLanding(L.S.params, L.S.init).y[0].toFixed(4)}）`);
}
{ const L = mk('drag-linear'); for (const rt of [1e-3, 1e-9]) { const s = L.solveNow({ method: 'dp45', rtol: rt, atol: rt * 1e-3, every: Infinity }); const tl = trueLanding(L.S.params, L.S.init); const A = L.M.analytic(L.S.params, L.S.init);
  log(`dp45 rtol=${rt}: 着地 t=${s.t.at(-1).toFixed(5)}、表の誤差 |x−A(t)| = ${Math.abs(s.y.at(-1)[0] - A.f(s.t.at(-1))[0]).toExponential(2)}、補間前の最後の 1 歩の長さ ${(s.t.at(-1) - s.t.at(-2)).toFixed(3)}（真の着地 t=${tl.t.toFixed(5)}）`); } }
log('--- 4. 誤差の見積もり（厳密解が無いとき）：画面の値と真の誤差');
for (const [id, method, ic] of [['pendulum', 'dp45', null], ['pendulum', 'rk4', null], ['pendulum', 'euler', null], ['kepler', 'dp45', null], ['drag-quadratic', 'dp45', null]]) {
  const L = mk(id, { method, init: ic || undefined }); const s = L.solveNow();
  const fine = L.solveNow(METHODS[method].adaptive ? { rtol: L.S.rtol / 100, atol: L.S.rtol * 1e-5 } : { h: L.S.h / 2, every: 1 });
  const shown = Math.max(...s.t.map((t, i) => Math.abs(s.y[i][0] - sample(fine, t)[0])));
  // 真の誤差：同じ時刻で、非常に精密な解（dp45 rtol 1e-12 を密に）と比べる
  const refS = solve(L.M.rhs(L.S.params), 0, L.S.init, L.S.tEnd, { method: 'dp45', rtol: 1e-12, atol: 1e-14, stop: L.M.ground != null ? (t, y) => t > 0 && y[L.M.ground] < 0 : undefined });
  let tru = 0;
  for (let i = 0; i < s.t.length - (L.M.ground != null ? 1 : 0); i++) { const r = solve(L.M.rhs(L.S.params), 0, L.S.init, s.t[i] || 1e-300, { method: 'dp45', rtol: 1e-12, atol: 1e-14 }); if (s.t[i] > 0) tru = Math.max(tru, Math.abs(s.y[i][0] - r.y.at(-1)[0])); if (i > 400) break; }
  log(`${id} ${method}: 画面の「誤差 最大」${shown.toExponential(2)}、真の誤差（最初の約 400 点）${tru.toExponential(2)}`);
}
log('--- 5. 厳密解の破線（linspace 800 点）の取り方：長時間での折り返し');
for (const tEnd of [20, 200, 1000]) {
  const w = 2, dt = tEnd / 799; log(`sho ω=2 tEnd=${tEnd}: 破線の点の間隔 ${dt.toFixed(3)} s、1 区間の位相 ${(w * dt).toFixed(2)} rad（π を超えると折り返し）`);
}
log('--- 6. エネルギーの収支のずれ：台形公式の誤差か解の誤差か');
for (const [id, over] of [['damped', {}], ['damped', { method: 'dp45' }], ['driven', {}], ['driven', { tEnd: 1000, h: 0.01 }], ['drag-linear', {}]]) {
  const L = mk(id, over); const s = L.solveNow();
  const E = L.M.energy(L.S.params), Pw = L.M.power(L.S.params);
  const Es = s.t.map((t, i) => E(t, s.y[i])), W = cumTrapz(s.t, s.t.map((t, i) => Pw(t, s.y[i])));
  const bal = Math.max(...Es.map((e, i) => Math.abs(e - W[i] - Es[0])));
  // 解の誤差だけ：同じ点で、厳密解（あれば）の状態でのエネルギーと比べる
  let solE = NaN;
  if (L.M.analytic) { const A = L.M.analytic(L.S.params, L.S.init); solE = Math.max(...s.t.map((t, i) => Math.abs(Es[i] - E(t, A.f(t))))); }
  // 台形公式だけ：厳密解の上で同じ点の台形公式
  let trapOnly = NaN;
  if (L.M.analytic) { const A = L.M.analytic(L.S.params, L.S.init); const Ea = s.t.map(t => E(t, A.f(t))), Wa = cumTrapz(s.t, s.t.map(t => Pw(t, A.f(t)))); trapOnly = Math.max(...Ea.map((e, i) => Math.abs(e - Wa[i] - Ea[0]))); }
  log(`${id} ${JSON.stringify(over)}: 表示の収支のずれ ${bal.toExponential(2)}、うち解の誤差によるエネルギーのずれ ${solE.toExponential(2)}、厳密解でも台形公式だけで出るずれ ${trapOnly.toExponential(2)}（記録点の間隔 ${(s.t[2] - s.t[1]).toFixed(3)}）`);
}
