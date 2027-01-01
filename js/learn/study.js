// 講義・学習カード・導出物理の記録（v0.20.6〜 試作）：この端末だけのキー spinoza.study.v1
//   学習記録の本体（lemma-physics.v1、schema 4）とは別のキーで、同期・書き出し・読み込みの対象外（変えない）。
//   同期に入れるか（state.study、schema 5）は人が決める（docs/SPINOZA_LEARNING_PLAN.md）。
//   「見た」「最後まで読んだ」「理解度チェックに正解した」「導出できた」を別々に持ち、見ただけを理解とは数えない。
//   形：{ schema: 1, items: { 'lec:<ID>': {t, seen, done, last, sections:{節ID: 時刻}, quiz:{問いID:{ok, t}}},
//                              'card:<ID>': {t, seen, quiz:{…}},
//                              'der:<ID>': {t, seen, done, tries:[{t, pick, key, hints, ck:[…], done}]} } }
export const KEY = 'spinoza.study.v1';
export const BAD_KEY = 'spinoza.study.v1.bad';
export const FILE_VERSION = '0.20.6';
const MAX_TRIES = 20;

const fresh = () => ({ schema: 1, items: {} });
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

// 保存先（localStorage と同じ形）。壊れた記録は別のキーに退避して、空から始める（元の記録を黙って消さない）
export function createStudy(storage = (typeof localStorage !== 'undefined' ? localStorage : null), now = () => Date.now()) {
  let st = fresh();
  let warning = null;
  if (storage) {
    let raw = null;
    try { raw = storage.getItem(KEY); } catch (e) { warning = 'この端末の保存先を読めません（講義・カード・導出の記録は残りません）'; }
    if (raw) {
      try {
        const v = JSON.parse(raw);
        if (!isObj(v) || v.schema !== 1 || !isObj(v.items)) throw new Error('形が違う');
        st = v;
      } catch (e) {
        try { storage.setItem(BAD_KEY, raw); } catch (e2) { /* 退避できなくても続ける */ }
        warning = '講義・カード・導出の記録が壊れていたので、別の場所に退避して空から始めました';
      }
    }
  }
  const save = () => { if (!storage) return false; try { storage.setItem(KEY, JSON.stringify(st)); return true; } catch (e) { warning = 'この端末に保存できませんでした（容量など）'; return false; } };
  const item = (k) => { if (!isObj(st.items[k])) st.items[k] = {}; return st.items[k]; };
  const touch = (k) => { const it = item(k); const t = now(); it.t = t; if (!it.seen) it.seen = t; return it; };
  return {
    get state() { return st; },
    get warning() { return warning; },
    seen(kind, id) { touch(`${kind}:${id}`); save(); },
    section(lecId, sid) { const it = touch(`lec:${lecId}`); it.sections = isObj(it.sections) ? it.sections : {}; if (!it.sections[sid]) it.sections[sid] = now(); it.last = sid; save(); },
    finished(lecId) { const it = touch(`lec:${lecId}`); if (!it.done) it.done = now(); save(); },
    quiz(kind, id, qid, ok) { if (ok !== true && ok !== false) return; const it = touch(`${kind}:${id}`); it.quiz = isObj(it.quiz) ? it.quiz : {}; it.quiz[qid] = { ok, t: now() }; save(); },
    derivation(id, attempt) {
      const it = touch(`der:${id}`);
      it.tries = Array.isArray(it.tries) ? it.tries : [];
      it.tries.push({ t: now(), pick: attempt.pick, key: attempt.key, hints: attempt.hints, ck: [...attempt.checked].sort(), done: !!attempt.done });
      if (it.tries.length > MAX_TRIES) it.tries = it.tries.slice(-MAX_TRIES);
      if (attempt.done && !it.done) it.done = now();
      save();
    },
    get(kind, id) { return st.items[`${kind}:${id}`] || null; },
    clear() { st = fresh(); if (storage) { try { storage.removeItem(KEY); } catch (e) { /* 消せなくても画面の記録は空にする */ } } },
  };
}

// 進み具合（DOM を使わない。テストで確かめる）
//   講義：見た・最後まで読んだ・学習目標ごとの理解（その目標の理解度チェックのどれかに、いちばん新しい答えで正解）
export function lectureProgress(it, lec) {
  const quizByGoal = new Map(lec.goals.map(g => [g.id, []]));
  const walk = (bs) => { for (const b of bs || []) { if (b.type === 'quiz' && b.goal && quizByGoal.has(b.goal)) quizByGoal.get(b.goal).push(b.id); if (b.type === 'aside') walk(b.blocks); } };
  walk(lec.blocks);
  const q = (it && it.quiz) || {};
  const goalsOk = lec.goals.filter(g => quizByGoal.get(g.id).some(id => q[id] && q[id].ok === true)).length;
  return { seen: !!(it && it.seen), done: !!(it && it.done), goalsOk, goals: lec.goals.length, understood: goalsOk === lec.goals.length, last: it && it.last };
}
// カード：理解度チェックのすべてに、いちばん新しい答えで正解（チェックの無いカードは「理解」を数えない）
export function cardProgress(it, nChecks, checkIds) {
  const q = (it && it.quiz) || {};
  const ok = (checkIds || []).filter(id => q[id] && q[id].ok === true).length;
  return { seen: !!(it && it.seen), understood: nChecks > 0 && ok === nChecks, ok, n: nChecks };
}
export function derivationProgress(it) {
  return { seen: !!(it && it.seen), done: !!(it && it.done), tries: (it && Array.isArray(it.tries)) ? it.tries.length : 0 };
}

let shared = null;
export const study = () => (shared || (shared = createStudy()));
