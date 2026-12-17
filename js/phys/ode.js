// 常微分方程式の数値解法（SPINOZA ワークベンチ）
//   dy/dt = f(t, y)（y は数の配列）を t0 から t1 まで解く。
//   手法：euler（1 次）・heun（改良オイラー、2 次）・rk4（4 次）・dp45（ドルマン＝プリンス 5(4)、適応刻み）・
//         verlet（速度ベルレ、2 次のシンプレクティック。加速度が位置だけで決まる系に限る）
//   失敗（発散・NaN・刻みが小さくなりすぎた・手順の数の上限）は ok:false と理由で返し、途中までの結果を「解」として出さない。
// 設計：docs/SPINOZA_INTEGRATED_ENV_PLAN.md 3-5

export const FILE_VERSION = '0.14.0';

export const METHODS = {
  euler: { name: 'オイラー法', order: 1, adaptive: false,
    note: '1 次の精度。刻みを半分にすると誤差もほぼ半分。振動ではエネルギーが増え続ける（数値誤差で、物理の現象ではない）。比較用。' },
  heun: { name: '改良オイラー法（ホイン法）', order: 2, adaptive: false,
    note: '2 次の精度。刻みを半分にすると誤差はほぼ 1/4。' },
  rk4: { name: '4 次のルンゲ＝クッタ法', order: 4, adaptive: false,
    note: '4 次の精度。刻みを半分にすると誤差はほぼ 1/16。長時間ではエネルギーがゆっくりずれる（散逸的）。' },
  dp45: { name: 'ドルマン＝プリンス法 5(4)（適応刻み）', order: 5, adaptive: true,
    note: '5 次の解と 4 次の解の差で 1 歩ごとの誤差を見積もり、許容誤差に収まるよう刻みを変える。許容誤差は 1 歩ごとのもので、全体の誤差はそれより大きくなりうる。' },
  verlet: { name: '速度ベルレ法（シンプレクティック）', order: 2, adaptive: false,
    note: '2 次の精度。加速度が位置だけで決まる系（抵抗・駆動力なし）に限る。エネルギーのずれが長時間でも増え続けない（有界）。' },
};

const bad = (arr) => arr.some(v => !Number.isFinite(v));
const axpy = (y, h, k) => y.map((v, i) => v + h * k[i]);

function fail(out, reason) { out.ok = false; out.reason = reason; return out; }

// f(t, y) → 配列。opts：{ method, h, rtol, atol, maxSteps, accel, n, every, stop }
//   stop(t, y) が true を返したら、その点で止める（地面に着いたなど。out.stopped = true）
//   verlet では accel(t, x) → 加速度の配列、n = 位置の成分の数（y = [x..., v...]）
//   every：何歩ごとに記録するか（固定刻みの長い計算で点を減らす。最後の点は必ず記録）
export function solve(f, t0, y0, t1, opts = {}) {
  const method = opts.method || 'rk4';
  if (!METHODS[method]) throw new Error('知らない手法：' + method);
  const maxSteps = opts.maxSteps || 400000;
  const out = { method, t: [t0], y: [y0.slice()], steps: 0, nfev: 0, rejected: 0, ok: true, reason: null,
    h: opts.h, hmin: Infinity, hmax: 0 };
  const F = (t, y) => { out.nfev++; return f(t, y); };
  if (!(t1 > t0)) return fail(out, '終わりの時刻は始めの時刻より後にしてください');
  if (bad(y0)) return fail(out, '初期条件に数でない値があります');

  if (METHODS[method].adaptive) return dp45(F, t0, y0, t1, opts, out, maxSteps);

  const h0 = opts.h;
  if (!(h0 > 0)) return fail(out, '刻み幅は正の数にしてください');
  const nSteps = Math.ceil((t1 - t0) / h0 - 1e-9);
  if (nSteps > maxSteps) return fail(out, `刻みの数が多すぎます（${nSteps} 歩、上限 ${maxSteps}）。刻み幅を大きくするか、時間を短くしてください`);
  const every = Math.max(1, opts.every || 1);
  let t = t0, y = y0.slice();
  let a = null;   // verlet の加速度（使い回す）
  if (method === 'verlet') {
    if (!opts.accel || !opts.n) return fail(out, '速度ベルレ法は、加速度が位置だけで決まるモデルでしか使えません');
    a = opts.accel(t, y.slice(0, opts.n)); out.nfev++;
  }
  for (let k = 1; k <= nSteps; k++) {
    const h = Math.min(h0, t1 - t);
    let yn;
    if (method === 'euler') yn = axpy(y, h, F(t, y));
    else if (method === 'heun') {
      const k1 = F(t, y), k2 = F(t + h, axpy(y, h, k1));
      yn = y.map((v, i) => v + h / 2 * (k1[i] + k2[i]));
    } else if (method === 'rk4') {
      const k1 = F(t, y), k2 = F(t + h / 2, axpy(y, h / 2, k1)), k3 = F(t + h / 2, axpy(y, h / 2, k2)), k4 = F(t + h, axpy(y, h, k3));
      yn = y.map((v, i) => v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    } else {   // verlet
      const n = opts.n;
      const x = y.slice(0, n), v = y.slice(n);
      const xn = x.map((xi, i) => xi + h * v[i] + h * h / 2 * a[i]);
      const an = opts.accel(t + h, xn); out.nfev++;
      const vn = v.map((vi, i) => vi + h / 2 * (a[i] + an[i]));
      a = an; yn = [...xn, ...vn];
    }
    t = t0 + k * h0 > t1 ? t1 : t0 + k * h0;   // 時刻は足し算の誤差をためない
    y = yn; out.steps++;
    out.hmin = Math.min(out.hmin, h); out.hmax = Math.max(out.hmax, h);
    if (bad(y)) return fail(out, `t = ${+t.toPrecision(4)} で値が発散しました（数でない値・無限大）`);
    if (opts.stop && opts.stop(t, y)) { out.t.push(t); out.y.push(y); out.stopped = true; break; }
    if (k % every === 0 || k === nSteps) { out.t.push(t); out.y.push(y); }
  }
  return out;
}

// ドルマン＝プリンス 5(4)（FSAL）。誤差の尺度は atol + rtol·max(|y|, |y_new|)
const DP = {
  c: [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1],
  a: [[], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
    [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]],
  b: [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84, 0],
  e: [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40],   // 5 次と 4 次の差
};
function dp45(F, t0, y0, t1, opts, out, maxSteps) {
  const rtol = opts.rtol ?? 1e-6, atol = opts.atol ?? 1e-9;
  let t = t0, y = y0.slice(), h = opts.h || (t1 - t0) / 100;
  const hminAllowed = 1e-12 * Math.max(1, Math.abs(t1 - t0));
  let k1 = F(t, y);
  while (t < t1) {
    if (out.steps + out.rejected > maxSteps) return fail(out, `手順の数が上限（${maxSteps}）を超えました。許容誤差をゆるめてください`);
    if (t + h > t1) h = t1 - t;
    const K = [k1];
    for (let s = 1; s < 7; s++) {
      const ys = y.map((v, i) => v + h * DP.a[s].reduce((acc, aij, j) => acc + aij * K[j][i], 0));
      K.push(F(t + DP.c[s] * h, ys));
    }
    const yn = y.map((v, i) => v + h * DP.b.reduce((acc, bj, j) => acc + bj * K[j][i], 0));
    let err = 0;
    for (let i = 0; i < y.length; i++) {
      const e = h * DP.e.reduce((acc, ej, j) => acc + ej * K[j][i], 0);
      const sc = atol + rtol * Math.max(Math.abs(y[i]), Math.abs(yn[i]));
      err = Math.max(err, Math.abs(e) / sc);
    }
    if (!Number.isFinite(err) || bad(yn)) {
      h /= 4; out.rejected++;
      if (h < hminAllowed) return fail(out, `t = ${+t.toPrecision(4)} で値が発散しました（数でない値・無限大）`);
      continue;
    }
    if (err <= 1) {
      t = (t + h >= t1 - 1e-15 * Math.abs(t1)) ? t1 : t + h;
      y = yn; k1 = K[6]; out.steps++;
      out.hmin = Math.min(out.hmin, h); out.hmax = Math.max(out.hmax, h);
      out.t.push(t); out.y.push(y);
      if (opts.stop && opts.stop(t, y)) { out.stopped = true; break; }
    } else out.rejected++;
    const fac = err === 0 ? 5 : Math.min(5, Math.max(0.2, 0.9 * Math.pow(err, -1 / 5)));
    h *= fac;
    if (h < hminAllowed && t < t1) return fail(out, `刻みが小さくなりすぎました（t = ${+t.toPrecision(4)}）。方程式が特異か、硬い（stiff）可能性があります`);
  }
  out.h = null;
  return out;
}

// 解の配列から、時刻 t の値を線形補間で（比較用。点の間隔が粗いと補間の誤差が入る）
export function sample(sol, t) {
  const T = sol.t;
  if (t <= T[0]) return sol.y[0];
  if (t >= T[T.length - 1]) return sol.y[T.length - 1];
  let lo = 0, hi = T.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
  const w = (t - T[lo]) / (T[hi] - T[lo]);
  return sol.y[lo].map((v, i) => v + w * (sol.y[hi][i] - v));
}

// 刻みを変えて誤差を比べる（観測した収束の次数）。exact(t1) が無いときは、刻みを半分にした解との差で見積もる
export function convergence(f, t0, y0, t1, { method = 'rk4', hs, exact = null, accel, n, comp = 0 } = {}) {
  const rows = [];
  const solveEnd = (h) => {
    const s = solve(f, t0, y0, t1, { method, h, accel, n, every: Infinity });
    return s.ok ? s.y[s.y.length - 1][comp] : NaN;
  };
  for (const h of hs) {
    const v = solveEnd(h);
    const ref = exact ? exact(t1)[comp] : solveEnd(h / 2);
    rows.push({ h, value: v, error: Math.abs(v - ref), ref: exact ? 'analytic' : 'half-step' });
  }
  for (let i = 1; i < rows.length; i++) {
    const r0 = rows[i - 1], r1 = rows[i];
    r1.order = (r0.error > 0 && r1.error > 0) ? Math.log(r0.error / r1.error) / Math.log(r0.h / r1.h) : null;
  }
  return rows;
}
