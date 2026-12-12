// 確認ワークベンチ（review/）の通し操作（Playwright・Chromium）。配信用の dist/ を CSP つきで配信して確かめる
//   node tests/e2e_review.mjs
// 確かめること：
//   - 確認者が空・AI の名前では記録されない（人の確認を AI で置き換えない）
//   - カードの観点・関連付け・提案の判定がこの端末に保存され、再読み込みで残る
//   - CSV の書き出し → tools/import_reviews.py --dry-run で全行が通る（指紋・列名が合う。content は書き換えない）
//   - CSV の読み込みで別の端末の続きに戻せる
//   - ライト・ダークの両方で、スマホの幅で横にはみ出さない。CSP の違反・スクリプトの誤りが無い
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PY = process.env.PYTHON || 'python3';
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'spinoza-review-'));
execFileSync(PY, [path.join(root, 'tools/build_dist.py'), dist], { stdio: 'pipe' });

const rules = [];
let cur = null;
for (const line of fs.readFileSync(path.join(dist, '_headers'), 'utf8').split('\n')) {
  if (!line.trim()) continue;
  if (!/^\s/.test(line)) { cur = { pat: line.trim(), h: {} }; rules.push(cur); continue; }
  const i = line.indexOf(':'); cur.h[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}
const match = (pat, p) => new RegExp('^' + pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(p);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(dist, p);
  if (!f.startsWith(dist) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const h = { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' };
  for (const r of rules) if (match(r.pat, p)) Object.assign(h, r.h);
  res.writeHead(200, h);
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, r));
const U = `http://localhost:${server.address().port}/review/`;

let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const browser = await chromium.launch();
const errs = [];
const watch = (page) => {
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/.test(m.text())) errs.push(m.text()); });
};
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const lum = (page) => page.evaluate(() => {
  const m = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
  return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
});
const pending = (page) => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('spinoza.review.v1') || '{"cards":{},"links":{}}');
  return Object.values(s.cards).reduce((a, x) => a + Object.keys(x).length, 0) + Object.keys(s.links).length;
});
const csvPath = path.join(dist, 'exported.csv');
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light', acceptDownloads: true });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(U);
  await page.waitForSelector('.list button');
  ok(await page.locator('.list button').count() === 40, '解法カード 40 枚が並ぶ');
  ok(await page.locator('.aspect').count() === 6, '6 観点が並ぶ');
  ok(await overflow(page) <= 1, 'ライト・幅 390：横にはみ出さない（カード）');
  ok(await lum(page) > 0.5, 'ライト：地が明るい');

  // 確認者なし・AI の名前では記録されない
  const cond = page.locator('.aspect[data-a="conditions"]');
  await cond.locator('button[data-r="ok"]').click();
  ok(await pending(page) === 0, '確認者が空なら記録しない');
  ok((await page.locator('#who-msg').textContent()).includes('名前'), '確認者が空：知らせる');
  await page.fill('#reviewer', 'Claude'); await page.locator('#reviewer').dispatchEvent('change');
  await cond.locator('button[data-r="ok"]').click();
  ok(await pending(page) === 0, '確認者が AI の名前なら記録しない');
  await page.fill('#reviewer', 'gpt (review)'); await page.locator('#reviewer').dispatchEvent('change');
  await cond.locator('button[data-r="ok"]').click();
  ok(await pending(page) === 0, '確認者が AI の名前（括弧つき）なら記録しない');

  // 人の名前で記録
  await page.fill('#reviewer', 'テスト確認者'); await page.locator('#reviewer').dispatchEvent('change');
  await page.locator('.aspect[data-a="conditions"] button[data-r="ok"]').click();
  await page.locator('.aspect[data-a="pedagogy"] button[data-r="ng"]').click();
  await page.locator('.aspect[data-a="pedagogy"] input').fill('例が少ない, "要追加"');
  await page.locator('.aspect[data-a="pedagogy"] input').dispatchEvent('change');
  ok(await pending(page) === 2, 'カードの観点の判定を 2 件記録');
  ok(await page.locator('.aspect[data-a="conditions"] .chip.local').count() === 1, '未取り込みの印が出る（記録済みとは区別）');
  ok(await page.locator('.aspect[data-a="conditions"] .chip.ok').count() === 0, '未取り込みの判定は「確認済み」と表示しない');

  // 関連付け
  await page.click('.tabs [data-tab="links"]');
  await page.waitForSelector('.item');
  ok(await overflow(page) <= 1, 'ライト・幅 390：横にはみ出さない（関連付け）');
  ok((await page.locator('.item').first().textContent()).includes('AI の理由'), '関連付け：AI の理由を AI と示して出す');
  await page.waitForSelector('.stmt.full .katex', { timeout: 10000 }).catch(() => null);
  ok(await page.locator('.stmt.full .katex').count() > 0, '関連付け：問題文の全文を本文の塊から読み、数式を描く');
  await page.locator('.item').first().locator('button[data-d="inappropriate"]').click();
  ok(await pending(page) === 3, '関連付けの判定を記録');
  // 状態「未確認」の一覧から消える（この端末で判定済みになる）
  await page.selectOption('#lstate', 'local');
  ok(await page.locator('.item').count() === 1, '関連付け：この端末で判定したものに絞れる');

  // 提案
  await page.click('.tabs [data-tab="suggestions"]');
  await page.waitForSelector('.cand');
  ok((await page.locator('.note').textContent()).includes('自動では適用しない'), '提案：自動では適用しないと示す');
  await page.locator('.cand').first().locator('button[data-d="secondary"]').click();
  ok(await pending(page) === 4, '提案の判定を記録');

  // 進み具合：記録済みは 0 のまま（この端末の判定は別に数える）
  await page.click('.tabs [data-tab="progress"]');
  await page.waitForSelector('.box');
  const prog = await page.locator('#main').textContent();
  ok(/この端末/.test(prog) && /AI の判定/.test(prog), '進み具合：人の記録・この端末・AI を分けて出す');
  ok(await page.locator('.box').nth(1).locator('.stat').first().locator('b').textContent().then(t => t.startsWith('0 /')), '進み具合：取り込む前は関連付けの確認済みが 0');
  ok(await overflow(page) <= 1, 'ライト・幅 390：横にはみ出さない（進み具合）');

  // 再読み込みで残る
  await page.goto(U + '#cards'); await page.reload();
  await page.waitForSelector('.list button');
  ok(await pending(page) === 4 && (await page.inputValue('#reviewer')) === 'テスト確認者', '再読み込みしても判定と確認者が残る');

  // CSV の書き出し → import_reviews --dry-run
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  await dl.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, 'utf8');
  ok(csv.startsWith('﻿kind,card_id,aspect,result,problem_id,technique_id,decision,source,reviewer,date,note,digest'), 'CSV：BOM と列名');
  ok(csv.includes('"例が少ない, ""要追加"""'), 'CSV：カンマ・引用符を含むメモを正しく書く');
  const before = fs.readFileSync(path.join(root, 'content/techniques.json'), 'utf8');
  const lrp = path.join(root, 'content/link_reviews.json');
  const lrBefore = fs.existsSync(lrp) ? fs.readFileSync(lrp, 'utf8') : null;
  const out = execFileSync(PY, [path.join(root, 'tools/import_reviews.py'), csvPath, '--dry-run'], { encoding: 'utf8' });
  ok(/カードの確認 2 件・関連付けの判定 2 件を確かめました/.test(out), `CSV を import_reviews が全行受け付ける（${out.trim()}）`);
  ok(fs.readFileSync(path.join(root, 'content/techniques.json'), 'utf8') === before && (fs.existsSync(lrp) ? fs.readFileSync(lrp, 'utf8') : null) === lrBefore, '--dry-run は content を書き換えない');
  // AI の名前に書き換えた CSV は取り込みで拒否される
  fs.writeFileSync(path.join(dist, 'ai.csv'), csv.replace(/テスト確認者/g, 'Claude'));
  let rejected = false;
  try { execFileSync(PY, [path.join(root, 'tools/import_reviews.py'), path.join(dist, 'ai.csv'), '--dry-run'], { stdio: 'pipe' }); } catch (e) { rejected = e.status !== 0; }
  ok(rejected, 'AI の名前の CSV は取り込みで拒否される');

  // CSV の読み込み（別の端末の続き）
  await page.evaluate(() => localStorage.removeItem('spinoza.review.v1'));
  await page.goto(U + '#cards'); await page.reload();
  await page.waitForSelector('.list button');
  ok(await pending(page) === 0, '消したあとは 0');
  await page.setInputFiles('#import', csvPath);
  await page.waitForFunction(() => /読み込み/.test(document.querySelector('#pending').textContent));
  ok(await pending(page) === 4, 'CSV を読み込むと判定が戻る');
  ok(errs.length === 0, `ライト：スクリプトの誤り・CSP の違反なし（${errs.slice(0, 3).join(' / ')}）`);
  await ctx.close();

  // ダーク
  const dctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  const dp = await dctx.newPage();
  watch(dp);
  await dp.goto(U + '#suggestions');
  await dp.waitForSelector('.cand');
  ok(await lum(dp) < 0.2, 'ダーク：地が暗い');
  ok(await overflow(dp) <= 1, 'ダーク・幅 390：横にはみ出さない（提案）');
  await dp.click('.tabs [data-tab="cards"]');
  await dp.waitForSelector('.aspect');
  ok(await overflow(dp) <= 1, 'ダーク・幅 390：横にはみ出さない（カード）');
  await dp.click('.theme [data-t="light"]');
  ok(await lum(dp) > 0.5, '表示の切り替え：ダークの端末でもライトにできる');
  ok(errs.length === 0, `ダーク：スクリプトの誤り・CSP の違反なし（${errs.slice(0, 3).join(' / ')}）`);
  await dctx.close();
} finally {
  await browser.close();
  server.close();
  fs.rmSync(dist, { recursive: true, force: true });
}
console.log(`確認ワークベンチ：${pass} 件合格` + (fail ? `、${fail} 件失敗` : ''));
process.exit(fail ? 1 : 0);
