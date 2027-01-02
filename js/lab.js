// 物理学ワークベンチ（#lab）：運動方程式 → 数値解 → 時間変化・位相空間・保存量・解析解との差・手法の比較
//   計算は js/phys/（単体テスト tests/phys.test.mjs）。この画面は入力と表示だけ。
//   結果の保存はこの端末だけ（別のキー。学習記録 state の形は変えない・同期しない）。
// 設計：docs/SPINOZA_INTEGRATED_ENV_PLAN.md 5 章
import { MODELS, modelById, defaults, customModel } from './phys/models.js';
import { METHODS } from './phys/ode.js';
import { runModel, compareMethods, STATUS } from './phys/workbench.js';
import { fmt } from './phys/units.js';
import { SeriesPlot } from './phys/plot.js';
import { Player } from './phys/anim.js';
import { ENTRIES } from './catalog.js';

export const FILE_VERSION = '0.21.2';
const SAVE_KEY = 'spinoza.lab.v1';
const COL = ['#2f6fdf', '#d9463b', '#2e9d5b', '#8e4fd6'];
const TABS = [['time', '時間変化'], ['phase', '位相空間'], ['cons', '保存量'], ['err', '解析解との差'], ['conv', '手法の比較']];
const SHORT = { euler: 'オイラー', heun: '改良オイラー', rk4: 'RK4', verlet: '速度ベルレ' };
const KIND = { exact: '厳密解', approx: '解析的近似', numeric: '数値解', theory: '理論値' };

function loadSaved() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); return Array.isArray(s.runs) ? s.runs : []; } catch { return []; } }
function storeSaved(runs) { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, runs })); return true; } catch { return false; } }

// #lab=<モデル>?k=9&x0=1&t=30&method=rk4&h=0.01
function parseArg(arg) {
  const [id, q] = String(arg || '').split('?');
  const sp = new URLSearchParams(q || '');
  return { id: modelById[id] ? id : (id === 'custom' ? 'custom' : 'sho'), q: Object.fromEntries(sp.entries()) };
}

let plot = null, timer = null, player = null;
export function stopLab() { if (plot) { plot.destroy(); plot = null; } if (player) { player.destroy(); player = null; } clearTimeout(timer); }

export function renderLab(view, ctx, arg = '') {
  stopLab();
  const { esc, tex, math, toast } = ctx;
  const a = parseArg(arg);
  // 解説（#ex=<問題 ID>）から開いたとき：戻り先。問題 ID の形だけ受け付ける
  const from = /^[A-Z]{2}-\d{2}-\d{3}$/.test(a.q.from || '') ? a.q.from : null;
  const S = {
    id: a.id, tab: 'time', params: {}, init: [], tEnd: 0, method: 'rk4', h: 0, rtol: 1e-6,
    custom: { accel: '-k/m x - b/m v', params: 'k = 4 [N/m]\nm = 1 [kg]\nb = 0.2 [kg/s]', xUnit: 'm', dimless: false },
    shown: new Set(),
  };
  let M = null, customErr = null;
  const pickModel = () => {
    customErr = null;
    if (S.id === 'custom') {
      try { M = customModel({ accel: S.custom.accel, params: S.custom.params, xUnit: S.custom.xUnit, dimensionless: S.custom.dimless }); }
      catch (e) { M = null; customErr = e.message; }
    } else M = modelById[S.id];
  };
  const resetValues = (q = {}) => {
    pickModel();
    if (!M) return;
    S.params = defaults(M);
    for (const p of M.params) if (q[p.key] != null && Number.isFinite(+q[p.key])) S.params[p.key] = +q[p.key];
    S.init = M.init.map((v, i) => { const k = M.state[i].key + '0'; return q[k] != null && Number.isFinite(+q[k]) ? +q[k] : v; });
    S.tEnd = q.t != null && +q.t > 0 ? +q.t : M.tEnd;
    S.method = METHODS[q.method] && (q.method !== 'verlet' || M.accel) ? q.method : 'rk4';
    S.h = q.h != null && +q.h > 0 ? +q.h : M.h;
  };
  resetValues(a.q);

  const optGroups = () => {
    const g = {};
    for (const m of MODELS) (g[m.group] = g[m.group] || []).push(m);
    return Object.entries(g).map(([name, ms]) => `<optgroup label="${esc(name)}">${ms.map(m => `<option value="${m.id}" ${m.id === S.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</optgroup>`).join('')
      + `<optgroup label="自作"><option value="custom" ${S.id === 'custom' ? 'selected' : ''}>自分で運動方程式を書く</option></optgroup>`;
  };

  view.innerHTML = `<div class="lab fade-in">
    ${appSwitch('lab')}
    <h1>物理ワークベンチ</h1>
    ${from ? `<div class="lab-from" role="note"><span>解説（${esc(from)}）から、解説の条件で開きました。破線の解析解・理論値・数値解を、解説の式やグラフと見比べてください。</span><a class="btn" href="#ex=${esc(from)}">解説に戻る</a></div>` : ''}
    <p class="sub">運動方程式を選ぶか書き、数値的に解いて、解析解・理論値・保存量と比べます。</p>
    <div class="lab-grid">
      <section class="lab-left">
        <label class="lab-field"><span>モデル</span><select id="lm">${optGroups()}</select></label>
        <div class="panel lab-model" id="lmodel"></div>
        <div class="panel lab-inputs" id="linputs"></div>
      </section>
      <section class="lab-right">
        <div class="panel lab-summary" id="lsum" aria-live="polite"></div>
        <div class="segment lab-tabs" id="ltabs" role="group" aria-label="表示">${TABS.map(([k, n]) => `<button type="button" data-k="${k}" aria-pressed="${k === S.tab}" class="${k === S.tab ? 'on' : ''}">${n}</button>`).join('')}</div>
        <div id="lplot"></div>
        <div class="lab-note muted" id="lnote"></div>
        <div class="panel lab-anim" id="lanim" hidden></div>
        <div id="lconv"></div>
        <div class="panel" id="ltheory"></div>
        <div class="panel" id="lsaved"></div>
        <div class="panel lab-related" id="lrel"></div>
      </section>
    </div>
  </div>`;
  const $ = (s) => view.querySelector(s);
  plot = new SeriesPlot($('#lplot'), { height: 260, aria: '計算結果のグラフ' });
  player = new Player($('#lanim'), { esc });

  // ---------------------------------------------------------------- モデルの説明
  function drawModel() {
    const box = $('#lmodel');
    if (S.id === 'custom') {
      const c = S.custom;
      box.innerHTML = `
        <div class="lab-status">自分で書いた式（確認の対象外）</div>
        <label class="lab-field"><span>加速度 \\(\\ddot x =\\)</span><input id="lacc" value="${esc(c.accel)}" autocomplete="off" spellcheck="false" inputmode="text" aria-label="加速度の式"></label>
        <p class="muted">使える文字：位置 <code>x</code>・速度 <code>v</code>・時刻 <code>t</code> と、下で値を決めた文字。</p>
        <label class="lab-field col"><span>パラメータ（1 行に 1 つ。「名前 = 値 [単位]」）</span><textarea id="lpar" rows="3" spellcheck="false">${esc(c.params)}</textarea></label>
        <div class="lab-row2">
          <label class="lab-field"><span>位置の単位</span><input id="lxu" value="${esc(c.xUnit)}" ${c.dimless ? 'disabled' : ''} autocomplete="off" aria-label="位置の単位"></label>
          <label class="lab-check"><input type="checkbox" id="ldl" ${c.dimless ? 'checked' : ''}> 無次元化した式</label>
        </div>
        <div id="leq" class="lab-eq"></div>
        <div id="ldim"></div>`;
      const reparse = () => {
        S.custom = { accel: $('#lacc').value, params: $('#lpar').value, xUnit: $('#lxu').value.trim() || 'm', dimless: $('#ldl').checked };
        $('#lxu').disabled = S.custom.dimless;
        const keep = { ...S.params };
        pickModel();
        if (M) { S.params = defaults(M); for (const k in keep) if (k in S.params) S.params[k] = keep[k]; S.init = S.init.length === 2 ? S.init : M.init.slice(); if (S.method === 'verlet' && !M.accel) S.method = 'rk4'; }
        drawCustomStatus(); drawInputs(); schedule();
      };
      ['#lacc', '#lpar', '#lxu'].forEach(s => $(s).addEventListener('input', () => { clearTimeout(reparse.t); reparse.t = setTimeout(reparse, 350); }));
      $('#ldl').addEventListener('change', reparse);
      drawCustomStatus();
      math(box);
      return;
    }
    box.innerHTML = `
      <div class="lab-status">AI 作成・人の物理の確認前</div>
      <div class="lab-eq" id="leq"></div>
      ${M.unitSystem ? `<p class="muted">単位系：${esc(M.unitSystem)}</p>` : '<p class="muted">単位系：SI</p>'}
      <h3>仮定・適用条件</h3>
      <ul class="lab-list">${M.assumptions.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    tex($('#leq'), M.tex, true);
  }
  function drawCustomStatus() {
    const eq = $('#leq'), dm = $('#ldim');
    if (!M) { eq.innerHTML = ''; dm.innerHTML = `<p class="lab-bad" role="alert">${esc(customErr || '式を読めません')}</p>`; return; }
    tex(eq, M.tex, true);
    const d = M.dimCheck;
    const cls = { ok: 'lab-ok', mismatch: 'lab-bad', unknown: 'lab-warn', skipped: 'lab-warn', error: 'lab-bad' }[d.status];
    const head = { ok: '次元：整合', mismatch: '次元：不整合', unknown: '次元：判定できない', skipped: '次元：検査しない', error: '次元：エラー' }[d.status];
    const msg = d.message || (d.status === 'unknown' ? `単位の決まっていない文字：${d.vars.join('、')}` : '');
    dm.innerHTML = `<p class="${cls}" ${d.status === 'mismatch' ? 'role="alert"' : ''}><b>${head}</b>　${esc(msg || '')}${d.status === 'mismatch' ? '<br>次元の合わない式の結果は、物理の結果として扱えません（数値は参考として計算します）。' : ''}${M.blocked ? '<br>' + esc(M.blocked) : ''}${d.status === 'ok' && !M.blocked ? '<br>内部では SI 単位で計算し、表示は入力した単位に直します。' : ''}</p>`;
  }

  // ---------------------------------------------------------------- 入力
  const numIn = (id, v, label, step = 'any') => `<input type="number" id="${id}" value="${v}" step="${step}" inputmode="decimal" aria-label="${esc(label)}">`;
  function drawInputs() {
    const box = $('#linputs');
    if (!M) { box.innerHTML = '<p class="muted">式を直すと、ここにパラメータと初期条件が出ます。</p>'; return; }
    const methods = Object.entries(METHODS).filter(([k]) => k !== 'verlet' || M.accel);
    box.innerHTML = `
      <h3>パラメータ</h3>
      ${M.params.length ? M.params.map((p, i) => `
        <div class="lab-param">
          <span class="nm"><span class="tx" data-tex="${esc(texName(p.key))}"></span> ${p.name !== p.key ? `<span class="muted">${esc(p.name)}</span>` : ''}</span>
          ${p.min != null ? `<input type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${S.params[p.key]}" data-p="${esc(p.key)}" aria-label="${esc(p.name)}">` : '<span></span>'}
          ${numIn('lp' + i, S.params[p.key], p.name)}
          <span class="u">${esc(p.unit || '')}</span>
        </div>`).join('') : '<p class="muted">パラメータなし</p>'}
      <h3>初期条件（t = 0）</h3>
      ${M.state.map((s, i) => `
        <div class="lab-param init">
          <span class="nm"><span class="tx" data-tex="${esc((s.tex || s.key) + '(0)')}"></span> <span class="muted">${esc(s.name)}</span></span>
          <span></span>
          ${numIn('li' + i, S.init[i], s.name + 'の初期値')}
          <span class="u">${esc(s.unit || '')}</span>
        </div>`).join('')}
      <h3>時間と数値解法</h3>
      <div class="lab-param"><span class="nm">終わりの時刻</span><span></span>${numIn('lt', S.tEnd, '終わりの時刻')}<span class="u">${M.units === 'astronomical' ? 'yr' : M.units === 'dimensionless' ? '' : 's'}</span></div>
      <label class="lab-field"><span>手法</span><select id="lmeth">${methods.map(([k, m]) => `<option value="${k}" ${k === S.method ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
      ${METHODS[S.method].adaptive
        ? `<label class="lab-field"><span>許容誤差（相対）</span><select id="lrtol">${[1e-3, 1e-4, 1e-6, 1e-8, 1e-10].map(r => `<option value="${r}" ${r === S.rtol ? 'selected' : ''}>${r.toExponential(0)}</option>`).join('')}</select></label>`
        : `<div class="lab-param"><span class="nm">刻み幅 \\(h\\)</span><span></span>${numIn('lh', S.h, '刻み幅')}<span class="u">${M.units === 'astronomical' ? 'yr' : M.units === 'dimensionless' ? '' : 's'}</span></div>`}
      <p class="muted lab-mnote">${esc(METHODS[S.method].note)}</p>
      <div class="btn-row"><button type="button" class="btn" id="lreset">初期値に戻す</button><button type="button" class="btn primary" id="lsave">結果を保存</button></div>`;
    box.querySelectorAll('.tx').forEach(el => tex(el, el.dataset.tex));
    math(box);
    M.params.forEach((p, i) => {
      const n = $('#lp' + i), r = box.querySelector(`input[type=range][data-p="${CSS.escape(p.key)}"]`);
      n.addEventListener('input', () => { if (n.value !== '') { S.params[p.key] = +n.value; if (r) r.value = n.value; schedule(); } });
      if (r) r.addEventListener('input', () => { S.params[p.key] = +r.value; n.value = r.value; schedule(); });
    });
    M.state.forEach((s, i) => $('#li' + i).addEventListener('input', (e) => { if (e.target.value !== '') { S.init[i] = +e.target.value; schedule(); } }));
    $('#lt').addEventListener('input', (e) => { if (e.target.value !== '') { S.tEnd = +e.target.value; schedule(); } });
    $('#lmeth').addEventListener('change', (e) => { S.method = e.target.value; drawInputs(); schedule(); });
    $('#lrtol')?.addEventListener('change', (e) => { S.rtol = +e.target.value; schedule(); });
    $('#lh')?.addEventListener('input', (e) => { if (e.target.value !== '') { S.h = +e.target.value; schedule(); } });
    $('#lreset').addEventListener('click', () => { resetValues(); drawInputs(); run(); });
    $('#lsave').addEventListener('click', saveRun);
  }

  // ---------------------------------------------------------------- 計算（js/phys/workbench.js）
  let R = null;   // 最後の結果
  function schedule() { clearTimeout(timer); timer = setTimeout(run, 120); }
  function run() {
    if (!M) { R = null; $('#lsum').innerHTML = '<p class="lab-bad">式を直してください。</p>'; plot.set([]); drawTheory(); return; }
    R = runModel(M, { params: S.params, init: S.init, tEnd: S.tEnd, method: S.method, h: S.h, rtol: S.rtol });
    drawSummary(); drawPlot(); drawAnim(); drawTheory(); drawRelated(); drawSaved(); updateHash();
    view.querySelectorAll('.lab-param input[type=number]').forEach(el => el.removeAttribute('aria-invalid'));
    for (const i of R.issues || []) {
      const pi = M.params.findIndex(q => q.key === i.key), si = M.state.findIndex(st => st.key + '0' === i.key);
      const el = pi >= 0 ? $('#lp' + pi) : si >= 0 ? $('#li' + si) : i.key === 't' ? $('#lt') : i.key === 'h' ? $('#lh') : null;
      if (el) el.setAttribute('aria-invalid', 'true');
    }
  }
  const okRun = () => R && STATUS[R.status] && STATUS[R.status].ok;

  function drawSummary() {
    const box = $('#lsum');
    const warns = (R.warnings || []).filter(w => w.msg !== R.message).map(w => `<p class="lab-warn" role="status">${esc(w.msg)}</p>`).join('');
    if (!okRun()) {
      const head = { invalid: '計算しません：入力が有効範囲の外です', blocked: '計算しません：単位が読めません', unstable: '数値的に不安定：物理の発散ではありません',
        blowup: '計算できませんでした：解の発散・特異点の可能性', tolerance: '計算できませんでした：許容誤差を満たせません', limit: '計算できませんでした：計算の上限に達しました' }[R.status] || '計算できませんでした';
      const list = R.issues && R.issues.length ? `<ul class="lab-list">${R.issues.map(i => `<li>${esc(i.msg)}</li>`).join('')}</ul>` : `<p>${esc(R.message || '')}</p>`;
      box.innerHTML = `<div class="lab-status-row"><span class="chip lab-stop" data-status="${R.status}">${esc(STATUS[R.status]?.label || R.status)}</span></div>
        <div class="lab-bad" role="alert"><b>${esc(head)}</b>${list}</div>${warns}
        <p class="muted">途中までの値・グラフは結果として表示しません。</p>`;
      return;
    }
    const { sol, analytic: A, err } = R;
    const meth = METHODS[S.method];
    const dimBad = M.dimCheck && M.dimCheck.status === 'mismatch';
    const u0 = M.state[0].unit || '';
    const evLine = R.event ? `<dt>止めた点</dt><dd>${esc(R.event.label)}：t = ${fmt(R.event.t, 7)}${M.units === 'astronomical' ? ' yr' : M.units === 'dimensionless' ? '' : ' s'}。そこから先は同じ運動方程式の延長として計算しません</dd>` : '';
    const evErr = err && err.event ? `<dt>止めた点の誤差</dt><dd>時刻 ${fmt(Math.abs(err.event.dt), 2)}・位置 ${fmt(err.event.dx, 2)} ${esc(u0)}（${esc(err.event.how)}）</dd>` : '';
    box.innerHTML = `
      <div class="lab-kinds">
        <span class="chip lab-k num" data-status="${R.status}">${KIND.numeric}</span>
        ${A ? `<span class="chip lab-k ${A.kind}">${KIND[A.kind]}と比較</span>` : '<span class="chip plain">解析解なし</span>'}
        ${dimBad ? '<span class="chip lab-stop">次元が不整合</span>' : ''}
        ${R.event ? `<span class="chip plain">${R.event.kind === 'collision' ? '衝突で停止' : '着地で停止'}</span>` : ''}
      </div>
      ${warns}
      <dl class="lab-dl">
        <dt>手法</dt><dd>${esc(meth.name)}（${meth.order} 次）</dd>
        <dt>刻み</dt><dd>${meth.adaptive ? `適応（相対許容誤差 ${S.rtol.toExponential(0)}、刻み ${fmt(sol.hmin, 3)}〜${fmt(sol.hmax, 3)}、棄却 ${sol.rejected} 回）` : `h = ${fmt(S.h, 4)}`}</dd>
        <dt>歩数・評価</dt><dd>${sol.steps.toLocaleString('ja-JP')} 歩・右辺の評価 ${sol.nfev.toLocaleString('ja-JP')} 回</dd>
        ${evLine}
        <dt>誤差</dt><dd>${err && err.kind !== 'none' ? `最大 ${fmt(err.max, 3)} ${esc(u0)}（${esc(err.how)}）` : esc(err ? err.how : '見積もれません')}</dd>
        ${evErr}
      </dl>
      ${A ? `<p class="muted">${esc(A.note)}</p>` : `<p class="muted">解析解：${esc(M.noAnalytic || 'なし')}</p>`}
      ${(R.notes || []).map(n => `<p class="muted">安定の判定：${esc(n)}</p>`).join('')}
      <p class="muted">数値解・図は、上の仮定と数値法のもとでの結果です（厳密な物理的事実ではありません）。この画面の計算は独立監査（AI）で見つかった不具合を v0.14.1 で直したもので、人の物理の確認はまだです。</p>`;
  }

  // ---------------------------------------------------------------- 図
  // 動きの再生（v0.21.2〜）：計算できたときだけ。数値解をそのまま補間して動かす（解き直さない）
  function drawAnim() {
    const box = $('#lanim');
    if (!okRun() || !R.sol || R.sol.t.length < 2) { player.pause(); box.hidden = true; return; }
    box.hidden = false;
    player.set(M, R, S.params);
  }
  function drawPlot() {
    view.querySelectorAll('#ltabs button').forEach(b => { b.classList.toggle('on', b.dataset.k === S.tab); b.setAttribute('aria-pressed', b.dataset.k === S.tab); });
    const phaseBtn = view.querySelector('#ltabs [data-k=phase]');
    if (phaseBtn) phaseBtn.textContent = M && M.trajectory ? '軌道' : '位相空間';
    const errBtn = view.querySelector('#ltabs [data-k=err]');
    if (errBtn) errBtn.textContent = R && R.analytic && R.analytic.kind === 'exact' ? '解析解との差' : '誤差の見積もり';
    $('#lconv').innerHTML = '';
    $('#lplot').hidden = S.tab === 'conv';
    const note = $('#lnote');
    if (S.tab === 'conv') { plot.set([]); note.textContent = ''; drawConvergence(); return; }
    if (!okRun()) { plot.set([]); note.textContent = ''; return; }
    const { sol: s, analytic: A } = R, n = M.n, unitT = M.units === 'astronomical' ? 'yr' : M.units === 'dimensionless' ? '' : 's';
    const lab = (st) => `${st.key}${st.unit ? ` [${st.unit}]` : ''}`;
    const tl = `t${unitT ? ` [${unitT}]` : ''}`;
    const tLast = s.t[s.t.length - 1];
    if (S.tab === 'time') {
      const ser = [];
      for (let i = 0; i < n; i++) {
        ser.push({ x: s.t, y: s.y.map(y => y[i]), color: COL[i], name: `${M.state[i].key}（数値解）` });
        if (A) {
          const T = linspace(0, tLast, 800);
          ser.push({ x: T, y: T.map(t => A.f(t)[i]), color: COL[i], dash: true, width: 1.4, name: `${M.state[i].key}（${KIND[A.kind]}）` });
        }
      }
      for (const r of loadSaved().filter(r => S.shown.has(r.id) && r.model === S.id)) ser.push({ x: r.t, y: r.x, color: '#8a8f99', width: 1.2, name: `保存：${r.label}` });
      plot.opts.equal = false;
      plot.set(ser, { xlab: tl, ylab: n === 1 ? lab(M.state[0]) : `位置${M.state[0].unit ? ` [${M.state[0].unit}]` : ''}` });
      note.textContent = (A ? `実線が数値解、破線が${KIND[A.kind]}。${A.kind === 'approx' ? '近似が成り立たない条件では、ずれるのが正しい。' : ''}` : '解析解が無いので、数値解だけを示します。') + (R.event ? `${R.event.label}時刻で止めています。` : '');
    } else if (S.tab === 'phase') {
      if (M.trajectory) {
        const [ix, iy] = M.trajectory;
        const ser = [{ x: s.y.map(y => y[ix]), y: s.y.map(y => y[iy]), color: COL[0], name: '数値解', dot: true }];
        if (A) { const T = linspace(0, tLast, 800); ser.push({ x: T.map(t => A.f(t)[ix]), y: T.map(t => A.f(t)[iy]), color: COL[1], dash: true, width: 1.4, name: KIND[A.kind] }); }
        plot.opts.equal = !!M.equal;
        plot.set(ser, { xlab: lab(M.state[ix]), ylab: lab(M.state[iy]) });
        note.textContent = M.id === 'kepler' ? '原点が太陽。閉じた楕円になれば、数値の誤差で軌道がずれていない。' : '点が最後の位置。';
      } else {
        const ser = [];
        for (let i = 0; i < n; i++) ser.push({ x: s.y.map(y => y[i]), y: s.y.map(y => y[n + i]), color: COL[i], name: n > 1 ? `${M.state[i].key}–${M.state[n + i].key}` : '数値解', dot: true });
        plot.opts.equal = false;
        plot.set(ser, { xlab: lab(M.state[0]), ylab: lab(M.state[n]) });
        note.textContent = M.energyExpect === 'const' ? '保存系では閉じた曲線（エネルギー一定の線）になる。オイラー法では外へ広がる（数値誤差）。' : '減衰があれば原点へ巻き込む。強制振動では定常状態の楕円に近づく。';
      }
    } else if (S.tab === 'cons') {
      const en = R.energy;
      if (!en) { plot.set([]); note.textContent = '自分で書いた式では、保存量を自動では決めません。'; return; }
      const ser = [];
      let txt = '';
      plot.opts.equal = false;
      if (en.expect === 'const') {
        ser.push({ x: s.t, y: en.drift, color: COL[0], name: '(E − E₀)/|E₀|' });
        en.extra.forEach((x, j) => ser.push({ x: s.t, y: x.drift, color: COL[j + 1], name: `(${x.key} − ${x.key}₀)/|${x.key}₀|` }));
        const bad = R.warnings.some(w => w.kind === 'drift');
        txt = bad
          ? `ずれ（最大 ${fmt(en.driftMax, 2)}）が大きく、この数値解は信頼できません。物理ではエネルギーは一定なので、ずれは数値誤差です。刻みを小さくするか適応刻みで解き直し、ずれが減ることを確かめてください。`
          : `物理ではエネルギーは一定（${M.extra ? '角運動量も一定' : '保存量'}）。グラフのずれ（最大 ${fmt(en.driftMax, 2)}）は数値誤差で、物理の現象ではない。${S.method === 'verlet' ? '速度ベルレ法ではずれが増え続けない。' : S.method === 'euler' ? 'オイラー法ではずれが増え続ける。' : '刻みを小さくすると減る。'}`;
        plot.set(ser, { xlab: tl, ylab: '相対的なずれ', marks: [{ y: 0 }] });
      } else {
        ser.push({ x: s.t, y: en.E, color: COL[0], name: 'E（力学的エネルギー）' });
        if (en.balance) {
          ser.push({ x: s.t, y: R.W.map(w => en.E0 + w), color: COL[2], dash: true, name: 'E₀ + ∫P dt（仕事の分を足した値）' });
          ser.push({ x: s.t, y: en.balance, color: COL[1], name: 'E − (E₀ + ∫P dt)（収支のずれ）' });
          txt = `${en.expect === 'decreasing' ? 'エネルギーは抵抗で減る（物理の現象）。' : 'エネルギーは駆動力と抵抗で出入りする。'}${M.powerName} の時間積分 ∫P dt を、運動方程式と同じ手法で一緒に解いて足し戻すと、収支は 0 になるはず。収支のずれ（最大 ${fmt(en.balanceMax, 2)}）は数値解の誤差だけで、刻みを小さくすると手法の次数で減る。`;
        }
        plot.set(ser, { xlab: tl, ylab: 'エネルギー', marks: [{ y: 0 }] });
      }
      note.textContent = txt;
    } else if (S.tab === 'err') {
      const e = R.err;
      if (!e || e.kind === 'none') { plot.set([]); note.textContent = e ? e.how : '誤差を見積もれません。'; return; }
      plot.opts.equal = false;
      plot.set([{ x: e.t.slice(1), y: e.e.slice(1).map(v => Math.log10(Math.max(v, 1e-17))), color: COL[1], name: 'log₁₀|誤差|' }], { xlab: tl, ylab: 'log₁₀|誤差|' });
      note.textContent = `${e.how}。1 目盛りで誤差が 10 倍。${R.event ? '止めた点は時刻がずれるので、時刻・位置の差を要約に別に示しています。' : ''}`;
    }
  }

  function drawConvergence() {
    const box = $('#lconv');
    if (!M || R && (R.status === 'invalid' || R.status === 'blocked')) { box.innerHTML = '<div class="panel"><p class="muted">入力が有効範囲の外なので、比較しません。</p></div>'; return; }
    const c = compareMethods(M, { params: S.params, init: S.init, tEnd: S.tEnd, h: S.h, rtol: S.rtol });
    if (!c || c.error) { box.innerHTML = `<div class="panel"><p class="lab-bad">${esc(c ? c.error : '比較できません')}</p></div>`; return; }
    const cell = (r) => r.fail ? '<td colspan="2">計算できない</td>' : r.mismatch ? '<td colspan="2">止める点に達しない</td>' : `<td>${fmt(r.ex, 2)}</td>${c.event ? `<td>${fmt(r.et, 2)}</td>` : ''}`;
    box.innerHTML = `<div class="panel"><h3>刻みと誤差（${esc(c.quantity)}）</h3>
      <p class="muted">基準：${esc(c.refHow)}。刻みを半分にしたときの「次数」（位置の誤差の比の log₂）が手法の次数に近ければ、正しく収束している。刻みが粗いと小さく出る。</p>
      <div class="lab-tablewrap"><table class="lab-table"><thead><tr><th>手法</th><th>h</th><th>位置の誤差</th>${c.event ? '<th>時刻の誤差</th>' : ''}<th>次数（理論）</th><th>評価</th></tr></thead><tbody>
      ${c.rows.map(r => `<tr><td>${esc(SHORT[r.k])}</td><td>${fmt(r.h, 3)}</td>${cell(r)}<td>${r.ord != null ? `${r.ord.toFixed(2)}（${METHODS[r.k].order}）` : '—'}</td><td>${r.nfev ? r.nfev.toLocaleString('ja-JP') : '—'}</td></tr>`).join('')}
      </tbody></table></div>
      <h3>適応刻み（ドルマン＝プリンス）</h3><div class="lab-tablewrap"><table class="lab-table"><thead><tr><th>相対許容誤差</th><th>位置の誤差</th>${c.event ? '<th>時刻の誤差</th>' : ''}<th>歩数</th><th>評価</th></tr></thead><tbody>
      ${c.adaptive.map(r => r.fail ? `<tr><td>${r.rt.toExponential(0)}</td><td colspan="4">計算できない</td></tr>` : `<tr><td>${r.rt.toExponential(0)}</td><td>${fmt(r.ex, 2)}</td>${c.event ? `<td>${fmt(r.et, 2)}</td>` : ''}<td>${r.steps.toLocaleString('ja-JP')}</td><td>${r.nfev.toLocaleString('ja-JP')}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }

  // ---------------------------------------------------------------- 理論値・関連
  function drawTheory() {
    const box = $('#ltheory');
    if (!M || !R || R.status === 'invalid' || R.status === 'blocked') {
      box.innerHTML = '<h3>理論値</h3><p class="muted">入力が有効範囲の外なので、理論値も出しません。</p>'; return;
    }
    const rows = R.theory || [];
    const curve = M.curve && S.params.b > 0 ? M.curve(S.params) : null;
    box.innerHTML = `<h3>理論値</h3>${rows.length ? `<dl class="lab-dl">${rows.map(r => `<dt>${esc(r.name)}</dt><dd${r.warn ? ' class="lab-warn-text"' : ''}>${r.text ? esc(r.text) : `${fmt(r.value, 5)} ${esc(r.unit || '')}`}</dd>`).join('')}</dl>
      <p class="muted">理論値は、上の仮定のもとで式から計算した値（${KIND.theory}）。数値解から読んだ値ではない。</p>` : '<p class="muted">このモデルでは理論値を出していません。</p>'}
      ${curve ? '<div id="lcurve"></div><p class="muted">縦の破線が今の駆動の角振動数。</p>' : ''}`;
    if (curve) { const p2 = new SeriesPlot($('#lcurve'), { height: 200, aria: curve.name, xlab: curve.xlab, ylab: curve.ylab }); p2.set([{ x: curve.x, y: curve.y, color: COL[0], name: curve.name }], { marks: [{ x: curve.mark }] }); }
  }
  function drawRelated() {
    const box = $('#lrel');
    if (!M.tags || !M.tags.length) { box.innerHTML = '<h3>関連する問題</h3><p class="muted">自分で書いた式には、関連する問題を結びつけていません。</p>'; return; }
    const cnt = (tag) => ENTRIES.filter(e => e.tg && e.tg.includes(tag)).length;
    box.innerHTML = `<h3>関連する問題</h3>
      <p class="muted">タグで探します（問題とモデルの結びつきは人の確認前）。</p>
      <div class="lab-links">${M.tags.map(t => `<a class="btn" href="#search=${encodeURIComponent(t)}">${esc(t)}<span class="muted">${cnt(t)} 問</span></a>`).join('')}</div>`;
  }

  // ---------------------------------------------------------------- 保存（この端末だけ）
  function saveRun() {
    if (!okRun()) { toast('保存できる結果がありません'); return; }
    const s = R.sol, step = Math.max(1, Math.floor(s.t.length / 400));
    const idx = s.t.map((_, i) => i).filter(i => i % step === 0 || i === s.t.length - 1);
    const label = `${M.name}・${M.params.map(p => `${p.key}=${+S.params[p.key].toPrecision(3)}`).join(' ')}・${METHODS[S.method].name.replace(/（.*）/, '')}`;
    const runs = [{ id: Date.now().toString(36), model: S.id, label, at: Date.now(), t: idx.map(i => s.t[i]), x: idx.map(i => s.y[i][0]),
      params: { ...S.params }, init: S.init.slice(), method: S.method, h: S.h, tEnd: S.tEnd }, ...loadSaved()].slice(0, 12);
    toast(storeSaved(runs) ? '保存しました（この端末だけ）' : 'この端末に保存できませんでした');
    drawSaved();
  }
  function drawSaved() {
    const box = $('#lsaved');
    const runs = loadSaved();
    const mine = runs.filter(r => r.model === S.id);
    box.innerHTML = `<h3>保存した結果</h3>
      <p class="muted">この端末だけに保存します（学習記録・同期には入りません）。チェックした結果を「時間変化」に重ねて比べられます。</p>
      ${mine.length ? `<ul class="lab-saved">${mine.map(r => `<li><label class="lab-check"><input type="checkbox" data-id="${r.id}" ${S.shown.has(r.id) ? 'checked' : ''}> ${esc(r.label)}</label><button type="button" class="btn ghost" data-load="${r.id}">条件を読み込む</button><button type="button" class="btn ghost" data-del="${r.id}" aria-label="削除">✕</button></li>`).join('')}</ul>`
        : '<p class="muted">このモデルの保存はまだありません。</p>'}`;
    box.querySelectorAll('input[data-id]').forEach(c => c.addEventListener('change', () => { if (c.checked) S.shown.add(c.dataset.id); else S.shown.delete(c.dataset.id); S.tab = 'time'; drawPlot(); }));
    box.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { storeSaved(loadSaved().filter(r => r.id !== b.dataset.del)); S.shown.delete(b.dataset.del); drawSaved(); drawPlot(); }));
    box.querySelectorAll('[data-load]').forEach(b => b.addEventListener('click', () => {
      const r = runs.find(x => x.id === b.dataset.load); if (!r) return;
      S.params = { ...S.params, ...r.params }; S.init = r.init.slice(); S.method = r.method; S.h = r.h; S.tEnd = r.tEnd;
      drawInputs(); run();
    }));
  }

  function updateHash() {
    if (!M || S.id === 'custom') { history.replaceState(null, '', S.id === 'custom' ? '#lab=custom' : '#lab'); return; }
    const q = new URLSearchParams();
    const d = defaults(M);
    for (const p of M.params) if (S.params[p.key] !== d[p.key]) q.set(p.key, S.params[p.key]);
    M.state.forEach((s, i) => { if (S.init[i] !== M.init[i]) q.set(s.key + '0', S.init[i]); });
    if (S.tEnd !== M.tEnd) q.set('t', S.tEnd);
    if (S.method !== 'rk4') q.set('method', S.method);
    if (S.h !== M.h) q.set('h', S.h);
    const qs = q.toString();
    if (from) q.set('from', from);
    const qs2 = q.toString();
    history.replaceState(null, '', `#lab=${S.id}${qs2 ? '?' + qs2 : ''}`);
  }

  $('#lm').addEventListener('change', (e) => { S.id = e.target.value; S.shown.clear(); resetValues(); drawModel(); drawInputs(); run(); });
  view.querySelectorAll('#ltabs button').forEach(b => b.addEventListener('click', () => { S.tab = b.dataset.k; drawPlot(); }));
  drawModel(); drawInputs(); run();
}

function linspace(a, b, n) { const out = []; for (let i = 0; i < n; i++) out.push(a + (b - a) * i / (n - 1)); return out; }
function texName(k) {
  const G = { 'Ω': '\\Omega', 'ω': '\\omega', 'θ': '\\theta', 'γ': '\\gamma' };
  const [b, sub] = k.split('_');
  return (G[b] || b) + (sub ? `_{${G[sub] || (sub.length > 1 ? `\\mathrm{${sub}}` : sub)}}` : '');
}

// グラフのタブの上の切り替え（グラフ電卓・物理ワークベンチ・計算パネル（v0.21.1〜））
export function appSwitch(on) {
  return `<nav class="segment app-switch" aria-label="グラフのタブの切り替え">
    <a href="#graph" class="${on === 'graph' ? 'on' : ''}" ${on === 'graph' ? 'aria-current="page"' : ''}>グラフ電卓</a>
    <a href="#lab" class="${on === 'lab' ? 'on' : ''}" ${on === 'lab' ? 'aria-current="page"' : ''}>物理ワークベンチ</a>
    <a href="#calc" class="${on === 'calc' ? 'on' : ''}" ${on === 'calc' ? 'aria-current="page"' : ''}>計算パネル</a>
  </nav>`;
}
