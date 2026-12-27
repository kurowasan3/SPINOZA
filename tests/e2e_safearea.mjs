// ホーム画面に置いたアプリ（standalone）で、上部バー（body::before の「SPINOZA」の帯）が中身を覆わないこと（v0.17.8 の不具合の回帰テスト）
//   不具合：帯は height に上端の余白 env(safe-area-inset-top) を含めたうえで padding-top にも同じ余白を足していた。
//           全体の「* { box-sizing: border-box }」は疑似要素に効かないので content-box のままで、余白が 2 回数えられ、
//           ホーム画面のアプリ（余白 約 47〜59px）でだけ帯が余白の分だけ下に伸び、問題の画面の × の上 25px ほどを覆って押せなかった。
//           ブラウザ（余白 0）では起きないので、ふつうのテストでは見つからなかった。
//   再現：Chromium では env(safe-area-inset-top) を指定できないので、CSS の env() を固定値に置き換えて読み込む（0・47・59px）。
import { chromium, startServer } from './ui_screens.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const srv = await startServer(ROOT);
const browser = await chromium.launch();
// 帯の見た目の下端（content-box なら padding も高さに足す）
const barBottom = (p) => p.evaluate(() => { const s = getComputedStyle(document.body, '::before'); return parseFloat(s.height) + (s.boxSizing === 'content-box' ? parseFloat(s.paddingTop) + parseFloat(s.paddingBottom) : 0); });
// ボタンの中心で一番手前にあるのがそのボタンか（帯は疑似要素なので、覆われていると body が返る）
const hittable = (p, sel) => p.evaluate((sel) => { const q = document.querySelector(sel); if (!q) return null; const b = q.getBoundingClientRect(); const h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { top: b.top, ok: h === q || q.contains(h) }; }, sel);
try {
  for (const inset of [0, 47, 59]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
    page.on('dialog', d => d.accept());
    await page.route('**/css/style.css', async r => { const res = await r.fetch(); const t = (await res.text()).replaceAll('env(safe-area-inset-top)', inset + 'px').replaceAll('env(safe-area-inset-bottom)', '34px'); r.fulfill({ response: res, body: t }); });
    const L = `上端の余白 ${inset}px：`;
    // 1. 帯の高さ ＝ バーの高さ ＋ 余白（余白を 2 回数えない）
    await page.goto(srv.url + '#ids=EM-04-006'); await page.waitForTimeout(2500);
    const appbar = await page.evaluate(() => parseFloat(getComputedStyle(document.body).getPropertyValue('--appbar-h')));
    const bb = await barBottom(page);
    ok(Math.abs(bb - (appbar + inset)) < 0.5, `${L}帯の高さはバー ${appbar}px ＋ 余白 ${inset}px（実際 ${bb}px）`);
    // 2. 問題の画面の ×：開いた直後もスクロールしたあとも、帯に覆われず押せる
    const h0 = await hittable(page, '#quit');
    ok(h0 && h0.ok && h0.top >= bb, `${L}問題を開いた直後、× は帯の下にあって押せる（× の上端 ${h0 && Math.round(h0.top)}px、帯の下端 ${bb}px）`);
    await page.mouse.wheel(0, 700); await page.waitForTimeout(500);
    const h1 = await hittable(page, '#quit');
    ok(h1 && h1.ok && h1.top >= bb - 0.5, `${L}スクロールしたあとも × は帯のすぐ下に見えて押せる`);
    const q = await page.locator('#quit').boundingBox();
    await page.touchscreen.tap(q.x + q.width / 2, q.y + q.height / 2); await page.waitForTimeout(1200);
    ok(!(await page.evaluate(() => document.body.classList.contains('immersive'))), `${L}× をタップすると問題の画面を抜ける`);
    // 3. おもな画面の先頭（#view の最初の要素）が帯に覆われない
    for (const h of ['#today', '#drill', '#map', '#graph', '#settings', '#ex=EM-04-006']) {
      await page.goto(srv.url + h); await page.waitForTimeout(1500);
      const top = await page.evaluate(() => { const v = document.querySelector('#view'); const f = v && [...v.querySelectorAll('*')].find(e => { const r = e.getBoundingClientRect(); return r.height > 0 && r.width > 0; }); return f ? f.getBoundingClientRect().top + scrollY : null; });
      const b2 = await barBottom(page);
      ok(top !== null && top >= b2 - 0.5, `${L}${h} の先頭（${Math.round(top)}px）は帯の下端（${b2}px）より下`);
    }
    ok(errs.length === 0, `${L}ページのエラーなし ` + errs.slice(0, 2).join(' / '));
    await ctx.close();
  }
} finally { await browser.close(); srv.close(); }
console.log(`e2e_safearea: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
