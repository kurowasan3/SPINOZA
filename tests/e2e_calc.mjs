// 計算パネルの画面（#calc、v0.21.1〜）の通し操作：3 種の計算（運動方程式＝記号計算、定積分・固有値＝数値計算）・
// 記号と数値の区別の表示・誤りの知らせ方・グラフのタブの切り替え・スマホ／PC・ダーク・学習記録と端末の記録への非干渉
import { chromium, startServer, openPage } from './ui_screens.mjs';

const srv = await startServer();
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const box = (id) => `.lx-calc[data-calc="${id}"]`;
const out = (page, id) => page.locator(`${box(id)} .lx-cout`).innerText();
const run = async (page, id) => { await page.click(`${box(id)} .lx-cgo`); await page.waitForFunction((s) => document.querySelector(s)?.textContent.trim(), `${box(id)} .lx-cout`, { timeout: 8000 }); await wait(page, 200); };

try {
  for (const [label, vp, scheme] of [['スマホ', { width: 375, height: 812 }, 'light'], ['スマホ・ダーク', { width: 390, height: 844 }, 'dark'], ['PC', { width: 1280, height: 900 }, 'light']]) {
    const { ctx, page } = await openPage(browser, { viewport: vp, scheme });
    await page.goto(srv.url + '#today'); await wait(page, 1200);
    const before = await page.evaluate(() => [localStorage.getItem('lemma-physics.v1'), localStorage.getItem('spinoza.study.v1')]);
    await page.goto(srv.url + '#calc'); await page.waitForSelector(box('cp-eig')); await wait(page);
    // 切り替え：3 つ目が「計算パネル」で、今の画面として示す。タブバーは「グラフ」
    const sw = await page.evaluate(() => [...document.querySelectorAll('.app-switch a')].map(a => [a.textContent.trim(), a.classList.contains('on'), a.getAttribute('aria-current')]));
    ok(sw.length === 3 && sw[2][0] === '計算パネル' && sw[2][1] && sw[2][2] === 'page' && !sw[0][1], `${label}：切り替えの 3 つ目が今の画面 ${JSON.stringify(sw)}`);
    ok(await page.evaluate(() => document.querySelector('.tabbar a.on')?.dataset.tab) === 'graph', `${label}：タブバーは「グラフ」`);
    ok((await page.locator('.lx-calcpage h2').allInnerTexts()).join('|') === '記号計算|数値計算', `${label}：記号計算と数値計算の見出しを分ける`);
    // 運動方程式（記号計算）
    await run(page, 'cp-eom');
    let t = await out(page, 'cp-eom');
    ok(/記号計算（厳密）・数値微分と照合済み/.test(t) && /運動方程式/.test(t), `${label}：運動方程式を出す`);
    // 定積分（数値計算）：初期値のガウス積分
    await run(page, 'cp-int');
    t = await out(page, 'cp-int');
    ok(/数値計算（近似）/.test(t) && /適応シンプソン法/.test(t) && /誤差の見積もり/.test(t) && !/記号計算/.test(t), `${label}：定積分は数値計算と表示し手法と誤差を添える`);
    ok(await page.locator(`${box('cp-int')} .katex`).count() > 0 && /1\.77241/.test(t), `${label}：∫_{-3}^{3} e^{-x²} dx ≈ 1.77241 ${t.slice(0, 80)}`);
    // 端に式
    await page.fill(`${box('cp-int')} .lx-cin`, 'sin(x)'); await page.fill(`${box('cp-int')} .lx-clo`, '0'); await page.fill(`${box('cp-int')} .lx-chi`, 'pi');
    await page.press(`${box('cp-int')} .lx-chi`, 'Enter'); await wait(page, 400);
    ok(/≈\s*2\b|≈2\b/.test((await out(page, 'cp-int')).replace(/\s+/g, ' ')) || /\n2\n/.test(await out(page, 'cp-int')), `${label}：Enter でも計算・∫_0^π sin x dx = 2`);
    // 誤り：係数の文字
    await page.fill(`${box('cp-int')} .lx-cin`, 'a*x'); await run(page, 'cp-int');
    ok(await page.locator(`${box('cp-int')} .lx-cerr`).count() === 1 && /係数の文字/.test(await out(page, 'cp-int')), `${label}：係数の文字は知らせる`);
    // 固有値（対称）
    await run(page, 'cp-eig');
    t = await out(page, 'cp-eig');
    ok(/数値計算（近似）/.test(t) && /ヤコビ法/.test(t) && /残差/.test(t), `${label}：対称行列はヤコビ法・残差を出す`);
    ok(await page.locator(`${box('cp-eig')} .katex`).count() >= 3, `${label}：行列・固有値・固有ベクトルを数式で出す`);
    // 固有値（対称でない・複素数）
    await page.fill(`${box('cp-eig')} .lx-cin`, '0 1\n-1 0'); await run(page, 'cp-eig');
    t = await out(page, 'cp-eig');
    ok(/QR 法/.test(t) && /固有ベクトルは出さない/.test(t) && /i/.test(t), `${label}：対称でない行列は QR 法で固有値だけ（複素数）`);
    await page.fill(`${box('cp-eig')} .lx-cin`, '1 2 3; 4 5 6'); await run(page, 'cp-eig');
    ok(/正方行列ではありません/.test(await out(page, 'cp-eig')), `${label}：正方でない行列を知らせる`);
    // 表示の崩れ
    const m = await page.evaluate(() => ({ h: document.documentElement.scrollWidth > innerWidth, err: document.querySelectorAll('.lx-calcpage .katex-error').length }));
    ok(!m.h && m.err === 0, `${label}：横スクロールなし・数式の誤りなし ${JSON.stringify(m)}`);
    // 記録に書かない
    const after = await page.evaluate(() => [localStorage.getItem('lemma-physics.v1'), localStorage.getItem('spinoza.study.v1')]);
    ok(JSON.stringify(before) === JSON.stringify(after), `${label}：学習記録・端末の記録は変わらない`);
    // 切り替えでグラフ電卓へ移れる
    await page.click('.app-switch a[href="#graph"]'); await wait(page, 600);
    ok(await page.locator('#gwrap').count() === 1, `${label}：グラフ電卓へ切り替えられる`);
    ok(page.errors.length === 0, `${label}：画面の例外なし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }
  // 講義の計算ブロック（運動方程式）は今までどおり
  {
    const { ctx, page } = await openPage(browser);
    await page.goto(srv.url + '#lec=lec-lagrange-equation'); await page.waitForSelector('.lx-calc'); await wait(page);
    const op = await page.evaluate(() => [...document.querySelectorAll('.lx-calc')].map(e => e.dataset.op));
    ok(op.length >= 1 && op.every(x => x === 'eom-from-lagrangian'), `講義の計算ブロックは運動方程式のまま ${op}`);
    await page.locator('.lx-calc .lx-cgo').first().click(); await wait(page, 1200);
    ok(/照合済み/.test(await page.locator('.lx-calc .lx-cout').first().innerText()), '講義の計算ブロックで運動方程式を出せる');
    ok(page.errors.length === 0, `講義：画面の例外なし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }
} finally { await browser.close(); srv.close(); }
console.log(`計算パネルの画面：${pass} 件合格、${fail} 件失敗`);
process.exit(fail ? 1 : 0);
