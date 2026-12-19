// v0.17 制作 → ビルド → アプリの一致、と 301 件以上のときのオフライン（一時フォルダで。本物の content/・data/ は触らない）
//  A. 制作サーバーで既存の解説を直し、新しい解説を作って保存 → ビルドの関数（write_explanations）で data/x を作る →
//     整合の検査 → アプリ（catalog.js）が読んだものが保存したものと同じ・画面に直した文が出る
//  B. 解説が 320 件あるとき（オフライン用にまとめて入れる上限 300 を超える）：
//     インストールで全件は入れない／開いた解説はオフラインで再表示できる／開いていない解説はオフラインで「読めない」と出す（「無い」とは言わない）／
//     オンラインに戻ると読めてキャッシュに入る／一覧のハッシュが変わると古いキャッシュを消す
import { chromium, startServer } from './ui_screens.mjs';
import { mkdtempSync, mkdirSync, cpSync, symlinkSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createAuthorServer } from '../tools/author_server.mjs';
import { PLACEHOLDER } from '../js/explain/validate.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const wait = (p, ms) => p.waitForTimeout(ms);
const sha = (t) => createHash('sha1').update(t).digest('hex').slice(0, 10);
// アプリを出す一時フォルダ：data/x だけを差し替え、ほかは本物へのリンク
const appRoot = () => {
  const d = mkdtempSync(join(tmpdir(), 'spinoza-app-'));
  for (const f of readdirSync(ROOT)) if (!['data', '.git', 'node_modules', 'private', 'dist', 'content'].includes(f)) symlinkSync(join(ROOT, f), join(d, f));
  mkdirSync(join(d, 'data/x'), { recursive: true });
  for (const f of readdirSync(join(ROOT, 'data'))) if (f !== 'x') symlinkSync(join(ROOT, 'data', f), join(d, 'data', f));
  return d;
};
const INDEX = JSON.parse(readFileSync(join(ROOT, 'data/index.json'), 'utf8'));
const browser = await chromium.launch();
try {
  // ================================================================ A. 制作 → ビルド → アプリ
  {
    const tmp = mkdtempSync(join(tmpdir(), 'spinoza-pipe-'));
    const content = join(tmp, 'content'); mkdirSync(content);
    for (const f of ['schema', 'explanations', 'diagrams.json']) cpSync(join(ROOT, 'content', f), join(content, f), { recursive: true });
    symlinkSync(join(ROOT, 'content/problems'), join(content, 'problems'));
    const as = createAuthorServer({ content, privateDir: join(tmp, 'private') });
    await new Promise(r => as.listen(0, '127.0.0.1', r));
    const api = async (m, p, b) => (await fetch(`http://127.0.0.1:${as.address().port}${p}`, { method: m, headers: b ? { 'Content-Type': 'application/json' } : {}, body: b ? JSON.stringify(b) : undefined })).json();
    // 既存を直す
    const cur = await api('GET', '/api/explanation?pid=EM-04-006');
    const ed = JSON.parse(cur.text); ed.title += '（通し検査で直した）'; ed.blocks[1].text = '通し検査で書き換えた本文です。$Q=CV$';
    const s1 = await api('POST', '/api/save', { pid: 'EM-04-006', text: JSON.stringify(ed), base: cur.hash });
    // 新しく作る（骨組み → 埋めて保存）
    const n = await api('POST', '/api/new', { pid: 'PM-03-006', author: 'テスト' });
    const nx = JSON.parse(JSON.stringify(JSON.parse(n.text)).replaceAll(PLACEHOLDER, '通し検査'));
    const s2 = await api('POST', '/api/save', { pid: 'PM-03-006', text: JSON.stringify(nx), base: null });
    as.close();
    ok(s1.version === JSON.parse(cur.text).version + 1 && s2.created, '制作サーバーで直した解説と新しい解説を保存 ' + (s2.error || ''));
    // ビルド（本物のビルドの関数で、一時フォルダの data/x に書く）
    const app = appRoot();
    const py = `import sys; sys.path.insert(0, ${JSON.stringify(join(ROOT, 'tools'))}); import json, build_app_data as BA
from pathlib import Path
idx = json.loads(Path(${JSON.stringify(join(ROOT, 'data/index.json'))}).read_text(encoding='utf-8'))
BA.write_explanations(Path(${JSON.stringify(content)}), Path(${JSON.stringify(join(app, 'data'))}), idx['dataVersion'], {p['id'] for p in idx['problems']})`;
    const b = spawnSync('python3', ['-c', py], { encoding: 'utf8' });
    ok(b.status === 0, 'ビルドの関数で data/x を作る ' + b.stderr.slice(-200));
    const c = spawnSync('python3', [join(ROOT, 'tools/build_app_data.py'), '--check-x', join(app, 'data'), content], { encoding: 'utf8' });
    ok(c.status === 0, 'ビルドした data/x は保存した content と整合 ' + c.stdout.trim());
    const xi = JSON.parse(readFileSync(join(app, 'data/x/index.json'), 'utf8'));
    ok(Object.keys(xi.items).length === readdirSync(join(content, 'explanations')).filter(f => f.endsWith('.json')).length, '一覧に保存した全件（新しい 1 件を含む）');
    // アプリが読むもの＝保存したもの
    const srv = await startServer(app);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
    await page.goto(srv.url + '#ex=EM-04-006'); await wait(page, 2500);
    const same = await page.evaluate(async (ids) => { const m = await import('./js/catalog.js'); const out = {}; for (const id of ids) out[id] = await m.loadExplanation(id); return out; }, Object.keys(xi.items));
    const bad = Object.entries(same).filter(([id, ex]) => JSON.stringify(ex) !== JSON.stringify(JSON.parse(readFileSync(join(content, 'explanations', id + '.json'), 'utf8'))));
    ok(bad.length === 0, `アプリが読んだ ${Object.keys(same).length} 件の解説は、保存したファイルと同じ ${bad.map(b => b[0]).join(',')}`);
    ok(/通し検査で書き換えた本文です/.test(await page.locator('.ex').innerText()) && await page.locator('.ex .katex').count() > 0, '画面に直した本文（数式つき）が出る');
    await page.goto(srv.url + '#ex=PM-03-006'); await wait(page, 2000);
    ok(await page.locator('.ex').count() === 1 && /通し検査/.test(await page.locator('.ex').innerText()), '新しく作った解説も画面に出る');
    ok(/AI 作成・人による確認待ち/.test(await page.locator('.ex').innerText()), '確認待ちの表示のまま');
    ok(errs.length === 0, 'ページのエラーなし ' + errs.join(' / '));
    await ctx.close(); srv.close();
  }

  // ================================================================ B. 320 件のときのオフライン
  {
    const app = appRoot();
    const base = JSON.parse(readFileSync(join(ROOT, 'content/explanations/PM-03-001.json'), 'utf8'));
    const ids = INDEX.problems.map(p => p.id).filter(id => /^[A-Z]{2}-\d{2}-\d{3}$/.test(id)).slice(0, 320);
    const items = {};
    const writeOne = (pid, tag = '') => { const blocks = base.blocks.map((b, i) => (i === 1 ? { ...b, text: `合成の解説 ${pid}${tag}` } : b)); const t = JSON.stringify({ ...base, problemId: pid, blocks }); writeFileSync(join(app, 'data/x', pid + '.json'), t); items[pid] = sha(t); };
    for (const pid of ids) writeOne(pid);
    const writeIndex = () => writeFileSync(join(app, 'data/x/index.json'), JSON.stringify({ dataVersion: INDEX.dataVersion, schema: 'spinoza.explanation/1', layout: 'per-problem', items }));
    writeIndex();
    ok(ids.length === 320, '解説 320 件（上限 300 を超える）を用意');
    const [A, B] = [ids[5], ids[200]];
    const srv = await startServer(app);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
    const cachedX = () => page.evaluate(async () => { const c = await caches.open('spinoza-chunks'); return (await c.keys()).map(r => new URL(r.url)).filter(u => u.pathname.includes('/data/x/')).map(u => u.pathname.split('/').pop().replace('.json', '') + '?' + u.searchParams.get('h')); });
    await page.goto(srv.url + '#today');
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 }).catch(() => {});
    await page.reload(); await wait(page, 2500);
    ok(await page.evaluate(async () => !!(await caches.match('data/x/index.json'))), 'インストールで一覧はキャッシュする');
    ok((await cachedX()).length === 0, '300 件を超えるので、解説の本体はまとめて入れない（0 件）');
    await page.goto(srv.url + '#ex=' + A); await wait(page, 2500);
    ok(new RegExp(`合成の解説 ${A}`).test(await page.locator('.ex').innerText()), `オンラインで ${A} を開く`);
    ok(JSON.stringify(await cachedX()) === JSON.stringify([`${A}?${items[A]}`]), '開いた 1 件だけがキャッシュに入る');
    await ctx.setOffline(true);
    await page.goto(srv.url + '#today'); await page.goto(srv.url + '#ex=' + A); await page.reload(); await wait(page, 2500);
    ok(await page.locator('.ex').count() === 1 && new RegExp(`合成の解説 ${A}`).test(await page.locator('.ex').innerText()), 'オフライン：開いたことのある解説は再表示できる');
    await page.goto(srv.url + '#ex=' + B); await wait(page, 2500);
    ok(await page.locator('.ex').count() === 0 && await page.locator('.ex-unavail').count() === 1, 'オフライン：開いていない解説は「通信できないため読み込めない」と出す');
    ok(!/まだありません/.test(await page.locator('#view').innerText()), 'オフライン：解説があるのに「まだありません」とは言わない');
    ok((await cachedX()).length === 1, 'オフラインで開こうとしても、キャッシュは増えない・消えない');
    await ctx.setOffline(false);
    await page.goto(srv.url + '#today'); await page.goto(srv.url + '#ex=' + B); await wait(page, 2500);
    ok(new RegExp(`合成の解説 ${B}`).test(await page.locator('.ex').innerText()), 'オンラインに戻ると読める');
    ok((await cachedX()).sort().join() === [`${A}?${items[A]}`, `${B}?${items[B]}`].sort().join(), 'オンラインで開いた解説がキャッシュに加わる（2 件）');
    // A を書き換えて一覧のハッシュを変える → 一覧を取り直したとき古い A を消す
    const oldA = items[A]; writeOne(A, '（改訂）'); writeIndex();
    await page.reload(); await wait(page, 3000);
    const after = await cachedX();
    ok(!after.includes(`${A}?${oldA}`) && after.includes(`${B}?${items[B]}`), '一覧のハッシュが変わった解説の古いキャッシュを消し、ほかは残す');
    await page.goto(srv.url + '#ex=' + A); await wait(page, 2500);
    ok(/（改訂）/.test(await page.locator('.ex').innerText()) && (await cachedX()).includes(`${A}?${items[A]}`), '改訂した解説を読み直してキャッシュする');
    ok(errs.length === 0, 'ページのエラーなし ' + errs.slice(0, 2).join(' / '));
    await ctx.close(); srv.close();
  }
} finally { await browser.close(); }
console.log(`e2e_pipeline: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
