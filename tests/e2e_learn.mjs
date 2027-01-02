// 講義の画面（#lec=、v0.20.2〜 試作）の通し操作：全ブロックの描画・数式・目次・理解度チェック・操作できるグラフ・
// ワークベンチへの引き継ぎ・スマホ／PC・ダーク・オフライン・学習記録への非干渉
import { chromium, startServer, openPage } from './ui_screens.mjs';
import { readFileSync, readdirSync } from 'node:fs';

const srv = await startServer();
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const IDS = readdirSync('content/lectures').filter(f => f.endsWith('.json')).map(f => f.replace('.json', '')).sort();
const LEC = Object.fromEntries(IDS.map(id => [id, JSON.parse(readFileSync(`content/lectures/${id}.json`, 'utf8'))]));
const flat = (bs) => bs.flatMap(b => b.type === 'aside' ? [b, ...flat(b.blocks)] : [b]);
const measure = (page) => page.evaluate(() => ({
  hscroll: document.documentElement.scrollWidth > innerWidth,
  katexErr: document.querySelectorAll('.lx-page .katex-error').length,
  mathOver: [...document.querySelectorAll('.lx-body .katex-display, .lx-body .ex-result')].filter(e => e.scrollWidth > e.clientWidth + 1 && !e.closest('.ex-math')).length,
  ids: [...document.querySelectorAll('.lx-body [id^="lx-"]')].map(e => e.id),
  unknown: [...document.querySelectorAll('.lx-body .ex-unknown')].map(e => e.dataset.type),
  canvases: document.querySelectorAll('.lx-plot canvas').length,
  sliders: document.querySelectorAll('.lx-slider input[type=range]').length,
  chip: document.querySelector('.lx-head .ex-head')?.innerText || '',
  toc: document.querySelectorAll('.lx-tocbtn').length,
  tocOpen: document.querySelector('.lx-toc')?.open,
  bodyW: document.querySelector('.lx-body')?.getBoundingClientRect().width,
}));

try {
  for (const [label, vp, scheme] of [['スマホ', { width: 375, height: 812 }, 'light'], ['スマホ・ダーク', { width: 390, height: 844 }, 'dark'], ['PC', { width: 1280, height: 900 }, 'light']]) {
    const { ctx, page } = await openPage(browser, { viewport: vp, scheme });
    for (const id of IDS) {
      const lec = LEC[id];
      await page.goto(srv.url + '#lec=' + id); await wait(page, 2800);
      const m = await measure(page);
      const want = flat(lec.blocks).filter(b => b.type !== 'plot').map(b => `lx-${id}-${b.id}`);
      ok(!m.hscroll && m.katexErr === 0, `${label} ${id}：横にはみ出さず、数式の誤り 0（${JSON.stringify([m.hscroll, m.katexErr])}）`);
      ok(want.every(x => m.ids.includes(x)), `${label} ${id}：全ブロック（${want.length}）を描く（無いもの：${want.filter(x => !m.ids.includes(x)).slice(0, 3).join(',')}）`);
      ok(m.unknown.length === 0, `${label} ${id}：表示できない要素が無い（${m.unknown.join(',')}）`);
      const plots = flat(lec.blocks).filter(b => b.type === 'plot');
      ok(m.canvases === plots.length && m.sliders === plots.reduce((a, b) => a + Object.keys(b.params || {}).length, 0), `${label} ${id}：操作できるグラフ ${plots.length} 枚とスライダー`);
      ok(lec.review.status === 'human-checked' ? /人が確認済み（物理・数学：Mitoka・教育：Mitoka）/.test(m.chip) : /AI 作成・人による確認待ち/.test(m.chip) && lec.review.status === 'ai-draft', `${label} ${id}：確認の状態（${lec.review.status}）のとおりに表示`);
      ok(m.toc === lec.blocks.filter(b => b.type === 'section').length, `${label} ${id}：目次に節がすべて並ぶ`);
      ok(vp.width >= 900 ? m.tocOpen === true : m.tocOpen === false, `${label} ${id}：目次は広い画面では開き、スマホでは畳む`);
      if (vp.width >= 900) ok(m.bodyW <= 700, `${label} ${id}：本文の幅は読みやすい幅に抑える（${Math.round(m.bodyW)}px）`);
    }
    ok(page.errors.length === 0, `${label}：ページのエラーなし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }

  // ---- 操作：目次・理解度チェック・グラフのスライダー・ワークベンチ・学習記録への非干渉・節への直接のリンク
  {
    const id = 'lec-lagrange-equation', lec = LEC[id];
    const { ctx, page } = await openPage(browser, { viewport: { width: 390, height: 844 } });
    await page.goto(srv.url + '#today'); await wait(page, 1500);
    const before = await page.evaluate(() => localStorage.getItem('lemma-physics.v1'));
    await page.goto(srv.url + '#lec=' + id); await wait(page, 2500);
    // 目次：節へ移り、URL の節が変わる（画面は作り直さない）
    await page.click('.lx-toc summary'); await wait(page, 200);
    await page.click('.lx-tocbtn[data-sec="s-pend"]'); await wait(page, 600);
    const top = await page.evaluate(() => document.getElementById('lx-lec-lagrange-equation-s-pend').getBoundingClientRect().top);
    ok(top >= 0 && top < 200 && (await page.evaluate(() => location.hash)).endsWith('/s-pend'), `目次で単振り子の節へ（上端 ${Math.round(top)}px・URL の節）`);
    // 4 択：誤り → 違います・解説、正解 → 正解
    const q = (qid) => page.locator(`.lx-quiz[data-quiz="${qid}"]`);
    await q('q-dof').locator('.lx-opt[data-i="0"]').click(); await wait(page, 100);
    ok((await q('q-dof').locator('.lx-verdict').innerText()) === '違います' && await q('q-dof').locator('.lx-explain').isVisible(), '4 択：誤りは「違います」と解説');
    await q('q-dof').locator('.lx-opt[data-i="1"]').click(); await wait(page, 100);
    ok((await q('q-dof').locator('.lx-verdict').innerText()) === '正解', '4 択：正解');
    await q('q-min').locator('.lx-opt[data-i="false"]').click(); await wait(page, 100);
    ok((await q('q-min').locator('.lx-verdict').innerText()) === '正解', '正誤：正解');
    // 式の入力：書き方が違っても同じなら正解。読めない式は解説を出さない
    await q('q-pend').locator('.lx-in').fill('-g/l*sin(theta)'); await q('q-pend').locator('.lx-go').click(); await wait(page, 100);
    ok((await q('q-pend').locator('.lx-verdict').innerText()) === '正解', '式の入力：-g/l*sin(theta) は正解');
    await q('q-dldx').locator('.lx-in').fill('-k*('); await q('q-dldx').locator('.lx-in').press('Enter'); await wait(page, 100);
    ok(!(await q('q-dldx').locator('.lx-explain').isVisible()) && (await q('q-dldx').locator('.lx-verdict').innerText()) !== '正解', '式の入力：読めない式では解説を出さない（答えを漏らさない）');
    // グラフのスライダーを動かすと値が変わる
    const sl = page.locator('.lx-slider input[type=range]').first();
    await sl.fill('2.5'); await wait(page, 100);
    ok((await page.locator('.lx-slider output').first().innerText()) === '2.5', 'グラフのスライダーを動かすと値が変わる');
    // 学習目標の「チェックへ」
    await page.locator('.lx-jump').first().click(); await wait(page, 500);
    const qtop = await page.evaluate(() => document.getElementById('lx-lec-lagrange-equation-q-dof').getBoundingClientRect().top);
    ok(qtop >= 0 && qtop < 300, '学習目標から理解度チェックへ移る');
    // 関連問題のリンクは存在する問題だけ
    ok(await page.locator('.lx-practice a').count() === lec.rel.practice.length, '関連問題のリンク');
    // ワークベンチへ
    await page.click('.ex-simlink'); await wait(page, 2200);
    const h = decodeURIComponent(await page.evaluate(() => location.hash));
    ok(h.startsWith('#lab=pendulum?') && h.includes('θ0=0.3'), `シミュレーションの条件を引き継いでワークベンチへ（${h.slice(0, 60)}）`);
    const after = await page.evaluate(() => localStorage.getItem('lemma-physics.v1'));
    ok(before === after, '講義を読んで理解度チェックに答えても、学習記録（lemma-physics.v1）は変わらない');
    // 節を指定した URL で直接開く
    await page.goto(srv.url + '#lec=' + id + '/s-notmin'); await wait(page, 2500);
    const t2 = await page.evaluate(() => document.getElementById('lx-lec-lagrange-equation-s-notmin').getBoundingClientRect().top);
    ok(t2 >= 0 && t2 < 200, `#lec=…/s-notmin で節から開く（上端 ${Math.round(t2)}px）`);
    // 無い講義
    await page.goto(srv.url + '#lec=lec-no-such'); await wait(page, 1200);
    ok(/見つかりません/.test(await page.locator('.lx-page').innerText()), '無い講義は「見つかりません」');
    ok(page.errors.length === 0, `操作：ページのエラーなし ${page.errors.slice(0, 2).join(' / ')}`);

    await ctx.close();
  }

  // ---- 計算パネル（v0.20.5〜）：記号計算の結果・書き換え・扱えない式・はみ出し
  for (const [label, vp] of [['スマホ', { width: 375, height: 812 }], ['PC', { width: 1280, height: 900 }]]) {
    const { ctx, page } = await openPage(browser, { viewport: vp });
    await page.goto(srv.url + '#lec=lec-lagrange-equation/s-pend'); await wait(page, 2500);
    const box = page.locator('.lx-calc[data-calc="k-pend"]');
    await box.locator('.lx-cgo').click(); await wait(page, 1200);
    const r1 = await box.evaluate(b => ({ chip: b.querySelector('.lx-ckind')?.innerText || '', katex: b.querySelectorAll('.lx-cout .katex').length, err: b.querySelectorAll('.lx-cout .katex-error').length, res: b.querySelector('.ex-result')?.innerText || '' }));
    ok(/記号計算（厳密）・数値微分と照合済み/.test(r1.chip) && r1.katex >= 4 && r1.err === 0 && /運動方程式/.test(r1.res), `${label}：振り子の運動方程式を記号計算で出す（${JSON.stringify(r1).slice(0, 90)}）`);
    // 書き換え：ばね（theta の名前でも書ける）
    await box.locator('.lx-cin').fill("m x'^2/2 - k x^2/2"); await box.locator('.lx-cvars').fill('x'); await box.locator('.lx-cin').press('Enter'); await wait(page, 800);
    const tex = await box.evaluate(b => [...b.querySelectorAll('.ex-result annotation')].map(a => a.textContent).join(' '));
    ok(/\\ddot\{x\}=-\\frac\{kx\}\{m\}/.test(tex.replace(/\s+/g, '')), `${label}：書き換えたラグランジアン（ばね）の運動方程式 ẍ = −kx/m（${tex.slice(0, 60)}）`);
    await box.locator('.lx-cin').fill("m l^2 theta'^2/2 + m g l cos(theta)"); await box.locator('.lx-cvars').fill('theta'); await box.locator('.lx-cgo').click(); await wait(page, 800);
    ok(/記号計算（厳密）/.test(await box.locator('.lx-ckind').innerText()), `${label}：座標を theta の名前で書いても計算できる`);
    // 扱えない式：理由を出し、結果を出さない
    await box.locator('.lx-cin').fill("m x^2 + x'"); await box.locator('.lx-cvars').fill('x'); await box.locator('.lx-cgo').click(); await wait(page, 500);
    ok(/2 次の項を含まない/.test(await box.locator('.lx-cerr').innerText()) && await box.locator('.ex-result').count() === 0, `${label}：解けないラグランジアンは理由だけを出す`);
    await box.locator('.lx-cin').fill("m x'^2/2 - (k"); await box.locator('.lx-cgo').click(); await wait(page, 500);
    ok(/式が読めません/.test(await box.locator('.lx-cerr').innerText()), `${label}：読めない式`);
    ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${label}：計算パネルで横にはみ出さない`);
    ok(await box.locator('.lx-cmodel a[href="#lab=pendulum"]').count() === 1, `${label}：数値計算（ワークベンチ）へのリンクは記号計算と分けて置く`);
    ok(page.errors.length === 0, `${label}：計算パネルのエラーなし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }

  // ---- 学習カード（v0.20.3〜）：全カードの画面・一覧と絞り込み・講義の本文のカードの参照・学習記録への非干渉
  {
    const CARDS = JSON.parse(readFileSync('content/cards/AM.json', 'utf8')).cards;
    for (const [label, vp, scheme] of [['スマホ', { width: 375, height: 812 }, 'light'], ['PC・ダーク', { width: 1280, height: 900 }, 'dark']]) {
      const { ctx, page } = await openPage(browser, { viewport: vp, scheme });
      await page.goto(srv.url + '#today'); await wait(page, 1200);
      const before = await page.evaluate(() => localStorage.getItem('lemma-physics.v1'));
      for (const c of CARDS) {
        await page.goto(srv.url + '#card=' + c.id); await wait(page, 1200);
        const m = await page.evaluate(() => ({ h: document.documentElement.scrollWidth > innerWidth, ke: document.querySelectorAll('.lx-page .katex-error').length, un: document.querySelectorAll('.lx-page .ex-unknown').length, h1: document.querySelector('.lx-page h1')?.innerText, chip: document.querySelector('.lx-page .ex-head')?.innerText || '', quiz: document.querySelectorAll('.lx-quiz').length }));
        ok(!m.h && m.ke === 0 && m.un === 0 && m.h1 === c.title && (c.review.status === 'human-checked' ? /人が確認済み/.test(m.chip) : /AI 作成・人による確認待ち/.test(m.chip)) && m.quiz === (c.checks || []).length, `${label} カード ${c.id}：題・確認の状態・理解度チェック、はみ出し・数式の誤りなし（${JSON.stringify(m)}）`);
      }
      // 理解度チェックに答える（カードの画面）
      await page.goto(srv.url + '#card=euler-lagrange'); await wait(page, 1200);
      await page.locator('.lx-quiz .lx-in').fill('-g'); await page.locator('.lx-quiz .lx-go').click(); await wait(page, 100);
      ok((await page.locator('.lx-quiz .lx-verdict').innerText()) === '正解', `${label}：カードの理解度チェック（式の入力）`);
      ok(await page.locator('.lx-after a[href^="#tech="]').count() === 2 && await page.locator('.lx-after a[href="#lec=lec-lagrange-equation"]').count() === 1, `${label}：カードから解法カード 2 枚と講義へのリンク`);
      // 一覧と絞り込み
      await page.goto(srv.url + '#cards=AM-18'); await wait(page, 1200);
      const n18 = CARDS.filter(c => c.fields.includes('AM-18')).length;
      ok(await page.locator('.lx-cardlist li[data-k]').count() === n18, `${label}：分野 AM-18 のカード ${n18} 枚`);
      await page.locator('.lx-filter .chip[data-k="theorem"]').click(); await wait(page, 100);
      const vis = await page.locator('.lx-cardlist li[data-k]:visible').count();
      ok(vis === CARDS.filter(c => c.fields.includes('AM-18') && c.kind === 'theorem').length && await page.locator('.lx-filter .chip[aria-pressed="true"]').count() === 1, `${label}：種類で絞り込む（定理 ${vis} 枚）`);
      await page.goto(srv.url + '#cards=AM'); await wait(page, 1200);
      ok(await page.locator('.lx-cardlist li[data-k]').count() === CARDS.length, `${label}：科目 AM のカード全部`);
      // 講義の本文のカードの参照：題が入り、開くと中身（概要と主張の式）が出る
      await page.goto(srv.url + '#lec=lec-lagrange-equation'); await wait(page, 2500);
      const ref = page.locator('.lx-cardref[data-card="cyclic-coordinate"]');
      ok((await ref.locator('.lx-cardtitle').innerText()).includes('循環座標'), `${label}：講義の中のカードの参照に題が入る`);
      await ref.locator('summary').click(); await wait(page, 400);
      ok(await ref.locator('.lx-cardbody .katex').count() > 0 && /共役な一般化運動量/.test(await ref.locator('.lx-cardbody').innerText()), `${label}：カードの参照を開くと中身（概要と式）`);
      ok((await page.evaluate(() => localStorage.getItem('lemma-physics.v1'))) === before, `${label}：カードを読んでチェックに答えても学習記録は変わらない`);
      ok(page.errors.length === 0, `${label}：カードの画面のエラーなし ${page.errors.slice(0, 2).join(' / ')}`);
      await ctx.close();
    }
  }

  // ---- 導出物理（v0.20.4〜）：7 段の流れ・自動採点と自己評価を分ける・講義の定理から開く・学習記録への非干渉
  {
    const DV = JSON.parse(readFileSync('content/derivations/euler-lagrange-equation.json', 'utf8'));
    for (const [label, vp, scheme] of [['スマホ', { width: 375, height: 812 }, 'light'], ['PC・ダーク', { width: 1280, height: 900 }, 'dark']]) {
      const { ctx, page } = await openPage(browser, { viewport: vp, scheme });
      await page.goto(srv.url + '#today'); await wait(page, 1200);
      const before = await page.evaluate(() => localStorage.getItem('lemma-physics.v1'));
      // 講義の定理の「導出物理で自分で導く」から開く
      await page.goto(srv.url + '#lec=lec-lagrange-equation/s-derive'); await wait(page, 2500);
      await page.click('.lx-thm .lx-proof a'); await wait(page, 1800);
      ok((await page.evaluate(() => location.hash)) === '#der=euler-lagrange-equation' && (await page.locator('.lx-page h1').innerText()) === DV.name, `${label}：講義の定理から導出物理へ`);
      const m = await page.evaluate(() => ({ h: document.documentElement.scrollWidth > innerWidth, ke: document.querySelectorAll('.lx-page .katex-error').length, un: document.querySelectorAll('.lx-page .ex-unknown').length, steps: document.querySelectorAll('.lx-der h2 .lx-step, .lx-solution .lx-step').length, optOver: [...document.querySelectorAll('.lx-opt')].filter(b => { const r = b.getBoundingClientRect(); return [...b.querySelectorAll('.katex')].some(q => { const k = q.getBoundingClientRect(); return k.top < r.top - 1 || k.bottom > r.bottom + 1; }); }).length, chip: document.querySelector('.lx-page .ex-head')?.innerText || '', sol: document.querySelector('.lx-solution').open }));
      ok(!m.h && m.ke === 0 && m.un === 0 && m.optOver === 0 && m.steps === 7 && (DV.review.status === 'human-checked' ? /人が確認済み/.test(m.chip) : /AI 作成・人による確認待ち/.test(m.chip)) && m.sol === false, `${label}：7 段・確認の状態・はみ出し／数式の誤りなし・完全な導出は最初は畳む（${JSON.stringify(m)}）`);
      // 答え合わせ：未回答のうちは「答えてから」
      await page.click('.lx-judge'); await wait(page, 100);
      ok(/答えてから/.test(await page.locator('.lx-verdictbox').innerText()), `${label}：未回答で答え合わせすると「答えてから」`);
      // ヒントは 1 段ずつ
      await page.click('.lx-hint'); await wait(page, 100);
      ok(await page.locator('.lx-hints li:visible').count() === 1 && (await page.locator('.lx-hleft').innerText()) === String(DV.hints.length - 1), `${label}：ヒントを 1 段だけ開く`);
      // 方針は正しく、要所の式は誤り → 自己評価を満点にしても「導出できた」にならない
      await page.locator(`.lx-quiz[data-quiz="pick"] .lx-opt[data-i="${DV.pick.answer}"]`).click();
      await page.locator('.lx-quiz[data-quiz="key"] .lx-opt[data-i="1"]').click();
      for (const c of await page.locator('.lx-checks input').all()) await c.check();
      await page.click('.lx-judge'); await wait(page, 200);
      let t = await page.locator('.lx-verdictbox').innerText();
      ok(/方針 ○・要所の式 ×（1\/2）/.test(t) && /足りないところ/.test(t) && await page.locator('.lx-solution').evaluate(d => d.open), `${label}：要所の式が誤りなら、自己評価が満点でも「導出できた」にしない。完全な導出を開く`);
      // 要所の式を正しく、必須を 1 つ外す → まだ
      await page.locator(`.lx-quiz[data-quiz="key"] .lx-opt[data-i="${DV.key.answer}"]`).click();
      await page.locator('.lx-checks input[data-ck="c3"]').uncheck();
      await page.click('.lx-judge'); await wait(page, 200);
      t = await page.locator('.lx-verdictbox').innerText();
      ok(/（2\/2）/.test(t) && /必須のチェックポイント 4\/5/.test(t) && !/導出できました/.test(t), `${label}：必須を 1 つ欠くと「導出できた」にしない（自動 2/2・自己 4/5）`);
      await page.locator('.lx-checks input[data-ck="c3"]').check();
      await page.click('.lx-judge'); await wait(page, 200);
      ok(/導出できました/.test(await page.locator('.lx-verdictbox').innerText()), `${label}：自動採点と自己評価がそろうと「導出できた」`);
      ok(await page.locator('.lx-after a[href^="#ids="]').count() === DV.stages.apply.length + DV.stages.extend.length && await page.locator('.lx-after a[href^="#card="]').count() === DV.rel.cards.length, `${label}：次に解く問題（使う・条件を変える）とカード`);
      ok((await page.evaluate(() => localStorage.getItem('lemma-physics.v1'))) === before, `${label}：導出に取り組んでも学習記録は変わらない（記録は第 6 段）`);
      ok(page.errors.length === 0, `${label}：導出の画面のエラーなし ${page.errors.slice(0, 2).join(' / ')}`);
      await ctx.close();
    }
  }

  // ---- 記録と入口（v0.20.6〜）：今日の画面から「学ぶ」・見たと理解を分ける・続きから・この端末だけ・消す
  {
    const { ctx, page } = await openPage(browser, { viewport: { width: 390, height: 844 } });
    const study = () => page.evaluate(() => JSON.parse(localStorage.getItem('spinoza.study.v1') || 'null'));
    await page.goto(srv.url + '#today'); await wait(page, 1500);
    const before = await page.evaluate(() => localStorage.getItem('lemma-physics.v1'));
    ok(await page.locator('#learnlink').count() === 1, '今日の画面に「講義・カード・導出で学ぶ（試作）」');
    await page.click('#learnlink'); await wait(page, 1200);
    ok((await page.evaluate(() => location.hash)) === '#learn' && /解析力学/.test(await page.locator('.lx-page').innerText()) && await page.locator('.lx-page a[href="#learn=AM-17"]').count() === 1, '「学ぶ」：内容のある科目と分野を出す');
    ok(/同期・書き出しの対象ではありません/.test(await page.locator('.lx-page').innerText()), '「学ぶ」：記録はこの端末だけと書く');
    await page.click('a[href="#learn=AM-17"]'); await wait(page, 1200);
    const t0 = await page.locator('.lx-page').innerText();
    ok(/第 1 章/.test(t0) && /変分原理からラグランジュ方程式へ/.test(t0) && /カード \d+ 枚/.test(t0) && /停留作用の原理からオイラー/.test(t0) && !/読みかけ/.test(t0), '分野の画面：章ごとの講義・カード・導出・演習（まだ何もしていない）');
    // 講義を開き、節へ移り、チェックに 1 つ正解
    await page.goto(srv.url + '#lec=lec-lagrange-equation'); await wait(page, 2500);
    ok(/はじめて開く講義/.test(await page.locator('.lx-prog').innerText()), '講義：はじめて開いたとき');
    await page.click('.lx-toc summary'); await page.click('.lx-tocbtn[data-sec="s-newton"]'); await wait(page, 800);
    await page.locator('.lx-quiz[data-quiz="q-dof"] .lx-opt[data-i="1"]').click(); await wait(page, 300);
    let st = await study();
    const it = st && st.items['lec:lec-lagrange-equation'];
    ok(it && it.seen && it.sections && it.sections['s-newton'] && it.quiz['q-dof'].ok === true && !it.done, `講義の記録：見た・読んだ節・チェックの正解（最後まではまだ）（${JSON.stringify(it).slice(0, 80)}）`);
    // 続きから
    await page.goto(srv.url + '#today'); await wait(page, 800);
    await page.goto(srv.url + '#lec=lec-lagrange-equation'); await wait(page, 2500);
    ok(await page.locator('.lx-resume').count() === 1 && /読みかけ・学習目標 1\/5/.test(await page.locator('.lx-prog').innerText()), '講義：もう一度開くと「前回の続き」と進み具合（目標 1/5）');
    await page.click('.lx-resume'); await wait(page, 600);
    ok((await page.evaluate(() => location.hash)).includes('/s-'), '「前回の続き」で節へ移る');
    // 最後まで読む
    await page.locator('.lx-after').scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, 400)); await wait(page, 800);
    st = await study();
    ok(!!st.items['lec:lec-lagrange-equation'].done, '講義の終わりまで読むと「最後まで読んだ」');
    // カード：正解 → 一覧に「理解」
    await page.goto(srv.url + '#card=euler-lagrange'); await wait(page, 1200);
    await page.locator('.lx-quiz .lx-in').fill('-g'); await page.locator('.lx-quiz .lx-go').click(); await wait(page, 300);
    await page.goto(srv.url + '#card=lagrangian'); await wait(page, 1200);
    await page.goto(srv.url + '#cards=AM-17'); await wait(page, 1200);
    ok(await page.locator('.lx-cardlist a[href="#card=euler-lagrange"] .lx-badge.ok').count() === 1 && await page.locator('.lx-cardlist a[href="#card=lagrangian"] .lx-badge:not(.ok)').count() === 1, 'カードの一覧：正解したカードは「理解」、開いただけのカードは「見た」');
    // 導出：答え合わせを記録
    await page.goto(srv.url + '#der=euler-lagrange-equation'); await wait(page, 1500);
    await page.locator('.lx-quiz[data-quiz="pick"] .lx-opt[data-i="0"]').click();
    await page.locator('.lx-quiz[data-quiz="key"] .lx-opt[data-i="0"]').click();
    for (const c of await page.locator('.lx-checks input').all()) await c.check();
    await page.click('.lx-judge'); await wait(page, 300);
    st = await study();
    ok(st.items['der:euler-lagrange-equation'].done && st.items['der:euler-lagrange-equation'].tries.length === 1, '導出：答え合わせと「導出できた」を記録');
    await page.goto(srv.url + '#learn=AM-17'); await wait(page, 1500);
    const t1 = await page.locator('.lx-page').innerText();
    ok(/最後まで読んだ/.test(t1) && /目標 1\/5/.test(t1) && /導出できた/.test(t1) && /理解 1\//.test(t1), `分野の画面に進み具合（講義・カード・導出）`);
    ok((await page.evaluate(() => localStorage.getItem('lemma-physics.v1'))) === before, '講義・カード・導出の記録は、問題の学習記録（lemma-physics.v1）を変えない');
    // 消す（2 段）
    await page.goto(srv.url + '#learn'); await wait(page, 1200);
    await page.click('.lx-clear'); await wait(page, 100);
    ok(await study() !== null, '1 回押しただけでは消さない');
    await page.click('.lx-clear2'); await wait(page, 800);
    ok(await study() === null && (await page.evaluate(() => localStorage.getItem('lemma-physics.v1'))) === before, '「本当に消す」でこの端末の講義・カード・導出の記録だけを消す');
    ok(page.errors.length === 0, `記録と入口：ページのエラーなし ${page.errors.slice(0, 2).join(' / ')}`);
    await ctx.close();
  }

  // ---- オフライン：一度開いた講義は、通信なしでも読める（Service Worker が持つ）
  {
    const id = 'lec-lagrange-equation';
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
    const page = await c.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    await page.goto(srv.url + '#today');
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    await page.reload(); await wait(page, 1500);
    await page.goto(srv.url + '#lec=' + id); await wait(page, 2500);
    await c.setOffline(true);
    await page.goto(srv.url + '#today'); await page.reload(); await wait(page, 1500);
    await page.goto(srv.url + '#lec=' + id); await wait(page, 2500);
    const m = await measure(page);
    ok(m.ids.includes(`lx-${id}-t-el`) && m.katexErr === 0, 'オフラインでも一度開いた講義を読める');
    await c.setOffline(false);
    await page.goto(srv.url + '#card=stationary-action'); await wait(page, 1500);
    await c.setOffline(true);
    await page.goto(srv.url + '#today'); await page.reload(); await wait(page, 1500);
    await page.goto(srv.url + '#card=stationary-action'); await wait(page, 1500);
    ok((await page.locator('.lx-page h1').innerText()) === '停留作用の原理', 'オフラインでも一度開いたカードを読める');
    await c.setOffline(false);
    await page.goto(srv.url + '#der=euler-lagrange-equation'); await wait(page, 1500);
    await c.setOffline(true);
    await page.goto(srv.url + '#today'); await page.reload(); await wait(page, 1500);
    await page.goto(srv.url + '#der=euler-lagrange-equation'); await wait(page, 1500);
    ok(await page.locator('.lx-der .lx-step').count() === 7, 'オフラインでも一度開いた導出を読める');
    await c.setOffline(false);
    ok(errs.length === 0, 'オフライン：ページのエラーなし ' + errs.slice(0, 2).join(' / '));
    await c.close();
  }
} finally {
  await browser.close();
  srv.close();
}
console.log(`e2e_learn: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
if (fail) process.exit(1);
