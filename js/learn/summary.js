// 学習履歴の統合（v0.23.1〜、Phase 5）：講義・学習カード・導出物理の進み具合を、分野ごとに数える（DOM を使わない。テストで確かめる）
//   記録はこの端末だけの spinoza.study.v1（js/learn/study.js）。問題の学習記録・習得の判定（js/mastery.js）には入れない
//   「見た」と「理解した・導出できた」を分けて数え、見ただけを理解とは数えない。講義の「学習目標の確認」は講義の本体が要るので、ここでは数えない（講義の画面と「学ぶ」で出す）
import { cardProgress, derivationProgress } from './study.js';

export const FILE_VERSION = '0.23.1';

const zero = () => ({ lec: { n: 0, seen: 0, done: 0 }, card: { n: 0, seen: 0, understood: 0 }, der: { n: 0, seen: 0, tried: 0, done: 0 } });

// idx：data/learn/index.json（lectures・cards・derivations）、get(kind, id)：記録の 1 項目（study().get）
//   → { byField: Map<分野, 集計>, total: 集計, any: 記録が 1 つでもあるか }
export function learnSummary(idx, get) {
  const byField = new Map(), total = zero();
  const at = (f) => { if (!byField.has(f)) byField.set(f, zero()); return byField.get(f); };
  const add = (fields, fn) => { fn(total); for (const f of new Set(fields || [])) fn(at(f)); };
  let any = false;
  for (const l of idx.lectures || []) {
    const it = get('lec', l.id); if (it) any = true;
    add(l.fields, (s) => { s.lec.n++; if (it && it.seen) s.lec.seen++; if (it && it.done) s.lec.done++; });
  }
  for (const c of idx.cards || []) {
    const it = get('card', c.id); if (it) any = true;
    const p = cardProgress(it, (c.checks || []).length, c.checks);
    add(c.fields, (s) => { s.card.n++; if (p.seen) s.card.seen++; if (p.understood) s.card.understood++; });
  }
  for (const d of idx.derivations || []) {
    const it = get('der', d.id); if (it) any = true;
    const p = derivationProgress(it);
    add(d.fields, (s) => { s.der.n++; if (p.seen) s.der.seen++; if (p.tries) s.der.tried++; if (p.done) s.der.done++; });
  }
  return { byField, total, any };
}

// 1 行の要約（分野の行・合計に使う）。中身の無い種類は出さない
export function summaryText(s) {
  const out = [];
  if (s.lec.n) out.push(`講義 読了 ${s.lec.done}/${s.lec.n}`);
  if (s.card.n) out.push(`カード 理解 ${s.card.understood}/${s.card.n}`);
  if (s.der.n) out.push(`導出 できた ${s.der.done}/${s.der.n}`);
  return out.join('・');
}
