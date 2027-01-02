// 相対論・量子力学の導出物理（v0.22.5〜）の数学を、数値で独立に確かめる（AI の検算で、人の確認の代わりではない）
//   ローレンツ変換：光の信号を保つ 1 次変換は A = γ のときだけ。世界間隔の不変・逆変換・速さの合成・v ≪ c でガリレイ変換
//   調和振動子：位置表示の差分（生成・消滅演算子を使わない独立な方法）で H の固有値を数値で求め、ħω(n + 1/2) と一致。
//   交換子の計算（[a, a†] = 1、H = ħω(a†a + 1/2)）を、x と p の行列の表現で確かめる
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eigSym } from '../js/calc/linalg.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const D = (id) => JSON.parse(readFileSync(join(ROOT, `content/derivations/${id}.json`), 'utf8'));
const V18 = JSON.parse(readFileSync(join(ROOT, 'content/derivations.json'), 'utf8')).items;
for (const id of ['lorentz-transformation', 'ladder-operators']) {
  const dv = D(id), old = V18.find(x => x.id === id);
  ok(dv.v18 === true && dv.result === old.result && dv.review.status === 'human-checked' && dv.review.human.physics.by === 'Mitoka' && dv.review.human.pedagogy.by === 'Mitoka', `${id}：v0.18 の書き直し・結果の式が同じ・人が確認済み（Mitoka・2027-01-02）`);
}

// ---------------------------------------------------------------- ローレンツ変換（c = 1）
{
  const v = 0.6, g = 1 / Math.sqrt(1 - v * v);
  const L = (A) => ([t, x]) => { const xp = A * (x - v * t); const tp = (x / A - xp) / v; return [tp, xp]; };   // 第 1・2 段の形から t′ を決める
  // 光の信号 x = t を x′ = t′ に写すのは A = γ のときだけ
  const lightOK = (A) => { const [tp, xp] = L(A)([2, 2]); return Math.abs(xp - tp) < 1e-12; };
  ok(lightOK(g) && !lightOK(1) && !lightOK(1.1 * g), 'x′ = A(x − vt)・x = A(x′ + vt′) の形で光の信号を保つのは A = γ のときだけ');
  const T = L(g);
  let wi = 0, wf = 0;
  for (const e of [[1, 0.3], [-2, 5], [0.7, -1.2]]) {
    const [tp, xp] = T(e);
    wi = Math.max(wi, Math.abs((e[0] ** 2 - e[1] ** 2) - (tp ** 2 - xp ** 2)));
    wf = Math.max(wf, Math.abs(tp - g * (e[0] - v * e[1])), Math.abs(xp - g * (e[1] - v * e[0])));
  }
  ok(wf < 1e-12, 'x′ = γ(x − vt)、t′ = γ(t − vx/c²) と一致（第 6 段）');
  ok(wi < 1e-12, '世界間隔 t² − x² が不変（特別な場合の記述）');
  // 速さ u の物体は S′ で (u − v)/(1 − uv)
  const u = 0.9, [t1, x1] = T([1, u]);
  ok(Math.abs(x1 / t1 - (u - v) / (1 - u * v)) < 1e-12, '速さの合成則が出る（光速を超えない）');
  // v ≪ c でガリレイ変換（c = 3e8 の単位で、v = 30 m/s、|x| ≪ c²t/v）
  const C = 3e8, vs = 30, gs = 1 / Math.sqrt(1 - (vs / C) ** 2), t = 10, x = 100;
  ok(Math.abs(gs * (x - vs * t) - (x - vs * t)) < 1e-9 && Math.abs(gs * (t - vs * x / C ** 2) - t) < 1e-12, 'v ≪ c・|x| ≪ c²|t|/v でガリレイ変換に戻る');
}

// ---------------------------------------------------------------- 調和振動子（ħ = m = ω = 1）
{
  // 位置表示の差分：H = −½ d²/dx² + ½ x²（生成・消滅演算子を使わない）
  const N = 320, Lx = 8, h = 2 * Lx / (N + 1);
  const xs = Array.from({ length: N }, (_, i) => -Lx + (i + 1) * h);
  const Hm = xs.map((xi, i) => xs.map((_, j) => (i === j ? 1 / (h * h) + 0.5 * xi * xi : Math.abs(i - j) === 1 ? -0.5 / (h * h) : 0)));
  const ev = eigSym(Hm).values.slice(0, 5);
  ok(ev.every((e, n) => Math.abs(e - (n + 0.5)) < 5e-3), `差分で求めた固有値 ${ev.map(e => e.toFixed(4)).join('・')} が n + 1/2 と一致（誤差は刻みの 2 乗の程度）`);
  ok(ev.slice(1).every((e, i) => Math.abs(e - ev[i] - 1) < 5e-3), '準位の間隔がどれも ħω（はしご）');
  // 交換子の計算の確かめ：多項式の上で x・p = −i d/dx を作用させる（記号ではなく、係数の配列で厳密に）
  // 多項式 f(x) = Σ c_k x^k に、a = (x + i p)/√2 = (x + d/dx)/√2、a† = (x − d/dx)/√2
  const X = (c) => [0, ...c], Dd = (c) => c.slice(1).map((v, k) => v * (k + 1));
  const add = (p, q, s = 1) => Array.from({ length: Math.max(p.length, q.length) }, (_, k) => (p[k] || 0) + s * (q[k] || 0));
  const A = (c) => add(X(c), Dd(c)).map(v => v / Math.SQRT2), Ad = (c) => add(X(c), Dd(c), -1).map(v => v / Math.SQRT2);
  const H = (c) => add(Dd(Dd(c)).map(v => -0.5 * v), X(X(c)).map(v => 0.5 * v));
  const f = [0.3, -1.2, 0.7, 2.1, -0.4];
  const comm = add(A(Ad(f)), Ad(A(f)), -1);
  ok(comm.every((v, k) => Math.abs(v - (f[k] || 0)) < 1e-12), '[a, a†] f = f（多項式の上で厳密に：第 1 段）');
  const rhs = add(Ad(A(f)), f.map(v => 0.5 * v)), lhs = H(f);
  ok(Array.from({ length: Math.max(rhs.length, lhs.length) }).every((_, k) => Math.abs((rhs[k] || 0) - (lhs[k] || 0)) < 1e-12), 'H = a†a + 1/2（ħω = 1、多項式の上で厳密に：第 2・3 段）');
}

console.log(`相対論・量子力学の導出の数値検算：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
