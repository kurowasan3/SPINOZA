// 物理ワークベンチの計算（v0.14.1）：入力の検査 → 数値解 → 状態の判定 → 誤差の見積もり → 保存量・収支 → 手法の比較
//   画面（js/lab.js）はこの結果を表示するだけ。単体テスト：tests/phys_regress.test.mjs
//   独立監査（docs/audit/phys_v014/）の C1〜C3・M1〜M7 への対応をここにまとめた。
import { solve, METHODS } from './ode.js';
import { checkInputs } from './models.js';

export const FILE_VERSION = '0.14.1';

// 結果の状態。ok:true のものだけ数値解を「結果」として表示する
export const STATUS = {
  ok: { ok: true, label: '計算できた' },
  event: { ok: true, label: '止める条件に達した' },
  invalid: { ok: false, label: '入力が有効範囲の外' },
  blocked: { ok: false, label: '計算しない（単位が読めない）' },
  unstable: { ok: false, label: '数値的に不安定' },
  blowup: { ok: false, label: '解の発散・特異点' },
  tolerance: { ok: false, label: '許容誤差を満たせない' },
  limit: { ok: false, label: '計算の上限に達した' },
};
// 実軸上の安定の目安 |λ|h（線形の試験方程式 y' = λy、λ < 0）。振動（虚軸）ではオイラー・ホインは どの h でも振幅が増える
export const STABILITY = { euler: 2, heun: 2, rk4: 2.785, verlet: 2 };
const DRIFT_WARN = 1e-2;   // 保存量の相対的なずれがこれを超えたら「数値解が信頼できない」と警告

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

function baseOpts(M, S, p) {
  const o = { method: S.method, h: S.h, rtol: S.rtol, atol: S.rtol * 1e-3 };
  if (M.accel && S.method === 'verlet') { o.accel = M.accel(p); o.n = M.n; }
  if (M.eventFor) o.event = M.eventFor(p);
  if (!METHODS[S.method].adaptive) o.every = Math.max(1, Math.floor(S.tEnd / S.h / 4000));
  return o;
}

// 仕事率 P があるモデルは、W = ∫P dt を状態に足して同じ手法で一緒に解く（M6：台形公式の誤差を入れない）
function rhsWithWork(M, p) {
  const f = M.rhs(p);
  if (!M.power) return { f, aug: false };
  const P = M.power(p);
  return { f: (t, y) => { const s = y.slice(0, -1); return [...f(t, s), P(t, s)]; }, aug: true };
}

// 高精度の参照解（適応刻み）。times の時刻をちょうど通って記録する（補間の誤差を入れない。M5）
export function referenceSolve(M, p, init, tEnd, times, rtol = 1e-11) {
  const o = { method: 'dp45', rtol, atol: rtol * 1e-3, stops: times, maxSteps: 2000000 };
  if (M.eventFor) o.event = M.eventFor(p);
  return solve(M.rhs(p), 0, init, tEnd, o);
}

function failStatus(sol) {
  return { badinput: 'invalid', nonfinite: 'blowup', hmin: 'tolerance', maxsteps: 'limit' }[sol.status] || 'blowup';
}

export function runModel(M, S) {
  const p = S.params, R = { status: 'ok', warnings: [], issues: [], theory: [] };
  if (M.blocked) return { ...R, status: 'blocked', message: M.blocked };
  const issues = checkInputs(M, p, S.init);
  if (!(S.tEnd > 0)) issues.push({ key: 't', msg: '終わりの時刻は正の値にしてください' });
  if (!METHODS[S.method].adaptive && !(S.h > 0)) issues.push({ key: 'h', msg: '刻み幅は正の値にしてください' });
  if (issues.length) return { ...R, status: 'invalid', issues, message: issues.map(i => i.msg).join(' ') };

  // 固定刻みの安定の目安（線形化した系の |λ|h。目安であり保証ではない）
  if (!METHODS[S.method].adaptive && M.eig) {
    const lh = M.eig(p) * S.h, lim = STABILITY[S.method];
    if (lh > lim) R.warnings.push({ kind: 'stability', msg: `|λ|h ≈ ${+lh.toPrecision(3)} が、この手法の安定の目安（${lim}）を超えています。数値的に不安定になる（物理と関係なく値が発散する）おそれがあります。刻みを小さくするか、適応刻みを使ってください` });
  }

  const { f, aug } = rhsWithWork(M, p);
  const y0 = aug ? [...S.init, 0] : S.init.slice();
  const o = baseOpts(M, S, p);
  if (o.event && aug) { const g = o.event.g; o.event = { ...o.event, g: (t, y) => g(t, y.slice(0, -1)) }; }
  if (o.accel && aug) { const a = o.accel; o.accel = a; }
  let sol;
  try { sol = solve(f, 0, y0, S.tEnd, o); } catch (e) { return { ...R, status: 'invalid', message: e.message }; }

  if (!sol.ok) {
    let st = failStatus(sol), message = sol.reason;
    // 固定刻みで値が発散したら、適応刻みで解き直して「数値的な不安定」と「解そのものの発散」を区別する（M7）
    if (sol.status === 'nonfinite' && !METHODS[S.method].adaptive) {
      const chk = solve(M.rhs(p), 0, S.init, S.tEnd, { method: 'dp45', rtol: 1e-8, atol: 1e-11, event: M.eventFor ? M.eventFor(p) : undefined, maxSteps: 1000000 });
      if (chk.ok) {
        st = 'unstable';
        message = `${sol.reason}。同じ条件を適応刻みで解くと終わりまで有限の値で解けるので、これは数値的な不安定（刻み h = ${S.h} がこの手法には大きすぎる）で、物理の発散ではありません。刻みを小さくするか、適応刻みを使ってください。`;
      } else {
        const tf = chk.t[chk.t.length - 1];
        message = `${sol.reason}。適応刻みでも t ≈ ${+tf.toPrecision(4)} より先へ進めないので、解そのものがそこで発散するか、方程式に特異点がある可能性があります（物理的に発散するのか、モデルが成り立たなくなるのかは、式から確かめてください）。`;
      }
    } else if (sol.status === 'nonfinite' || sol.status === 'hmin') {
      message = `${sol.reason}。解そのものが発散するか、方程式に特異点がある可能性があります。`;
    }
    // 理論値は入力が有効なら出してよい（数値解とは独立）
    return { ...R, status: st, message, theory: theoryRows(M, p, S.init) };
  }

  // 成功：W の成分を外す
  const ys = aug ? sol.y.map(y => y.slice(0, -1)) : sol.y;
  const W = aug ? sol.y.map(y => y[y.length - 1]) : null;
  R.sol = { ...sol, y: ys };
  R.W = W;
  R.status = sol.status === 'event' ? 'event' : 'ok';
  if (sol.status === 'event') R.event = { ...o.event, g: undefined, t: sol.event.t, y: ys[ys.length - 1] };
  R.analytic = M.analytic ? M.analytic(p, S.init) : null;
  R.theory = theoryRows(M, p, S.init);
  R.err = errorEstimate(M, p, S, R);
  R.energy = energyCheck(M, p, R);
  if (R.energy && R.energy.drift != null && R.energy.driftMax > DRIFT_WARN)
    R.warnings.push({ kind: 'drift', msg: `保存されるはずの量の相対的なずれが ${+R.energy.driftMax.toPrecision(2)} と大きく、この数値解は信頼できません。刻みを小さくするか、適応刻みを使ってください` });
  return R;
}

function theoryRows(M, p, y0) {
  const rows = M.theory ? M.theory(p, y0) : [];
  const out = [];
  let dropped = 0;
  for (const r of rows) {
    if (r.text != null) out.push(r);
    else if (finite(r.value)) out.push(r);
    else dropped++;
  }
  if (dropped) out.push({ name: '注意', text: `有限の値にならない理論値が ${dropped} 個あり、表示していません（この条件では式が当てはまりません）`, warn: true });
  return out;
}

// 誤差の見積もり。厳密解があればその差。無ければ高精度の参照解との差（同じ時刻で比べる）。
// 止める条件の点（着地・衝突）は、時刻そのものがずれるので、時刻と位置の差を別に出す。
function errorEstimate(M, p, S, R) {
  const { sol } = R, n = M.n;
  const posErr = (a, b) => Math.max(...a.slice(0, n).map((v, i) => Math.abs(v - b[i])));
  const last = sol.t.length - 1;
  const idx = sol.t.map((_, i) => i).filter(i => !(R.event && i === last));
  if (R.analytic && R.analytic.kind === 'exact') {
    const out = { kind: 'exact', how: '厳密解との差（位置の成分の最大）', t: idx.map(i => sol.t[i]), e: idx.map(i => posErr(sol.y[i], R.analytic.f(sol.t[i]))) };
    out.max = Math.max(0, ...out.e);
    if (R.event) {
      const te = trueEventTime(M, p, S, R.analytic);
      if (te != null) out.event = { dt: R.event.t - te.t, dx: posErr(R.event.y, te.y), how: '厳密解の上の止める点（二分法）との差' };
    }
    return out;
  }
  const rtolRef = Math.min(1e-11, (S.rtol || 1e-6) / 1000);
  const times = idx.map(i => sol.t[i]);
  const ref = referenceSolve(M, p, S.init, S.tEnd, times, rtolRef);
  if (!ref.ok) return { kind: 'none', how: `高精度の参照解が求まらないため、誤差を見積もれません（${ref.reason}）` };
  const byT = new Map(ref.t.map((t, i) => [t, ref.y[i]]));
  const e = [], tt = [];
  for (const i of idx) { const r = byT.get(sol.t[i]); if (r) { tt.push(sol.t[i]); e.push(posErr(sol.y[i], r)); } }
  const out = { kind: 'reference', how: `高精度の参照解（適応刻み、相対許容誤差 ${rtolRef.toExponential(0)}）との差。参照解の誤差を含む見積もりで、保証された上界ではない`, t: tt, e, max: Math.max(0, ...e) };
  if (S.method === 'dp45' && S.rtol <= 1e-10) out.how += '（参照解の許容誤差が計算の許容誤差と近いので、見積もりは粗い）';
  if (R.event && ref.status === 'event') out.event = { dt: R.event.t - ref.event.t, dx: posErr(R.event.y, ref.event.y), how: '参照解の止める点との差' };
  return out;
}

// 厳密解の上で止める条件の時刻を二分法で（g は厳密解の関数として連続。数値解とは独立）
function trueEventTime(M, p, S, A) {
  if (!M.eventFor) return null;
  const g = M.eventFor(p).g;
  const N = 4000;
  let tPrev = 0, gPrev = g(0, A.f(0)), armed = gPrev > 0;
  for (let k = 1; k <= N; k++) {
    const t = S.tEnd * k / N, gt = g(t, A.f(t));
    if (armed && gt <= 0) {
      let lo = tPrev, hi = t;
      for (let it = 0; it < 200; it++) { const m = (lo + hi) / 2; if (g(m, A.f(m)) > 0) lo = m; else hi = m; }
      return { t: hi, y: A.f(hi) };
    }
    if (gt > 0) armed = true;
    tPrev = t; gPrev = gt;
  }
  return null;
}

// 保存量・エネルギーの収支
function energyCheck(M, p, R) {
  if (!M.energy) return null;
  const { sol } = R, E = M.energy(p);
  const Es = sol.t.map((t, i) => E(t, sol.y[i])), E0 = Es[0];
  const out = { E: Es, E0, expect: M.energyExpect };
  if (M.energyExpect === 'const') {
    out.drift = Es.map(e => (e - E0) / Math.abs(E0 || 1));
    out.driftMax = Math.max(...out.drift.map(Math.abs));
    out.extra = (M.extra || []).map(x => {
      const f = x.f(p), v = sol.t.map((t, i) => f(t, sol.y[i]));
      const d = v.map(q => (q - v[0]) / Math.abs(v[0] || 1));
      return { key: x.key, name: x.name, drift: d, max: Math.max(...d.map(Math.abs)) };
    });
    for (const x of out.extra) if (x.max > out.driftMax) out.driftMax = x.max;
  }
  if (R.W) {
    // 収支 E(t) − W(t) − E(0)：W は同じ手法で解いたので、ずれは数値解の誤差だけ（台形公式は使わない）
    out.balance = Es.map((e, i) => e - R.W[i] - E0);
    out.balanceMax = Math.max(...out.balance.map(Math.abs));
    out.balanceScale = Math.max(Math.abs(E0), ...R.W.map(Math.abs));
  }
  return out;
}

// ---------------------------------------------------------------- 手法の比較（C2）
// 止める条件のあるモデルは、止める点（着地・衝突）の時刻と位置で比べる。無ければ終わりの時刻の位置で比べる。
// 基準：厳密解があればそれ（止める点は厳密解の上で二分法）、無ければ適応刻みの高精度の解。
export function compareMethods(M, S) {
  const p = S.params;
  if (M.blocked || checkInputs(M, p, S.init).length) return null;
  const A = M.analytic ? M.analytic(p, S.init) : null;
  const exact = A && A.kind === 'exact' ? A : null;
  const ev = M.eventFor ? M.eventFor(p) : undefined;
  const endOf = (o) => {
    const s = solve(M.rhs(p), 0, S.init, S.tEnd, { ...o, event: ev, every: Infinity, maxSteps: 2000000 });
    if (!s.ok) return null;
    const y = s.y[s.y.length - 1];
    return { t: s.t[s.t.length - 1], x: y[0], event: s.status === 'event', steps: s.steps, nfev: s.nfev };
  };
  // 基準
  let ref = null, refHow;
  const hp = endOf({ method: 'dp45', rtol: 1e-12, atol: 1e-15 });
  if (!hp) return { error: '基準の解が求まりません' };
  if (hp.event) {
    const te = exact ? trueEventTime(M, p, S, exact) : null;
    ref = te ? { t: te.t, x: te.y[0], event: true } : hp;
    refHow = te ? '厳密解の上の止める点（二分法）' : '適応刻み（相対許容誤差 1e-12）の解の止める点';
  } else {
    ref = exact ? { t: S.tEnd, x: exact.f(S.tEnd)[0], event: false } : hp;
    refHow = exact ? '厳密解' : '適応刻み（相対許容誤差 1e-12）の解';
  }
  const quantity = ref.event ? `止める点（${ev.label}）の ${M.state[0].key} と時刻` : `t = ${+S.tEnd.toPrecision(4)} の ${M.state[0].key}`;
  const methods = Object.keys(METHODS).filter(k => !METHODS[k].adaptive && (k !== 'verlet' || M.accel));
  const hs = [S.h, S.h / 2, S.h / 4].filter(h => h > 0 && S.tEnd / h <= 400000);
  const rows = [];
  for (const k of methods) {
    let prev = null;
    for (const h of hs) {
      const o = { method: k, h };
      if (k === 'verlet') { o.accel = M.accel(p); o.n = M.n; }
      const r = endOf(o);
      if (!r) { rows.push({ k, h, fail: true }); prev = null; continue; }
      if (r.event !== ref.event) { rows.push({ k, h, mismatch: true }); prev = null; continue; }
      const row = { k, h, ex: Math.abs(r.x - ref.x), et: ref.event ? Math.abs(r.t - ref.t) : null, nfev: r.nfev };
      if (prev && prev.ex > 0 && row.ex > 0) row.ord = Math.log2(prev.ex / row.ex);
      rows.push(row); prev = row;
    }
  }
  const adaptive = [1e-3, 1e-5, 1e-7, 1e-9].map(rt => {
    const r = endOf({ method: 'dp45', rtol: rt, atol: rt * 1e-3 });
    if (!r || r.event !== ref.event) return { rt, fail: true };
    return { rt, ex: Math.abs(r.x - ref.x), et: ref.event ? Math.abs(r.t - ref.t) : null, steps: r.steps, nfev: r.nfev };
  });
  return { quantity, refHow, event: ref.event, rows, adaptive };
}
