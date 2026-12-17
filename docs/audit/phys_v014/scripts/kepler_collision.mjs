// 原点を通る軌道（L = 0）：刻みを小さくしても「ずれ」は減らない（数値誤差ではなく特異点）
import { solve } from '../../../../js/phys/ode.js';
import { modelById, defaults } from '../../../../js/phys/models.js';
const m = modelById.kepler, p = defaults(m), E = m.energy(p), ic = [1, 0, 0, 0], E0 = E(0, ic);
for (const h of [1e-3, 1e-4, 1e-5]) {
  const s = solve(m.rhs(p), 0, ic, 3, { method: 'rk4', h, every: 10 });
  console.log(`rk4 h=${h}: ok=${s.ok} 最後の r=${s.ok ? Math.hypot(s.y.at(-1)[0], s.y.at(-1)[1]).toExponential(2) : '-'} |E/E0−1| 最大=${s.ok ? Math.max(...s.y.map(y => Math.abs(E(0, y) / E0 - 1))).toExponential(1) : s.reason}`);
}
