// 構造化解説（v0.15）の通し操作：全ブロックの描画・数式・グラフの軸と単位と凡例・図のラベル・スマホ／タブレット／PC・ダーク・
// オフライン・問題の画面での新旧の共存・ワークベンチへの引き継ぎと戻り・学習記録への非干渉
import { chromium, startServer, openPage } from './ui_screens.mjs';
import { readFileSync, readdirSync } from 'node:fs';

const srv = await startServer();
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
// 解説を出す：入力欄に誤った値を入れて判定し、「答えを見る（あきらめる）」
const reveal = async (page) => { for (const el of await page.locator('#inputs input').all()) await el.fill('0'); await page.click('#judge'); await wait(page, 500); await page.click('#giveup'); await wait(page, 2200); };
const IDS = readdirSync('content/explanations').filter(f => f.endsWith('.json')).map(f => f.replace('.json', '')).sort();   // v0.17〜：全件（9 問）
const EX = Object.fromEntries(IDS.map(id => [id, JSON.parse(readFileSync(`content/explanations/${id}.json`, 'utf8'))]));
const measure = (page) => page.evaluate(() => ({
  hscroll: document.documentElement.scrollWidth > innerWidth,
  katexErr: document.querySelectorAll('.ex .katex-error').length,
  mathOver: [...document.querySelectorAll('.ex .katex-display, .ex .ex-result')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => `${e.closest('[id^=ex-]')?.id}:${e.scrollWidth}>${e.clientWidth}`),
  labelsOut: [...document.querySelectorAll('.exfig-label')].filter(l => { const r = l.getBoundingClientRect(), f = l.closest('.exfig-box').getBoundingClientRect(); return r.left < f.left - 1 || r.right > f.right + 1 || r.top < f.top - 1 || r.bottom > f.bottom + 1; }).length,
  labelsEmpty: [...document.querySelectorAll('.exfig-label')].filter(l => !l.querySelector('.katex')).length,
  blocks: [...document.querySelectorAll('.ex [id^="ex-"]')].map(e => e.id),
  plots: [...document.querySelectorAll('.ex-plot')].map(h => ({ x: h.dataset.xlab, y: h.dataset.ylab, n: +h.dataset.series, canvas: !!h.querySelector('canvas[role=img][aria-label]'), legend: h.querySelectorAll('.splot-legend span').length, keys: h.querySelectorAll('.splot-legend svg line').length, w: h.getBoundingClientRect().width })),
  figs: [...document.querySelectorAll('.exfig-box[role=img]')].map(f => f.getAttribute('aria-label').length),
}));

try {
  // ---- 各画面幅・配色で、4 問の解説の画面
  for (const [label, vp, scheme] of [['スマホ', { width: 390, height: 844 }, 'light'], ['スマホ・ダーク', { width: 390, height: 844 }, 'dark'], ['タブレット', { width: 820, height: 1180 }, 'light'], ['PC・ダーク', { width: 1280, height: 900 }, 'dark']]) {
    const { ctx, page } = await openPage(browser, { viewport: vp, scheme });
    for (const id of IDS) {
      await page.goto(srv.url + '#ex=' + id); await wait(page, 2800);   // 広い式の測り直し（0.8 s・2.0 s）のあと
      const m = await measure(page), ex = EX[id];
      const expectBlocks = ex.blocks.filter(b => b.type !== 'graph').map(b => `ex-${id}-${b.id}`);
      const graphs = ex.blocks.filter(b => b.type === 'graph');
      ok(!m.hscroll && m.katexErr === 0 && m.mathOver.length === 0, `${label} ${id}：横にはみ出さず、数式の誤り 0・画面より広い式 0（${JSON.stringify([m.hscroll, m.katexErr, m.mathOver])}）`);
      ok(expectBlocks.every(b => m.blocks.includes(b)), `${label} ${id}：全ブロック（${ex.blocks.length}）を描く`);
      ok(m.plots.length === graphs.length && m.plots.every((p, i) => p.canvas && p.n === graphs[i].series.length && p.legend === graphs[i].series.length && p.keys === graphs[i].series.length && p.x === `${graphs[i].xAxis.label}${graphs[i].xAxis.unit ? ` [${graphs[i].xAxis.unit}]` : ''}` && p.y.startsWith(graphs[i].yAxis.label)),
        `${label} ${id}：グラフ ${graphs.length} 枚に代替テキスト・軸の名前と単位・凡例（線種つき）`);
      const nfig = ex.blocks.filter(b => b.type === 'diagram' && b.figure).length;
      if (nfig) ok(m.figs.length === nfig && m.figs.every(n => n > 40) && m.labelsOut === 0 && m.labelsEmpty === 0, `${label} ${id}：図 ${nfig} 枚に代替テキスト、ラベルはすべて KaTeX で描かれ図の中（はみ出し ${m.labelsOut}）`);
      if (vp.width >= 820) ok(m.plots.every(p => p.w > 600), `${label} ${id}：広い画面ではグラフを広く使う`);
      ok(ex.review.status === 'human-checked' ? (await page.locator('.ex-head').innerText()).includes(`人が確認済み（${ex.review.human.by}・${ex.review.human.at}）`) : /AI 作成・人による確認待ち/.test(await page.locator('.ex-head').innerText()), `${label} ${id}：確認の状態（${ex.review.status}）を表示`);
    }
    ok(page.errors.length === 0, `${label}：ページのエラーなし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }

  // ---- ワークベンチへの引き継ぎと戻り・学習記録への非干渉
  {
    const { ctx, page } = await openPage(browser, { viewport: { width: 390, height: 844 } });
    await page.goto(srv.url + '#today'); await wait(page, 1500);
    const before = await page.evaluate(() => localStorage.getItem('lemma-physics.v1'));
    for (const id of ['PM-03-001', 'PM-03-002', 'WV-01-010']) {
      await page.goto(srv.url + '#ex=' + id); await wait(page, 2000);
      const sim = EX[id].blocks.find(b => b.type === 'simulation');
      await page.click('.ex-simlink'); await wait(page, 2200);
      const h = decodeURIComponent(await page.evaluate(() => location.hash));
      ok(h.startsWith(`#lab=${sim.model}?`) && h.includes(`from=${id}`) && await page.locator('.lab-from').count() === 1, `${id}：シミュレーションへ（${h.slice(0, 70)}）`);
      const vals = await page.evaluate(() => [...document.querySelectorAll('.lab-param input[type=number]')].map(e => +e.value));
      const want = [...Object.values(sim.params), ...Object.values(sim.init)];
      ok(want.every(v => vals.includes(v)) && await page.locator('#lt').inputValue() === String(sim.tEnd), `${id}：パラメータ・初期条件・終わりの時刻を引き継ぐ（${want.join(', ')}）`);
      ok(/計算できた|数値解/.test(await page.locator('#lsum').innerText()), `${id}：ワークベンチで計算できる`);
      await page.click('.lab-from a'); await wait(page, 1800);
      ok(await page.evaluate(() => location.hash) === `#ex=${id}` && await page.locator('.ex').count() === 1, `${id}：解説に戻る`);
    }
    const th = await (async () => { await page.goto(srv.url + '#ex=PM-03-001'); await wait(page, 1800); await page.click('.ex-simlink'); await wait(page, 2000); return page.locator('#ltheory').innerText(); })();
    ok(/2 1\/s/.test(th) && /3 rad\/s/.test(th), 'PM-03-001 の条件で、ワークベンチの理論値が解説の答え（γ = 2、角振動数 3）と一致');
    ok(await page.evaluate(() => localStorage.getItem('lemma-physics.v1')) === before, '解説の画面とワークベンチを行き来しても学習記録（lemma-physics.v1）は変わらない');
    ok(page.errors.length === 0, '引き継ぎ：ページのエラーなし ' + page.errors.slice(0, 2).join(' / '));
    await ctx.close();
  }

  // ---- 問題の画面：解いたあとの解説で、構造化解説が先頭・旧形式は折りたたんで残る。構造化解説の無い問題は今までどおり
  {
    const { ctx, page } = await openPage(browser, { viewport: { width: 390, height: 844 } });
    await page.goto(srv.url + '#ids=PM-03-002'); await wait(page, 2200);
    await page.locator('#conf button').nth(1).click(); await reveal(page);
    ok(await page.locator('#solbox .ex').count() === 1 && await page.locator('#solbox details.ex-old .qhtml.sol').count() === 1, '問題の画面：構造化解説を先頭に出し、旧形式の解説は「これまでの解説」に残す');
    const order = await page.evaluate(() => { const b = document.querySelector('#solbox'); return [...b.children].map(c => c.className.split(' ')[0]); });
    ok(order.indexOf('exwrap') < order.indexOf('ex-old'), `問題の画面：構造化解説 → 旧形式の順（${order.join(',')}）`);
    ok(await page.locator('#solbox .ex-plot canvas').count() === 1, '問題の画面でもグラフを描く');
    await page.goto(srv.url + '#ids=PM-03-006'); await wait(page, 2200);
    await page.locator('#conf button').nth(1).click(); await reveal(page);
    ok(await page.locator('#solbox .ex').count() === 0 && await page.locator('#solbox .ex-old').count() === 0 && await page.locator('#solbox .qhtml.sol').count() === 1, '構造化解説の無い問題は、旧形式の解説をそのまま出す');
    await page.goto(srv.url + '#ex=PM-03-006'); await wait(page, 1500);
    ok(/構造化解説がまだありません/.test(await page.locator('.ex-page').innerText()), '構造化解説の無い問題の #ex は、そう知らせる');
    ok(page.errors.length === 0, '問題の画面：ページのエラーなし ' + page.errors.slice(0, 2).join(' / '));
    await ctx.close();
  }

  // ---- 分けた読み込み（v0.16）：開いた問題の解説だけを取りに行く
  {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const page = await c.newPage(); const reqs = [];
    page.on('request', r => { const u = new URL(r.url()); if (u.pathname.includes('/data/x/') || u.pathname.endsWith('/explanations.json')) reqs.push(u.pathname.split('/data/')[1] + u.search); });
    await page.goto(srv.url + '#ex=PM-03-001'); await wait(page, 2000);
    ok(await page.locator('.ex').count() === 1, '分けた形でも #ex に解説が出る');
    const body = reqs.filter(r => r.startsWith('x/') && r !== 'x/index.json');
    ok(reqs.includes('x/index.json') && body.length === 1 && /^x\/PM-03-001\.json\?h=[0-9a-f]{10}$/.test(body[0]), '一覧と、開いた問題の解説 1 件だけを読む（中身のハッシュつき） ' + reqs.join(' '));
    ok(!reqs.some(r => r.includes('explanations.json')), 'v0.15 の 1 ファイルの形は読まない');
    await c.close();
  }

  // ---- オフライン：一度開いたあと、通信なしで解説の画面が出る（Service Worker が一覧と解説を持つ）
  {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
    const page = await c.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    await page.goto(srv.url + '#today');
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    await page.reload(); await wait(page, 1500);
    const cached = await page.evaluate(async () => {
      const xi = await caches.match('data/x/index.json'); if (!xi) return 'no index';
      const items = (await xi.json()).items; const c = await caches.open('spinoza-chunks');
      for (const [pid, h] of Object.entries(items)) if (!(await c.match(`data/x/${pid}.json?h=${h}`))) return 'missing ' + pid;
      return 'ok';
    });
    ok(cached === 'ok', 'インストール時に構造化解説の一覧と（件数が少ないうちは）全件をキャッシュする ' + cached);
    await page.goto(srv.url + '#ex=PM-03-001'); await wait(page, 2000);
    await c.setOffline(true);
    await page.goto(srv.url + '#ex=ME-01-003'); await page.reload(); await wait(page, 2500);
    ok(await page.locator('.ex').count() === 1 && await page.locator('.exfig svg').count() === 1, 'オフラインでも構造化解説（図を含む）を表示する');
    await c.setOffline(false);
    ok(errs.length === 0, 'オフライン：ページのエラーなし ' + errs.slice(0, 2).join(' / '));
    await c.close();
  }
} finally {
  await browser.close(); srv.close();
}
console.log(`e2e_explain: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
