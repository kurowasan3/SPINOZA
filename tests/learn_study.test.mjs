// 講義・カード・導出の記録（js/learn/study.js、v0.20.6〜 試作）の単体テスト：
//   この端末だけのキー・壊れた記録の退避・保存できないとき・「見た」と「理解した」を分ける・学習記録の本体に触らない
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStudy, lectureProgress, cardProgress, derivationProgress, KEY, BAD_KEY } from '../js/learn/study.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
let clock = 1000; const now = () => ++clock;
const lec = JSON.parse(readFileSync(join(ROOT, 'content/lectures/lec-lagrange-equation.json'), 'utf8'));
const cards = JSON.parse(readFileSync(join(ROOT, 'content/cards/AM.json'), 'utf8')).cards;

// ---------------------------------------------------------------- 保存・読み込み
{
  const store = mem({ 'lemma-physics.v1': '{"schema":4,"log":[]}' });
  const S = createStudy(store, now);
  S.seen('lec', lec.id); S.section(lec.id, 's-derive'); S.quiz('lec', lec.id, 'q-dof', true); S.quiz('lec', lec.id, 'q-min', 'x');
  ok(store.m.has(KEY) && JSON.parse(store.m.get(KEY)).schema === 1, `この端末だけのキー ${KEY} に保存する`);
  ok(store.m.get('lemma-physics.v1') === '{"schema":4,"log":[]}', '学習記録の本体（lemma-physics.v1）には触らない');
  const S2 = createStudy(store, now);
  const it = S2.get('lec', lec.id);
  ok(it && it.seen && it.last === 's-derive' && it.quiz['q-dof'].ok === true && !('q-min' in it.quiz), '読み直しても残る。正誤でない値は記録しない');
  S2.clear();
  ok(!store.m.has(KEY) && S2.get('lec', lec.id) === null && store.m.has('lemma-physics.v1'), '消すと、このキーだけが消える');
}
// ---------------------------------------------------------------- 壊れた記録・保存できない
{
  const store = mem({ [KEY]: '{not json' });
  const S = createStudy(store, now);
  ok(store.m.get(BAD_KEY) === '{not json' && /退避/.test(S.warning) && S.get('lec', 'x') === null, '壊れた記録は別のキーに退避して、空から始める（黙って消さない）');
  const S2 = createStudy(mem({ [KEY]: '{"schema":2,"items":{}}' }), now);
  ok(/退避/.test(S2.warning), '知らない形（schema が違う）も退避する');
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); }, removeItem: () => {} };
  const S3 = createStudy(full, now);
  S3.seen('card', 'lagrangian');
  ok(/保存できません/.test(S3.warning) && S3.get('card', 'lagrangian'), '保存できないときは知らせ、画面の中では続けられる');
  const S4 = createStudy(null, now); S4.seen('card', 'x');
  ok(S4.get('card', 'x') && !S4.warning, '保存先が無くても動く');
}
// ---------------------------------------------------------------- 講義：見た・最後まで読んだ・学習目標の理解を分ける
{
  const S = createStudy(mem(), now);
  ok(lectureProgress(S.get('lec', lec.id), lec).seen === false, 'はじめは見ていない');
  S.seen('lec', lec.id);
  let p = lectureProgress(S.get('lec', lec.id), lec);
  ok(p.seen && !p.done && p.goalsOk === 0 && !p.understood, '開いただけでは理解と数えない');
  S.finished(lec.id);
  p = lectureProgress(S.get('lec', lec.id), lec);
  ok(p.done && !p.understood, '最後まで読んでも、チェックに答えていなければ理解と数えない');
  for (const q of ['q-dof', 'q-bdry', 'q-dldx', 'q-pend']) S.quiz('lec', lec.id, q, true);
  p = lectureProgress(S.get('lec', lec.id), lec);
  ok(p.goalsOk === 4 && !p.understood, '目標 g5 のチェックに正解していないので 4/5');
  S.quiz('lec', lec.id, 'q-min', false);
  ok(lectureProgress(S.get('lec', lec.id), lec).goalsOk === 4, '誤答では目標を満たさない');
  S.quiz('lec', lec.id, 'q-gauge', true);
  p = lectureProgress(S.get('lec', lec.id), lec);
  ok(p.goalsOk === 5 && p.understood, 'g5 のチェックのどれか（q-gauge）に正解すれば、すべての目標を確認');
  S.quiz('lec', lec.id, 'q-dof', false);
  ok(lectureProgress(S.get('lec', lec.id), lec).goalsOk === 4, 'いちばん新しい答えが誤りなら、その目標は外れる');
}
// ---------------------------------------------------------------- カード・導出
{
  const S = createStudy(mem(), now);
  const c = cards.find(x => x.id === 'euler-lagrange'), ids = c.checks.map(q => q.id);
  S.seen('card', c.id);
  ok(!cardProgress(S.get('card', c.id), ids.length, ids).understood && cardProgress(S.get('card', c.id), ids.length, ids).seen, 'カード：見ただけでは理解と数えない');
  S.quiz('card', c.id, ids[0], true);
  ok(cardProgress(S.get('card', c.id), ids.length, ids).understood, 'カード：チェックにすべて正解で理解');
  ok(!cardProgress({ seen: 1, quiz: {} }, 0, []).understood, 'チェックの無いカードは理解を数えない');
  S.seen('der', 'euler-lagrange-equation');
  S.derivation('euler-lagrange-equation', { pick: true, key: false, hints: 2, checked: new Set(['c2', 'c1']), done: false });
  let p = derivationProgress(S.get('der', 'euler-lagrange-equation'));
  ok(p.seen && !p.done && p.tries === 1 && S.get('der', 'euler-lagrange-equation').tries[0].ck.join() === 'c1,c2', '導出：答え合わせを記録（できていない回）');
  S.derivation('euler-lagrange-equation', { pick: true, key: true, hints: 0, checked: new Set(['c1', 'c2', 'c3', 'c4', 'c5']), done: true });
  p = derivationProgress(S.get('der', 'euler-lagrange-equation'));
  ok(p.done && p.tries === 2, '導出：できた回で「導出できた」');
  for (let i = 0; i < 30; i++) S.derivation('euler-lagrange-equation', { pick: false, key: false, hints: 3, checked: new Set(), done: false });
  ok(S.get('der', 'euler-lagrange-equation').tries.length === 20 && derivationProgress(S.get('der', 'euler-lagrange-equation')).done, '答え合わせの記録は新しい 20 回まで。一度できた印は残る');
}

console.log(`講義・カード・導出の記録：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
