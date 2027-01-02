// 数値積分・数値微分（js/calc/quad.js）とグラフの接線・法線・面積（js/graph.js、v0.21.0〜）の単体テスト
//   期待値は解析的に求めた値（記号の結果を写さない）
import { integrate, deriv, fmt } from '../js/calc/quad.js';
import { analyze, analyzeFlat, tangentAt, areaOf } from '../js/graph.js';
import { validateLearnBlocks } from '../js/explain/validate.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

// ---------------------------------------------------------------- 数値積分：解析値と比べ、誤差の見積もりが実際の誤差を下回らない
const cases = [
  ['x^2 (0..1)', x => x * x, 0, 1, 1 / 3],
  ['sin (0..π)', Math.sin, 0, Math.PI, 2],
  ['e^{-x^2} (−3..3)', x => Math.exp(-x * x), -3, 3, Math.sqrt(Math.PI) * 0.9999779095030014],
  ['1/x (1..e)', x => 1 / x, 1, Math.E, 1],
  ['√x (0..1)（端で微分が無限大）', Math.sqrt, 0, 1, 2 / 3],
  ['cos(50x) (0..1)（速く振動）', x => Math.cos(50 * x), 0, 1, Math.sin(50) / 50],
  ['1/(1+x^2) (−10..10)', x => 1 / (1 + x * x), -10, 10, 2 * Math.atan(10)],
];
for (const [name, f, a, b, want] of cases) {
  const r = integrate(f, a, b);
  const err = Math.abs(r.value - want);
  ok(r.ok && err < 1e-8 && (r.error >= err * 0.1 || err < 1e-12), `${name}：${r.value} と解析値 ${want} の差 ${err.toExponential(1)}・見積もり ${r.error.toExponential(1)}`);
}
ok(near(integrate(x => x * x, 1, 0).value, -1 / 3, 1e-12), '上端と下端を逆にすると符号が反転');
ok(integrate(x => x, 2, 2).value === 0, '幅 0 の区間は 0');
let r = integrate(x => 1 / x, -1, 1);
ok(!r.ok && /定義されない|上限/.test(r.reason), `0 で割る点を含む区間は「求められない」と知らせる（${r.reason}）`);
r = integrate(x => 1 / Math.sqrt(Math.abs(x - 0.3)), 0, 1, { maxDepth: 20 });
ok(!r.ok && /上限/.test(r.reason), '特異点で分割の上限に達したら、値は目安と知らせる');
ok(!integrate(x => x, 0, Infinity).ok, '無限の範囲は扱わない（知らせる）');

// ---------------------------------------------------------------- 数値微分
for (const [name, f, x, want] of [['sin', Math.sin, 0.7, Math.cos(0.7)], ['e^x', Math.exp, 2, Math.exp(2)], ['x^3', x => x ** 3, -1.5, 6.75], ['ln', Math.log, 0.01, 100]]) {
  const d = deriv(f, x);
  ok(d.ok && near(d.value, want, 1e-8), `微分 ${name}(${x})：${d.value}（正しくは ${want}）`);
}
const dk = deriv(Math.abs, 0);
ok(!dk.ok && /微分できない/.test(dk.reason), '|x| の x = 0 は微分できないと知らせる');
ok(fmt(1 / 3) === '0.333333' && fmt(12345678) === '1.23457e+7' && fmt(0) === '0', '有効数字での表示');

// ---------------------------------------------------------------- グラフ：接線・法線・面積の行
const a1 = analyze('接線: sin(x) @ a');
ok(a1.kind === 'tangent' && !a1.normal && [...a1.params].join() === 'a', '「接線: sin(x) @ a」は接線、文字 a はスライダー');
let t = tangentAt(a1, { a: 0.5 });
ok(near(t.m, Math.cos(0.5), 1e-9) && near(t.y0, Math.sin(0.5), 1e-15), '接線の傾きと接点');
const a2 = analyze('法線: y=x^2 @ 1');
ok(a2.kind === 'tangent' && a2.normal && near(tangentAt(a2, {}).m, 2, 1e-9), '「法線: y=x^2 @ 1」（y= を付けても可）');
const a3 = analyze('面積: x^2 @ 0..a');
ok(a3.kind === 'area' && near(areaOf(a3, { a: 3 }).value, 9, 1e-12), '「面積: x^2 @ 0..a」で a = 3 のとき 9');
ok(near(areaOf(analyze('面積: sin(x) @ 0..2pi'), {}).value, 0, 1e-9), '面積は符号つき（sin の 1 周期で 0）');
ok(analyze('tangent: cos(x) @ 0').kind === 'tangent' && analyze('area: x @ 0..1').kind === 'area' && analyze('積分： x @ 0〜1').kind === 'area', '英語の名前・全角のコロン・〜 でも書ける');
for (const [src, re] of [['接線: x^2+y^2=1 @ 0', /y = f\(x\)/], ['接線: sin(x) @ x', /接点の x 座標/], ['面積: x @ 0..y', /範囲/]]) {
  let e = null; try { analyze(src); } catch (err) { e = err; }
  ok(e && re.test(e.message), `誤りを知らせる：${src}`);
}
ok(analyze('y=x^2').kind === 'fx' && analyze('x^2+y^2=1').kind === 'implicit', '（今までの式の読み方は変わらない）');

// ---------------------------------------------------------------- 講義の操作できるグラフ（plot）でも使える
const blocks = [{ type: 'plot', id: 'p', exprs: ['y=x^3-x', '接線: x^3-x @ c', '面積: x^3-x @ -1..c'], params: { c: [0.5, -1.5, 1.5] }, view: [-2, 2, -2, 2], alt: '接線と面積' }];
ok(validateLearnBlocks(blocks, { analyze: analyzeFlat, models: {} }).length === 0, '講義の plot ブロックで接線・面積の行が使え、スライダーの文字も検査できる');
ok(validateLearnBlocks([{ ...blocks[0], params: {} }], { analyze: analyzeFlat, models: {} }).some(e => /文字「c」/.test(e.msg)), '接線の接点の文字にスライダーが無いと検査で見つかる');

console.log(`数値積分・数値微分・グラフの接線と面積：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
