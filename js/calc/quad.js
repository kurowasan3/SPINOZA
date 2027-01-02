// 数値積分と数値微分（v0.21.0〜）：記号計算ではない。結果には必ず手法と誤差の見積もりを添える
//   integrate：適応シンプソン法（区間を半分にして差が小さくなるまで分ける。リチャードソン補外つき）
//   deriv：中心差分のリチャードソン補外（刻み h と h/2 の 2 つの結果から誤差を消す）
export const FILE_VERSION = '0.21.0';

// f：数を受け取り数を返す関数。→ { value, error（見積もり）, evals, ok, method, reason? }
export function integrate(f, a, b, { tol = 1e-10, maxDepth = 40, maxEvals = 200000 } = {}) {
  const method = '適応シンプソン法';
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { value: NaN, error: Infinity, evals: 0, ok: false, method, reason: '積分の範囲が有限の数ではありません' };
  if (a === b) return { value: 0, error: 0, evals: 0, ok: true, method };
  if (a > b) { const r = integrate(f, b, a, { tol, maxDepth, maxEvals }); return { ...r, value: -r.value }; }
  let evals = 0, bad = false, limit = false;
  const F = (x) => { evals++; const y = f(x); if (!Number.isFinite(y)) bad = true; return y; };
  const simpson = (l, r, fl, fm, fr) => (r - l) / 6 * (fl + 4 * fm + fr);
  let errSum = 0;
  const rec = (l, r, fl, fm, fr, whole, eps, depth) => {
    const m = (l + r) / 2, lm = (l + m) / 2, rm = (m + r) / 2;
    const flm = F(lm), frm = F(rm);
    const left = simpson(l, m, fl, flm, fm), right = simpson(m, r, fm, frm, fr);
    const diff = left + right - whole;
    if (bad) return left + right;
    if (depth >= maxDepth || evals > maxEvals) { if (Math.abs(diff) > 15 * eps * 1e3) limit = true; errSum += Math.abs(diff) / 15; return left + right + diff / 15; }   // 上限でも収まっていれば目安にしない
    if (Math.abs(diff) <= 15 * eps) { errSum += Math.abs(diff) / 15; return left + right + diff / 15; }
    return rec(l, m, fl, flm, fm, left, eps / 2, depth + 1) + rec(m, r, fm, frm, fr, right, eps / 2, depth + 1);
  };
  const fa = F(a), fb = F(b), fm = F((a + b) / 2);
  const value = rec(a, b, fa, fm, fb, simpson(a, b, fa, fm, fb), tol, 0);
  if (bad) return { value: NaN, error: Infinity, evals, ok: false, method, reason: '区間の中で値が定義されない（無限大・0 で割る など）点があります' };
  if (limit) return { value, error: Math.max(errSum, Math.abs(value) * 1e-6), evals, ok: false, method, reason: '分割の上限に達しました（値が急に変わる・特異点がある可能性）。値は目安です' };
  return { value, error: errSum, evals, ok: true, method };
}

// 1 階微分（数値）→ { value, error, ok, method }
export function deriv(f, x, h0) {
  const method = '中心差分（リチャードソン補外）';
  const h = h0 || 1e-4 * Math.max(Math.abs(x), 1e-2);   // x に比べて小さい刻み（0 の近くでは 1e-6）
  const D = (hh) => (f(x + hh) - f(x - hh)) / (2 * hh);
  const d1 = D(h), d2 = D(h / 2);
  const value = (4 * d2 - d1) / 3;
  if (!Number.isFinite(value)) return { value: NaN, error: Infinity, ok: false, method, reason: 'この点の近くで値が定義されません' };
  const error = Math.abs(value - d2);
  // 角（|x| など）では左右の差分が大きく食い違う
  const left = (f(x) - f(x - h / 4)) / (h / 4), right = (f(x + h / 4) - f(x)) / (h / 4);
  const kink = Math.abs(left - right) > 1e-2 * Math.max(1, Math.abs(value)) + 50 * error;
  return kink ? { value, error: Math.abs(left - right), ok: false, method, reason: 'この点で微分できない（左右の傾きが違う）可能性があります' } : { value, error, ok: true, method };
}

// 表示用：有効数字 p 桁
export const fmt = (v, p = 6) => (!Number.isFinite(v) ? String(v) : Math.abs(v) >= 1e6 || (Math.abs(v) < 1e-4 && v !== 0) ? v.toExponential(p - 1) : String(+v.toPrecision(p)));
