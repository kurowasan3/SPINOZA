// 記号微分と「ラグランジアン → 運動方程式」（js/calc/diff.js、v0.20.5〜）の単体テスト
//   期待値は、数値微分・別に手で解いた運動方程式・ワークベンチのモデルの加速度と比べる（記号の結果を写さない）
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, compile } from '../js/parser.js';
import { d, dt, normalize, eomFromLagrangian, checkAgainstNumeric, texDots, Unsupported } from '../js/calc/diff.js';
import { modelById, defaults } from '../js/phys/models.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const katex = createRequire(import.meta.url)(join(ROOT, 'vendor/katex.min.js'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const at = (ast, sc) => compile(ast)(sc);
const texOk = (ast) => { try { katex.renderToString(texDots(ast), { throwOnError: true, strict: 'ignore' }); return true; } catch (e) { return false; } };

// ---------------------------------------------------------------- 微分の規則：数値微分と比べる
const exprs = ['x^3 - 2x + 1', 'sin(x)cos(x)', 'e^(2x)', 'x e^(-x^2)', 'ln(x^2+1)', 'sqrt(1+x^2)', '(x+1)/(x^2+3)', 'tan(x)', 'x^x', '2^x', 'sinh(x)cosh(x)', 'atan(x)', 'asin(x/2)', 'a x^2 + b x + c', 'cos(w x + p)'];
for (const s of exprs) {
  const e = parse(s), de = d(e, 'x');
  const sc = { x: 0.73, a: 1.3, b: -0.4, c: 2, w: 1.7, p: 0.2 };
  const h = 1e-6, num = (at(e, { ...sc, x: sc.x + h }) - at(e, { ...sc, x: sc.x - h })) / (2 * h);
  ok(near(at(de, sc), num, 1e-6) && near(at(normalize(de), sc), num, 1e-6) && texOk(normalize(de)), `d/dx(${s}) が数値微分と一致（正規形も）`);
}
ok(at(d(parse('a x^2'), 'a'), { x: 3, a: 7 }) === 9, '別の文字についての偏微分（∂/∂a (a x²) = x²）');
ok(at(normalize(parse('16 m l^2/16')), { m: 2, l: 3 }) === 18 && texDots(normalize(parse('16 m l^2/16'))) === '{l}^{2}m', '正規形：係数がまとまる（16 m l²/16 → l² m）');
ok(texDots(normalize(parse("m x'^2/2"))) === '\\frac{m{\\dot{x}}^{2}}{2}', '表示：速度は ẋ、係数 1/2 は分数');
let threw = null; try { d(parse('floor(x)'), 'x'); } catch (e) { threw = e; }
ok(threw instanceof Unsupported && /floor/.test(threw.message), '微分できない関数は「対応していません」');

// ---------------------------------------------------------------- 全微分 d/dt
{
  const e = parse("x^2 y' + t x'"), r = dt(e, ['x', 'y']);
  // d/dt(x² y' + t x') = 2x x' y' + x² y'' + x' + t x''
  const sc = { x: 0.8, "x'": -0.3, "x''": 1.1, y: 0.5, "y'": 0.7, "y''": -0.9, t: 1.6 };
  ok(near(at(r, sc), 2 * 0.8 * -0.3 * 0.7 + 0.64 * -0.9 + -0.3 + 1.6 * 1.1), '全微分：座標・速度・時刻についての連鎖律');
}

// ---------------------------------------------------------------- ラグランジアン → 運動方程式（手で解いた式と比べる）
const rnd = (() => { let s = 11; return () => { s = (s * 16807) % 2147483647; return 0.4 + 1.2 * s / 2147483647; }; })();
const cases = [
  { L: "m l^2 θ'^2/2 + m g l cos θ", q: ['θ'], acc: (s) => -s.g / s.l * Math.sin(s['θ']), name: '単振り子' },
  { L: "m x'^2/2 - k x^2/2", q: ['x'], acc: (s) => -s.k / s.m * s.x, name: '調和振動子' },
  { L: "m x'^2/2 - m g x", q: ['x'], acc: (s) => -s.g, name: '自由落下' },
  { L: "m (x'^2 + 2 x' V cos(w t)) /2 - k x^2/2", q: ['x'], acc: (s) => -s.k / s.m * s.x + s.V * s.w * Math.sin(s.w * s.t), name: '時間に陽によるラグランジアン（動く座標系）' },
  { L: "e^(a t) (m x'^2/2 - k x^2/2)", q: ['x'], acc: (s) => -s.a * s["x'"] - s.k / s.m * s.x, name: '減衰を表すラグランジアン（e^{at} 倍）' },
  { L: "m (l^2 θ'^2 + 2 l θ' A w cos(w t) cos θ)/2 + m g l cos θ", q: ['θ'], acc: (s) => (-s.g * Math.sin(s['θ']) + s.A * s.w * s.w * Math.sin(s.w * s.t) * Math.cos(s['θ'])) / s.l, name: '支点が水平に振動する振り子' },
];
for (const c of cases) {
  const r = eomFromLagrangian(c.L, c.q), ck = checkAgainstNumeric(r);
  let worst = 0;
  for (let k = 0; k < 5; k++) {
    const s = { t: rnd() };
    for (const v of r.params) s[v] = rnd();
    for (const q of c.q) { s[q] = rnd(); s[q + "'"] = rnd() - 1; }
    worst = Math.max(worst, Math.abs(at(r.accel, s) - c.acc(s)));
  }
  ok(ck.ok && worst < 1e-9 && texOk(r.accel) && r.rows.every(x => texOk(x.eq) && texOk(x.p) && texOk(x.f)), `${c.name}：加速度が手で解いた式と一致（差 ${worst.toExponential(1)}）・数値微分と照合・TeX で描ける`);
}
ok(texDots(eomFromLagrangian("m l^2 θ'^2/2 + m g l cos θ", ['θ']).accel) === '-\\frac{g\\sin \\theta}{l}', '単振り子の表示：θ̈ = −g sinθ / l');

// 2 自由度：動く楔の上の物体（L は AM-01-001 と同じ形）。運動方程式の連立を数値で解いて、楔の加速度の既知の式と比べる
{
  const r = eomFromLagrangian("(m+M) X'^2/2 + m X' s' cos α + m s'^2/2 + m g s sin α", ['X', 's']);
  ok(r.rows.length === 2 && r.accel === null && checkAgainstNumeric(r).ok, '2 自由度：式を 2 本出し（加速度について解くのは 1 自由度だけ）、数値微分と照合');
  // 式は X'' と s'' について 1 次：係数行列を数値で作って解く
  const sc = { m: 1.2, M: 3.1, g: 9.8, 'α': 0.5, "X'": 0, "s'": 0, X: 0, s: 0, t: 0 };
  const E = r.rows.map(x => compile(x.eq));
  const val = (i, xa, sa) => E[i]({ ...sc, "X''": xa, "s''": sa });
  const a11 = val(0, 1, 0) - val(0, 0, 0), a12 = val(0, 0, 1) - val(0, 0, 0), b1 = -val(0, 0, 0);
  const a21 = val(1, 1, 0) - val(1, 0, 0), a22 = val(1, 0, 1) - val(1, 0, 0), b2 = -val(1, 0, 0);
  const det = a11 * a22 - a12 * a21, Xdd = (b1 * a22 - a12 * b2) / det;
  const want = -sc.m * sc.g * Math.sin(sc['α']) * Math.cos(sc['α']) / (sc.M + sc.m * Math.sin(sc['α']) ** 2);   // 楔の加速度（斜面を下る向きを正とした s に対応）
  ok(near(Xdd, want, 1e-9), `動く楔：連立を解いた楔の加速度 ${Xdd.toFixed(6)} が既知の式 ${want.toFixed(6)} と一致`);
}

// 極座標：遠心力の項と角運動量（カード polar-free-particle と同じ）
{
  const r = eomFromLagrangian("m (r'^2 + r^2 φ'^2)/2", ['r', 'φ']);
  const s = { m: 1.3, r: 0.7, "r'": 0.2, "r''": 0, 'φ': 1, "φ'": 0.9, "φ''": 0, t: 0 };
  ok(near(at(r.rows[0].eq, { ...s, "r''": s.r * s["φ'"] ** 2 }), 0, 1e-12), '極座標：r̈ = r φ̇² で r の式が 0');
  ok(near(at(r.rows[1].p, s), s.m * s.r ** 2 * s["φ'"]) && at(r.rows[1].f, s) === 0, '極座標：p_φ = m r² φ̇、∂L/∂φ = 0（循環座標）');
}

// ワークベンチのモデル（pendulum）の加速度と一致：L は糸の長さ、m は消える
{
  const m = modelById.pendulum, p = defaults(m);
  const r = eomFromLagrangian("m l^2 θ'^2/2 + m g l cos θ", ['θ']);
  let worst = 0;
  for (const th of [0.1, 1.0, 2.5]) worst = Math.max(worst, Math.abs(at(r.accel, { g: p.g, l: p.L, m: 1, 'θ': th, "θ'": 0.3, t: 0 }) - m.accel(p)(0, [th, 0.3])[0]));
  ok(worst < 1e-12, 'ワークベンチの振り子のモデルの加速度と一致');
}

// ---------------------------------------------------------------- 扱えない入力は理由を出す（誤った結果を出さない）
const err = (L, q) => { try { eomFromLagrangian(L, q); return null; } catch (e) { return e.message; } };
ok(/2 次の項を含まない/.test(err("m x^2 + x'", ['x'])), '速度について 1 次のラグランジアン（解けない）');
ok(/1 文字/.test(err("m x'^2", ['xy'])), '座標は 1 文字');
ok(/座標「q」も速度「q'」もありません/.test(err("m x'^2/2", ['q'])), 'ラグランジアンに無い座標');
ok(/速度ではありません/.test(err("m x'^2/2 + y'", ['x'])), '座標に入っていない速度');
ok(err("m x'^2/2 - k x^2/2", ['x']) === null, '（正しい入力は通る）');

console.log(`記号微分・ラグランジアンから運動方程式：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
