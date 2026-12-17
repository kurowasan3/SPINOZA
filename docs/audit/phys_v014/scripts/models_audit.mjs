// モデルの数値的な検査：境界の場合・理論値・不適切なパラメータでの出力
import { solve } from '../../../../js/phys/ode.js';
import { modelById as M, defaults, ellipticK, cumTrapz } from '../../../../js/phys/models.js';
const log = (...a) => console.log(...a);
const ref = (m, p, y0, T) => solve(m.rhs(p), 0, y0, T, { method: 'dp45', rtol: 1e-12, atol: 1e-14 });
const maxDiff = (m, p, y0, T) => { const A = m.analytic(p, y0), s = ref(m, p, y0, T); return Math.max(...s.t.map((t, i) => Math.abs(s.y[i][0] - A.f(t)[0]))); };

log('--- 減衰振動：臨界の前後（k=4,m=1 → b_c=4）');
for (const rel of [-1e-6, -1e-8, -1e-9, -2e-9, 0, 2e-9, 1e-8, 1e-6]) {
  const p = { m: 1, k: 4, b: 4 * (1 + rel) };
  log(`b=4(1${rel >= 0 ? '+' : ''}${rel})`, M.damped.analytic(p, [1, 0.5]).note.slice(3, 12), '解析−数値 最大', maxDiff(M.damped, p, [1, 0.5], 10).toExponential(1));
}
log('--- 強制振動：共鳴付近・b 極小');
for (const [b, W] of [[0, 2], [0, 2 * (1 + 1e-13)], [0, 2 * (1 + 2e-12)], [0, 2 * (1 + 1e-9)], [1e-12, 2], [1e-15, 2], [0, 1.5]]) {
  const p = { ...defaults(M.driven), b, 'Ω': W };
  log(`b=${b} Ω=${W}: 解析−数値 最大 ${maxDiff(M.driven, p, [0.3, -0.2], 60).toExponential(1)}`);
}
log('--- 楕円積分 K(k) と AGM（mpmath の値は python で別に計算）');
for (const k of [0, 0.5, 0.9, 0.99, 0.999999, 1 - 1e-12]) log(`K(${k}) = ${ellipticK(k).toPrecision(16)}`);
log('--- 振り子の理論値：境界');
const pend = M.pendulum, pp = defaults(pend);
for (const ic of [[Math.PI, 0], [Math.PI - 1e-9, 0], [4, 0], [0, 2 * Math.sqrt(9.8)], [0, 2 * Math.sqrt(9.8) * (1 - 1e-12)], [-7, 0]]) {
  const rows = pend.theory(pp, ic);
  log(`θ0=${ic[0]}, ω0=${ic[1]}:`, rows.map(r => `${r.name.slice(0, 10)}=${r.text ?? r.value}`).join(' | '));
}
{ // θ0 = π, ω0 = 0：数値解はどうなるか
  const s = solve(pend.rhs(pp), 0, [Math.PI, 0], 20, { method: 'rk4', h: 0.02 });
  log('θ0=π の数値解 θ(20)=', s.y.at(-1)[0], '（不安定な平衡点にとどまる。回転運動ではない）');
}
log('--- ケプラー：境界と不適切な値');
const kep = M.kepler, kp = defaults(kep), GM = kp.GM;
for (const ic of [[1, 0, 0, Math.sqrt(2 * GM)], [1, 0, 0, Math.sqrt(2 * GM) * (1 + 1e-15)], [1, 0, 0, 0], [0, 0, 0, 5], [1, 0, 0, 2 * Math.PI], [1, 0, 0, 1e-8]]) {
  const rows = kep.theory(kp, ic);
  log(`init ${ic.map(v => +v.toPrecision(6))}:`, rows.map(r => `${r.name.split(' ')[0]}=${r.text ?? (+r.value.toPrecision(6))}`).join(' | '));
}
for (const GMx of [0, -10]) log(`GM=${GMx}:`, kep.theory({ GM: GMx }, kep.init).map(r => `${r.name.split(' ')[0]}=${r.text ?? r.value}`).join(' | '));
{ // 原点を通る（L=0）軌道：数値解は ok で返るか
  for (const meth of ['rk4', 'verlet']) {
    const s = solve(kep.rhs(kp), 0, [1, 0, 0, 0], 3, { method: meth, h: 0.001, accel: kep.accel(kp), n: 2 });
    const E = kep.energy(kp); const E0 = E(0, [1, 0, 0, 0]);
    log(`L=0 (落下) ${meth}: ok=${s.ok} reason=${s.reason} 最後 r=${s.ok ? Math.hypot(s.y.at(-1)[0], s.y.at(-1)[1]).toFixed(3) : '-'} E/E0−1 最大=${s.ok ? Math.max(...s.y.map((y, i) => Math.abs(E(0, y) / E0 - 1))).toExponential(1) : '-'}`);
  }
  const d = solve(kep.rhs(kp), 0, [1, 0, 0, 0], 3, { method: 'dp45', rtol: 1e-6, atol: 1e-9 });
  log('L=0 dp45: ok', d.ok, d.reason);
  // 近い衝突（L 極小）
  const s = solve(kep.rhs(kp), 0, [1, 0, 0, 0.05], 3, { method: 'rk4', h: 0.001 });
  const E = kep.energy(kp), E0 = E(0, [1, 0, 0, 0.05]);
  log('L=0.05 rk4 h=0.001: ok', s.ok, 'E のずれ 最大', Math.max(...s.y.map(y => Math.abs(E(0, y) / E0 - 1))).toExponential(1));
}
log('--- 不適切なパラメータでの理論値・解析解（画面にそのまま出る値）');
const show = (id, p, ic) => {
  const m = M[id], P = { ...defaults(m), ...p }, y0 = ic || m.init;
  const th = m.theory(P, y0).map(r => `${r.name.split(/[ =（]/)[0]}=${r.text ?? r.value}`).join(' | ');
  let an = '-';
  if (m.analytic) { const A = m.analytic(P, y0); an = A.f(1).map(v => +(+v).toPrecision(4)).join(','); }
  const s = solve(m.rhs(P), 0, y0, m.tEnd, { method: 'rk4', h: m.h });
  log(`${id} ${JSON.stringify(p)}: 数値 ok=${s.ok}${s.ok ? '' : '(' + s.reason.slice(0, 20) + ')'} | 解析 f(1)=${an} | 理論 ${th}`);
};
show('sho', { m: 0 }); show('sho', { m: -1 }); show('sho', { k: -4 }); show('sho', { k: 0 }); show('sho', { k: 0 }, [1, 0.5]);
show('damped', { b: -0.4 }); show('damped', { m: -1 });
show('driven', { b: -0.2 }); show('driven', { m: 0 });
show('pendulum', { L: 0 }); show('pendulum', { g: -9.8 }); show('pendulum', { L: -1 });
show('drag-linear', { b: -0.5 }); show('drag-linear', { m: 0 }); show('drag-quadratic', { c: -0.05 });
show('coupled', { k_c: -3 }); show('coupled', { m: 0 });
log('--- 連成振動：うなりの周期とエネルギーの行き来');
{
  const m = M.coupled, p = defaults(m), A = m.analytic(p, m.init);
  const Tb = m.theory(p).find(r => r.name.startsWith('うなり')).value;
  const E1 = (t) => { const y = A.f(t); return 0.5 * p.m * y[2] ** 2 + 0.5 * p.k * y[0] ** 2; };
  // 質点 1 のエネルギーが最小になる時刻（0 < t < 1.2 Tb）
  let best = [Infinity, 0];
  for (let t = 1; t < 1.2 * Tb; t += 0.001) { const w = Math.max(...[0, 0.3, 0.6, 0.9, 1.2, 1.5].map(d => E1(t + d))); if (w < best[0]) best = [w, t]; }
  log(`うなりの周期 Tb=${Tb.toFixed(3)} s。質点 1 のエネルギー最小（全部が質点 2 へ）≈ t=${best[1].toFixed(2)} s = ${(best[1] / Tb).toFixed(2)} Tb → 1 往復（1→2→1）は Tb`);
}
