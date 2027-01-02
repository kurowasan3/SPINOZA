// 学習カードの画面（#card=<カードID>・#cards=<分野>。v0.20.3〜 試作）と、講義の本文のカードの参照（cardHTML）
//   一覧 data/learn/index.json の cards（起動時には読まない）と、科目ごとの data/learn/cards/<科目>.json?h=<ハッシュ>。
//   解法カード（content/techniques.json、#tech=）とは別のデータで、ID の名前空間は共通（重複しないことを検査する）。
//   記録（v0.20.6〜）は、この端末だけのキー spinoza.study.v1。学習記録の本体には書かない
import { blocksHTML, mountBlocks } from '../explain/render.js';
import { loadLearnIndex, gradeExpr, reviewChip } from './lecture.js';
import { study, cardProgress } from './study.js';

export const FILE_VERSION = '0.20.3';
export const KIND_NAME = { concept: '概念', definition: '定義', formula: '公式', theorem: '定理', law: '法則', caution: '注意', compare: '比較', example: '例題' };

const fileCache = new Map();
async function loadCardFile(subj) {
  const idx = await loadLearnIndex();
  const h = (idx.cardFiles || {})[subj];
  if (!h || !/^[0-9a-f]{6,40}$/.test(h)) return null;
  const key = `${subj}?h=${h}`;
  if (!fileCache.has(key)) {
    fileCache.set(key, fetch(`data/learn/cards/${encodeURIComponent(subj)}.json?h=${h}`).then(r => (r.ok ? r.json() : null))
      .then(d => (d && d.subject === subj ? d : null)).catch(() => null).then(d => { if (!d) fileCache.delete(key); return d; }));
  }
  return fileCache.get(key);
}
export async function loadCard(id) {
  const idx = await loadLearnIndex();
  const row = (idx.cards || []).find(c => c.id === id);
  if (!row) return { row: null, card: null };
  const f = await loadCardFile(row.subj);
  return { row, card: f ? f.cards.find(c => c.id === id) || null : null };
}

const statementHTML = (c, esc) => !c.statement ? '' : `<div class="ex-box lx-stmt"><div class="ex-math">\\[${esc(c.statement.tex)}\\]</div>
  ${c.statement.text ? `<p>${esc(c.statement.text)}</p>` : ''}
  ${(c.statement.assumptions || []).length ? `<div class="lx-assume"><b>仮定・条件</b><ul>${c.statement.assumptions.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
  ${c.statement.scope ? `<p class="lx-scope"><b>適用範囲</b>　${esc(c.statement.scope)}</p>` : ''}
  ${(c.statement.breakdown || []).length ? `<div class="lx-break"><b>成り立たない・注意する場合</b><ul>${c.statement.breakdown.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}</div>`;

// 講義の本文のカードの参照を開いたときの中身（短く：概要・主張・意味）
export function cardHTML(ctxEsc) {
  return async (ref) => {
    const { card } = await loadCard(ref);
    if (!card) return null;
    return { title: `${KIND_NAME[card.kind]}：${card.title}`, html: `<p>${ctxEsc(card.summary)}</p>${statementHTML(card, ctxEsc)}${card.meaning ? `<p class="lx-meaning"><b>意味</b>　${ctxEsc(card.meaning)}</p>` : ''}` };
  };
}

let cleanup = null;

// #card=<ID>。ctx：{ esc, math, tex, fit, mountDiagram, entryById, fieldByKey, techName }
export async function renderCard(view, ctx, id) {
  const { esc } = ctx;
  if (cleanup) { cleanup(); cleanup = null; }
  view.innerHTML = '<div class="fade-in lx-page"><p class="muted">読み込み中…</p></div>';
  const [{ row, card: c }, idx] = await Promise.all([loadCard(id), loadLearnIndex()]);
  if (!c) { view.innerHTML = `<div class="fade-in lx-page"><h1>カード</h1><p>${!row && !idx.offline ? `カード「${esc(id)}」は見つかりません。` : 'このカードは通信できないため読み込めませんでした。一度オンラインで開いたカードは、オフラインでも読めます。'}</p></div>`; return; }
  const cards = idx.cards || [], lectures = idx.lectures || [];
  const cname = (x) => { const r = cards.find(y => y.id === x); return r ? `<a class="chip" href="#card=${encodeURIComponent(x)}">${esc(r.title)}</a>` : ''; };
  const rel = c.rel || {};
  const taughtBy = lectures.filter(l => (idx.teaches || {})[l.id] && idx.teaches[l.id].includes(c.id)).map(l => l.id);
  const lecIds = [...new Set([...(rel.lectures || []), ...taughtBy])];
  const usedBy = cards.filter(x => (x.requires || []).includes(c.id)).map(x => x.id);
  const practice = (rel.practice || []).map(p => ctx.entryById.get(p)).filter(Boolean);
  const f0 = ctx.fieldByKey[c.fields[0]];
  const sec = (title, inner) => inner ? `<h2>${title}</h2>${inner}` : '';
  view.innerHTML = `<div class="fade-in lx-page lx-cardpage"><div class="lx-body">
    <p class="muted small"><a href="#cards=${encodeURIComponent(c.fields[0])}">${esc(f0 ? `${f0.subject}・${f0.name}` : c.fields[0])} のカード</a></p>
    <p class="lx-kind"><span class="chip lx-k-${esc(c.kind)}">${KIND_NAME[c.kind]}</span>${c.level >= 3 ? '<span class="chip">発展</span>' : ''}</p>
    <h1>${esc(c.title)}</h1>
    <div class="ex-head">${reviewChip(c.review, esc)}<span class="muted small">カード 第 ${c.version} 版</span></div>
    <p class="lx-summary">${esc(c.summary)}</p>
    ${statementHTML(c, esc)}
    ${c.meaning ? `<div class="ex-box ex-intuition"><div class="ex-tag">意味</div><p>${esc(c.meaning)}</p></div>` : ''}
    ${(c.blocks || []).length ? blocksHTML(c.blocks, `lx-${esc(c.id)}`) : ''}
    ${(c.checks || []).length ? `<h2>理解度チェック</h2>${blocksHTML(c.checks, `lx-${esc(c.id)}-q`)}` : ''}
    <section class="lx-after">
      ${sec('先に分かっているとよいカード', (rel.requires || []).map(cname).join(''))}
      ${sec('このカードを前提にするカード', usedBy.map(cname).join(''))}
      ${sec('混同しやすいカード', (rel.contrasts || []).map(cname).join(''))}
      ${sec('問題での使い方（解法カード）', (rel.uses || []).map(t => `<a class="chip tech" href="#tech=${encodeURIComponent(t)}">${esc(ctx.techName ? ctx.techName(t) : t)}</a>`).join(''))}
      ${sec('講義', lecIds.map(l => { const r = lectures.find(x => x.id === l); return r ? `<p><a href="#lec=${encodeURIComponent(l)}">${esc(r.title)}</a></p>` : ''; }).join(''))}
      ${sec('このカードの内容を使う問題', practice.length ? `<ul class="lx-practice">${practice.map(p => `<li><a href="#ids=${esc(p.id)}">${esc(p.id)}　${esc(p.th || '')}</a></li>`).join('')}</ul>` : '')}
    </section>
  </div></div>`;
  const body = view.querySelector('.lx-body');
  study().seen('card', c.id);
  cleanup = mountBlocks(body, [...(c.blocks || []), ...(c.checks || [])], { ...ctx, gradeExpr, onQuiz: (qid, okv) => study().quiz('card', c.id, qid, okv) });
}

// #cards=<分野キー>（または科目）：講義の章の順に 1 行ずつ。解法カードは「問題での使い方」として下にまとめる
export async function renderCards(view, ctx, key) {
  const { esc } = ctx;
  if (cleanup) { cleanup(); cleanup = null; }
  const idx = await loadLearnIndex();
  const subj = String(key || '').split('-')[0];
  const list = (idx.cards || []).filter(c => key && key.includes('-') ? c.fields.includes(key) : c.subj === subj);
  const f0 = ctx.fieldByKey[key];
  const kinds = [...new Set(list.map(c => c.kind))];
  const uses = [...new Set(list.flatMap(c => c.uses || []))];
  view.innerHTML = `<div class="fade-in lx-page"><div class="lx-body">
    <h1>${esc(f0 ? `${f0.name}のカード` : '学習カード')}</h1>
    <p class="muted small">${f0 ? esc(f0.subject) + '・' : ''}${list.length} 枚。すべて AI 作成です。${list.some(c => c.status === 'ai-draft') ? '人の確認がまだのものがあります（各カードに表示）。' : '人が確認しています（確認した人と版は各カードに表示）。'}</p>
    ${kinds.length > 1 ? `<div class="lx-filter" role="group" aria-label="種類で絞り込む"><button type="button" class="chip on" data-k="">すべて</button>${kinds.map(k => `<button type="button" class="chip" data-k="${esc(k)}">${KIND_NAME[k]}</button>`).join('')}</div>` : ''}
    <ul class="lx-cardlist">${list.map(c => { const pg = cardProgress(study().get('card', c.id), (c.checks || []).length, c.checks); return `<li data-k="${esc(c.kind)}"><a href="#card=${encodeURIComponent(c.id)}"><span class="chip lx-k-${esc(c.kind)}">${KIND_NAME[c.kind]}</span><b>${esc(c.title)}</b>${c.status === 'ai-draft' ? '<span class="muted small">（確認待ち）</span>' : ''}${pg.understood ? '<span class="lx-badge ok">理解</span>' : pg.seen ? '<span class="lx-badge">見た</span>' : ''}<span class="lx-csum">${esc(c.summary)}</span></a></li>`; }).join('') || '<li class="muted">この分野のカードはまだありません。</li>'}</ul>
    ${uses.length ? `<h2>問題での使い方（解法カード）</h2><p>${uses.map(t => `<a class="chip tech" href="#tech=${encodeURIComponent(t)}">${esc(ctx.techName ? ctx.techName(t) : t)}</a>`).join('')}</p>` : ''}
  </div></div>`;
  view.querySelectorAll('.lx-filter .chip').forEach(b => b.addEventListener('click', () => {
    view.querySelectorAll('.lx-filter .chip').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    view.querySelectorAll('.lx-cardlist li[data-k]').forEach(li => { li.hidden = !!b.dataset.k && li.dataset.k !== b.dataset.k; });
  }));
  view.querySelectorAll('.lx-filter .chip').forEach(x => x.setAttribute('aria-pressed', String(x.classList.contains('on'))));
  ctx.math(view);
}
