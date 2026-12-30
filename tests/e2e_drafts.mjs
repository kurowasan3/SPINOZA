// 解説の下書きの確認画面（review/drafts.html）の通し操作（Playwright・Chromium）。配信用の dist/ を CSP つきで配信して確かめる
//   node tests/e2e_drafts.mjs
// 確かめること：
//   - 下書きと AI が作った新しい問題（new/*.json。content/ に無い）が全部並ぶ。全件で数式が KaTeX で描け（.katex-error が無い）、幅 375 で横にはみ出さない
//   - AI の判定を「AI の判定（人の確認ではない）」と示す。答え・問題文の問題を目立たせる
//   - 絞り込み（すべて・解説の下書き・新しい問題・答えの問題・AI が「直してから」・未判断）
//   - 新しい問題は「まだアプリに入っていない」と示し、元にした問題（誘導を外した版）と AI の判定を並べる。判断と CSV の往復（kind newproblem）
//   - 確認者が空・AI の名前では記録しない。人の名前の判断はこの端末に残り、再読み込みでも残る
//   - CSV の書き出し → 読み込みの往復。指紋の合わない行は入れず、その数を知らせる
//   - ダーク。スクリプトの誤り・CSP の違反が無い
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
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'spinoza-drafts-'));
execFileSync(PY, [path.join(root, 'tools/build_dist.py'), dist], { stdio: 'pipe' });
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'review/drafts.json'), 'utf8'));
const N = DATA.items.length;
const NEW_FILES = ['v018-derivations', 'v019-designs-es', 'v019-designs-mw', 'v019-unguided', 'v019-unguided-2', 'v019-unguided-3', 'v019-unguided-4', 'v019-thin', 'v019-hard'];
const newIds = NEW_FILES.flatMap(f => JSON.parse(fs.readFileSync(path.join(root, 'new', f + '.json'), 'utf8')).map(x => x.id));
const contentIds = new Set(fs.readdirSync(path.join(root, 'content/problems')).filter(f => f.endsWith('.json'))
  .flatMap(f => JSON.parse(fs.readFileSync(path.join(root, 'content/problems', f), 'utf8')).map(x => x.id)));
const NP = DATA.items.filter(x => x.kind === 'newproblem');
const ND = DATA.items.filter(x => x.kind === 'draft').length;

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
const U = `http://localhost:${server.address().port}/review/drafts.html`;

let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

// データ：種類ごとの数。新しい問題は new/ の NEW_FILES のファイルの全問で，どれも content/ に無い
ok(ND + NP.length === N && ND === DATA.counts.drafts && NP.length === DATA.counts.newProblems, `種類ごとの数（下書き ${ND}・新しい問題 ${NP.length}）`);
ok(newIds.length === 31 && newIds.every(i => !contentIds.has(i)) && JSON.stringify(NP.map(x => x.id).sort()) === JSON.stringify([...newIds].sort()),
  `新しい問題 ${newIds.length} 件は new/ の ${NEW_FILES.length} ファイルの全問で content/ に無い`);
const unguided = NP.filter(x => x.problem.tags.includes('誘導を外した版'));
ok(unguided.length === 12 && unguided.every(x => x.source?.found), `誘導を外した版 ${unguided.length} 問はすべて元にした問題が見つかる`);

// AI の名前の一覧が tools/techreview.py と同じ（画面と取り込みで同じ名前を拒否する）
const pyNames = /AI_NAMES = \(([^)]*)\)/.exec(fs.readFileSync(path.join(root, 'tools/techreview.py'), 'utf8'))[1].match(/'[^']+'/g).join(',');
const jsNames = /AI_NAMES = \[([^\]]*)\]/.exec(fs.readFileSync(path.join(root, 'review/drafts.js'), 'utf8'))[1].match(/'[^']+'/g).join(',');
ok(pyNames === jsNames, `AI の名前の一覧が techreview.py と同じ（${jsNames}）`);
// 下書きの確認画面は配信しない（人の確認前の AI の下書きを含む）。CSP つきで確かめるため，検査用にだけ dist の写しへ置く
ok(!fs.readdirSync(path.join(dist, 'review')).some(f => f.startsWith('drafts.')), '通常版の dist に下書きの確認画面（review/drafts.*）が入らない');
for (const f of fs.readdirSync(path.join(root, 'review')).filter(f => f.startsWith('drafts.'))) fs.copyFileSync(path.join(root, 'review', f), path.join(dist, 'review', f));
ok(!fs.readFileSync(path.join(dist, 'sw.js'), 'utf8').includes('review'), 'Service Worker は review/ を保存しない');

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
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('spinoza.review.drafts.v1') || '{"items":{}}').items);
const mathDone = (page) => page.waitForFunction(() => document.querySelector('#dpanel')?.dataset.math === '1' && window.renderMathInElement, null, { timeout: 10000 });
const listCount = (page) => page.locator('.list button').count();
const csvPath = path.join(dist, 'drafts.csv');
try {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, colorScheme: 'light', acceptDownloads: true });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(U);
  await page.waitForSelector('.list button');
  ok(await listCount(page) === N && N >= 70, `下書きと新しい問題 ${N} 件が並ぶ`);
  ok(await lum(page) > 0.5, 'ライト：地が明るい');

  // 全件：数式が描け、幅 375 で横にはみ出さない。AI の判定を AI と示す
  let bad = [], wide = [], unlabeled = [], katex = 0;
  for (let i = 0; i < N; i++) {
    await page.locator('.list button').nth(i).click();
    await mathDone(page);
    const id = await page.locator('.list button.on').getAttribute('data-id');
    if (await page.locator('#dpanel .katex-error').count()) bad.push(id);
    katex += await page.locator('#dpanel .katex').count();
    if (await overflow(page) > 1) wide.push(id);
    if (!(await page.locator('.aibox h3').textContent()).includes('AI の判定（人の確認ではない）')) unlabeled.push(id);
  }
  ok(await page.evaluate(() => document.querySelector('.list').scrollTop) > 0, '描き直しても一覧の位置を保つ（最後の問題を選んだあと）');
  ok(bad.length === 0, `全件で KaTeX の誤りが無い（${bad.slice(0, 5).join(' ')}）`);
  ok(katex > N * 5, `数式を KaTeX で描いた（${katex} 個）`);
  ok(wide.length === 0, `幅 375：全件で横にはみ出さない（${wide.slice(0, 5).join(' ')}）`);
  ok(unlabeled.length === 0, `全件で AI の判定を「AI の判定（人の確認ではない）」と示す（${unlabeled.slice(0, 3).join(' ')}）`);

  // 答え・問題文の問題を目立たせる
  const withIssue = DATA.items.find(x => x.draft.answerIssue);
  await page.goto(U + '#' + withIssue.id); await page.reload();
  await mathDone(page);
  ok(await page.locator('.dr-issue').count() === 1, `答え・問題文の問題を目立たせる（${withIssue.id}）`);
  ok(await page.locator('.original').count() === 1 && (await page.locator('.original').textContent()).includes('公式の答え'), '元の問題文・公式の答え・今の解説を並べる');

  // 新しい問題：アプリに入っていないと示す・元にした問題・AI の判定・入力の行
  const npSrc = NP.find(x => x.source), npNoRev = NP.find(x => !x.aiReview.length);
  await page.goto(U + '#' + npSrc.id); await page.reload();
  await mathDone(page);
  ok((await page.locator('.dr-new').textContent()).includes('まだアプリに入っていない'), `新しい問題は「まだアプリに入っていない」と示す（${npSrc.id}）`);
  ok((await page.locator('.original').textContent()).includes(npSrc.source.id), `元にした問題（${npSrc.source.id}）の問題文を並べる`);
  const npText = await page.locator('#dpanel').textContent();
  ok(['問題文', '答え', '解説', '着想', '入力の行', 'テーマ', '小問ごとの独立な検算'].every(w => npText.includes(w)) && await page.locator('ol.dr-input li').count() === npSrc.problem.input.length,
    '新しい問題：テーマ・問題文・答え・解説・着想・入力の行・AI の判定を出す');
  if (npNoRev) {
    await page.goto(U + '#' + npNoRev.id); await page.reload();
    await mathDone(page);
    ok((await page.locator('.aibox').textContent()).includes('判定のファイルが drafts/ に無い'), `AI の判定が無い新しい問題はそう示す（${npNoRev.id}）`);
  }

  // 絞り込み
  await page.selectOption('#dfilt', 'draft');
  ok(await listCount(page) === ND, `絞り込み：解説の下書き ${ND} 件`);
  await page.selectOption('#dfilt', 'newproblem');
  ok(await listCount(page) === NP.length && (await page.locator('#dfilt option[value="newproblem"]').textContent()).startsWith('新しい問題（AI 作成）'), `絞り込み：新しい問題（AI 作成） ${NP.length} 件`);
  await page.selectOption('#dfilt', 'answer');
  ok(await listCount(page) === DATA.counts.answerIssue && DATA.counts.answerIssue > 0, `絞り込み：答え・問題文の問題 ${DATA.counts.answerIssue} 件`);
  await page.selectOption('#dfilt', 'aifix');
  const nfix = DATA.items.filter(x => x.aiReview.some(r => r.verdict === 'fix')).length;
  ok(await listCount(page) === nfix && nfix > 0, `絞り込み：AI が「直してから」 ${nfix} 件`);
  await page.selectOption('#dfilt', 'undecided');
  ok(await listCount(page) === N, '絞り込み：未判断（はじめは全件）');
  await page.selectOption('#dfilt', 'all');

  // 確認者なし・AI の名前では記録しない
  const first = DATA.items[0], second = DATA.items[1];
  await page.locator(`.list button[data-id="${first.id}"]`).click();
  await page.locator('.decide button[data-d="adopt"]').click();
  ok(Object.keys(await stored(page)).length === 0, '確認者が空なら記録しない');
  ok((await page.locator('#who-msg').textContent()).includes('名前'), '確認者が空：知らせる');
  for (const name of ['Claude', 'gpt (review)', 'AI（独立の検算）', 'assistant']) {
    await page.fill('#reviewer', name); await page.locator('#reviewer').dispatchEvent('change');
    await page.locator('.decide button[data-d="adopt"]').click();
    ok(Object.keys(await stored(page)).length === 0, `確認者が AI の名前（${name}）なら記録しない`);
  }
  ok((await page.locator('#who-msg').textContent()).includes('AI の名前'), 'AI の名前：知らせる');

  // 人の名前で記録
  await page.fill('#reviewer', 'テスト確認者'); await page.locator('#reviewer').dispatchEvent('change');
  // メモを先に書いてから判断を押す（押したときにメモ欄の change が先に走っても，メモが落ちない）
  await page.locator('#dnote').fill('式 (3) の符号, "要確認"');
  await page.locator('.decide button[data-d="adopt"]').click();
  await page.locator(`.list button[data-id="${second.id}"]`).click();
  await page.locator('.decide button[data-d="reject"]').click();
  let st = await stored(page);
  ok(st[first.id]?.decision === 'adopt' && st[first.id].digest === first.digest && st[first.id].note.includes('要確認') && st[second.id]?.decision === 'reject',
    '人の名前の判断を指紋・メモつきで記録');
  ok(await page.locator('.decide .chip.local').count() === 1, '「この端末」の判断と示す');
  await page.selectOption('#dfilt', 'undecided');
  ok(await listCount(page) === N - 2, '絞り込み：判断したものは未判断から消える');
  await page.selectOption('#dfilt', 'all');
  // 同じボタンをもう一度押すと取り消し → もう一度記録
  await page.locator('.decide button[data-d="reject"]').click();
  ok(!(await stored(page))[second.id], '同じボタンをもう一度押すと取り消し');
  await page.locator('.decide button[data-d="fix"]').click();
  ok((await stored(page))[second.id]?.decision === 'fix', '直してから採用を記録');
  // 新しい問題の判断
  const np = NP[NP.length - 1];
  await page.locator(`.list button[data-id="${np.id}"]`).click();
  await page.locator('#dnote').fill('段階を確かめる');
  await page.locator('.decide button[data-d="hold"]').click();
  st = await stored(page);
  ok(st[np.id]?.decision === 'hold' && st[np.id].kind === 'newproblem' && st[np.id].digest === np.digest && st[np.id].note === '段階を確かめる', `新しい問題の判断を種類・指紋つきで記録（${np.id}）`);

  // 再読み込みで残る
  await page.reload();
  await page.waitForSelector('.list button');
  st = await stored(page);
  ok(st[first.id]?.decision === 'adopt' && st[second.id]?.decision === 'fix' && st[np.id]?.decision === 'hold' && (await page.inputValue('#reviewer')) === 'テスト確認者', '再読み込みしても判断と確認者が残る');
  await page.locator(`.list button[data-id="${first.id}"]`).click();
  ok((await page.locator('.decide button.on').textContent()) === '採用' && (await page.inputValue('#dnote')).includes('要確認'), '再読み込みのあとも選んだ判断とメモが出る');

  // CSV の書き出し
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  await dl.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, 'utf8');
  ok(csv.startsWith('\ufeffkind,problem_id,group,digest,decision,reviewer,date,note\r\n'), 'CSV：BOM と列名');
  ok(csv.includes(`draft,${first.id},${first.group},${first.digest},adopt,テスト確認者,`) && csv.includes('"式 (3) の符号, ""要確認"""'), 'CSV：行の中身とメモの引用');
  ok(csv.includes(`newproblem,${np.id},${np.group},${np.digest},hold,テスト確認者,`), 'CSV：新しい問題の行は kind newproblem');
  ok(csv.trim().split('\r\n').length === 4, 'CSV：判断 3 件');

  // 読み込み（別の端末の続き）：指紋の合わない行・AI の名前の行は入れない
  const third = DATA.items[2];
  const extra = [`draft,${third.id},${third.group},000000000000,adopt,テスト確認者,2026-12-27,古い版`,
    `draft,${DATA.items[3].id},${DATA.items[3].group},${DATA.items[3].digest},adopt,Claude,2026-12-27,AI`,
    `draft,${DATA.items[4].id},${DATA.items[4].group},${DATA.items[4].digest},constructor,テスト確認者,2026-12-27,継承した名前`,
    `draft,${NP[0].id},${NP[0].group},${NP[0].digest},adopt,テスト確認者,2026-12-27,種類が違う`,
    `newproblem,${NP[1].id},${NP[1].group},000000000000,adopt,テスト確認者,2026-12-27,古い版`,
    `newproblem,${NP[2].id},${NP[2].group},${NP[2].digest},adopt,ChatGPT,2026-12-27,AI`].join('\r\n') + '\r\n';
  fs.writeFileSync(path.join(dist, 'more.csv'), csv + extra);
  await page.evaluate(() => localStorage.removeItem('spinoza.review.drafts.v1'));
  await page.reload();
  await page.waitForSelector('.list button');
  ok(Object.keys(await stored(page)).length === 0, '消したあとは 0');
  await page.setInputFiles('#import', path.join(dist, 'more.csv'));
  await page.waitForFunction(() => /読み込み/.test(document.querySelector('#pending').textContent));
  st = await stored(page);
  const msg = await page.locator('#pending').textContent();
  ok(st[first.id]?.decision === 'adopt' && st[second.id]?.decision === 'fix' && st[first.id].note.includes('"要確認"'), 'CSV を読み込むと判断が戻る（メモも）');
  ok(st[np.id]?.decision === 'hold' && st[np.id].kind === 'newproblem' && st[np.id].note === '段階を確かめる', 'CSV を読み込むと新しい問題の判断も戻る');
  ok(!st[third.id] && !st[DATA.items[3].id] && !st[DATA.items[4].id], '指紋の合わない行・AI の名前の行・判断の名前が不明（constructor）の行は入れない');
  ok(!st[NP[0].id] && !st[NP[1].id] && !st[NP[2].id], '新しい問題でも，種類の違う行・指紋の合わない行・AI の名前の行は入れない');
  ok(/読み込み 3 件/.test(msg) && /入れなかった行 6 件/.test(msg) && /下書きが変わったもの 2 件/.test(msg), `入れなかった行と、下書きが変わった行の数を知らせる（${msg}）`);

  // この端末の判断の方が新しければ，古い日付の行で置き換えない
  fs.writeFileSync(path.join(dist, 'old.csv'), '\ufeffkind,problem_id,group,digest,decision,reviewer,date,note\r\n'
    + `draft,${first.id},${first.group},${first.digest},reject,別の確認者,2000-01-01,古い判断\r\n`);
  await page.setInputFiles('#import', path.join(dist, 'old.csv'));
  await page.waitForFunction(() => /この端末の判断の方が新しい|入れなかった行 1 件/.test(document.querySelector('#pending').textContent));
  st = await stored(page);
  ok(st[first.id]?.decision === 'adopt' && st[first.id].by === 'テスト確認者', 'この端末の判断の方が新しければ，古い日付の行で置き換えない');

  // 壊れた #…（URI として読めない）でも画面が出る
  await page.goto(U + '#%E0%A4%A'); await page.reload();
  await page.waitForSelector('.list button', { timeout: 5000 }).catch(() => {});
  ok(await page.locator('.list button').count() === N, '壊れた #… でも一覧が出る');

  // 下書きが変わった（指紋が違う）判断は「やり直す」と出し、未判断に数える
  await page.evaluate(([id]) => {
    const s = JSON.parse(localStorage.getItem('spinoza.review.drafts.v1'));
    s.items[id].digest = 'ffffffffffff';
    localStorage.setItem('spinoza.review.drafts.v1', JSON.stringify(s));
  }, [first.id]);
  await page.goto(U + '#' + first.id); await page.reload();
  await page.waitForSelector('.decide');
  ok((await page.locator('.decide').textContent()).includes('下書きが変わった') && await page.locator('.decide button.on').count() === 0, '下書きが変わった判断は無効と示す');
  await page.selectOption('#dfilt', 'undecided');
  ok(await listCount(page) === N - 2, '下書きが変わった判断は未判断に数える（判断 3 件のうち 1 件が無効）');
  ok(await overflow(page) <= 1, '幅 375：判断のあとも横にはみ出さない');
  ok(errs.length === 0, `ライト：スクリプトの誤り・CSP の違反なし（${errs.slice(0, 3).join(' / ')}）`);
  await ctx.close();

  // ダーク
  const dctx = await browser.newContext({ viewport: { width: 375, height: 812 }, colorScheme: 'dark' });
  const dp = await dctx.newPage();
  watch(dp);
  await dp.goto(U + '#' + withIssue.id);
  await dp.waitForSelector('.dr-issue');
  await mathDone(dp);
  ok(await lum(dp) < 0.2, 'ダーク：地が暗い');
  ok(await overflow(dp) <= 1, 'ダーク・幅 375：横にはみ出さない');
  ok(await dp.locator('#dpanel .katex').count() > 0, 'ダーク：数式を描く');
  await dp.click('.theme [data-t="light"]');
  ok(await lum(dp) > 0.5, '表示の切り替え：ダークの端末でもライトにできる');
  await dp.setViewportSize({ width: 1280, height: 900 });
  const cols = await dp.evaluate(() => getComputedStyle(document.querySelector('.cmp')).gridTemplateColumns.split(' ').length);
  ok(cols === 2, '広い画面では元の問題と下書きを横に並べる');
  ok(errs.length === 0, `ダーク：スクリプトの誤り・CSP の違反なし（${errs.slice(0, 3).join(' / ')}）`);
  await dctx.close();
} finally {
  await browser.close();
  server.close();
  fs.rmSync(dist, { recursive: true, force: true });
}
console.log(`下書きの確認画面：${pass} 件合格` + (fail ? `、${fail} 件失敗` : ''));
process.exit(fail ? 1 : 0);
