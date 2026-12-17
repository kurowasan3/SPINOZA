// 物理学ワークベンチの計算の層（js/phys/）の単体テスト：既知の解・収束の次数・保存則・次元・換算
//   「画面が出る」ではなく「物理的に正しい数が出る」ことを確かめる。許容の幅は手法の誤差の理論から決めている。
import { parseUnit, convert, checkDims, checkEquation, dimEq, dim, dimText, sigFigs, roundSig, unitName, NONE } from '../js/phys/units.js';
import { solve, convergence, sample, METHODS } from '../js/phys/ode.js';
import { MODELS, modelById, defaults, customModel, parseParamLines, ellipticK, cumTrapz } from '../js/phys/models.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const throws = (f) => { try { f(); return false; } catch { return true; } };

// ================================================================ 単位と次元
ok(dimEq(parseUnit('N').d, dim(1, 1, -2)) && dimEq(parseUnit('kg m/s^2').d, dim(1, 1, -2)) && dimEq(parseUnit('kg·m·s⁻²').d, dim(1, 1, -2)), 'N = kg·m·s⁻²（3 つの書き方）');
ok(dimEq(parseUnit('J').d, parseUnit('N m').d) && dimEq(parseUnit('W').d, parseUnit('J/s').d), 'J = N·m、W = J/s');
ok(dimEq(parseUnit('Ω').d, parseUnit('V/A').d) && dimEq(parseUnit('F').d, parseUnit('C/V').d) && dimEq(parseUnit('T').d, parseUnit('Wb/m^2').d), 'Ω = V/A、F = C/V、T = Wb/m²');
ok(dimEq(parseUnit('J/(mol K)').d, dim(2, 1, -2, 0, -1, -1)), '括弧：J/(mol K)');
ok(dimEq(parseUnit('m s^-1').d, dim(1, 0, -1)) && dimEq(parseUnit('m2').d, dim(2)) && dimEq(parseUnit('1/s').d, dim(0, 0, -1)), 'm s^-1・m2・1/s');
ok(near(convert(1, 'eV', 'J'), 1.602176634e-19, 1e-15), '1 eV = 1.602176634×10⁻¹⁹ J（定義値）');
ok(near(convert(1, 'atm', 'Pa'), 101325, 1e-15) && near(convert(1, 'bar', 'kPa'), 100, 1e-15), '1 atm = 101325 Pa、1 bar = 100 kPa');
ok(near(convert(60, 'deg', 'rad'), Math.PI / 3, 1e-15), '60° = π/3 rad（どちらも無次元）');
ok(near(convert(72, 'km/h', 'm/s'), 20, 1e-12) && near(convert(1, 'MeV', 'eV'), 1e6, 1e-12) && near(convert(5, 'mm', 'm'), 5e-3, 1e-15), 'km/h・MeV・mm の換算');
ok(near(convert(1, 'kWh'.replace('Wh', 'W h'), 'J'), 3.6e6, 1e-12), '1 kW h = 3.6×10⁶ J');
ok(throws(() => convert(1, 'm', 's')), '次元の違う単位は換算しない（例外）');
ok(throws(() => parseUnit('furlong')), '知らない単位は例外');
ok(near(parseUnit('g').f, 1e-3, 1e-15) && near(parseUnit('mg').f, 1e-6, 1e-15) && near(parseUnit('μs').f, 1e-6, 1e-15), 'g・mg・μs の係数');
ok(near(parseUnit('min').f, 60, 0) && near(parseUnit('ms').f, 1e-3, 1e-15) && near(parseUnit('Pa').f, 1, 0), 'min・ms・Pa を取り違えない');
ok(unitName(dim(1, 1, -2)) === 'N' && unitName(dim(2, 1, -2)) === 'J' && dimText(dim(1, 0, -2)) === 'm·s⁻²', '次元の表示');

const env = { F: 'N', m: 'kg', a: 'm/s^2', x: 'm', v: 'm/s', t: 's', ω: 'rad/s', k: 'N/m', g: 'm/s^2', L: 'm' };
ok(checkEquation('F = m a', env).status === 'ok', 'F = ma は整合');
ok(checkEquation('x = v t + a t', env).status === 'mismatch', 'x = vt + at は不整合（at は速度の次元）');
ok(checkDims('x sin(ω t)', env).status === 'ok', 'sin(ωt) の引数は無次元（ω は rad/s）');
ok(checkDims('sin(x)', env).status === 'mismatch', 'sin(x) で x が長さなら不整合');
ok(checkDims('x + 1', env).status === 'mismatch', '長さ + 1 は不整合');
ok(checkDims('exp(-k t/m)', env).status === 'mismatch' && checkDims('exp(-k t^2/m)', env).status === 'ok', 'exp の引数：kt/m は時間⁻¹ で不整合、kt²/m は無次元で整合');
ok(dimEq(checkDims('sqrt(g/L)', env).dim, dim(0, 0, -1)), '√(g/L) は 1/s');
ok(dimEq(checkDims('x^2', env).dim, dim(2)) && checkDims('x^t', env).status === 'mismatch', 'x² は面積、x^t は不整合（指数に次元）');
const u = checkDims('q E', env);
ok(u.status === 'unknown' && u.vars.includes('q') && u.vars.includes('E'), '次元の決まっていない変数があれば「判定できない」で、整合とは返さない');
ok(checkEquation('E = m c^2', { E: 'J', m: 'kg', c: 'm/s' }).status === 'ok', 'E = mc² は整合');
ok(checkEquation('ħ ω = k_B T', { 'ħ': 'J s', 'ω': '1/s', k_B: 'J/K', T: 'K' }).status === 'ok', 'ħω = k_B T は整合（添字・ħ）');

ok(sigFigs('0.00120') === 3 && sigFigs('1200') === 2 && sigFigs('1.200e3') === 4 && sigFigs('12') === 2, '有効数字の桁の数え方');
ok(roundSig(3.14159, 3) === 3.14 && roundSig(0.0012345, 2) === 0.0012, '有効数字で丸める（表示用）');

// ================================================================ 数値解法
// y' = −y、y(0) = 1、y(1) = e⁻¹：刻みを半分にしたときの誤差の比 = 2^次数
const decay = (t, [y]) => [-y];
for (const [m, p] of [['euler', 1], ['heun', 2], ['rk4', 4]]) {
  const rows = convergence(decay, 0, [1], 1, { method: m, hs: [0.1, 0.05, 0.025, 0.0125], exact: (t) => [Math.exp(-t)] });
  const ord = rows.slice(1).map(r => r.order);
  ok(ord.every(o => Math.abs(o - p) < 0.15), `${METHODS[m].name}：観測した次数 ${ord.map(o => o.toFixed(2)).join('・')} ≈ ${p}`);
}
{
  const s = solve(decay, 0, [1], 5, { method: 'dp45', rtol: 1e-8, atol: 1e-12 });
  const e = Math.max(...s.t.map((t, i) => Math.abs(s.y[i][0] - Math.exp(-t))));
  ok(s.ok && e < 1e-7 && s.rejected >= 0 && s.hmax > s.hmin * 0.99, `適応刻み：許容誤差 1e-8 で最大誤差 ${e.toExponential(1)}（< 1e-7）`);
  const loose = solve(decay, 0, [1], 5, { method: 'dp45', rtol: 1e-3, atol: 1e-6 });
  ok(loose.steps < s.steps, '許容誤差をゆるめると歩数が減る');
}
{
  const r = solve((t, [y]) => [y * y], 0, [1], 2, { method: 'rk4', h: 0.01 });   // y = 1/(1−t)、t = 1 で発散
  ok(!r.ok && r.status === 'nonfinite' && /数でなくなりました/.test(r.reason), '発散する解は ok:false・status nonfinite と理由を返す');
  const r2 = solve((t, [y]) => [y * y], 0, [1], 2, { method: 'dp45' });
  ok(!r2.ok, '適応刻みでも発散は失敗として返す');
  ok(!solve(decay, 0, [1], 1, { method: 'rk4', h: 0 }).ok && !solve(decay, 1, [1], 0, { method: 'rk4', h: 0.1 }).ok, '刻み 0・時刻の逆転は失敗');
  ok(!solve(decay, 0, [1], 1e6, { method: 'euler', h: 1e-3 }).ok, '刻みの数の上限');
}
ok(near(sample({ t: [0, 1], y: [[0], [2]] }, 0.25)[0], 0.5, 1e-15), '線形補間');

// ================================================================ モデル：解析解は運動方程式を満たすか（数値微分の残差）
for (const m of MODELS) {
  const p = defaults(m);
  if (!m.analytic) { ok(typeof m.noAnalytic === 'string' && m.noAnalytic.length > 10, `${m.name}：解析解が無い理由を書いている`); continue; }
  const A = m.analytic(p, m.init);
  const f = m.rhs(p);
  let worst = 0;
  for (const t of [0.3, 1.7, 4.1]) {
    const h = 1e-5, yp = A.f(t + h), ym = A.f(t - h), y = A.f(t);
    const d = yp.map((v, i) => (v - ym[i]) / (2 * h));
    const r = f(t, y);
    worst = Math.max(worst, ...d.map((v, i) => Math.abs(v - r[i]) / Math.max(1, Math.abs(r[i]))));
  }
  const y0 = A.f(0);
  const initOk = y0.every((v, i) => Math.abs(v - m.init[i]) < 1e-12);
  if (A.kind === 'exact') ok(worst < 1e-6 && initOk, `${m.name}：厳密解が方程式と初期条件を満たす（残差 ${worst.toExponential(1)}）`);
  else ok(initOk && A.note.includes('近似'), `${m.name}：近似解は初期条件を満たし、近似と明記`);
}
// 減衰振動の 3 つの場合
for (const b of [0.4, 4, 10]) {   // k=4,m=1 → 臨界は b=4
  const m = modelById.damped, p = { ...defaults(m), b }, A = m.analytic(p, [1, 0.5]);
  const s = solve(m.rhs(p), 0, [1, 0.5], 10, { method: 'rk4', h: 0.001 });
  const e = Math.max(...s.t.map((t, i) => Math.abs(s.y[i][0] - A.f(t)[0])));
  ok(e < 1e-9, `減衰振動 b=${b}（${A.note.match(/（(.*?)の場合/)[1]}）：RK4 と厳密解の差 ${e.toExponential(1)}`);
}
// 強制振動：抵抗なしの共鳴（振幅が t に比例）
{
  const m = modelById.driven, p = { ...defaults(m), b: 0, 'Ω': 2 }, A = m.analytic(p, [0, 0]);
  const s = solve(m.rhs(p), 0, [0, 0], 30, { method: 'rk4', h: 0.001 });
  const e = Math.max(...s.t.map((t, i) => Math.abs(s.y[i][0] - A.f(t)[0])));
  ok(e < 1e-8 && Math.max(...s.y.map(y => Math.abs(y[0]))) > 6, `抵抗なしの共鳴：厳密解（t sin ω₀t）と一致（差 ${e.toExponential(1)}）、振幅が増える`);
  ok(m.theory(p).some(r => /定常状態なし/.test(r.text || '')), '抵抗なしの共鳴では「定常状態なし」と表示');
}
// 強制振動：十分時間がたつと定常振幅に近づく
{
  const m = modelById.driven, p = { ...defaults(m), b: 1 };
  const s = solve(m.rhs(p), 0, [0, 0], 80, { method: 'dp45', rtol: 1e-9, atol: 1e-12 });
  const late = s.y.filter((_, i) => s.t[i] > 60).map(y => Math.abs(y[0]));
  const Ath = m.theory(p).find(r => r.name.startsWith('定常振幅')).value;
  ok(near(Math.max(...late), Ath, 2e-3), `強制振動：定常振幅 ${Math.max(...late).toFixed(5)} ≈ 理論 ${Ath.toFixed(5)}`);
}

// ================================================================ 保存則
{
  const m = modelById.sho, p = defaults(m), E = m.energy(p), E0 = E(0, m.init);
  const T = 2 * Math.PI / Math.sqrt(p.k / p.m);
  const drift = (meth) => {
    const s = solve(m.rhs(p), 0, m.init, 1000 * T, { method: meth, h: 0.05, accel: m.accel(p), n: 1, every: 50 });
    return s.y.map((y, i) => (E(s.t[i], y) - E0) / E0);
  };
  const dv = drift('verlet'), de = drift('euler'), dr = drift('rk4');
  // 速度ベルレのエネルギーのずれは (ω h)²/4 程度で振動し、増え続けない（ω h = 0.1 → 2.5×10⁻³）
  const wh = Math.sqrt(p.k / p.m) * 0.05;
  ok(Math.max(...dv.map(Math.abs)) < 1.2 * wh * wh / 4, `速度ベルレ：1000 周期でエネルギーのずれ ${Math.max(...dv.map(Math.abs)).toExponential(2)}（理論の目安 (ωh)²/4 = ${(wh * wh / 4).toExponential(2)} 以内で有界）`);
  ok(Math.max(...dv.slice(dv.length / 2).map(Math.abs)) < 1.01 * Math.max(...dv.slice(0, dv.length / 2).map(Math.abs)), '速度ベルレ：ずれが時間とともに増え続けない');
  ok(de[de.length - 1] > 1e3, `オイラー法：エネルギーが増え続ける（数値誤差。最後に ${de[de.length - 1].toExponential(1)} 倍のずれ）`);
  ok(dr[dr.length - 1] < 0 && Math.abs(dr[dr.length - 1]) < 1e-2, `RK4：エネルギーがゆっくり減る（${dr[dr.length - 1].toExponential(1)}、散逸的な数値誤差）`);
}
{
  const m = modelById.kepler, p = defaults(m), E = m.energy(p), L = m.extra[0].f(p);
  const s = solve(m.rhs(p), 0, m.init, 10, { method: 'verlet', h: 1e-4, accel: m.accel(p), n: 2, every: 100 });
  const E0 = E(0, m.init), L0 = L(0, m.init);
  const dE = Math.max(...s.y.map((y, i) => Math.abs(E(s.t[i], y) - E0) / Math.abs(E0)));
  const dL = Math.max(...s.y.map((y, i) => Math.abs(L(s.t[i], y) - L0) / Math.abs(L0)));
  ok(dE < 1e-5 && dL < 1e-12, `ケプラー問題（速度ベルレ）：エネルギーのずれ ${dE.toExponential(1)}、角運動量のずれ ${dL.toExponential(1)}（中心力では速度ベルレが L を丸め誤差まで保つ）`);
  // 周期：x が正から負…を数えるのではなく、y が負から正に変わる時刻の間隔
  const Tth = m.theory(p, m.init).find(r => r.name.startsWith('周期')).value;
  const s2 = solve(m.rhs(p), 0, m.init, 5 * Tth, { method: 'dp45', rtol: 1e-10, atol: 1e-12 });
  const cross = [];
  for (let i = 1; i < s2.t.length; i++) if (s2.y[i - 1][1] < 0 && s2.y[i][1] >= 0) {
    const w = -s2.y[i - 1][1] / (s2.y[i][1] - s2.y[i - 1][1]); cross.push(s2.t[i - 1] + w * (s2.t[i] - s2.t[i - 1]));
  }
  const Tnum = (cross[cross.length - 1] - cross[0]) / (cross.length - 1);
  ok(cross.length >= 3 && near(Tnum, Tth, 1e-5), `ケプラーの第 3 法則：数値の周期 ${Tnum.toFixed(6)} ≈ 理論 ${Tth.toFixed(6)} yr`);
  // 円軌道：v = 2π au/yr、半径 1 → 周期 1 yr
  const circ = m.theory(p, [1, 0, 0, 2 * Math.PI]);
  ok(near(circ.find(r => r.name.startsWith('周期')).value, 1, 1e-12) && circ.find(r => r.name === '離心率 e').value < 1e-6, '地球の円軌道：周期 1 年・離心率 0');
}
{
  const m = modelById.coupled, p = defaults(m), E = m.energy(p);
  const s = solve(m.rhs(p), 0, m.init, 200, { method: 'verlet', h: 0.01, accel: m.accel(p), n: 2, every: 10 });
  const E0 = E(0, m.init);
  ok(Math.max(...s.y.map((y, i) => Math.abs(E(s.t[i], y) - E0) / E0)) < 1e-3, '連成振動：エネルギーの保存（速度ベルレ）');
  // うなり：質点 1 の振幅がほぼ 0 になる時刻 = うなりの周期の半分
  const Tb = m.theory(p).find(r => r.name.startsWith('うなり')).value;
  const A = m.analytic(p, m.init);
  const env1 = (t) => Math.max(...[0, 0.5, 1, 1.5, 2, 2.5, 3].map(d => Math.abs(A.f(t + d)[0])));
  ok(env1(Tb / 2 - 1.5) < 0.2 && env1(Tb - 1.5) > 0.8, 'うなり：半周期で質点 1 がほぼ止まり、1 周期で戻る');
}
// 減衰振動：エネルギーの収支 E(t) − ∫P dt = E(0)（台形公式）
{
  const m = modelById.damped, p = defaults(m), E = m.energy(p), Pw = m.power(p);
  const s = solve(m.rhs(p), 0, m.init, 20, { method: 'rk4', h: 0.001 });
  const W = cumTrapz(s.t, s.t.map((t, i) => Pw(t, s.y[i])));
  const bal = Math.max(...s.t.map((t, i) => Math.abs(E(t, s.y[i]) - W[i] - E(0, m.init))));
  ok(bal < 1e-6, `減衰振動のエネルギーの収支：E(t) − ∫(−bv²)dt − E(0) の最大 ${bal.toExponential(1)}`);
  const Es = s.y.map((y, i) => E(s.t[i], y));
  ok(Es.every((e, i) => i === 0 || e <= Es[i - 1] + 1e-12), '減衰振動：エネルギーは増えない');
}
// 振り子：厳密な周期（楕円積分）と数値の周期、小振幅の極限
{
  ok(near(ellipticK(0), Math.PI / 2, 1e-15) && near(ellipticK(Math.sin(Math.PI / 4)), 1.8540746773013719, 1e-13), '完全楕円積分 K(0) = π/2、K(sin 45°) = 1.85407…');
  const m = modelById.pendulum, p = defaults(m);
  for (const th0 of [0.05, 1, 2.5]) {
    const T = m.theory(p, [th0, 0]).find(r => r.name.startsWith('厳密な周期')).value;
    const s = solve(m.rhs(p), 0, [th0, 0], 4 * T, { method: 'dp45', rtol: 1e-11, atol: 1e-13 });
    const c = [];
    for (let i = 1; i < s.t.length; i++) if (s.y[i - 1][1] > 0 && s.y[i][1] <= 0) {   // ω が + → − ：右端で折り返す
      const w = s.y[i - 1][1] / (s.y[i - 1][1] - s.y[i][1]); c.push(s.t[i - 1] + w * (s.t[i] - s.t[i - 1]));
    }
    const Tn = (c[c.length - 1] - c[0]) / (c.length - 1);
    ok(near(Tn, T, 1e-6), `振り子 θ₀=${th0}：数値の周期 ${Tn.toFixed(6)} ≈ 楕円積分 ${T.toFixed(6)} s`);
  }
  const small = m.theory(p, [0.01, 0]);
  ok(near(small.find(r => r.name.startsWith('厳密')).value, small[0].value, 1e-5), '振り子：小振幅で厳密な周期 → 2π√(L/g)');
  ok(m.theory(p, [0, 10]).some(r => /回転運動/.test(r.text || '')), '振り子：エネルギーが大きければ「回転運動」と表示し、往復の周期を出さない');
}
// 放物運動：抵抗なしの極限で放物線、2 次の抵抗は解析解なし、地面で止める
{
  const m = modelById['drag-linear'], p = { ...defaults(m), b: 0 };
  const s = solve(m.rhs(p), 0, m.init, 5, { method: 'rk4', h: 0.001, stop: (t, y) => y[1] < 0 });
  const Rth = 2 * 10 * 10 / 9.8;
  const i = s.t.length - 1, w = s.y[i - 1][1] / (s.y[i - 1][1] - s.y[i][1]);
  const R = s.y[i - 1][0] + w * (s.y[i][0] - s.y[i - 1][0]);
  ok(s.stopped && near(R, Rth, 1e-6), `抵抗なしの飛距離 ${R.toFixed(5)} ≈ 2v_xv_y/g = ${Rth.toFixed(5)} m（地面で止める）`);
  const p2 = defaults(m), A = m.analytic(p2, m.init);
  const s2 = solve(m.rhs(p2), 0, m.init, 2, { method: 'rk4', h: 0.001 });
  ok(Math.max(...s2.t.map((t, k) => Math.abs(s2.y[k][1] - A.f(t)[1]))) < 1e-9, '線形の抵抗：RK4 と厳密解の一致');
  const q = modelById['drag-quadratic'];
  ok(q.analytic === null && /閉じた形/.test(q.noAnalytic), '2 次の抵抗：解析解なしと明記');
  const pq = { ...defaults(q), c: 0.05 }, sq = solve(q.rhs(pq), 0, [0, 200, 0, 0], 60, { method: 'rk4', h: 0.001, stop: (t, y) => y[1] < 0 });
  const vt = q.theory(pq)[0].value;
  ok(near(Math.abs(sq.y[sq.y.length - 1][3]), vt, 1e-3), `2 次の抵抗：落下の速さが終端速度 ${vt.toFixed(3)} m/s に近づく`);
}

// ================================================================ 自分で書く運動方程式
{
  const c = customModel({ accel: '-k/m x', params: 'k = 4 [N/m]\nm = 1 [kg]' });
  ok(c.dimCheck.status === 'ok' && typeof c.accel === 'function', '自作：−(k/m)x は加速度の次元で整合、位置だけの式なので速度ベルレが使える');
  const p = Object.fromEntries(c.params.map(q => [q.key, q.value]));
  const s = solve(c.rhs(p), 0, [1, 0], 3, { method: 'rk4', h: 0.001 });
  ok(Math.abs(s.y[s.y.length - 1][0] - Math.cos(6)) < 1e-10, '自作：単振動の厳密解と一致');
  ok(customModel({ accel: '-k x', params: 'k = 4 [N/m]' }).dimCheck.status === 'mismatch', '自作：−kx（質量で割り忘れ）は次元が合わないと警告');
  ok(customModel({ accel: '-k x - b v + F cos(w t)', params: 'k=4 [1/s^2], b=0.1 [1/s], F=1 [m/s^2], w=2 [rad/s]' }).dimCheck.status === 'ok', '自作：駆動のある式（t・v を含む）も検査できる');
  ok(customModel({ accel: '-x - x^3', params: '', dimensionless: true }).dimCheck.status === 'skipped', '自作：無次元化した式は検査の対象外として扱い、エラーにしない');
  ok(customModel({ accel: '-x - x^3', params: '' }).dimCheck.status === 'mismatch', '自作：次元のある x で x + x³ は不整合');
  ok(throws(() => customModel({ accel: '-k x', params: '' })), '自作：値の決まっていない文字があれば例外');
  ok(throws(() => parseParamLines('k = abc')) && throws(() => parseParamLines('x = 1 [m]')), 'パラメータの行の誤りを例外にする');
ok(!throws(() => parseParamLines('k = 1 [furlong]')) && parseParamLines('k = 1 [furlong]')[0].unitError, '読めない単位は例外にせず、unitError を付ける（v0.14.1：次元は判定できない・計算しない）');
  ok(customModel({ accel: '-k x - b v', params: 'k = 1 [1/s^2], b = 1 [1/s]' }).accel === undefined, '自作：速度を含む式では速度ベルレを使えない');
}

// ================================================================ モデルの定義の整い方
for (const m of MODELS) {
  const okUnits = [...m.params.map(p => p.unit), ...m.state.map(s => s.unit)].every(u => !throws(() => parseUnit(u)));
  ok(okUnits && m.reviewed === false && m.assumptions.length >= 2 && m.tex && m.tags.length, `${m.name}：単位が読める・仮定がある・人の確認前（reviewed:false）`);
  // パラメータの単位から、加速度の次元が状態の次元/時間² になっているか（rhs の数値と次元の対応の確認の代わりに、初期値でのエネルギーの次元は見ない）
  ok(m.state.length === 2 * m.n && m.init.length === m.state.length, `${m.name}：状態の数 = 2 × 位置の成分の数`);
}

console.log(`phys.test: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
