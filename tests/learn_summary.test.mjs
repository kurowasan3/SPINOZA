// 学習履歴の統合（v0.23.1〜、Phase 5）：講義・カード・導出の進み具合の集計（js/learn/summary.js）
//   見ただけを理解と数えない・分野ごと・重複する分野を 1 回だけ数える・壊れた記録でも止まらない・問題の学習記録と習得の判定に触れない
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { learnSummary, summaryText } from '../js/learn/summary.js';
import { createStudy } from '../js/learn/study.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// 小さな一覧
const idx = {
  lectures: [{ id: 'L1', fields: ['AM-17', 'AM-18'] }],
  cards: [{ id: 'c1', fields: ['AM-17'], checks: ['q1', 'q2'] }, { id: 'c2', fields: ['AM-17'], checks: [] }, { id: 'c3', fields: ['ME-11'], checks: ['q1'] }],
  derivations: [{ id: 'd1', fields: ['AM-17', 'AM-17'] }, { id: 'd2', fields: ['ME-11'] }],
};
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const S = createStudy(mem(), () => 1000);

let r = learnSummary(idx, S.get);
ok(!r.any && r.total.lec.n === 1 && r.total.card.n === 3 && r.total.der.n === 2 && r.total.card.understood === 0, '記録が無いとき：件数だけ、進み具合は 0');
ok(summaryText(r.byField.get('AM-17')) === '講義 読了 0/1・カード 理解 0/2・導出 できた 0/1', `分野の要約の文（${summaryText(r.byField.get('AM-17'))}）`);
ok(r.byField.get('AM-17').der.n === 1, '同じ分野が 2 回書かれていても 1 回だけ数える');
ok(summaryText(r.byField.get('AM-18')) === '講義 読了 0/1', '中身の無い種類は出さない');

S.seen('card', 'c1'); S.seen('card', 'c2'); S.seen('lec', 'L1'); S.seen('der', 'd1');
r = learnSummary(idx, S.get);
ok(r.any && r.total.card.seen === 2 && r.total.card.understood === 0 && r.total.lec.seen === 1 && r.total.lec.done === 0 && r.total.der.done === 0, '見ただけでは理解・読了・導出できたに数えない');
ok(r.byField.get('AM-17').card.understood === 0, 'チェックの無いカードは「理解」に数えない（c2）');
S.quiz('card', 'c1', 'q1', true); S.quiz('card', 'c1', 'q2', false);
ok(learnSummary(idx, S.get).total.card.understood === 0, 'チェックの一部だけ正解では理解に数えない');
S.quiz('card', 'c1', 'q2', true);
ok(learnSummary(idx, S.get).byField.get('AM-17').card.understood === 1, 'すべて正解で理解');
S.quiz('card', 'c1', 'q2', false);
ok(learnSummary(idx, S.get).byField.get('AM-17').card.understood === 0, 'いちばん新しい答えが誤りなら理解から外れる');
S.finished('L1');
r = learnSummary(idx, S.get);
ok(r.byField.get('AM-17').lec.done === 1 && r.byField.get('AM-18').lec.done === 1, '最後まで読んだ講義は、その講義のどの分野でも読了');
S.derivation('d2', { pick: true, key: false, hints: 0, checked: new Set(), done: false });
r = learnSummary(idx, S.get);
ok(r.byField.get('ME-11').der.tried === 1 && r.byField.get('ME-11').der.done === 0, '答え合わせをしただけでは「導出できた」に数えない');
S.derivation('d2', { pick: true, key: true, hints: 1, checked: new Set(['c1']), done: true });
ok(learnSummary(idx, S.get).byField.get('ME-11').der.done === 1, '導出できた');

// 壊れた記録：項目が配列や数でも止まらない
const bad = (k, id) => ({ 'card:c1': [], 'lec:L1': 5, 'der:d1': { tries: 'x' } })[`${k}:${id}`] || null;
let threw = false; try { r = learnSummary(idx, bad); } catch (e) { threw = true; }
ok(!threw && r.total.der.tried === 0, '壊れた形の記録でも止まらない（数えない）');

// 実際の一覧で：分野はすべて分類表にあり、合計は件数と一致
const real = JSON.parse(readFileSync(join(ROOT, 'data/learn/index.json'), 'utf8'));
const tax = JSON.parse(readFileSync(join(ROOT, 'content/taxonomy.json'), 'utf8'));
const keys = new Set(tax.fields.map(f => f.key));
r = learnSummary(real, () => null);
ok([...r.byField.keys()].every(f => keys.has(f)) && r.total.lec.n === real.lectures.length && r.total.card.n === real.cards.length && r.total.der.n === real.derivations.length, `実際の一覧：${r.byField.size} 分野・講義 ${r.total.lec.n}・カード ${r.total.card.n}・導出 ${r.total.der.n}`);

// 習得の判定（mastery.js）と問題の学習記録に、学習カード等の記録が入り込まない
const mastery = readFileSync(join(ROOT, 'js/mastery.js'), 'utf8'), summary = readFileSync(join(ROOT, 'js/learn/summary.js'), 'utf8');
ok(!/study|spinoza\.study/.test(mastery), '習得の判定（mastery.js）は講義・カード・導出の記録を読まない');
ok(!/lemma-physics|localStorage|setItem/.test(summary), '集計は問題の学習記録を読まず、何も書き込まない');

console.log(`学習履歴の集計：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
