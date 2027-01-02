// 講義 lec-lagrange-equation（AI 作成・人の確認前）の数学を独立に確かめる
//   講義の式を写すのではなく、数値微分・数値積分・楕円積分で別に計算して比べる。
//   （人の物理・数学の確認の代わりではない。AI の検算）
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ellipticK } from '../js/phys/models.js';
import { parseSpec, checkField } from '../js/answer.js';
import { gradeQuiz } from '../js/explain/render.js';
import { flatBlocks } from '../js/explain/validate.js';
import { parse, compile } from '../js/parser.js';
import { checkLearn } from '../tools/check_learn.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const lec = JSON.parse(readFileSync(join(ROOT, 'content/lectures/lec-lagrange-equation.json'), 'utf8'));
const blk = (id) => flatBlocks(lec.blocks).map(([b]) => b).find(b => b.id === id);
const simpson = (f, a, b, n = 2000) => { const h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h); return s * h / 3; };
const d = (f, x, h = 1e-5) => (f(x + h) - f(x - h)) / (2 * h);

// ---------------------------------------------------------------- 検査器を通る
const { report } = checkLearn();
ok(report.length === 0, `講義が検査（スキーマ・意味・数式・data/learn の一致）を通る ${report.map(r => r.path + r.msg).join(' / ')}`);
ok(lec.review.status === 'human-checked' && lec.review.human.physics.by === 'Mitoka' && lec.review.human.pedagogy.by === 'Mitoka' && /version 4/.test(lec.review.human.physics.note) && lec.version === 4, '講義は人が確認済み（2027-01-02、Mitoka の回答を記録、確認した版 4 のまま）');

// ---------------------------------------------------------------- 単振り子：L = ½ml²θ̇² + mgl cosθ から θ̈ = −(g/l) sinθ
{
  const m = 1.7, l = 0.8, g = 9.8;
  const L = (th, w) => 0.5 * m * l * l * w * w + m * g * l * Math.cos(th);
  let worst = 0;
  for (const [th, w] of [[0.3, 0.1], [1.2, -0.7], [2.5, 2.0], [-0.9, 0.4]]) {
    const p = d(x => L(th, x), w);                   // ∂L/∂θ̇（数値）
    const dLdth = d(x => L(x, w), th);               // ∂L/∂θ（数値）
    // d/dt(∂L/∂θ̇) = (∂p/∂θ̇) θ̈ （∂L/∂θ̇ は θ によらない）→ θ̈ = ∂L/∂θ / (∂p/∂θ̇)
    const dp = d(x => d(y => L(th, y), x), w, 1e-3);
    const thdd = dLdth / dp;
    worst = Math.max(worst, Math.abs(thdd - (-(g / l) * Math.sin(th))));
  }
  ok(worst < 1e-5, `単振り子：ラグランジアンを数値微分して出した θ̈ が −(g/l) sinθ と一致（最大の差 ${worst.toExponential(1)}）`);
  ok(/mgl\\cos\\theta/.test(blk('e-pend').steps[1].tex) && /\\sin\\theta/.test(blk('e-pend').steps[2].tex), '講義の例の式（L と運動方程式）');
}

// ---------------------------------------------------------------- 小振幅の近似の範囲：周期のずれ（厳密は楕円積分）
{
  const rel = (th0) => 2 * ellipticK(Math.sin(th0 / 2)) / Math.PI - 1;   // T/T0 − 1
  const r03 = rel(0.3), r1 = rel(1);
  ok(near(r03 * 100, 0.57, 0.02), `θ0 = 0.3 rad の周期のずれ ${(r03 * 100).toFixed(3)}%（講義：約 0.57%）`);
  ok(near(r1 * 100, 6.6, 0.02), `θ0 = 1 rad の周期のずれ ${(r1 * 100).toFixed(2)}%（講義：約 6.6%）`);
  ok(near(r03, 0.3 * 0.3 / 16, 0.03), '小さい振幅では θ0²/16 に近い');
  const a = blk('a-small');
  ok(/0\.57%/.test(a.validity) && /6\.6%/.test(a.validity), '講義の近似の範囲の数値');
  ok(rel(3.1) > 1.5, 'θ0 → π で周期は大きく伸びる（講義の「外れると」）');
}

// ---------------------------------------------------------------- 作用が最小でない例（調和振動子、η = sin(πt/τ)）
{
  const m = 2, w = 1.3, k = m * w * w;
  const formula = (tau) => m * tau / 4 * (Math.PI ** 2 / tau ** 2 - w * w);
  for (const tau of [1.5, Math.PI / w, 4.0]) {
    const eta = (t) => Math.sin(Math.PI * t / tau), etad = (t) => Math.PI / tau * Math.cos(Math.PI * t / tau);
    const num = simpson(t => 0.5 * m * etad(t) ** 2 - 0.5 * k * eta(t) ** 2, 0, tau);
    ok(near(num, formula(tau), 1e-9), `τ = ${tau.toFixed(3)}：2 次の変化の数値積分 ${num.toFixed(6)} と講義の式 ${formula(tau).toFixed(6)}`);
  }
  // 実際の運動 x(t) からずらした経路の作用を直接計算し、τ > π/ω で減ること・τ < π/ω で増えることを確かめる
  const S = (path, pathd, tau) => simpson(t => 0.5 * m * pathd(t) ** 2 - 0.5 * k * path(t) ** 2, 0, tau, 4000);
  for (const [tau, sign] of [[2.0, +1], [3.0, -1]]) {     // π/ω ≈ 2.417
    const A = 0.4, B = 0.7;                                 // x(0)=A, x(τ)=B を満たす解 x = a cos ωt + b sin ωt
    const a = A, b = (B - A * Math.cos(w * tau)) / Math.sin(w * tau);
    const x = (t) => a * Math.cos(w * t) + b * Math.sin(w * t), xd = (t) => -a * w * Math.sin(w * t) + b * w * Math.cos(w * t);
    const e = 0.05, eta = (t) => Math.sin(Math.PI * t / tau), etad = (t) => Math.PI / tau * Math.cos(Math.PI * t / tau);
    const dS = S(t => x(t) + e * eta(t), t => xd(t) + e * etad(t), tau) - S(x, xd, tau);
    ok(Math.sign(dS) === sign && near(dS, e * e * formula(tau), 1e-6), `τ = ${tau}（π/ω = ${(Math.PI / w).toFixed(3)}）：ずらすと作用が ${sign > 0 ? '増える' : '減る'}（ΔS = ${dS.toExponential(3)}）`);
  }
  // 別の方向 η = sin(2πt/τ) では、τ < 2π/ω なら増える（鞍点であることの確かめ）
  const tau = 3.0, eta2 = (t) => Math.sin(2 * Math.PI * t / tau), eta2d = (t) => 2 * Math.PI / tau * Math.cos(2 * Math.PI * t / tau);
  ok(simpson(t => 0.5 * m * eta2d(t) ** 2 - 0.5 * k * eta2(t) ** 2, 0, tau) > 0, 'τ = 3.0 で η = sin(2πt/τ) の方向には作用が増える（最小でも最大でもない鞍点）');
  // 講義のグラフの式 y=(x/4)*(pi^2/x^2-w^2) は m=1 の式と同じ
  const f = compile(parse('(x/4)*(pi^2/x^2-w^2)'));
  ok(near(f({ x: 2.2, w: 1.3 }), (2.2 / 4) * (Math.PI ** 2 / 2.2 ** 2 - 1.69), 1e-12), 'グラフの式は作用の変化（m ε² = 1）');
}

// ---------------------------------------------------------------- 全微分を足しても作用は端点の差だけ変わる
{
  const q = (t) => Math.sin(t) + 0.3 * t * t, qd = (t) => Math.cos(t) + 0.6 * t;
  const F = (qq, t) => qq * qq * t + Math.exp(qq);
  const dFdt = (t) => d(s => F(q(s), s), t, 1e-5);
  const t1 = 0.2, t2 = 1.9;
  const added = simpson(dFdt, t1, t2);
  ok(near(added, F(q(t2), t2) - F(q(t1), t1), 1e-8), `∫dF/dt dt = F(終点) − F(始点)（${added.toFixed(8)}）`);
  ok(qd(1) === Math.cos(1) + 0.6, '（経路の定義の確かめ）');
}

// ---------------------------------------------------------------- 理解度チェックの答え
{
  const gradeExpr = (spec, text) => checkField(parseSpec(spec).parts[0].fields[0], { mode: 'plain', text });
  const q = (id) => blk(id);
  ok(gradeQuiz(q('q-dldx'), '-kx', gradeExpr).ok === true && gradeQuiz(q('q-dldx'), 'k x', gradeExpr).ok === false, '∂L/∂x：−kx は正解、kx は誤り');
  ok(gradeQuiz(q('q-pend'), '-g/l*sin(theta)', gradeExpr).ok === true && gradeQuiz(q('q-pend'), '-(g/l)sinθ', gradeExpr).ok === true, 'θ̈：theta と書いても θ と書いても正解');
  ok(gradeQuiz(q('q-pend'), '-(g/l)θ', gradeExpr).ok === false, 'θ̈：小振幅の近似の式は誤り（問いは厳密な式）');
  ok(gradeQuiz(q('q-dof'), 1).ok === true && q('q-dof').choices[q('q-dof').answer] === '2', '二重振り子の自由度は 2');
  ok(q('q-min').answer === false, '作用は最小とは限らない');
}

console.log(`講義 lec-lagrange-equation の検算：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
