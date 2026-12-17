// 自作の式：単位の換算係数が数値計算に入らないこと（次元の検査は「整合」）を確かめる
import { customModel } from '../../../../js/phys/models.js';
import { solve } from '../../../../js/phys/ode.js';
import { parseUnit, dimText } from '../../../../js/phys/units.js';
const run = (acc, par, xUnit, T, init = [0, 0]) => {
  const c = customModel({ accel: acc, params: par, xUnit });
  const p = Object.fromEntries(c.params.map(q => [q.key, q.value]));
  const s = solve(c.rhs(p), 0, init, T, { method: 'rk4', h: 0.001 });
  return { dim: c.dimCheck.status, x: s.y.at(-1)[0] };
};
// 自由落下 1 s：x = −g t²/2 = −4.9 m = −490 cm
let r = run('-g', 'g = 9.8 [m/s^2]', 'm', 1); console.log(`x 単位 m ：次元 ${r.dim}、x(1) = ${r.x.toFixed(4)}（期待 −4.9 m）`);
r = run('-g', 'g = 9.8 [m/s^2]', 'cm', 1); console.log(`x 単位 cm：次元 ${r.dim}、x(1) = ${r.x.toFixed(4)} cm（期待 −490 cm）`);
r = run('-g', 'g = 980 [cm/s^2]', 'm', 1); console.log(`g を cm/s² で、x 単位 m：次元 ${r.dim}、x(1) = ${r.x.toFixed(4)} m（期待 −4.9 m）`);
r = run('-F/m', 'F = 1 [N]\nm = 500 [g]', 'm', 1); console.log(`m を g で：次元 ${r.dim}、x(1) = ${r.x.toFixed(6)} m（期待 −1 m：a = 2 m/s²）`);
// 角度を deg で：振り子 a = −(g/L) sin x
r = run('-g/L sin(x)', 'g = 9.8 [m/s^2]\nL = 1 [m]', 'deg', 0.5, [30, 0]);
const ref = run('-g/L sin(x)', 'g = 9.8 [m/s^2]\nL = 1 [m]', 'rad', 0.5, [30 * Math.PI / 180, 0]);
console.log(`振り子 x 単位 deg、x0 = 30：次元 ${r.dim}、x(0.5) = ${r.x.toFixed(4)} deg（期待 ${(ref.x * 180 / Math.PI).toFixed(4)} deg）`);
console.log('--- 単位の「^(」の読み取り');
for (const s of ['m^(1/2)', 's^(-2)', 'm^(2)', 'm ^2', 'm^ 2', 'm^s', 'm^', 'kg^(1/2) m']) { try { const u = parseUnit(s); console.log(`${s} → 係数 ${u.f}、次元 ${dimText(u.d)}`); } catch (e) { console.log(`${s} → 例外 ${e.message}`); } }
