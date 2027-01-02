// ワークベンチの動きの再生（v0.21.2〜）の通し操作：計算できたときだけ出る・押すまで動かない・再生と一時停止・時刻のスライダー・
// 図の種類（振り子・ケプラー・連成・放物・自作）・計算できないときは隠す・画面を離れると止まる・スマホ／PC・ダーク・記録への非干渉
import { chromium, startServer, openPage } from './ui_screens.mjs';

const srv = await startServer();
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const st = (page) => page.evaluate(() => {
  const box = document.querySelector('#lanim'), cv = box?.querySelector('canvas');
  let ink = 0;
  if (cv && cv.width) { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) ink++; }
  return { hidden: !box || box.hidden, now: box?.querySelector('.lab-anim-now')?.textContent || '', slider: +(box?.querySelector('.lab-anim-t')?.value || 0),
    btn: box?.querySelector('.lab-anim-play')?.textContent || '', pressed: box?.querySelector('.lab-anim-play')?.getAttribute('aria-pressed'), note: box?.querySelector('.lab-anim-note')?.textContent || '', ink,
    hs: document.documentElement.scrollWidth > innerWidth };
});
const tval = (s) => +(s.now.match(/t = ([\d.]+)/) || [])[1];

try {
  for (const [label, vp, scheme] of [['スマホ', { width: 375, height: 812 }, 'light'], ['スマホ・ダーク', { width: 390, height: 844 }, 'dark'], ['PC', { width: 1280, height: 900 }, 'light']]) {
    const { ctx, page } = await openPage(browser, { viewport: vp, scheme });
    await page.goto(srv.url + '#today'); await wait(page, 1000);
    const before = await page.evaluate(() => [localStorage.getItem('lemma-physics.v1'), localStorage.getItem('spinoza.study.v1')]);
    await page.goto(srv.url + '#lab=pendulum'); await page.waitForSelector('#lanim:not([hidden])'); await wait(page, 600);
    let s = await st(page);
    ok(!s.hidden && s.ink > 200, `${label}：振り子の図が出る（画素 ${s.ink}）`);
    ok(tval(s) === 0 && s.btn === '再生' && s.pressed === 'false', `${label}：押すまで動かない ${s.now}`);
    ok(/解き直していません/.test(s.note) && /実時間の 2 倍の速さ/.test(s.note) && /振れ角/.test(s.note), `${label}：再生の説明（数値解・速さ・図の描き方） ${s.note.slice(0, 60)}`);
    await wait(page, 700); ok(tval(await st(page)) === 0, `${label}：待っても自動では動かない`);
    await page.click('#lanim .lab-anim-play'); await wait(page, 900);
    s = await st(page);
    ok(s.btn === '一時停止' && s.pressed === 'true' && tval(s) > 0.5, `${label}：再生すると時刻が進む ${s.now}`);
    await page.click('#lanim .lab-anim-play'); const t1 = tval(await st(page)); await wait(page, 500);
    ok(tval(await st(page)) === t1 && (await st(page)).btn === '再生', `${label}：一時停止で止まる`);
    await page.locator('#lanim .lab-anim-t').fill('500'); await wait(page, 200);
    ok(Math.abs(tval(await st(page)) - 10) < 0.1, `${label}：スライダーで時刻を選べる ${(await st(page)).now}`);
    await page.selectOption('#lanim .lab-anim-dur', '40'); ok(/実時間の 2 分の 1 の速さ/.test((await st(page)).note), `${label}：通しの長さで速さの表示が変わる`);
    // 図の種類
    for (const [id, re] of [['kepler', /太陽の位置/], ['coupled', /2 つの質点/], ['drag-linear', /通った跡/], ['custom', /自分で書いた式/]]) {
      await page.goto(srv.url + `#lab=${id}`); await page.waitForSelector('#lanim:not([hidden])'); await wait(page, 500);
      await page.locator('#lanim .lab-anim-t').fill('700'); await wait(page, 150);
      s = await st(page); ok(!s.hidden && s.ink > 100 && re.test(s.note) && !s.hs, `${label}：${id} の図（画素 ${s.ink}）`);
    }
    // 計算できないときは隠す（ばね定数が負）
    await page.goto(srv.url + '#lab=sho?k=-1'); await wait(page, 900);
    ok((await st(page)).hidden, `${label}：計算できないときは再生を出さない`);
    const after = await page.evaluate(() => [localStorage.getItem('lemma-physics.v1'), localStorage.getItem('spinoza.study.v1')]);
    ok(JSON.stringify(before) === JSON.stringify(after), `${label}：再生しても学習記録・端末の記録は変わらない`);
    // 再生中に画面を離れても例外が出ない
    await page.goto(srv.url + '#lab=sho'); await page.waitForSelector('#lanim:not([hidden])'); await page.click('#lanim .lab-anim-play'); await wait(page, 300);
    await page.goto(srv.url + '#graph'); await wait(page, 700);
    ok(page.errors.length === 0, `${label}：画面の例外なし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }
} finally { await browser.close(); srv.close(); }
console.log(`ワークベンチの動きの再生：${pass} 件合格、${fail} 件失敗`);
process.exit(fail ? 1 : 0);
