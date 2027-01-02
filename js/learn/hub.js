// 「学ぶ」の入口（#learn・#learn=<分野>。v0.20.6〜 試作）：講義・学習カード・導出物理を、科目 → 分野 → 章の順に並べる
//   進み具合はこの端末だけの記録（spinoza.study.v1）から。「見た」と「理解した」を分けて出す
import { loadLearnIndex, loadLecture } from './lecture.js';
import { KIND_NAME } from './cards.js';
import { study, lectureProgress, cardProgress, derivationProgress } from './study.js';

export const FILE_VERSION = '0.22.0';
const DLV = ['基礎', '標準', '演習', '院試', '院試難関'];

export async function renderLearn(view, ctx, key) {
  const { esc } = ctx;
  view.innerHTML = '<div class="fade-in lx-page"><p class="muted">読み込み中…</p></div>';
  const idx = await loadLearnIndex();
  if (idx.offline) { view.innerHTML = '<div class="fade-in lx-page"><h1>学ぶ</h1><p>通信できないため一覧を読み込めませんでした。一度オンラインで開くと、オフラインでも使えます。</p></div>'; return; }
  const lectures = idx.lectures || [], cards = idx.cards || [], ders = idx.derivations || [];
  const S = study();
  const fieldsWith = new Set([...lectures.flatMap(l => l.fields), ...cards.flatMap(c => c.fields), ...ders.flatMap(d => d.fields)]);
  const warn = S.warning ? `<p class="lx-cerr small">${esc(S.warning)}</p>` : '';
  const note = `<p class="muted small">講義・カード・導出はすべて AI が作成しています。人が確認したものと確認待ちのものがあり、一覧と各画面に表示します。ここでの記録はこの端末だけに残り、同期・書き出しの対象ではありません。問題の学習記録には入らず、設定の「記録をすべて消す」でも消えません。</p>`;
  if (!key) {
    // 科目 → 分野（内容のある分野だけ）
    const bySubj = new Map();
    for (const f of fieldsWith) { const fi = ctx.fieldByKey[f]; if (!fi) continue; if (!bySubj.has(fi.subject)) bySubj.set(fi.subject, []); bySubj.get(fi.subject).push(f); }
    view.innerHTML = `<div class="fade-in lx-page"><div class="lx-body"><h1>学ぶ</h1>${warn}${note}
      ${[...bySubj].map(([subj, fs]) => `<h2>${esc(subj)}</h2><div class="c-list">${fs.sort().map(f => {
        const nl = lectures.filter(l => l.fields.includes(f)).length, nc = cards.filter(c => c.fields.includes(f)).length, nd = ders.filter(d => d.fields.includes(f)).length;
        return `<a class="c-row" href="#learn=${encodeURIComponent(f)}"><span class="c-row__body"><span class="c-row__title">${esc(ctx.fieldByKey[f].name)}</span><span class="c-row__desc">講義 ${nl}・カード ${nc}・導出 ${nd}</span></span><span class="c-row__chev" aria-hidden="true">›</span></a>`;
      }).join('')}</div>`).join('') || '<p>まだ内容がありません。</p>'}
      <h2>この端末の記録</h2>
      <p class="muted small">講義・カード・導出の記録 ${Object.keys(S.state.items).length} 件</p>
      <p><button type="button" class="btn lx-clear">この端末の講義・カード・導出の記録を消す</button> <button type="button" class="btn lx-clear2" hidden>本当に消す（元に戻せません）</button></p>
    </div></div>`;
    const b1 = view.querySelector('.lx-clear'), b2 = view.querySelector('.lx-clear2');
    b1.addEventListener('click', () => { b2.hidden = false; b2.focus(); });
    b2.addEventListener('click', () => { S.clear(); renderLearn(view, ctx, key); });
    return;
  }
  const fi = ctx.fieldByKey[key];
  if (!fi || !fieldsWith.has(key)) { view.innerHTML = `<div class="fade-in lx-page"><h1>学ぶ</h1><p>分野「${esc(key)}」の講義・カード・導出はまだありません。</p><p><a href="#learn">学ぶ（一覧）へ</a></p></div>`; return; }
  const ls = lectures.filter(l => l.fields.includes(key));
  // 講義の進み具合には講義の本体（学習目標と問い）が要る。開いたことのある講義だけ読む（キャッシュにある）
  const lprog = await Promise.all(ls.map(async (l) => { const it = S.get('lec', l.id); if (!it) return { seen: false }; const { lec } = await loadLecture(l.id); return lec ? lectureProgress(it, lec) : { seen: true }; }));
  const chapters = new Map();
  ls.forEach((l, i) => { const k = `${l.chapter.field}#${l.chapter.no}`; if (!chapters.has(k)) chapters.set(k, { ch: l.chapter, rows: [] }); chapters.get(k).rows.push([l, lprog[i]]); });
  const cs = cards.filter(c => c.fields.includes(key));
  const ds = ders.filter(d => d.fields.includes(key));
  const badge = (txt, ok) => `<span class="lx-badge${ok ? ' ok' : ''}">${txt}</span>`;
  const nUnd = cs.filter(c => cardProgress(S.get('card', c.id), (c.checks || []).length, c.checks).understood).length;
  view.innerHTML = `<div class="fade-in lx-page"><div class="lx-body">
    <p class="muted small"><a href="#learn">学ぶ</a>・${esc(fi.subject)}</p>
    <h1>${esc(fi.name)}</h1>${warn}${note}
    <h2>講義</h2>
    ${[...chapters.values()].map(({ ch, rows }) => `<h3 class="lx-ch">第 ${ch.no} 章　${esc(ch.title)}</h3><div class="c-list">${rows.map(([l, p]) => `<a class="c-row" href="#lec=${encodeURIComponent(l.id)}"><span class="c-row__body"><span class="c-row__title">${esc(l.title)}</span><span class="c-row__desc">約 ${l.minutes} 分${l.status === 'ai-draft' ? '・確認待ち' : ''}　${p.understood ? badge('目標をすべて確認', true) : p.done ? badge('最後まで読んだ') : p.seen ? badge('読みかけ') : ''}${p.goals ? ` <span class="muted small">目標 ${p.goalsOk}/${p.goals}</span>` : ''}</span></span><span class="c-row__chev" aria-hidden="true">›</span></a>`).join('')}</div>`).join('') || '<p class="muted">この分野の講義はまだありません。</p>'}
    <h2>学習カード</h2>
    <div class="c-list"><a class="c-row" href="#cards=${encodeURIComponent(key)}"><span class="c-row__body"><span class="c-row__title">カード ${cs.length} 枚</span><span class="c-row__desc">${[...new Set(cs.map(c => KIND_NAME[c.kind]))].join('・')}　${badge(`理解 ${nUnd}/${cs.length}`, cs.length > 0 && nUnd === cs.length)}</span></span><span class="c-row__chev" aria-hidden="true">›</span></a></div>
    <h2>導出物理</h2>
    <div class="c-list">${ds.map(d => { const p = derivationProgress(S.get('der', d.id)); return `<a class="c-row" href="#der=${encodeURIComponent(d.id)}"><span class="c-row__body"><span class="c-row__title">${esc(d.name)}</span><span class="c-row__desc">導出の難しさ：${DLV[d.dlv]}${d.status === 'ai-draft' ? '・確認待ち' : ''}　${p.done ? badge('導出できた', true) : p.tries ? badge(`答え合わせ ${p.tries} 回`) : ''}</span></span><span class="c-row__chev" aria-hidden="true">›</span></a>`; }).join('') || '<p class="muted">この分野の導出はまだありません。</p>'}</div>
    <h2>演習</h2>
    <div class="c-list"><a class="c-row" href="#practice=${encodeURIComponent(fi.subject)}"><span class="c-row__body"><span class="c-row__title">${esc(fi.subject)}の問題を解く</span><span class="c-row__desc">いつもの演習（問題の学習記録に残る）</span></span><span class="c-row__chev" aria-hidden="true">›</span></a></div>
  </div></div>`;
}
