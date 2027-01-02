// 学習カード（v0.20.3〜 試作）の単体テスト：検査器（スキーマ・意味・解法カードとの ID の名前空間・前提の循環・確認の状態）、
// 解析力学のカード 9 枚の理解度チェックの答えと、例の数学の独立の計算（AI の検算で、人の確認の代わりではない）
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLearn, learnContext, validateCardFile, requiresCycles } from '../tools/check_learn.mjs';
import { gradeQuiz, blocksHTML } from '../js/explain/render.js';
import { parseSpec, checkField } from '../js/answer.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const doc = JSON.parse(readFileSync(join(ROOT, 'content/cards/AM.json'), 'utf8'));
const card = (id) => doc.cards.find(c => c.id === id);
const PILOT = ['generalized-coordinates', 'lagrangian', 'action-functional', 'stationary-action', 'euler-lagrange', 'cyclic-coordinate', 'action-not-minimum', 'newton-vs-lagrange', 'polar-free-particle'];   // 試作（v0.20.3）の 9 枚
const pilot = doc.cards.filter(c => PILOT.includes(c.id));

// ---------------------------------------------------------------- 検査器
const { report, cards } = checkLearn();
const nCards = (await import('node:fs')).readdirSync(join(ROOT, 'content/cards')).filter(f => f.endsWith('.json')).reduce((s, f) => s + JSON.parse(readFileSync(join(ROOT, 'content/cards', f), 'utf8')).cards.length, 0);
ok(report.length === 0 && cards === nCards && nCards >= 9, `カード ${cards} 枚と講義が検査を通る ${report.map(r => r.file + r.path + r.msg).join(' / ')}`);
ok(pilot.length === 9 && pilot.every(c => c.review.status === 'human-checked' && c.review.human.physics.by === 'Mitoka' && c.review.human.pedagogy.by === 'Mitoka'), '試作のカード 9 枚は人が確認済み（2027-01-02、Mitoka の回答を記録）');
ok(new Set(pilot.map(c => c.kind)).size === 8 - 1 && !pilot.some(c => c.kind === 'formula'), '試作のカードは公式以外の 7 種を使う');
const ctx = learnContext();
const broken = (f) => { const x = JSON.parse(JSON.stringify(doc)); f(x); return validateCardFile(x, ctx, 'AM.json'); };
const has = (errs, re) => errs.some(e => re.test(e.msg));
const by = (x, id) => x.cards.find(c => c.id === id);
ok(has(broken(x => { x.cards.push(JSON.parse(JSON.stringify(x.cards[0]))); }), /重複/), 'カード ID の重複');
ok(has(broken(x => { x.cards[0].id = 'variational-method'; }), /解法カードの ID/), '解法カードと同じ ID は使えない（名前空間は共通）');
ok(has(broken(x => { delete by(x, 'euler-lagrange').statement; }), /主張（statement：式）が要ります/), '定理には主張の式が要る');
ok(has(broken(x => { by(x, 'stationary-action').statement.assumptions = []; }), /仮定・条件が要ります/), '法則には仮定・条件が要る');
ok(has(broken(x => { by(x, 'newton-vs-lagrange').blocks = [{ type: 'paragraph', id: 'b1', text: 'x' }]; }), /表（table）が要ります/), '比較には表が要る');
ok(has(broken(x => { by(x, 'lagrangian').checks = [{ type: 'paragraph', id: 'q1', text: 'x' }]; }), /quiz だけ/), '理解度チェックは quiz だけ');
ok(has(broken(x => { by(x, 'lagrangian').rel.uses = ['no-such-technique']; }), /解法カード「no-such-technique」/), '無い解法カードの参照');
ok(has(broken(x => { by(x, 'lagrangian').rel.requires = ['no-such-card']; }), /カード「no-such-card」/), '無いカードの参照');
ok(has(broken(x => { by(x, 'lagrangian').rel.practice = ['AM-99-999']; }), /問題「AM-99-999」/), '無い問題の参照');
ok(has(broken(x => { by(x, 'lagrangian').fields = ['ME-07']; }), /科目 AM のものではありません/), 'ほかの科目の分野');
ok(has(broken(x => { by(x, 'lagrangian').title = '$L$'; }), /数式を書かない/), '題に数式を書かない');
ok(has(broken(x => { by(x, 'lagrangian').review = { status: 'human-checked', author: 'AI', human: { physics: { by: 'x', at: '2027-01-01' }, pedagogy: null } }; }), /両方の確認の記録/), '教育の確認なしに human-checked にできない');
ok(has(broken(x => { by(x, 'lagrangian').review = { status: 'ai-draft', author: 'AI', human: { physics: { by: 'x', at: '2027-01-01' }, pedagogy: null } }; }), /ai-draft」のまま/), '人の記録があるのに ai-draft は誤り');
ok(has(broken(x => { by(x, 'euler-lagrange').checks[0].answer = '証明'; }), /自動で採点できる答え/), 'カードの中のブロックの意味の検査（式の答え）');
ok(requiresCycles([{ id: 'a', rel: { requires: ['b'] } }, { id: 'b', rel: { requires: ['c'] } }, { id: 'c', rel: { requires: ['a'] } }]).length === 1 && requiresCycles(doc.cards).length === 0, '前提の循環を見つける（今のカードには無い）');

// ---------------------------------------------------------------- 講義との結びつき
const lec = JSON.parse(readFileSync(join(ROOT, 'content/lectures/lec-lagrange-equation.json'), 'utf8'));
const refs = lec.blocks.filter(b => b.type === 'card').map(b => b.ref);
ok(refs.length === 3 && refs.every(r => card(r)), `講義の本文のカードの参照 ${refs.length} つがすべて存在する`);
ok(lec.rel.teaches.length === 6 && lec.rel.teaches.every(r => card(r)), '講義が扱うカード（teaches）はすべて存在する');
const idx = JSON.parse(readFileSync(join(ROOT, 'data/learn/index.json'), 'utf8'));
ok(idx.cards.length === nCards && idx.cards.filter(c => PILOT.includes(c.id)).length === 9 && idx.cards.filter(c => PILOT.includes(c.id)).every(c => c.status === 'human-checked') && idx.cards.filter(c => !PILOT.includes(c.id)).every(c => c.status === 'human-checked') && /^[0-9a-f]{10}$/.test(idx.cardFiles.AM) && idx.teaches['lec-lagrange-equation'].length === 6, '配信の一覧（cards・cardFiles・teaches）');

// ---------------------------------------------------------------- 理解度チェックの答え
const gradeExpr = (spec, text) => checkField(parseSpec(spec).parts[0].fields[0], { mode: 'plain', text });
const q = (id) => card(id).checks[0];
ok(q('generalized-coordinates').choices[q('generalized-coordinates').answer] === '4', '3 質点を棒 2 本でつないだ平面の系の自由度は 6 − 2 = 4');
ok(q('action-functional').choices[q('action-functional').answer] === 'J·s', '作用の単位は J·s');
ok(gradeQuiz(q('euler-lagrange'), '-g', gradeExpr).ok === true && gradeQuiz(q('euler-lagrange'), 'g', gradeExpr).ok === false, '鉛直上向きの自由落下：ẍ = −g');
ok(gradeQuiz(q('polar-free-particle'), 'r*w^2', gradeExpr).ok === true && gradeQuiz(q('polar-free-particle'), 'r w', gradeExpr).ok === false, '極座標：r̈ = r φ̇²');
ok(q('lagrangian').answer === false && q('stationary-action').answer === false && q('newton-vs-lagrange').answer === false, '正誤の問い 3 つの答え');

// ---------------------------------------------------------------- 例の数学（独立の計算）
{
  // 極座標の自由粒子：直交座標で等速直線運動させ、極座標の r(t), φ(t) を数値微分して r̈ = r φ̇² と mr²φ̇ 一定を確かめる
  const x = (t) => 1 + 0.7 * t, y = (t) => 0.4 + 0.2 * t;
  const r = (t) => Math.hypot(x(t), y(t)), ph = (t) => Math.atan2(y(t), x(t));
  const h = 1e-4, d1 = (f, t) => (f(t + h) - f(t - h)) / (2 * h), d2 = (f, t) => (f(t + h) - 2 * f(t) + f(t - h)) / (h * h);
  let worst = 0;
  for (const t of [0, 0.5, 2, 5]) worst = Math.max(worst, Math.abs(d2(r, t) - r(t) * d1(ph, t) ** 2));
  ok(worst < 1e-5, `極座標の自由粒子：等速直線運動で r̈ = r φ̇²（最大の差 ${worst.toExponential(1)}）`);
  const Lz = [0, 1, 3].map(t => r(t) ** 2 * d1(ph, t));
  ok(Lz.every(v => near(v, Lz[0], 1e-6)), 'r² φ̇（角運動量 / m）は一定');
}
{
  // 循環座標：中心力の L で p_φ = ∂L/∂φ̇ = m r² φ̇（数値微分）
  const m = 1.3, V = (r) => -1 / r;
  const L = (r, rd, pd) => 0.5 * m * (rd * rd + r * r * pd * pd) - V(r);
  const r = 1.7, rd = 0.3, pd = 0.9, h = 1e-6;
  const p = (L(r, rd, pd + h) - L(r, rd, pd - h)) / (2 * h);
  ok(near(p, m * r * r * pd, 1e-7), '中心力：∂L/∂φ̇ = m r² φ̇');
  ok(q('cyclic-coordinate').choices[q('cyclic-coordinate').answer].includes('mr^2\\dot\\varphi'), '循環座標の問いの答え');
}
{
  // 作用が最小でない：2 次の変化 (mτ/4)(π²/τ² − ω²) の符号が τ = π/ω で変わる（講義と同じ式を別に計算）
  const f = (tau, w) => tau / 4 * (Math.PI ** 2 / tau ** 2 - w * w);
  ok(f(Math.PI / 1.2 * 1.01, 1.2) < 0 && f(Math.PI / 1.2 * 0.99, 1.2) > 0, 'τ > π/ω で作用が減る方向がある');
  ok(q('action-not-minimum').choices[q('action-not-minimum').answer] === '$\\tau>\\pi/\\omega$', '注意のカードの問いの答え');
}

// ---------------------------------------------------------------- 描画（DOM なし）
for (const c of doc.cards) {
  const html = blocksHTML([...(c.blocks || []), ...(c.checks || [])], 'lx-' + c.id);
  ok(!html.includes('ex-unknown'), `${c.id}：本文と理解度チェックを描ける`);
}

console.log(`学習カード：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
