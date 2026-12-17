// DP45 の棄却の多さの原因を切り分ける（atol の比・成長率の上限）
import { solve } from '../../../../js/phys/ode.js';
const sho = (t, [x, v]) => [v, -4 * x];
for (const [rt, at] of [[1e-6, 1e-9], [1e-6, 1e-6], [1e-6, 1e-12], [1e-3, 1e-6], [1e-8, 1e-11]]) {
  const s = solve(sho, 0, [1, 0], 200, { method: 'dp45', rtol: rt, atol: at });
  console.log(`rtol=${rt} atol=${at}: steps ${s.steps} rejected ${s.rejected} (${(100 * s.rejected / (s.steps + s.rejected)).toFixed(1)}%)`);
}
