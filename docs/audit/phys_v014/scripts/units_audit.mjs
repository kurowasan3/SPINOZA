// 単位表・接頭語の曖昧さ・次元の検査の規則
import { parseUnit, convert, checkDims, checkEquation, dimText, sigFigs, fmt } from '../../../../js/phys/units.js';
import { customModel } from '../../../../js/phys/models.js';
const tryU = (s) => { try { const u = parseUnit(s); return `${u.f.toPrecision(10)} ${dimText(u.d)}`; } catch (e) { return 'ERR ' + e.message; } };
console.log('--- 接頭語と単位記号の衝突');
for (const s of ['m', 'mm', 'min', 'mmin', 'ms', 'Pa', 'hPa', 'h', 'T', 'Tm', 'Ts', 'G', 'GG', 'Gs', 'GHz', 'u', 'us', 'um', 'cd', 'mcd', 'mol', 'mmol', 'kmol', 'd', 'dm', 'da', 'dam', 'yr', 'Gyr', 'Myr', 'kyr', 'pc', 'kpc', 'Mpc', 'ly', 'au', 'eV', 'keV', 'kcal', 'kWh', 'kW h', 'L', 'mL', 'μL', 'Torr', 'mTorr', 'atm', 'mbar', 'Da', 'kDa', 'ohm', 'kΩ', 'mrad', '°', 'mdeg', 'nm', 'Å', 'g', 'kg', 'mg', 'Mg', 'ug', 'μg', 'cc', 'ha', 'Hz', 'rpm', 'N m', 'Nm', 'mN']) console.log(`${s.padEnd(6)} → ${tryU(s)}`);
console.log('--- 斜線の解釈');
for (const s of ['J/mol K', 'J/(mol K)', 'W/m K', 'W/(m K)', 'm/s/s', 'kg m/s^2', 'm^2/s', 'm^1/2', 's^-1/2', 'm^-1.5', 'm2/s', 'm s-1', 'kg m2 s-2', '(m/s)^2', '10 m', '1/s^2', 'km/h', 'km/h s', 'm/s²', 'm·s⁻¹', 'N·m', 'm^(1/2)']) console.log(`${s.padEnd(10)} → ${tryU(s)}`);
console.log('--- 定数（期待値は定義値・CODATA 2018 / 2022）');
const chk = [['eV', 1.602176634e-19, '定義値'], ['au', 149597870700, 'IAU 2012 定義値'], ['ly', 9460730472580800, '定義（ユリウス年×c）'], ['pc', 648000 / Math.PI * 149597870700, '定義 648000/π au'],
  ['u', 1.66053906660e-27, 'CODATA 2018（測定値）'], ['u', 1.66053906892e-27, 'CODATA 2022（測定値）'], ['cal', 4.184, '熱化学カロリー'], ['Torr', 101325 / 760, '定義'], ['yr', 31557600, 'ユリウス年'], ['G', 1e-4, 'ガウス→T']];
for (const [s, v, n] of chk) { const f = parseUnit(s).f; console.log(`${s}: ${f} vs ${v}（${n}） 相対差 ${(Math.abs(f - v) / v).toExponential(2)}`); }
console.log('--- 次元の検査の規則');
const env = { x: 'm', v: 'm/s', t: 's', k: 'N/m', m: 'kg', L: 'm', g: 'm/s^2', w: 'rad/s', n: '', q: 'C' };
for (const e of ['abs(x)', '|x|', 'floor(x)', 'sign(x) k/m', 'sqrt(x)', 'x^(1/3)', 'x^n', '2^x', '2^(t w)', 'x^q2', 'e^(-t w)', 'exp(x)', 'log(x/L)', 'log(x)', 'x + 0', '-9.8', 'pi x w^2', 'sin(w t) + 1', 'x^0', '0^x', 'x^(1/0)', 'sqrt(-x)', 'x/0', 'cosh(x)', 'sin^2(w t)', 'sin^x(w t)', '(x, v)']) {
  const r = checkDims(e, env); console.log(`${e.padEnd(14)} → ${r.status}${r.dim ? ' ' + dimText(r.dim) : ''}${r.message ? ' ' + r.message : ''}${r.vars ? ' ' + r.vars : ''}`);
}
console.log('--- checkEquation');
for (const e of ['x = v t', 'x = v t = a', 'E = m c^2', 'x == v t', 'v = sqrt(2 g L)']) { const r = checkEquation(e, { ...env, E: 'J', c: 'm/s', a: 'm/s^2' }); console.log(`${e} → ${r.status} ${r.message || ''}`); }
console.log('--- 自作の式');
for (const [acc, par, xu] of [['-9.8', '', 'm'], ['-g', 'g = 9.8 [m/s^2]', 'm'], ['-w^2 sin(x)', 'w = 3 [1/s]', 'rad'], ['-w^2 x', 'w = 3 [rad/s]', 'deg'], ['-k/m x', 'k = 4 [N/m], m = 1 [kg]', 'cm'], ['-k/m x', 'k = 4 [N/m]\nm = 1 [kg]', 'mm'], ['-mu g sign(v)', 'mu = 0.3 []\ng = 9.8 [m/s^2]', 'm']]) {
  try { const c = customModel({ accel: acc, params: par, xUnit: xu }); console.log(`a = ${acc} [x: ${xu}] (${par.replace(/\n/g, '; ')}) → ${c.dimCheck.status} ${c.dimCheck.message || c.dimCheck.vars || ''}`); }
  catch (e) { console.log(`a = ${acc} → 例外 ${e.message}`); }
}
console.log('--- 有効数字・fmt');
for (const s of ['0', '0.0', '100.', '1.0e3', '-0.050', '1e3', '.5']) console.log(`sigFigs(${s}) = ${sigFigs(s)}`);
console.log(fmt(-0.0001234), fmt(99999.9), fmt(1e5), fmt(NaN), fmt(-Infinity));
