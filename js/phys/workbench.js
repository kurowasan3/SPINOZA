// 物理ワークベンチの計算（v0.14.1）：入力の検査 → 数値解 → 状態の判定 → 誤差の見積もり → 保存量・収支 → 手法の比較
//   画面（js/lab.js）はこの結果を表示するだけ。単体テスト：tests/phys_regress.test.mjs
//   独立監査（docs/audit/phys_v014/）の C1〜C3・M1〜M7 への対応をここにまとめた。
import { solve, METHODS } from './ode.js';
import { checkInputs } from './models.js';

export const FILE_VERSION = '0.14.2';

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
// ---------------------------------------------------------------- 固定刻みの安定（M7、v0.14.2）
// 線形の試験方程式 y' = λy に 1 歩進めると y ← R(z)·y（z = λh）。|R(z)| > 1 なら、その成分は数値誤差で 1 歩ごとに増える。
// オイラー・ホイン・RK4 の R は z の多項式（安定関数）。速度ベルレは RK 法ではないので、調和振動子の 1 歩の行列の固有値で見る。
const cmul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const STAB_POLY = { euler: [1, 1], heun: [1, 1, 1 / 2], rk4: [1, 1, 1 / 2, 1 / 6, 1 / 24] };
// |R(z)|。z = [re, im]。速度ベルレは純虚数（調和振動子）だけ：|ωh| < 2 なら 1（振幅は増えない）、超えると増える
export function stepGain(method, z) {
  if (method === 'verlet') {
    if (Math.abs(z[0]) > 1e-15) return null;   // 減衰のある系には使わない（画面でも選べない）
    const x = Math.abs(z[1]);
    if (x <= 2) return 1;
    const c = (x * x - 2) / 2;   // 1 歩の行列の固有値 μ：μ² − (2 − x²)μ + 1 = 0
    return c + Math.sqrt(c * c - 1);
  }
  const co = STAB_POLY[method];
  if (!co) return null;
  let r = [0, 0], zk = [1, 0];
  for (const c of co) { r = [r[0] + c * zk[0], r[1] + c * zk[1]]; zk = cmul(zk, z); }
  return Math.hypot(r[0], r[1]);
}
const UNSTABLE_GROWTH = 1e3;   // 終わりまでの数値的な増幅がこれ以上なら、結果を出さない（数値解として意味がない）
const GROWTH_WARN = 1.01;      // 終わりまでの増幅がこれを超えたら警告（v0.14.2 監査 F4：1 歩ごとの |R| > 1 だけでは警告しない）
const DAMP_DEFICIT = 10;       // 物理では減る成分が、数値解では 10 倍以上残る → 精度の警告（F6）

// ---- 小さな行列（2×2・4×4）
const zeros = (n) => Array.from({ length: n }, () => new Array(n).fill(0));
const eye = (n) => { const I = zeros(n); for (let i = 0; i < n; i++) I[i][i] = 1; return I; };
const mm = (A, B) => A.map((r, i) => B[0].map((_, j) => r.reduce((s, a, k) => s + a * B[k][j], 0)));
const tr = (A) => A[0].map((_, j) => A.map(r => r[j]));
// 対称行列の固有値・固有ベクトル（ヤコビ法）
function symEig(S) {
  const n = S.length, A = S.map(r => r.slice()), V = eye(n);
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2;
    if (off < 1e-30) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), sn = t * c;
      for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - sn * b; A[k][q] = sn * a + c * b; }
      for (let k = 0; k < n; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - sn * b; A[q][k] = sn * a + c * b; }
      for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - sn * b; V[k][q] = sn * a + c * b; }
    }
  }
  return { vals: A.map((r, i) => r[i]), vecs: V };
}
// エネルギーの 2 次形式 Q（半正定値）の範囲の上で、‖A‖_Q = ‖Q^{1/2} A Q^{+1/2}‖₂ を計算する準備
function qFrame(Q) {
  const { vals, vecs } = symEig(Q), n = Q.length, top = Math.max(...vals);
  const keep = vals.map((v, i) => [v, i]).filter(([v]) => v > 1e-12 * top);
  const H = keep.map(([v, i]) => vecs.map(r => r[i] * Math.sqrt(v)));        // 行：√v·uᵀ（Q^{1/2} を範囲に制限）
  const Hi = vecs.map(r => keep.map(([v, i]) => r[i] / Math.sqrt(v)));       // 列：u/√v（Q^{+1/2}）
  return { H, Hi, rank: keep.length, n };
}
function qNorm(A, F) {
  const B = mm(mm(F.H, A), F.Hi);
  const { vals } = symEig(mm(tr(B), B));
  return Math.sqrt(Math.max(0, ...vals));
}
// 1 歩の写像 Φ(y) の、y についての微分（中心差分）。線形のモデルでは 1 歩の行列そのもの（丸め誤差の範囲で）
function stepJacobian(M, p, method, h, at, delta) {
  const n = at.length, G = zeros(n);
  const o = { method, h };
  if (method === 'verlet') { o.accel = M.accel(p); o.n = M.n; }
  const phi = (y) => { const s = solve(M.rhs(p), 0, y, h, o); return s.ok ? s.y[s.y.length - 1] : null; };
  for (let j = 0; j < n; j++) {
    const a = at.slice(), b = at.slice(); a[j] += delta; b[j] -= delta;
    const ya = phi(a), yb = phi(b);
    if (!ya || !yb) return null;
    for (let i = 0; i < n; i++) G[i][j] = (ya[i] - yb[i]) / (2 * delta);
  }
  return G;
}
// 右辺の y についてのヤコビ行列（線形化）
function rhsJacobian(M, p, at, delta) {
  const f = M.rhs(p), n = at.length, J = zeros(n);
  for (let j = 0; j < n; j++) {
    const a = at.slice(), b = at.slice(); a[j] += delta; b[j] -= delta;
    const fa = f(0, a), fb = f(0, b);
    for (let i = 0; i < n; i++) J[i][j] = (fa[i] - fb[i]) / (2 * delta);
  }
  return J;
}
// 右辺が状態について線形（アフィン）か（自作の式で使う）
function isAffine(M, p) {
  const f = M.rhs(p), n = M.state.length;
  for (const t of [0, 0.7, 3.1]) {
    const a = Array.from({ length: n }, (_, i) => 0.3 + 0.7 * i), b = Array.from({ length: n }, (_, i) => -1.1 + 0.4 * i);
    const fa = f(t, a), fb = f(t, b), fab = f(t, a.map((v, i) => v + b[i])), f0 = f(t, a.map(() => 0));
    for (let i = 0; i < n; i++) {
      const r = fa[i] + fb[i] - fab[i] - f0[i];
      if (!Number.isFinite(r) || Math.abs(r) > 1e-9 * (1 + Math.abs(fa[i]) + Math.abs(fb[i]))) return false;
    }
  }
  return true;
}
// エネルギーのノルムの 2 次形式 Q。組み込みのモデルは energy のヘッセ行列（平衡点で）。自作の 1 次元の線形の式は
// a = c_x x + c_v v + f(t) で c_x < 0 なら Q = diag(−c_x, 1)（減衰を除いた振動のエネルギー）
function energyForm(M, p, at, J) {
  const n = at.length;
  if (M.energy) {
    const E = M.energy(p), Q = zeros(n), d = 1e-3;
    const e = (y) => E(0, y);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const y = (di, dj) => { const v = at.slice(); v[i] += di; v[j] += dj; return v; };
      Q[i][j] = (e(y(d, d)) - e(y(d, -d)) - e(y(-d, d)) + e(y(-d, -d))) / (4 * d * d);
    }
    return Q;
  }
  if (M.custom && n === 2 && J) {
    const cx = J[1][0];
    if (!(cx < 0)) return null;   // 復元力が無い・逆向き：物理で増えうるので数値の増幅を区別しない
    return [[-cx, 0], [0, 1]];
  }
  return null;
}
// 最後の端数の刻みも入れて、n = 1..N の ‖Gⁿ‖_Q の最大（ジョルダン形・非正規でも正しい。F1・F3・F9）
function maxPowerNorm(G, Glast, N, F) {
  let P = eye(G.length), best = 1, atEnd = 1;
  const every = Math.max(1, Math.floor(N / 3000));
  for (let k = 1; k <= N; k++) {
    P = mm(k === N && Glast ? Glast : G, P);
    if (P.some(r => r.some(v => !Number.isFinite(v)))) return { best: Infinity, atEnd: Infinity };
    if (k <= 400 || k % every === 0 || k === N) {
      const v = qNorm(P, F);
      if (v > best) best = v;
      if (k === N) atEnd = v;
      if (best > 1e300) return { best: Infinity, atEnd: Infinity };
    }
  }
  return { best, atEnd };
}
// 増え続けるか（有界か）：G を 30 回 2 乗して ‖G^(2³⁰)‖ を見る。有界なら max‖Gⁿ‖ 程度にとどまり、
// 歩数に比例する増加（ジョルダン形）や指数的な増加では桁違いに大きくなる。終わりまでの増幅が 1.01 を超える
// 増え方（1 歩あたり 2.5×10⁻⁸ 以上：N ≤ 4×10⁵）なら、2³⁰ 歩で必ず 10 倍を大きく超えるので見逃さない
function asymptoticNorm(G, F) {
  let P = G;
  for (let j = 0; j < 30; j++) {
    P = mm(P, P);
    if (P.some(r => r.some(v => !Number.isFinite(v) || Math.abs(v) > 1e150))) return Infinity;
  }
  return qNorm(P, F);
}

// 安定の判定。戻り値の verdict：'stable' | 'bounded'（有界な歪み）| 'amplifies'（増え続ける）| 'unstable'（結果を出さない）| 'none'（判定しない）
//   線形のモデル：1 歩の行列 G を実際の解法から作り、終わりまでの数値的な増幅 max‖Gⁿ‖_Q を計算する（倍率を出す）
//   非線形で平衡点のあるモデル（振り子）：平衡点で線形化した目安（倍率は出さない。F8）
//   それ以外（2 次の抵抗・ケプラー・非線形の自作の式）：事前の判定をしない（note で明示）
export function stabilityCheck(M, p, S) {
  if (METHODS[S.method].adaptive) return null;
  if (S.tEnd / S.h > 400000) return { verdict: 'none', note: '刻みの数が上限を超えるので、安定を判定しません' };
  const linear = M.linear || (M.custom && !M.blocked && isAffine(M, p));
  const at = linear ? M.state.map(() => 0) : M.linearizeAt;
  if (!at) return { verdict: 'none', note: M.custom ? '自作の式が状態について線形でないので、事前の安定の判定はしていません（結果の値が急に大きくなったら、刻みを小さくして確かめてください）' : 'このモデルは平衡点のまわりで線形化できないので、事前の安定の判定はしていません（保存量のずれ・エネルギーの増加の警告で確かめます）' };
  const J = rhsJacobian(M, p, at, linear ? 1 : 1e-6);
  const Q = energyForm(M, p, at, J);
  if (!Q) return { verdict: 'none', note: '復元力の無い（または逆向きの）式なので、物理で値が増えうるため、数値的な増幅を事前には区別しません' };
  const F = qFrame(Q);
  const N = Math.max(1, Math.ceil(S.tEnd / S.h - 1e-9));
  const hLast = S.tEnd - (N - 1) * S.h;
  const G = stepJacobian(M, p, S.method, S.h, at, linear ? 1 : 1e-6);
  if (!G) return { verdict: 'none', note: '1 歩の計算ができないので、安定を判定できません' };
  const Gl = Math.abs(hLast - S.h) > 1e-12 * S.h ? stepJacobian(M, p, S.method, hLast, at, linear ? 1 : 1e-6) : null;
  const num = maxPowerNorm(G, Gl, N, F);
  num.growing = num.best > GROWTH_WARN && asymptoticNorm(G, F) > 10 * Math.max(num.best, 1);
  const out = { verdict: 'stable', linear, growth: num.best, growthEnd: num.atEnd, N };
  // 物理の伝わり方 e^{JT}（同次方程式を高精度で解く）と比べた、減衰の不足（F6）。不安定（結果を出さない）なら計算しない
  if (linear && num.best < UNSTABLE_GROWTH) {
    const ex = exactPropagatorNorm(M, p, S.tEnd, at, J, F);
    if (ex != null) { out.exactEnd = ex; out.deficit = num.atEnd / Math.max(ex, 1e-300); }
  }
  // 実の負の固有値で R(λh) < 0：振動しない成分が 1 歩ごとに符号を変える（F7）
  const realEigs = realNegEigs(M, p, J);
  const flips = realEigs.filter(l => { const r = realR(S.method, l * S.h); return r != null && r < 0; });
  const osc = oscillatory(M, p, J);
  const tail = M.eigNote ? `。${M.eigNote}` : '';
  const what = M.id === 'driven' ? '自由振動（過渡）の成分が' : '';
  const resonance = M.id === 'driven' && !(p.b > 0) && Math.abs(p['Ω'] - Math.sqrt(p.k / p.m)) < 0.05 * Math.sqrt(p.k / p.m)
    ? '（抵抗なしの共鳴で振幅が時間に比例して増えるのは物理の現象で、ここで言う数値的な増幅とは別です）' : '';
  const alt = num.best > GROWTH_WARN && num.growing ? alternatives(M, p, S, at, linear, F, N) : '';
  const always = osc && (S.method === 'euler' || S.method === 'heun');
  const cause = always
    ? `${METHODS[S.method].name}は振動を 1 歩ごとに少しずつ増やします（刻みを小さくすると増え方は小さくなりますが、0 にはなりません）`
    : `刻み h = ${S.h} は、この系に対する${METHODS[S.method].name}の安定な範囲を超えています`;
  const factor = linear ? `${what}終わりまでに（エネルギーのノルムで）最大 ${Number.isFinite(num.best) ? '約 ' + fmt3(num.best) + ' 倍' : '桁あふれするほど'}に増えると予測されます` : '平衡点のまわりで線形化した目安では、数値的に増幅します（非線形の系なので倍率は出しません）';
  if (!(num.best < UNSTABLE_GROWTH)) {
    out.verdict = 'unstable';
    out.msg = `数値的な不安定です。${cause}${tail}。${factor}。結果を出しません。これは数値計算の性質で、物理の発散ではありません${resonance}。${alt}`;
  } else if (num.best > GROWTH_WARN && num.growing) {
    out.verdict = 'amplifies';
    out.msg = `${cause}${tail}。${factor}。この増え方は数値誤差で、物理の現象ではありません${resonance}。${alt}`;
  } else if (num.best > GROWTH_WARN) {
    // 増え続けはしないが、一時的に大きく歪む（安定の限界に近い刻み・非正規な系の一時的な増加）
    out.verdict = 'bounded';
    out.msg = `この刻みでは、数値解が${linear ? `（エネルギーのノルムで）一時的に最大 約 ${fmt3(num.best)} 倍` : '一時的に大きく'}歪みます。増え続けはしません（有界）が、刻みが安定の限界に近く、物理の現象ではない数値的な歪みです${tail}。刻みを小さくしてください。`;
  }
  out.extra = [];
  if (out.verdict !== 'unstable' && out.deficit > DAMP_DEFICIT)
    out.extra.push({ kind: 'damping-deficit', msg: `物理では終わりまでに ${fmt3(out.exactEnd)} 倍まで減る成分が、この刻みの数値解では ${fmt3(num.atEnd)} 倍までしか減りません（数値的な減衰の不足。精度の問題で、不安定ではありません）。刻みを小さくするか、高次の手法・適応刻みを使ってください` });
  if (flips.length)
    out.extra.push({ kind: 'sign-flip', msg: `振動しないはずの成分（固有値 λ = ${fmt3(flips[0])}）が、この刻みでは 1 歩ごとに符号を変えます（R(λh) < 0。数値誤差で、物理では起きない逆向きの動き）。刻みを ${fmt3(1 / Math.abs(flips[0]))} より小さくしてください` });
  return out;
}
// 同じ刻みで増幅しない固定刻みの手法を挙げる（F11）
function alternatives(M, p, S, at, linear, F, N) {
  const ok = [];
  for (const k of ['rk4', 'verlet', 'heun', 'euler']) {
    if (k === S.method || (k === 'verlet' && !M.accel)) continue;
    const G = stepJacobian(M, p, k, S.h, at, linear ? 1 : 1e-6);
    if (!G) continue;
    const g = maxPowerNorm(G, null, Math.min(N, 20000), F).best;
    if (g <= GROWTH_WARN) ok.push(METHODS[k].name.replace(/（.*）/, ''));
  }
  return ok.length ? `同じ刻みで増幅しない手法：${ok.join('・')}。または刻みを小さくするか、適応刻みを使ってください。` : 'この刻みでは、どの固定刻みの手法も増幅します。刻みを小さくするか、適応刻みを使ってください。';
}
// 同次方程式の伝わり方 e^{JT} の Q ノルム（基底ベクトルを高精度で解く）
function exactPropagatorNorm(M, p, T, at, J, F) {
  const n = at.length, E = zeros(n);
  const fh = (t, y) => J.map(r => r.reduce((s, a, k) => s + a * y[k], 0));
  for (let j = 0; j < n; j++) {
    const e = at.map((_, i) => (i === j ? 1 : 0));
    const s = solve(fh, 0, e, T, { method: 'dp45', rtol: 1e-10, atol: 1e-13, maxSteps: 500000 });
    if (!s.ok) return null;
    const y = s.y[s.y.length - 1];
    for (let i = 0; i < n; i++) E[i][j] = y[i];
  }
  return qNorm(E, F);
}
function realNegEigs(M, p, J) {
  if (M.eigs) return M.eigs(p).filter(([re, im]) => im === 0 && re < 0).map(([re]) => re);
  if (J.length === 2) {   // 自作の 1 次元：[[0,1],[cx,cv]] の固有値
    const tr_ = J[0][0] + J[1][1], det = J[0][0] * J[1][1] - J[0][1] * J[1][0], disc = tr_ * tr_ / 4 - det;
    if (disc >= 0) return [tr_ / 2 + Math.sqrt(disc), tr_ / 2 - Math.sqrt(disc)].filter(v => v < 0);
  }
  return [];
}
function oscillatory(M, p, J) {
  if (M.eigs) return M.eigs(p).some(([re, im]) => im > 0);
  if (J.length === 2) { const tr_ = J[0][0] + J[1][1], det = J[0][0] * J[1][1] - J[0][1] * J[1][0]; return tr_ * tr_ / 4 - det < 0; }
  return false;
}
function realR(method, x) {
  const co = STAB_POLY[method];
  if (!co) return null;
  return co.reduce((s, c, k) => s + c * x ** k, 0);
}
const fmt3 = (v) => (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0)) ? v.toExponential(2) : String(+v.toPrecision(4));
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

  // 固定刻みの安定（線形化した系の固有値と、手法の安定関数 |R(λh)|。非線形の系では目安）
  const stab = stabilityCheck(M, p, S);
  R.stability = stab;
  if (stab && stab.verdict === 'unstable') {
    R.warnings.push({ kind: 'stability', msg: stab.msg });
    return { ...R, status: 'unstable', message: stab.msg, theory: theoryRows(M, p, S.init) };
  }
  if (stab && (stab.verdict === 'amplifies' || stab.verdict === 'bounded')) R.warnings.push({ kind: stab.verdict === 'bounded' ? 'distortion' : 'stability', msg: stab.msg });
  if (stab && stab.extra) for (const w of stab.extra) R.warnings.push(w);
  if (stab && stab.verdict === 'none') R.notes = [stab.note];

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
  // 減るはずのエネルギーが増えた（物理では起きない）・収支のずれが大きい：数値解を信頼できない（v0.14.2）
  if (R.energy && R.energy.expect === 'decreasing') {
    const up = Math.max(...R.energy.E.map(e => (e - R.energy.E0) / Math.abs(R.energy.E0 || 1)));
    if (up > DRIFT_WARN) R.warnings.push({ kind: 'energy-up', msg: `${noDamping(M, p) ? '抵抗が 0 なので保存されるはずの' : '抵抗で減るはずの'}エネルギーが、初めの値より最大 ${+(up * 100).toPrecision(2)}% 増えています。物理では起きないので数値誤差で、この数値解は信頼できません。刻みを小さくするか、適応刻みを使ってください` });
  }
  if (R.energy && R.energy.balance && R.energy.balanceMax / (R.energy.balanceScale || 1) > DRIFT_WARN)
    R.warnings.push({ kind: 'balance', msg: `エネルギーの収支のずれが、初めのエネルギーと出入りしたエネルギーの大きい方の ${+(R.energy.balanceMax / R.energy.balanceScale * 100).toPrecision(2)}% と大きく、この数値解は信頼できません` });
  if (R.energy && R.energy.drift != null && R.energy.driftMax > DRIFT_WARN)
    R.warnings.push({ kind: 'drift', msg: `保存されるはずの量の相対的なずれが ${+R.energy.driftMax.toPrecision(2)} と大きく、この数値解は信頼できません。刻みを小さくするか、適応刻みを使ってください` });
  return R;
}

const noDamping = (M, p) => ('b' in p && !(p.b > 0) && !('c' in p)) || ('c' in p && !(p.c > 0));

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
