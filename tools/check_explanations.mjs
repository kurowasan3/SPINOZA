// 構造化解説（content/explanations/*.json）の検査：スキーマ・意味（ID の一意性・確認の状態・式・参照先）・数式（KaTeX）
//   node tools/check_explanations.mjs [--quiet]
//   問題 ID は data/index.json、物理図は content/diagrams.json、ワークベンチのモデルは js/phys/models.js から取る。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateExplanation } from '../js/explain/validate.js';
import { MODELS } from '../js/phys/models.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const katex = require(join(ROOT, 'vendor', 'katex.min.js'));
const quiet = process.argv.includes('--quiet');

export function loadContext() {
  const schema = JSON.parse(readFileSync(join(ROOT, 'content/schema/explanation.schema.json'), 'utf8'));
  const idx = JSON.parse(readFileSync(join(ROOT, 'data/index.json'), 'utf8'));
  const problemIds = new Set(idx.problems.map(p => p.id));
  const dg = existsSync(join(ROOT, 'content/diagrams.json')) ? JSON.parse(readFileSync(join(ROOT, 'content/diagrams.json'), 'utf8')) : { diagrams: [] };
  const diagramIds = new Set(dg.diagrams.map(d => d.id));
  const models = Object.fromEntries(MODELS.map(m => [m.id, { params: m.params.map(p => p.key), state: m.state.map(s => s.key) }]));
  return { schema, problemIds, diagramIds, models };
}

// 解説の中の数式をすべて取り出す（[場所, TeX, 表示数式か]）
export function texOf(ex) {
  const out = [];
  const inline = (where, s) => {
    if (typeof s !== 'string') return;
    const parts = s.split('$');
    if (parts.length % 2 === 0) out.push([where, null, false, `「$」の数が奇数です：${s.slice(0, 40)}`]);
    for (let i = 1; i < parts.length; i += 2) out.push([where, parts[i], false]);
  };
  ex.blocks.forEach((b, i) => {
    const w = `blocks[${i}]<${b.type}:${b.id}>`;
    for (const k of ['title', 'text', 'q', 'a', 'meaning', 'conditions', 'caption', 'wrong', 'right', 'result', 'name', 'alt']) inline(`${w}.${k}`, b[k]);
    if (b.tex) out.push([`${w}.tex`, b.tex, true]);
    (b.steps || []).forEach((s, j) => { out.push([`${w}.steps[${j}].tex`, s.tex, true]); inline(`${w}.steps[${j}].reason`, s.reason); });
    (b.symbols || []).forEach((s, j) => { out.push([`${w}.symbols[${j}]`, s[0], false]); inline(`${w}.symbols[${j}].meaning`, s[1]); });
    (b.items || []).forEach((it, j) => inline(`${w}.items[${j}]`, it.text));
    for (const k of ['points', 'criteria']) (b[k] || []).forEach((t, j) => inline(`${w}.${k}[${j}]`, t));
    (b.columns || []).forEach((t, j) => inline(`${w}.columns[${j}]`, t));
    (b.rows || []).forEach((r, j) => r.forEach((t, c) => inline(`${w}.rows[${j}][${c}]`, t)));
    if (b.figure) b.figure.items.forEach((it, j) => {
      if (it.kind === 'label') out.push([`${w}.figure.items[${j}]`, it.tex, false]);
      for (const k of ['label', 'xLabel', 'yLabel']) if (it[k]) out.push([`${w}.figure.items[${j}].${k}`, it[k], false]);
    });
  });
  return out;
}

export function checkAll(ctx = loadContext()) {
  const dir = join(ROOT, 'content/explanations');
  const files = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')).sort() : [];
  const report = [];
  let nTex = 0;
  for (const f of files) {
    let ex;
    try { ex = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch (e) { report.push({ file: f, path: '$', msg: `JSON が読めません：${e.message}` }); continue; }
    for (const e of validateExplanation(ex, ctx.schema, { ...ctx, fileName: f })) report.push({ file: f, ...e });
    if (!Array.isArray(ex.blocks)) continue;
    for (const [where, tex, display, err] of texOf(ex)) {
      if (err) { report.push({ file: f, path: where, msg: err }); continue; }
      nTex++;
      try { katex.renderToString(tex, { displayMode: display, throwOnError: true, strict: 'ignore' }); }
      catch (e) { report.push({ file: f, path: where, msg: `数式を描けません：${String(e.message).slice(0, 120)}` }); }
    }
  }
  return { files, report, nTex };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { files, report, nTex } = checkAll();
  for (const r of report) console.log(`${r.file} ${r.path}: ${r.msg}`);
  if (!quiet || report.length) console.log(`構造化解説 ${files.length} 件・数式 ${nTex} 個を検査：誤り ${report.length} 件`);
  process.exit(report.length ? 1 : 0);
}
