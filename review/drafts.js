// SPINOZA 解説の下書きの確認（docs/SPINOZA_REVIEW_WORKFLOW.md §8）
// - データ：review/drafts.json（tools/make_draft_review_data.py が drafts/solutions/ と content/problems/ から作る）
// - 下書きも判定もすべて AI のもの。この画面で人が決めた判断は localStorage に置き、CSV で書き出す
// - 確認者が空・AI の名前のときは判断を記録しない（人の判断を AI の判断で置き換えない）
// - 判断には下書きの指紋（digest）を付ける。下書きが変わると前の判断は無効になる
// - kind "draft"：解説の下書き（元の問題は content/ にある）。kind "newproblem"：AI が作った新しい問題（new/*.json。まだアプリに入っていない）
const KEY = 'spinoza.review.drafts.v1';
const THEME_KEY = 'spinoza.review.theme';   // 確認ワークベンチ（review.js）と同じ表示の設定
export const AI_NAMES = ['ai', 'claude', 'auto', 'gpt', 'chatgpt', 'gemini', 'llm', 'bot', 'assistant'];   // tools/techreview.py・review/review.js と同じ
export const isAI = (name) => {
  const n = String(name || '').trim().toLowerCase();
  return !n || AI_NAMES.some(a => n === a || n.startsWith(a + ' ') || n.startsWith(a + '（') || n.startsWith(a + '('));
};
export const DECISION = { adopt: '採用', fix: '直してから採用', reject: '採用しない', hold: '保留' };
const VERDICT = { adopt: '採用してよい', fix: '直してから採用', reject: '採らない', ok: '問題なし' };
export const KINDS = ['draft', 'newproblem'];
const isNew = (it) => it.kind === 'newproblem';
const KIND = {
  gap: '行間', unclear_physics: '物理の説明が不明確', premise_mismatch: '前提の食い違い', unstated_assumption: '書かれていない仮定',
  conclusion_only: '結論だけ', unjustified_approx: '根拠のない近似', missing_check: '確かめの欠け', answer_leak: '答え漏れ',
  error: '誤り', editorial_note_in_idea: '着想に編集メモ', ambiguity: 'あいまい', wrong_value: '値の誤り', imprecise: '不正確',
  internal_note: '作成メモ', rounding: '丸め', statement: '問題文',
};
const FILTER = { all: 'すべて', draft: '解説の下書き', newproblem: '新しい問題（AI 作成）', answer: '答え・問題文に問題あり', aifix: 'AI の判定が「直してから」', undecided: '未判断' };

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

let D = null;
let S = load();
const view = { filter: 'all', id: null };

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.items) return s;
  } catch (e) { /* 読めないときは空から */ }
  return { reviewer: '', items: {} };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 保存できない環境：CSV で書き出す */ }
  renderPending();
}

// ---------- 判断の記録（確認者が人の名前のときだけ） ----------
function reviewer() {
  const n = $('#reviewer').value.trim();
  if (isAI(n)) {
    $('#who-msg').textContent = n ? 'AI の名前では記録できません（人の判断だけを記録します）' : '確認者の名前を入れてください';
    $('#reviewer').focus();
    return null;
  }
  $('#who-msg').textContent = '';
  return n;
}
// この端末の判断。下書きが変わっていたら stale
function stateOf(it) {
  const r = S.items[it.id];
  if (!r || !Object.hasOwn(DECISION, r.decision)) return 'none';
  return r.digest === it.digest ? 'decided' : 'stale';
}
function setDecision(it, decision) {
  const by = reviewer();
  if (!by) return false;
  const cur = S.items[it.id];
  if (cur && cur.decision === decision && cur.digest === it.digest) delete S.items[it.id];   // 同じボタンをもう一度押すと取り消し
  else S.items[it.id] = { kind: it.kind || 'draft', decision, by, at: today(), digest: it.digest, group: it.group, note: $('#dnote')?.value ?? cur?.note ?? '' };   // 判断より先に書いたメモも残す（クリックでメモ欄の change より先に記録が無いと落ちていた）
  save();
  return true;
}

// ---------- CSV ----------
export const CSV_HEAD = ['kind', 'problem_id', 'group', 'digest', 'decision', 'reviewer', 'date', 'note'];
const cell = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCSV(st) {
  const rows = [CSV_HEAD];
  for (const [id, r] of Object.entries(st.items).sort(([a], [b]) => a.localeCompare(b))) {
    rows.push([r.kind || 'draft', id, r.group || '', r.digest, r.decision, r.by, r.at, r.note || '']);   // 前の版で記録したもの（kind なし）は下書き
  }
  return '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export function parseCSV(text) {
  text = text.replace(/^\ufeff/, '');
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
// 読み込んだ CSV をこの端末の判断に足す（別の端末の続き）。AI の名前・指紋の合わない行は入れない
export function mergeRows(st, rows, data) {
  let added = 0; const skipped = []; let stale = 0;
  const byId = new Map(data.items.map(x => [x.id, x]));
  for (const r of rows) {
    if (!KINDS.includes(r.kind)) { skipped.push(`${r.problem_id || '?'}：下書き・新しい問題の行でない`); continue; }
    if (isAI(r.reviewer)) { skipped.push(`${r.problem_id}：確認者が人の名前でない`); continue; }
    const it = byId.get(r.problem_id);
    if (!it || !Object.hasOwn(DECISION, r.decision)) { skipped.push(`${r.problem_id}：問題・判断が不明`); continue; }
    if ((it.kind || 'draft') !== r.kind) { skipped.push(`${r.problem_id}：種類（${r.kind}）が合わない`); continue; }
    if (it.digest !== r.digest) { stale++; skipped.push(`${r.problem_id}：判断したあとに下書きが変わった`); continue; }
    const cur = st.items[it.id];
    // この端末の判断（同じ下書きへの）の方が新しい日付なら残す。同じ日付・古い記録は読み込んだ行で置き換える
    if (cur && cur.digest === it.digest && (cur.at || '') > (r.date || '')) { skipped.push(`${r.problem_id}：この端末の判断の方が新しい`); continue; }
    st.items[it.id] = { kind: r.kind, decision: r.decision, by: r.reviewer, at: r.date, digest: r.digest, group: it.group, note: r.note || '' };
    added++;
  }
  return { added, skipped, stale };
}

// ---------- 表示 ----------
function math(el) {
  if (!window.renderMathInElement) { setTimeout(() => math(el), 80); return; }
  window.renderMathInElement(el, {
    delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }],
    throwOnError: false,
  });
  el.dataset.math = '1';
}
const chip = (cls, text) => `<span class="chip ${cls}">${esc(text)}</span>`;
// html は tools/make_draft_review_data.py が tools/latex_html.py で作った HTML（アプリの本文と同じ変換。文字はエスケープ済み）
const tex = (html) => `<div class="tex">${html || '<span class="count">なし</span>'}</div>`;
const list = (xs) => (xs && xs.length ? `<ul class="tex">${xs.map(x => `<li>${x}</li>`).join('')}</ul>` : '<p class="count">なし</p>');

function renderPending() {
  const xs = Object.values(S.items);
  $('#pending').textContent = xs.length ? `この端末の判断 ${xs.length} 件（CSV で書き出すまでデータに入らない）` : 'この端末の判断はまだありません';
}

function matches(it, f) {
  if (f === 'answer') return !!it.draft?.answerIssue;
  if (f === 'draft') return !isNew(it);
  if (f === 'newproblem') return isNew(it);
  if (f === 'aifix') return it.aiReview.some(r => r.verdict === 'fix');
  if (f === 'undecided') return stateOf(it) !== 'decided';
  return true;
}

function localChip(it) {
  const st = stateOf(it);
  const r = S.items[it.id];
  if (st === 'decided') return chip('local', `この端末：${DECISION[r.decision]}`);
  if (st === 'stale') return chip('stale', isNew(it) ? '問題が変わった：判断をやり直す' : '下書きが変わった：判断をやり直す');
  return chip('unreviewed', '未判断');
}

const yn = (v, t, f) => (v === true ? t : v === false ? f : '—');
const PART = { agree: '一致', disagree: '不一致' };
function designReview(r) {
  const ax = Object.entries(r.axes || {});
  return `<div class="dr-review">
      <div class="dr-row">${chip(r.verdict === 'fix' ? 'hold' : r.verdict === 'reject' ? 'ng' : 'ai', `AI：${VERDICT[r.verdict] || r.verdict}`)}
        <span class="count">問題として成り立つ ${yn(r.wellPosed, 'はい', 'いいえ')}・層 ${esc(r.tier || '—')}・段階は妥当 ${yn(r.levelHonest, 'はい', 'いいえ')}${r.novelty ? `・新しさ ${esc(r.novelty)}` : ''}・${esc(r.file)}</span></div>
      <h4>小問ごとの独立な検算</h4><ul class="tex">${r.parts.map(x => `<li>${chip(x.status === 'agree' ? 'ai' : 'ng', `(${x.part}) ${PART[x.status] || x.status}`)} ${x.detail}</li>`).join('') || '<li class="count">なし</li>'}</ul>
      <h4>必ず直すところ</h4>${list(r.mustFix)}
      <h4>厳密さの指摘</h4>${list(r.rigorIssues)}
      ${r.suggestions.length ? `<h4>任意の提案</h4>${list(r.suggestions)}` : ''}
      ${r.wellPosedNote ? `<h4>成り立つかについて</h4>${tex(r.wellPosedNote)}` : ''}
      <h4>鍵となる考えを渡していないか</h4>${tex(r.givesAwayKeyIdea)}
      ${r.levelNote ? `<h4>段階について</h4>${tex(r.levelNote)}` : ''}
      ${r.improvesOnOriginal ? `<h4>元の問題より良くなったか</h4>${tex(r.improvesOnOriginal)}` : ''}
      ${r.nearest.length ? `<p class="count">近い既存の問題：${r.nearest.map(esc).join('、')}</p>` : ''}
      ${ax.length ? `<p class="count">観点の点数（AI の採点）：${ax.map(([k, v]) => `${esc(k)} ${esc(v)}`).join('・')}</p>` : ''}
    </div>`;
}
function aiBox(it) {
  if (!it.aiReview.length) {
    return `<section class="dr-box aibox" aria-label="AI の判定"><h3>AI の判定（人の確認ではない）${chip('ai', 'AI')}</h3><p class="count">${isNew(it)
      ? 'この問題には別の AI の判定のファイルが drafts/ に無い（設計メモと検算のテストは作者の AI によるもの）。' : 'この下書きには別の AI の判定がない。'}</p></section>`;
  }
  if (isNew(it)) return `<section class="dr-box aibox" aria-label="AI の判定"><h3>AI の判定（人の確認ではない）${chip('ai', 'AI')}</h3>${it.aiReview.map(designReview).join('')}</section>`;
  return `<section class="dr-box aibox" aria-label="AI の判定"><h3>AI の判定（人の確認ではない）${chip('ai', 'AI')}</h3>
    ${it.aiReview.map(r => `<div class="dr-review">
      <div class="dr-row">${chip(r.verdict === 'fix' ? 'hold' : r.verdict === 'reject' ? 'ng' : 'ai', `AI：${VERDICT[r.verdict] || r.verdict}`)}
        <span class="count">答えの一致 ${yn(r.answersAgree, 'あり', 'なし')}・元の解説より良い ${yn(r.betterThanOriginal, 'はい', 'いいえ')}・テーマの案 ${yn(r.themeOk, '良い', '要検討')}・${esc(r.file)}</span></div>
      <h4>新しい誤り</h4>${list(r.newErrors)}
      <h4>残る行間</h4>${list(r.remainingGaps)}
      <h4>仮定についての懸念</h4>${list(r.assumptionConcerns)}
      <h4>詳細</h4>${tex(r.detail)}
    </div>`).join('')}</section>`;
}

function draftBox(it) {
  const d = it.draft;
  const issues = d.issuesFound.length
    ? `<ul class="tex">${d.issuesFound.map(x => `<li>${chip('none', KIND[x.kind] || x.kind)}${x.where ? ` <span class="count">${esc(x.where)}</span>` : ''} ${x.detail}</li>`).join('')}</ul>`
    : '<p class="count">なし</p>';
  let body;
  if (d.kind === 'errata') {
    body = `${d.proposalOnly ? `<p class="dr-warn">作り直しの提案だけ（このまま適用するものではない）</p>` : ''}
      ${d.statement ? `<h4>問題文の案</h4>${tex(d.statement)}` : ''}
      ${d.answer ? `<h4>答えの案</h4>${tex(d.answer)}` : ''}
      ${d.extra.map(x => `<h4>${esc(x.key)}</h4>${tex(x.html)}`).join('')}
      <h4>${d.gap ? '解説への書き足し（置き換える箇所ごと）' : '解説の直し方（置き換える箇所ごと）'}</h4>
      ${d.fixes.map(x => `<div class="dr-fix"><div class="count">置き換える箇所：${x.replaces}</div>${tex(x.html)}</div>`).join('')}
      ${d.flags.length ? `<h4>人に任された点</h4><ul class="tex">${d.flags.map(x => `<li>${chip('hold', x.kind)} ${x.detail}</li>`).join('')}</ul>` : ''}`;
  } else {
    body = `${d.themeProposal ? `<h4>テーマの案</h4>${tex(d.themeProposal)}` : ''}<h4>解説の下書き</h4>${tex(d.solution)}`;
  }
  return `<section class="dr-box draft" aria-label="AI の下書き"><h3>AI の下書き ${chip('ai', 'AI・人の確認前')}</h3>
    ${body}
    <h4>${d.gap ? '見つかった行間' : d.kind === 'errata' ? '見つかった誤り' : '元の解説で見つかった問題'}</h4>${issues}
    <h4>AI が行った検算</h4>${list(d.checks)}
    ${d.reviewerClaimsRejected.length ? `<h4>退けた指摘</h4>${list(d.reviewerClaimsRejected)}` : ''}
  </section>`;
}

function originalBox(it) {
  const o = it.original;
  if (!o) return '<section class="dr-box"><h3>元の問題</h3><p class="msg">content/problems に見つからない</p></section>';
  return `<section class="dr-box original" aria-label="元の問題"><h3>元の問題</h3>
    <div class="count">段階 ${esc(o.level)}・分野 ${esc(o.field)}・状態 ${esc(o.status)}</div>
    <h4>テーマ</h4>${tex(o.theme)}${o.topic ? `<h4>話題</h4>${tex(o.topic)}` : ''}
    <h4>問題文</h4>${tex(o.statement)}
    <h4>公式の答え</h4>${tex(o.answer)}
    <h4>今の解説</h4>${o.explanation.length ? o.explanation.map(s => tex(s.html)).join('') : '<p class="count">なし</p>'}
    ${o.idea ? `<h4>着想</h4>${tex(o.idea)}` : ''}
  </section>`;
}

function newProblemBox(it) {
  const p = it.problem;
  return `<section class="dr-box draft newprob" aria-label="AI が作った新しい問題"><h3>AI が作った新しい問題 ${chip('ai', 'AI 作成・人の確認前')}</h3>
    <div class="count">${esc(p.subject)}・${esc(p.field)}・段階 ${esc(p.level)}・目安 ${esc(p.minutes)} 分・tid ${esc(p.tid)}</div>
    <h4>テーマ</h4>${tex(p.theme)}
    <div class="dr-tags">${p.tags.map(t => chip('none', t)).join(' ')}</div>
    <h4>問題文</h4>${tex(p.q)}
    <h4>答え</h4>${tex(p.answer)}
    <h4>解説</h4>${tex(p.solution)}
    <h4>着想</h4>${tex(p.idea)}
    <h4>入力の行（答えの照合用）</h4>${p.input.length ? `<ol class="dr-input">${p.input.map(x => `<li><code>${x}</code></li>`).join('')}</ol>` : '<p class="count">なし</p>'}
  </section>`;
}
function sourceBox(it) {
  const s = it.source;
  if (!s) return '';
  if (!s.found) return `<section class="dr-box original" aria-label="元にした問題"><h3>元にした問題 ${esc(s.id)}</h3><p class="msg">content/problems に見つからない</p></section>`;
  return `<section class="dr-box original" aria-label="元にした問題"><h3>元にした問題 ${esc(s.id)}（アプリにある版）</h3>
    <div class="count">段階 ${esc(s.level)}</div>
    <h4>テーマ</h4>${tex(s.theme)}
    <h4>問題文</h4>${tex(s.statement)}
    <h4>公式の答え</h4>${tex(s.answer)}
  </section>`;
}
function newPanel(it) {
  return `<div class="dr-new" role="note"><strong>この問題はまだアプリに入っていない</strong>（content/ に無い）。AI が作った新しい問題で、人の確認を待っている。採用しても、ここで記録するだけではアプリに入らない。
      <div class="count">問題のファイル：<code>${esc(it.file)}</code>・設計メモ：<code>${esc(it.designNote)}</code>${it.source ? `・元にした問題：${esc(it.source.id)}（誘導を外した版。元の問題は変えていない）` : ''}</div></div>
    ${decideBox(it)}
    ${it.source ? `<div class="cmp">${sourceBox(it)}${newProblemBox(it)}</div>` : newProblemBox(it)}
    ${aiBox(it)}`;
}

function decideBox(it) {
  const r = S.items[it.id];
  const st = stateOf(it);
  const on = st === 'decided' ? r.decision : null;
  return `<section class="dr-box decide" aria-label="人の判断"><h3>人の判断 ${localChip(it)}</h3>
    ${st === 'stale' ? `<p class="dr-warn">前の判断（${esc(DECISION[r.decision])}・${esc(r.by)}・${esc(r.at)}）のあとに${isNew(it) ? '問題' : '下書き'}が変わった。読み直して選び直す。</p>` : ''}
    ${st === 'decided' ? `<p class="count">記録：${esc(r.by)}・${esc(r.at)}・指紋 ${esc(r.digest)}</p>` : `<p class="count">指紋 ${esc(it.digest)}（この版の${isNew(it) ? '問題' : '下書き'}に対する判断として記録する）</p>`}
    <div class="choices">${Object.entries(DECISION).map(([k, v]) => `<button data-d="${k}" class="${on === k ? 'on' : ''}" aria-pressed="${on === k}">${v}</button>`).join('')}
      <input id="dnote" placeholder="メモ（直すところ・採らない理由など）" value="${esc(r?.note || '')}" aria-label="メモ"></div>
  </section>`;
}

function render() {
  const m = $('#main');
  const keep = $('.list', m)?.scrollTop;   // 描き直しても一覧の位置を保つ
  const shown = D.items.filter(it => matches(it, view.filter));
  if (!view.id || !D.items.some(x => x.id === view.id)) view.id = D.items[0].id;
  const it = D.items.find(x => x.id === view.id);
  const ai = it.draft?.answerIssue;
  const nDec = D.items.filter(x => stateOf(x) === 'decided').length;
  m.innerHTML = `
    <p class="note">解説の下書き ${D.counts.drafts} 件（${D.groups.length} 個のファイル）と、AI が作った新しい問題 ${D.counts.newProblems} 件（まだアプリに入っていない。${(D.newGroups || []).length} 個のファイル）。<b>下書きも新しい問題も「AI の判定」も AI のもので、人の確認ではない</b>。読んで、採用・直してから採用・採用しない・保留を選ぶ。この端末で判断済み ${nDec} 件。</p>
    <div class="filters">
      <select id="dfilt" aria-label="絞り込み">${Object.entries(FILTER).map(([k, v]) => `<option value="${k}">${v}（${D.items.filter(x => matches(x, k)).length}）</option>`).join('')}</select>
      <span class="count" id="dcount">${shown.length} 件</span>
    </div>
    <div class="split">
      <div class="list" role="listbox" aria-label="下書き">${shown.map(x => `<button data-id="${esc(x.id)}" class="${x.id === it.id ? 'on' : ''}" role="option" aria-selected="${x.id === it.id}">
          <div class="nm">${esc(x.id)}${x.draft?.answerIssue ? ' ' + chip('ng', '答え・問題文') : ''}${isNew(x) ? ' ' + chip('ai', '新しい問題') : ''}</div>
          <div class="meta">${esc(x.group)}・${x.aiReview.map(r => `AI：${esc(VERDICT[r.verdict] || r.verdict)}`).join('／') || 'AI の判定なし'}・${stateOf(x) === 'decided' ? `この端末：${esc(DECISION[S.items[x.id].decision] || '')}` : stateOf(x) === 'stale' ? '要やり直し' : '未判断'}</div>
        </button>`).join('') || '<p class="count" style="padding:.6rem">該当なし</p>'}</div>
      <section class="panel" id="dpanel" aria-label="下書きの内容">
        <h2>${esc(it.id)} <span class="count">${esc(it.group)}・${esc(isNew(it) ? '新しい問題（AI 作成・アプリに未収録）' : it.draft.gap ? '行間の補い' : it.draft.kind === 'errata' ? '誤りの直し方' : '解説の書き直し')}</span></h2>
        ${isNew(it) ? newPanel(it) : `${ai ? `<div class="dr-issue" role="note"><strong>答え・問題文の問題（AI の指摘）</strong> ${chip('ng', KIND[ai.kind] || ai.kind)}${tex(ai.detail)}
          ${ai.sources.length ? `<div class="count">出どころ：${esc(ai.sources.join('、'))}</div>` : ''}</div>` : ''}
        ${decideBox(it)}
        <div class="cmp">${originalBox(it)}${draftBox(it)}</div>
        ${aiBox(it)}`}
      </section>
    </div>`;
  const lst = $('.list', m), on = $('.list button.on', m);
  if (keep != null) lst.scrollTop = keep;
  else if (on) lst.scrollTop = on.offsetTop - lst.firstElementChild.offsetTop;   // 初めて開いたとき（#問題ID）は選んだ問題を見せる
  $('#dfilt').value = view.filter;
  $('#dfilt').onchange = (e) => { view.filter = e.target.value; render(); };
  $$('.list button', m).forEach(b => b.onclick = () => {
    view.id = b.dataset.id; render();
    try { history.replaceState(null, '', '#' + encodeURIComponent(view.id)); } catch (e) { /* なくてよい */ }
    if (window.matchMedia('(max-width: 760px)').matches) $('#dpanel').scrollIntoView();
  });
  $$('.decide button[data-d]', m).forEach(b => b.onclick = () => { if (setDecision(it, b.dataset.d)) render(); });
  $('#dnote').onchange = (e) => { const r = S.items[it.id]; if (r && r.digest === it.digest) { r.note = e.target.value; save(); } };
  math($('#dpanel'));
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
    a.href = URL.createObjectURL(blob); a.download = `spinoza-drafts-${today()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#import').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const r = mergeRows(S, parseCSV(await f.text()), D);
    save();
    $('#pending').textContent = `読み込み ${r.added} 件` + (r.skipped.length
      ? `・入れなかった行 ${r.skipped.length} 件（うち下書きが変わったもの ${r.stale} 件。${r.skipped.slice(0, 3).join('／')}）` : '');
    e.target.value = '';
    render();
  };
  try {
    D = await (await fetch('drafts.json', { cache: 'no-cache' })).json();
  } catch (e) {
    $('#main').innerHTML = '<p class="msg">review/drafts.json を読めませんでした（python3 tools/make_draft_review_data.py）</p>';
    return;
  }
  renderPending();
  let h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { /* 壊れた #… は無視する */ }
  if (D.items.some(x => x.id === h)) view.id = h;
  render();
}
if (typeof document !== 'undefined') init();
