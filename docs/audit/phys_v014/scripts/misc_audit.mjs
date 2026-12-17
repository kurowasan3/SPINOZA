// その他：dp45 の hmin（最後の端数の刻みが入る）・速度ベルレの位相空間・ケプラーの双曲線での注記
import { solve } from '../../../../js/phys/ode.js';
import { modelById, defaults } from '../../../../js/phys/models.js';
for (const T of [20, 20.0000001, 7]) {
  const m = modelById.sho, p = defaults(m);
  const s = solve(m.rhs(p), 0, m.init, T, { method: 'dp45', h: 0.05, rtol: 1e-6, atol: 1e-9 });
  const hs = s.t.slice(1).map((t, i) => t - s.t[i]);
  console.log(`sho dp45 T=${T}: 表示の hmin=${s.hmin.toExponential(2)}、最後の刻み ${hs.at(-1).toExponential(2)}、最後を除いた最小 ${Math.min(...hs.slice(0, -1)).toExponential(2)}`);
}
// 抵抗なし共鳴の判定が厳密な b === 0 だけ：b = 1e-15 で「厳密解」がずれる（models_audit.mjs の結果の再確認）
{
  const m = modelById.driven, p = { ...defaults(m), b: 1e-15, 'Ω': 2 };
  const A = m.analytic(p, [0, 0]); const s = solve(m.rhs(p), 0, [0, 0], 60, { method: 'dp45', rtol: 1e-12, atol: 1e-14 });
  console.log('driven b=1e-15 Ω=ω₀：t=60 で 厳密解', A.f(60)[0].toFixed(4), '数値', s.y.at(-1)[0].toFixed(4), '理論の定常振幅', m.theory(p).find(r => r.name.startsWith('定常振幅')).value.toExponential(2));
}
