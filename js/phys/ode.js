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

// 失敗の種類（out.status）：
//   'badinput' 入力が不正（刻み・時刻・初期条件） ／ 'nonfinite' 値が数でなくなった（発散。数値的不安定か、解そのものの発散かは
//   この層では区別しない。workbench.js が別の解き方と比べて区別する） ／ 'hmin' 適応刻みの刻みが下限より小さくなった（許容誤差を
//   満たせない：特異点・硬い問題） ／ 'maxsteps' 手順の数の上限
// 成功：'ok'（t1 まで） ／ 'event'（止める条件に達した。out.event = { t, y }）
function fail(out, status, reason) { out.ok = false; out.status = status; out.reason = reason; return out; }

// 1 歩（固定刻みの手法）。verlet は a（今の加速度）を受け取り、[yn, an] を返す
function stepFixed(method, F, t, y, h, opts, a) {
  if (method === 'euler') return [axpy(y, h, F(t, y))];
  if (method === 'heun') {
    const k1 = F(t, y), k2 = F(t + h, axpy(y, h, k1));
    return [y.map((v, i) => v + h / 2 * (k1[i] + k2[i]))];
  }
  if (method === 'rk4') {
    const k1 = F(t, y), k2 = F(t + h / 2, axpy(y, h / 2, k1)), k3 = F(t + h / 2, axpy(y, h / 2, k2)), k4 = F(t + h, axpy(y, h, k3));
    return [y.map((v, i) => v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]))];
  }
  const n = opts.n, x = y.slice(0, n), v = y.slice(n);   // verlet
  const xn = x.map((xi, i) => xi + h * v[i] + h * h / 2 * a[i]);
  const an = opts.accel(t + h, xn);
  const vn = v.map((vi, i) => vi + h / 2 * (a[i] + an[i]));
  return [[...xn, ...vn], an];
}

// 止める条件（イベント）の位置：前の点 (t, y) から、同じ手法の 1 歩の長さ s を変えて g = 0 になる s を探す
// （イリノイ法。端点の符号が違うことが前提）。位置の誤差は手法の 1 歩の誤差と同じ程度で、補間の誤差は入らない。
function locate(step, g, t, y, hFull, gPrev, gNext) {
  let lo = 0, hi = hFull, glo = gPrev, ghi = gNext, side = 0, ylo = y, yhi = null;
  for (let it = 0; it < 100 && hi - lo > 1e-13 * Math.max(1, Math.abs(t) + hFull); it++) {
    let s = (lo * ghi - hi * glo) / (ghi - glo);
    if (!(s > lo && s < hi)) s = (lo + hi) / 2;
    const ys = step(s), gs = g(t + s, ys);
    if (gs > 0) { lo = s; glo = gs; ylo = ys; if (side === -1) ghi /= 2; side = -1; }
    else { hi = s; ghi = gs; yhi = ys; if (side === 1) glo /= 2; side = 1; }
    if (gs === 0) break;
  }
  return { t: t + hi, y: yhi || step(hi) };
}

// 1 歩の両端では g > 0 でも、途中で条件を満たして通り過ぎた疑いがあるとき（event.cross が真）、
// 同じ手法の短い歩で途中を調べ、g ≤ 0 になる最初の長さを返す（なければ null）
function scanInside(step, g, t, h) {
  const N = 256;
  let prev = 0;
  for (let i = 1; i <= N; i++) {
    const s = h * i / N, ys = step(s);
    if (bad(ys)) return null;
    if (g(t + s, ys) <= 0) return { lo: prev, hi: s, ghi: g(t + s, ys), ylo: step(prev) };
    prev = s;
  }
  return null;
}

// f(t, y) → 配列。opts：{ method, h, rtol, atol, maxSteps, accel, n, every, event, stops }
//   verlet では accel(t, x) → 加速度の配列、n = 位置の成分の数（y = [x..., v...]）
//   every：何歩ごとに記録するか（固定刻みの長い計算で点を減らす。最後の点・イベントの直前の点は必ず記録）
//   event：{ g(t, y) } 。g が正から 0 以下に変わったところで止め、その点を同じ手法の 1 歩で求めて記録する。
//          始めに g < 0 なら 'badinput'。始めに g = 0 なら、g が一度正になってから働く
//          event.cross(y, yn) が真なら、両端で g > 0 でも途中を調べる（ケプラー問題：1 歩で太陽を飛び越す場合）
//   stops：（dp45 だけ）必ず通って記録する時刻の配列（参照解を同じ時刻で比べるため）
export function solve(f, t0, y0, t1, opts = {}) {
  const method = opts.method || 'rk4';
  if (!METHODS[method]) throw new Error('知らない手法：' + method);
  const maxSteps = opts.maxSteps || 400000;
  const out = { method, t: [t0], y: [y0.slice()], steps: 0, nfev: 0, rejected: 0, ok: true, status: 'ok', reason: null,
    h: opts.h, hmin: Infinity, hmax: 0, event: null };
  const F = (t, y) => { out.nfev++; return f(t, y); };
  if (!(t1 > t0)) return fail(out, 'badinput', '終わりの時刻は始めの時刻より後にしてください');
  if (bad(y0)) return fail(out, 'badinput', '初期条件に数でない値があります');
  const ev = opts.event || null;
  let armed = false;
  if (ev) {
    const g0 = ev.g(t0, y0);
    if (!(g0 >= 0)) return fail(out, 'badinput', ev.startMsg || '始めの状態が、止める条件の外にあります');
    armed = g0 > 0;
  }

  if (METHODS[method].adaptive) return dp45(F, t0, y0, t1, opts, out, maxSteps, ev, armed);

  const h0 = opts.h;
  if (!(h0 > 0)) return fail(out, 'badinput', '刻み幅は正の数にしてください');
  const nSteps = Math.ceil((t1 - t0) / h0 - 1e-9);
  if (nSteps > maxSteps) return fail(out, 'maxsteps', `刻みの数が多すぎます（${nSteps} 歩、上限 ${maxSteps}）。刻み幅を大きくするか、時間を短くしてください`);
  const every = Math.max(1, opts.every || 1);
  let t = t0, y = y0.slice();
  let a = null;   // verlet の加速度（使い回す）
  if (method === 'verlet') {
    if (!opts.accel || !opts.n) return fail(out, 'badinput', '速度ベルレ法は、加速度が位置だけで決まるモデルでしか使えません');
    a = opts.accel(t, y.slice(0, opts.n)); out.nfev++;
  }
  let gPrev = ev ? ev.g(t, y) : 0;
  for (let k = 1; k <= nSteps; k++) {
    const h = Math.min(h0, t1 - t);
    const [yn, an] = stepFixed(method, F, t, y, h, opts, a);
    if (method === 'verlet') out.nfev++;
    const tn = t0 + k * h0 > t1 ? t1 : t0 + k * h0;   // 時刻は足し算の誤差をためない
    if (bad(yn)) return fail(out, 'nonfinite', `t = ${+tn.toPrecision(4)} で値が数でなくなりました（無限大・NaN）`);
    if (ev) {
      let gn = ev.g(tn, yn), hEv = h, gPv = gPrev, tE = t, yE = y;
      const aa = a, stepS = (s) => stepFixed(method, F, tE, yE, s, opts, aa)[0];
      if (armed && gn > 0 && ev.cross && ev.cross(y, yn)) {
        const sc = scanInside(stepS, ev.g, t, h);
        if (sc) { hEv = sc.hi; gn = sc.ghi; if (sc.lo > 0) { gPv = ev.g(t + sc.lo, sc.ylo); } }
        if (sc && sc.lo > 0) {   // 途中から探す：始点を sc.lo に進める
          const y1 = sc.ylo, t1s = t + sc.lo;
          if (out.t[out.t.length - 1] !== t) { out.t.push(t); out.y.push(y); }
          const a1 = method === 'verlet' ? opts.accel(t1s, y1.slice(0, opts.n)) : null;
          const e = locate((s) => stepFixed(method, F, t1s, y1, s, opts, a1)[0], ev.g, t1s, y1, sc.hi - sc.lo, gPv, gn);
          out.steps++; out.t.push(e.t); out.y.push(e.y); out.event = e; out.status = 'event';
          return out;
        }
      }
      if (armed && gn <= 0) {
        // 直前の点を必ず記録してから、イベントの点を求める
        if (out.t[out.t.length - 1] !== t) { out.t.push(t); out.y.push(y); }
        const e = locate(stepS, ev.g, t, y, hEv, gPv, gn);
        out.steps++; out.hmin = Math.min(out.hmin, h); out.hmax = Math.max(out.hmax, h);
        out.t.push(e.t); out.y.push(e.y); out.event = e; out.status = 'event';
        return out;
      }
      if (gn > 0) armed = true;
      gPrev = gn;
    }
    t = tn; y = yn; if (an) a = an; out.steps++;
    out.hmin = Math.min(out.hmin, h); out.hmax = Math.max(out.hmax, h);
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
function dpStep(F, t, y, h, k1) {
  const K = [k1];
  for (let s = 1; s < 7; s++) {
    const ys = y.map((v, i) => v + h * DP.a[s].reduce((acc, aij, j) => acc + aij * K[j][i], 0));
    K.push(F(t + DP.c[s] * h, ys));
  }
  const yn = y.map((v, i) => v + h * DP.b.reduce((acc, bj, j) => acc + bj * K[j][i], 0));
  return { yn, K };
}
function dp45(F, t0, y0, t1, opts, out, maxSteps, ev, armed) {
  const rtol = opts.rtol ?? 1e-6, atol = opts.atol ?? 1e-9;
  if (opts.h != null && !(opts.h > 0)) return fail(out, 'badinput', '刻み幅（最初の刻み）は正の数にしてください');
  let t = t0, y = y0.slice(), h = opts.h || (t1 - t0) / 100;
  const hminAllowed = 1e-12 * Math.max(1, Math.abs(t1 - t0));
  const stops = (opts.stops || []).filter(s => s > t0 && s < t1).sort((a, b) => a - b);
  let si = 0;
  let k1 = F(t, y);
  let gPrev = ev ? ev.g(t, y) : 0;
  while (t < t1) {
    if (out.steps + out.rejected > maxSteps) return fail(out, 'maxsteps', `手順の数が上限（${maxSteps}）を超えました。許容誤差をゆるめてください`);
    while (si < stops.length && stops[si] <= t) si++;
    const target = si < stops.length ? stops[si] : t1;
    let hit = false;
    if (t + h >= target) { h = target - t; hit = true; }
    const { yn, K } = dpStep(F, t, y, h, k1);
    let err = 0;
    for (let i = 0; i < y.length; i++) {
      const e = h * DP.e.reduce((acc, ej, j) => acc + ej * K[j][i], 0);
      const sc = atol + rtol * Math.max(Math.abs(y[i]), Math.abs(yn[i]));
      err = Math.max(err, Math.abs(e) / sc);
    }
    if (!Number.isFinite(err) || bad(yn)) {
      h /= 4; out.rejected++;
      if (h < hminAllowed) return fail(out, 'nonfinite', `t = ${+t.toPrecision(4)} の先で値が数でなくなりました（刻みを小さくしても避けられない）`);
      continue;
    }
    if (err <= 1) {
      const tn = hit ? target : t + h;
      if (ev) {
        let gn = ev.g(tn, yn), hEv = h, gPv = gPrev;
        const kk = k1, tt = t, yy = y, stepS = (s) => dpStep(F, tt, yy, s, kk).yn;
        if (armed && gn > 0 && ev.cross && ev.cross(y, yn)) {
          const sc = scanInside(stepS, ev.g, t, h);
          if (sc && sc.lo > 0) {
            const t1s = t + sc.lo, y1 = sc.ylo, k1s = F(t1s, y1);
            const e = locate((s) => dpStep(F, t1s, y1, s, k1s).yn, ev.g, t1s, y1, sc.hi - sc.lo, ev.g(t1s, y1), sc.ghi);
            out.steps++; out.t.push(e.t); out.y.push(e.y); out.event = e; out.status = 'event'; out.h = null;
            return out;
          }
          if (sc) { hEv = sc.hi; gn = sc.ghi; }
        }
        if (armed && gn <= 0) {
          const e = locate(stepS, ev.g, t, y, hEv, gPv, gn);
          out.steps++; out.hmin = Math.min(out.hmin, h); out.hmax = Math.max(out.hmax, h);
          out.t.push(e.t); out.y.push(e.y); out.event = e; out.status = 'event'; out.h = null;
          return out;
        }
        if (gn > 0) armed = true;
        gPrev = gn;
      }
      t = tn; y = yn; k1 = K[6]; out.steps++;
      out.hmin = Math.min(out.hmin, h); out.hmax = Math.max(out.hmax, h);
      out.t.push(t); out.y.push(y);
      if (opts.stop && opts.stop(t, y)) { out.stopped = true; break; }
    } else out.rejected++;
    const fac = err === 0 ? 5 : Math.min(5, Math.max(0.2, 0.9 * Math.pow(err, -1 / 5)));
    h *= fac;
    if (h < hminAllowed && t < t1) return fail(out, 'hmin', `刻みが下限より小さくなり、許容誤差を満たせません（t = ${+t.toPrecision(4)}）。特異点に近いか、硬い（stiff）問題の可能性があります`);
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
