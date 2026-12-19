// v0.16 制作・確認画面の通し操作（一時フォルダの content/ で。本物は触らない）
//   開く・検査・プレビュー（アプリと同じ描画）・テンプレートの挿入（図の見本のラベルが図の中・数式の誤り 0）・
//   壊れた JSON の表示・保存できない理由・人の確認（印と名前が無ければ押せない）・確認済みの編集で確認が外れる
import { chromium } from './ui_screens.mjs';
import { mkdtempSync, cpSync, symlinkSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createAuthorServer } from '../tools/author_server.mjs';
import { FIGURES, GRAPHS } from '../author/templates.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const tmp = mkdtempSync(join(tmpdir(), 'spinoza-author-e2e-'));
const content = join(tmp, 'content'); mkdirSync(content);
for (const f of ['schema', 'explanations', 'diagrams.json']) cpSync(join(ROOT, 'content', f), join(content, f), { recursive: true });
symlinkSync(join(ROOT, 'content/problems'), join(content, 'problems'));
const srv = createAuthorServer({ content, privateDir: join(tmp, 'private') });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${srv.address().port}/author/`;
const browser = await chromium.launch();
const wait = (p, ms) => p.waitForTimeout(ms);
const disk = (pid) => JSON.parse(readFileSync(join(content, 'explanations', pid + '.json'), 'utf8'));
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text())) errs.push(m.text()); });   // 4xx は断ったときの API の応答（画面に理由を出す）
  page.on('dialog', d => { errs.push('dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url + '#ME-01-003'); await wait(page, 2500);
  const nEx = readdirSync(join(ROOT, 'content/explanations')).filter(f => f.endsWith('.json')).length;
  ok(await page.locator('#items .au-item').count() === nEx, `一覧に ${nEx} 件`);
  ok(/0 件/.test(await page.locator('#errCount').innerText()), 'パイロットは検査の誤り 0');
  ok(await page.locator('#preview .ex').count() === 1 && await page.locator('#preview .exfig svg').count() === 1 && await page.locator('#preview .ex-plot canvas').count() >= 1, 'プレビューにアプリと同じ解説（図・グラフ）');
  ok(await page.locator('#preview .katex-error').count() === 0, 'プレビューの数式の誤り 0');
  ok(/斜面/.test(await page.locator('#problem').innerText()), '問題文を出す');
  ok(await page.locator('#checkBtn').isEnabled(), '保存済み・誤り 0 なら確認のボタンが出る');

  // ブロックを選ぶとプレビューの同じブロックが強調される
  await page.locator('#outline .au-blk').nth(4).click(); await wait(page, 300);
  ok(await page.locator('#preview .au-hl').count() === 1, 'ブロックを選ぶとプレビューで強調');

  // 図・グラフの見本をすべて入れる → 【要記入】以外の誤りなし、ラベルは図の中、数式の誤り 0
  for (const k of Object.keys(FIGURES)) { await page.selectOption('#tplSel', 'f:' + k); await page.click('#tplBtn'); await wait(page, 200); }
  for (const k of Object.keys(GRAPHS)) { await page.selectOption('#tplSel', 'g:' + k); await page.click('#tplBtn'); await wait(page, 200); }
  await wait(page, 2500);
  const m = await page.evaluate(() => ({
    errs: [...document.querySelectorAll('#errors .au-err')].map(e => e.innerText).filter(t => !t.includes('【要記入】')),
    katexErr: document.querySelectorAll('#preview .katex-error').length,
    labelsOut: [...document.querySelectorAll('#preview .exfig-label')].filter(l => { const r = l.getBoundingClientRect(), f = l.closest('.exfig-box').getBoundingClientRect(); return r.left < f.left - 1 || r.right > f.right + 1 || r.top < f.top - 1 || r.bottom > f.bottom + 1; }).map(l => l.dataset.tex + '@' + l.closest('[id]').id),
    figs: document.querySelectorAll('#preview .exfig svg').length, plots: document.querySelectorAll('#preview .ex-plot canvas').length,
  }));
  ok(m.errs.length === 0, '見本を全部入れても【要記入】以外の誤りなし ' + m.errs.slice(0, 2).join(' / '));
  ok(m.figs === 1 + Object.keys(FIGURES).length && m.plots >= Object.keys(GRAPHS).length, `図 ${m.figs}・グラフ ${m.plots} をプレビューに描く`);
  ok(m.katexErr === 0 && m.labelsOut.length === 0, `スマホ幅で、見本の図のラベルはすべて図の中（はみ出し ${m.labelsOut.join(', ')}）`);
  await page.click('input[name=pw][value="760"]'); await wait(page, 1500);
  const wide = await page.evaluate(() => [...document.querySelectorAll('#preview .exfig-label')].filter(l => { const r = l.getBoundingClientRect(), f = l.closest('.exfig-box').getBoundingClientRect(); return r.left < f.left - 1 || r.right > f.right + 1 || r.top < f.top - 1 || r.bottom > f.bottom + 1; }).length);
  ok(wide === 0, '広い幅でもラベルは図の中');
  ok(await page.locator('#checkBtn').isDisabled(), '保存していない変更があれば確認できない');
  // 【要記入】が残ったまま保存 → 断られ、ファイルは変わらない
  await page.click('#saveBtn'); await wait(page, 600);
  const n0 = JSON.parse(readFileSync(join(ROOT, 'content/explanations/ME-01-003.json'), 'utf8')).blocks.length;
  ok(/保存しませんでした/.test(await page.locator('#msg').innerText()) && disk('ME-01-003').blocks.length === n0, '【要記入】が残ると保存しない（理由を出す・ファイルは変わらない）');
  // 壊れた JSON
  await page.fill('#src', '{ "schema": '); await wait(page, 600);
  ok(/JSON が読めません/.test(await page.locator('#errors').innerText()) && /JSON を直すと/.test(await page.locator('#preview').innerText()), '壊れた JSON は、その旨とプレビューの案内');
  // 読み直し（書きかけを捨てる）
  await page.evaluate(() => localStorage.clear());
  await page.goto(url + '#PM-03-001'); await wait(page, 2000);
  await page.goto(url + '#ME-01-003'); await page.reload(); await wait(page, 2500);
  ok(/0 件/.test(await page.locator('#errCount').innerText()), '書きかけを捨てて読み直すと元どおり');

  // 人の確認：印が無ければ断る → 印と名前で確認済み
  await page.fill('#rvBy', '島田');
  await page.click('#checkBtn'); await wait(page, 600);
  ok(/印を付けて/.test(await page.locator('#msg').innerText()) && disk('ME-01-003').review.status === 'ai-draft', '「全ブロックを読んだ」の印が無ければ確認済みにしない');
  await page.check('#rvConfirm'); await page.fill('#rvNote', 'テスト'); await page.click('#checkBtn'); await wait(page, 800);
  const d1 = disk('ME-01-003');
  ok(d1.review.status === 'human-checked' && d1.review.human.by === '島田', '名前と印で、人が確認済みになる（一時フォルダの中）');
  ok(/人が確認済み/.test(await page.locator('#review').innerText()) && /人が確認済み/.test(await page.locator('#items').innerText()), '確認の欄と一覧に「人が確認済み」');
  // 確認済みの中身を変えて保存 → 確認を外すかを聞く → 外して保存
  const t = await page.inputValue('#src');
  await page.fill('#src', t.replace('状況をつかむ', '状況をつかもう')); await wait(page, 600);
  await page.click('#saveBtn'); await wait(page, 600);
  ok(await page.locator('#resetSave').count() === 1 && disk('ME-01-003').review.status === 'human-checked', '確認済みの中身を変える保存は、確認を外すか聞いて止まる');
  await page.click('#resetSave'); await wait(page, 800);
  const d2 = disk('ME-01-003');
  ok(d2.review.status === 'ai-draft' && d2.review.human === null && d2.version === 2 && d2.blocks[0].title === '状況をつかもう', '確認を外して保存：確認待ちに戻り、版 2');
  // 新しく作る：骨組みは下書き（未公開）
  await page.fill('#newPid', 'PM-03-006'); await page.fill('#newAuthor', 'テスト'); await page.click('#newBtn'); await wait(page, 1500);
  ok(/下書き/.test(await page.locator('#curPid').innerText()) && /まだ公開されていない下書き/.test(await page.locator('#review').innerText()), '骨組みから作ると、未公開の下書きとして開く');
  ok(/未公開/.test(await page.locator('#items').innerText()), '一覧に「未公開」の下書き');
  // ダーク
  await page.check('#dark'); await wait(page, 300);
  ok(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'ダークに切り替えられる');
  ok(errs.length === 0, 'ページのエラー・ダイアログなし ' + errs.slice(0, 3).join(' / '));
  // 本物の content/ は変わらない
  ok(JSON.parse(readFileSync(join(ROOT, 'content/explanations/ME-01-003.json'), 'utf8')).review.status === 'ai-draft', '本物の content/ は変わらない');
} finally { await browser.close(); srv.close(); }
console.log(`e2e_author: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
