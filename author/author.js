// 構造化解説の制作・確認画面（tools/author_server.mjs が出す。手元専用）
//   検査はアプリ・CI と同じ js/explain/validate.js、プレビューはアプリと同じ js/explain/render.js で描く
import { validateExplanation, texErrors, PLACEHOLDER } from '../js/explain/validate.js';
import { explanationHTML, mountExplanation } from '../js/explain/render.js';
import { diagramHTML } from '../js/techcard.js';
import { BLOCKS, FIGURES, GRAPHS, insertBlock, moveBlock, removeBlock } from './templates.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (x) => JSON.stringify(x, null, 1) + '\n';
const LS = (pid) => `spinoza-author:${pid}`;
const S = { pid: null, base: null, saved: null, text: '', ex: null, errors: [], sel: -1, ctx: null, cleanup: null, review: null, draftOnly: false };

async function api(method, path, body) {
  const r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let d = {}; try { d = await r.json(); } catch (e) { /* 空 */ }
  return { ok: r.ok, status: r.status, ...d };
}
const msg = (t, kind = '') => { const m = $('#msg'); m.textContent = t; m.className = 'au-msg ' + kind; };

// ---------------------------------------------------------------- 数式・図（アプリと同じ描き方）
function math(el) {
  if (!window.renderMathInElement) { setTimeout(() => math(el), 60); return; }
  window.renderMathInElement(el, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }], throwOnError: false });
  fit(el);
}
function fit(el) {
  requestAnimationFrame(() => el.querySelectorAll('.katex-display').forEach(d => {
    const k = d.querySelector('.katex'); if (!k || !d.clientWidth) return;
    k.style.fontSize = ''; const ratio = d.clientWidth / d.scrollWidth;
    if (ratio < 1) k.style.fontSize = `${parseFloat(getComputedStyle(k).fontSize) * Math.max(0.7, ratio * 0.97)}px`;
  }));
}
const tex = (el, src) => { if (window.katex) window.katex.render(src, el, { throwOnError: false }); else el.textContent = src; };
let diagrams = null;
const mountDiagram = (ref, el) => {
  diagrams = diagrams || fetch('../data/diagrams.json').then(r => r.json()).then(d => d.diagrams || []).catch(() => []);
  diagrams.then(list => { const g = list.find(x => x.id === ref); if (g && el.isConnected) { el.innerHTML = diagramHTML(g, { text: (s) => esc(s), esc }); math(el); } });
};

// ---------------------------------------------------------------- 一覧
const STATUS = { 'ai-draft': ['確認待ち', 'wait'], 'human-checked': ['人が確認済み', 'ok'], broken: ['読めない', 'bad'] };
async function loadList() {
  const d = await api('GET', '/api/explanations');
  const q = $('#filter').value.trim();
  const rows = (d.items || []).filter(x => !q || (x.pid + x.title).includes(q)).map(x => {
    const [name, cls] = STATUS[x.status] || [x.status, 'bad'];
    return `<li><button class="au-item${x.pid === S.pid ? ' cur' : ''}" data-pid="${esc(x.pid)}">
      <span class="au-pid">${esc(x.pid)}</span><span class="au-title">${esc(x.title)}</span>
      <span class="au-st ${cls}">${name}</span>${x.errors ? `<span class="au-st bad">誤り ${x.errors}</span>` : ''}${x.draft ? '<span class="au-st wait">下書きあり</span>' : ''}
      ${x.human ? `<span class="muted small">${esc(x.human.by)}・${esc(x.human.at)}</span>` : ''}</button></li>`;
  });
  const drafts = (d.drafts || []).filter(p => !q || p.includes(q)).map(p => `<li><button class="au-item${p === S.pid ? ' cur' : ''}" data-pid="${esc(p)}"><span class="au-pid">${esc(p)}</span><span class="au-title muted">（下書きだけ）</span><span class="au-st wait">未公開</span></button></li>`);
  $('#items').innerHTML = rows.concat(drafts).join('') || '<li class="muted small">まだありません</li>';
}

// ---------------------------------------------------------------- 開く
async function open(pid, { preferDraft = false } = {}) {
  const d = await api('GET', '/api/explanation?pid=' + encodeURIComponent(pid));
  if (!d.ok) { msg(d.error || '開けませんでした', 'bad'); return; }
  S.pid = pid; S.base = d.hash; S.saved = d.draftOnly ? null : d.text; S.draftOnly = !!d.draftOnly; S.sel = -1;
  let text = preferDraft && d.draft ? d.draft : d.text;
  const local = localStorage.getItem(LS(pid));
  $('#curPid').textContent = pid + (S.draftOnly ? '（下書き・未公開）' : '');
  $('#src').disabled = false;
  if (local) { try { const L = JSON.parse(local); if (L.text !== text && L.base === S.base) { text = L.text; msg('保存していない書きかけを戻しました（捨てるには「読み直す」）', 'warn'); } } catch (e) { /* 壊れた書きかけは無視 */ } }
  else msg(d.draft && !d.draftOnly ? 'この問題には下書き（private/）もあります。一覧で開いたのは公開中のものです。' : '');
  setText(text);
  const p = await api('GET', '/api/problem?pid=' + encodeURIComponent(pid));
  const rights = p.meta ? `<p class="muted small">出自：${esc(p.meta.origin || '不明')}・権利：${esc(typeof p.meta.rights === 'object' ? JSON.stringify(p.meta.rights) : p.meta.rights || '不明')}（ここでは変えられません）</p>` : '';
  $('#problem').innerHTML = p.ok ? `<p class="muted small">${esc(p.field)}・${esc(p.theme)}</p>${rights}<div class="question">${p.q || ''}</div><h3>答え</h3><div>${p.a || ''}</div>` : esc(p.error);
  math($('#problem'));
  loadList();
}
function setText(text) { $('#src').value = text; S.text = text; update(); }

// ---------------------------------------------------------------- 検査とプレビュー
let timer = 0;
function scheduleUpdate() { clearTimeout(timer); timer = setTimeout(update, 250); }
function update() {
  S.text = $('#src').value;
  if (S.pid) localStorage.setItem(LS(S.pid), JSON.stringify({ text: S.text, base: S.base }));
  if (S.saved !== null && S.text === S.saved) localStorage.removeItem(LS(S.pid));
  try { S.ex = JSON.parse(S.text); }
  catch (e) {
    S.ex = null;
    const m = /position (\d+)/.exec(e.message), line = m ? S.text.slice(0, +m[1]).split('\n').length : null;
    S.errors = [{ path: line ? `${line} 行目` : '$', msg: `JSON が読めません：${e.message}` }];
    renderErrors(); renderOutline(); renderPreview(); renderReview();
    return;
  }
  const errs = validateExplanation(S.ex, S.ctx.schema, { ...S.ctx, problemIds: new Set([S.pid]), fileName: S.pid + '.json' });
  if (!errs.length && window.katex) errs.push(...texErrors(S.ex, window.katex).errors);
  S.errors = errs;
  renderErrors(); renderOutline(); renderPreview(); renderReview();
}
const blockOf = (path) => { const m = /blocks\[(\d+)\]/.exec(path); return m ? +m[1] : -1; };
function renderErrors() {
  const n = S.errors.length, todo = S.errors.filter(e => e.msg.includes(PLACEHOLDER)).length;
  $('#errCount').textContent = n ? `${n} 件${todo ? `（うち 未記入 ${todo}）` : ''}` : '0 件';
  $('#errCount').className = 'au-badge ' + (n ? 'bad' : 'ok');
  $('#errors').innerHTML = S.errors.slice(0, 200).map(e => `<li><button class="au-err" data-b="${blockOf(e.path)}"><code>${esc(e.path)}</code> ${esc(e.msg)}</button></li>`).join('') || '<li class="muted small">誤りはありません（保存できます）</li>';
}
const blockSummary = (b) => esc(String(b.title || b.name || b.text || b.q || b.alt || (b.steps && b.steps[0] && b.steps[0].tex) || (b.points && b.points[0]) || '').replace(/\$/g, '').slice(0, 38));
function renderOutline() {
  const ex = S.ex;
  if (!ex || !Array.isArray(ex.blocks)) { $('#outline').innerHTML = ''; return; }
  const errBy = new Map(); for (const e of S.errors) { const i = blockOf(e.path); if (i >= 0) errBy.set(i, (errBy.get(i) || 0) + 1); }
  $('#outline').innerHTML = ex.blocks.map((b, i) => `<li class="${i === S.sel ? 'sel' : ''}">
    <button class="au-blk" data-i="${i}"><span class="au-type">${esc(b.type)}</span> <code>${esc(b.id)}</code> <span class="muted">${blockSummary(b)}</span>${errBy.get(i) ? ` <span class="au-st bad">${errBy.get(i)}</span>` : ''}</button>
    <span class="au-ops"><button data-mv="-1" data-i="${i}" aria-label="上へ">↑</button><button data-mv="1" data-i="${i}" aria-label="下へ">↓</button><button data-rm data-i="${i}" aria-label="消す">✕</button></span></li>`).join('');
}
function renderPreview() {
  const box = $('#preview');
  if (S.cleanup) { S.cleanup(); S.cleanup = null; }
  if (!S.ex || !Array.isArray(S.ex.blocks)) { box.innerHTML = '<p class="muted">JSON を直すとプレビューが出ます。</p>'; return; }
  try {
    const schemaOk = !S.errors.some(e => !e.msg.includes(PLACEHOLDER) && !/数式を描けません/.test(e.msg));
    box.innerHTML = (schemaOk ? '' : '<p class="au-st bad">検査の誤りがあるので、描けないブロックがあるかもしれません</p>') + explanationHTML(S.ex);
    S.cleanup = mountExplanation(box, S.ex, { math, tex, fit, mountDiagram });
  } catch (e) { box.innerHTML = `<p class="au-st bad">描けませんでした：${esc(e.message)}</p>`; }
  selectBlock(S.sel, false);
}

// ---------------------------------------------------------------- 人の確認
function renderReview() {
  const box = $('#review');
  if (!S.pid) { box.innerHTML = ''; return; }
  let saved = null; try { saved = S.saved && JSON.parse(S.saved); } catch (e) { /* */ }
  const r = saved && saved.review;
  const dirty = S.text !== S.saved;
  const by = localStorage.getItem('spinoza-author:by') || '';
  if (!saved) { box.innerHTML = '<h2>人の確認</h2><p class="muted small">まだ公開されていない下書きです。検査の誤り（未記入を含む）を 0 にして保存すると、確認できるようになります。</p>'; return; }
  if (r.status === 'human-checked') {
    box.innerHTML = `<h2>人の確認</h2><p><span class="au-st ok">人が確認済み</span> ${esc(r.human.by)}・${esc(r.human.at)}${r.human.note ? `<br><span class="small">${esc(r.human.note)}</span>` : ''}</p>
      <p class="muted small">中身を変えて保存すると、確認は外れて「確認待ち」に戻ります。</p>
      <details><summary>確認を取り消す</summary>
        <label>取り消す人 <input id="rvBy" value="${esc(by)}" autocomplete="off"></label>
        <label>理由 <input id="rvNote" autocomplete="off"></label>
        <button id="revokeBtn" class="btn">確認を取り消す</button></details>`;
    return;
  }
  const blockers = [dirty && '保存していない変更があります', S.errors.length && `検査の誤りが ${S.errors.length} 件あります`].filter(Boolean);
  box.innerHTML = `<h2>人の確認</h2>
    <p><span class="au-st wait">確認待ち</span> 作成：${esc(r.author)}・版 ${esc(saved.version)}</p>
    <p class="small">確認済みにできるのは<b>人だけ</b>です。AI が読んだ・検査に通った、は確認になりません。</p>
    <label>確認した人の名前 <input id="rvBy" value="${esc(by)}" autocomplete="off"></label>
    <label>メモ（任意） <input id="rvNote" autocomplete="off" placeholder="例：図の角度・R(θ) の最大を手計算で確かめた"></label>
    <label class="au-confirm"><input type="checkbox" id="rvConfirm"> 全ブロックを読み、式の変形・図・グラフの数値を自分で確かめた</label>
    <button id="checkBtn" class="btn primary" ${blockers.length ? 'disabled' : ''}>人が確認済みにする</button>
    ${blockers.length ? `<p class="muted small">${blockers.join('。')}。</p>` : ''}`;
}
async function review(action) {
  const by = ($('#rvBy') || {}).value || '';
  localStorage.setItem('spinoza-author:by', by.trim());
  const d = await api('POST', '/api/review', { pid: S.pid, action, by, note: ($('#rvNote') || {}).value || '', confirm: action === 'check' ? !!($('#rvConfirm') || {}).checked : undefined, hash: S.base });
  if (!d.ok) { msg(d.error, 'bad'); return; }
  S.base = d.hash; S.saved = d.text; setText(d.text);
  msg(action === 'check' ? `人が確認済みにしました（${d.review.human.by}・${d.review.human.at}）` : '確認を取り消しました（確認待ちに戻りました）', 'ok');
  loadList();
}

// ---------------------------------------------------------------- 保存
async function save(resetReview = false) {
  if (!S.pid) return;
  const d = await api('POST', '/api/save', { pid: S.pid, text: $('#src').value, base: S.base, resetReview });
  if (d.needReset) {
    msg(d.error, 'warn');
    const b = document.createElement('button'); b.className = 'btn'; b.textContent = '確認を外して保存する'; b.id = 'resetSave';
    b.onclick = () => save(true); $('#msg').append(' ', b);
    return;
  }
  if (!d.ok) { msg(d.error || '保存できませんでした', 'bad'); if (d.errors) { S.errors = d.errors; renderErrors(); } return; }
  S.base = d.hash; S.saved = d.text; S.draftOnly = false;
  localStorage.removeItem(LS(S.pid));
  $('#curPid').textContent = S.pid;
  setText(d.text);
  msg(d.unchanged ? '変更はありません' : d.created ? '保存しました（はじめての公開。確認待ち）' : `保存しました（版 ${d.version}）`, 'ok');
  loadList();
}
async function saveDraft() {
  if (!S.pid) return;
  const d = await api('POST', '/api/draft', { pid: S.pid, text: $('#src').value });
  msg(d.ok ? '下書きとして private/drafts/explanations/ に置きました（公開されません）' : d.error, d.ok ? 'ok' : 'bad');
  loadList();
}

// ---------------------------------------------------------------- ブロックの選択・挿入・移動
function blockLine(i) {   // 整形した JSON での i 番目のブロックの位置（"  {" の行）
  const re = /\n  \{/g; let m, k = -1;
  while ((m = re.exec(S.text))) { k++; if (k === i) return m.index + 1; }
  return -1;
}
function selectBlock(i, moveCursor = true) {
  S.sel = i;
  document.querySelectorAll('#outline li').forEach((li, k) => li.classList.toggle('sel', k === i));
  document.querySelectorAll('#preview .au-hl').forEach(e => e.classList.remove('au-hl'));
  if (i < 0 || !S.ex || !S.ex.blocks[i]) return;
  const el = document.getElementById(`ex-${S.pid}-${S.ex.blocks[i].id}`) || document.querySelector(`#preview [data-graph="${CSS.escape(S.ex.blocks[i].id)}"]`);
  if (el) { el.classList.add('au-hl'); if (moveCursor) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  if (moveCursor) {
    const pos = blockLine(i), ta = $('#src');
    if (pos >= 0) { ta.focus(); ta.setSelectionRange(pos, pos); const lh = parseFloat(getComputedStyle(ta).lineHeight) || 18; ta.scrollTop = Math.max(0, (S.text.slice(0, pos).split('\n').length - 3) * lh); }
  }
}
function cursorBlock() {
  const pos = $('#src').selectionStart, before = S.text.slice(0, pos);
  return (before.match(/\n  \{/g) || []).length - 1;
}
function change(ex, sel) { setText(fmt(ex)); selectBlock(sel); }
function insertTemplate() {
  if (!S.ex || !Array.isArray(S.ex.blocks)) { msg('JSON を直してから入れてください', 'bad'); return; }
  const [group, key] = $('#tplSel').value.split(':');
  const make = group === 'b' ? BLOCKS[key] : group === 'f' ? FIGURES[key].make : GRAPHS[key].make;
  const at = S.sel >= 0 ? S.sel : S.ex.blocks.length - 1;
  const r = insertBlock(S.ex, make(), at);
  change(r.ex, at + 1);
  msg(`「${r.id}」を入れました。【要記入】を書き、数値を問題に合わせてください`, 'ok');
}

// ---------------------------------------------------------------- 始める
async function start() {
  const c = await api('GET', '/api/context');
  S.ctx = { schema: c.schema, diagramIds: new Set(c.diagramIds), models: c.models };
  $('#tplSel').innerHTML = `<optgroup label="ブロック">${Object.keys(BLOCKS).map(k => `<option value="b:${k}">${k}</option>`).join('')}</optgroup>
    <optgroup label="図（見本）">${Object.entries(FIGURES).map(([k, v]) => `<option value="f:${k}">${esc(v.name)}</option>`).join('')}</optgroup>
    <optgroup label="グラフ（見本）">${Object.entries(GRAPHS).map(([k, v]) => `<option value="g:${k}">${esc(v.name)}</option>`).join('')}</optgroup>`;
  $('#src').addEventListener('input', scheduleUpdate);
  $('#src').addEventListener('click', () => { const i = cursorBlock(); if (i !== S.sel) selectBlock(i, false); renderOutline(); });
  $('#filter').addEventListener('input', loadList);
  $('#items').addEventListener('click', (e) => { const b = e.target.closest('[data-pid]'); if (b) open(b.dataset.pid); });
  $('#outline').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t || !S.ex) return;
    const i = +t.dataset.i;
    if (t.dataset.mv) change(moveBlock(S.ex, i, +t.dataset.mv), Math.max(0, Math.min(S.ex.blocks.length - 1, i + +t.dataset.mv)));
    else if ('rm' in t.dataset) change(removeBlock(S.ex, i), Math.min(i, S.ex.blocks.length - 2));
    else selectBlock(i);
  });
  $('#errors').addEventListener('click', (e) => { const b = e.target.closest('[data-b]'); if (b && +b.dataset.b >= 0) selectBlock(+b.dataset.b); });
  $('#tplBtn').onclick = insertTemplate;
  $('#fmtBtn').onclick = () => { if (S.ex) setText(fmt(S.ex)); };
  $('#saveBtn').onclick = () => save(false);
  $('#draftBtn').onclick = saveDraft;
  $('#review').addEventListener('click', (e) => { if (e.target.id === 'checkBtn') review('check'); if (e.target.id === 'revokeBtn') review('revoke'); });
  $('#newBtn').onclick = async () => {
    const pid = $('#newPid').value.trim(), author = $('#newAuthor').value.trim();
    const d = await api('POST', '/api/new', { pid, author });
    if (!d.ok) { msg(d.error, 'bad'); return; }
    await open(pid);
    msg('骨組みを下書きに置きました。【要記入】をすべて書き、検査の誤りを 0 にすると保存（公開）できます', 'ok');
  };
  document.querySelectorAll('input[name=pw]').forEach(r => r.addEventListener('change', () => { $('#previewFrame').style.maxWidth = r.value + 'px'; renderPreview(); }));
  $('#dark').addEventListener('change', (e) => { document.documentElement.dataset.theme = e.target.checked ? 'dark' : 'light'; });
  document.documentElement.dataset.theme = 'light';
  await loadList();
  const h = location.hash.slice(1);
  if (/^[A-Z]{2}-\d{2}-\d{3}$/.test(h)) open(h);
}
start();
