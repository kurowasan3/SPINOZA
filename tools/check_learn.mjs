// 学習コンテンツ（講義 v0.20.2〜・学習カード v0.20.3〜・導出物理 v0.20.4〜）の検査
//   スキーマ（content/schema/learn.schema.json の $defs.lecture）・ブロックの意味（validateLearnBlocks）・数式（KaTeX）・
//   講義の意味：ファイル名と ID、確認の状態と記録の食い違い、学習目標ごとの理解度チェック、分野・章・関連問題・モデルの存在、data/learn/ の一致
//   node tools/check_learn.mjs     … 誤りがあれば一覧を出して終了コード 1
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { validateSchema, validateLearnBlocks, texErrorsBlocks, flatBlocks } from '../js/explain/validate.js';
import { analyzeFlat } from '../js/graph.js';
import { parseSpec } from '../js/answer.js';
import { eomFromLagrangian, checkAgainstNumeric } from '../js/calc/diff.js';
import { integrateExpr, eigenOf } from '../js/calc/panel.js';
import { loadContext } from './check_explanations.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

export function learnContext() {
  const base = loadContext();
  const schema = JSON.parse(readFileSync(join(ROOT, 'content/schema/learn.schema.json'), 'utf8'));
  const tax = JSON.parse(readFileSync(join(ROOT, 'content/taxonomy.json'), 'utf8'));
  const dir = join(ROOT, 'content/lectures');
  const lectureFiles = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')).sort() : [];
  const lectureIds = new Set(lectureFiles.map(f => f.replace(/\.json$/, '')));
  const cdir = join(ROOT, 'content/cards');
  const cardFiles = existsSync(cdir) ? readdirSync(cdir).filter(f => f.endsWith('.json')).sort() : [];
  const cardDocs = cardFiles.map(f => [f, JSON.parse(readFileSync(join(cdir, f), 'utf8'))]);
  const cardIds = new Set(cardDocs.flatMap(([, d]) => (d.cards || []).map(c => c.id)));
  const tdoc = JSON.parse(readFileSync(join(ROOT, 'content/techniques.json'), 'utf8'));
  const techIds = new Set(tdoc.techniques.map(t => t.id));
  const techAll = new Set([...techIds, ...tdoc.techniques.flatMap(t => t.former || [])]);
  const ddir = join(ROOT, 'content/derivations');
  const derivationFiles = existsSync(ddir) ? readdirSync(ddir).filter(f => f.endsWith('.json')).sort() : [];
  const derivationIds = new Set(derivationFiles.map(f => f.replace(/\.json$/, '')));
  const v18 = existsSync(join(ROOT, 'content/derivations.json')) ? JSON.parse(readFileSync(join(ROOT, 'content/derivations.json'), 'utf8')) : { items: [] };
  const v18Ids = new Set((v18.items || []).map(x => x.id));
  const v18ById = new Map((v18.items || []).map(x => [x.id, x]));
  return { ...base, learnSchema: schema, fieldKeys: new Set(tax.fields.map(f => f.key)), lectureFiles, lectureIds, cardFiles, cardDocs, cardIds, techIds, techAll, derivationFiles, derivationIds, v18Ids, v18ById, analyze: analyzeFlat, parseSpec, eom: eomFromLagrangian, eomCheck: checkAgainstNumeric, integrate: integrateExpr, eigen: eigenOf };
}

const review = (r, err, p) => {
  const h = r.human || {};
  const phys = !!h.physics, ped = !!h.pedagogy;
  if (r.status === 'ai-draft' && (phys || ped)) err(p, '人の確認の記録があるのに「ai-draft」のままです');
  if (r.status === 'physics-checked' && !(phys && !ped)) err(p, '「physics-checked」は物理・数学の確認の記録だけがあるときです');
  if (r.status === 'human-checked' && !(phys && ped)) err(p, '「human-checked」には物理・数学と教育の両方の確認の記録が要ります');
};

// 学習カードのファイル 1 つ（科目 1 つ）の検査 → [{path, msg}]
export function validateCardFile(doc, ctx, fileName, seenIds = new Set()) {
  const errs = validateSchema(doc, ctx.learnSchema.$defs.cardFile, ctx.learnSchema, '$');
  if (errs.length) return errs;
  const err = (p, m) => errs.push({ path: p, msg: m });
  if (fileName && fileName !== `${doc.subject}.json`) err('$.subject', `ファイル名（${fileName}）と科目が合いません`);
  const katex = require(join(ROOT, 'vendor/katex.min.js'));
  doc.cards.forEach((c, i) => {
    const p = `$.cards[${i}]<${c.id}>`;
    if (seenIds.has(c.id)) err(`${p}.id`, `カード ID「${c.id}」が重複しています`); seenIds.add(c.id);
    if (ctx.techAll.has(c.id)) err(`${p}.id`, `カード ID「${c.id}」は解法カードの ID（または以前の ID）と同じです（名前空間は共通）`);
    review(c.review, err, `${p}.review`);
    for (const [j, f] of c.fields.entries()) { if (!ctx.fieldKeys.has(f)) err(`${p}.fields[${j}]`, `分野「${f}」がありません`); else if (!f.startsWith(doc.subject + '-')) err(`${p}.fields[${j}]`, `分野「${f}」は科目 ${doc.subject} のものではありません`); }
    for (const k of ['title', 'summary']) if (/\$/.test(c[k])) err(`${p}.${k}`, '題・概要には数式を書かない（一覧で数式を描かないため）');
    if (['definition', 'formula', 'theorem', 'law'].includes(c.kind) && !c.statement) err(`${p}.statement`, `種類「${c.kind}」のカードには主張（statement：式）が要ります`);
    if (['theorem', 'law'].includes(c.kind) && !(c.statement && (c.statement.assumptions || []).length)) err(`${p}.statement.assumptions`, '定理・法則のカードには仮定・条件が要ります');
    if (c.kind === 'compare' && !(c.blocks || []).some(b => b.type === 'table')) err(`${p}.blocks`, '比較のカードには表（table）が要ります');
    for (const [j, q] of (c.checks || []).entries()) if (q.type !== 'quiz') err(`${p}.checks[${j}]`, '理解度チェック（checks）に入れられるのは quiz だけです');
    const all = [...(c.blocks || []), ...(c.checks || [])];
    for (const e of validateLearnBlocks(all, { ...ctx, problemIds: undefined }, `${p}.blocks+checks`)) errs.push(e);
    const tx = texErrorsBlocks(all, katex);
    for (const e of tx.errors) err(`${p}.${e.path}`, e.msg);
    if (c.statement) { try { katex.renderToString(c.statement.tex, { displayMode: true, throwOnError: true, strict: 'ignore' }); } catch (e) { err(`${p}.statement.tex`, `数式を描けません：${String(e.message).slice(0, 100)}`); } }
    for (const k of ['meaning']) if (typeof c[k] === 'string' && c[k].split('$').length % 2 === 0) err(`${p}.${k}`, '「$」の数が奇数です');
    const rel = c.rel || {};
    for (const k of ['requires', 'contrasts']) for (const x of rel[k] || []) if (!ctx.cardIds.has(x)) err(`${p}.rel.${k}`, `カード「${x}」がありません`); else if (x === c.id) err(`${p}.rel.${k}`, '自分自身を参照しています');
    for (const x of rel.uses || []) if (!ctx.techIds.has(x)) err(`${p}.rel.uses`, `解法カード「${x}」がありません`);
    for (const x of rel.practice || []) if (!ctx.problemIds.has(x)) err(`${p}.rel.practice`, `問題「${x}」がありません`);
    for (const x of rel.lectures || []) if (!ctx.lectureIds.has(x)) err(`${p}.rel.lectures`, `講義「${x}」がありません`);
    for (const x of rel.models || []) if (!ctx.models[x]) err(`${p}.rel.models`, `ワークベンチのモデル「${x}」がありません`);
    for (const x of rel.derivations || []) if (!ctx.derivationIds.has(x)) err(`${p}.rel.derivations`, `導出「${x}」がありません`);
  });
  return errs;
}

// 導出物理の項目 1 つ（spinoza.derivation/2）の検査 → [{path, msg}]
export function validateDerivation(dv, ctx, fileName) {
  const errs = validateSchema(dv, ctx.learnSchema.$defs.derivation, ctx.learnSchema, '$');
  if (errs.length) return errs;
  const err = (p, m) => errs.push({ path: p, msg: m });
  if (fileName && fileName !== `${dv.id}.json`) err('$.id', `ファイル名（${fileName}）と導出 ID が合いません`);
  // v0.18 の導出体系（spinoza.derivations/1）との対応（v0.22.0〜）：同じ ID は「書き直し」（v18: true）のときだけ。結果の式と段の問題を v0.18 と一致させる
  if (ctx.v18Ids.has(dv.id) && dv.v18 !== true) err('$.id', `導出 ID「${dv.id}」は v0.18 の導出体系（content/derivations.json）と同じです。書き直しなら "v18": true を付けてください`);
  if (dv.v18 === true && !ctx.v18Ids.has(dv.id)) err('$.v18', `v0.18 の導出体系に「${dv.id}」がありません`);
  if (dv.v18 === true && ctx.v18ById && ctx.v18ById.has(dv.id)) for (const e of v18Mismatch(dv, ctx.v18ById.get(dv.id), ctx.problemIds)) err(e.path, e.msg);
  // 通常問題との境界（報告書 §8 の 3 条件のうち、機械で確かめられる部分）
  for (const e of boundaryProblems(dv)) err(e.path, e.msg);
  review(dv.review, err, '$.review');
  for (const [i, f] of dv.fields.entries()) if (!ctx.fieldKeys.has(f)) err(`$.fields[${i}]`, `分野「${f}」がありません`);
  if (/\$/.test(dv.name)) err('$.name', '題には数式を書かない（一覧で数式を描かないため）');
  for (const k of ['pick', 'key']) { const q = dv[k]; if (q.type !== 'quiz') err(`$.${k}`, `${k} は理解度チェック（quiz）にしてください`); if (q.goal) err(`$.${k}.goal`, '導出の問いに学習目標（goal）は付けない'); }
  const ck = new Set();
  for (const [i, c] of dv.checkpoints.entries()) { if (ck.has(c.id)) err(`$.checkpoints[${i}].id`, `チェックポイントの ID「${c.id}」が重複しています`); ck.add(c.id); }
  if (!dv.checkpoints.some(c => c.required)) err('$.checkpoints', '必須のチェックポイントが 1 つも無い（途中の論理を評価できない）');
  if (!dv.solution.some(b => b.type === 'derivation')) err('$.solution', '完全な導出（derivation ブロック）が要ります');
  const blocks = [dv.pick, dv.key, ...dv.solution];
  for (const e of validateLearnBlocks(blocks, { ...ctx, goalIds: new Set() }, '$.pick+key+solution')) errs.push(e);
  const katex = require(join(ROOT, 'vendor/katex.min.js'));
  for (const e of texErrorsBlocks(blocks, katex).errors) errs.push(e);
  try { katex.renderToString(dv.result, { displayMode: true, throwOnError: true, strict: 'ignore' }); } catch (e) { err('$.result', `数式を描けません：${String(e.message).slice(0, 100)}`); }
  for (const k of ['task', 'start', 'validity', 'interpretation']) if (typeof dv[k] === 'string' && dv[k].split('$').length % 2 === 0) err(`$.${k}`, '「$」の数が奇数です');
  for (const k of ['hints', 'special', 'allowed', 'forbidden', 'breakdown']) for (const [i, t] of (dv[k] || []).entries()) if (t.split('$').length % 2 === 0) err(`$.${k}[${i}]`, '「$」の数が奇数です');
  for (const x of dv.startCards || []) if (!ctx.cardIds.has(x)) err('$.startCards', `カード「${x}」がありません`);
  for (const st of ['derive', 'apply', 'extend', 'limits']) for (const p of dv.stages[st]) if (!ctx.problemIds.has(p)) err(`$.stages.${st}`, `問題「${p}」がありません（人の確認前の新しい問題は new/ にあり、ここには書けない）`);
  if (!dv.stages.derive.length && !dv.stages.newProblem) err('$.stages', '「導く」問題が無いときは、その理由（newProblem）を書いてください');
  for (const x of (dv.rel || {}).cards || []) if (!ctx.cardIds.has(x)) err('$.rel.cards', `カード「${x}」がありません`);
  for (const x of (dv.rel || {}).lectures || []) if (!ctx.lectureIds.has(x)) err('$.rel.lectures', `講義「${x}」がありません`);
  return errs;
}

// v0.18 の項目と書き直した項目の食い違い → [{path, msg}]。結果の式は同じ文字列、段の問題は「v0.18 の段のうち公開中の問題」と同じ集合
export function v18Mismatch(dv, old, problemIds) {
  const out = [];
  if (dv.result !== old.result) out.push({ path: '$.result', msg: 'v0.18 の結果の式（content/derivations.json）と違います。直すなら両方を同じに直してください' });
  for (const st of ['derive', 'apply', 'extend', 'limits']) {
    const want = [...new Set((old.stages[st] || []).filter(p => problemIds.has(p)))].sort().join(','), got = [...new Set(dv.stages[st] || [])].sort().join(',');
    if (want !== got) out.push({ path: `$.stages.${st}`, msg: `v0.18 の段「${st}」の公開中の問題（${want || 'なし'}）と違います（${got || 'なし'}）` });
  }
  return out;
}

// 通常問題との境界（§8）：1 導く対象が学習カードか講義に登場する／2 出発点と使ってよいものが明示されている／3 導く対象と同等なものの使用禁止が明示されている
//   機械で確かめるのは「書かれているか」まで。対象が本当にそのカード・講義に出ているか、禁止が十分かは人が確かめる
export function boundaryProblems(dv) {
  const out = [], rel = dv.rel || {};
  if (!(rel.cards || []).length && !(rel.lectures || []).length) out.push({ path: '$.rel', msg: '境界の条件 1：導く対象が出てくる学習カードか講義（rel.cards・rel.lectures）を書いてください' });
  if (!String(dv.start || '').trim() || !(dv.allowed || []).length) out.push({ path: '$.start', msg: '境界の条件 2：出発点（start）と使ってよい法則・道具（allowed）を書いてください' });
  if (!(dv.forbidden || []).length) out.push({ path: '$.forbidden', msg: '境界の条件 3：導く対象そのもの（と同等なもの）を使ってはいけないこと（forbidden）を書いてください' });
  return out;
}

// 前提（requires）の循環
export function requiresCycles(cards) {
  const req = new Map(cards.map(c => [c.id, (c.rel || {}).requires || []]));
  const out = [], state = new Map();
  const visit = (id, path) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { out.push([...path.slice(path.indexOf(id)), id].join(' → ')); return; }
    state.set(id, 1);
    for (const x of req.get(id) || []) if (req.has(x)) visit(x, [...path, id]);
    state.set(id, 2);
  };
  for (const id of req.keys()) visit(id, []);
  return out;
}

// 講義 1 本の検査 → [{path, msg}]
export function validateLecture(lec, ctx, fileName) {
  const errs = validateSchema(lec, ctx.learnSchema.$defs.lecture, ctx.learnSchema, '$');
  if (errs.length) return errs;
  const err = (p, m) => errs.push({ path: p, msg: m });
  if (fileName && fileName !== `${lec.id}.json`) err('$.id', `ファイル名（${fileName}）と講義 ID が合いません`);
  // 確認の状態：AI が確認済みにしない。状態と人の記録が食い違わない
  review(lec.review, err, '$.review');
  // 分野・章
  for (const [i, f] of lec.fields.entries()) if (!ctx.fieldKeys.has(f)) err(`$.fields[${i}]`, `分野「${f}」がありません`);
  if (!lec.fields.includes(lec.chapter.field)) err('$.chapter.field', '章の分野は fields のどれかにしてください');
  // 学習目標：ID が重複しない。どの目標にも確かめる理解度チェックが 1 つ以上ある
  const goalIds = new Set();
  for (const [i, g] of lec.goals.entries()) { if (goalIds.has(g.id)) err(`$.goals[${i}].id`, `学習目標の ID「${g.id}」が重複しています`); goalIds.add(g.id); }
  const quizGoals = new Set(flatBlocks(lec.blocks).map(([b]) => b).filter(b => b.type === 'quiz' && b.goal).map(b => b.goal));
  for (const g of lec.goals) if (!quizGoals.has(g.id)) err('$.goals', `学習目標「${g.id}：${g.text}」を確かめる理解度チェック（quiz の goal）がありません`);
  // ブロックの意味と数式
  for (const e of validateLearnBlocks(lec.blocks, { ...ctx, goalIds })) errs.push(e);
  const tx = texErrorsBlocks(lec.blocks, require(join(ROOT, 'vendor/katex.min.js')));
  for (const e of tx.errors) errs.push(e);
  for (const k of ['title', 'summary']) if (/\$/.test(lec[k])) err(`$.${k}`, '題・概要には数式を書かない（一覧で数式を描かないため）');
  // 関連
  const rel = lec.rel || {};
  for (const [i, p] of (rel.practice || []).entries()) if (!ctx.problemIds.has(p)) err(`$.rel.practice[${i}]`, `問題「${p}」がありません`);
  for (const [i, d] of (rel.derivations || []).entries()) if (!ctx.derivationIds.has(d)) err(`$.rel.derivations[${i}]`, `導出「${d}」がありません`);
  for (const [i, c] of (rel.teaches || []).entries()) if (!ctx.cardIds.has(c)) err(`$.rel.teaches[${i}]`, `カード「${c}」がありません`);
  for (const [i, m] of (rel.models || []).entries()) if (!ctx.models[m]) err(`$.rel.models[${i}]`, `ワークベンチのモデル「${m}」がありません`);
  for (const [i, l] of ((lec.prerequisites || {}).lectures || []).entries()) if (!ctx.lectureIds.has(l)) err(`$.prerequisites.lectures[${i}]`, `講義「${l}」がありません`);
  return errs;
}

// data/learn/ がいまの content/lectures と合っているか（build_app_data.py の write_learn と同じ形）
export function learnDataProblems() {
  const out = [];
  const idxPath = join(ROOT, 'data/learn/index.json');
  if (!existsSync(idxPath)) return ['data/learn/index.json がありません（python3 tools/build_app_data.py）'];
  const idx = JSON.parse(readFileSync(idxPath, 'utf8'));
  const dir = join(ROOT, 'content/lectures');
  const files = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')) : [];
  if (idx.lectures.length !== files.length) out.push(`data/learn/index.json の講義 ${idx.lectures.length} 本と content/lectures の ${files.length} 本が合いません`);
  for (const f of files) {
    const lec = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const text = JSON.stringify(lec);
    const h = createHash('sha1').update(text).digest('hex').slice(0, 10);
    const row = idx.lectures.find(x => x.id === lec.id);
    const p = join(ROOT, 'data/learn/lec', f);
    if (!row || row.h !== h || !existsSync(p) || readFileSync(p, 'utf8') !== text) out.push(`data/learn の講義 ${lec.id} が古い（python3 tools/build_app_data.py）`);
  }
  const cdir = join(ROOT, 'content/cards');
  const cfiles = existsSync(cdir) ? readdirSync(cdir).filter(f => f.endsWith('.json')) : [];
  const nCards = cfiles.reduce((a, f) => a + JSON.parse(readFileSync(join(cdir, f), 'utf8')).cards.length, 0);
  if ((idx.cards || []).length !== nCards) out.push(`data/learn/index.json のカード ${(idx.cards || []).length} 枚と content/cards の ${nCards} 枚が合いません`);
  for (const f of cfiles) {
    const text = JSON.stringify(JSON.parse(readFileSync(join(cdir, f), 'utf8')));
    const h = createHash('sha1').update(text).digest('hex').slice(0, 10);
    const p = join(ROOT, 'data/learn/cards', f);
    if ((idx.cardFiles || {})[f.replace('.json', '')] !== h || !existsSync(p) || readFileSync(p, 'utf8') !== text) out.push(`data/learn のカード ${f} が古い（python3 tools/build_app_data.py）`);
  }
  const ddir = join(ROOT, 'content/derivations');
  const dfiles = existsSync(ddir) ? readdirSync(ddir).filter(f => f.endsWith('.json')) : [];
  if ((idx.derivations || []).length !== dfiles.length) out.push(`data/learn/index.json の導出 ${(idx.derivations || []).length} 項目と content/derivations の ${dfiles.length} 項目が合いません`);
  for (const f of dfiles) {
    const text = JSON.stringify(JSON.parse(readFileSync(join(ddir, f), 'utf8')));
    const h = createHash('sha1').update(text).digest('hex').slice(0, 10);
    const row = (idx.derivations || []).find(x => x.id === f.replace('.json', ''));
    const p = join(ROOT, 'data/learn/der', f);
    if (!row || row.h !== h || !existsSync(p) || readFileSync(p, 'utf8') !== text) out.push(`data/learn の導出 ${f} が古い（python3 tools/build_app_data.py）`);
  }
  return out;
}

export function checkLearn(ctx = learnContext()) {
  const report = [];
  for (const f of ctx.lectureFiles) {
    const lec = JSON.parse(readFileSync(join(ROOT, 'content/lectures', f), 'utf8'));
    for (const e of validateLecture(lec, ctx, f)) report.push({ file: `lectures/${f}`, ...e });
  }
  const seen = new Set();
  for (const [f, doc] of ctx.cardDocs) for (const e of validateCardFile(doc, ctx, f, seen)) report.push({ file: `cards/${f}`, ...e });
  for (const f of ctx.derivationFiles) {
    const dv = JSON.parse(readFileSync(join(ROOT, 'content/derivations', f), 'utf8'));
    for (const e of validateDerivation(dv, ctx, f)) report.push({ file: `derivations/${f}`, ...e });
  }
  for (const c of requiresCycles(ctx.cardDocs.flatMap(([, d]) => d.cards || []))) report.push({ file: 'cards', path: '', msg: `前提（requires）が循環しています：${c}` });
  for (const m of learnDataProblems()) report.push({ file: 'data/learn', path: '', msg: m });
  return { report, lectures: ctx.lectureFiles.length, cards: ctx.cardIds.size, derivations: ctx.derivationFiles.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { report, lectures, cards, derivations } = checkLearn();
  for (const r of report) console.log(`${r.file} ${r.path}：${r.msg}`);
  console.log(`講義 ${lectures} 本・カード ${cards} 枚・導出 ${derivations} 項目・誤り ${report.length} 件`);
  if (report.length) process.exit(1);
}
