// 学習履歴の統合（v0.23.1〜、Phase 5）の通し操作：定着度の画面に講義・カード・導出の欄と分野の行が出る・
// 問題の演習の数字（解いた・完答率・習得）は変わらない・開いただけは数えない・カードのチェックに正解すると数が増える・
// 学習記録（lemma-physics.v1）は変わらない・「学ぶ」で消すと 0 に戻る・スマホ／PC・ダーク
import { readFileSync } from 'node:fs';
import { chromium, startServer, openPage } from './ui_screens.mjs';

const srv = await startServer();
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const IDX = JSON.parse(readFileSync('data/learn/index.json', 'utf8'));
const card = IDX.cards.find(c => c.id === 'parallel-axis');
const CARD = JSON.parse(readFileSync('content/cards/ME.json', 'utf8')).cards.find(c => c.id === 'parallel-axis');
const snap = (page) => page.evaluate(() => ({
  problems: [...document.querySelectorAll('.card-row')].map(r => r.querySelector('.muted')?.textContent).join('|'),
  solved: document.querySelector('#solvedline')?.textContent || '',
  stats: [...document.querySelectorAll('#learnsum .stat b')].map(b => b.textContent),
  rows: Object.fromEntries([...document.querySelectorAll('.lsum[data-lf]')].filter(e => !e.hidden).map(e => [e.dataset.lf, e.textContent])),
  hs: document.documentElement.scrollWidth > innerWidth,
}));

try {
  for (const [label, vp, scheme] of [['スマホ', { width: 375, height: 812 }, 'light'], ['PC・ダーク', { width: 1280, height: 900 }, 'dark']]) {
    const { ctx, page } = await openPage(browser, { viewport: vp, scheme });
    await page.goto(srv.url + '#map'); await page.waitForSelector('#learnsum h2'); await wait(page, 400);
    const before = await page.evaluate(() => localStorage.getItem('lemma-physics.v1'));
    let s = await snap(page);
    ok(s.stats.join(',') === `0/${IDX.lectures.length},0/${IDX.cards.length},0/${IDX.derivations.length}`, `${label}：講義・カード・導出の欄（${s.stats.join(',')}）`);
    ok(/問題の演習とは別に数えます/.test(await page.locator('#learnsum').innerText()) && /習得の判定には入りません/.test(await page.locator('#learnsum').innerText()), `${label}：演習とは別・この端末だけ・習得の判定に入らないことを書く`);
    ok(s.rows['ME-11'] && /カード 理解 0\/2/.test(s.rows['ME-11']) && /導出 できた 0\/1/.test(s.rows['ME-11']), `${label}：分野の行に講義・カード・導出の進み具合（ME-11：${s.rows['ME-11']}）`);
    ok(!s.hs, `${label}：横にはみ出さない`);
    const base = s;
    // カードを開いただけ → 理解に数えない
    await page.goto(srv.url + '#card=parallel-axis'); await wait(page, 1000);
    await page.goto(srv.url + '#map'); await page.waitForSelector('#learnsum h2'); await wait(page, 300);
    s = await snap(page);
    ok(s.stats[1] === `0/${IDX.cards.length}` && /開いたもの：講義 0・カード 1・導出 0/.test(await page.locator('#learnsum').innerText()), `${label}：開いただけは理解に数えない`);
    // 理解度チェックにすべて正解 → 1 増える。問題の演習の数字は変わらない
    await page.goto(srv.url + '#card=parallel-axis'); await wait(page, 1000);
    for (const q of CARD.checks) { await page.locator(`.lx-quiz[data-quiz="${q.id}"] .lx-opt[data-i="${q.answer}"]`).click(); await wait(page, 150); }
    await page.goto(srv.url + '#map'); await page.waitForSelector('#learnsum h2'); await wait(page, 300);
    s = await snap(page);
    ok(s.stats[1] === `1/${IDX.cards.length}` && /カード 理解 1\/2/.test(s.rows['ME-11']), `${label}：チェックにすべて正解でカード 1（${s.stats[1]}・${s.rows['ME-11']}）`);
    ok(s.problems === base.problems && s.solved === base.solved, `${label}：問題の演習の数字（解いた・完答率・復習）は変わらない`);
    ok((await page.evaluate(() => localStorage.getItem('lemma-physics.v1'))) === before, `${label}：問題の学習記録（lemma-physics.v1）は変わらない`);
    // 「学ぶ」で消すと 0 に戻る
    await page.goto(srv.url + '#learn'); await wait(page, 1000);
    await page.click('.lx-clear'); await page.click('.lx-clear2'); await wait(page, 300);
    await page.goto(srv.url + '#map'); await page.waitForSelector('#learnsum h2'); await wait(page, 300);
    s = await snap(page);
    ok(s.stats[1] === `0/${IDX.cards.length}` && /まだ記録がありません/.test(await page.locator('#learnsum').innerText()), `${label}：「学ぶ」で記録を消すと 0 に戻る`);
    ok(page.errors.length === 0, `${label}：画面のエラーなし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }
  // 一覧を読めない（オフラインで初めて開く）ときは、欄にそう書き、問題の演習の画面は壊れない
  {
    const { ctx, page } = await openPage(browser, { viewport: { width: 390, height: 844 } });
    await page.route('**/data/learn/index.json*', r => r.abort());
    await page.goto(srv.url + '#map'); await wait(page, 1500);
    ok(/一覧を読み込めませんでした/.test(await page.locator('#learnsum').innerText()) && await page.locator('.card-row').count() > 10, '一覧を読めないときは欄にそう書き、分野の行は今までどおり');
    const errs = page.errors.filter(e => !/Failed to load resource/.test(e));   // 止めた読み込みそのものの知らせは除く
    ok(errs.length === 0, `読めないとき：画面のエラーなし ${errs.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }
} finally { await browser.close(); srv.close(); }
console.log(`学習履歴の統合（定着度の画面）：${pass} 件合格、${fail} 件失敗`);
process.exit(fail ? 1 : 0);
