// 学習コンテンツ（講義。v0.20.2〜。カード・導出は試作の第 3・4 段で足す）の検査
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
  return { ...base, learnSchema: schema, fieldKeys: new Set(tax.fields.map(f => f.key)), lectureFiles, lectureIds, analyze: analyzeFlat, parseSpec };
}

// 講義 1 本の検査 → [{path, msg}]
export function validateLecture(lec, ctx, fileName) {
  const errs = validateSchema(lec, ctx.learnSchema.$defs.lecture, ctx.learnSchema, '$');
  if (errs.length) return errs;
  const err = (p, m) => errs.push({ path: p, msg: m });
  if (fileName && fileName !== `${lec.id}.json`) err('$.id', `ファイル名（${fileName}）と講義 ID が合いません`);
  // 確認の状態：AI が確認済みにしない。状態と人の記録が食い違わない
  const r = lec.review, h = r.human || {};
  const phys = !!h.physics, ped = !!h.pedagogy;
  if (r.status === 'ai-draft' && (phys || ped)) err('$.review', '人の確認の記録があるのに「ai-draft」のままです');
  if (r.status === 'physics-checked' && !(phys && !ped)) err('$.review', '「physics-checked」は物理・数学の確認の記録だけがあるときです');
  if (r.status === 'human-checked' && !(phys && ped)) err('$.review', '「human-checked」には物理・数学と教育の両方の確認の記録が要ります');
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
  return out;
}

export function checkLearn(ctx = learnContext()) {
  const report = [];
  for (const f of ctx.lectureFiles) {
    const lec = JSON.parse(readFileSync(join(ROOT, 'content/lectures', f), 'utf8'));
    for (const e of validateLecture(lec, ctx, f)) report.push({ file: `lectures/${f}`, ...e });
  }
  for (const m of learnDataProblems()) report.push({ file: 'data/learn', path: '', msg: m });
  return { report, lectures: ctx.lectureFiles.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { report, lectures } = checkLearn();
  for (const r of report) console.log(`${r.file} ${r.path}：${r.msg}`);
  console.log(`講義 ${lectures} 本・誤り ${report.length} 件`);
  if (report.length) process.exit(1);
}
