// 熱・統計の導出物理（v0.22.4〜）の数学を、数値で独立に確かめる（AI の検算で、人の確認の代わりではない）
//   C_p − C_V：ファンデルワールス気体で、エントロピーから直接求めた差と TVα²/κ_T が一致。理想気体で R
//   放射の断熱膨張：dU = −p dV を数値積分して T ∝ V^(−1/3)、エントロピー (4/3)aVT³ が一定
//   カノニカル分布：有限の理想気体の熱浴と接した系の厳密な分布が、熱浴を大きくするとボルツマン因子に近づき、ずれが k_B/2C_R の見積もりどおり
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));
const D = (id) => JSON.parse(readFileSync(join(ROOT, `content/derivations/${id}.json`), 'utf8'));
const V18 = JSON.parse(readFileSync(join(ROOT, 'content/derivations.json'), 'utf8')).items;
for (const id of ['cp-minus-cv', 'radiation-adiabatic', 'canonical-distribution']) {
  const dv = D(id), old = V18.find(x => x.id === id);
  ok(dv.v18 === true && dv.result === old.result && dv.review.status === 'human-checked' && dv.review.human.physics.by === 'Mitoka' && dv.review.human.pedagogy.by === 'Mitoka', `${id}：v0.18 の書き直し・結果の式が同じ・人が確認済み（Mitoka・2027-01-02）`);
}

// ---------------------------------------------------------------- C_p − C_V（ファンデルワールス気体 1 mol、C_V 一定）
{
  const R = 8.314, a = 0.364, b = 4.27e-5, Cv = 2.5 * R;
  const p = (T, V) => R * T / (V - b) - a / (V * V);
  const S = (T, V) => Cv * Math.log(T) + R * Math.log(V - b);          // (∂S/∂V)_T = (∂p/∂T)_V = R/(V−b) と C_V から
  const Vof = (T, P) => { let V = R * T / P; for (let i = 0; i < 80; i++) { const f = p(T, V) - P, df = -R * T / (V - b) ** 2 + 2 * a / V ** 3; V -= f / df; } return V; };
  let worst = 0;
  for (const [T, P] of [[300, 1e5], [350, 5e6], [280, 2e6]]) {
    const V = Vof(T, P), h = 1e-3 * T;
    const Cp = T * (S(T + h, Vof(T + h, P)) - S(T - h, Vof(T - h, P))) / (2 * h);   // 定圧でエントロピーを温度で微分
    const alpha = (Vof(T + h, P) - Vof(T - h, P)) / (2 * h) / V, dp = 1e-4 * P;
    const kappa = -(Vof(T, P + dp) - Vof(T, P - dp)) / (2 * dp) / V;
    worst = Math.max(worst, rel(Cp - Cv, T * V * alpha * alpha / kappa));
  }
  ok(worst < 1e-5, `ファンデルワールス気体で、エントロピーから直接求めた C_p − C_V と TVα²/κ_T が一致（相対差 ${worst.toExponential(1)}）`);
  ok(Math.abs(300 * (R * 300 / 1e5) * (1 / 300) ** 2 / (1 / 1e5) - R) < 1e-9, '理想気体で TVα²/κ_T = R（特別な場合）');
}

// ---------------------------------------------------------------- 放射の断熱膨張
{
  const a = 7.5657e-16;
  // 導出とは別の道筋：温度を経由せず、U を V の関数として dU/dV = −p = −U/(3V) を直接数値積分する
  let V = 1, U = a * V * 3000 ** 4; const V1 = 8;
  const n = 200000, dV = (V1 - V) / n;
  for (let i = 0; i < n; i++) {   // RK4：dU/dV = −p = −U/(3V)
    const f = (U, V) => -U / (3 * V);
    const k1 = f(U, V), k2 = f(U + dV / 2 * k1, V + dV / 2), k3 = f(U + dV / 2 * k2, V + dV / 2), k4 = f(U + dV * k3, V + dV);
    U += dV / 6 * (k1 + 2 * k2 + 2 * k3 + k4); V += dV;
  }
  const T1 = (U / (a * V)) ** 0.25;
  ok(rel(T1, 3000 * 8 ** (-1 / 3)) < 1e-9, `dU = −p dV を数値積分すると、体積 8 倍で温度は 1/2（T ∝ V^(−1/3)、T = ${T1.toFixed(3)} K）`);
  ok(rel((4 / 3) * a * V * T1 ** 3, (4 / 3) * a * 1 * 3000 ** 3) < 1e-9, 'エントロピー (4/3)aVT³ が一定（別の確かめ）');
  ok(rel(U, a * 3000 ** 4) / 2 > 0.1, '内部エネルギーは一定でない（膨張で仕事をする：pick の誤りの選択肢）');
}

// ---------------------------------------------------------------- カノニカル分布
{
  // 系 S：エネルギー ε の 1 つの状態。熱浴：単原子理想気体 N 個（状態数 Ω_R(E_R) ∝ E_R^(3N/2)）。E = (3/2) N k T で T を固定
  // 厳密に P(ε)/P(0) = (1 − ε/E)^(3N/2)。ボルツマン因子 e^(−ε/kT) との対数の差を、2 次の見積もり −ε²/(2kT² C_R)（C_R = (3/2)Nk）と比べる
  const kT = 1, eps = 1;
  const rows = [100, 1000, 10000].map(N => {
    const E = 1.5 * N * kT, exact = 1.5 * N * Math.log(1 - eps / E), boltz = -eps / kT, est = -(eps ** 2) / (2 * kT * kT * 1.5 * N);
    return { N, dev: exact - boltz, est };
  });
  ok(rows.every(r => rel(r.dev, r.est) < 0.02), `ボルツマン因子からのずれは −ε²/(2k_BT²C_R) の見積もりどおり（N = 100・1000・10000：${rows.map(r => r.dev.toExponential(2)).join('・')}）`);
  ok(Math.abs(rows[2].dev) < Math.abs(rows[0].dev) / 50, '熱浴を大きくするとボルツマン因子に近づく');
  // Ω_R そのものを 1 次まで展開すると Ω_R(E−ε)/Ω_R(E) ≈ 1 − (3N/2)ε/E = 1 − ε/kT。ε = 2kT で厳密な値（≈ e^−2）と比べる（key の説明）
  { const N = 10000, E = 1.5 * N * kT, e2 = 2 * kT, exact = Math.exp(1.5 * N * Math.log(1 - e2 / E)), lin = 1 - 1.5 * N * e2 / E;
    ok(lin < 0 && exact > 0.13, `Ω_R そのものの 1 次の展開は ε = 2k_BT で負（${lin}）になり、厳密な値 ${exact.toFixed(3)} と合わない：対数を展開する理由`); }
  // 2 準位系（特別な場合）
  const Dl = 0.7; ok(Math.abs(Math.exp(-Dl / kT) / 1 - Math.exp(-Dl)) < 1e-15, '2 準位系で P₁/P₀ = e^(−Δ/k_BT)');
}

console.log(`熱・統計の導出の数値検算：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
