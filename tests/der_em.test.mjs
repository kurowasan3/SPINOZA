// 電磁気学の導出物理（v0.22.3〜）の数学を、数値で独立に確かめる（AI の検算で、人の確認の代わりではない）
//   電磁波の波動方程式：平面波がマクスウェル方程式を満たすのは ω = ck のときだけ、c = 1/√(ε₀μ₀) の値、恒等式 ∇×∇×E = ∇(∇·E) − ∇²E
//   境界条件：既知の解（誘電体球・境界の近くの点電荷の鏡像解）が、導いた条件（Dₙ の連続・Eₜ の連続）を満たす
//   ポインティングの定理：任意のポテンシャルから作った場（ファラデーの法則を自動的に満たす）と、アンペール＝マクスウェルの法則で決まる J で、
//   ∂u/∂t + ∇·S + J·E = 0 が各点で成り立つ（差分で確かめる）
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const D = (id) => JSON.parse(readFileSync(join(ROOT, `content/derivations/${id}.json`), 'utf8'));
const V18 = JSON.parse(readFileSync(join(ROOT, 'content/derivations.json'), 'utf8')).items;

for (const id of ['em-wave-equation', 'interface-conditions', 'poynting-theorem']) {
  const dv = D(id), old = V18.find(x => x.id === id);
  ok(dv.v18 === true && dv.result === old.result && dv.review.status === 'human-checked' && dv.review.human.physics.by === 'Mitoka' && dv.review.human.pedagogy.by === 'Mitoka', `${id}：v0.18 の書き直し・結果の式が同じ・人が確認済み（Mitoka・2027-01-02）`);
}

// 差分の道具：f(x, y, z, t) → 数 の偏微分（中心差分）
const H = 1e-3;
const d = (f, k) => (...a) => { const p = a.slice(), q = a.slice(); p[k] += H; q[k] -= H; return (f(...p) - f(...q)) / (2 * H); };
const V = (fx, fy, fz) => [fx, fy, fz];
const curl = ([Fx, Fy, Fz]) => V((...a) => d(Fz, 1)(...a) - d(Fy, 2)(...a), (...a) => d(Fx, 2)(...a) - d(Fz, 0)(...a), (...a) => d(Fy, 0)(...a) - d(Fx, 1)(...a));
const div = ([Fx, Fy, Fz]) => (...a) => d(Fx, 0)(...a) + d(Fy, 1)(...a) + d(Fz, 2)(...a);
const dt = (F) => F.map(f => d(f, 3));
const at = (F, p) => F.map(f => f(...p));
const PTS = [[0.3, -0.7, 0.2, 0.1], [1.1, 0.4, -0.5, 0.6], [-0.8, 0.9, 1.3, -0.4]];

// ---------------------------------------------------------------- 電磁波の波動方程式
{
  const c0 = 1 / Math.sqrt(8.8541878128e-12 * 1.25663706212e-6);
  ok(Math.abs(c0 - 299792458) / 299792458 < 1e-9, `c = 1/√(ε₀μ₀) = ${c0.toFixed(0)} m/s（光の速さ）`);
  // 単位を c = 1 の系に：ε₀μ₀ = 1。平面波 E = x̂ cos(kz − ωt)、B = ŷ (k/ω) cos(kz − ωt)（ファラデーの法則を満たすように）
  const resid = (k, w) => {
    const E = V((x, y, z, t) => Math.cos(k * z - w * t), () => 0, () => 0);
    const B = V(() => 0, (x, y, z, t) => (k / w) * Math.cos(k * z - w * t), () => 0);
    let r = 0;
    for (const p of PTS) {
      const cE = at(curl(E), p), dB = at(dt(B), p), cB = at(curl(B), p), dE = at(dt(E), p);
      r = Math.max(r, ...cE.map((v, i) => Math.abs(v + dB[i])), ...cB.map((v, i) => Math.abs(v - dE[i])), Math.abs(div(E)(...p)), Math.abs(div(B)(...p)));
    }
    return r;
  };
  ok(resid(2, 2) < 1e-5, `ω = ck の平面波は 4 本のマクスウェル方程式を満たす（残差 ${resid(2, 2).toExponential(1)}）`);
  ok(resid(2, 3) > 0.1, 'ω ≠ ck の平面波はアンペール＝マクスウェルの法則を満たさない（波の速さは c に決まる）');
  // 恒等式 ∇×(∇×F) = ∇(∇·F) − ∇²F を、発散が 0 でない場で
  const F = V((x, y, z) => Math.sin(x * y) + z * z, (x, y, z) => Math.cos(y + 2 * z) * x, (x, y, z) => Math.exp(0.3 * x) * y);
  const lhs = curl(curl(F));
  const lap = (f) => (...a) => [0, 1, 2].reduce((s, k) => s + d(d(f, k), k)(...a), 0);
  const gdiv = [0, 1, 2].map(k => d(div(F), k));
  let worst = 0;
  for (const p of PTS) for (let i = 0; i < 3; i++) worst = Math.max(worst, Math.abs(lhs[i](...p) - (gdiv[i](...p) - lap(F[i])(...p))));
  ok(worst < 1e-4, `恒等式 ∇×(∇×F) = ∇(∇·F) − ∇²F（第 3 段、差 ${worst.toExponential(1)}）`);
}

// ---------------------------------------------------------------- 境界条件
{
  // 一様な電場 E₀ の中の誘電体球（EM-02-004 の既知の解）：球面で Dₙ と Eₜ がつながる
  const E0 = 1.7, a = 0.8, er = 3.5;
  const A = 3 * E0 / (er + 2), Bc = (er - 1) / (er + 2) * E0 * a ** 3;
  let worstN = 0, worstT = 0;
  for (const th of [0.2, 0.9, 1.6, 2.5]) {
    // φ_in = −A r cosθ、φ_out = −E₀ r cosθ + B cosθ / r²
    const ErIn = A * Math.cos(th), EtIn = -A * Math.sin(th);
    const ErOut = E0 * Math.cos(th) + 2 * Bc * Math.cos(th) / a ** 3, EtOut = -E0 * Math.sin(th) + Bc * Math.sin(th) / a ** 3;
    worstN = Math.max(worstN, Math.abs(er * ErIn - ErOut)); worstT = Math.max(worstT, Math.abs(EtIn - EtOut));
  }
  ok(worstN < 1e-12 && worstT < 1e-12, '誘電体球の既知の解が Dₙ の連続（面電荷なし）と Eₜ の連続を満たす');
  // 境界 z = 0 の近くの点電荷の鏡像解（EM-02-012）：q' = (ε₁−ε₂)/(ε₁+ε₂) q、q'' = 2ε₂/(ε₁+ε₂) q
  const e1 = 2, e2 = 5, q = 1, dd = 0.7, qp = (e1 - e2) / (e1 + e2) * q, qpp = 2 * e2 / (e1 + e2) * q;
  const Efield = (Q, zq, eps, x, z) => { const rx = x, rz = z - zq, r3 = Math.hypot(rx, rz) ** 3; return [Q * rx / (4 * Math.PI * eps * r3), Q * rz / (4 * Math.PI * eps * r3)]; };
  let wN = 0, wT = 0;
  for (const x of [0.1, 0.5, 1.3, 3]) {
    const a1 = Efield(q, dd, e1, x, 0), b1 = Efield(qp, -dd, e1, x, 0), E1 = [a1[0] + b1[0], a1[1] + b1[1]];   // z > 0 側（媒質 1）
    const E2 = Efield(qpp, dd, e2, x, 0);                                                                          // z < 0 側（媒質 2）
    wN = Math.max(wN, Math.abs(e1 * E1[1] - e2 * E2[1])); wT = Math.max(wT, Math.abs(E1[0] - E2[0]));
  }
  ok(wN < 1e-12 && wT < 1e-12, '誘電体の境界の近くの点電荷の鏡像解が、Dₙ と Eₜ の連続を満たす');
  // 面電荷があると Dₙ が跳ぶ：一様な面電荷 σ の両側の場 ±σ/2ε₀（真空）
  const s = 0.4, Dup = s / 2, Ddown = -s / 2;
  ok(Math.abs((Dup - Ddown) - s) < 1e-15, '面電荷 σ の両側で D₂ₙ − D₁ₙ = σ（法線は 1 から 2 へ）');
}

// ---------------------------------------------------------------- ポインティングの定理
{
  const eps = 1.8, mu = 0.6;   // 線形・分散なし
  // 任意のポテンシャル φ、A（なめらか）。E = −∇φ − ∂A/∂t、B = ∇×A はファラデーの法則と ∇·B = 0 を自動的に満たす
  const phi = (x, y, z, t) => Math.sin(x + 0.5 * t) * Math.cos(y) + 0.2 * z * t;
  const Av = V((x, y, z, t) => Math.cos(y * z + t), (x, y, z, t) => x * Math.sin(z - 0.3 * t), (x, y, z, t) => Math.exp(0.2 * x) * Math.cos(t + y));
  const E = [0, 1, 2].map(k => (...a) => -d(phi, k)(...a) - d(Av[k], 3)(...a));
  const B = curl(Av);
  const Hf = B.map(f => (...a) => f(...a) / mu), Df = E.map(f => (...a) => eps * f(...a));
  const J = [0, 1, 2].map(i => (...a) => curl(Hf)[i](...a) - d(Df[i], 3)(...a));   // アンペール＝マクスウェルの法則で決まる電流
  const u = (...a) => 0.5 * (eps * E.reduce((s, f) => s + f(...a) ** 2, 0) + B.reduce((s, f) => s + f(...a) ** 2, 0) / mu);
  const S = [0, 1, 2].map(i => (...a) => { const e = E.map(f => f(...a)), h = Hf.map(f => f(...a)); const j = (i + 1) % 3, k = (i + 2) % 3; return e[j] * h[k] - e[k] * h[j]; });
  let worst = 0, scale = 0;
  for (const p of PTS) {
    const lhs = d(u, 3)(...p) + div(S)(...p), je = J.reduce((s, f, i) => s + f(...p) * E[i](...p), 0);
    worst = Math.max(worst, Math.abs(lhs + je)); scale = Math.max(scale, Math.abs(je));
  }
  ok(worst < 1e-4 * Math.max(1, scale), `任意の場で ∂u/∂t + ∇·S = −J·E（差 ${worst.toExponential(1)}、J·E の大きさ ${scale.toFixed(3)}）`);
  // 平面波で S = cu（特別な場合）
  const c = 1 / Math.sqrt(eps * mu), E0 = 1.3;
  const uu = 0.5 * (eps * E0 ** 2 + (E0 / c) ** 2 / mu), SS = E0 * (E0 / c) / mu;
  ok(Math.abs(SS - c * uu) < 1e-12, '平面波では S = cu（媒質中では c = 1/√(εμ)）');
}

console.log(`電磁気学の導出の数値検算：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
