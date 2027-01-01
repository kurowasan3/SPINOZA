// 構造化解説（spinoza.explanation/1）を描く
//   explanationHTML(ex) … HTML の文字列（数式は $…$ のまま。mountExplanation で KaTeX・グラフ・図のラベルを描く）
//   graphData(block)    … グラフの系列の数値（DOM を使わない。テストで値を確かめる）
//   simURL(block, pid)  … ワークベンチ（#lab）を開く URL。条件を引き継ぎ、from= で解説に戻れる
//   未対応のブロックは「この版では表示できない要素」と小さく出し、残りを表示する（全体を壊さない）
import { parse, compile } from '../parser.js';
import { figureHTML } from './figure.js';
import { SeriesPlot } from '../phys/plot.js';
import { Graph } from '../graph.js';
import { KNOWN_BLOCKS, LEARN_BLOCKS } from './validate.js';

export const FILE_VERSION = '0.20.1';
export const COLORS = ['#2f6fdf', '#d9463b', '#2e9d5b', '#8e4fd6'];
const CHECK_NAME = { dimension: '次元', limit: '極限', sign: '符号', conservation: '保存則', 'special-case': '特別な場合', numeric: '数値' };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// 本文：HTML は使わせず（エスケープ）、$…$ の数式と改行だけ生かす
const txt = (s) => esc(s).replace(/\n/g, '<br>');
const dmath = (tex) => `<div class="ex-math">\\[${esc(tex)}\\]</div>`;

export function graphData(block) {
  return block.series.map((s, i) => {
    let x, y;
    if (s.data) { x = s.data.x.slice(); y = s.data.y.slice(); }
    else {
      const f = compile(parse(s.fn)), n = s.n || 400;
      x = []; y = [];
      for (let k = 0; k <= n; k++) {
        const u = s.x[0] + (s.x[1] - s.x[0]) * k / n, v = f({ ...(s.params || {}), x: u, t: u });
        x.push(u); y.push(Number.isFinite(v) ? v : NaN);
      }
    }
    return { name: s.name, x, y, color: COLORS[s.color ?? i % COLORS.length], dash: s.dash || (i === 0 ? 'solid' : ['dash', 'dot', 'solid'][(i - 1) % 3]), marker: s.marker || ['none', 'circle', 'square', 'triangle'][i % 4] };
  });
}

export function simURL(b, pid) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(b.params || {})) q.set(k, v);
  for (const [k, v] of Object.entries(b.init || {})) q.set(k, v);
  if (b.tEnd != null) q.set('t', b.tEnd);
  if (b.method) q.set('method', b.method);
  if (b.h != null) q.set('h', b.h);
  if (pid) q.set('from', pid);
  return `#lab=${encodeURIComponent(b.model)}?${q.toString()}`;
}

const axisText = (a) => `${a.label}${a.unit ? ` [${a.unit}]` : ''}`;

// pre：要素 ID の頭（構造化解説は ex-<問題ID>）。pid：ワークベンチから戻る先の問題 ID（無ければ付けない）
function blockHTML(b, ex, pre = `ex-${esc(ex.problemId)}`, pid = ex.problemId) {
  const id = `${pre}-${esc(b.id)}`;
  switch (b.type) {
    case 'section': return `<h3 class="ex-sec" id="${id}">${b.part ? `<span class="ex-part">(${b.part})</span>` : ''}${txt(b.title)}</h3>`;
    case 'paragraph': return `<p class="ex-p" id="${id}">${txt(b.text)}</p>`;
    case 'intuition': return `<div class="ex-box ex-intuition" id="${id}"><div class="ex-tag">直感</div><p>${txt(b.text)}</p></div>`;
    case 'prerequisite': return `<div class="ex-box ex-pre" id="${id}"><div class="ex-tag">前提</div><ul>${b.items.map(it => `<li>${txt(it.text)}${it.link && it.link.startsWith('#') ? ` <a href="${esc(it.link)}">›</a>` : ''}</li>`).join('')}</ul></div>`;
    case 'formula': return `<div class="ex-box ex-formula" id="${id}">${b.name ? `<div class="ex-tag">${txt(b.name)}</div>` : '<div class="ex-tag">公式</div>'}${dmath(b.tex)}
      ${b.meaning ? `<p>${txt(b.meaning)}</p>` : ''}
      ${b.symbols && b.symbols.length ? `<table class="ex-sym"><thead><tr><th>記号</th><th>意味</th><th>単位</th></tr></thead><tbody>${b.symbols.map(s => `<tr><td>$${esc(s[0])}$</td><td>${txt(s[1])}</td><td>${s[2] ? txt(s[2]) : '—'}</td></tr>`).join('')}</tbody></table>` : ''}
      ${b.conditions ? `<p class="ex-cond"><b>成り立つ条件</b>　${txt(b.conditions)}</p>` : ''}</div>`;
    case 'derivation':
    case 'calculation': return `<div class="ex-steps ex-${b.type}" id="${id}">${b.title ? `<div class="ex-tag">${txt(b.title)}</div>` : `<div class="ex-tag">${b.type === 'derivation' ? '導出' : '計算'}</div>`}
      <ol>${b.steps.map(s => `<li>${dmath(s.tex)}<p class="ex-reason">${txt(s.reason)}</p></li>`).join('')}</ol>
      ${b.result ? `<div class="ex-result"><b>結果</b>　${txt(b.result)}</div>` : ''}</div>`;
    case 'diagram':
      if (b.figure) return `<div class="ex-diagram" id="${id}">${figureHTML(b.figure, { alt: b.alt, caption: b.caption ? txt(b.caption) : '' })}</div>`;
      return `<div class="ex-diagram" id="${id}" data-ref="${esc(b.ref)}" role="img" aria-label="${esc(b.alt)}"></div>${b.caption ? `<p class="muted">${txt(b.caption)}</p>` : ''}`;
    case 'graph': return `<figure class="ex-graph" id="${id}"><div class="ex-plot" data-graph="${esc(b.id)}"></div>${b.caption ? `<figcaption>${txt(b.caption)}</figcaption>` : ''}</figure>`;
    case 'table': return `<div class="ex-tablewrap" id="${id}"><table class="ex-table">${b.caption ? `<caption>${txt(b.caption)}</caption>` : ''}<thead><tr>${b.columns.map(c => `<th>${txt(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${txt(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    case 'why': return `<details class="ex-why" id="${id}"><summary><span class="ex-tag">なぜ？</span>${txt(b.q)}</summary><p>${txt(b.a)}</p></details>`;
    case 'check': return `<div class="ex-box ex-check" id="${id}"><div class="ex-tag">検算：${CHECK_NAME[b.kind] || b.kind}</div><p>${txt(b.text)}</p>${b.tex ? dmath(b.tex) : ''}</div>`;
    case 'pitfall': return `<div class="ex-box ex-pitfall" id="${id}"><div class="ex-tag">つまずき注意</div><p>${txt(b.text)}</p>
      ${b.wrong ? `<p class="ex-wrong"><span aria-label="誤り">✕</span> ${txt(b.wrong)}</p>` : ''}${b.right ? `<p class="ex-right"><span aria-label="正しい">○</span> ${txt(b.right)}</p>` : ''}</div>`;
    case 'summary': return `<div class="ex-box ex-summary" id="${id}"><div class="ex-tag">この問題のまとめ</div><ul>${b.points.map(p => `<li>${txt(p)}</li>`).join('')}</ul>
      ${b.criteria && b.criteria.length ? `<div class="ex-crit"><b>次に似た問題を解くときの判断基準</b><ul>${b.criteria.map(p => `<li>${txt(p)}</li>`).join('')}</ul></div>` : ''}</div>`;
    case 'simulation': return `<div class="ex-box ex-sim" id="${id}"><div class="ex-tag">シミュレーションで確かめる</div><p>${txt(b.text)}</p>
      <a class="btn primary ex-simlink" href="${esc(simURL(b, pid))}">物理ワークベンチで開く</a></div>`;
    case 'reference': return `<p class="ex-ref muted" id="${id}">参考：${b.href && /^https?:\/\//.test(b.href) ? `<a href="${esc(b.href)}" rel="noopener" target="_blank">${txt(b.text)}</a>` : txt(b.text)}</p>`;
  }
  return learnBlockHTML(b, id, pre, pid);
}

// ---------------------------------------------------------------- 学習コンテンツの 8 種（v0.20.1〜）
const symTable = (symbols) => symbols && symbols.length ? `<table class="ex-sym"><thead><tr><th>記号</th><th>意味</th><th>単位</th></tr></thead><tbody>${symbols.map(s => `<tr><td>$${esc(s[0])}$</td><td>${txt(s[1])}</td><td>${s[2] ? txt(s[2]) : '—'}</td></tr>`).join('')}</tbody></table>` : '';
const stepsOL = (steps) => `<ol>${steps.map(s => `<li>${dmath(s.tex)}<p class="ex-reason">${txt(s.reason)}</p></li>`).join('')}</ol>`;

function learnBlockHTML(b, id, pre, pid) {
  switch (b.type) {
    case 'definition': return `<div class="ex-box lx-def" id="${id}"><div class="ex-tag">定義：${txt(b.term)}</div><p>${txt(b.text)}</p>${b.tex ? dmath(b.tex) : ''}${symTable(b.symbols)}</div>`;
    case 'theorem': {
      const proof = !b.proof ? '' : b.proof.derivation ? `<p class="lx-proof"><a href="#der=${encodeURIComponent(b.proof.derivation)}">導出物理で自分で導く ›</a></p>`
        : b.proof.lecture ? `<p class="lx-proof"><a href="#lec=${encodeURIComponent(b.proof.lecture)}">証明は講義で ›</a></p>` : `<p class="lx-proof"><b>証明の要点</b>　${txt(b.proof.text)}</p>`;
      return `<div class="ex-box lx-thm" id="${id}"><div class="ex-tag">定理：${txt(b.name)}</div>
      <div class="lx-assume"><b>仮定</b><ul>${b.assumptions.map(a => `<li>${txt(a)}</li>`).join('')}</ul></div>
      <p class="lx-concl"><b>結論</b>　${txt(b.statement)}</p>${b.tex ? dmath(b.tex) : ''}${proof}</div>`;
    }
    case 'approximation': return `<div class="ex-box lx-approx" id="${id}"><div class="ex-tag">近似</div><p>${txt(b.what)}</p>${b.tex ? dmath(b.tex) : ''}
      <dl class="lx-dl"><dt>条件</dt><dd>${txt(b.condition)}</dd><dt>成り立つ範囲</dt><dd>${txt(b.validity)}</dd><dt>外れると</dt><dd>${txt(b.breakdown)}</dd></dl></div>`;
    case 'example': return `<div class="ex-box lx-example${b.counter ? ' lx-counter' : ''}" id="${id}"><div class="ex-tag">${b.counter ? '反例' : '例'}：${txt(b.title)}</div><p>${txt(b.text)}</p>${b.steps ? stepsOL(b.steps) : ''}</div>`;
    case 'aside': return `<details class="lx-aside" id="${id}"><summary><span class="ex-tag">補足</span>${txt(b.title)}</summary>
      ${b.blocks.map(c => c.type === 'aside' ? '' : LEARN_KNOWN(c) ? blockHTML(c, null, pre, pid) : unknownHTML(c)).join('\n')}</details>`;
    case 'card': return `<details class="lx-cardref" id="${id}" data-card="${esc(b.ref)}"><summary><span class="ex-tag">カード</span><span class="lx-cardtitle">${esc(b.ref)}</span></summary>
      <div class="lx-cardbody" data-card-body><p class="muted small"><a href="#card=${encodeURIComponent(b.ref)}">カードを開く ›</a></p></div></details>`;
    case 'quiz': {
      const opts = b.form === 'choice' ? b.choices.map((c, i) => `<button type="button" class="btn lx-opt" data-i="${i}">${txt(c)}</button>`).join('')
        : b.form === 'truefalse' ? '<button type="button" class="btn lx-opt" data-i="true">正しい</button><button type="button" class="btn lx-opt" data-i="false">誤り</button>'
        : '<input class="lx-in" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="答えの式"><button type="button" class="btn primary lx-go">答える</button>';
      return `<div class="ex-box lx-quiz" id="${id}" data-quiz="${esc(b.id)}"><div class="ex-tag">理解度チェック</div><p>${txt(b.prompt)}</p>
      <div class="lx-opts${b.form === 'expr' ? ' lx-exprrow' : ''}">${opts}</div><p class="lx-verdict" aria-live="polite"></p><div class="lx-explain" hidden><p>${txt(b.explain)}</p></div></div>`;
    }
    case 'plot': return `<figure class="ex-graph lx-plotfig" id="${id}"><div class="lx-plot" data-plot="${esc(b.id)}" role="img" aria-label="${esc(b.alt)}"></div><div class="lx-sliders"></div>${b.caption ? `<figcaption>${txt(b.caption)}</figcaption>` : ''}</figure>`;
  }
  return unknownHTML(b);
}
const LEARN_KNOWN = (b) => LEARN_BLOCKS.has(b.type);
const unknownHTML = (b) => `<p class="muted ex-unknown" data-type="${esc(b.type)}">この版では表示できない要素（${esc(b.type)}）があります。</p>`;

// 学習コンテンツ（講義・カード・導出）の本文。pre：要素 ID の頭（例 lx-lec-xxx）
export function blocksHTML(blocks, pre) {
  return blocks.map(b => LEARN_KNOWN(b) ? blockHTML(b, null, pre, null) : unknownHTML(b)).join('\n');
}

// 理解度チェックの採点（DOM を使わない。テストで確かめる）。answer：選択肢の番号・true/false・入力した文字列
//   gradeExpr：式の採点（answer.js の parseSpec と checkField）。渡さなければ式の問いは採点しない
export function gradeQuiz(b, answer, gradeExpr) {
  if (b.form === 'choice') return { ok: Number(answer) === b.answer };
  if (b.form === 'truefalse') return { ok: (answer === true || answer === 'true') === b.answer };
  if (!gradeExpr) return { ok: null };
  return gradeExpr(b.answer, String(answer ?? ''));
}

export function explanationHTML(ex) {
  const st = ex.review && ex.review.status === 'human-checked'
    ? `<span class="chip ex-rv ok">人が確認済み（${esc(ex.review.human.by)}・${esc(ex.review.human.at)}）</span>`
    : '<span class="chip ex-rv draft">AI 作成・人による確認待ち</span>';
  const body = ex.blocks.map(b => KNOWN_BLOCKS.has(b.type) ? blockHTML(b, ex) : `<p class="muted ex-unknown" data-type="${esc(b.type)}">この版では表示できない要素（${esc(b.type)}）があります。</p>`).join('\n');
  return `<section class="ex" data-pid="${esc(ex.problemId)}" aria-label="構造化解説">
    <div class="ex-head">${st}<span class="muted small">構造化解説 第 ${ex.version} 版</span></div>
    ${body}
  </section>`;
}

// 描いたあとに：数式（ctx.math）・図のラベル（ctx.tex）・グラフ（plot.js）・既存の物理図（ctx.mountDiagram）
export function mountExplanation(root, ex, ctx) { return mountBlocks(root, ex.blocks, ctx); }

// 学習コンテンツ・構造化解説の共通：描いたあとの処理。ctx に加えて任意で
//   gradeExpr(answerSpec, text) → {ok}：式の理解度チェックの採点　onQuiz(id, ok)：チェックに答えたとき
//   cardHTML(ref) → Promise<{title, html} | null>：カードの参照を開いたときの中身（無ければ「カードを開く」のリンクのまま）
export function mountBlocks(root, blocks, ctx) {
  const plots = [];
  root.querySelectorAll('.exfig-label').forEach(el => ctx.tex(el, el.dataset.tex));
  const all = [];
  const walk = (bs) => { for (const b of bs || []) { all.push(b); if (b.type === 'aside') walk(b.blocks); } };
  walk(blocks);
  for (const b of all) {
    if (b.type === 'plot') plots.push(mountPlot(root, b));
    if (b.type === 'quiz') mountQuiz(root, b, ctx);
    if (b.type === 'card' && ctx.cardHTML) mountCard(root, b, ctx);
    if (b.type === 'graph') {
      const host = root.querySelector(`.ex-plot[data-graph="${CSS.escape(b.id)}"]`);
      if (!host) continue;
      const pl = new SeriesPlot(host, { height: 270, padTop: 50, xlab: axisText(b.xAxis), ylab: axisText(b.yAxis), aria: b.alt });
      const data = graphData(b);
      host.dataset.xlab = axisText(b.xAxis); host.dataset.ylab = axisText(b.yAxis); host.dataset.series = String(data.length);
      pl.set(data, { marks: b.marks || [], xlab: axisText(b.xAxis), ylab: axisText(b.yAxis), range: { x: [b.xAxis.min, b.xAxis.max], y: [b.yAxis.min, b.yAxis.max] } });
      plots.push(pl);
    }
    if (b.type === 'diagram' && b.ref && ctx.mountDiagram) {
      const el = root.querySelector(`.ex-diagram[data-ref="${CSS.escape(b.ref)}"]`);
      if (el) ctx.mountDiagram(b.ref, el);
    }
  }
  ctx.math(root);
  // 広い式を縮める処理は、KaTeX のフォントが読み込まれてから測り直す（読み込み前は幅を小さく見積もり、縮めずに画面からはみ出す）
  //   fonts.ready は KaTeX のフォントの読み込みが始まる前に済んでしまうことがあるので、loadingdone と少しあとにも測り直す
  if (ctx.fit && typeof document !== 'undefined') {
    const refit = () => { if (root.isConnected) ctx.fit(root); };
    if (document.fonts) {
      if (document.fonts.ready) document.fonts.ready.then(refit);
      document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', refit);
    }
    setTimeout(refit, 800); setTimeout(refit, 2000);
  }
  return () => plots.forEach(p => p && p.destroy());
}

// 操作できるグラフ：graph.js の Graph に式を入れ、params ごとにスライダーを作る
function mountPlot(root, b) {
  const host = root.querySelector(`.lx-plot[data-plot="${CSS.escape(b.id)}"]`);
  if (!host) return null;
  const g = new Graph(host, {});
  const [xmin, xmax, ymin, ymax] = b.view;
  g.setView({ xmin, xmax, ymin, ymax, free: true });
  g.setExpressions(b.exprs.map(src => ({ src })));
  const bar = host.parentElement.querySelector('.lx-sliders');
  for (const [k, a] of Object.entries(b.params || {})) {
    const [v, lo, hi, step] = a;
    g.setParam(k, v);
    const lab = document.createElement('label');
    lab.className = 'lx-slider';
    lab.innerHTML = `<span class="lx-sname">${esc(k)}</span><input type="range" min="${lo}" max="${hi}" step="${step || (hi - lo) / 100}" value="${v}" aria-label="${esc(k)}"><output>${v}</output>`;
    const inp = lab.querySelector('input'), out = lab.querySelector('output');
    inp.addEventListener('input', () => { const x = Number(inp.value); out.textContent = String(+x.toPrecision(4)); g.setParam(k, x); });
    bar.appendChild(lab);
  }
  return g;
}

function mountQuiz(root, b, ctx) {
  const box = root.querySelector(`.lx-quiz[data-quiz="${CSS.escape(b.id)}"]`);
  if (!box) return;
  const verdict = box.querySelector('.lx-verdict'), expl = box.querySelector('.lx-explain');
  const show = (r, btn) => {
    if (r.ok === null) { verdict.textContent = r.error || 'この答えは自動で採点できません'; return; }
    verdict.textContent = r.ok ? '正解' : (r.error && r.syntax ? r.error : '違います');
    verdict.className = `lx-verdict ${r.ok ? 'ok' : 'ng'}`;
    box.querySelectorAll('.lx-opt').forEach(x => x.classList.remove('picked'));
    if (btn) btn.classList.add('picked');
    if (!(r.error && r.syntax)) { expl.hidden = false; if (ctx.onQuiz) ctx.onQuiz(b.id, r.ok); }
  };
  box.querySelectorAll('.lx-opt').forEach(btn => btn.addEventListener('click', () => show(gradeQuiz(b, btn.dataset.i), btn)));
  const go = box.querySelector('.lx-go'), inp = box.querySelector('.lx-in');
  if (go) {
    const run = () => show(gradeQuiz(b, inp.value, ctx.gradeExpr));
    go.addEventListener('click', run);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
  }
}

function mountCard(root, b, ctx) {
  const el = root.querySelector(`.lx-cardref[data-card="${CSS.escape(b.ref)}"]`);
  if (!el) return;
  ctx.cardHTML(b.ref).then((c) => {
    if (!c) return;
    el.querySelector('.lx-cardtitle').textContent = c.title;
    el.addEventListener('toggle', () => {
      const body = el.querySelector('[data-card-body]');
      if (!el.open || body.dataset.done) return;
      body.dataset.done = '1';
      body.innerHTML = c.html + `<p class="muted small"><a href="#card=${encodeURIComponent(b.ref)}">カードの画面で開く ›</a></p>`;
      ctx.math(body);
    });
  }).catch(() => {});
}
