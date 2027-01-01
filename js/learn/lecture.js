// 講義の画面（#lec=<講義ID>、#lec=<講義ID>/<節ID>。v0.20.2〜 試作）
//   一覧 data/learn/index.json（起動時には読まない）と、講義 1 本ずつの data/learn/lec/<講義ID>.json?h=<ハッシュ>。
//   本文は学習コンテンツの共通ブロック（js/explain/render.js の blocksHTML・mountBlocks）。採点は問題と同じ answer.js。
//   記録（v0.20.6〜）は、この端末だけのキー spinoza.study.v1（js/learn/study.js）。学習記録の本体（lemma-physics.v1）には書かない
import { blocksHTML, mountBlocks } from '../explain/render.js';
import { flatBlocks } from '../explain/validate.js';
import { parseSpec, checkField } from '../answer.js';
import { study, lectureProgress } from './study.js';

export const FILE_VERSION = '0.20.6';

let learnIndex = null;
const lectureCache = new Map();
export function loadLearnIndex() {
  if (!learnIndex) {
    learnIndex = fetch('data/learn/index.json').then(r => (r.ok ? r.json() : { lectures: [] }))
      .catch(() => { learnIndex = null; return { lectures: [], offline: true }; });
  }
  return learnIndex;
}
export async function loadLecture(id) {
  const idx = await loadLearnIndex();
  const row = (idx.lectures || []).find(x => x.id === id);
  if (!row || !/^[0-9a-f]{6,40}$/.test(row.h)) return { row: null, lec: null };
  const key = `${id}?h=${row.h}`;
  if (!lectureCache.has(key)) {
    lectureCache.set(key, fetch(`data/learn/lec/${encodeURIComponent(id)}.json?h=${row.h}`)
      .then(r => (r.ok ? r.json() : null)).then(l => (l && l.id === id ? l : null)).catch(() => null)
      .then(l => { if (!l) lectureCache.delete(key); return l; }));
  }
  return { row, lec: await lectureCache.get(key) };
}

export const gradeExpr = (spec, text) => {
  const p = parseSpec(spec);
  const f = p && p.parts[0] && p.parts[0].fields[0];
  return f ? checkField(f, { mode: 'plain', text }) : { ok: null };
};

// 確認の状態の表示（AI が書いたものを確認済みと見せない）
export function reviewChip(review, esc) {
  const h = (review && review.human) || {};
  if (review && review.status === 'human-checked') return `<span class="chip ex-rv ok">人が確認済み（物理・数学：${esc(h.physics.by)}・教育：${esc(h.pedagogy.by)}）</span>`;
  if (review && review.status === 'physics-checked') return `<span class="chip ex-rv ok">物理・数学を人が確認（${esc(h.physics.by)}・${esc(h.physics.at)}）。教育面は確認待ち</span>`;
  return '<span class="chip ex-rv draft">AI 作成・人による確認待ち</span>';
}

let cleanup = null;
const WIDE = '(min-width: 900px)';

// ctx：{ esc, math, tex, fit, mountDiagram, entryById, fieldByKey }
export async function renderLecture(view, ctx, arg) {
  const { esc } = ctx;
  if (cleanup) { cleanup(); cleanup = null; }
  const [id, sec] = String(arg || '').split('/');
  view.innerHTML = '<div class="fade-in lx-page"><p class="muted">読み込み中…</p></div>';
  const [{ row, lec }, idx] = await Promise.all([loadLecture(id), loadLearnIndex()]);
  if (!row || !lec) {
    view.innerHTML = `<div class="fade-in lx-page"><h1>講義</h1><p>${!row && !idx.offline ? `講義「${esc(id)}」は見つかりません。` : 'この講義は通信できないため読み込めませんでした。一度オンラインで開いた講義は、オフラインでも読めます。'}</p></div>`;
    return;
  }
  const pre = `lx-${esc(lec.id)}`;
  const f0 = ctx.fieldByKey[lec.chapter.field];
  const secs = lec.blocks.filter(b => b.type === 'section');
  const quizzes = flatBlocks(lec.blocks).map(([b]) => b).filter(b => b.type === 'quiz');
  const same = (idx.lectures || []).filter(x => x.chapter.field === lec.chapter.field);
  const next = same[same.findIndex(x => x.id === lec.id) + 1];
  const pre_ = lec.prerequisites || {};
  const S = study();
  const prog0 = lectureProgress(S.get('lec', lec.id), lec);
  S.seen('lec', lec.id);
  const lastSec = !sec && prog0.last ? secs.find(s => s.id === prog0.last) : null;
  const practice = ((lec.rel || {}).practice || []).map(pid => ctx.entryById.get(pid)).filter(Boolean);
  view.innerHTML = `<div class="fade-in lx-page">
    <div class="lx-head">
      <p class="muted small">${esc(f0 ? f0.subject : '')}・${esc(f0 ? f0.name : lec.chapter.field)}・第 ${lec.chapter.no} 章 ${esc(lec.chapter.title)}</p>
      <h1>${esc(lec.title)}</h1>
      <div class="ex-head">${reviewChip(lec.review, esc)}<span class="muted small">講義 第 ${lec.version} 版・約 ${lec.minutes} 分</span></div>
      <p class="muted small lx-prog">${prog0.seen ? `${prog0.done ? '最後まで読んだ' : '読みかけ'}・学習目標 ${prog0.goalsOk}/${prog0.goals} を理解度チェックで確認（この端末の記録）` : 'はじめて開く講義です'}</p>
      ${lastSec ? `<p><button type="button" class="btn lx-resume" data-sec="${esc(lastSec.id)}">前回の続き：${esc(lastSec.title)}</button></p>` : ''}
      <p class="lx-summary">${esc(lec.summary)}</p>
      <div class="ex-box lx-goals"><div class="ex-tag">この講義の学習目標</div><ol>${lec.goals.map(g => `<li id="${pre}-goal-${esc(g.id)}">${esc(g.text)}</li>`).join('')}</ol></div>
      ${(pre_.text || []).length || (pre_.lectures || []).length ? `<p class="muted small lx-pre">前提：${[...(pre_.lectures || []).map(l => `<a href="#lec=${encodeURIComponent(l)}">${esc(l)}</a>`), ...(pre_.text || []).map(esc)].join('、')}</p>` : ''}
    </div>
    <div class="lx-layout">
      <details class="lx-toc"><summary>目次</summary><nav aria-label="講義の目次"><ol>${secs.map(s => `<li><button type="button" class="lx-tocbtn" data-sec="${esc(s.id)}">${ctx.esc(s.title)}</button></li>`).join('')}</ol></nav></details>
      <article class="lx-body">${blocksHTML(lec.blocks, pre)}
        <section class="lx-after">
          <h2>学習目標を確かめる</h2>
          <ul class="lx-goalcheck">${lec.goals.map(g => { const qs = quizzes.filter(q => q.goal === g.id); return `<li>${esc(g.text)} ${qs.map(q => `<button type="button" class="chip lx-jump" data-to="${pre}-${esc(q.id)}">チェックへ</button>`).join('')}</li>`; }).join('')}</ul>
          ${practice.length ? `<h2>この講義の内容を使う問題</h2><ul class="lx-practice">${practice.map(p => `<li><a href="#ids=${esc(p.id)}">${esc(p.id)}　${esc(p.th || '')}</a></li>`).join('')}</ul>` : ''}
          ${(lec.references || []).length ? `<h2>参考文献</h2><ul class="muted small">${lec.references.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
          ${next ? `<p><a class="btn primary" href="#lec=${encodeURIComponent(next.id)}">次の講義：${esc(next.title)}</a></p>` : ''}
        </section>
      </article>
    </div>
  </div>`;
  const body = view.querySelector('.lx-body');
  cleanup = mountBlocks(body, lec.blocks, { ...ctx, gradeExpr, onQuiz: (qid, okv) => S.quiz('lec', lec.id, qid, okv) });
  ctx.math(view.querySelector('.lx-head'));
  const toc = view.querySelector('.lx-toc');
  if (window.matchMedia && matchMedia(WIDE).matches) toc.open = true;
  const go = (elId, secId) => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.scrollIntoView({ block: 'start' });
    if (secId) history.replaceState(null, '', `#lec=${encodeURIComponent(lec.id)}/${encodeURIComponent(secId)}`);
    if (!(window.matchMedia && matchMedia(WIDE).matches)) toc.open = false;
  };
  toc.addEventListener('click', (e) => { const b = e.target.closest('.lx-tocbtn'); if (b) go(`${pre}-${b.dataset.sec}`, b.dataset.sec); });
  view.querySelector('.lx-after').addEventListener('click', (e) => { const b = e.target.closest('.lx-jump'); if (b) go(b.dataset.to); });
  const rb = view.querySelector('.lx-resume');
  if (rb) rb.addEventListener('click', () => go(`${pre}-${rb.dataset.sec}`, rb.dataset.sec));
  // 今読んでいる節を目次で強調する
  if ('IntersectionObserver' in window) {
    const btns = new Map([...toc.querySelectorAll('.lx-tocbtn')].map(b => [`${pre}-${b.dataset.sec}`, b]));
    const io = new IntersectionObserver((ents) => {
      for (const en of ents) if (en.isIntersecting) {
        btns.forEach(b => b.classList.remove('on')); const b = btns.get(en.target.id); if (b) b.classList.add('on');
        if (en.target.classList.contains('lx-after')) S.finished(lec.id);
        else if (b) S.section(lec.id, b.dataset.sec);
      }
    }, { rootMargin: '0px 0px -70% 0px' });
    for (const s of secs) { const el = document.getElementById(`${pre}-${s.id}`); if (el) io.observe(el); }
    io.observe(view.querySelector('.lx-after'));
    const prev = cleanup; cleanup = () => { io.disconnect(); prev && prev(); };
  }
  if (sec) requestAnimationFrame(() => go(`${pre}-${sec}`));
}
