// v0.16 制作・確認環境（tools/author_server.mjs・author/templates.js）の単体テスト。本物の content/ は触らない（一時フォルダに写して使う）
//   守ること：確認の状態は「人の確認」の API からしか変わらない・確認済みの中身を変えたら確認が外れる・
//            検査に通らないもの（【要記入】が残るもの）は content/ に入らない・別のサイトからの書き込みを断る・content/ と private/ は配らない
import { mkdtempSync, cpSync, symlinkSync, mkdirSync, readFileSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createAuthorServer, formatJSON } from '../tools/author_server.mjs';
import { skeleton, BLOCKS, FIGURES, GRAPHS, insertBlock, moveBlock, removeBlock, uniqueId } from '../author/templates.js';
import { validateExplanation, texErrors, PLACEHOLDER } from '../js/explain/validate.js';
import { layoutFigure } from '../js/explain/figure.js';
import { loadContext } from '../tools/check_explanations.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const katex = createRequire(import.meta.url)(join(ROOT, 'vendor', 'katex.min.js'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// ---------------------------------------------------------------- テンプレート
{
  const ctx = loadContext();
  let ex = skeleton('PM-03-001', '題', 'テスト');
  ok(ex.review.status === 'ai-draft' && ex.review.human === null, '骨組みは ai-draft・human=null');
  const sk = validateExplanation(ex, ctx.schema, ctx);
  ok(sk.length > 0 && sk.every(e => e.msg.includes(PLACEHOLDER)), `骨組みの誤りは【要記入】だけ（${sk.length} 件）＝そのままでは公開できない`);
  for (const k in BLOCKS) ex = insertBlock(ex, BLOCKS[k]()).ex;
  for (const k in FIGURES) {
    const b = FIGURES[k].make(), L = layoutFigure(b.figure);
    ok(L.warnings.length === 0 && L.svg.every(s => !/NaN|Infinity|undefined/.test(s)), `図の見本「${FIGURES[k].name}」：警告なし・数値は有限 ${L.warnings.join(' / ')}`);
    ex = insertBlock(ex, b).ex;
  }
  for (const k in GRAPHS) ex = insertBlock(ex, GRAPHS[k].make()).ex;
  const errs = validateExplanation(ex, ctx.schema, ctx);
  ok(errs.filter(e => !e.msg.includes(PLACEHOLDER)).length === 0, 'ブロック 14 種・図・グラフの見本をすべて入れても、【要記入】以外の誤りなし ' + JSON.stringify(errs.filter(e => !e.msg.includes(PLACEHOLDER)).slice(0, 2)));
  ok(texErrors(ex, katex).errors.length === 0, '見本の数式はすべて KaTeX で描ける');
  ok(new Set(ex.blocks.map(b => b.id)).size === ex.blocks.length, '入れたブロックの id は重ならない');
  ok(uniqueId({ blocks: [{ id: 'a' }, { id: 'a-2' }] }, 'a') === 'a-3', 'id の付け直し');
  const m = moveBlock({ blocks: [{ id: 'a' }, { id: 'b' }] }, 0, 1);
  ok(m.blocks.map(b => b.id).join() === 'b,a' && removeBlock(m, 0).blocks.map(b => b.id).join() === 'a' && moveBlock(m, 0, -1) === m, '並べ替えと削除');
  // サイクルの見本は過程の式を満たす（検査が通る＝cycleProblems が空）
  ok(['carnot', 'otto'].every(k => validateExplanation({ ...skeleton('PM-03-001', 't', 'a'), blocks: [FIGURES[k].make()] }, ctx.schema, ctx).every(e => e.msg.includes(PLACEHOLDER))), 'カルノー・オットーの見本は過程の式と整合');
}

// ---------------------------------------------------------------- サーバー（一時フォルダ）
const tmp = mkdtempSync(join(tmpdir(), 'spinoza-author-'));
const content = join(tmp, 'content'); mkdirSync(content);
for (const f of ['schema', 'explanations', 'diagrams.json']) cpSync(join(ROOT, 'content', f), join(content, f), { recursive: true });
symlinkSync(join(ROOT, 'content/problems'), join(content, 'problems'));
const priv = join(tmp, 'private');
const logOf = () => (existsSync(join(ROOT, 'content/explanation_review_log.jsonl')) ? readFileSync(join(ROOT, 'content/explanation_review_log.jsonl'), 'utf8') : '');
const realLog0 = logOf();
const srv = createAuthorServer({ content, privateDir: priv });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, headers = {}) => {
  const r = await fetch(base + path, { method, headers: body !== undefined ? { 'Content-Type': 'application/json', ...headers } : headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let d = {}; try { d = await r.json(); } catch (e) { /* */ }
  return { status: r.status, ...d };
};
const file = (pid) => join(content, 'explanations', pid + '.json');
const fill = (ex) => JSON.parse(JSON.stringify(ex).replaceAll(PLACEHOLDER, ''));   // 機械的に埋める（テストのためだけ）
try {
  const L = await call('GET', '/api/explanations');
  const nEx = readdirSync(join(ROOT, 'content/explanations')).filter(f => f.endsWith('.json')).length;
  const onDisk = (pid) => JSON.parse(readFileSync(join(ROOT, 'content/explanations', pid + '.json'), 'utf8')).review;
  ok(L.items.length === nEx && L.items.every(x => x.status === onDisk(x.pid).status && (x.status === 'human-checked') === !!x.human && x.errors === 0), `一覧：${nEx} 件、確認の状態はファイルのとおり・誤り 0`);
  // 静的に出すものの制限
  for (const p of ['/content/explanations/ME-01-003.json', '/private/sources.json', '/author/../content/meta.json', '/tools/author_server.mjs', '/%2e%2e/%2e%2e/etc/passwd'])
    ok((await fetch(base + p)).status === 404, `出さない：${p}`);
  ok((await fetch(base + '/author/')).status === 200 && (await fetch(base + '/js/explain/render.js')).status === 200, '制作画面とアプリの描画のコードは出す');
  // 書き込みの守り
  ok((await call('POST', '/api/draft', { pid: 'ME-01-003', text: 'x' }, { Origin: 'https://evil.example' })).status === 403, '別のサイトからの書き込みは 403');
  ok((await fetch(base + '/api/draft', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status === 415, 'JSON 以外の書き込みは 415');
  ok((await call('GET', '/api/problem?pid=ME-01-003')).q.length > 20, '問題文を返す');

  // ---- 新しく作る → 下書きだけ（content/ には入らない）
  const pid = 'PM-03-006';
  ok((await call('POST', '/api/new', { pid, author: '' })).status === 400, '作成者が空なら作らない');
  const n = await call('POST', '/api/new', { pid, author: 'テスト作成者' });
  ok(n.status === 200 && !existsSync(file(pid)) && existsSync(join(priv, 'drafts/explanations', pid + '.json')), '骨組みは private/drafts に置き、content/ には入れない');
  ok((await call('POST', '/api/new', { pid, author: 'x' })).status === 409, '下書きがあれば二重に作らない');
  ok((await call('POST', '/api/new', { pid: 'ZZ-99-999', author: 'x' })).status === 404, '無い問題には作らない');
  const s0 = await call('POST', '/api/save', { pid, text: n.text, base: null });
  ok(s0.status === 422 && s0.errors.some(e => e.msg.includes(PLACEHOLDER)) && !existsSync(file(pid)), '【要記入】が残るうちは保存しない（422）');
  // 中身を埋め、確認済みと偽って送る → 確認の状態はサーバーが ai-draft に戻す
  const filled = fill(JSON.parse(n.text));
  filled.title = '題'; filled.review = { status: 'human-checked', author: 'テスト作成者', human: { by: '偽', at: '2026-01-01' } };
  filled.blocks.find(b => b.type === 'calculation').result = '結果'; filled.blocks.find(b => b.type === 'calculation').steps[0].reason = '根拠';
  for (const b of filled.blocks) for (const k of Object.keys(b)) if (b[k] === '') b[k] = '内容';
  for (const b of filled.blocks) { if (b.items) b.items.forEach(i => { if (!i.text) i.text = '内容'; }); for (const k of ['points', 'criteria']) if (b[k]) b[k] = b[k].map(x => x || '内容'); }
  const s1 = await call('POST', '/api/save', { pid, text: JSON.stringify(filled), base: null });
  const saved1 = existsSync(file(pid)) && JSON.parse(readFileSync(file(pid), 'utf8'));
  ok(s1.status === 200 && s1.created && saved1.review.status === 'ai-draft' && saved1.review.human === null && saved1.version === 1, 'はじめての保存：送られた「確認済み」は使わず ai-draft・human=null・版 1 ' + (s1.error || '') + JSON.stringify(s1.errors || []).slice(0, 300));
  ok(readFileSync(file(pid), 'utf8') === formatJSON(saved1), '保存の形は決まった整形（1 文字字下げ・最後に改行）');
  ok(!existsSync(join(priv, 'drafts/explanations', pid + '.json')) && readdirSync(join(priv, 'drafts/explanations')).some(f => f.startsWith(pid + '.saved-')), '公開できたら下書きは消さずに脇へ（.bak）');

  // ---- 既存の解説：base の違い・確認の偽装
  const e0 = await call('GET', '/api/explanation?pid=ME-01-003');
  ok((await call('POST', '/api/save', { pid: 'ME-01-003', text: e0.text, base: 'deadbeef0000' })).status === 409, '開いたあとでファイルが変わっていたら上書きしない（409）');
  const fake = JSON.parse(e0.text); fake.review = { status: 'human-checked', author: 'x', human: { by: '私', at: '2026-12-19' } };
  const s2 = await call('POST', '/api/save', { pid: 'ME-01-003', text: JSON.stringify(fake), base: e0.hash });
  const after2 = JSON.parse(readFileSync(file('ME-01-003'), 'utf8'));
  ok(s2.status === 200 && after2.review.status === 'ai-draft' && after2.review.human === null && after2.review.author === 'AI（Claude）' && after2.version === 1, '保存で確認の状態は変えられない（中身が同じなら版も同じ）');
  const broken = JSON.parse(e0.text); broken.blocks[1].type = 'nosuch';
  const s3 = await call('POST', '/api/save', { pid: 'ME-01-003', text: JSON.stringify(broken), base: s2.hash });
  ok(s3.status === 422 && s3.errors.length > 0, '検査に通らない変更は保存しない（422）');
  ok((await call('POST', '/api/save', { pid: 'ME-01-003', text: '{', base: s2.hash })).status === 422, '読めない JSON は 422');

  // ---- 人の確認
  const h = s2.hash;
  const rv = (o) => call('POST', '/api/review', { pid: 'ME-01-003', action: 'check', by: '島田', confirm: true, hash: h, ...o });
  ok((await rv({ confirm: false })).status === 400, '「全ブロックを読んだ」の印が無ければ確認しない');
  ok((await rv({ by: '  ' })).status === 400, '名前が空なら確認しない');
  for (const by of ['AI', 'Claude', 'ai checker', 'ＡＩ', 'AI（Claude）']) ok((await rv({ by })).status === 400, `AI の名前（${by}）では確認しない`);
  ok((await rv({ by: 'Aiko', hash: 'x' })).status === 409, '「Aiko」のような人の名前は AI と見なさない（ここでは hash の違いで止まる）');
  ok((await rv({ hash: 'x' })).status === 409, '読んだものとファイルが違えば確認しない');
  const c1 = await rv({ note: '図の数値を確かめた' });
  const after3 = JSON.parse(readFileSync(file('ME-01-003'), 'utf8'));
  ok(c1.status === 200 && after3.review.status === 'human-checked' && after3.review.human.by === '島田' && /^\d{4}-\d\d-\d\d$/.test(after3.review.human.at) && after3.review.human.note === '図の数値を確かめた', '人の名前・印・同じ中身なら確認済みにする（日付とメモつき）');
  const log1 = readFileSync(join(content, 'explanation_review_log.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  ok(log1.some(r => r.pid === 'ME-01-003' && r.action === 'check' && r.by === '島田'), '確認の記録を残す');
  ok((await call('POST', '/api/review', { pid: 'ME-01-003', action: 'check', by: '島田', confirm: true, hash: c1.hash })).status === 409, '確認済みを二重に確認しない');
  // 確認済みの中身を変える → 確認を外すと明示しないと保存しない
  const edited = JSON.parse(c1.text); edited.blocks[1].text += '（追記）';
  const s4 = await call('POST', '/api/save', { pid: 'ME-01-003', text: JSON.stringify(edited), base: c1.hash });
  ok(s4.status === 409 && s4.needReset && JSON.parse(readFileSync(file('ME-01-003'), 'utf8')).review.status === 'human-checked', '確認済みの中身を変える保存は、確認を外すと明示するまで止める');
  const s5 = await call('POST', '/api/save', { pid: 'ME-01-003', text: JSON.stringify(edited), base: c1.hash, resetReview: true });
  const after5 = JSON.parse(readFileSync(file('ME-01-003'), 'utf8'));
  ok(s5.status === 200 && after5.review.status === 'ai-draft' && after5.review.human === null && after5.version === 2, '確認を外して保存：ai-draft に戻り、版が上がる');
  // 確認の途中経過（v0.17.6）：記録に残すだけで、確認の状態もファイルも変えない
  {
    const before = readFileSync(file('WV-01-010'), 'utf8'), h0 = (await call('GET', '/api/explanation?pid=WV-01-010')).hash;
    const pg = (o) => call('POST', '/api/review', { pid: 'WV-01-010', action: 'progress', by: '島田', done: ['図'], pending: ['スマホ幅'], hash: h0, ...o });
    ok((await pg({ by: '' })).status === 400 && (await pg({ by: 'AI' })).status === 400, '途中経過：名前が要り、AI の名前は断る');
    ok((await pg({ done: [] })).status === 400 && (await pg({ pending: [] })).status === 400, '途中経過：確かめた項目とまだの項目の両方が要る（全部そろったら check）');
    ok((await pg({ hash: 'x' })).status === 409, '途中経過：読んだものとファイルが違えば記録しない');
    const p1 = await pg({ note: 'テスト' });
    const lg = readFileSync(join(content, 'explanation_review_log.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)).at(-1);
    ok(p1.status === 200 && p1.review.status === 'ai-draft' && readFileSync(file('WV-01-010'), 'utf8') === before, '途中経過：確認の状態もファイルも変えない');
    ok(lg.action === 'progress' && lg.by === '島田' && lg.done.join() === '図' && lg.pending.join() === 'スマホ幅' && lg.version === JSON.parse(before).version, '途中経過：確かめた項目・まだの項目・版を記録に残す');
  }
  // 確認の取り消し
  const c2 = await call('POST', '/api/review', { pid: 'ME-01-003', action: 'check', by: '島田', confirm: true, hash: s5.hash });
  ok((await call('POST', '/api/review', { pid: 'ME-01-003', action: 'revoke', by: '', hash: c2.hash })).status === 400, '取り消す人の名前が要る');
  const r1 = await call('POST', '/api/review', { pid: 'ME-01-003', action: 'revoke', by: '島田', note: '図を直す', hash: c2.hash });
  ok(r1.status === 200 && r1.review.status === 'ai-draft' && r1.review.human === null, '確認を取り消すと確認待ちに戻る');
  const log2 = readFileSync(join(content, 'explanation_review_log.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  ok(['create', 'check', 'revoke-by-edit', 'revoke'].every(a => log2.some(r => r.action === a)), '記録：作成・確認・編集による取り消し・取り消し');
  // 本物の content/ は変わっていない
  ok(JSON.parse(readFileSync(join(ROOT, 'content/explanations/ME-01-003.json'), 'utf8')).review.status === 'ai-draft' && !existsSync(join(ROOT, 'content/explanations/PM-03-006.json')) && logOf() === realLog0, 'テストは本物の content/ を変えない（解説・確認の記録）');
} finally { srv.close(); }

// ---------------------------------------------------------------- 配信に入らない
{
  const dist = readFileSync(join(ROOT, 'tools/build_dist.py'), 'utf8');
  const dirs = /^DIRS = \[([^\]]*)\]/m.exec(dist)[1];
  ok(!/author/.test(dirs) && !/author/.test(/^PAGES = \[([^\]]*)\]/m.exec(dist)[1]), '制作画面（author/）は配信用 dist/ に入らない');
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  ok(!/author\//.test(sw), 'Service Worker のファイル一覧にも入らない');
}

console.log(`author: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
