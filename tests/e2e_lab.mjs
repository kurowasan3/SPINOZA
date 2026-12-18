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
  ok(/信頼できません/.test(await text(page, '#lnote')) && /数値誤差/.test(await text(page, '#lnote')) && /信頼できません/.test(await text(page, '#lsum')), 'オイラー法（ずれが大きい）：数値解は信頼できないと警告し、ずれは数値誤差と説明');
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
  ok(/解析解なし/.test(sum) && /閉じた形/.test(sum) && /着地で停止/.test(sum) && /地面（y = 0）に着いた/.test(sum) && /高精度の参照解/.test(sum) && /保証された上界ではない/.test(sum), '解析解が無いモデル：無いと明記し、誤差は高精度の参照解で見積もる（上界ではないと明記）');
  ok(await page.locator('#ltabs [data-k=err]').innerText() === '誤差の見積もり', '解析解が無いときはタブの名前も「誤差の見積もり」');
  // 振り子：近似と明記
  await page.selectOption('#lm', 'pendulum'); await wait(page, 800);
  ok(/解析的近似と比較/.test(await text(page, '#lsum')) && /楕円積分/.test(await text(page, '#ltheory')), '振り子：小振幅の近似として比較、厳密な周期は楕円積分');
  // 自作の式：次元の検査
  await page.selectOption('#lm', 'custom'); await wait(page, 800);
  ok(/次元：整合/.test(await text(page, '#ldim')), '自作（既定の式）：次元が整合');
  await page.fill('#lacc', '-k x'); await wait(page, 900);
  ok(/次元：不整合/.test(await text(page, '#ldim')) && await page.locator('#lsum .chip.lab-stop').count() === 1 && /次元が不整合/.test(await text(page, '#lsum')), '自作：−kx（質量で割り忘れ）は不整合と警告し、結果にも印');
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

  // ---- v0.14.1：監査の再現入力の画面（状態の表示）
  {
    const { ctx: c2, page: q } = await openPage(browser, { viewport: { width: 390, height: 844 } });
    const go = async (h) => { await q.goto(srv.url + '#lab=' + h); await wait(q, 1300); };
    await go('sho?m=-1');
    ok(await q.locator('#lsum [data-status=invalid]').count() === 1 && /有効範囲の外/.test(await text(q, '#lsum')) && !/NaN/.test(await text(q, '#lsum') + await text(q, '#ltheory')), 'M1 画面：m = −1 は「有効範囲の外」、NaN を出さない');
    ok(await q.locator('#lp0[aria-invalid=true]').count() === 1, 'M1 画面：範囲外の入力欄に印');
    ok(/理論値も出しません/.test(await text(q, '#ltheory')), 'M1 画面：理論値も出さない');
    await go('damped?b=-0.4');
    ok(/負の抵抗/.test(await text(q, '#lsum')) && !/振動しながら減る/.test(await text(q, '#lsum') + await text(q, '#ltheory')), 'M2 画面：負の抵抗を「減る」と説明しない');
    await go('kepler?v_y0=0');
    const ks = await text(q, '#lsum');
    ok(/衝突で停止/.test(ks) && /太陽の表面/.test(ks) && /放射状の軌道/.test(await text(q, '#ltheory')), 'C3 画面：角運動量 0 は衝突で止め、理論値は放射状の軌道');
    await go('damped?b=20&m=0.1');
    ok(await q.locator('#lsum [data-status=unstable]').count() === 1 && /物理の発散ではありません/.test(await text(q, '#lsum')), 'M7 画面：数値的な不安定と表示（物理の発散と区別）');
    await go('drag-linear');
    await q.click('#ltabs [data-k=conv]'); await wait(q, 1500);
    const cv = await text(q, '#lconv');
    const zeros = [...cv.matchAll(/\n(オイラー|改良オイラー|RK4)\t[^\t]+\t0\t/g)].length;
    ok(/止める点/.test(cv) && /時刻の誤差/.test(cv) && zeros === 0, 'C2 画面：手法の比較が止める点で比べ、誤差が 0 にならない');
    await go('drag-linear?y0=-1');
    ok(/地面より下/.test(await text(q, '#lsum')), 'M4 画面：地面より下から始めると拒む');
    await go('custom');
    await q.fill('#lacc', '-g'); await q.fill('#lpar', 'g = 9.8 [m/s^2]'); await q.fill('#lxu', 'cm'); await wait(q, 900);
    await q.fill('#li0', '0'); await q.fill('#li1', '0'); await q.fill('#lt', '1'); await wait(q, 900);
    const last = await q.evaluate(() => location.hash);
    ok(/次元：整合/.test(await text(q, '#ldim')) && /SI 単位で計算/.test(await text(q, '#ldim')), `C1 画面：cm で書いた自作の式は整合（${last}）`);
    await q.fill('#lpar', 'g = 9.8 [furlong/s^2]'); await wait(q, 900);
    ok(/判定できない/.test(await text(q, '#ldim')) && await q.locator('#lsum [data-status=blocked]').count() === 1, 'C1 画面：読めない単位は「判定できない」で計算しない');
    ok(q.errors.length === 0, 'v0.14.1 の画面：ページのエラーなし ' + q.errors.slice(0, 2).join(' / '));
    await c2.close();
  }

  // ---- v0.14.2：固定刻みの安定（複素固有値）の画面
  {
    const { ctx: c3, page: q } = await openPage(browser, { viewport: { width: 390, height: 844 } });
    await q.goto(srv.url + '#lab=sho?method=euler'); await wait(q, 1300);
    const s1 = await text(q, '#lsum');
    ok(/刻みを小さくすると増え方は小さくなりますが、0 にはなりません/.test(s1) && /物理の現象ではありません/.test(s1), 'M7 画面：単振動・オイラーで事前に警告（|λ|h = 0.1 でも）');
    await q.goto(srv.url + '#lab=sho?method=heun&h=0.5&t=200'); await wait(q, 1300);
    const s2 = await text(q, '#lsum');
    ok(await q.locator('#lsum [data-status=unstable]').count() === 1 && (s2.match(/数値的な不安定です/g) || []).length === 1, 'M7 画面：増幅が大きいと結果を出さず、説明は 1 回だけ');
    await q.goto(srv.url + '#lab=sho?method=rk4'); await wait(q, 1300);
    ok(!/安定な範囲|増え方は小さく|歪みます/.test(await text(q, '#lsum')), 'M7 画面：RK4 の通常の刻みでは警告なし');
    await q.goto(srv.url + '#lab=sho?method=verlet&h=0.95'); await wait(q, 1300);
    ok(/増え続けはしません/.test(await text(q, '#lsum')) && !/数値的な不安定です/.test(await text(q, '#lsum')), 'M7 画面：速度ベルレ ωh = 1.9 は有界な歪みとして表示');
    await q.goto(srv.url + '#lab=kepler?method=euler&h=0.001'); await wait(q, 1500);
    ok(/安定の判定：/.test(await text(q, '#lsum')) && /事前の安定の判定はしていません/.test(await text(q, '#lsum')), 'M7 画面：事前の判定をしないモデルではそう表示');
    ok(q.errors.length === 0, 'v0.14.2 の画面：ページのエラーなし');
    await c3.close();
  }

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
