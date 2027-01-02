// 振動・波動の導出物理（v0.22.2〜）の数学を、数値で独立に確かめる（AI の検算で、人の確認の代わりではない）
//   弦の波動方程式：質点をばね（張力）でつないだ弦を、傾きの近似を使わずに数値積分し、パルスの速さが √(T/σ) になることと、振幅が大きいと外れることを確かめる
//   振動数の振幅依存：ẍ + ω₀²x + εx³ = 0 を数値積分して周期を測り、ω₀ + 3εA²/(8ω₀) との差が ε² の程度であることを確かめる
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const D = (id) => JSON.parse(readFileSync(join(ROOT, `content/derivations/${id}.json`), 'utf8'));

// ---------------------------------------------------------------- 弦の波動方程式
{
  const dv = D('string-wave-equation');
  ok(dv.review.status === 'human-checked' && dv.review.human.physics.by === 'Mitoka' && dv.review.human.pedagogy.by === 'Mitoka' && !dv.v18, '弦の波動方程式：新規・人が確認済み（Mitoka・2027-01-02）');
  // N 個の質点（間隔 h、質量 σh）を、2 次元で張力 T の糸でつなぐ。張力は「糸の長さ L0 で T」の伸びない近似の代わりに、
  // 各区間の張力をその方向に T（一定の大きさ）とする：完全に柔らかい弦で、近似 sinθ≈tanθ は使わない
  const speed = (amp) => {
    const N = 800, Lx = 8, h = Lx / N, T = 2.0, sigma = 0.5, m = sigma * h;
    const x = Float64Array.from({ length: N + 1 }, (_, i) => i * h), y = new Float64Array(N + 1), vx = new Float64Array(N + 1), vy = new Float64Array(N + 1);
    const w = 0.25, x0 = 2;
    for (let i = 0; i <= N; i++) { y[i] = amp * Math.exp(-(((x[i] - x0) / w) ** 2)); }
    // 右向きに進むパルス：u = f(x − vt) なので u_t = −v u_x
    const v = Math.sqrt(T / sigma);
    for (let i = 1; i < N; i++) vy[i] = -v * (y[i + 1] - y[i - 1]) / (2 * h);
    const acc = (X, Y, ax, ay) => {
      ax.fill(0); ay.fill(0);
      for (let i = 0; i < N; i++) { const dx = X[i + 1] - X[i], dy = Y[i + 1] - Y[i], L = Math.hypot(dx, dy); const fx = T * dx / L, fy = T * dy / L; ax[i] += fx / m; ay[i] += fy / m; ax[i + 1] -= fx / m; ay[i + 1] -= fy / m; }
      ax[0] = ay[0] = ax[N] = ay[N] = 0;   // 両端は固定
    };
    const ax = new Float64Array(N + 1), ay = new Float64Array(N + 1);
    const dt = 0.2 * h / v, tEnd = 3 / v;   // パルスが 3 だけ進む時間
    acc(x, y, ax, ay);
    for (let t = 0; t < tEnd; t += dt) {   // 速度ベルレ
      for (let i = 0; i <= N; i++) { vx[i] += 0.5 * dt * ax[i]; vy[i] += 0.5 * dt * ay[i]; x[i] += dt * vx[i]; y[i] += dt * vy[i]; }
      acc(x, y, ax, ay);
      for (let i = 0; i <= N; i++) { vx[i] += 0.5 * dt * ax[i]; vy[i] += 0.5 * dt * ay[i]; }
    }
    // パルスの重心（y で重みづけ）の移動
    let s = 0, sx = 0; for (let i = 0; i <= N; i++) { const wgt = Math.max(0, y[i]); s += wgt; sx += wgt * x[i]; }
    return (sx / s - x0) / tEnd / v;   // √(T/σ) に対する比
  };
  const small = speed(0.002), large = speed(0.4);
  ok(Math.abs(small - 1) < 0.01, `傾きの小さいパルスは速さ √(T/σ) で進む（比 ${small.toFixed(4)}）`);
  ok(Math.abs(large - 1) > Math.abs(small - 1) * 3, `振幅が大きい（傾きが 1 に近い）と √(T/σ) から外れる（比 ${large.toFixed(4)}）：破綻する場合の記述`);
  // 近似の大きさ：sinθ と tanθ の差は θ³/2 の程度
  const th = 0.05; ok(Math.abs((Math.tan(th) - Math.sin(th)) - th ** 3 / 2) < 1e-6, '傾きの近似の誤差は θ の 3 次（第 4 段の理由）');
}

// ---------------------------------------------------------------- 振動数の振幅依存
{
  const dv = D('amplitude-dependent-frequency');
  const v18 = JSON.parse(readFileSync(join(ROOT, 'content/derivations.json'), 'utf8')).items.find(x => x.id === dv.id);
  ok(dv.v18 === true && dv.result === v18.result && dv.review.status === 'human-checked' && dv.review.human.physics.by === 'Mitoka' && dv.review.human.pedagogy.by === 'Mitoka', '振動数の振幅依存：v0.18 の書き直し・結果の式が同じ・人が確認済み（Mitoka・2027-01-02）');
  const period = (w0, eps, A) => {
    const f = ([x, v]) => [v, -w0 * w0 * x - eps * x ** 3];
    let s = [A, 0], t = 0; const h = 2e-4; let prev = s;
    for (let i = 0; i < 2e6; i++) {
      const k1 = f(s), k2 = f([s[0] + h / 2 * k1[0], s[1] + h / 2 * k1[1]]), k3 = f([s[0] + h / 2 * k2[0], s[1] + h / 2 * k2[1]]), k4 = f([s[0] + h * k3[0], s[1] + h * k3[1]]);
      prev = s; s = [s[0] + h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), s[1] + h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])]; t += h;
      if (t > 0.5 && prev[1] > 0 && s[1] <= 0) return t - h * s[1] / (s[1] - prev[1]);   // 速度が + から 0 を下に切る：x が最大（1 周期）
    }
    return NaN;
  };
  const w0 = 1.3, A = 1;
  const errs = [0.02, 0.04].map(eps => { const wNum = 2 * Math.PI / period(w0, eps, A); return Math.abs(wNum - (w0 + 3 * eps * A * A / (8 * w0))); });
  ok(errs[0] < 2e-4, `ε = 0.02 で数値の角振動数と ω₀ + 3εA²/(8ω₀) の差 ${errs[0].toExponential(1)}`);
  ok(errs[1] / errs[0] > 3 && errs[1] / errs[0] < 5, `ε を 2 倍にすると差は約 4 倍（誤差は ε² の程度：O(ε²) の記述、比 ${(errs[1] / errs[0]).toFixed(2)}）`);
  const wSoft = 2 * Math.PI / period(w0, -0.03, A);
  ok(wSoft < w0, 'ε < 0（柔らかくなる）では振動が遅くなる（解釈の記述）');
  // cos³ の公式と単振り子の特別な場合
  ok([0.3, 1.1, 2.5].every(t => Math.abs(Math.cos(t) ** 3 - (0.75 * Math.cos(t) + 0.25 * Math.cos(3 * t))) < 1e-14), 'cos³τ = (3/4)cos τ + (1/4)cos 3τ（第 5 段）');
  const pend = (Apend) => { // 振り子の厳密な周期 / T0 = (2/π) K(sin(A/2))
    const k = Math.sin(Apend / 2); let a = 1, b = Math.sqrt(1 - k * k); for (let i = 0; i < 30; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)]; return 1 / a;   // K = π/(2·AGM)
  };
  ok(Math.abs(pend(0.2) - (1 + 0.04 / 16)) < 1e-5, '単振り子の T/T₀ ≈ 1 + A²/16（特別な場合の記述、A = 0.2 rad）');
}

console.log(`振動・波動の導出の数値検算：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
