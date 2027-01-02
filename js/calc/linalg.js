// 行列の数値計算（v0.21.1〜）：連立一次方程式・行列式・固有値と固有ベクトル。記号計算ではない
//   対称行列はヤコビ法（固有値は実数、固有ベクトルは直交）。一般の行列は QR 法（ヘッセンベルグ化・シフト付き）で固有値だけ（複素数も）
//   結果には手法と残差 |Av − λv|（対称）を添える
export const FILE_VERSION = '0.21.1';

// 「[[2,1],[1,2]]」「2 1; 1 2」「2,1/1,2」などを読む。要素は数式（parser.js）でもよい
export function parseMatrix(src, evalNum) {
  const s = String(src || '').trim();
  let rows;
  if (/^\[\s*\[/.test(s)) {
    const inner = s.replace(/^\[\s*/, '').replace(/\s*\]$/, '');
    rows = inner.split(/\]\s*,?\s*\[/).map(r => r.replace(/[[\]]/g, ''));
  } else rows = s.split(/[;\n／/]/);
  const M = rows.map(r => r.trim()).filter(Boolean).map(r => r.split(/[,、\s]+/).filter(Boolean).map(x => evalNum ? evalNum(x) : Number(x)));
  if (!M.length) throw new Error('行列が空です');
  const n = M[0].length;
  if (M.some(r => r.length !== n)) throw new Error('行ごとの要素の数がそろっていません');
  if (M.some(r => r.some(v => !Number.isFinite(v)))) throw new Error('数でない要素があります');
  return M;
}

const clone = (A) => A.map(r => r.slice());
export const isSquare = (A) => A.length > 0 && A.every(r => r.length === A.length);
export const isSymmetric = (A, tol = 1e-12) => isSquare(A) && A.every((r, i) => r.every((v, j) => Math.abs(v - A[j][i]) <= tol * Math.max(1, Math.abs(v))));

// 部分ピボット付きガウスの消去法 → { det, solve(b) | null（特異） }
export function lu(A) {
  if (!isSquare(A)) throw new Error('正方行列ではありません');
  const n = A.length, M = clone(A), P = [...Array(n).keys()];
  let det = 1;
  const scale = Math.max(...A.flat().map(Math.abs), 1e-300);
  for (let k = 0; k < n; k++) {
    let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
    if (Math.abs(M[p][k]) <= 1e-13 * scale) return { det: 0, singular: true, solve: null };
    if (p !== k) { [M[p], M[k]] = [M[k], M[p]]; [P[p], P[k]] = [P[k], P[p]]; det = -det; }
    det *= M[k][k];
    for (let i = k + 1; i < n; i++) { const f = M[i][k] / M[k][k]; M[i][k] = f; for (let j = k + 1; j < n; j++) M[i][j] -= f * M[k][j]; }
  }
  const solve = (b) => {
    const y = P.map(i => b[i]);
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) y[i] -= M[i][j] * y[j];
    for (let i = n - 1; i >= 0; i--) { for (let j = i + 1; j < n; j++) y[i] -= M[i][j] * y[j]; y[i] /= M[i][i]; }
    return y;
  };
  return { det, singular: false, solve };
}

// 対称行列：ヤコビ法 → { values（小さい順）, vectors（列ごと、正規化）, method, residual }
export function eigSym(A, { tol = 1e-14, maxSweeps = 100 } = {}) {
  if (!isSymmetric(A)) throw new Error('対称行列ではありません');
  const n = A.length, M = clone(A);
  const V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sw = 0; sw < maxSweeps; sw++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += M[i][j] ** 2;
    if (off < tol * tol) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(M[p][q]) < 1e-300) continue;
      const th = (M[q][q] - M[p][p]) / (2 * M[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const a = M[k][p], b = M[k][q]; M[k][p] = c * a - s * b; M[k][q] = s * a + c * b; }
      for (let k = 0; k < n; k++) { const a = M[p][k], b = M[q][k]; M[p][k] = c * a - s * b; M[q][k] = s * a + c * b; }
      for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
    }
  }
  const order = [...Array(n).keys()].sort((i, j) => M[i][i] - M[j][j]);
  const values = order.map(i => M[i][i]);
  const vectors = order.map(i => { const v = V.map(r => r[i]); const k = v.findIndex(x => Math.abs(x) > 1e-12); return k >= 0 && v[k] < 0 ? v.map(x => -x) : v; });
  let residual = 0;
  vectors.forEach((v, k) => { for (let i = 0; i < n; i++) { let s = -values[k] * v[i]; for (let j = 0; j < n; j++) s += A[i][j] * v[j]; residual = Math.max(residual, Math.abs(s)); } });
  return { values, vectors, method: 'ヤコビ法（対称行列）', residual };
}

// 一般の正方行列：固有値だけ（複素数は {re, im}）。ヘッセンベルグ化 → シフト付き QR（2×2 のブロックから複素共役の組）
export function eigGeneral(A, { maxIter = 500 } = {}) {
  if (!isSquare(A)) throw new Error('正方行列ではありません');
  const n = A.length, H = clone(A);
  // ヘッセンベルグ化（ハウスホルダーではなく、ガウスの消去の相似変換で十分な大きさ）
  for (let m = 1; m < n - 1; m++) {
    let p = m; for (let i = m + 1; i < n; i++) if (Math.abs(H[i][m - 1]) > Math.abs(H[p][m - 1])) p = i;
    if (p !== m) { [H[p], H[m]] = [H[m], H[p]]; for (const r of H) [r[p], r[m]] = [r[m], r[p]]; }
    if (Math.abs(H[m][m - 1]) < 1e-300) continue;
    for (let i = m + 1; i < n; i++) {
      const f = H[i][m - 1] / H[m][m - 1];
      if (f === 0) continue;
      for (let j = 0; j < n; j++) H[i][j] -= f * H[m][j];
      for (let j = 0; j < n; j++) H[j][m] += f * H[j][i];
    }
  }
  const out = [];
  let hi = n - 1, iter = 0;
  const givensQR = (lo, top, mu) => {
    const k = top - lo + 1, cs = [];
    for (let i = lo; i <= top; i++) H[i][i] -= mu;
    for (let i = lo; i < top; i++) {
      const a = H[i][i], b = H[i + 1][i], r = Math.hypot(a, b) || 1, c = a / r, s = b / r;
      cs.push([c, s]);
      for (let j = i; j < n; j++) { const x = H[i][j], y = H[i + 1][j]; H[i][j] = c * x + s * y; H[i + 1][j] = -s * x + c * y; }
    }
    for (let i = lo; i < top; i++) {
      const [c, s] = cs[i - lo];
      for (let j = 0; j <= Math.min(i + 2, top); j++) { const x = H[j][i], y = H[j][i + 1]; H[j][i] = c * x + s * y; H[j][i + 1] = -s * x + c * y; }
    }
    for (let i = lo; i <= top; i++) H[i][i] += mu;
    return k;
  };
  while (hi >= 0) {
    if (hi === 0) { out.push({ re: H[0][0], im: 0 }); break; }
    let lo = hi; while (lo > 0 && Math.abs(H[lo][lo - 1]) > 1e-13 * (Math.abs(H[lo][lo]) + Math.abs(H[lo - 1][lo - 1]) + 1e-300)) lo--;
    if (lo === hi) { out.push({ re: H[hi][hi], im: 0 }); hi--; iter = 0; continue; }
    if (lo === hi - 1) {
      const a = H[hi - 1][hi - 1], b = H[hi - 1][hi], c = H[hi][hi - 1], d = H[hi][hi];
      const tr = a + d, det = a * d - b * c, disc = tr * tr / 4 - det;
      if (disc >= 0) { const r = Math.sqrt(disc); out.push({ re: tr / 2 + r, im: 0 }, { re: tr / 2 - r, im: 0 }); }
      else { const r = Math.sqrt(-disc); out.push({ re: tr / 2, im: r }, { re: tr / 2, im: -r }); }
      hi -= 2; iter = 0; continue;
    }
    if (++iter > maxIter) throw new Error('固有値の計算が収束しませんでした');
    // ウィルキンソンのシフト（右下 2×2 の固有値のうち右下に近い実数。複素数なら右下の値）
    const a = H[hi - 1][hi - 1], b = H[hi - 1][hi], c = H[hi][hi - 1], d = H[hi][hi];
    const tr = a + d, det = a * d - b * c, disc = tr * tr / 4 - det;
    let mu = d;
    if (disc >= 0) { const r = Math.sqrt(disc), l1 = tr / 2 + r, l2 = tr / 2 - r; mu = Math.abs(l1 - d) < Math.abs(l2 - d) ? l1 : l2; }
    if (iter % 11 === 10) mu += Math.abs(H[hi][hi - 1]);   // 停滞を崩す
    givensQR(lo, hi, mu);
  }
  out.sort((x, y) => x.re - y.re || x.im - y.im);
  return { values: out, method: 'QR 法（ヘッセンベルグ化・シフト付き）' };
}
