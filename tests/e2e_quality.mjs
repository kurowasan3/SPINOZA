// Phase 6 品質検証（v0.24.0〜）：講義・カード・導出・計算パネル・学ぶ・定着度の画面を、ほかのテストで測っていない条件で通す
//   1 表示：幅 320・768（タブレット）で、全画面の横のはみ出し・数式の誤り・式のはみ出し・画面のエラー。グラフのタブの切り替えが 1 行に並ぶ
//   2 オフライン：一度開いたカード・導出・学ぶ・計算パネル・定着度は、通信なしで開き直しても使える（Service Worker が持つ）
//   3 性能：起動時（今日の画面）に講義・カード・導出・計算のファイルを読まない。data/learn/index.json は gzip で 100 KB 以下
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium, startServer, openPage } from './ui_screens.mjs';

const srv = await startServer();
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const IDX = JSON.parse(readFileSync('data/learn/index.json', 'utf8'));
const FIELDS = [...new Set([...IDX.lectures, ...IDX.cards, ...IDX.derivations].flatMap(x => x.fields))].sort();
const measure = (page) => page.evaluate(() => ({
  h: document.documentElement.scrollWidth > innerWidth + 1,
  ke: document.querySelectorAll('.katex-error').length,
  wide: [...document.querySelectorAll('.katex-display')].filter(e => e.scrollWidth > e.clientWidth + 1 && !['auto', 'scroll'].includes(getComputedStyle(e).overflowX) && !['auto', 'scroll'].includes(getComputedStyle(e.parentElement).overflowX)).length,
  sw: (() => { const a = [...document.querySelectorAll('.app-switch a')].map(x => Math.round(x.getBoundingClientRect().top)); return a.length ? new Set(a).size : 1; })(),
}));

try {
  // ---------------------------------------------------------------- 1 表示（幅 320・768）
  const pages = ['#learn', ...FIELDS.map(f => '#learn=' + f), ...IDX.lectures.map(l => '#lec=' + l.id), ...IDX.cards.map(c => '#card=' + c.id), ...IDX.derivations.map(d => '#der=' + d.id), '#calc', '#map', '#lab=pendulum', '#graph'];
  for (const [label, vp, scheme] of [['幅 320', { width: 320, height: 640 }, 'light'], ['タブレット 768・ダーク', { width: 768, height: 1024 }, 'dark']]) {
    const { ctx, page } = await openPage(browser, { viewport: vp, scheme });
    const bad = [];
    for (const h of pages) {
      await page.goto(srv.url + h); await wait(page, h.startsWith('#lec') ? 1800 : 900);
      if (h === '#calc') { for (const id of ['cp-eom', 'cp-int', 'cp-eig']) await page.click(`.lx-calc[data-calc="${id}"] .lx-cgo`); await wait(page, 900); }
      const m = await measure(page);
      if (m.h || m.ke || m.wide || m.sw > 1) bad.push(`${h}:${JSON.stringify(m)}`);
    }
    ok(bad.length === 0, `${label}：${pages.length} 画面で横のはみ出し・数式の誤り・式のはみ出し・切り替えの段落ちなし ${bad.slice(0, 4).join(' / ')}`);
    ok(page.errors.length === 0, `${label}：画面のエラーなし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 2 オフライン
  {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await c.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
    await page.goto(srv.url + '#today'); await page.evaluate(() => navigator.serviceWorker.ready); await wait(page, 1500);
    await page.reload(); await wait(page, 1500);   // Service Worker が制御している状態にする
    const visit = ['#learn', '#learn=ME-09', '#card=kepler-period-law', '#der=kepler-third-law', '#calc', '#map'];
    for (const h of visit) { await page.goto(srv.url + h); await wait(page, 1500); }
    await page.click('.lx-calc[data-calc="cp-int"] .lx-cgo').catch(() => {});
    await page.goto(srv.url + '#calc'); await wait(page, 800);
    for (const id of ['cp-eom', 'cp-int', 'cp-eig']) await page.click(`.lx-calc[data-calc="${id}"] .lx-cgo`);
    await wait(page, 1500);   // 計算の部品（遅れて読むファイル）も一度読んでおく
    await c.setOffline(true);
    const res = {};
    for (const h of visit) {
      await page.goto(srv.url + h); await page.reload(); await wait(page, 1800);
      res[h] = await page.evaluate(() => ({ h1: document.querySelector('.lx-page h1, h1')?.innerText || '', ke: document.querySelectorAll('.katex-error').length, offline: /通信できない|読み込めませんでした/.test(document.body.innerText) }));
    }
    ok(!res['#learn'].offline && /学ぶ/.test(res['#learn'].h1), `オフライン：学ぶの一覧 ${JSON.stringify(res['#learn'])}`);
    ok(!res['#learn=ME-09'].offline, 'オフライン：分野の一覧');
    ok(res['#card=kepler-period-law'].h1 === 'ケプラーの第 3 法則' && res['#card=kepler-period-law'].ke === 0, `オフライン：一度開いたカード ${JSON.stringify(res['#card=kepler-period-law'])}`);
    ok(/ケプラーの第 3 法則を導く/.test(res['#der=kepler-third-law'].h1) && res['#der=kepler-third-law'].ke === 0, 'オフライン：一度開いた導出');
    ok(!res['#map'].offline && /定着度/.test(res['#map'].h1), 'オフライン：定着度の画面と講義・カード・導出の欄');
    await page.goto(srv.url + '#calc'); await page.reload(); await wait(page, 1500);
    for (const id of ['cp-eom', 'cp-int', 'cp-eig']) await page.click(`.lx-calc[data-calc="${id}"] .lx-cgo`);
    await wait(page, 1500);
    const outs = await page.evaluate(() => [...document.querySelectorAll('.lx-calc .lx-cout')].map(o => o.innerText.slice(0, 40)));
    ok(outs.length === 3 && outs.every(t => /計算/.test(t)) && !outs.some(t => /読めません|失敗/.test(t)), `オフライン：計算パネルの 3 種の計算が動く ${JSON.stringify(outs)}`);
    ok(errs.length === 0, `オフライン：画面のエラーなし ${errs.slice(0, 2).join(' / ')}`);
    await c.close();
  }

  // ---------------------------------------------------------------- 3 性能
  {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const page = await c.newPage(); const got = [];
    page.on('request', r => { const u = new URL(r.url()); if (u.origin === new URL(srv.url).origin) got.push(u.pathname); });
    await page.goto(srv.url + '#today'); await wait(page, 2500);
    const learnish = got.filter(p => /\/data\/learn\/|\/js\/learn\/|\/js\/calc\/(?!quad)/.test(p));   // js/calc/quad.js（グラフ）・js/phys/anim.js（ワークベンチ）・js/explain/（v0.15〜 の解説）は、起動時に読む画面の部品
    ok(learnish.length === 0, `起動時（今日の画面）に講義・カード・導出・学ぶ・計算パネルのデータと部品を読まない（${learnish.join(' ') || 'なし'}）`);
    await c.close();
  }
  const gz = gzipSync(readFileSync('data/learn/index.json')).length;
  ok(gz <= 100 * 1024, `data/learn/index.json は gzip で ${(gz / 1024).toFixed(1)} KB（100 KB 以下）`);
  const per = readdirSync('data/learn/der').map(f => gzipSync(readFileSync('data/learn/der/' + f)).length);
  ok(Math.max(...per) <= 30 * 1024, `導出 1 項目のファイルは gzip で最大 ${(Math.max(...per) / 1024).toFixed(1)} KB（30 KB 以下）`);
} finally { await browser.close(); srv.close(); }
console.log(`品質検証（表示・オフライン・性能）：${pass} 件合格、${fail} 件失敗`);
process.exit(fail ? 1 : 0);
