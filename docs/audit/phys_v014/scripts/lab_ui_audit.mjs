// 画面（#lab）に、不適切・境界のパラメータで何が表示されるかを実際に開いて確かめる
import { chromium, startServer, openPage } from '../../../../tests/ui_screens.mjs';
const srv = await startServer();
const browser = await chromium.launch();
const cases = [
  'sho?m=-1', 'sho?k=0', 'damped?b=-0.4', 'driven?b=-0.2', 'pendulum?L=0', 'pendulum?θ0=3.141592653589793',
  'kepler?v_y0=0', 'kepler?x0=0', 'damped?b=20&m=0.1', 'sho?h=1e300', 'drag-linear?y0=-1', 'drag-linear?b=-0.5',
];
try {
  const { ctx, page } = await openPage(browser, { viewport: { width: 1280, height: 900 } });
  for (const c of cases) {
    await page.goto(srv.url + '#lab=' + encodeURI(c)); await page.waitForTimeout(1200);
    const sum = (await page.locator('#lsum').innerText()).replace(/\n+/g, ' / ');
    const th = (await page.locator('#ltheory').innerText()).replace(/\n+/g, ' / ');
    console.log(`\n=== #lab=${c}\n[要約] ${sum.slice(0, 330)}\n[理論値] ${th.slice(0, 330)}`);
    await page.click('#ltabs [data-k=cons]'); await page.waitForTimeout(400);
    console.log('[保存量の説明] ' + (await page.locator('#lnote').innerText()).slice(0, 220));
  }
  // 手法の比較（地面で止めるモデル）
  for (const c of ['drag-linear', 'drag-quadratic', 'sho']) {
    await page.goto(srv.url + '#lab=' + c); await page.waitForTimeout(1200);
    await page.click('#ltabs [data-k=conv]'); await page.waitForTimeout(1500);
    console.log(`\n=== 手法の比較 #lab=${c}\n` + (await page.locator('#lconv').innerText()).slice(0, 900));
  }
  console.log('\nページのエラー：', page.errors?.slice(0, 3));
  await ctx.close();
} finally { await browser.close(); srv.close(); }
