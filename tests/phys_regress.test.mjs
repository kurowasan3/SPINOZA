// v0.14.1 の回帰テスト：独立監査（docs/audit/phys_v014/）の再現入力をそのまま使い、C1〜C3・M1〜M7 が直ったことを確かめる
//   期待値はテストの側で独立に導く：手で解いた式、またはこのファイルの中の別実装の積分（refRK4：刻みを十分小さくした素朴な RK4）。
//   実装（js/phys/）の式をそのまま写して比べることはしない。
import { customModel, modelById, defaults, MODELS } from '../js/phys/models.js';
import { solve } from '../js/phys/ode.js';
import { runModel, compareMethods } from '../js/phys/workbench.js';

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
  ok(run('damped', { params: { b: 20, m: 0.1 }, method: 'rk4', h: 0.001 }).warnings.length === 0 && run('damped', { params: { b: 20, m: 0.1 }, method: 'rk4', h: 0.05 }).warnings.some(w => w.kind === 'stability'), 'M7 安定の目安 |λ|h を超える刻みでは事前に警告する');
  ok(run('damped', { params: { b: 20, m: 0.1 }, method: 'dp45' }).status === 'ok', 'M7 同じ条件を適応刻みでは解ける');
  // 解そのものの発散：x'' = x² の…ではなく 1 階に直した x' = v, v' = 2x³（x(0)=1, v(0)=1 → x = 1/(1−t)、t = 1 で発散）
  const c = customModel({ accel: '2 x^3', params: '', dimensionless: true });
  const bl = runModel(c, { params: {}, init: [1, 1], tEnd: 2, method: 'rk4', h: 0.001, rtol: 1e-6 });
  ok(bl.status === 'blowup' && /発散するか、方程式に特異点/.test(bl.message) && /t ≈ 1/.test(bl.message) && !bl.sol, `M7 解そのものの発散（x = 1/(1−t)）：「数値的な不安定」とは言わない（${bl.message.slice(-60)}）`);
  ok(runModel(c, { params: {}, init: [1, 1], tEnd: 2, method: 'dp45', h: 0.001, rtol: 1e-6 }).status !== 'ok', 'M7 適応刻みでも発散は失敗として返す');
  ok(run('sho', { tEnd: 1e6, h: 1e-3 }).status === 'limit', 'M7 計算の上限');
}

console.log(`phys_regress.test: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
