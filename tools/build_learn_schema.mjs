// 学習コンテンツ（講義・学習カード・導出）の共通ブロックのスキーマ content/schema/learn.schema.json を作る
//   構造化解説の 16 種（content/schema/explanation.schema.json）をそのまま写し、content/schema/learn.src.json の新しい 9 種を足す。
//   16 種を手で写すと食い違うので、必ずこの道具で作る。
//   node tools/build_learn_schema.mjs          … 書き出す
//   node tools/build_learn_schema.mjs --check  … 今のファイルと一致するか（テストで使う。違えば終了コード 1）
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA_DIR = join(ROOT, 'content/schema');
const OUT = join(SCHEMA_DIR, 'learn.schema.json');

export function buildLearnSchema() {
  const ex = JSON.parse(readFileSync(join(SCHEMA_DIR, 'explanation.schema.json'), 'utf8'));
  const src = JSON.parse(readFileSync(join(SCHEMA_DIR, 'learn.src.json'), 'utf8'));
  const base = ex.properties.blocks.items.oneOf;
  const baseTypes = new Set(base.map(b => b.properties.type.const));
  for (const b of src.newBlocks) if (baseTypes.has(b.properties.type.const)) throw new Error(`新しいブロック ${b.properties.type.const} は構造化解説に既にあります`);
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'spinoza.learn/1',
    title: 'SPINOZA 学習コンテンツの共通ブロック',
    description: '生成物（tools/build_learn_schema.mjs）。構造化解説の 16 種＋学習コンテンツの 9 種。手で編集しない。',
    $defs: {
      id: ex.$defs.id,
      block: { 'x-discriminator': 'type', oneOf: [...base, ...src.newBlocks] },
      blocks: { type: 'array', minItems: 1, items: { $ref: '#/$defs/block' } },
      ...(src.defs || {}),
    },
  };
}

const text = (o) => JSON.stringify(o, null, 1) + '\n';

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const want = text(buildLearnSchema());
  if (process.argv.includes('--check')) {
    const have = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
    if (have !== want) { console.error('content/schema/learn.schema.json が古い：node tools/build_learn_schema.mjs で作り直してください'); process.exit(1); }
    console.log('learn.schema.json は最新');
  } else { writeFileSync(OUT, want); console.log('content/schema/learn.schema.json を書き出しました'); }
}
