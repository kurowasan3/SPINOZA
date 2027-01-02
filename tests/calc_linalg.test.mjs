// 行列の数値計算（js/calc/linalg.js）と計算パネルの数値計算（js/calc/panel.js）を、解析値と比べて確かめる
import { parseMatrix, lu, eigSym, eigGeneral, isSymmetric } from '../js/calc/linalg.js';
import { integrateExpr, eigenOf, texNum, texC, matTeX, MAX_N } from '../js/calc/panel.js';
import { validateLearnBlocks } from '../js/explain/validate.js';

let n = 0, bad = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.log('✗ ' + msg); } };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg}：${a} と ${b}`);
const throws = (f, re, msg) => { try { f(); ok(false, `${msg}：例外が出ない`); } catch (e) { ok(re.test(e.message), `${msg}：${e.message}`); } };

// 読み方
ok(JSON.stringify(parseMatrix('2 -1; -1 2')) === '[[2,-1],[-1,2]]', '「;」区切り');
ok(JSON.stringify(parseMatrix('[[1,2],[3,4]]')) === '[[1,2],[3,4]]', '[[…]] の形');
ok(JSON.stringify(parseMatrix('1, 2\n3, 4')) === '[[1,2],[3,4]]', '改行とカンマ');
throws(() => parseMatrix('1 2; 3'), /そろって/, '行の長さの不一致');
throws(() => parseMatrix(''), /空/, '空');

// 行列式と連立一次方程式
const A3 = [[1, 2, 3], [4, 5, 6], [7, 8, 10]];
near(lu(A3).det, -3, 1e-12, '3×3 の行列式');
const x = lu(A3).solve([6, 15, 25]);
[1, 1, 1].forEach((v, i) => near(x[i], v, 1e-12, `連立の解 x${i + 1}`));
ok(lu([[1, 2], [2, 4]]).singular === true && lu([[1, 2], [2, 4]]).det === 0, '特異な行列を見分ける');

// 対称：3 つの質点をばねでつないだ行列（固有値 2 − √2, 2, 2 + √2）
const K = [[2, -1, 0], [-1, 2, -1], [0, -1, 2]];
const s = eigSym(K);
[2 - Math.SQRT2, 2, 2 + Math.SQRT2].forEach((v, i) => near(s.values[i], v, 1e-12, `対称の固有値 ${i + 1}`));
ok(s.residual < 1e-12, `残差 ${s.residual}`);
let orth = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) orth = Math.max(orth, Math.abs(s.vectors[i].reduce((t, v, k) => t + v * s.vectors[j][k], 0) - (i === j ? 1 : 0)));
ok(orth < 1e-12, `固有ベクトルが正規直交 ${orth}`);
near(s.vectors[0][0], 0.5, 1e-12, '最小の固有値の固有ベクトル (1/2, 1/√2, 1/2)');
near(s.vectors[0][1], Math.SQRT1_2, 1e-12, '同 第 2 成分');
// 重なった固有値・対角
const d = eigSym([[3, 0], [0, 3]]); ok(d.values[0] === 3 && d.values[1] === 3, '重なった固有値');
// 大きめ（10×10 の離散ラプラシアン：2 − 2cos(kπ/11)）
const L10 = Array.from({ length: 10 }, (_, i) => Array.from({ length: 10 }, (_, j) => (i === j ? 2 : Math.abs(i - j) === 1 ? -1 : 0)));
const e10 = eigSym(L10);
ok(e10.values.every((v, k) => Math.abs(v - (2 - 2 * Math.cos((k + 1) * Math.PI / 11))) < 1e-11), '10×10 の固有値を解析値と比べる');
throws(() => eigSym([[1, 2], [3, 4]]), /対称/, '対称でない行列をヤコビ法に渡さない');

// 一般：回転（±i）、巡回置換（1 の 3 乗根）、実固有値
const rot = eigGeneral([[0, 1], [-1, 0]]).values;
ok(rot.length === 2 && rot.every(z => Math.abs(z.re) < 1e-12 && Math.abs(Math.abs(z.im) - 1) < 1e-12), '回転の固有値 ±i');
const cyc = eigGeneral([[0, 1, 0], [0, 0, 1], [1, 0, 0]]).values;
ok(cyc.filter(z => Math.abs(z.re + 0.5) < 1e-12 && Math.abs(Math.abs(z.im) - Math.sqrt(3) / 2) < 1e-12).length === 2 && cyc.some(z => Math.abs(z.re - 1) < 1e-12 && z.im === 0), '巡回置換の固有値は 1 の 3 乗根');
const up = eigGeneral([[1, 2], [0, 3]]).values;
near(up[0].re, 1, 1e-12, '上三角の固有値 1'); near(up[1].re, 3, 1e-12, '上三角の固有値 3');
const g = eigGeneral(A3).values;
near(g.reduce((t, z) => t + z.re, 0), 16, 1e-10, '固有値の和 = トレース');
near(g.reduce((t, z) => t * z.re, 1), -3, 1e-10, '固有値の積 = 行列式');
// 4×4 のコンパニオン行列（根 1, 2, 3, 4）
const comp = [[10, -35, 50, -24], [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]];
const cr = eigGeneral(comp).values.map(z => z.re);
[1, 2, 3, 4].forEach((v, i) => near(cr[i], v, 1e-9, `多項式の根 ${v}`));
ok(isSymmetric(K) && !isSymmetric(A3), '対称かどうか');

// 計算パネル：定積分
const gi = integrateExpr('exp(-x^2)', '-10', '10');
near(gi.value, Math.sqrt(Math.PI), 1e-9, 'ガウス積分'); ok(gi.ok && gi.method === '適応シンプソン法', '手法を返す');
near(integrateExpr('sin(x)', '0', 'pi').value, 2, 1e-10, '端に pi');
near(integrateExpr('1/(1+x^2)', '0', 'sqrt(3)').value, Math.PI / 3, 1e-10, '端に sqrt(3)');
ok(integrateExpr('x^2', '0', '1').tex.f.includes('x'), 'TeX を返す');
throws(() => integrateExpr('a*x', '0', '1'), /係数の文字/, '係数の文字は使えない');
throws(() => integrateExpr('x', '', '1'), /下端と上端/, '端が空');
throws(() => integrateExpr('', '0', '1'), /被積分関数/, '関数が空');
ok(integrateExpr('1/x', '-1', '1').ok === false, '0 で割る点を含む積分は値を出さない');

// 計算パネル：固有値
const ep = eigenOf('2 -1; -1 2');
ok(ep.symmetric && Math.abs(ep.values[0].re - 1) < 1e-12 && Math.abs(ep.values[1].re - 3) < 1e-12 && ep.vectors.length === 2, '対称 2×2：固有値 1, 3 と固有ベクトル');
const en = eigenOf('0 1; -1 0');
ok(!en.symmetric && en.vectors === null && en.check < 1e-12, '対称でない：固有値だけ・和と積の照合');
near(eigenOf('sqrt(2) 0; 0 pi').values[1].re, Math.PI, 1e-15, '要素に式');
throws(() => eigenOf('1 2 3; 4 5 6'), /正方行列/, '正方でない');
throws(() => eigenOf('k 1; 1 k'), /文字/, '要素に文字');
throws(() => eigenOf(Array.from({ length: MAX_N + 1 }, () => Array(MAX_N + 1).fill(1).join(' ')).join(';')), /まで/, '大きすぎる行列');
ok(texNum(1.5e-7) === '1.50000\\times 10^{-7}' && texNum(2) === '2', `TeX の数 ${texNum(1.5e-7)}`);
ok(texC({ re: 0, im: -1 }) === '-1\\,i' && texC({ re: 1, im: 2 }) === '1 + 2\\,i', 'TeX の複素数');
ok(matTeX([[1, 0], [0, 1]]) === '\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}', 'TeX の行列');

// 講義の計算ブロック（op: integrate・eigen）の検査
const ctx = { integrate: integrateExpr, eigen: eigenOf };
const blk = (op, input) => [{ type: 'calc', id: 'c1', op, input, text: 't' }];
ok(validateLearnBlocks(blk('integrate', 'x^2 @ 0..1'), ctx).length === 0, '積分のブロックが通る');
ok(validateLearnBlocks(blk('integrate', 'a*x @ 0..1'), ctx).some(e => /係数の文字/.test(e.msg)), '積分のブロックの誤りを見つける');
ok(validateLearnBlocks(blk('integrate', 'x^2'), ctx).some(e => /@/.test(e.msg)), '範囲のない積分のブロック');
ok(validateLearnBlocks(blk('eigen', '2 1; 1 2'), ctx).length === 0, '固有値のブロックが通る');
ok(validateLearnBlocks(blk('eigen', '1 2 3'), ctx).length > 0, '固有値のブロックの誤りを見つける');

console.log(`行列・定積分の数値計算：${n - bad} 件合格、${bad} 件失敗`);
process.exit(bad ? 1 : 0);
