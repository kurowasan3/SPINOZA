// 構造化解説（spinoza.explanation/1）を描く
//   explanationHTML(ex) … HTML の文字列（数式は $…$ のまま。mountExplanation で KaTeX・グラフ・図のラベルを描く）
//   graphData(block)    … グラフの系列の数値（DOM を使わない。テストで値を確かめる）
//   simURL(block, pid)  … ワークベンチ（#lab）を開く URL。条件を引き継ぎ、from= で解説に戻れる
//   未対応のブロックは「この版では表示できない要素」と小さく出し、残りを表示する（全体を壊さない）
import { parse, compile } from '../parser.js';
import { figureHTML } from './figure.js';
import { SeriesPlot } from '../phys/plot.js';
import { KNOWN_BLOCKS } from './validate.js';

export const FILE_VERSION = '0.15.0';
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

function blockHTML(b, ex) {
  const id = `ex-${esc(ex.problemId)}-${esc(b.id)}`;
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
      <a class="btn primary ex-simlink" href="${esc(simURL(b, ex.problemId))}">物理ワークベンチで開く</a></div>`;
    case 'reference': return `<p class="ex-ref muted" id="${id}">参考：${b.href && /^https?:\/\//.test(b.href) ? `<a href="${esc(b.href)}" rel="noopener" target="_blank">${txt(b.text)}</a>` : txt(b.text)}</p>`;
  }
  return '';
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
export function mountExplanation(root, ex, ctx) {
  const plots = [];
  root.querySelectorAll('.exfig-label').forEach(el => ctx.tex(el, el.dataset.tex));
  for (const b of ex.blocks) {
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
  return () => plots.forEach(p => p.destroy());
}
