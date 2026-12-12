// 解法カードの SPINOZA の項目（spinoza.techniques/1：docs/SPINOZA_DATA_MODEL.md §2）を HTML にする。
// どの項目も任意で、無ければ何も出さない（lemma.techniques/2 のカードは今まで通りに表示される）。
// 文章の中の $…$ は呼び出し側の math()（KaTeX の auto-render）が描く。

const CATEGORY = { principle: '法則・原理', technique: '問題解決', math: '数学的技法', domain: '分野固有' };

// byField のキー（科目の記号 ME か分野キー ME-02）→ 表示名
function placeName(key, fields) {
  if (fields[key]) return `${fields[key].subject}・${fields[key].name}`;
  const f = Object.values(fields).find(x => x && typeof x.key === 'string' && x.key.startsWith(key + '-'));
  return f ? f.subject : key;
}

export function categoryName(t) { return CATEGORY[t.category] || ''; }

// 確認の状態（tools/techreview.py）。status の無い旧形式は reviewed だけで判断する
const STATUS = {
  draft: '下書き：まだ自動の検査も通っていません。',
  'auto-checked': '自動の検査（形式・参照・数式の描画）は通っていますが、物理・数学の内容はまだ人による確認を受けていません。',
  'physics-reviewed': '物理・数学の内容は人が確認済みです（ほかの観点はまだ）。',
  'pedagogy-reviewed': '6 つの観点すべてを、人が確認済みです。',
  published: '',
};
const FIELD_NAME = { compare: '使い分け', meaning: '物理的な意味', conditions: '使える条件', notFor: '使えない場合', steps: '手順',
  formulas: '主な式', errors: 'よくある誤り', byField: '分野ごとの使い方', summary: '要約', essence: '核心', when: '使う場面', cue: '着眼点', caution: '注意点' };
// 観点ごとの人の確認（tools/techreview.py。build が data に aspects として書き出す）
const ASPECT_NAME = { physics: '物理', math: '数学', conditions: '適用条件', explanation: '説明', compare: '使い分け', pedagogy: '教育面' };
const ASPECT_MARK = { ok: '✓', stale: '要再確認', ng: '要修正', hold: '保留', none: '未確認', ai: '未確認' };
export function techStatusHTML(t, { esc }) {
  const msg = t.status ? STATUS[t.status] : (t.reviewed ? '' : 'このカードの説明は、まだ人による確認を受けていません。');
  const asp = t.aspects ? Object.entries(t.aspects) : [];
  const line = asp.length ? `<p class="muted small tech-status tech-aspects">人の確認：${asp.map(([k, v]) =>
    `<span class="asp asp-${esc(v.state)}">${esc(ASPECT_NAME[k] || k)} ${esc(ASPECT_MARK[v.state] || v.state)}</span>`).join('・')}${t.lastReviewed ? `（最終確認 ${esc(t.lastReviewed)}）` : ''}</p>` : '';
  const stale = (t.stale || []).map(k => FIELD_NAME[k] || k);
  return [
    msg ? `<p class="muted small tech-status" data-status="${esc(t.status || '')}">${esc(msg)}</p>` : '',
    line,
    stale.length ? `<p class="muted small tech-status">確認のあとに変わった項目（${esc(stale.join('・'))}）があるので、その観点の確認は無効になっています。</p>` : '',
  ].join('');
}

// 核心・使う場面などの dl に足す行（物理的な意味・使える条件・使えない場合）
export function techMeaningRows(t, { text, esc }) {
  const list = (xs) => `<ul class="tech-ul">${xs.map(x => `<li>${text(x)}</li>`).join('')}</ul>`;
  return [
    t.meaning ? `<dt>物理的な意味</dt><dd>${text(t.meaning)}</dd>` : '',
    t.conditions?.length ? `<dt>使える条件</dt><dd>${list(t.conditions)}</dd>` : '',
    t.notFor?.length ? `<dt>使えない場合</dt><dd>${list(t.notFor)}</dd>` : '',
  ].join('');
}

// 手順・主な式・よくある誤り・分野ごとの使い方・例題
export function techDetailsHTML(t, { text, esc, fields, entryById, resRow, techName }) {
  const out = [];
  if (t.steps?.length) {
    out.push(`<h2>手順</h2><ol class="tech-steps">${t.steps.map(s => `<li>${text(s)}</li>`).join('')}</ol>`);
  }
  if (t.formulas?.length) {
    out.push(`<h2>主な式</h2><div class="tech-formulas">${t.formulas.map(f =>
      `<div class="tech-formula"><div class="tex">$$${esc(f.tex)}$$</div><div class="muted small">${text(f.means)}</div></div>`).join('')}</div>`);
  }
  if (t.errors?.length) {
    out.push(`<h2>よくある誤り</h2><div class="tech-errors">${t.errors.map(e => `<div class="tech-error">
      <p class="wrong"><span class="mark" aria-hidden="true">✗</span>${text(e.wrong)}</p>
      <p class="why"><span class="lbl">なぜ</span>${text(e.why)}</p>
      <p class="fix"><span class="mark" aria-hidden="true">✓</span>${text(e.fix)}</p></div>`).join('')}</div>`);
  }
  if (t.compare?.length) {
    out.push(`<h2>使い分け</h2><dl class="tech-dl by-field">${t.compare.map(c =>
      `<dt><a href="#tech=${esc(c.id)}">${techName ? techName(c.id) : esc(c.id)}</a></dt><dd>${text(c.how)}</dd>`).join('')}</dl>`);
  }
  const bf = Object.entries(t.byField || {});
  if (bf.length) {
    out.push(`<h2>分野ごとの使い方</h2><dl class="tech-dl by-field">${bf.map(([k, v]) =>
      `<dt>${esc(placeName(k, fields))}</dt><dd>${text(v.how)}</dd>`).join('')}</dl>`);
  }
  const ex = (t.examples || []).map(id => entryById.get(id)).filter(Boolean);
  if (ex.length) {
    out.push(`<h2>代表的な例題</h2><div class="results">${ex.map(e => resRow(e, '例題')).join('')}</div>`);
  }
  return out.join('');
}

// 物理図（data/diagrams.json の1枚）。SVG は生成したもの（スクリプト・外部参照は build で検査済み）
const DIAGRAM_STATUS = { 'auto-checked': '式から自動で描いた図です（人による確認はまだ）。', 'physics-reviewed': '', published: '' };
export function diagramHTML(g, { text, esc }) {
  const vars = (g.vars || []).map(([s, m]) => `<span class="dg-var"><b>${esc(s)}</b> ${esc(m)}</span>`).join('');
  return `<figure class="diagram" id="dg-${esc(g.id)}">${g.svg}
    <figcaption><b>${esc(g.title)}</b><span>${text(g.caption)}</span>${vars ? `<span class="dg-vars">${vars}</span>` : ''}
    ${DIAGRAM_STATUS[g.status] ? `<span class="muted small">${esc(DIAGRAM_STATUS[g.status])}</span>` : ''}</figcaption></figure>`;
}
