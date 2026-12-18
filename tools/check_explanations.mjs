// 構造化解説（content/explanations/*.json）の検査：スキーマ・意味（ID の一意性・確認の状態・式・参照先）・数式（KaTeX）
//   node tools/check_explanations.mjs [--quiet]
//   問題 ID は data/index.json、物理図は content/diagrams.json、ワークベンチのモデルは js/phys/models.js から取る。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateExplanation, texOf, texErrors } from '../js/explain/validate.js';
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

// 数式の取り出しと KaTeX での検査は js/explain/validate.js（制作画面と同じもの）
export { texOf };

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
    const t = texErrors(ex, katex);
    nTex += t.count;
    for (const e of t.errors) report.push({ file: f, ...e });
  }
  return { files, report, nTex };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { files, report, nTex } = checkAll();
  for (const r of report) console.log(`${r.file} ${r.path}: ${r.msg}`);
  if (!quiet || report.length) console.log(`構造化解説 ${files.length} 件・数式 ${nTex} 個を検査：誤り ${report.length} 件`);
  process.exit(report.length ? 1 : 0);
}
