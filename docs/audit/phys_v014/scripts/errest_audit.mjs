// 「誤差の見積もり」（厳密解なし）の画面の値と、全区間の真の誤差の比較（lab.js 222-223 行の写し）
import { solve, sample, METHODS } from '../../../../js/phys/ode.js';
import { modelById, defaults } from '../../../../js/phys/models.js';
for (const [id, method] of [['pendulum', 'dp45'], ['pendulum', 'rk4'], ['pendulum', 'euler'], ['kepler', 'dp45'], ['kepler', 'rk4'], ['drag-quadratic', 'dp45'], ['drag-quadratic', 'rk4']]) {
  const M = modelById[id], p = defaults(M), rtol = 1e-6, h = M.h, T = M.tEnd;
  const o = { method, h, rtol, atol: rtol * 1e-3, every: METHODS[method].adaptive ? undefined : Math.max(1, Math.floor(T / h / 4000)) };
  if (M.accel) { o.accel = M.accel(p); o.n = M.n; }
  const stop = M.ground != null ? (t, y) => t > 0 && y[M.ground] < 0 : undefined;
  const run = (x) => { const s = solve(M.rhs(p), 0, M.init, T, { ...o, stop, ...x });
    if (s.ok && s.stopped) { const i = s.t.length - 1, g = M.ground, a = s.y[i - 1][g], b = s.y[i][g], w = a / (a - b); s.t[i] = s.t[i - 1] + w * (s.t[i] - s.t[i - 1]); s.y[i] = s.y[i - 1].map((v, k) => v + w * (s.y[i][k] - v)); } return s; };
  const s = run({}), fine = run(METHODS[method].adaptive ? { rtol: rtol / 100, atol: rtol * 1e-5 } : { h: h / 2, every: 1 });
  const shown = Math.max(...s.t.map((t, i) => Math.abs(s.y[i][0] - sample(fine, t)[0])));
  // 真の誤差：各記録時刻まで高精度で解き直す（最後の着地の補間点は除く）
  let tru = 0; const N = s.t.length - (stop ? 1 : 0), stepI = Math.max(1, Math.floor(N / 300));
  for (let i = 1; i < N; i += stepI) { const r = solve(M.rhs(p), 0, M.init, s.t[i], { method: 'dp45', rtol: 1e-12, atol: 1e-15 }); tru = Math.max(tru, Math.abs(s.y[i][0] - r.y.at(-1)[0])); }
  console.log(`${id} ${method}: 画面の「誤差 最大」${shown.toExponential(2)}、真の誤差の最大（全区間・最大 300 点）${tru.toExponential(2)}、比 ${(shown / tru).toFixed(2)}`);
}
