// 物理量と単位：SI の次元・単位の読み取り・換算・式の次元の検査（SPINOZA ワークベンチ）
//   次元 … SI の 7 基本量（m・kg・s・A・K・mol・cd）の指数の配列（分数も可）
//   単位 … { f: SI への換算係数, d: 次元 }。rad・deg は無次元（係数だけ持つ）
//   式の次元の検査 … parser.js の構文木をたどる。判定できないもの（次元が未指定の変数）を「整合」とは返さない
// 設計：docs/SPINOZA_INTEGRATED_ENV_PLAN.md 3-3

import { parse } from '../parser.js';

export const FILE_VERSION = '0.14.0';
export const BASE = ['m', 'kg', 's', 'A', 'K', 'mol', 'cd'];
const EPS = 1e-9;

export const dim = (m = 0, kg = 0, s = 0, A = 0, K = 0, mol = 0, cd = 0) => [m, kg, s, A, K, mol, cd];
export const NONE = dim();
export const dimMul = (a, b) => a.map((x, i) => x + b[i]);
export const dimDiv = (a, b) => a.map((x, i) => x - b[i]);
export const dimPow = (a, p) => a.map(x => x * p);
export const dimEq = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < EPS);
export const isNone = (a) => dimEq(a, NONE);

// ---------------------------------------------------------------- 単位の表
const U = {};
const def = (sym, f, d, name) => { U[sym] = { f, d, name: name || sym }; };
// 基本
def('m', 1, dim(1), 'メートル'); def('kg', 1, dim(0, 1), 'キログラム'); def('g', 1e-3, dim(0, 1), 'グラム');
def('s', 1, dim(0, 0, 1), '秒'); def('A', 1, dim(0, 0, 0, 1), 'アンペア'); def('K', 1, dim(0, 0, 0, 0, 1), 'ケルビン');
def('mol', 1, dim(0, 0, 0, 0, 0, 1), 'モル'); def('cd', 1, dim(0, 0, 0, 0, 0, 0, 1), 'カンデラ');
// 無次元
def('rad', 1, NONE, 'ラジアン'); def('sr', 1, NONE, 'ステラジアン');
def('deg', Math.PI / 180, NONE, '度'); def('°', Math.PI / 180, NONE, '度');
// 組立単位
const N_ = dim(1, 1, -2), J_ = dim(2, 1, -2), W_ = dim(2, 1, -3), C_ = dim(0, 0, 1, 1), V_ = dim(2, 1, -3, -1);
def('N', 1, N_, 'ニュートン'); def('J', 1, J_, 'ジュール'); def('W', 1, W_, 'ワット');
def('Pa', 1, dim(-1, 1, -2), 'パスカル'); def('Hz', 1, dim(0, 0, -1), 'ヘルツ');
def('C', 1, C_, 'クーロン'); def('V', 1, V_, 'ボルト'); def('Ω', 1, dimDiv(V_, dim(0, 0, 0, 1)), 'オーム');
def('ohm', 1, dimDiv(V_, dim(0, 0, 0, 1)), 'オーム');
def('F', 1, dimDiv(C_, V_), 'ファラド'); def('H', 1, dim(2, 1, -2, -2), 'ヘンリー');
def('T', 1, dim(0, 1, -2, -1), 'テスラ'); def('Wb', 1, dim(2, 1, -2, -1), 'ウェーバ'); def('S', 1, dimDiv(dim(0, 0, 0, 1), V_), 'ジーメンス');
// よく使う単位（換算係数は定義値・CODATA 2018 の定義値）
def('min', 60, dim(0, 0, 1), '分'); def('h', 3600, dim(0, 0, 1), '時'); def('d', 86400, dim(0, 0, 1), '日');
def('yr', 365.25 * 86400, dim(0, 0, 1), 'ユリウス年');
def('eV', 1.602176634e-19, J_, '電子ボルト'); def('cal', 4.184, J_, 'カロリー（熱化学）');
def('Å', 1e-10, dim(1), 'オングストローム'); def('au', 1.495978707e11, dim(1), '天文単位');
def('ly', 9.4607304725808e15, dim(1), '光年'); def('pc', 3.0856775814913673e16, dim(1), 'パーセク');
def('L', 1e-3, dim(3), 'リットル'); def('atm', 101325, dim(-1, 1, -2), '気圧'); def('bar', 1e5, dim(-1, 1, -2), 'バール');
def('Torr', 101325 / 760, dim(-1, 1, -2), 'トル'); def('u', 1.66053906660e-27, dim(0, 1), '原子質量単位');
def('Da', 1.66053906660e-27, dim(0, 1), 'ダルトン'); def('G', 1e-4, dim(0, 1, -2, -1), 'ガウス');
def('km/h', 1000 / 3600, dim(1, 0, -1), 'キロメートル毎時');

const PREFIX = { Y: 1e24, Z: 1e21, E: 1e18, P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, h: 1e2, da: 1e1,
  d: 1e-1, c: 1e-2, m: 1e-3, μ: 1e-6, µ: 1e-6, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18 };
// 接頭語を付けない単位（kg に付けると混乱する・慣習で付けない）
const NO_PREFIX = new Set(['kg', 'min', 'h', 'd', 'yr', 'deg', '°', 'au', 'ly', 'atm', 'Torr', 'Å', 'km/h', 'u', 'cd', 'mol']);

function lookup(sym) {
  if (U[sym]) return U[sym];
  for (const p of Object.keys(PREFIX).sort((a, b) => b.length - a.length)) {
    if (sym.startsWith(p) && sym.length > p.length) {
      const base = sym.slice(p.length);
      if (U[base] && !NO_PREFIX.has(base)) return { f: PREFIX[p] * U[base].f, d: U[base].d, name: p + U[base].name };
      if (base === 'g') return { f: PREFIX[p] * 1e-3, d: U.g.d, name: p + 'グラム' };
    }
  }
  return null;
}

// ---------------------------------------------------------------- 単位の読み取り
// 書き方：「kg m/s^2」「kg·m·s⁻²」「N/m」「J/(mol K)」「m s^-1」「1/s」「km/h」
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };

export function parseUnit(src) {
  let s = String(src ?? '').trim();
  if (s === '' || s === '1' || s === '-' || s === '無次元') return { f: 1, d: NONE };
  if (U[s]) return { f: U[s].f, d: U[s].d };
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (m) => '^' + [...m].map(c => SUP[c]).join(''))
    .replace(/[·⋅×*]/g, ' ').replace(/−/g, '-');
  const toks = s.match(/\^[+-]?\d+(?:\/\d+|\.\d+)?|[()/]|[^\s()/^]+/g) || [];
  let i = 0;
  const peek = () => toks[i];
  function factor() {
    const t = toks[i++];
    if (t === undefined) throw new Error('単位が途中で終わっています');
    let u;
    if (t === '(') { u = product(); if (toks[i++] !== ')') throw new Error('単位の括弧が閉じていません'); }
    else if (/^\d+(\.\d+)?$/.test(t)) u = { f: +t, d: NONE };
    else {
      // m2・s-1 のように数字を直接付けた書き方も読む
      const m = t.match(/^(.+?)(-?\d+)$/);
      const hit = lookup(t);
      if (hit) u = { f: hit.f, d: hit.d };
      else if (m && lookup(m[1])) { const h = lookup(m[1]); u = { f: Math.pow(h.f, +m[2]), d: dimPow(h.d, +m[2]) }; }
      else throw new Error(`知らない単位「${t}」`);
    }
    if (peek() && peek().startsWith('^')) {
      const e = toks[i++].slice(1);
      const p = e.includes('/') ? e.split('/').reduce((a, b) => +a / +b) : +e;
      u = { f: Math.pow(u.f, p), d: dimPow(u.d, p) };
    }
    return u;
  }
  function product() {
    let u = factor();
    while (peek() !== undefined && peek() !== ')') {
      if (peek() === '/') { i++; const v = factor(); u = { f: u.f / v.f, d: dimDiv(u.d, v.d) }; }
      else { const v = factor(); u = { f: u.f * v.f, d: dimMul(u.d, v.d) }; }
    }
    return u;
  }
  const u = product();
  if (i < toks.length) throw new Error('単位の形が正しくありません');
  return u;
}

// 値を単位 from から to へ。次元が違えば換算しない（例外）
export function convert(value, from, to) {
  const a = parseUnit(from), b = parseUnit(to);
  if (!dimEq(a.d, b.d)) throw new Error(`次元が違うので換算できません（${dimText(a.d)} と ${dimText(b.d)}）`);
  return value * a.f / b.f;
}

// ---------------------------------------------------------------- 表示
const SUPR = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '.': '·', '/': 'ᐟ' };
function fracText(x) {
  if (Math.abs(x - Math.round(x)) < EPS) return String(Math.round(x));
  for (const q of [2, 3, 4, 6]) if (Math.abs(x * q - Math.round(x * q)) < EPS) return `${Math.round(x * q)}/${q}`;
  return String(+x.toFixed(4));
}
export function dimText(d) {
  if (isNone(d)) return '無次元';
  return BASE.map((b, i) => [b, d[i]]).filter(([, e]) => Math.abs(e) > EPS)
    .map(([b, e]) => Math.abs(e - 1) < EPS ? b : b + [...fracText(e)].map(c => SUPR[c] ?? c).join('')).join('·');
}
// 次元に合う名前つきの単位（N・J・Pa…）があればそれを返す
const NAMED = ['N', 'J', 'W', 'Pa', 'Hz', 'C', 'V', 'Ω', 'F', 'H', 'T', 'Wb'];
export function unitName(d) {
  for (const k of NAMED) if (dimEq(U[k].d, d)) return k;
  return dimText(d);
}

// ---------------------------------------------------------------- 式の次元の検査
// env：変数名 → 単位の文字列か次元の配列（{ unit } / { dim } でもよい）
// 戻り値：{ status: 'ok', dim } ／ { status: 'mismatch', message } ／ { status: 'unknown', vars }
const DIMLESS_FN = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch', 'arsinh', 'arcosh', 'artanh', 'arcsinh', 'arccosh', 'arctanh',
  'asinh', 'acosh', 'atanh', 'exp', 'log', 'ln', 'zeta']);
const KEEP_FN = new Set(['abs', 'floor', 'ceil']);

class DimError extends Error {}
class Unknown extends Error { constructor(v) { super(v); this.v = v; } }

function envDim(env, name) {
  if (!(name in env)) throw new Unknown(name);
  const x = env[name];
  if (Array.isArray(x)) return x;
  if (x && Array.isArray(x.dim)) return x.dim;
  return parseUnit(x && typeof x === 'object' ? x.unit : x).d;
}

function constValue(ast) {
  switch (ast.t) {
    case 'num': return ast.v;
    case 'const': return ast.n === 'pi' ? Math.PI : Math.E;
    case 'neg': return -constValue(ast.a);
    case 'bin': {
      const a = constValue(ast.a), b = constValue(ast.b);
      return { '+': a + b, '-': a - b, '*': a * b, '/': a / b, '^': Math.pow(a, b) }[ast.op];
    }
  }
  return NaN;
}

function walk(ast, env, unknown) {
  switch (ast.t) {
    case 'num': case 'const': return NONE;
    case 'var':
      try { return envDim(env, ast.n); } catch (e) { if (e instanceof Unknown) { unknown.add(ast.n); return null; } throw e; }
    case 'neg': return walk(ast.a, env, unknown);
    case 'call': {
      const a = walk(ast.a, env, unknown);
      if (ast.f === 'sqrt') return a && dimPow(a, 0.5);
      if (ast.f === 'sign') return NONE;
      if (KEEP_FN.has(ast.f)) return a;
      if (a && !isNone(a)) throw new DimError(`${ast.f} の引数は無次元でなければなりません（いまは ${dimText(a)}）`);
      return NONE;
    }
    case 'bin': {
      const a = walk(ast.a, env, unknown);
      if (ast.op === '^') {
        const b = walk(ast.b, env, unknown);
        if (b && !isNone(b)) throw new DimError(`べき指数は無次元でなければなりません（いまは ${dimText(b)}）`);
        if (a && isNone(a)) return NONE;
        const p = constValue(ast.b);
        if (!Number.isFinite(p)) { if (a) throw new DimError('次元をもつ量のべき指数は定数でなければなりません'); return null; }
        return a && dimPow(a, p);
      }
      const b = walk(ast.b, env, unknown);
      if (ast.op === '*') return a && b && dimMul(a, b);
      if (ast.op === '/') return a && b && dimDiv(a, b);
      // 和・差
      if (a && b && !dimEq(a, b)) throw new DimError(`足し引きする項の次元が違います（${dimText(a)} と ${dimText(b)}）`);
      return a && b ? a : null;
    }
    case 'tuple': throw new DimError('組（a, b）の次元は調べられません');
  }
  throw new DimError('次元を調べられない式です');
}

export function checkDims(src, env = {}) {
  let ast;
  try { ast = typeof src === 'string' ? parse(src) : src; } catch (e) { return { status: 'error', message: e.message }; }
  const unknown = new Set();
  try {
    const d = walk(ast, env, unknown);
    if (unknown.size || !d) return { status: 'unknown', vars: [...unknown] };
    return { status: 'ok', dim: d };
  } catch (e) {
    if (e instanceof DimError) return { status: 'mismatch', message: e.message };
    throw e;
  }
}

// 等式「左辺 = 右辺」の両辺の次元を比べる
export function checkEquation(src, env = {}) {
  const parts = String(src).split('=');
  if (parts.length !== 2) return { status: 'error', message: '「=」が 1 つの等式を入れてください' };
  const L = checkDims(parts[0], env), R = checkDims(parts[1], env);
  for (const [side, r] of [['左辺', L], ['右辺', R]]) {
    if (r.status === 'error') return { status: 'error', message: `${side}：${r.message}` };
    if (r.status === 'mismatch') return { status: 'mismatch', message: `${side}：${r.message}` };
  }
  if (L.status === 'unknown' || R.status === 'unknown') return { status: 'unknown', vars: [...new Set([...(L.vars || []), ...(R.vars || [])])] };
  if (!dimEq(L.dim, R.dim)) return { status: 'mismatch', message: `両辺の次元が違います（左辺 ${dimText(L.dim)}、右辺 ${dimText(R.dim)}）`, left: L.dim, right: R.dim };
  return { status: 'ok', dim: L.dim };
}

// ---------------------------------------------------------------- 有効数字（表示だけ。計算は倍精度のまま）
export function sigFigs(text) {
  const s = String(text).trim().toLowerCase().replace(/^[+-]/, '').split('e')[0];
  if (!/^\d*\.?\d*$/.test(s) || !/\d/.test(s)) return null;
  const digits = s.replace('.', '').replace(/^0+/, '');
  if (!digits) return 1;
  // 小数点のない整数の末尾の 0 は数えない（「1200」は 2 桁とみなす）
  return s.includes('.') ? digits.length : digits.replace(/0+$/, '').length || 1;
}
export function roundSig(v, n) {
  if (!Number.isFinite(v) || v === 0) return v;
  return +v.toPrecision(Math.max(1, Math.min(15, n)));
}
// 表示用の数（指数表記は 10 の何乗で）
export function fmt(v, n = 4) {
  if (!Number.isFinite(v)) return String(v);
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e-3 && a < 1e5) return String(+v.toPrecision(n));
  const [m, e] = v.toExponential(n - 1).split('e');
  return `${+m}×10${[...String(+e)].map(c => SUPR[c] ?? c).join('')}`;
}
