// 記号微分と「ラグランジアン → 運動方程式」（v0.20.5〜 試作）
//   parser.js の構文木（num・const・var・neg・bin・call）をそのまま規則で微分する。式の簡約は最小限（0・1 の整理と数の計算だけ）。
//   記号積分・記号の極限・式の一般的な簡約はしない（作らない。docs/SPINOZA_LEARNING_PLAN.md）。
//   一般化座標は 1 文字（θ・x・r・φ など）、その速度は ' を付けた文字（θ'）、加速度は ''（θ''）。時刻は t。
//   結果は必ず数値微分と照合し（checkAgainstNumeric）、一致したときだけ「照合済み」と出す。
import { parse, compile, toTeX, freeVars } from '../parser.js';

export const FILE_VERSION = '0.20.5';

const num = (v) => ({ t: 'num', v });
const isNum = (a, v) => a.t === 'num' && (v === undefined || a.v === v);
const bin = (op, a, b) => simplify({ t: 'bin', op, a, b });
const neg = (a) => simplify({ t: 'neg', a });
const call = (f, a) => ({ t: 'call', f, a });

export class Unsupported extends Error {}

// ---------------------------------------------------------------- 最小限の簡約（数学的に同値な書き換えだけ）
export function simplify(e) {
  if (e.t === 'neg') {
    const a = e.a;
    if (isNum(a)) return num(-a.v);
    if (a.t === 'neg') return a.a;
    return e;
  }
  if (e.t !== 'bin') return e;
  const { op, a, b } = e;
  if (isNum(a) && isNum(b)) {
    const v = op === '+' ? a.v + b.v : op === '-' ? a.v - b.v : op === '*' ? a.v * b.v : op === '/' ? a.v / b.v : Math.pow(a.v, b.v);
    if (Number.isFinite(v) && (op !== '/' || Number.isInteger(v))) return num(v);
  }
  switch (op) {
    case '+': if (isNum(a, 0)) return b; if (isNum(b, 0)) return a; if (b.t === 'neg') return bin('-', a, b.a); break;
    case '-': if (isNum(b, 0)) return a; if (isNum(a, 0)) return neg(b); if (b.t === 'neg') return bin('+', a, b.a); break;
    case '*':
      if (isNum(a, 0) || isNum(b, 0)) return num(0);
      if (isNum(a, 1)) return b; if (isNum(b, 1)) return a;
      if (isNum(a, -1)) return neg(b); if (isNum(b, -1)) return neg(a);
      if (a.t === 'neg') return neg(bin('*', a.a, b));
      if (b.t === 'neg') return neg(bin('*', a, b.a));
      if (isNum(b) && !isNum(a)) return bin('*', b, a);   // 数を前に
      if (isNum(a) && b.t === 'bin' && b.op === '*' && isNum(b.a)) return bin('*', num(a.v * b.a.v), b.b);
      break;
    case '/':
      if (isNum(a, 0)) return num(0); if (isNum(b, 1)) return a;
      if (a.t === 'neg') return neg(bin('/', a.a, b));
      break;
    case '^':
      if (isNum(b, 0)) return num(1); if (isNum(b, 1)) return a; if (isNum(a, 0)) return num(0); if (isNum(a, 1)) return num(1);
      break;
  }
  return e;
}

// ---------------------------------------------------------------- 記号微分 ∂e/∂v
const has = (e, v) => freeVars(e).has(v);
export function d(e, v) {
  switch (e.t) {
    case 'num': case 'const': return num(0);
    case 'var': return num(e.n === v ? 1 : 0);
    case 'neg': return neg(d(e.a, v));
    case 'bin': {
      const { op, a, b } = e;
      if (op === '+' || op === '-') return bin(op, d(a, v), d(b, v));
      if (op === '*') return bin('+', bin('*', d(a, v), b), bin('*', a, d(b, v)));
      if (op === '/') return bin('/', bin('-', bin('*', d(a, v), b), bin('*', a, d(b, v))), bin('^', b, num(2)));
      if (op === '^') {
        if (!has(b, v)) return bin('*', bin('*', b, bin('^', a, bin('-', b, num(1)))), d(a, v));      // (a^n)' = n a^(n−1) a'
        if (!has(a, v)) return bin('*', bin('*', e, call('ln', a)), d(b, v));                           // (c^b)' = c^b ln c · b'
        return bin('*', e, bin('+', bin('*', d(b, v), call('ln', a)), bin('/', bin('*', b, d(a, v)), a)));
      }
      break;
    }
    case 'call': {
      const a = e.a, da = d(a, v);
      if (isNum(da, 0)) return num(0);
      const R = {
        sin: () => call('cos', a), cos: () => neg(call('sin', a)), tan: () => bin('/', num(1), bin('^', call('cos', a), num(2))),
        exp: () => call('exp', a), ln: () => bin('/', num(1), a), log: () => bin('/', num(1), a),
        sqrt: () => bin('/', num(1), bin('*', num(2), call('sqrt', a))),
        sinh: () => call('cosh', a), cosh: () => call('sinh', a), tanh: () => bin('/', num(1), bin('^', call('cosh', a), num(2))),
        asin: () => bin('/', num(1), call('sqrt', bin('-', num(1), bin('^', a, num(2))))), arcsin: () => R.asin(),
        acos: () => neg(R.asin()), arccos: () => neg(R.asin()),
        atan: () => bin('/', num(1), bin('+', num(1), bin('^', a, num(2)))), arctan: () => R.atan(),
      };
      if (!R[e.f]) throw new Unsupported(`関数 ${e.f} の記号微分には対応していません`);
      return bin('*', R[e.f](), da);
    }
  }
  throw new Unsupported(`この式（${e.t}）の記号微分には対応していません`);
}

// 全微分 d/dt：座標 q → q'、q' → q''、t を含めば ∂/∂t も
export function dt(e, coords) {
  let out = has(e, 't') ? d(e, 't') : num(0);
  for (const q of coords) {
    if (has(e, q)) out = bin('+', out, bin('*', d(e, q), { t: 'var', n: q + "'" }));
    if (has(e, q + "'")) out = bin('+', out, bin('*', d(e, q + "'"), { t: 'var', n: q + "''" }));
  }
  return out;
}

const subst = (e, name, val) => e.t === 'var' ? (e.n === name ? val : e) : e.t === 'bin' ? { ...e, a: subst(e.a, name, val), b: subst(e.b, name, val) }
  : e.t === 'neg' || e.t === 'call' ? { ...e, a: subst(e.a, name, val) } : e;

// 「L = …」または「…」を読み、座標の名前（1 文字）を返す
export function readLagrangian(src) {
  const body = String(src).replace(/^\s*L\s*=\s*/, '');
  return parse(body);
}

// ラグランジアンからオイラー＝ラグランジュ方程式。1 自由度なら q'' について解く（方程式は q'' について 1 次）
//   → { coords, rows:[{q, p:∂L/∂q', f:∂L/∂q, eq: d/dt(p) − f}], accel: q'' の式 | null, params: 係数の文字 }
export function eomFromLagrangian(src, coords) {
  const L = readLagrangian(src);
  const vars = freeVars(L);
  for (const q of coords) if (!/^[^\s']$/u.test(q)) throw new Unsupported(`一般化座標「${q}」は 1 文字にしてください（例：θ、x）`);
  for (const q of coords) if (!vars.has(q) && !vars.has(q + "'")) throw new Unsupported(`ラグランジアンに座標「${q}」も速度「${q}'」もありません`);
  const known = new Set(['t', ...coords.flatMap(q => [q, q + "'"])]);
  const params = [...vars].filter(v => !known.has(v)).sort();
  for (const v of params) if (v.endsWith("'")) throw new Unsupported(`「${v}」は座標の速度ではありません（座標に「${v.replace(/'+$/, '')}」を入れてください）`);
  const rows = coords.map(q => {
    const p = d(L, q + "'"), f = d(L, q);
    return { q, p, f, eq: bin('-', dt(p, coords), f) };
  });
  let accel = null;
  if (coords.length === 1) {
    const q = coords[0], qdd = q + "''", eq = rows[0].eq;
    const A = d(eq, qdd), B = subst(eq, qdd, num(0));
    if (has(A, qdd)) throw new Unsupported('運動方程式が加速度について 1 次になっていません');
    if (isNum(A, 0)) throw new Unsupported(`ラグランジアンが速度 ${q}' の 2 次の項を含まないので、${q}'' について解けません`);
    const q_ = divideByMono(toPoly(B), toPoly(A));
    accel = q_ ? fromPoly(q_.map(t => mono(-t.c, t.f))) : neg(bin('/', normalize(B), normalize(A)));
  }
  for (const r of rows) { r.p = normalize(r.p); r.f = normalize(r.f); r.eq = normalize(r.eq); }
  return { L, coords, rows, accel, params };
}

// 数値微分と照合：∂L/∂q'、∂L/∂q、（1 自由度なら）q'' を、乱数の点で数値的に求めた値と比べる
export function checkAgainstNumeric(res, { trials = 6, seed = 7 } = {}) {
  let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return 0.3 + 1.4 * (s / 2147483647); };
  const Lf = compile(res.L);
  let worst = 0, n = 0;
  for (let k = 0; k < trials; k++) {
    const sc = { t: rnd() };
    for (const v of res.params) sc[v] = rnd();
    for (const q of res.coords) { sc[q] = rnd(); sc[q + "'"] = rnd() - 1; }
    const h = 1e-5;
    const num1 = (name) => { const a = { ...sc, [name]: sc[name] + h }, b = { ...sc, [name]: sc[name] - h }; return (Lf(a) - Lf(b)) / (2 * h); };
    for (const r of res.rows) {
      for (const [ast, name] of [[r.p, r.q + "'"], [r.f, r.q]]) {
        const want = num1(name), got = compile(ast)(sc);
        if (!Number.isFinite(want) || !Number.isFinite(got)) continue;
        worst = Math.max(worst, Math.abs(got - want) / Math.max(1, Math.abs(want))); n++;
      }
    }
    if (res.accel) {
      // q'' の式を、数値で組み立てた運動方程式（d/dt ∂L/∂q' は q'・q'' の数値微分）に代入して残差を見る
      const q = res.coords[0];
      const P = (qq, qd, tt) => { const a = { ...sc, t: tt, [q]: qq, [q + "'"]: qd + h }, b = { ...sc, t: tt, [q]: qq, [q + "'"]: qd - h }; return (Lf(a) - Lf(b)) / (2 * h); };
      const acc = compile(res.accel)(sc);
      const dtP = (P(sc[q] + sc[q + "'"] * 1e-4, sc[q + "'"] + acc * 1e-4, sc.t + 1e-4) - P(sc[q] - sc[q + "'"] * 1e-4, sc[q + "'"] - acc * 1e-4, sc.t - 1e-4)) / 2e-4;
      const resid = dtP - num1(q);
      if (Number.isFinite(resid)) { worst = Math.max(worst, Math.abs(resid) / Math.max(1, Math.abs(dtP))); n++; }
    }
  }
  return { ok: n > 0 && worst < 1e-4, worst, n };
}

// 表示用の TeX：θ' → \dot\theta、θ'' → \ddot\theta
export function texDots(ast) {
  let s = toTeX(ast).replace(/(\\[a-zA-Z]+|[A-Za-z])\s*''/g, '\\ddot{$1}').replace(/(\\[a-zA-Z]+|[A-Za-z])\s*'/g, '\\dot{$1}');
  s = s.replace(/\\(sin|cos|tan|sinh|cosh|tanh|log|exp)\\left\((\\[a-zA-Z]+\s*|[A-Za-z])\\right\)/g, (m, f, x) => `\\${f} ${x.trim()}`);
  return dropNegParens(s);
}
// 「-\left( … \right)」の中に足し算・引き算が無ければ括弧を外す（-(kx) → -kx）
function dropNegParens(s) {
  const open = '-\\left(', close = '\\right)';
  let out = '', i = 0;
  while (i < s.length) {
    if (s.startsWith(open, i)) {
      let j = i + open.length, depth = 1, top = '';
      while (j < s.length && depth) {
        if (s.startsWith('\\left', j)) { depth++; top += depth === 1 ? '' : s.slice(j, j + 5); j += 5; continue; }
        if (s.startsWith(close, j)) { depth--; if (!depth) break; j += close.length; continue; }
        if (depth === 1) top += s[j];
        j++;
      }
      if (!depth && !/[+-]/.test(top)) { out += '-' + dropNegParens(s.slice(i + open.length, j)); i = j + close.length; continue; }
    }
    out += s[i]; i++;
  }
  return out;
}

// ---------------------------------------------------------------- 正規形（表示用）：単項式の和に展開し、同類項をまとめる
//   単項式 = 係数（数）× 因子（底 → 指数）。底は文字・定数・関数の呼び出し・展開しない部分式。数学的に同値な変形だけ
const keyOf = (ast) => JSON.stringify(ast);
const mono = (c, f = new Map()) => ({ c, f });
const polyNum = (v) => (v === 0 ? [] : [mono(v)]);
const atom = (ast, pow = 1) => [mono(1, new Map([[keyOf(ast), { ast, pow }]]))];
function polyMul(P, Q) {
  const out = [];
  for (const p of P) for (const q of Q) {
    const f = new Map(p.f);
    for (const [k, v] of q.f) { const o = f.get(k); const pow = (o ? o.pow : 0) + v.pow; if (Math.abs(pow) < 1e-12) f.delete(k); else f.set(k, { ast: v.ast, pow }); }
    out.push(mono(p.c * q.c, f));
  }
  return collect(out);
}
function collect(P) {
  const m = new Map();
  for (const t of P) {
    const k = [...t.f.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k2, v]) => `${k2}^${v.pow}`).join('*');
    const o = m.get(k); if (o) o.c += t.c; else m.set(k, mono(t.c, new Map(t.f)));
  }
  return [...m.values()].filter(t => Math.abs(t.c) > 1e-12);
}
const polyInvMono = (P) => P.length === 1 ? [mono(1 / P[0].c, new Map([...P[0].f].map(([k, v]) => [k, { ast: v.ast, pow: -v.pow }])))] : null;
export function toPoly(e) {
  switch (e.t) {
    case 'num': return polyNum(e.v);
    case 'const': case 'var': return atom(e);
    case 'neg': return toPoly(e.a).map(t => mono(-t.c, t.f));
    case 'call': {
      if ((e.f === 'ln' || e.f === 'log') && e.a.t === 'const' && e.a.n === 'e') return polyNum(1);
      const arg = fromPoly(toPoly(e.a));
      if (e.f === 'exp' && isNum(arg, 0)) return polyNum(1);
      return atom({ t: 'call', f: e.f, a: arg });
    }
    case 'bin': {
      const { op, a, b } = e;
      if (op === '+') return collect([...toPoly(a), ...toPoly(b)]);
      if (op === '-') return collect([...toPoly(a), ...toPoly(b).map(t => mono(-t.c, t.f))]);
      if (op === '*') return polyMul(toPoly(a), toPoly(b));
      if (op === '/') {
        const B = toPoly(b);
        if (!B.length) throw new Unsupported('0 で割っています');
        const inv = polyInvMono(B);
        return polyMul(toPoly(a), inv || atom(fromPoly(B), -1));
      }
      if (op === '^') {
        const A = toPoly(a);
        if (b.t === 'num' && Number.isInteger(b.v) && b.v >= 0 && b.v <= 4) { let r = polyNum(1); for (let i = 0; i < b.v; i++) r = polyMul(r, A); return r; }
        if (b.t === 'num' && A.length === 1 && A[0].c > 0) return [mono(Math.pow(A[0].c, b.v), new Map([...A[0].f].map(([k, v]) => [k, { ast: v.ast, pow: v.pow * b.v }])))];
        if (b.t === 'num' && A.length === 1) { return polyMul([mono(Math.pow(A[0].c, b.v))], [mono(1, new Map([...A[0].f].map(([k, v]) => [k, { ast: v.ast, pow: v.pow * b.v }])))]); }
        return atom({ t: 'bin', op: '^', a: fromPoly(A), b: fromPoly(toPoly(b)) });
      }
    }
  }
  return atom(e);
}
// 係数を小さい分母の分数に（0.5 → 1/2）
function frac(c) {
  for (let q = 1; q <= 24; q++) { const p = Math.round(c * q); if (Math.abs(p / q - c) < 1e-10) return [p, q]; }
  return [c, 1];
}
const ORDER = (ast) => ast.t === 'const' ? 0 : ast.t === 'var' ? (ast.n.endsWith("''") ? 5 : ast.n.endsWith("'") ? 4 : 1) : 3;   // 加速度の項を先に
function monoAST(t) {
  const [p, q] = frac(Math.abs(t.c));
  const fs = [...t.f.values()].sort((x, y) => ORDER(x.ast) - ORDER(y.ast) || (keyOf(x.ast) < keyOf(y.ast) ? -1 : 1));
  const pw = (ast, n) => (n === 1 ? ast : { t: 'bin', op: '^', a: ast, b: num(n) });
  const prod = (xs) => xs.reduce((acc, x) => (acc ? { t: 'bin', op: '*', a: acc, b: x, implicit: true } : x), null);
  const top = prod([...(p !== 1 || !fs.some(f => f.pow > 0) ? [num(p)] : []), ...fs.filter(f => f.pow > 0).map(f => pw(f.ast, f.pow))]);
  const bot = prod([...(q !== 1 ? [num(q)] : []), ...fs.filter(f => f.pow < 0).map(f => pw(f.ast, -f.pow))]);
  const body = bot ? { t: 'bin', op: '/', a: top, b: bot } : top;
  return t.c < 0 ? { t: 'neg', a: body } : body;
}
export function fromPoly(P) {
  if (!P.length) return num(0);
  const terms = [...P].sort((x, y) => Math.max(0, ...[...y.f.values()].map(v => ORDER(v.ast))) - Math.max(0, ...[...x.f.values()].map(v => ORDER(v.ast))));
  let out = null;
  for (const t of terms) {
    const m = monoAST(t);
    out = !out ? m : m.t === 'neg' ? { t: 'bin', op: '-', a: out, b: m.a } : { t: 'bin', op: '+', a: out, b: m };
  }
  return out;
}
export const normalize = (e) => fromPoly(toPoly(e));
// 多項式 P を単項式 A で割る（A が和なら null）
export function divideByMono(P, A) { const inv = polyInvMono(A); return inv ? polyMul(P, inv) : null; }
