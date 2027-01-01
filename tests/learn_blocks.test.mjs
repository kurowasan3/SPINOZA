// 学習コンテンツ（講義・学習カード・導出）の共通ブロック（v0.20.1）の単体テスト
//   スキーマが生成物として最新・構造化解説の 16 種と食い違わない・新しい 8 種＋calc の検査・不正なデータの検出・描画（DOM なし）・理解度チェックの採点
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { validateSchema, validateLearnBlocks, texErrorsBlocks, KNOWN_BLOCKS, LEARN_BLOCKS, LEARN_NEW_BLOCKS, flatBlocks } from '../js/explain/validate.js';
import { blocksHTML, explanationHTML, gradeQuiz } from '../js/explain/render.js';
import { buildLearnSchema } from '../tools/build_learn_schema.mjs';
import { analyzeFlat } from '../js/graph.js';
import { parseSpec, checkField } from '../js/answer.js';
import { loadContext } from '../tools/check_explanations.mjs';
import { eomFromLagrangian, checkAgainstNumeric } from '../js/calc/diff.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const katex = require(join(ROOT, 'vendor/katex.min.js'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// ================================================================ スキーマ
const schema = JSON.parse(readFileSync(join(ROOT, 'content/schema/learn.schema.json'), 'utf8'));
const exSchema = JSON.parse(readFileSync(join(ROOT, 'content/schema/explanation.schema.json'), 'utf8'));
ok(JSON.stringify(buildLearnSchema()) === JSON.stringify(schema), 'learn.schema.json が生成物として最新（node tools/build_learn_schema.mjs）');
const types = schema.$defs.block.oneOf.map(b => b.properties.type.const);
const exTypes = exSchema.properties.blocks.items.oneOf.map(b => b.properties.type.const);
ok(types.length === 25 && exTypes.length === 16 && exTypes.every(t => types.includes(t)), `学習のブロックは構造化解説の 16 種＋9 種＝25 種（${types.length}）`);
ok(JSON.stringify(schema.$defs.block.oneOf.slice(0, 16)) === JSON.stringify(exSchema.properties.blocks.items.oneOf), '16 種の定義は構造化解説と同一（写し間違いが無い）');
ok(KNOWN_BLOCKS.size === 16 && LEARN_BLOCKS.size === 25 && LEARN_NEW_BLOCKS.length === 9, '構造化解説の表示は 16 種のまま、学習コンテンツは 25 種すべてを表示（calc は v0.20.5 から）');
ok(types.every(t => LEARN_BLOCKS.has(t)), 'スキーマの型はすべて表示できる');

// ================================================================ 正しい例（新しい 9 種すべて）
const ctx = { ...loadContext(), analyze: analyzeFlat, parseSpec, eom: eomFromLagrangian, eomCheck: checkAgainstNumeric, cardIds: new Set(['stationary-action']), derivationIds: new Set(['euler-lagrange-equation']), lectureIds: new Set(['lec-lagrange-equation']), goalIds: new Set(['g1']) };
delete ctx.problemIds;
const sample = () => [
  { type: 'section', id: 's1', title: '作用と停留' },
  { type: 'definition', id: 'd1', term: '作用', text: '経路 $q(t)$ に数を対応させる汎関数。', tex: 'S[q]=\\int_{t_1}^{t_2}L(q,\\dot q,t)\\,dt', symbols: [['L', 'ラグランジアン', 'J']] },
  { type: 'theorem', id: 't1', name: 'オイラー＝ラグランジュ方程式', assumptions: ['端点を固定した変分', '$L$ が 2 回連続微分可能'], statement: '$S$ が停留する経路は次を満たす。', tex: '\\frac{d}{dt}\\frac{\\partial L}{\\partial\\dot q}-\\frac{\\partial L}{\\partial q}=0', proof: { derivation: 'euler-lagrange-equation' } },
  { type: 'approximation', id: 'a1', what: '$\\sin\\theta\\approx\\theta$', condition: '$|\\theta|\\ll 1$', validity: '振幅 0.3 rad で周期のずれは約 0.6%', breakdown: '大振幅では周期が振幅による' },
  { type: 'example', id: 'e1', title: '単振り子', text: '一般化座標に $\\theta$ をとる。', steps: [{ tex: 'L=\\tfrac12 ml^2\\dot\\theta^2+mgl\\cos\\theta', reason: '運動エネルギーから位置エネルギーを引く' }] },
  { type: 'example', id: 'e2', title: '作用が最小でない経路', text: '十分長い時間の調和振動子では停留点は鞍点になる。', counter: true },
  { type: 'aside', id: 'x1', title: '発展：共役点', blocks: [{ type: 'paragraph', id: 'x1p', text: '時間が半周期を超えると…' }, { type: 'formula', id: 'x1f', tex: 'T>\\pi/\\omega' }] },
  { type: 'card', id: 'c1', ref: 'stationary-action' },
  { type: 'quiz', id: 'q1', form: 'choice', prompt: '作用の次元は？', choices: ['エネルギー', 'エネルギー×時間', '運動量'], answer: 1, explain: '$L$ はエネルギー、$dt$ は時間。', goal: 'g1' },
  { type: 'quiz', id: 'q2', form: 'truefalse', prompt: '作用はいつも最小になる。', answer: false, explain: '停留であって最小とは限らない。' },
  { type: 'quiz', id: 'q3', form: 'expr', prompt: '$L=\\frac12 m\\dot x^2-\\frac12 kx^2$ のとき $\\partial L/\\partial \\dot x$ は？（$\\dot x$ は v と書く）', answer: 'm v', explain: '$m\\dot x$（運動量）。' },
  { type: 'plot', id: 'p1', exprs: ['y=A*sin(k*x)'], params: { A: [1, 0, 2], k: [1, 0.5, 4, 0.5] }, view: [-6, 6, -2.5, 2.5], alt: '正弦波', caption: '$A$ と $k$ を動かす' },
  { type: 'calc', id: 'k1', op: 'eom-from-lagrangian', input: "L = m l^2 θ'^2/2 + m g l cos θ", vars: ['θ'], text: 'ラグランジアンから運動方程式を出す', model: 'pendulum' },
];
const check = (blocks) => [...validateSchema(blocks, schema.$defs.blocks, schema, '$.blocks'), ...validateLearnBlocks(blocks, ctx)];
const good = sample();
const e0 = check(good);
ok(e0.length === 0, `正しい例（新しい 9 種を含む ${good.length} ブロック）が通る：${e0.map(e => e.path + ' ' + e.msg).join(' / ')}`);
const tx = texErrorsBlocks(good, katex);
ok(tx.errors.length === 0 && tx.count >= 14, `数式 ${tx.count} 個が KaTeX で描ける ${tx.errors.map(e => e.path + e.msg).join(' / ')}`);
ok(flatBlocks(good).length === good.length + 2, '補足（aside）の中のブロックも数える');

// ================================================================ 不正なデータの検出（1 か所ずつ壊す）
const broken = (f) => { const x = sample(); f(x); return check(x); };
const by = (id) => (x) => x.find(b => b.id === id);
const has = (errs, re) => errs.some(e => re.test(e.msg));
ok(has(broken(x => { delete by('a1')(x).breakdown; }), /「breakdown」がありません/), '近似は「外れると」（breakdown）が必須');
ok(has(broken(x => { by('t1')(x).assumptions = []; }), /1 個以上必要/), '定理は仮定が 1 つ以上必要');
ok(has(broken(x => { by('t1')(x).proof = {}; }), /derivation・lecture・text のどれか/), '証明の参照が空');
ok(has(broken(x => { by('t1')(x).proof = { derivation: 'no-such' }; }), /導出「no-such」がありません/), '証明の導出が無い');
ok(has(broken(x => { by('q1')(x).answer = 3; }), /選択肢の番号/), '4 択の答えが範囲外');
ok(has(broken(x => { by('q1')(x).choices = ['a', 'a', 'b']; }), /同じ選択肢/), '同じ選択肢');
ok(has(broken(x => { by('q2')(x).choices = ['a', 'b']; }), /選択肢は要りません/), '正誤の問いに選択肢');
ok(has(broken(x => { by('q2')(x).answer = 'false'; }), /true か false/), '正誤の答えが真偽値でない');
ok(has(broken(x => { by('q3')(x).answer = '証明'; }), /自動で採点できる答え/), '式の入力の答えが自己採点');
ok(has(broken(x => { by('q1')(x).goal = 'g9'; }), /学習目標「g9」/), '無い学習目標');
ok(has(broken(x => { by('p1')(x).params = { A: [1, 0, 2] }; }), /文字「k」にスライダー/), 'グラフの文字にスライダーが無い');
ok(has(broken(x => { by('p1')(x).view = [1, -1, 0, 1]; }), /xmax > xmin/), 'グラフの表示範囲が逆');
ok(has(broken(x => { by('p1')(x).params.A = [3, 0, 2]; }), /範囲の外/), 'スライダーの初めの値が範囲の外');
ok(has(broken(x => { by('p1')(x).exprs = ['y=sin(']; }), /描けません/), '描けない式');
ok(has(broken(x => { by('x1')(x).blocks.push({ type: 'aside', id: 'x2', title: 't', blocks: [{ type: 'paragraph', id: 'x2p', text: 'a' }] }); }), /補足（aside）の中に補足/), '補足の入れ子');
ok(has(broken(x => { by('x1')(x).blocks[0].id = 'd1'; }), /「d1」が重複/), '補足の中と外の ID の重複');
ok(has(broken(x => { by('c1')(x).ref = 'no-such-card'; }), /カード「no-such-card」がありません/), '無いカードの参照');
ok(has(broken(x => { by('d1')(x).text = '【要記入】'; }), /まだ書いていない/), '書きかけ（【要記入】）');
ok(has(broken(x => { by('k1')(x).model = 'no-model'; }), /モデル「no-model」/), '計算パネルの無いモデル');
ok(has(broken(x => { by('k1')(x).input = "L = m x^2"; by('k1')(x).vars = ['x']; }), /計算できません/), '計算パネル：速度の 2 次の項が無いラグランジアンは計算できない');
ok(has(broken(x => { by('k1')(x).vars = ['th']; }), /計算できません/), '計算パネル：座標は 1 文字');
ok(has(broken(x => { x.push({ type: 'simulation', id: 'sm', model: 'pendulum', text: 't', params: { zzz: 1 } }); }), /パラメータ「zzz」/), '16 種の検査（シミュレーションのパラメータ）も学習コンテンツで効く');
ok(has(broken(x => { x.push({ type: 'hologram', id: 'h' }); }), /未対応のブロック「hologram」/), '未対応のブロック');

// ================================================================ 描画（DOM なし）
const html = blocksHTML(good, 'lx-test');
ok(!html.includes('ex-unknown') && html.includes('class="ex-box lx-calc"') && html.includes('value="m l^2 θ&#39;^2/2 + m g l cos θ"') || html.includes("value=\"m l^2 θ'^2/2 + m g l cos θ\""), '新しい 9 種はすべて描ける（計算パネルは入力欄に式を入れておく）');
for (const [cls, what] of [['lx-def', '定義'], ['lx-thm', '定理'], ['lx-approx', '近似'], ['lx-example', '例'], ['lx-counter', '反例'], ['lx-aside', '補足'], ['lx-cardref', 'カードの参照'], ['lx-quiz', '理解度チェック'], ['lx-plot', '操作できるグラフ']]) ok(html.includes(`class="${cls}`) || html.includes(` ${cls}`), `${what}（${cls}）を描く`);
ok(html.includes('id="lx-test-x1p"') && html.includes('id="lx-test-d1"'), '要素 ID は渡した頭＋ブロック ID（補足の中も）');
ok(html.includes('href="#der=euler-lagrange-equation"') && html.includes('href="#card=stationary-action"'), '定理の証明は導出へ、カードはカードの画面へのリンク');
ok((html.match(/class="btn lx-opt"/g) || []).length === 5 && html.includes('class="lx-in"'), '4 択 3 つ＋正誤 2 つのボタン、式の入力欄');
ok(!/<script|<img/i.test(blocksHTML([{ type: 'definition', id: 'z', term: '<script>x</script>', text: '<img onerror=1>' }], 'z')), '本文の HTML はエスケープする');
// 構造化解説の表示は 16 種だけ（新しい型を混ぜても表示しない）
const ex = JSON.parse(readFileSync(join(ROOT, 'content/explanations/PM-03-001.json'), 'utf8'));
const exWithNew = { ...ex, blocks: [...ex.blocks, { type: 'definition', id: 'zz', term: 't', text: 't' }] };
ok(/ex-unknown" data-type="definition"/.test(explanationHTML(exWithNew)) && !explanationHTML(ex).includes('lx-'), '構造化解説は 16 種のまま（新しい型は表示しない）');

// ================================================================ 理解度チェックの採点
const q = (id) => good.find(b => b.id === id);
const gradeExpr = (spec, text) => checkField(parseSpec(spec).parts[0].fields[0], { mode: 'plain', text });
ok(gradeQuiz(q('q1'), '1').ok === true && gradeQuiz(q('q1'), '0').ok === false, '4 択の採点');
ok(gradeQuiz(q('q2'), 'false').ok === true && gradeQuiz(q('q2'), 'true').ok === false, '正誤の採点');
ok(gradeQuiz(q('q3'), 'v*m', gradeExpr).ok === true && gradeQuiz(q('q3'), 'm', gradeExpr).ok === false, '式の採点（書き方が違っても同じなら正解）');
ok(gradeQuiz(q('q3'), 'm v').ok === null, '式の採点器を渡さなければ採点しない（ok: null）');

console.log(`学習コンテンツのブロック：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
