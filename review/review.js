// SPINOZA 確認ワークベンチ（docs/SPINOZA_REVIEW_WORKFLOW.md）
// - データ：review/data.json（tools/make_review_data.py が作る。人の記録は content/ から読んだもの）
// - この画面の判定は localStorage に置き、CSV で書き出す。tools/import_reviews.py で取り込むまでデータには入らない
// - 確認者が空・AI の名前のときは判定を記録しない（人の確認を AI の確認で置き換えない）
const KEY = 'spinoza.review.v1';
const THEME_KEY = 'spinoza.review.theme';
const PAGE = 40;
const AI_NAMES = ['ai', 'claude', 'auto', 'gpt', 'chatgpt', 'gemini', 'llm', 'bot', 'assistant'];   // tools/techreview.py と同じ
export const isAI = (name) => {
  const n = String(name || '').trim().toLowerCase();
  return !n || AI_NAMES.some(a => n === a || n.startsWith(a + ' ') || n.startsWith(a + '（') || n.startsWith(a + '('));
};
const RESULT = { ok: '問題なし', ng: '要修正', hold: '判断保留' };
const DECISION = { appropriate: '適切', inappropriate: '不適切', secondary: '主解法ではなく補助解法', hold: '判断保留' };
const DECISION_SHORT = { appropriate: '適切', inappropriate: '不適切', secondary: '補助解法', hold: '保留' };
const STATE = { none: '未確認', ok: '確認済み', stale: '要再確認（内容が変わった）', ng: '要修正', hold: '判断保留', ai: '無効（AI の名前）' };
const STATUS = { draft: '下書き', 'auto-checked': '自動チェックのみ', 'physics-reviewed': '物理・数学を人が確認', 'pedagogy-reviewed': '6 観点すべて人が確認', published: '公開' };
const LINKTYPE = { main: '主な解法', secondary: '補助の解法', none: '今は結びついていない' };
const EVIDENCE = { text: '問題文に語がある', theme: 'テーマに語がある', 'tag-only': 'タグにだけ当たる' };
const FLAG = { 'tag-only': 'タグだけ', ambiguous: '主の候補が決まらない', 'weak-word': '一般的な語 1 つだけ' };
const AIV = { main: '主な解法', secondary: '補助', wrong: '不適切', unclear: '決められない' };
const FIELD_LABEL = {
  summary: '要約', essence: '本質', meaning: '物理的な意味', when: '使う場面', conditions: '適用条件', notFor: '使えない場合', cue: '見分けの手がかり',
  caution: '注意', steps: '手順', formulas: '式', errors: 'よくある誤り', byField: '分野ごとの使い方', compare: '使い分け',
  alt: '別解', rel: '関連', pre: '前提', rec: '次に学ぶ', see: '参照', name: '名前', group: 'グループ', kind: '種類', category: '分類', level: '段階',
};

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

let D = null;
let S = load();
const view = { tab: 'cards', card: null, links: { subj: '', card: '', state: 'todo', q: '', page: 0 }, sugg: { subj: '', flag: '', state: 'todo', q: '', page: 0 } };

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.cards && s.links) return s;
  } catch (e) { /* 読めないときは空から */ }
  return { reviewer: '', cards: {}, links: {} };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 保存できない環境：CSV で書き出す */ }
  renderPending();
}

// ---------- 判定の記録（確認者が人の名前のときだけ） ----------
function reviewer() {
  const n = $('#reviewer').value.trim();
  if (isAI(n)) {
    $('#who-msg').textContent = n ? 'AI の名前では記録できません（人の確認だけを記録します）' : '確認者の名前を入れてください';
    $('#reviewer').focus();
    return null;
  }
  $('#who-msg').textContent = '';
  return n;
}
function setCard(id, aspect, result) {
  const by = reviewer();
  if (!by) return false;
  const c = D.cards.find(x => x.id === id);
  S.cards[id] = S.cards[id] || {};
  const cur = S.cards[id][aspect];
  if (cur && cur.result === result) delete S.cards[id][aspect];   // 同じボタンをもう一度押すと取り消し
  else S.cards[id][aspect] = { result, by, at: today(), digest: c.digest[aspect], note: cur?.note || '' };
  save();
  return true;
}
function setLink(p, t, decision, source, digest) {
  const by = reviewer();
  if (!by) return false;
  const k = `${p}|${t}`;
  const cur = S.links[k];
  if (cur && cur.decision === decision) delete S.links[k];
  else S.links[k] = { decision, by, at: today(), digest, source, note: cur?.note || '' };
  save();
  return true;
}
function setNote(obj, v) { if (obj) { obj.note = v; save(); } }

// ---------- CSV ----------
export const CSV_HEAD = ['kind', 'card_id', 'aspect', 'result', 'problem_id', 'technique_id', 'decision', 'source', 'reviewer', 'date', 'note', 'digest'];
const cell = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCSV(st) {
  const rows = [CSV_HEAD];
  for (const [id, as] of Object.entries(st.cards)) {
    for (const [a, r] of Object.entries(as)) rows.push(['card', id, a, r.result, '', '', '', '', r.by, r.at, r.note || '', r.digest]);
  }
  for (const [k, r] of Object.entries(st.links)) {
    const [p, t] = k.split('|');
    rows.push(['link', '', '', '', p, t, r.decision, r.source, r.by, r.at, r.note || '', r.digest]);
  }
  return '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter(r => r.some(x => x !== '')).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
// 読み込んだ CSV をこの端末の判定に戻す（別の端末の続き）。AI の名前・指紋の合わない行は入れない
export function mergeRows(st, rows, data) {
  let added = 0; const skipped = [];
  for (const r of rows) {
    if (isAI(r.reviewer)) { skipped.push(`${r.card_id || r.problem_id}：確認者が人の名前でない`); continue; }
    if (r.kind === 'card') {
      const c = data.cards.find(x => x.id === r.card_id);
      if (!c || !RESULT[r.result] || !c.digest[r.aspect]) { skipped.push(`${r.card_id}：カード・観点・結果が不明`); continue; }
      if (c.digest[r.aspect] !== r.digest) { skipped.push(`${r.card_id}（${r.aspect}）：確認したあとに内容が変わった`); continue; }
      (st.cards[r.card_id] = st.cards[r.card_id] || {})[r.aspect] = { result: r.result, by: r.reviewer, at: r.date, digest: r.digest, note: r.note || '' };
      added++;
    } else if (r.kind === 'link') {
      if (!DECISION[r.decision]) { skipped.push(`${r.problem_id}：判定が不明`); continue; }
      st.links[`${r.problem_id}|${r.technique_id}`] = { decision: r.decision, by: r.reviewer, at: r.date, digest: r.digest, source: r.source || 'link', note: r.note || '' };
      added++;
    }
  }
  return { added, skipped };
}

// ---------- 表示 ----------
function math(el) {
  if (!window.renderMathInElement) { setTimeout(() => math(el), 80); return; }
  window.renderMathInElement(el, {
    delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }],
    throwOnError: false,
  });
}
// 問題文の全文：../data/b/ の塊を、画面に出す分だけ読む（js/catalog.js の bodyFile と同じ規則）。読めなければ冒頭（プレーンテキスト）のまま
const chunkCache = new Map();
function chunkURL(pid) {
  const B = D.bodies;
  const m = /^(.+)-(\d+)$/.exec(pid);
  if (!B || !m) return null;
  const key = `${m[1]}-${Math.floor(+m[2] / B.size)}`;
  const h = B.chunks[key];
  return h ? `../data/${B.dir}/${key}.json?h=${h}` : null;
}
function loadStatements(root) {
  $$('.stmt[data-pid]', root).forEach(el => {
    const u = chunkURL(el.dataset.pid);
    if (!u) return;
    if (!chunkCache.has(u)) chunkCache.set(u, fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null));
    chunkCache.get(u).then(d => {
      const b = d && d[el.dataset.pid];
      if (!b || !b.q || !el.isConnected) return;
      el.innerHTML = b.q;   // 本文は build_app_data.py が作った HTML（アプリと同じ表示）
      el.classList.add('full');
      math(el);
    });
  });
}
const chip = (cls, text) => `<span class="chip ${cls}">${esc(text)}</span>`;
const cardName = (id) => D.cards.find(c => c.id === id)?.name || id;
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

function renderPending() {
  const n = Object.values(S.cards).reduce((a, x) => a + Object.keys(x).length, 0) + Object.keys(S.links).length;
  $('#pending').textContent = n ? `この端末の未取り込みの判定 ${n} 件` : '未取り込みの判定はありません';
}

function contentHTML(c) {
  const t = c.content;
  const list = (xs) => `<ul>${xs.map(x => `<li>${rich(x)}</li>`).join('')}</ul>`;
  const rows = [];
  const add = (k, html) => { if (html) rows.push(`<dt>${FIELD_LABEL[k] || k}</dt><dd>${html}</dd>`); };
  add('summary', rich(t.summary)); add('essence', rich(t.essence)); add('meaning', rich(t.meaning)); add('when', rich(t.when));
  add('conditions', t.conditions?.length ? list(t.conditions) : '');
  add('notFor', t.notFor?.length ? list(t.notFor) : '');
  add('cue', rich(t.cue)); add('caution', rich(t.caution));
  add('steps', t.steps?.length ? `<ol>${t.steps.map(x => `<li>${rich(x)}</li>`).join('')}</ol>` : '');
  add('formulas', (t.formulas || []).map(f => `<div>$$${f.tex}$$<div class="count">${rich(f.means)}</div></div>`).join(''));
  add('errors', (t.errors || []).length ? `<ul>${t.errors.map(e => `<li>${rich(e.wrong)}<br><span class="count">なぜ：${rich(e.why)}／直し方：${rich(e.fix)}</span></li>`).join('')}</ul>` : '');
  add('byField', Object.entries(t.byField || {}).map(([f, v]) => `<div><b>${esc(f)}</b>：${rich(v.how)}</div>`).join(''));
  add('compare', (t.compare || []).map(x => `<div><b>${esc(cardName(x.id))}</b>：${rich(x.how)}</div>`).join(''));
  for (const k of ['alt', 'rel', 'pre', 'rec', 'see']) add(k, (t[k] || []).map(cardName).map(esc).join('、'));
  return `<dl>${rows.join('')}</dl>`;
}

function renderCards() {
  const m = $('#main');
  if (!view.card) view.card = D.cards[0].id;
  const c = D.cards.find(x => x.id === view.card);
  const loc = S.cards[c.id] || {};
  const aspects = Object.entries(D.aspects).map(([a, info]) => {
    const s = c.aspects[a];
    const l = loc[a];
    const rec = s.by ? `記録：${esc(s.by)}・${esc(s.at)}` : '記録なし';
    const changed = s.changed?.length ? `<div class="rec">確認後に変わった項目：${s.changed.map(k => esc(FIELD_LABEL[k] || k)).join('、')}</div>` : '';
    return `<div class="aspect" data-a="${a}">
      <div class="hd"><strong>${esc(info.name)}</strong>${chip(s.state, STATE[s.state])}${l ? chip('local', `この端末：${RESULT[l.result]}（未取り込み）`) : ''}</div>
      <div class="rec">${rec}${s.note ? `・メモ：${esc(s.note)}` : ''}　対象：${info.fields === 'all' ? '内容のすべての項目' : info.fields.map(k => esc(FIELD_LABEL[k] || k)).join('、')}</div>${changed}
      <div class="choices">${Object.entries(RESULT).map(([r, v]) => `<button data-r="${r}" class="${l?.result === r ? 'on' : ''}">${v}</button>`).join('')}
        <input placeholder="メモ（要修正の理由など）" value="${esc(l?.note || '')}" aria-label="${esc(info.name)}のメモ"></div>
    </div>`;
  }).join('');
  const filt = view.cardFilter || '';
  const shown = D.cards.filter(x => !filt || (filt === 'stale' ? Object.values(x.aspects).some(a => a.state === 'stale') : filt === 'full' ? Object.values(x.aspects).every(a => a.state === 'ok') : Object.values(x.aspects).some(a => a.state !== 'ok')));
  m.innerHTML = `
    <p class="note">6 観点すべてが「確認済み」になって初めてカード全体の確認が済む。内容が変わった観点は「要再確認」になり、確認は無効になる。</p>
    <div class="filters"><select id="cfilt" aria-label="絞り込み">
      <option value="">すべて（${D.cards.length}）</option><option value="todo">未確認の観点がある</option><option value="stale">要再確認がある</option><option value="full">6 観点すべて確認済み</option>
    </select><span class="count">${shown.length} 枚</span></div>
    <div class="split">
      <div class="list" role="listbox" aria-label="解法カード">${shown.map(x => {
        const ok = Object.values(x.aspects).filter(a => a.state === 'ok').length;
        const st = Object.values(x.aspects).some(a => a.state === 'stale');
        const lc = Object.keys(S.cards[x.id] || {}).length;
        return `<button data-id="${x.id}" class="${x.id === c.id ? 'on' : ''}"><div class="nm">${esc(x.name)}</div>
          <div class="meta">${esc(x.id)}・人の確認 ${ok}/6${st ? '・要再確認あり' : ''}${lc ? `・この端末 ${lc}` : ''}</div></button>`;
      }).join('')}</div>
      <section class="panel" aria-label="カードの内容">
        <h2>${esc(c.name)} <span class="count">${esc(c.id)}</span></h2>
        <div class="choices" style="margin:0 0 .6rem">${chip(c.status === 'pedagogy-reviewed' || c.status === 'published' ? 'ok' : c.status === 'physics-reviewed' ? 'secondary' : 'none', STATUS[c.status] || c.status)}
          <span class="count">最終確認 ${esc(c.lastReviewed || 'なし')}・主な解法 ${c.main} 問・補助 ${c.secondary} 問・分野 ${esc(c.fields.join(' '))}</span></div>
        <div class="count">主な解法の例：${c.examples.map(esc).join('、') || 'なし'}</div>
        <h3>人による確認（6 観点）</h3>
        <div class="aspects">${aspects}</div>
        <h3>内容</h3>
        <div class="content">${contentHTML(c)}</div>
      </section>
    </div>`;
  $('#cfilt').value = filt;
  $('#cfilt').onchange = (e) => { view.cardFilter = e.target.value; renderCards(); };
  $$('.list button', m).forEach(b => b.onclick = () => { view.card = b.dataset.id; renderCards(); });
  $$('.aspect', m).forEach(el => {
    const a = el.dataset.a;
    $$('button', el).forEach(b => b.onclick = () => { if (setCard(c.id, a, b.dataset.r)) renderCards(); });
    $('input', el).onchange = (e) => setNote((S.cards[c.id] || {})[a], e.target.value);
  });
  math($('.content', m));
}

function decisionButtons(cur, extra = '') {
  return `<div class="choices">${Object.entries(DECISION).map(([d, v]) => `<button data-d="${d}" class="${cur?.decision === d ? 'on' : ''}">${v}</button>`).join('')}
    <input placeholder="メモ" value="${esc(cur?.note || '')}" aria-label="メモ" ${extra}></div>`;
}
function stateOf(p, t, human) {
  if (S.links[`${p}|${t}`]) return 'local';
  if (human && human.decision !== 'hold') return 'done';
  if (human) return 'hold';
  return 'todo';
}
function pager(total, st, rerender) {
  const pages = Math.max(1, Math.ceil(total / PAGE));
  st.page = Math.min(st.page, pages - 1);
  return { html: `<div class="pager"><button data-pg="-1" ${st.page ? '' : 'disabled'}>前へ</button><span class="count">${st.page + 1} / ${pages}（${total} 件）</span><button data-pg="1" ${st.page < pages - 1 ? '' : 'disabled'}>次へ</button></div>`,
    bind: (m) => $$('[data-pg]', m).forEach(b => b.onclick = () => { st.page += +b.dataset.pg; rerender(); window.scrollTo(0, 0); }) };
}
const subjects = (xs) => [...new Set(xs.map(x => x.p.split('-')[0]))].sort();
const STATE_OPTS = { todo: '未確認', local: 'この端末で判定（未取り込み）', hold: '保留（記録済み）', done: '判定済み（記録済み）', '': 'すべて' };

function renderLinks() {
  const m = $('#main'); const st = view.links;
  const q = st.q.trim();
  const xs = D.links.filter(l => (!st.subj || l.p.startsWith(st.subj + '-')) && (!st.card || l.t === st.card) && (!st.state || stateOf(l.p, l.t, l.human) === st.state)
    && (!q || (l.p + l.th + l.s + l.tags).includes(q)));
  const pg = pager(xs.length, st, renderLinks);
  m.innerHTML = `
    <p class="note">分野をまたぐ結びつきのうち、AI が「妥当」とした ${D.links.length} 件。<b>AI の判定は人の確認ではない</b>。問題文を読み、主な解法として適切か・補助にとどまるか・不適切かを選ぶ。</p>
    <div class="filters">
      <select id="lsubj" aria-label="科目"><option value="">科目：すべて</option>${subjects(D.links).map(s => `<option>${s}</option>`).join('')}</select>
      <select id="lcard" aria-label="解法カード"><option value="">カード：すべて</option>${[...new Set(D.links.map(l => l.t))].sort().map(t => `<option value="${t}">${esc(cardName(t))}</option>`).join('')}</select>
      <select id="lstate" aria-label="状態">${Object.entries(STATE_OPTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <input id="lq" placeholder="問題 ID・テーマ・本文で探す" value="${esc(st.q)}">
    </div>
    ${pg.html}
    <div class="items">${xs.slice(st.page * PAGE, (st.page + 1) * PAGE).map(l => {
      const cur = S.links[`${l.p}|${l.t}`];
      return `<article class="item" data-p="${l.p}" data-t="${l.t}" data-g="${l.digest}">
        <div class="hd"><span class="pid">${esc(l.p)}</span><span class="theme-t">${esc(l.th)}</span><span class="count">${esc(l.f)} ${esc(l.fn)}</span></div>
        <div class="stmt" data-pid="${l.p}">${esc(l.s)}…</div>
        <div class="why"><b>解法カード</b>${esc(cardName(l.t))}（${esc(l.t)}）・${esc(LINKTYPE[l.type])}</div>
        <div class="why"><b>使ったタグ</b>${esc(l.tags || 'なし')}</div>
        <div class="why"><b>AI の理由</b>${chip('ai', 'AI')} ${esc(l.ai)}</div>
        <div class="why"><b>人の記録</b>${l.human ? chip(l.human.decision, `${DECISION_SHORT[l.human.decision]}（${l.human.by}・${l.human.at}）`) : chip('unreviewed', '未確認')}${cur ? ' ' + chip('local', `この端末：${DECISION_SHORT[cur.decision]}`) : ''}</div>
        ${decisionButtons(cur)}
      </article>`;
    }).join('') || '<p class="count">該当なし</p>'}</div>
    ${pg.html}`;
  $('#lsubj').value = st.subj; $('#lcard').value = st.card; $('#lstate').value = st.state;
  $('#lsubj').onchange = (e) => { st.subj = e.target.value; st.page = 0; renderLinks(); };
  $('#lcard').onchange = (e) => { st.card = e.target.value; st.page = 0; renderLinks(); };
  $('#lstate').onchange = (e) => { st.state = e.target.value; st.page = 0; renderLinks(); };
  $('#lq').onchange = (e) => { st.q = e.target.value; st.page = 0; renderLinks(); };
  pg.bind(m);
  bindItems(m, 'link', renderLinks);
  loadStatements(m);
}
function bindItems(m, source, rerender) {
  $$('[data-p]', m).forEach(el => {
    const { p, t, g } = el.dataset;
    $$('button[data-d]', el).forEach(b => b.onclick = () => { if (setLink(p, t, b.dataset.d, source, g)) rerender(); });
    $('input', el).onchange = (e) => setNote(S.links[`${p}|${t}`], e.target.value);
  });
}

function renderSuggestions() {
  const m = $('#main'); const st = view.sugg;
  const q = st.q.trim();
  const xs = D.suggestions.filter(s => (!st.subj || s.p.startsWith(st.subj + '-')) && (!st.flag || (st.flag === 'none' ? !s.flags.length : s.flags.includes(st.flag)))
    && (!st.state || s.cands.some(c => stateOf(s.p, c.t, c.human) === st.state)) && (!q || (s.p + s.th + s.s).includes(q)));
  const pg = pager(xs.length, st, renderSuggestions);
  m.innerHTML = `
    <p class="note">主な解法の無い ${D.suggestions.length} 問への提案（カードの名前・タグの語が問題文・テーマ・タグに出てくるか）。<b>提案は自動では適用しない</b>。適切・補助と判定して取り込んだものだけが結びつく。</p>
    <div class="filters">
      <select id="ssubj" aria-label="科目"><option value="">科目：すべて</option>${subjects(D.suggestions).map(s => `<option>${s}</option>`).join('')}</select>
      <select id="sflag" aria-label="印"><option value="">印：すべて</option>${Object.entries(FLAG).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}<option value="none">印なし</option></select>
      <select id="sstate" aria-label="状態">${Object.entries(STATE_OPTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <input id="sq" placeholder="問題 ID・テーマ・本文で探す" value="${esc(st.q)}">
    </div>
    ${pg.html}
    <div class="items">${xs.slice(st.page * PAGE, (st.page + 1) * PAGE).map(s => `
      <article class="item">
        <div class="hd"><span class="pid">${esc(s.p)}</span><span class="theme-t">${esc(s.th)}</span><span class="count">${esc(s.f)} ${esc(s.fn)}</span>${s.flags.map(f => chip('hold', FLAG[f])).join(' ')}</div>
        <div class="stmt" data-pid="${s.p}">${esc(s.s)}…</div>
        ${s.cands.map((c, i) => {
          const cur = S.links[`${s.p}|${c.t}`];
          return `<div class="cand" data-p="${s.p}" data-t="${c.t}" data-g="${c.digest}">
            <div class="why"><b>${i ? '補助の候補' : '主の候補'}</b>${esc(cardName(c.t))}（${esc(c.t)}）・${esc(EVIDENCE[c.ev])}：${esc(c.w.join('・'))}</div>
            ${c.ai ? `<div class="why"><b>AI の標本判定</b>${chip('ai', 'AI')} ${esc(AIV[c.ai])}：${esc(c.aiWhy)}</div>` : ''}
            <div class="why"><b>人の記録</b>${c.human ? chip(c.human.decision, `${DECISION_SHORT[c.human.decision]}（${c.human.by}・${c.human.at}）`) : chip('unreviewed', '未確認')}${cur ? ' ' + chip('local', `この端末：${DECISION_SHORT[cur.decision]}`) : ''}</div>
            ${decisionButtons(cur)}
          </div>`;
        }).join('')}
      </article>`).join('') || '<p class="count">該当なし</p>'}</div>
    ${pg.html}`;
  $('#ssubj').value = st.subj; $('#sflag').value = st.flag; $('#sstate').value = st.state;
  $('#ssubj').onchange = (e) => { st.subj = e.target.value; st.page = 0; renderSuggestions(); };
  $('#sflag').onchange = (e) => { st.flag = e.target.value; st.page = 0; renderSuggestions(); };
  $('#sstate').onchange = (e) => { st.state = e.target.value; st.page = 0; renderSuggestions(); };
  $('#sq').onchange = (e) => { st.q = e.target.value; st.page = 0; renderSuggestions(); };
  pg.bind(m);
  bindItems(m, 'suggestion', renderSuggestions);
  loadStatements(m);
}

function renderProgress() {
  const P = D.progress; const H = P.human;
  const stat = (k, v, tot) => `<div class="stat"><span>${k}</span><b>${v}${tot != null ? ` / ${tot}` : ''}</b></div>`;
  const aspectRows = Object.entries(D.aspects).map(([a, info]) => {
    const c = H.cards.aspects[a] || {};
    return `<tr><td>${esc(info.name)}</td><td class="n">${c.ok || 0}</td><td class="n">${c.stale || 0}</td><td class="n">${(c.ng || 0) + (c.hold || 0)}</td><td class="n">${c.none || 0}</td></tr>`;
  }).join('');
  const subj = Object.entries(H.links.bySubject).map(([s, v]) => `<tr><td>${s}</td><td class="n">${v.reviewed}</td><td class="n">${v.total}</td><td style="width:40%"><div class="bar"><i style="width:${v.total ? 100 * v.reviewed / v.total : 0}%"></i></div></td></tr>`).join('');
  const lc = Object.values(S.cards).reduce((a, x) => a + Object.keys(x).length, 0);
  const ll = Object.values(S.links).filter(x => x.source === 'link').length;
  const ls = Object.values(S.links).filter(x => x.source === 'suggestion').length;
  $('#main').innerHTML = `
    <p class="note">「人の確認（記録済み）」は content/ に取り込まれた人の記録だけを数える。この端末の判定と AI の判定は別に示し、混ぜない。</p>
    <div class="grid2">
      <section class="box wide"><h2>解法カード ${chip('ok', '人の確認・記録済み')}</h2>
        ${stat('6 観点すべて確認済み', H.cards.allAspectsOk, H.cards.total)}${stat('未確認の観点がある', H.cards.notConfirmed)}${stat('要再確認（内容が変わった）', H.cards.needReReview)}
        ${Object.entries(H.cards.status).map(([k, v]) => stat(STATUS[k] || k, v)).join('')}
        <table class="t" style="margin-top:.6rem"><thead><tr><th>観点</th><th>確認済み</th><th>要再確認</th><th>要修正・保留</th><th>未確認</th></tr></thead><tbody>${aspectRows}</tbody></table>
      </section>
      <section class="box"><h2>関連付け ${chip('ok', '人の確認・記録済み')}</h2>
        ${stat('確認済み（保留を除く）', H.links.reviewed, H.links.total)}${stat('未確認', H.links.unreviewed)}${stat('適切', H.links.appropriate)}${stat('補助解法', H.links.secondary)}${stat('不適切', H.links.inappropriate)}${stat('保留', H.links.hold)}
        ${stat('提案への判定（問題 ' + H.suggestions.problems + '）', H.suggestions.judged)}
      </section>
      <section class="box"><h2>この端末 ${chip('local', '未取り込み')}</h2>
        ${stat('カードの観点', lc)}${stat('関連付けの判定', ll)}${stat('提案への判定', ls)}
        <p class="count">CSV を書き出し、python3 tools/import_reviews.py で取り込むと「記録済み」に入る。</p>
      </section>
      <section class="box aibox"><h2>AI の判定 ${chip('ai', 'AI・人の確認ではない')}</h2>
        ${stat('AI が妥当とした分野外の結びつき（人の確認待ち）', P.ai.links.aiAppropriateAwaitingHuman)}
        ${Object.entries(P.ai.suggestionSample).map(([k, v]) => stat('提案の標本：' + (AIV[k] || k), v)).join('')}
      </section>
    </div>
    <section class="box" style="margin-top:12px"><h2>科目ごとの関連付けの確認率（人の記録）</h2>
      <table class="t"><thead><tr><th>科目</th><th>確認済み</th><th>件数</th><th></th></tr></thead><tbody>${subj}</tbody></table>
    </section>`;
}

function show(tab) {
  view.tab = tab;
  $$('.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  ({ cards: renderCards, links: renderLinks, suggestions: renderSuggestions, progress: renderProgress })[tab]();
  try { history.replaceState(null, '', '#' + tab); } catch (e) { /* なくてよい */ }
}

function applyTheme(t) {
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  $$('.theme button').forEach(b => b.classList.toggle('on', b.dataset.t === (t || 'auto')));
}

async function init() {
  let theme = 'auto';
  try { theme = localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) { /* 既定 */ }
  applyTheme(theme);
  $$('.theme button').forEach(b => b.onclick = () => { applyTheme(b.dataset.t); try { localStorage.setItem(THEME_KEY, b.dataset.t); } catch (e) { /* 既定 */ } });
  $('#reviewer').value = S.reviewer || '';
  $('#reviewer').onchange = (e) => { S.reviewer = e.target.value.trim(); save(); reviewer(); };
  $('#export').onclick = () => {
    const blob = new Blob([toCSV(S)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `spinoza-review-${today()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#import').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const r = mergeRows(S, parseCSV(await f.text()), D);
    save();
    $('#pending').textContent = `読み込み ${r.added} 件` + (r.skipped.length ? `・入れなかった行 ${r.skipped.length} 件（${r.skipped.slice(0, 3).join('／')}）` : '');
    e.target.value = '';
    show(view.tab);
  };
  $$('.tabs button').forEach(b => b.onclick = () => show(b.dataset.tab));
  try {
    D = await (await fetch('data.json', { cache: 'no-cache' })).json();
  } catch (e) {
    $('#main').innerHTML = '<p class="msg">review/data.json を読めませんでした（python3 tools/make_review_data.py）</p>';
    return;
  }
  renderPending();
  const h = location.hash.slice(1);
  show(['cards', 'links', 'suggestions', 'progress'].includes(h) ? h : 'cards');
}
if (typeof document !== 'undefined') init();
