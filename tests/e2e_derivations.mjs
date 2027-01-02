// 導出物理とその対象のカードを、全件で通す（v0.22.1〜、Phase 4）：全導出の 7 段の画面・正しく答えると「導出できた」・
// 全カードの画面・答えを見たあとの「導出の道筋」から同じ ID の導出物理へ・スマホ／PC・ダーク・学習記録への非干渉
import { readFileSync, readdirSync } from 'node:fs';
import { chromium, startServer, openPage } from './ui_screens.mjs';

const srv = await startServer();
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const DERS = readdirSync('content/derivations').filter(f => f.endsWith('.json')).sort().map(f => JSON.parse(readFileSync(`content/derivations/${f}`, 'utf8')));
const CARDS = readdirSync('content/cards').filter(f => f.endsWith('.json')).sort().flatMap(f => JSON.parse(readFileSync(`content/cards/${f}`, 'utf8')).cards);
const V18 = JSON.parse(readFileSync('content/derivations.json', 'utf8')).items;
const SHOWN = new Set(JSON.parse(readFileSync('data/derivations.json', 'utf8')).items.map(x => x.id));   // 「導く」問題が公開中の項目だけがアプリの道筋に出る
const chipOk = (rv, chip) => (rv.status === 'human-checked' ? /人が確認済み/.test(chip) : /AI 作成・人による確認待ち/.test(chip));

try {
  for (const [label, vp, scheme] of [['スマホ', { width: 375, height: 812 }, 'light'], ['PC・ダーク', { width: 1280, height: 900 }, 'dark']]) {
    const { ctx, page } = await openPage(browser, { viewport: vp, scheme });
    await page.goto(srv.url + '#today'); await wait(page, 1200);
    const before = await page.evaluate(() => [localStorage.getItem('lemma-physics.v1')]);
    for (const dv of DERS) {
      await page.goto(srv.url + '#der=' + dv.id); await page.waitForSelector('.lx-der'); await wait(page, 900);
      const m = await page.evaluate(() => ({ h: document.documentElement.scrollWidth > innerWidth, ke: document.querySelectorAll('.lx-page .katex-error').length, un: document.querySelectorAll('.lx-page .ex-unknown').length, steps: document.querySelectorAll('.lx-der h2 .lx-step, .lx-solution .lx-step').length,
        optOver: [...document.querySelectorAll('.lx-opt')].filter(b => { const r = b.getBoundingClientRect(); return [...b.querySelectorAll('.katex')].some(q => { const k = q.getBoundingClientRect(); return k.top < r.top - 1 || k.bottom > r.bottom + 1; }); }).length,
        wide: [...document.querySelectorAll('.lx-page .katex-display')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible').length,
        chip: document.querySelector('.lx-page .ex-head')?.innerText || '', h1: document.querySelector('.lx-page h1')?.innerText }));
      ok(!m.h && m.ke === 0 && m.un === 0 && m.optOver === 0 && m.wide === 0 && m.steps === 7 && m.h1 === dv.name && chipOk(dv.review, m.chip), `${label} 導出 ${dv.id}：7 段・題・確認の状態・はみ出し／数式の誤りなし（${JSON.stringify(m)}）`);
      // 正しく答え、必須のチェックポイントをつける → 「導出できた」。完全な導出の段の数
      await page.locator(`.lx-quiz[data-quiz="pick"] .lx-opt[data-i="${dv.pick.answer}"]`).click();
      await page.locator(`.lx-quiz[data-quiz="key"] .lx-opt[data-i="${dv.key.answer}"]`).click();
      for (const c of dv.checkpoints.filter(c => c.required)) await page.locator(`.lx-checks input[data-ck="${c.id}"]`).check();
      await page.click('.lx-judge'); await wait(page, 250);
      ok(/導出できました/.test(await page.locator('.lx-verdictbox').innerText()), `${label} 導出 ${dv.id}：正しい方針・要所の式・必須のチェックで「導出できた」`);
      const nSteps = dv.solution.filter(b => b.type === 'derivation').reduce((s, b) => s + b.steps.length, 0);
      await page.locator('.lx-solution').evaluate(d => { d.open = true; }); await wait(page, 200);
      ok(await page.locator('.lx-solution .ex-dstep, .lx-solution li').count() >= nSteps, `${label} 導出 ${dv.id}：完全な導出 ${nSteps} 段`);
    }
    for (const c of CARDS) {
      await page.goto(srv.url + '#card=' + c.id); await wait(page, 900);
      const m = await page.evaluate(() => ({ h: document.documentElement.scrollWidth > innerWidth, ke: document.querySelectorAll('.lx-page .katex-error').length, un: document.querySelectorAll('.lx-page .ex-unknown').length, h1: document.querySelector('.lx-page h1')?.innerText, chip: document.querySelector('.lx-page .ex-head')?.innerText || '', quiz: document.querySelectorAll('.lx-quiz').length }));
      ok(!m.h && m.ke === 0 && m.un === 0 && m.h1 === c.title && chipOk(c.review, m.chip) && m.quiz === (c.checks || []).length, `${label} カード ${c.id}（${JSON.stringify(m)}）`);
    }
    const after = await page.evaluate(() => [localStorage.getItem('lemma-physics.v1')]);
    ok(JSON.stringify(before) === JSON.stringify(after), `${label}：導出・カードを開いて答えても学習記録は変わらない`);
    ok(page.errors.length === 0, `${label}：画面のエラーなし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }
  // 答えを見たあとの「導出の道筋」から、同じ ID の導出物理（v18: true）へ
  const linked = DERS.filter(d => d.v18 && SHOWN.has(d.id));
  console.log(`  導出の道筋に出る書き直し：${linked.map(d => d.id).join('・') || 'なし（「導く」問題が公開中の項目をまだ書き直していない）'}`);
  for (const dv of linked) {
    const pid = [...dv.stages.apply, ...dv.stages.extend, ...dv.stages.limits][0];
    if (!pid) continue;
    const { ctx, page } = await openPage(browser, { viewport: { width: 390, height: 844 } });
    await page.goto(srv.url + '#ids=' + pid); await wait(page, 2000);
    await page.locator('#conf button').nth(1).click();
    for (const el of await page.locator('#inputs input').all()) await el.fill('0');
    if (await page.locator('#judge').count()) { await page.click('#judge'); await wait(page, 400); }
    if (await page.locator('#giveup').count()) { await page.click('#giveup'); }
    await wait(page, 2200);
    const old = V18.find(x => x.id === dv.id);
    await page.locator('#pderiv details.pderiv').filter({ hasText: old.name }).first().evaluate(d => { d.open = true; });
    const a = page.locator(`#pderiv a[href="#der=${dv.id}"]`);
    ok(await a.count() === 1 && (dv.review.status === 'human-checked' || /人の確認前/.test(await a.locator('xpath=..').innerText())), `導出の道筋（${pid}）から ${dv.id} の導出物理への入口と確認の状態`);
    await a.click(); await wait(page, 1500);
    ok((await page.evaluate(() => location.hash)) === '#der=' + dv.id && (await page.locator('.lx-page h1').innerText()) === dv.name, `入口から ${dv.id} の画面へ`);
    ok(page.errors.length === 0, `導出の道筋：画面のエラーなし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }
} finally { await browser.close(); srv.close(); }
console.log(`導出物理とカード（全件）：${pass} 件合格、${fail} 件失敗`);
process.exit(fail ? 1 : 0);
