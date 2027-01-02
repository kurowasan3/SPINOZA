// 計算パネルの数値計算（v0.21.1〜）：定積分と行列の固有値。画面（js/explain/render.js）と内容の検査（tools/check_learn.mjs）で共通
//   どちらも数値計算で、記号計算ではない。結果には手法と誤差の目安を添える
import { parse, compile, freeVars, toTeX } from '../parser.js';
import { analyze, areaOf } from '../graph.js';
import { parseMatrix, lu, eigSym, eigGeneral, isSquare, isSymmetric } from './linalg.js';
import { fmt } from './quad.js';

export const FILE_VERSION = '0.21.1';
export const MAX_N = 10;

// 定積分 ∫_a^b f(x) dx。式の読み方はグラフの「面積:」の行と同じ（js/graph.js）
export function integrateExpr(f, lo, hi) {
  if (!String(f || '').trim()) throw new Error('被積分関数を書いてください');
  if (!String(lo || '').trim() || !String(hi || '').trim()) throw new Error('下端と上端を書いてください');
  const a = analyze(`面積: ${f} @ ${lo}..${hi}`);
  if (a.kind !== 'area') throw new Error('式が読めません');
  if (a.params.size) throw new Error(`係数の文字（${[...a.params].join('、')}）は使えません。数で書いてください`);
  const r = areaOf(a, {});
  if (!Number.isFinite(r.lo) || !Number.isFinite(r.hi)) throw new Error('端の値が数になりません');
  return { ...r, tex: { f: toTeX(parse(f)), lo: toTeX(parse(lo)), hi: toTeX(parse(hi)) } };
}

const evalNum = (s) => {
  const ast = parse(s);
  const fv = [...freeVars(ast)];
  if (fv.length) throw new Error(`行列の要素に文字（${fv.join('、')}）は使えません`);
  return compile(ast)({});
};

// 行列の固有値。対称ならヤコビ法で固有ベクトルも、そうでなければ QR 法で固有値だけ（複素数も）
export function eigenOf(src) {
  const A = parseMatrix(src, evalNum);
  if (!isSquare(A)) throw new Error(`正方行列ではありません（${A.length}×${A[0].length}）`);
  if (A.length > MAX_N) throw new Error(`${MAX_N}×${MAX_N} までです`);
  const n = A.length, tr = A.reduce((s, r, i) => s + r[i], 0), det = lu(A).det;
  if (isSymmetric(A)) {
    const r = eigSym(A);
    return { A, n, symmetric: true, trace: tr, det, values: r.values.map(re => ({ re, im: 0 })), vectors: r.vectors, method: r.method, residual: r.residual };
  }
  const r = eigGeneral(A);
  // 固有値の和 = トレース、積 = 行列式 で確かめる（誤差の目安）
  let pr = 1, pi = 0, sr = 0;
  for (const v of r.values) { const nr = pr * v.re - pi * v.im; pi = pr * v.im + pi * v.re; pr = nr; sr += v.re; }
  const scale = Math.max(1, ...A.flat().map(Math.abs));
  const check = Math.max(Math.abs(sr - tr) / scale, Math.abs(pr - det) / scale ** n, Math.abs(pi) / scale ** n);
  return { A, n, symmetric: false, trace: tr, det, values: r.values, vectors: null, method: r.method, check };
}

export const fmtC = (z, p = 6) => {
  const re = Math.abs(z.re) < 1e-12 ? 0 : z.re, im = Math.abs(z.im) < 1e-12 ? 0 : z.im;
  if (!im) return fmt(re, p);
  const s = `${fmt(Math.abs(im), p)}i`;
  return re ? `${fmt(re, p)} ${im < 0 ? '−' : '+'} ${s}` : (im < 0 ? `−${s}` : s);
};
export const matTeX = (A, p = 6) => `\\begin{pmatrix}${A.map(r => r.map(v => texNum(Math.abs(v) < 1e-13 ? 0 : v, p)).join('&')).join('\\\\')}\\end{pmatrix}`;
export const texNum = (v, p = 6) => {
  const s = fmt(Math.abs(v) < 1e-300 ? 0 : v, p), m = s.match(/^(-?[\d.]+)e([+-]\d+)$/);
  return m ? `${m[1]}\\times 10^{${+m[2]}}` : s;
};
export const texC = (z, p = 6) => {
  const re = Math.abs(z.re) < 1e-12 ? 0 : z.re, im = Math.abs(z.im) < 1e-12 ? 0 : z.im;
  if (!im) return texNum(re, p);
  const s = `${texNum(Math.abs(im), p)}\\,i`;
  return re ? `${texNum(re, p)} ${im < 0 ? '-' : '+'} ${s}` : (im < 0 ? `-${s}` : s);
};
export { fmt };
