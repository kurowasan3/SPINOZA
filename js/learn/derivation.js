// 導出物理の画面（#der=<導出ID>。v0.20.4〜 試作）
//   流れ：1 目標と出発点 → 2 方針を選ぶ（自動採点）→ 3 紙に導く（ヒントを 1 段ずつ）→ 4 要所の式（自動採点）→
//         5 途中を自己評価（チェックポイント）→ 6 完全な導出と解釈 → 7 次の問題（使う → 条件を変える → 成立条件）
//   自動採点（方針・要所の式）と自己評価（チェックポイント）は分けて表示する。「導出できた」は、自動採点の 2 つが正しく、
//   必須のチェックポイントをすべて自己評価でつけたときだけ。記録（v0.20.6〜）は答え合わせのたびに、この端末だけのキー spinoza.study.v1 に
import { blocksHTML, mountBlocks } from '../explain/render.js';
import { loadLearnIndex, gradeExpr, reviewChip } from './lecture.js';
import { KIND_NAME } from './cards.js';
import { study, derivationProgress } from './study.js';

export const FILE_VERSION = '0.20.4';
const DLV = ['基礎', '標準', '演習', '院試', '院試難関'];
const STAGE = { derive: '導く', apply: '使う', extend: '条件を変えて使う', limits: '成立条件を検討する' };

const cache = new Map();
export async function loadDerivation(id) {
  const idx = await loadLearnIndex();
  const row = (idx.derivations || []).find(x => x.id === id);
  if (!row || !/^[0-9a-f]{6,40}$/.test(row.h)) return { row: null, dv: null, idx };
  const key = `${id}?h=${row.h}`;
  if (!cache.has(key)) {
    cache.set(key, fetch(`data/learn/der/${encodeURIComponent(id)}.json?h=${row.h}`).then(r => (r.ok ? r.json() : null))
      .then(d => (d && d.id === id ? d : null)).catch(() => null).then(d => { if (!d) cache.delete(key); return d; }));
  }
  return { row, dv: await cache.get(key), idx };
}

// 「導出できた」の判定（DOM を使わない。テストで確かめる）：pick・key は true/false/null（未回答）、checked は付けたチェックポイントの ID の集合
export function derivationVerdict(dv, { pick, key, checked }) {
  const req = dv.checkpoints.filter(c => c.required).map(c => c.id);
  const selfOk = req.every(id => checked.has(id));
  const auto = pick === true && key === true;
  return { auto, selfOk, done: auto && selfOk, nAuto: [pick, key].filter(x => x === true).length, nSelf: req.filter(id => checked.has(id)).length, nReq: req.length };
}

let cleanup = null;

export async function renderDerivation(view, ctx, id) {
  const { esc } = ctx;
  if (cleanup) { cleanup(); cleanup = null; }
  view.innerHTML = '<div class="fade-in lx-page"><p class="muted">読み込み中…</p></div>';
  const { row, dv, idx } = await loadDerivation(id);
  if (!dv) { view.innerHTML = `<div class="fade-in lx-page"><h1>導出</h1><p>${!row && !idx.offline ? `導出「${esc(id)}」は見つかりません。` : 'この導出は通信できないため読み込めませんでした。一度オンラインで開いたものは、オフラインでも読めます。'}</p></div>`; return; }
  const cards = idx.cards || [], lectures = idx.lectures || [];
  const cardLink = (x) => { const r = cards.find(y => y.id === x); return r ? `<a class="chip" href="#card=${encodeURIComponent(x)}">${esc(KIND_NAME[r.kind])}：${esc(r.title)}</a>` : ''; };
  const list = (xs) => `<ul>${xs.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
  const probs = (ids) => ids.map(p => ctx.entryById.get(p)).filter(Boolean).map(p => `<li><a href="#ids=${esc(p.id)}">${esc(p.id)}　${esc(p.th || '')}</a></li>`).join('');
  const pre = `lx-der-${esc(dv.id)}`;
  view.innerHTML = `<div class="fade-in lx-page"><div class="lx-body lx-der">
    <p class="muted small">導出物理・${esc(dv.fields.map(f => (ctx.fieldByKey[f] || {}).name || f).join('・'))}</p>
    <h1>${esc(dv.name)}</h1>
    <div class="ex-head">${reviewChip(dv.review, esc)}<span class="muted small">導出の難しさ：${DLV[dv.dlv]}（通常の問題の難易度とは別）</span></div>

    <h2><span class="lx-step">1</span>目標と出発点</h2>
    <div class="ex-box lx-target"><div class="ex-tag">導くもの</div><div class="ex-math">\\[${esc(dv.result)}\\]</div><p>${esc(dv.task)}</p></div>
    <dl class="lx-dl lx-rules">
      <dt>出発点</dt><dd>${esc(dv.start)}${(dv.startCards || []).length ? `<div class="lx-chips">${dv.startCards.map(cardLink).join('')}</div>` : ''}</dd>
      <dt>使ってよい</dt><dd>${list(dv.allowed)}</dd>
      <dt>使ってはいけない</dt><dd class="lx-forbid">${list(dv.forbidden)}</dd>
      <dt>数学の道具</dt><dd>${list(dv.tools)}</dd>
      <dt>仮定</dt><dd>${list(dv.assumptions)}</dd>
    </dl>

    <h2><span class="lx-step">2</span>方針を選ぶ（自動採点）</h2>
    ${blocksHTML([dv.pick], pre)}

    <h2><span class="lx-step">3</span>紙に導く</h2>
    <p>方針が決まったら、紙に導いてください。詰まったらヒントを 1 段ずつ開けます。</p>
    <ol class="lx-hints">${dv.hints.map((h, i) => `<li hidden data-h="${i}">${esc(h)}</li>`).join('')}</ol>
    <p><button type="button" class="btn lx-hint">ヒントを 1 つ見る（残り <span class="lx-hleft">${dv.hints.length}</span>）</button></p>

    <h2><span class="lx-step">4</span>要所の式（自動採点）</h2>
    ${blocksHTML([dv.key], pre)}

    <h2><span class="lx-step">5</span>途中を自己評価する</h2>
    <p class="muted small">自分の導出に次の段があったかを、正直につけてください（＊は必須）。自動採点とは分けて扱います。</p>
    <ul class="lx-checks">${dv.checkpoints.map(c => `<li><label><input type="checkbox" data-ck="${esc(c.id)}"> ${esc(c.text)}${c.required ? ' <span class="lx-req" title="必須">＊</span>' : ''}</label></li>`).join('')}</ul>
    <p><button type="button" class="btn primary lx-judge">答え合わせ</button></p>
    <div class="ex-box lx-verdictbox" hidden aria-live="polite"></div>

    <details class="lx-solution"><summary><span class="lx-step">6</span>完全な導出と解釈を見る</summary>
      ${blocksHTML(dv.solution, pre)}
      ${dv.interpretation ? `<div class="ex-box ex-intuition"><div class="ex-tag">物理的な解釈</div><p>${esc(dv.interpretation)}</p></div>` : ''}
      <div class="ex-box"><div class="ex-tag">成り立つ範囲</div><p>${esc(dv.validity)}</p>
        <b class="small">成り立たない・そのままでは使えない場合</b>${list(dv.breakdown)}
        ${(dv.special || []).length ? `<b class="small">特別な場合</b>${list(dv.special)}` : ''}</div>
    </details>

    <section class="lx-after">
      <h2><span class="lx-step">7</span>次に解く問題</h2>
      ${['derive', 'apply', 'extend', 'limits'].map(st => { const h = probs(dv.stages[st]); return h ? `<h3>${STAGE[st]}</h3><ul class="lx-practice">${h}</ul>` : ''; }).join('')}
      ${!dv.stages.derive.length && dv.stages.newProblem ? `<p class="muted small">${esc(dv.stages.newProblem)}</p>` : ''}
      ${((dv.rel || {}).cards || []).length ? `<h3>カード</h3><div class="lx-chips">${dv.rel.cards.map(cardLink).join('')}</div>` : ''}
      ${((dv.rel || {}).lectures || []).map(l => { const r = lectures.find(x => x.id === l); return r ? `<p><a href="#lec=${encodeURIComponent(l)}">講義：${esc(r.title)}</a></p>` : ''; }).join('')}
    </section>
  </div></div>`;
  const body = view.querySelector('.lx-der');
  const st = { pick: null, key: null, hints: 0, checked: new Set() };
  const pg0 = derivationProgress(study().get('der', dv.id));
  study().seen('der', dv.id);
  if (pg0.tries) body.querySelector('.ex-head').insertAdjacentHTML('afterend', `<p class="muted small lx-prog">これまでの答え合わせ ${pg0.tries} 回${pg0.done ? '・導出できた' : ''}（この端末の記録）</p>`);
  cleanup = mountBlocks(body, [dv.pick, dv.key, ...dv.solution], { ...ctx, gradeExpr, onQuiz: (qid, okv) => { if (qid === dv.pick.id) st.pick = okv; if (qid === dv.key.id) st.key = okv; } });
  ctx.math(view.querySelector('.lx-target'));
  const hintBtn = body.querySelector('.lx-hint');
  hintBtn.addEventListener('click', () => {
    const li = body.querySelector(`.lx-hints li[data-h="${st.hints}"]`);
    if (!li) return;
    li.hidden = false; ctx.math(li); st.hints++;
    body.querySelector('.lx-hleft').textContent = String(dv.hints.length - st.hints);
    if (st.hints >= dv.hints.length) hintBtn.disabled = true;
  });
  body.querySelectorAll('.lx-checks input').forEach(inp => inp.addEventListener('change', () => { if (inp.checked) st.checked.add(inp.dataset.ck); else st.checked.delete(inp.dataset.ck); }));
  body.querySelector('.lx-judge').addEventListener('click', () => {
    const v = derivationVerdict(dv, st);
    const box = body.querySelector('.lx-verdictbox');
    const unanswered = [st.pick, st.key].some(x => x === null);
    box.hidden = false;
    box.className = `ex-box lx-verdictbox ${v.done ? 'ok' : ''}`;
    box.innerHTML = `<div class="ex-tag">答え合わせ</div>
      <p><b>自動採点</b>　方針 ${st.pick === null ? '未回答' : st.pick ? '○' : '×'}・要所の式 ${st.key === null ? '未回答' : st.key ? '○' : '×'}（${v.nAuto}/2）</p>
      <p><b>自己評価</b>　必須のチェックポイント ${v.nSelf}/${v.nReq}</p>
      <p class="lx-final">${v.done ? '導出できました（自動採点と自己評価の両方がそろった）。' : unanswered ? '方針と要所の式の問いに答えてから、答え合わせをしてください。' : '足りないところがあります。完全な導出と見比べてください。'}${st.hints ? `（ヒント ${st.hints} 段）` : ''}</p>`;
    if (!unanswered) { body.querySelector('.lx-solution').open = true; study().derivation(dv.id, { ...st, done: v.done }); }
  });
}
