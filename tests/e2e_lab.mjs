// 物理ワークベンチ（#lab）の通し操作：モデル・パラメータ・手法・タブ・自作の式の次元の検査・保存・スマホ幅
//   計算の正しさは tests/phys.test.mjs。ここでは画面が計算の層とつながり、結果を正しく表示することを確かめる。
import { chromium, startServer, openPage } from './ui_screens.mjs';

const srv = await startServer();
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const text = (p, sel) => p.locator(sel).innerText();

try {
  // ---- スマホ幅・ライト
  const { ctx, page } = await openPage(browser, { viewport: { width: 390, height: 844 } });
  await page.goto(srv.url + '#lab'); await wait(page, 1500);
  const before = await page.evaluate(() => localStorage.getItem('lemma-physics.v1'));
  ok(await page.locator('.lab h1').innerText() === '物理ワークベンチ', '#lab が開く');
  ok(await page.locator('.tabbar a[data-tab=graph].on').count() === 1, 'タブは「グラフ」が選ばれた状態');
  ok(await page.locator('.app-switch a.on').innerText() === '物理ワークベンチ', 'グラフ電卓との切り替えがある');
  let sum = await text(page, '#lsum');
  ok(/数値解/.test(sum) && /厳密解と比較/.test(sum) && /4 次のルンゲ/.test(sum) && /h = 0\.05/.test(sum), `結果の種類・手法・刻みを表示（${sum.slice(0, 40).replace(/\n/g, ' ')}…）`);
  ok(/AI 作成・人の物理の確認前/.test(await text(page, '#lmodel')), 'モデルが人の確認前であることを表示');
  ok(/2 rad\/s/.test(await text(page, '#ltheory')), '理論値 ω₀ = 2 rad/s（k=4, m=1）');
  // パラメータを変える → 理論値と URL が変わる
  await page.fill('#lp1', '9'); await wait(page);
  ok(/3 rad\/s/.test(await text(page, '#ltheory')) && /k=9/.test(await page.evaluate(() => location.hash)), 'k = 9 で ω₀ = 3 rad/s、URL に条件が入る');
  // 手法をオイラーに → 保存量のタブで「数値誤差」と説明
  await page.selectOption('#lmeth', 'euler'); await wait(page);
  await page.click('#ltabs [data-k=cons]'); await wait(page);
  ok(/数値誤差で、物理の現象ではない/.test(await text(page, '#lnote')) && /増え続ける/.test(await text(page, '#lnote')), 'オイラー法：エネルギーのずれを数値誤差として説明');
  await page.click('#ltabs [data-k=conv]'); await wait(page, 900);
  const conv = await text(page, '#lconv');
  const ords = [...conv.matchAll(/RK4\t[^\n]*?\t(\d\.\d\d)（4）/g)].map(m => +m[1]);
  ok(ords.length === 2 && ords.every(o => o > 3.4 && o < 4.6), `手法の比較：RK4 の観測した次数 ${ords.join('・')} ≈ 4（刻みが粗い側では漸近の値より小さく出る）`);
  ok(await page.locator('#lplot').isHidden(), '手法の比較では空のグラフを出さない');
  // 保存（この端末だけ・学習記録は変えない）
  await page.click('#lsave'); await wait(page);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('spinoza.lab.v1') || '{}'));
  ok(saved.runs && saved.runs.length === 1 && saved.runs[0].model === 'sho', '結果を別のキー（spinoza.lab.v1）に保存');
  ok(await page.evaluate(() => localStorage.getItem('lemma-physics.v1')) === before, '学習記録（lemma-physics.v1）は変わらない');
  await page.check('#lsaved input[type=checkbox]'); await wait(page);
  ok(/保存：/.test(await text(page, '#lplot')), '保存した結果を時間変化に重ねる');
  // モデルを変える：2 次の抵抗（解析解なし）
  await page.selectOption('#lm', 'drag-quadratic'); await wait(page, 800);
  sum = await text(page, '#lsum');
  ok(/解析解なし/.test(sum) && /閉じた形/.test(sum) && /地面に着いた時刻で停止/.test(sum) && /刻みを半分にした解との差/.test(sum), '解析解が無いモデル：無いと明記し、誤差は刻み半分の解で見積もる');
  ok(await page.locator('#ltabs [data-k=err]').innerText() === '誤差の見積もり', '解析解が無いときはタブの名前も「誤差の見積もり」');
  // 振り子：近似と明記
  await page.selectOption('#lm', 'pendulum'); await wait(page, 800);
  ok(/解析的近似と比較/.test(await text(page, '#lsum')) && /楕円積分/.test(await text(page, '#ltheory')), '振り子：小振幅の近似として比較、厳密な周期は楕円積分');
  // 自作の式：次元の検査
  await page.selectOption('#lm', 'custom'); await wait(page, 800);
  ok(/次元：整合/.test(await text(page, '#ldim')), '自作（既定の式）：次元が整合');
  await page.fill('#lacc', '-k x'); await wait(page, 900);
  ok(/次元：不整合/.test(await text(page, '#ldim')) && await page.locator('#lsum .chip.lv4').count() === 1, '自作：−kx（質量で割り忘れ）は不整合と警告し、結果にも印');
  await page.fill('#lacc', '-k x - q'); await wait(page, 900);
  ok(/値の決まっていない文字/.test(await text(page, '#ldim')) && /式を直して/.test(await text(page, '#lsum')), '自作：値の無い文字があれば計算しない');
  await page.fill('#lacc', '-x - x^3'); await page.check('#ldl'); await wait(page, 900);
  ok(/検査しない/.test(await text(page, '#ldim')) && !/不整合/.test(await text(page, '#ldim')), '自作：無次元化した式はエラーにしない');
  // 発散：計算できないと表示し、途中の値を結果にしない
  await page.fill('#lacc', 'x^2'); await page.fill('#li0', '1'); await page.fill('#lt', '5'); await wait(page, 900);
  ok(/計算できませんでした/.test(await text(page, '#lsum')) && /発散/.test(await text(page, '#lsum')), '発散する式：計算できないと表示');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'スマホ幅で横にはみ出さない');
  ok(page.errors.length === 0, 'ページのエラーなし ' + page.errors.slice(0, 2).join(' / '));
  await ctx.close();

  // ---- URL の条件・ダーク・PC 幅（2 列）
  const b = await openPage(browser, { viewport: { width: 1280, height: 900 }, scheme: 'dark' });
  await b.page.goto(srv.url + '#lab=kepler?v_y0=6.283185307179586'); await wait(b.page, 1500);
  const th = await text(b.page, '#ltheory');
  ok(/周期[^\n]*\n?1 yr|1 yr/.test(th) && /円/.test(th), 'URL の初期条件（v_y=2π）で円軌道・周期 1 年');
  await b.page.click('#ltabs [data-k=phase]'); await wait(b.page);
  ok(await b.page.locator('#ltabs [data-k=phase]').innerText() === '軌道', '2 次元のモデルでは「軌道」');
  const cols = await b.page.evaluate(() => getComputedStyle(document.querySelector('.lab-grid')).gridTemplateColumns.split(' ').length);
  ok(cols === 2, 'PC 幅では 2 列');
  ok(b.page.errors.length === 0, 'ダーク・PC：ページのエラーなし');
  await b.ctx.close();
} finally {
  await browser.close(); srv.close();
}
console.log(`e2e_lab: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
