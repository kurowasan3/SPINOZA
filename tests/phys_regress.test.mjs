// v0.14.1 の回帰テスト：独立監査（docs/audit/phys_v014/）の再現入力をそのまま使い、C1〜C3・M1〜M7 が直ったことを確かめる
//   期待値はテストの側で独立に導く：手で解いた式、またはこのファイルの中の別実装の積分（refRK4：刻みを十分小さくした素朴な RK4）。
//   実装（js/phys/）の式をそのまま写して比べることはしない。
import { customModel, modelById, defaults, MODELS } from '../js/phys/models.js';
import { solve } from '../js/phys/ode.js';
import { runModel, compareMethods, stepGain, stabilityCheck } from '../js/phys/workbench.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));

// ---- 独立の参照：素朴な RK4（このファイルだけの実装）。終わりの値を返す。stopY があれば y[stopY] が 0 を切る時刻を二分法で
function refRK4(f, y0, T, h, stopY = null) {
  let t = 0, y = y0.slice();
  const step = (t, y, h) => {
    const k1 = f(t, y), k2 = f(t + h / 2, y.map((v, i) => v + h / 2 * k1[i])), k3 = f(t + h / 2, y.map((v, i) => v + h / 2 * k2[i])), k4 = f(t + h, y.map((v, i) => v + h * k3[i]));
    return y.map((v, i) => v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
  };
  while (t < T - 1e-15) {
    const hh = Math.min(h, T - t), yn = step(t, y, hh);
    if (stopY != null && t > 0 && yn[stopY] <= 0) {
      let lo = 0, hi = hh;
      for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (step(t, y, m)[stopY] > 0) lo = m; else hi = m; }
      return { t: t + hi, y: step(t, y, hi), stopped: true };
    }
    t += hh; y = yn;
  }
  return { t, y, stopped: false };
}
const run = (id, over = {}) => {
  const M = typeof id === 'string' ? modelById[id] : id;
  const params = { ...defaults(M), ...(over.params || {}) };
  const init = over.init || M.init.slice();
  return runModel(M, { params, init, tEnd: over.tEnd ?? M.tEnd, method: over.method || 'rk4', h: over.h ?? M.h, rtol: over.rtol ?? 1e-6 });
};
const P = (c) => Object.fromEntries(c.params.map(q => [q.key, q.value]));
const endX = (c, init, T, h = 1e-3) => { const s = solve(c.rhs(P(c)), 0, init, T, { method: 'rk4', h }); return s.y[s.y.length - 1]; };

// ================================================================ C1：自作の式の単位の換算
{
  // x = −½ g t²：g = 9.8 m/s²、t = 1 s で −4.9 m = −490 cm（手計算）
  const cm = customModel({ accel: '-g', params: 'g = 9.8 [m/s^2]', xUnit: 'cm' });
  const m = customModel({ accel: '-g', params: 'g = 9.8 [m/s^2]', xUnit: 'm' });
  ok(cm.dimCheck.status === 'ok' && Math.abs(endX(cm, [0, 0], 1)[0] + 490) < 1e-9, `C1 位置 cm：x(1) = ${endX(cm, [0, 0], 1)[0].toFixed(6)}（期待 −490 cm）`);
  ok(Math.abs(endX(m, [0, 0], 1)[0] + 4.9) < 1e-12, 'C1 位置 m：x(1) = −4.9 m');
  // 力と質量：F = 1 N、m = 500 g → a = 2 m/s²、x(1) = −1 m = −100 cm
  const fm = customModel({ accel: '-F/m', params: 'F = 1 [N]\nm = 500 [g]', xUnit: 'cm' });
  ok(fm.dimCheck.status === 'ok' && Math.abs(endX(fm, [0, 0], 1)[0] + 100) < 1e-9, 'C1 力と質量（N・g）：x(1) = −100 cm');
  // 速度：初速 50 cm/s・力なし → x(2) = 100 cm。同じ物理を mm で → 1000 mm
  const free = (u) => customModel({ accel: '0', params: '', xUnit: u });
  ok(Math.abs(endX(free('cm'), [0, 50], 2)[0] - 100) < 1e-9 && Math.abs(endX(free('mm'), [0, 500], 2)[0] - 1000) < 1e-9, 'C1 速度：50 cm/s で 2 s → 100 cm（mm でも同じ）');
  // エネルギー：a = −√(2E/m)/τ、E = 2 J = 0.002 kJ、m = 1 kg = 1000 g、τ = 1 s → a = −2 m/s²、x(1) = −1 m
  const en = customModel({ accel: '-sqrt(2E/m)/τ', params: 'E = 0.002 [kJ]\nm = 1000 [g]\nτ = 1 [s]', xUnit: 'cm' });
  ok(en.dimCheck.status === 'ok' && Math.abs(endX(en, [0, 0], 1)[0] + 100) < 1e-9, 'C1 エネルギー（kJ・g）：x(1) = −100 cm');
  // ばね：k = 0.04 N/cm（= 4 N/m）、m = 1 kg → ω = 2。x0 = 100 cm で x(1) = 100 cos 2 cm（手で解いた式）
  const sp = customModel({ accel: '-k/m x', params: 'k = 0.04 [N/cm]\nm = 1 [kg]', xUnit: 'cm' });
  ok(Math.abs(endX(sp, [100, 0], 1)[0] - 100 * Math.cos(2)) < 1e-8, 'C1 ばね（N/cm）：x(1) = 100 cos 2 cm');
  // 性質：同じ物理を m・cm・mm で書くと、SI に直した結果が一致する（初期条件・速度も換算）
  const sameSI = ['m', 'cm', 'mm'].map(u => {
    const f = { m: 1, cm: 0.01, mm: 0.001 }[u];
    const c = customModel({ accel: '-k/m x - b/m v', params: 'k = 4 [N/m]\nm = 1 [kg]\nb = 0.3 [kg/s]', xUnit: u });
    return endX(c, [0.7 / f, -0.2 / f], 3).map(v => v * f);
  });
  ok(sameSI.every(y => rel(y[0], sameSI[0][0]) < 1e-12 && rel(y[1], sameSI[0][1]) < 1e-12), 'C1 性質：m・cm・mm で同じ物理なら SI の結果が一致');
  // 角度：位置を deg にした振り子。期待値は rad で独立に積分した値を deg に直したもの
  const dg = customModel({ accel: '-(g/L) sin(x)', params: 'g = 9.8 [m/s^2]\nL = 1 [m]', xUnit: 'deg' });
  const refRad = refRK4((t, [x, v]) => [v, -9.8 * Math.sin(x)], [30 * Math.PI / 180, 0], 0.5, 1e-5).y[0] * 180 / Math.PI;
  ok(Math.abs(endX(dg, [30, 0], 0.5)[0] - refRad) < 1e-6, `C1 角度 deg：x(0.5) = ${endX(dg, [30, 0], 0.5)[0].toFixed(4)}°（独立の rad の積分 ${refRad.toFixed(4)}°）`);
  // 読めない単位：判定できない・計算しない
  const bad = customModel({ accel: '-k x', params: 'k = 1 [furlong/s^2]', xUnit: 'm' });
  ok(bad.dimCheck.status === 'unknown' && bad.blocked && run(bad, { params: { k: 1 } }).status === 'blocked', 'C1 読めない単位：次元は「判定できない」、計算しない');
  ok(customModel({ accel: '-x', params: '', xUnit: 'parsec2' }).dimCheck.status === 'unknown', 'C1 位置の単位が読めない：判定できない');
  // 既存のモデルは単位の扱いが変わらない（SI のまま）
  ok(Math.abs(run('sho', { tEnd: 1, h: 0.001 }).sol.y.at(-1)[0] - Math.cos(2)) < 1e-10, 'C1 既存のモデル（単振動）は変わらない');
}

// ================================================================ C2・M3・M4：着地のイベントと手法の比較
{
  const M = modelById['drag-linear'], p = defaults(M);
  const fRef = (t, [x, y, vx, vy]) => [vx, vy, -p.b / p.m * vx, -p.g - p.b / p.m * vy];
  const truth = refRK4(fRef, M.init, 10, 1e-5, 1);
  ok(truth.stopped && Math.abs(truth.t - 1.780158) < 1e-5, `参照：着地時刻 ${truth.t.toFixed(7)} s（独立の積分）`);
  // 刻みの途中で着地（h = 0.05 で 1.78016 は格子の上にない）：着地点が補間の誤差を含まない
  for (const [meth, h, tol] of [['rk4', 0.05, 1e-6], ['rk4', 0.01, 1e-9], ['heun', 0.01, 1e-3], ['euler', 0.01, 5e-2]]) {
    const r = run(M, { method: meth, h, tEnd: 5 });
    ok(r.status === 'event' && r.event.kind === 'ground' && Math.abs(r.event.t - truth.t) < tol && Math.abs(r.event.y[1]) < 1e-9,
      `C2 ${meth} h=${h}：着地 t=${r.event?.t.toFixed(7)}（差 ${Math.abs(r.event?.t - truth.t).toExponential(1)}）、着地点の y = ${r.event?.y[1].toExponential(1)}`);
  }
  // DP45 の大きな刻みでも着地が歪まない（M3：監査では −6.0×10⁻³ s）
  const d = run(M, { method: 'dp45', rtol: 1e-6, tEnd: 5 });
  ok(Math.abs(d.event.t - truth.t) < 1e-5 && Math.abs(d.event.y[0] - truth.y[0]) < 1e-4, `M3 DP45：着地時刻の差 ${Math.abs(d.event.t - truth.t).toExponential(1)}（監査時 6.0e-3）`);
  ok(d.sol.y.every(y => y[1] >= -1e-12), 'C2 着地のあとの点（地面の下）を記録しない');
  // 間引き（every > 1）でも着地が正しい（監査：tEnd=400 で 1.9e-4 m ずれた）
  const lng = run(M, { method: 'rk4', h: 0.001, tEnd: 400 });
  ok(Math.abs(lng.event.t - truth.t) < 1e-9 && Math.abs(lng.event.y[0] - truth.y[0]) < 1e-8, 'M3 tEnd = 400（間引きあり）でも着地点が正しい');
  // 手法の比較：全部 0 にならず、刻みを半分にすると次数どおりに減る（C2）
  const cmp = compareMethods(M, { params: p, init: M.init, tEnd: 5, h: 0.05, rtol: 1e-6 });
  const byK = (k) => cmp.rows.filter(r => r.k === k);
  ok(cmp.event && cmp.rows.every(r => r.ex > 0 && r.et > 0), 'C2 手法の比較：誤差がどれも 0 でない（監査時はすべて 0）');
  for (const [k, ord] of [['euler', 1], ['heun', 2], ['rk4', 4]]) {
    const o = byK(k).filter(r => r.ord != null).map(r => r.ord);
    ok(o.length === 2 && o.every(x => Math.abs(x - ord) < 0.6), `C2 ${k}：着地点の誤差の観測した次数 ${o.map(x => x.toFixed(2)).join('・')} ≈ ${ord}`);
  }
  ok(/止める点/.test(cmp.quantity) && /厳密解/.test(cmp.refHow), 'C2 比較の見出し：止める点で比べ、基準は厳密解の上の着地（見出しに t = 5 と書かない）');
  // 厳密解の着地と独立の積分の着地が一致（基準そのものの確認）
  const rowTight = compareMethods(M, { params: p, init: M.init, tEnd: 5, h: 0.0005, rtol: 1e-6 }).rows.find(r => r.k === 'rk4');
  ok(rowTight.et < 1e-10, 'C2 基準（厳密解の着地）が独立の積分と整合');
  // 2 次の抵抗（厳密解なし）：比較が 0 にならない
  const Q = modelById['drag-quadratic'];
  const cq = compareMethods(Q, { params: defaults(Q), init: Q.init, tEnd: 5, h: 0.01, rtol: 1e-6 });
  ok(cq.rows.filter(r => r.k === 'rk4').every(r => r.ex > 0) && /適応刻み/.test(cq.refHow), 'C2 2 次の抵抗：比較が 0 でなく、基準は高精度の適応刻み');
  // 抵抗なし：飛距離 = 2 v_x v_y / g（手計算）
  const free = run(M, { params: { b: 0 }, h: 0.01, tEnd: 5 });
  ok(Math.abs(free.event.y[0] - 2 * 10 * 10 / 9.8) < 1e-9, `C2 抵抗なしの飛距離 ${free.event.y[0].toFixed(9)} = 2v_xv_y/g`);
  // 地面より下から：明示的に拒む（M4：監査では負の時刻の点を出した）
  const below = run(M, { init: [0, -1, 10, -10] });
  ok(below.status === 'invalid' && /地面より下/.test(below.message) && !below.sol, 'M4 地面より下から始める：有効範囲の外として計算しない');
  ok(run(M, { init: [0, 0, 10, -1] }).status === 'invalid' && run(M, { init: [0, 0, 10, 5] }).status === 'event', 'M4 地面から：上向きなら計算、下向きなら拒む');
}

// ================================================================ C3：ケプラー問題の原点への衝突
{
  const K = modelById.kepler, p = defaults(K), GM = p.GM, Rc = p.R_c;
  // L = 0 の自由落下：r0 = 1 au から静止 → R_c に達する時刻（独立に導いた式：t = √(r0³/2GM)·[arccos√u + √(u(1−u))]、u = R_c/r0）
  const u = Rc / 1, tff = Math.sqrt(1 / (2 * GM)) * (Math.acos(Math.sqrt(u)) + Math.sqrt(u * (1 - u)));
  const r = run(K, { init: [1, 0, 0, 0], method: 'dp45', rtol: 1e-9 });
  ok(r.status === 'event' && r.event.kind === 'collision' && rel(r.event.t, tff) < 1e-6, `C3 L = 0：衝突の時刻 ${r.event?.t.toFixed(6)} ≈ 式 ${tff.toFixed(6)} yr`);
  ok(r.sol.y.every(y => Math.hypot(y[0], y[1]) >= Rc * (1 - 1e-9)), 'C3 太陽の中（r < R_c）の点を数値解として出さない');
  ok(r.theory.some(x => /放射状の軌道/.test(x.text || '')) && !r.theory.some(x => /^周期/.test(x.name)), 'C3 L = 0：理論値は「放射状の軌道・衝突」で、周期を出さない');
  // 監査の入力（#lab=kepler?v_y0=0、RK4 h=0.001）：衝突で止まり、突き抜けない
  const ra = run(K, { init: [1, 0, 0, 0], method: 'rk4', h: 0.001 });
  ok(ra.status === 'event' && ra.event.kind === 'collision' && Math.max(...ra.sol.y.map(y => Math.hypot(y[0], y[1]))) <= 1 + 1e-9, 'C3 監査の入力（RK4）：衝突で止まり、遠くへ飛ばない（監査時 r = 437 au）');
  // 衝突する楕円（近点 < R_c）と、衝突寸前の近接軌道（近点 = 1.5 R_c）
  const vAt = (rp) => { const a = (1 + rp) / 2; return Math.sqrt(GM * (2 / 1 - 1 / a)); };   // 遠点 1 au での速さ（活力の式）
  const hit = run(K, { init: [1, 0, 0, vAt(0.5 * Rc)], method: 'dp45', rtol: 1e-9 });
  ok(hit.status === 'event' && hit.event.kind === 'collision' && hit.theory.some(x => /衝突する/.test(x.text || '')), 'C3 近点が太陽の中の楕円：衝突で止め、理論値にも衝突と出す');
  const near = run(K, { init: [1, 0, 0, vAt(1.5 * Rc)], method: 'dp45', rtol: 1e-10, tEnd: 1 });
  const rmin = Math.min(...near.sol.y.map(y => Math.hypot(y[0], y[1])));
  ok(near.status === 'ok' && near.energy.driftMax < 1e-6 && rmin > Rc, `C3 衝突寸前（近点 1.5 R_c）：衝突せず、保存量のずれ ${near.energy.driftMax.toExponential(1)}、最小距離 ${(rmin / Rc).toFixed(3)} R_c`);
  const nearRK = run(K, { init: [1, 0, 0, vAt(1.5 * Rc)], method: 'rk4', h: 0.001, tEnd: 1 });
  ok(nearRK.warnings.some(w => w.kind === 'drift') || nearRK.status !== 'ok', 'C3 衝突寸前を粗い固定刻みで：保存量のずれが大きいと警告する（数値解を信頼できるものとして扱わない）');
  // 安定な楕円（既定）：ok・警告なし・周期の理論値あり
  const st = run(K, { method: 'dp45', rtol: 1e-9 });
  ok(st.status === 'ok' && !st.warnings.length && st.theory.some(x => /^周期/.test(x.name)), 'C3 安定な楕円：通常の結果');
  // 原点・太陽の中から始める
  ok(run(K, { init: [0, 0, 0, 5] }).status === 'invalid' && run(K, { init: [Rc / 2, 0, 0, 5] }).status === 'invalid', 'C3 原点・太陽の中から始める：有効範囲の外');
}

// ================================================================ M1・M2：パラメータの有効範囲
{
  const noNum = (r) => !JSON.stringify(r.theory || []).match(/null|NaN|Infinity/) && !r.sol;
  for (const [id, params, why] of [['sho', { m: -1 }, 'm ≤ 0'], ['sho', { k: 0 }, 'k = 0'], ['pendulum', { L: 0 }, 'L = 0'], ['pendulum', { g: -9.8 }, 'g < 0'],
    ['damped', { b: -0.4 }, 'b < 0'], ['driven', { b: -0.2 }, 'b < 0'], ['drag-linear', { b: -0.5 }, 'b < 0'], ['drag-quadratic', { c: -0.1 }, 'c < 0'],
    ['kepler', { GM: 0 }, 'GM = 0'], ['coupled', { k_c: -1 }, 'k_c < 0'], ['coupled', { m: 0 }, 'm = 0'], ['driven', { 'Ω': 0 }, 'Ω = 0']]) {
    const r = run(id, { params });
    ok(r.status === 'invalid' && r.issues.length && noNum(r), `M1・M2 ${id} ${why}：有効範囲の外として、数値解も理論値も出さない（${r.issues[0]?.msg.slice(0, 30)}…）`);
  }
  ok(/負の抵抗/.test(run('damped', { params: { b: -0.4 } }).message) && !/減る/.test(run('damped', { params: { b: -0.4 } }).message), 'M2 負の抵抗を「減る」と説明しない');
  ok(run('sho', { params: { m: NaN } }).status === 'invalid', 'M1 数でないパラメータ');
  // 有効範囲の中の境界（b = 0、k_c = 0）は通常どおり
  ok(run('damped', { params: { b: 0 } }).status === 'ok' && run('coupled', { params: { k_c: 0 } }).status === 'ok', 'M1 境界の b = 0・k_c = 0 は有効');
  // どのモデルも既定値で、理論値に NaN・Infinity が出ない
  ok(MODELS.every(m => !JSON.stringify(run(m.id, {}).theory).match(/NaN|Infinity|null/)), 'M1 既定値で理論値はすべて有限');
}

// ================================================================ M5：誤差の見積もり（真の誤差の 0.3〜3 倍に入る）
{
  // 真の誤差：独立の素朴な RK4（h = 1e-5）と同じ時刻で比べる
  const ratio = (id, over, f, T) => {
    const r = run(id, over);
    const M = modelById[id], p = { ...defaults(M), ...(over.params || {}) };
    let worst = 0;
    for (let i = 1; i < r.err.t.length; i += Math.max(1, Math.floor(r.err.t.length / 40))) {
      const t = r.err.t[i], tr = refRK4(f(p), M.init, t, 1e-4);
      const k = r.sol.t.indexOf(t);
      worst = Math.max(worst, Math.max(...r.sol.y[k].slice(0, M.n).map((v, j) => Math.abs(v - tr.y[j]))));
    }
    return { est: r.err.max, truth: worst, kind: r.err.kind };
  };
  const fq = (p) => (t, [x, y, vx, vy]) => { const s = Math.hypot(vx, vy); return [vx, vy, -p.c / p.m * s * vx, -p.g - p.c / p.m * s * vy]; };
  const fp = (p) => (t, [th, w]) => [w, -p.g / p.L * Math.sin(th)];
  for (const [id, over, f, label] of [['drag-quadratic', { method: 'dp45', rtol: 1e-6 }, fq, '2 次の抵抗 DP45（監査時 3.7×10⁴ 倍）'], ['drag-quadratic', { method: 'rk4', h: 0.01 }, fq, '2 次の抵抗 RK4'],
    ['pendulum', { method: 'dp45', rtol: 1e-6 }, fp, '振り子 DP45（監査時 12 倍）'], ['pendulum', { method: 'heun', h: 0.02 }, fp, '振り子 ホイン']]) {
    const q = ratio(id, over, f);
    const rr = q.est / q.truth;
    ok(q.kind === 'reference' && rr > 0.3 && rr < 3, `M5 ${label}：見積もり ${q.est.toExponential(2)} / 真 ${q.truth.toExponential(2)} = ${rr.toFixed(2)}`);
  }
  ok(/保証された上界ではない/.test(run('pendulum', {}).err.how), 'M5 見積もりと保証された上界を区別して説明する');
}

// ================================================================ M6：エネルギーの収支（W を同じ手法で解く）
{
  // 減衰振動：収支のずれは数値解の誤差だけ → 刻みを半分にすると RK4 なら約 1/16
  const b1 = run('damped', { h: 0.05 }).energy.balanceMax, b2 = run('damped', { h: 0.025 }).energy.balanceMax;
  ok(b1 < 1e-5 && Math.log2(b1 / b2) > 3.5, `M6 減衰振動 RK4：収支のずれ ${b1.toExponential(1)}（監査時 5.3e-4）、刻み半分で ${Math.log2(b1 / b2).toFixed(2)} 次で減る`);
  const bd = run('damped', { method: 'dp45', rtol: 1e-8 }).energy.balanceMax;
  ok(bd < 1e-6, `M6 減衰振動 DP45：収支のずれ ${bd.toExponential(1)}（監査時は DP45 の方が大きかった：2.7e-3）`);
  const dr = run('driven', { method: 'dp45', rtol: 1e-9, tEnd: 1000 }).energy;
  ok(dr.balanceMax / dr.balanceScale < 1e-5, `M6 強制振動 tEnd=1000：収支のずれ（相対）${(dr.balanceMax / dr.balanceScale).toExponential(1)}（監査時 1.8e-2 の絶対値）`);
  // 収支の計算そのものの確認：厳密解の上では W(t) = E(0) − E(t)（減衰振動、手で：dE/dt = −b v²）
  const M = modelById.damped, p = defaults(M), A = M.analytic(p, M.init);
  const r = run('damped', { h: 0.001 });
  const i = r.sol.t.length - 1, t = r.sol.t[i], [x, v] = A.f(t);
  const Eex = 0.5 * p.m * v * v + 0.5 * p.k * x * x, E0 = 0.5 * p.k * 1;
  ok(Math.abs(r.W[i] - (Eex - E0)) < 1e-9, 'M6 W(t) は厳密解の E(t) − E(0) と一致');
}

// ================================================================ M7：数値的な不安定と、解そのものの発散
{
  // 監査の入力：damped b=20, m=0.1、RK4 h=0.05（過減衰。物理では x は 0 へ減るだけ）
  const r = run('damped', { params: { b: 20, m: 0.1 }, method: 'rk4', h: 0.05 });
  ok(r.status === 'unstable' && /数値的な不安定/.test(r.message) && /物理の発散ではありません/.test(r.message) && !r.sol, 'M7 硬い問題の不安定：「数値的に不安定」と区別し、途中の値を結果にしない');
  ok(run('damped', { params: { b: 20, m: 0.1 }, method: 'rk4', h: 0.001 }).warnings.length === 0 && run('damped', { params: { b: 20, m: 0.1 }, method: 'rk4', h: 0.05 }).warnings.some(w => w.kind === 'stability'), 'M7 安定な範囲を超える刻みでは事前に警告する（h = 0.001 では警告なし）');
  ok(run('damped', { params: { b: 20, m: 0.1 }, method: 'dp45' }).status === 'ok', 'M7 同じ条件を適応刻みでは解ける');
  // 解そのものの発散：x'' = x² の…ではなく 1 階に直した x' = v, v' = 2x³（x(0)=1, v(0)=1 → x = 1/(1−t)、t = 1 で発散）
  const c = customModel({ accel: '2 x^3', params: '', dimensionless: true });
  const bl = runModel(c, { params: {}, init: [1, 1], tEnd: 2, method: 'rk4', h: 0.001, rtol: 1e-6 });
  ok(bl.status === 'blowup' && /発散するか、方程式に特異点/.test(bl.message) && /t ≈ 1/.test(bl.message) && !bl.sol, `M7 解そのものの発散（x = 1/(1−t)）：「数値的な不安定」とは言わない（${bl.message.slice(-60)}）`);
  ok(runModel(c, { params: {}, init: [1, 1], tEnd: 2, method: 'dp45', h: 0.001, rtol: 1e-6 }).status !== 'ok', 'M7 適応刻みでも発散は失敗として返す');
  ok(run('sho', { tEnd: 1e6, h: 1e-3 }).status === 'limit', 'M7 計算の上限');
}

// ================================================================ M7（v0.14.2）：固定刻みの安定は、複素固有値と安定関数 |R(λh)| で判定する
//   期待値は手で導いた閉じた式：純虚数 z = iy で
//     オイラー |R|² = 1 + y²、ホイン |R|² = 1 + y⁴/4（どちらも y > 0 で必ず 1 より大きい）、
//     RK4 |R|² = 1 − y⁶/72 + y⁸/576（y² ≤ 8 で 1 以下、境界 y = 2√2）、
//     速度ベルレ（調和振動子の 1 歩の行列の固有値）は ωh ≤ 2 で 1、超えると c + √(c²−1)、c = ((ωh)² − 2)/2
{
  for (const y of [1e-3, 0.1, 1, 3]) {
    ok(Math.abs(stepGain('euler', [0, y]) ** 2 - (1 + y * y)) < 1e-12 * (1 + y * y) && stepGain('euler', [0, y]) > 1, `M7 オイラー z = ${y}i：|R|² = 1 + y²（> 1）`);
    ok(Math.abs(stepGain('heun', [0, y]) ** 2 - (1 + y ** 4 / 4)) < 1e-12 * (1 + y ** 4) && stepGain('heun', [0, y]) > 1, `M7 ホイン z = ${y}i：|R|² = 1 + y⁴/4（> 1）`);
    ok(Math.abs(stepGain('rk4', [0, y]) ** 2 - (1 - y ** 6 / 72 + y ** 8 / 576)) < 1e-12 * (1 + y ** 8), `M7 RK4 z = ${y}i：|R|² = 1 − y⁶/72 + y⁸/576`);
  }
  ok(Math.abs(stepGain('rk4', [0, 2 * Math.SQRT2]) - 1) < 1e-12 && stepGain('rk4', [0, 2.8]) < 1 && stepGain('rk4', [0, 2.9]) > 1, 'M7 RK4 の虚軸の安定の境界 y = 2√2');
  // RK4 の実軸の境界（R(x) = 1 の負の根）を二分法で独立に求めて、|R| と比べる
  { let lo = -3, hi = -2.5; const Rx = (x) => 1 + x + x * x / 2 + x ** 3 / 6 + x ** 4 / 24;
    for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (Rx(m) > 1) lo = m; else hi = m; }
    ok(Math.abs(lo + 2.785293563) < 1e-8 && stepGain('rk4', [lo + 0.01, 0]) < 1 && stepGain('rk4', [lo - 0.01, 0]) > 1, `M7 RK4 の実軸の安定の境界 ${lo.toFixed(9)}`); }
  ok(stepGain('verlet', [0, 1.99]) === 1 && Math.abs(stepGain('verlet', [0, 2.5]) - 4) < 1e-12 && stepGain('verlet', [-0.1, 1]) === null, 'M7 速度ベルレ：ωh ≤ 2 で 1、ωh = 2.5 で 4（c = 2.125）、減衰のある系には使わない');
  ok(stepGain('euler', [-1.5, 0]) === 0.5 && stepGain('euler', [-2.5, 0]) === 1.5, 'M7 オイラーの実軸：z = −1.5 で 0.5（減る）、−2.5 で 1.5（増える）');

  // 安定関数を一般の複素数 z で：テストの中で別に書いた「1 歩」（y' = λy に各手法を当てはめた複素数の計算）と比べる
  {
    const C = (a, b) => [a, b], add = (x, y) => [x[0] + y[0], x[1] + y[1]], mul = (x, y) => [x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0]], sc = (k, x) => [k * x[0], k * x[1]];
    const one = { euler: (z, y) => add(y, mul(z, y)),
      heun: (z, y) => { const k1 = mul(z, y), k2 = mul(z, add(y, k1)); return add(y, sc(0.5, add(k1, k2))); },
      rk4: (z, y) => { const k1 = mul(z, y), k2 = mul(z, add(y, sc(0.5, k1))), k3 = mul(z, add(y, sc(0.5, k2))), k4 = mul(z, add(y, k3)); return add(y, sc(1 / 6, add(add(k1, sc(2, k2)), add(sc(2, k3), k4)))); } };
    let worst = 0, seed = 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let i = 0; i < 3000; i++) {
      const z = C((rnd() - 0.7) * 8, (rnd() - 0.5) * 8);
      for (const k of ['euler', 'heun', 'rk4']) { const y = one[k](z, C(1, 0)); worst = Math.max(worst, Math.abs(stepGain(k, z) - Math.hypot(y[0], y[1])) / Math.max(1, Math.hypot(y[0], y[1]))); }
    }
    ok(worst < 1e-13, `M7 安定関数：一般の複素数 z（3000 点）で別実装の 1 歩と一致（相対差 ${worst.toExponential(1)}）`);
  }
  // 各モデルの固有値が、右辺のヤコビ行列（テストの中で差分で作る）の特性多項式の根になっている：det(J − λI) = 0
  {
    const cdet = (A) => {   // 複素行列の行列式（ガウスの消去法）
      const n = A.length, M2 = A.map(r => r.map(c => c.slice()));
      let d = [1, 0];
      for (let k = 0; k < n; k++) {
        let piv = k; for (let i = k + 1; i < n; i++) if (Math.hypot(...M2[i][k]) > Math.hypot(...M2[piv][k])) piv = i;
        if (Math.hypot(...M2[piv][k]) === 0) return [0, 0];
        if (piv !== k) { [M2[k], M2[piv]] = [M2[piv], M2[k]]; d = [-d[0], -d[1]]; }
        const a = M2[k][k]; d = [d[0] * a[0] - d[1] * a[1], d[0] * a[1] + d[1] * a[0]];
        const inv = [a[0] / (a[0] ** 2 + a[1] ** 2), -a[1] / (a[0] ** 2 + a[1] ** 2)];
        for (let i = k + 1; i < n; i++) {
          const f = [M2[i][k][0] * inv[0] - M2[i][k][1] * inv[1], M2[i][k][0] * inv[1] + M2[i][k][1] * inv[0]];
          for (let j = k; j < n; j++) M2[i][j] = [M2[i][j][0] - (f[0] * M2[k][j][0] - f[1] * M2[k][j][1]), M2[i][j][1] - (f[0] * M2[k][j][1] + f[1] * M2[k][j][0])];
        }
      }
      return d;
    };
    for (const [id, over] of [['sho', {}], ['damped', {}], ['damped', { b: 4 }], ['damped', { b: 10 }], ['driven', { b: 0 }], ['coupled', {}], ['pendulum', {}], ['drag-linear', {}]]) {
      const M = modelById[id], p = { ...defaults(M), ...over }, n = M.state.length, f = M.rhs(p), y0 = new Array(n).fill(0), d = 1e-6;
      const J = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => { const a = y0.slice(), b = y0.slice(); a[j] += d; b[j] -= d; return (f(0, a)[i] - f(0, b)[i]) / (2 * d); }));
      const scale = Math.max(1, ...J.flat().map(Math.abs)) ** n;
      const res = M.eigs(p).map(([re, im]) => Math.hypot(...cdet(J.map((r, i) => r.map((v, j) => [v - (i === j ? re : 0), i === j ? -im : 0])))) / scale);
      ok(res.every(r => r < 1e-6), `M7 ${id} ${JSON.stringify(over)}：固有値が右辺のヤコビ行列の特性多項式の根（残差 ${Math.max(...res).toExponential(1)}）`);
    }
  }

  // 予測と実際の一致：正規な系（単振動）では、終わりのエネルギーの比 = (‖G^N‖_Q)²（どの初期条件でも同じ）
  for (const [meth, h, N] of [['euler', 0.05, 400], ['heun', 0.05, 400], ['rk4', 1.45, 14], ['verlet', 1.05, 19]]) {
    const M = modelById.sho, p = defaults(M);
    const o = { method: meth, h }; if (meth === 'verlet') { o.accel = M.accel(p); o.n = 1; }
    const s = solve(M.rhs(p), 0, [0.3, 1.7], N * h, o);
    const E = (y) => 0.5 * p.m * y[1] ** 2 + 0.5 * p.k * y[0] ** 2;
    const measured = E(s.y[s.y.length - 1]) / E(s.y[0]);
    const st = stabilityCheck(M, p, { method: meth, h, tEnd: N * h });
    const closed = meth === 'verlet' ? null : (meth === 'euler' ? 1 + (2 * h) ** 2 : meth === 'heun' ? 1 + (2 * h) ** 4 / 4 : 1 - (2 * h) ** 6 / 72 + (2 * h) ** 8 / 576) ** N;
    ok(meth === 'verlet' ? st.growth >= Math.sqrt(measured) * (1 - 1e-9) : rel(st.growthEnd ** 2, closed) < 1e-6 && rel(measured, closed) < 1e-9,
      `M7 ${meth} h=${h}：エネルギーの比 ${measured.toPrecision(6)}${closed ? ` = 閉じた式 ${closed.toPrecision(6)} = 予測 ${(st.growthEnd ** 2).toPrecision(6)}` : `、予測 ${st.growth.toPrecision(4)} が振幅の比 ${Math.sqrt(measured).toPrecision(4)} 以上`}`);
  }
  // 非正規・ジョルダン形（監査 F1）：予測は実際の増え方を上から押さえる（エネルギーのノルムで、2 つの基底の初期条件の最大）
  const measuredMax = (id, over, meth, h, T) => {
    const M = modelById[id], p = { ...defaults(M), ...over }, E = M.energy(p);
    let worst = 1;
    for (const y0 of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const s = solve(M.rhs(p), 0, y0, T, { method: meth, h }), E0 = E(0, y0);
      for (let i = 0; i < s.y.length; i++) worst = Math.max(worst, Math.sqrt(E(0, s.y[i]) / E0));
    }
    return worst;
  };
  for (const [over, meth, h, T] of [[{ b: 4 }, 'euler', 1.01, 100], [{ b: 4 }, 'euler', 0.9, 100], [{ b: 3.99 }, 'euler', 1, 100], [{ b: 0.5 }, 'rk4', 1.45, 50]]) {
    const st = stabilityCheck(modelById.damped, { ...defaults(modelById.damped), ...over }, { method: meth, h, tEnd: T });
    const act = measuredMax('damped', over, meth, h, T);
    ok(st.growth >= act * (1 - 1e-9), `M7 F1 減衰 ${JSON.stringify(over)} ${meth} h=${h}：予測 ${st.growth.toPrecision(4)} ≥ 実際の最大 ${act.toPrecision(4)}（v0.14.2 の初版は臨界で 7.2 と予測、実際 1964）`);
  }
  ok(run('damped', { params: { b: 4 }, method: 'euler', h: 1.01, tEnd: 100 }).status === 'unstable', 'M7 F1 臨界減衰・オイラー h = 1.01・T = 100：結果を出さない（監査時は ok で出していた）');

  // 画面に出す判定
  const warnOf = (r) => r.warnings.find(w => w.kind === 'stability');
  const e = run('sho', { method: 'euler', h: 0.05 });
  ok(e.status === 'ok' && warnOf(e) && /刻みを小さくすると増え方は小さくなりますが、0 にはなりません/.test(warnOf(e).msg) && /物理の現象ではありません/.test(warnOf(e).msg) && /4 次のルンゲ＝クッタ法/.test(warnOf(e).msg), 'M7 単振動・オイラー h = 0.05：警告（刻みを小さくすると増え方が減ることも書き、増幅しない手法を勧める）');
  ok(!warnOf(run('sho', { method: 'euler', h: 1e-4, tEnd: 1 })), 'M7 F4 単振動・オイラー h = 10⁻⁴・1 s（終わりまでの増幅 1.0002）：警告しない');
  ok(warnOf(run('sho', { method: 'heun', h: 0.2 })) && !warnOf(run('sho', { method: 'heun', h: 0.05 })), 'M7 ホイン：h = 0.2 で警告、h = 0.05（増幅 1.005）では警告しない');
  ok(!warnOf(run('sho', { method: 'rk4', h: 0.05 })) && !warnOf(run('sho', { method: 'verlet', h: 0.05 })), 'M7 単振動・RK4 と速度ベルレ h = 0.05：警告なし');
  ok(warnOf(run('sho', { method: 'rk4', h: 1.45 })) && !warnOf(run('sho', { method: 'rk4', h: 1.4 })), 'M7 RK4：ωh = 2.9 で警告、2.8 で警告なし（境界 2√2）');
  { const v19 = run('sho', { method: 'verlet', h: 0.95 }), d19 = v19.warnings.find(w => w.kind === 'distortion');
    // 速度ベルレは ½v² + ½ω²x²(1 − (ωh/2)²) を保つので、本当のエネルギーは最大 1/(1 − (ωh/2)²) 倍（ωh = 1.9 で 10.3 倍、振幅で 3.20 倍）まで揺れるが増え続けない
    const bound = Math.sqrt(1 / (1 - 0.95 ** 2));
    ok(!warnOf(v19) && d19 && /増え続けはしません/.test(d19.msg) && v19.stability.growth <= bound * (1 + 1e-6) && v19.stability.growth > 0.9 * bound,
      `M7 速度ベルレ ωh = 1.9：増幅ではなく有界な歪みと判定（予測 ${v19.stability.growth.toPrecision(4)}、修正エネルギーから導いた上限 ${bound.toPrecision(4)}）`); }
  ok(run('sho', { method: 'verlet', h: 1.1 }).status === 'unstable', 'M7 速度ベルレ ωh = 2.2：不安定（1 歩 2.43 倍 × 19 歩）');
  ok(run('sho', { method: 'verlet', h: 1, tEnd: 3000, init: [0, 1] }).status === 'unstable', 'M7 F3 速度ベルレ ωh = 2 ちょうど：振幅が歩数に比例して増えるので不安定（初版は stable と判定）');
  const f9 = stabilityCheck(modelById.sho, defaults(modelById.sho), { method: 'verlet', h: 1.1, tEnd: 7.700001 });
  ok(['amplifies'].includes(f9.verdict) && f9.growth < 1e3, `M7 F9 最後の端数の刻みを入れて数える（h = 1.1・tEnd = 7.700001：予測 ${f9.growth.toPrecision(4)}、初版は 1208 で不安定）`);
  const hb = run('sho', { method: 'heun', h: 0.5, tEnd: 200 });
  ok(hb.status === 'unstable' && !hb.sol && /物理の発散ではありません/.test(hb.message), 'M7 ホイン h = 0.5・200 s：結果を出さず数値的に不安定と表示');
  ok(warnOf(run('coupled', { method: 'euler', h: 0.02 })), 'M7 連成振動・オイラー：警告');
  const pend = run('pendulum', { method: 'verlet', h: 0.65, init: [0.1, 0] });
  ok(pend.status === 'unstable' && /小振幅で線形化/.test(pend.message) && /倍率は出しません/.test(pend.message) && !/約 [0-9.e+]+ 倍/.test(pend.message), 'M7 F8 振り子：線形化の目安と明記し、倍率を出さない');
  // 自作の式（F2）
  const lin = customModel({ accel: '-k x', params: 'k = 4 [1/s^2]' });
  const rl = runModel(lin, { params: { k: 4 }, init: [1, 0], tEnd: 100, method: 'euler', h: 0.05, rtol: 1e-6 });
  ok(rl.status === 'unstable' && rl.stability.linear, 'M7 F2 線形の自作の式 −kx・オイラー：判定して結果を出さない（初版は警告 0 件で振幅 1.95×10⁴）');
  const nl = customModel({ accel: '-sin(x)', params: '', dimensionless: true });
  ok(runModel(nl, { params: {}, init: [1, 0], tEnd: 10, method: 'euler', h: 0.05, rtol: 1e-6 }).notes.some(n => /事前の安定の判定はしていません/.test(n)), 'M7 F2 非線形の自作の式：事前の判定をしないことを明示');
  ok(runModel(customModel({ accel: 'x', params: '', dimensionless: true }), { params: {}, init: [1, 0], tEnd: 3, method: 'euler', h: 0.05, rtol: 1e-6 }).notes.some(n => /物理で値が増えうる/.test(n)), 'M7 F2 復元力が逆向きの式（物理で増える）：数値の増幅を区別しないと明示');
  // 駆動のある系（F5・F6）
  const dres = run('driven', { params: { b: 0, 'Ω': 2 }, method: 'euler', h: 0.005 });
  ok(/自由振動（過渡）の成分が/.test(warnOf(dres).msg) && /抵抗なしの共鳴で振幅が時間に比例して増えるのは物理の現象/.test(warnOf(dres).msg), 'M7 F5 共鳴：数値の増幅は自由振動の成分についてと書き、共鳴の増加は物理の現象と並べて書く');
  ok(run('driven', { method: 'euler', h: 0.05 }).warnings.some(w => w.kind === 'damping-deficit'), 'M7 F6 強制振動の既定値・オイラー：物理では減る過渡成分が残る「減衰の不足」を警告');
  ok(!run('driven', { method: 'rk4', h: 0.05 }).warnings.some(w => w.kind === 'damping-deficit'), 'M7 F6 RK4 では減衰の不足を警告しない');
  // 符号の反転（F7）
  ok(run('drag-linear', { params: { m: 0.1, b: 10 }, method: 'euler', h: 0.019 }).warnings.some(w => w.kind === 'sign-flip') && !run('drag-linear', { params: { m: 0.1, b: 10 }, method: 'rk4', h: 0.019 }).warnings.some(w => w.kind === 'sign-flip'), 'M7 F7 線形抵抗 βh = 1.9・オイラー：速度の符号の反転を警告（RK4 では出ない）');
  // 勧めの文（F11）
  const v15 = run('sho', { method: 'verlet', h: 1.5 });
  ok(!/増幅しない手法：[^。]*速度ベルレ/.test(v15.message) && /どの固定刻みの手法も/.test(v15.message), 'M7 F11 速度ベルレ ωh = 3：同じ手法や不安定な手法を勧めない');
  ok(/どの固定刻みの手法も/.test(run('coupled', { params: { k_c: 50 }, method: 'rk4', h: 0.4 }).message), 'M7 F11 連成振動 k_c = 50・RK4 h = 0.4：RK4 を勧めない');
  // 文の正確さ（F12）
  const d0 = run('damped', { params: { b: 0 }, method: 'euler', h: 0.05 }).warnings.find(w => w.kind === 'energy-up');
  ok(d0 && /抵抗が 0 なので保存されるはず/.test(d0.msg), 'M7 F12 b = 0 では「抵抗で減るはず」と書かない');
  // 減衰のある系
  const d1 = run('damped', { params: { b: 0.01 }, method: 'euler', h: 0.05 });
  ok(warnOf(d1) && d1.warnings.some(w => w.kind === 'energy-up'), 'M7 減衰振動 b = 0.01・オイラー：事前の警告と、エネルギーが増えた警告（v0.14.1 では何も出なかった）');
  const stiff = run('damped', { params: { b: 20, m: 0.1 }, method: 'rk4', h: 0.05 });
  ok(stiff.status === 'unstable' && /安定な範囲を超えて/.test(stiff.message) && /物理の発散ではありません/.test(stiff.message), 'M7 硬い過減衰（監査の再現入力）：事前に不安定と判定');
  // 固有値の無いモデル
  for (const id of ['kepler', 'drag-quadratic']) {
    const r = run(id, { method: 'euler', h: 0.001 });
    ok(r.stability.verdict === 'none' && r.notes.some(n => /事前の安定の判定はしていません/.test(n)), `M7 ${id}：事前の判定をしないことを明示`);
  }
  ok(run('sho', { method: 'rk4', h: 0.001, tEnd: 1000 }).status === 'limit', 'M7 刻みの数が上限を超える入力は、判定の計算をせず上限として返す');
}

console.log(`phys_regress.test: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
