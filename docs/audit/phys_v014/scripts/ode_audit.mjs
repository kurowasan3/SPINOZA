// ODE ソルバーの独立検査
import { solve, convergence, sample } from '../../../../js/phys/ode.js';
const log = (...a) => console.log(...a);
const sho = (t, [x, v]) => [v, -4 * x];               // ω=2
const ex = (t) => [Math.cos(2 * t), -2 * Math.sin(2 * t)];

// 1. DP45 を固定刻みとして使えないので、許容誤差を変えて大域誤差 ~ tol^(5/5)?。代わりに 1 歩の局所誤差の次数を測る
{
  // 1 歩だけ（t1 = h）で誤差 ∝ h^6 になるか
  const errs = [];
  for (const h of [0.2, 0.1, 0.05, 0.025]) {
    const s = solve(sho, 0, [1, 0], h, { method: 'dp45', h, rtol: 1e3, atol: 1e3 }); // 棄却されない
    errs.push([h, Math.abs(s.y.at(-1)[0] - ex(h)[0]), s.steps]);
  }
  log('DP45 1 歩の局所誤差', errs.map(e => e[1].toExponential(2)), '次数', errs.slice(1).map((e, i) => Math.log2(errs[i][1] / e[1]).toFixed(2)));
}
// 2. 固定刻み：最後の時刻・端数の刻み
for (const [T, h] of [[0.3, 0.1], [1, 0.3], [20, 0.05], [1.0000000004, 0.1], [20, 3e10], [20, Infinity]]) {
  const s = solve(sho, 0, [1, 0], T, { method: 'rk4', h });
  log(`rk4 T=${T} h=${h}: ok=${s.ok} steps=${s.steps} 最後の t=${s.t.at(-1)} (T との差 ${(s.t.at(-1) - T).toExponential(2)}) hmin=${s.hmin}`);
}
// 3. every と最後の点・stop
{
  const s = solve(sho, 0, [1, 0], 1, { method: 'rk4', h: 0.1, every: 3 });
  log('every=3 の記録時刻', s.t.map(t => +t.toFixed(3)).join(','));
  const s2 = solve(sho, 0, [1, 0], 1, { method: 'rk4', h: 0.1, every: Infinity });
  log('every=Infinity の記録時刻', s2.t.join(','));
  // stop + every：止まった点の直前に記録された点
  const proj = (t, [x, y, vx, vy]) => [vx, vy, 0, -9.8];
  const s3 = solve(proj, 0, [0, 0, 10, 10], 5, { method: 'rk4', h: 0.001, every: 50, stop: (t, y) => t > 0 && y[1] < 0 });
  log('stop+every=50: 最後の 2 点の時刻', s3.t.slice(-2), '（間隔', (s3.t.at(-1) - s3.t.at(-2)).toFixed(4), '）');
  const s4 = solve(proj, 0, [0, 0, 10, 10], 5, { method: 'rk4', h: 0.001, every: Infinity, stop: (t, y) => t > 0 && y[1] < 0 });
  log('stop+every=Infinity: 記録時刻', s4.t);
}
// 4. dp45 に負の初期刻み
{
  const s = solve(sho, 0, [1, 0], 1, { method: 'dp45', h: -0.1, maxSteps: 2000 });
  log('dp45 h=-0.1: ok=', s.ok, 'reason=', s.reason, 'steps=', s.steps, 'min t=', Math.min(...s.t).toFixed(3), 'last t', s.t.at(-1));
}
// 5. 硬い問題：減衰振動 m=0.1, k=4, b=20（画面のスライダーの範囲内）
{
  const m = 0.1, k = 4, b = 20, f = (t, [x, v]) => [v, (-k * x - b * v) / m];
  for (const meth of ['euler', 'heun', 'rk4']) {
    const s = solve(f, 0, [1, 0], 20, { method: meth, h: 0.05 });
    log(`stiff b=20,m=0.1 ${meth} h=0.05: ok=${s.ok} reason=${s.reason}`);
  }
  const d = solve(f, 0, [1, 0], 20, { method: 'dp45', h: 0.05 });
  log('同 dp45: ok', d.ok, 'steps', d.steps, 'rejected', d.rejected, 'x(20)', d.y.at(-1)[0]);
}
// 6. dp45 の大域誤差と許容誤差（全体の誤差は 1 歩の許容を超えうる、の確認）
for (const rt of [1e-3, 1e-6, 1e-9]) {
  const s = solve(sho, 0, [1, 0], 200, { method: 'dp45', rtol: rt, atol: rt * 1e-3 });
  const e = Math.max(...s.t.map((t, i) => Math.abs(s.y[i][0] - ex(t)[0])));
  log(`dp45 rtol=${rt} T=200: 最大誤差 ${e.toExponential(2)}, steps ${s.steps}, rej ${s.rejected}`);
}
// 7. dp45 の終端：t が t1 ちょうどで終わるか（大きな t1）
for (const T of [1e-3, 7.3, 1e4]) {
  const s = solve((t, [y]) => [-y], 0, [1], T, { method: 'dp45' });
  log(`dp45 T=${T}: 最後の t = ${s.t.at(-1)} (== T: ${s.t.at(-1) === T}) ok=${s.ok}`);
}
// 8. 発散：有限だが巨大な値は ok で返る（Euler の単振動 h=1）
{
  const s = solve(sho, 0, [1, 0], 20, { method: 'euler', h: 1 });
  log('euler sho h=1: ok', s.ok, 'x(20)=', s.y.at(-1)[0].toExponential(2));
}
// 9. 速度ベルレ：accel を与えずに rhs が速度依存でも、accel を渡せば rhs を無視する
{
  const damped = (t, [x, v]) => [v, -4 * x - 1 * v];
  const s = solve(damped, 0, [1, 0], 10, { method: 'verlet', h: 0.01, accel: (t, [x]) => [-4 * x], n: 1 });
  log('verlet は rhs を見ない：減衰の rhs に対し x(10)=', s.y.at(-1)[0].toFixed(4), '（減衰なしの cos20 =', Math.cos(20).toFixed(4), '）');
}
// 10. convergence（ode.js）の観測次数：verlet と half-step 参照
{
  const r = convergence(sho, 0, [1, 0], 5, { method: 'verlet', hs: [0.1, 0.05, 0.025], accel: (t, [x]) => [-4 * x], n: 1, exact: ex });
  log('convergence verlet', r.map(x => x.order?.toFixed(2)));
  const r2 = convergence(sho, 0, [1, 0], 5, { method: 'euler', hs: [0.01, 0.005], exact: null });
  const tr = convergence(sho, 0, [1, 0], 5, { method: 'euler', hs: [0.01, 0.005], exact: ex });
  log('euler 半分刻み参照の誤差 / 真の誤差', r2.map((x, i) => (x.error / tr[i].error).toFixed(3)));
}
