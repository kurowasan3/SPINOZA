// 図の部品の物理計算（DOM なし。figure.js が使い、テストが独立の計算と比べる）
//   電気力線・等電位線（平面に置いた点電荷。クーロン場 E ∝ q r̂ / r²、電位 V ∝ q / r）
//   熱力学のサイクル（P-V 図の等温・断熱・定圧・定積・直線の過程。整合の検査と、1 周の仕事 ∮P dV）
//   薄いレンズの近軸光線（レンズを通るたびに 傾き m → m − y/f）
// 注意：電気力線は「点電荷の置かれた平面での断面」。本数を電荷に比例させて出すのは教科書の描き方で、
//       平面の断面での線の密度は 3 次元の場の強さに正確には比例しない（図の説明にはそう書く）。

export const FILE_VERSION = '0.17.2';

// ---------------------------------------------------------------- 静電場
export function fieldAt(charges, p) {
  let ex = 0, ey = 0;
  for (const c of charges) {
    const dx = p[0] - c.at[0], dy = p[1] - c.at[1], r2 = dx * dx + dy * dy;
    if (r2 === 0) return [NaN, NaN];
    const k = c.q / (r2 * Math.sqrt(r2));
    ex += k * dx; ey += k * dy;
  }
  return [ex, ey];
}
export function potentialAt(charges, p) {
  let v = 0;
  for (const c of charges) v += c.q / Math.hypot(p[0] - c.at[0], p[1] - c.at[1]);
  return v;
}
const nearest = (charges, p) => {
  let best = Infinity, who = null;
  for (const c of charges) { const d = Math.hypot(p[0] - c.at[0], p[1] - c.at[1]); if (d < best) { best = d; who = c; } }
  return [best, who];
};

// 1 本の電気力線：start から、dir = +1 なら E の向き、-1 なら逆向きにたどる（RK4、刻みは近くの電荷までの距離に合わせる）
//   止まる：ほかの電荷に rStop まで近づいた（吸い込まれた）・範囲の外・長さの上限
export function traceFieldLine(charges, start, dir, { bounds, rStop, maxLen, from = null } = {}) {
  const [x0, x1, y0, y1] = bounds;
  const span = Math.max(x1 - x0, y1 - y0);
  rStop = rStop || span * 0.012;
  maxLen = maxLen || span * 6;
  const unit = (p) => { const e = fieldAt(charges, p), n = Math.hypot(e[0], e[1]); return n > 0 && Number.isFinite(n) ? [dir * e[0] / n, dir * e[1] / n] : null; };
  const pts = [start.slice()];
  let p = start.slice(), len = 0, end = 'length';
  const margin = span * 0.05;
  while (len < maxLen) {
    const [dn, who] = nearest(charges, p);
    if (who && who !== from && dn < rStop) { end = 'charge'; pts.push(who.at.slice()); break; }
    if (who && who === from && len > span * 0.05 && dn < rStop) { end = 'charge'; pts.push(who.at.slice()); break; }
    if (p[0] < x0 - margin || p[0] > x1 + margin || p[1] < y0 - margin || p[1] > y1 + margin) { end = 'out'; break; }
    const h = Math.min(span * 0.01, Math.max(span * 0.0008, dn * 0.08));
    const k1 = unit(p); if (!k1) { end = 'null'; break; }
    const k2 = unit([p[0] + h / 2 * k1[0], p[1] + h / 2 * k1[1]]); if (!k2) { end = 'null'; break; }
    const k3 = unit([p[0] + h / 2 * k2[0], p[1] + h / 2 * k2[1]]); if (!k3) { end = 'null'; break; }
    const k4 = unit([p[0] + h * k3[0], p[1] + h * k3[1]]); if (!k4) { end = 'null'; break; }
    p = [p[0] + h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), p[1] + h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])];
    len += h;
    pts.push(p);
  }
  return { points: pts, end, length: len };
}

// 電気力線の一式：多いほうの符号の電荷から、|q| に比例する本数を等しい角度で出す（density = 電荷 1 あたりの本数）
export function fieldLines(charges, { bounds, density = 8, r0 } = {}) {
  const span = Math.max(bounds[1] - bounds[0], bounds[3] - bounds[2]);
  r0 = r0 || span * 0.02;
  const pos = charges.filter(c => c.q > 0), neg = charges.filter(c => c.q < 0);
  const sum = (a) => a.reduce((s, c) => s + Math.abs(c.q), 0);
  const fromPos = sum(pos) >= sum(neg);
  const seeds = fromPos ? pos : neg, dir = fromPos ? 1 : -1;
  const lines = [];
  for (const c of seeds) {
    const n = Math.max(1, Math.round(density * Math.abs(c.q)));
    for (let k = 0; k < n; k++) {
      const a = 2 * Math.PI * (k + 0.5) / n;
      const start = [c.at[0] + r0 * Math.cos(a), c.at[1] + r0 * Math.sin(a)];
      const L = traceFieldLine(charges, start, dir, { bounds, from: c });
      L.points.unshift(c.at.slice());
      L.source = c; L.dir = dir;
      lines.push(L);
    }
  }
  return lines;
}

// 等高線（マーチング・スクエア）：f(x, y) = level の線分の集まり。skip(x, y) が真のセルは飛ばす（電荷のすぐ近く）
export function contourSegments(f, bounds, level, { nx = 160, ny, skip } = {}) {
  const [x0, x1, y0, y1] = bounds;
  ny = ny || Math.max(8, Math.round(nx * (y1 - y0) / (x1 - x0)));
  const dx = (x1 - x0) / nx, dy = (y1 - y0) / ny;
  const val = [];
  for (let j = 0; j <= ny; j++) { const row = []; for (let i = 0; i <= nx; i++) row.push(f(x0 + i * dx, y0 + j * dy) - level); val.push(row); }
  const segs = [], tiny = 1e-9 * Math.hypot(dx, dy);
  // 値がちょうど 0 の角は、その角そのものを返す（t = 1 の計算は浮動小数点で角からわずかにずれ、同じ点が 2 つできるため。v0.17.2）
  const lerp = (pa, pb, va, vb) => { if (va === 0) return pa.slice(); if (vb === 0) return pb.slice(); const t = va / (va - vb); return [pa[0] + t * (pb[0] - pa[0]), pa[1] + t * (pb[1] - pa[1])]; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const xa = x0 + i * dx, ya = y0 + j * dy;
    if (skip && skip(xa + dx / 2, ya + dy / 2)) continue;
    const c = [[xa, ya], [xa + dx, ya], [xa + dx, ya + dy], [xa, ya + dy]];
    const v = [val[j][i], val[j][i + 1], val[j + 1][i + 1], val[j + 1][i]];
    if (!v.every(Number.isFinite)) continue;
    const cross = [];
    for (let e = 0; e < 4; e++) { const a = v[e], b = v[(e + 1) % 4]; if ((a < 0) !== (b < 0)) cross.push(lerp(c[e], c[(e + 1) % 4], a, b)); }
    // 等高線が格子の角を（丸めの誤差の範囲で）ちょうど通ると、その角の近くに長さがほぼ 0 の線分ができ、
    // 角に 4 本の線分が集まる分かれ道になって折れ線をつなぐ邪魔をする。セルの 10⁻⁹ より短い線分は見えないので捨てる（v0.17.2）
    if (cross.length === 2) { if (Math.hypot(cross[0][0] - cross[1][0], cross[0][1] - cross[1][1]) > tiny) segs.push([cross[0], cross[1]]); }
    else if (cross.length === 4) {   // 鞍点：中心の値で組み合わせを選ぶ
      const mid = (v[0] + v[1] + v[2] + v[3]) / 4;
      const put = (a, b) => { if (Math.hypot(a[0] - b[0], a[1] - b[1]) > tiny) segs.push([a, b]); };
      if ((mid < 0) === (v[0] < 0)) { put(cross[0], cross[3]); put(cross[1], cross[2]); }
      else { put(cross[0], cross[1]); put(cross[2], cross[3]); }
    }
  }
  return segs;
}

// 等高線の線分（contourSegments の結果）を、端点が重なるものどうしつないで折れ線にする（v0.17.2）
//   線分のまま 1 本ずつ描くと、SVG の破線（stroke-dasharray）の模様が線分ごとに最初からになり、
//   線分が模様の 1 周期より短いと破線が実線に見える。つないだ折れ線なら模様が線に沿って続く。
//   隣り合うセルが同じ辺の上に計算する点は、浮動小数点でわずかにずれうるので、eps の格子に丸めて同じ点とみなす。
//   戻り値：[[点, 点, …], …]（閉じた線は最初と最後が同じ点）
export function joinSegments(segs, eps = 1e-9) {
  const key = (p) => `${Math.round(p[0] / eps)},${Math.round(p[1] / eps)}`;
  const at = new Map();   // 端点 → その端点をもつ線分の番号
  const add = (k, i) => { const a = at.get(k); if (a) a.push(i); else at.set(k, [i]); };
  segs.forEach(([a, b], i) => { add(key(a), i); add(key(b), i); });
  const used = new Uint8Array(segs.length);
  const next = (p, from) => { for (const j of at.get(key(p)) || []) if (!used[j] && j !== from) return j; return -1; };
  const lines = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const line = [segs[i][0], segs[i][1]];
    for (const dir of [1, -1]) {   // 後ろへのばし、次に前へのばす
      for (;;) {
        const end = dir > 0 ? line[line.length - 1] : line[0];
        const j = next(end, -1);
        if (j < 0) break;
        used[j] = 1;
        const [a, b] = segs[j], other = key(a) === key(end) ? b : a;
        if (dir > 0) line.push(other); else line.unshift(other);
      }
    }
    lines.push(line);
  }
  return lines;
}

// ---------------------------------------------------------------- 熱力学のサイクル（P-V 図）
export const PROCESSES = ['isothermal', 'adiabatic', 'isobaric', 'isochoric', 'line'];
export const PROCESS_NAME = { isothermal: '等温', adiabatic: '断熱', isobaric: '定圧', isochoric: '定積', line: '直線' };
// 過程 k の両端（closed なら最後は最初に戻る）
export function cycleLegs(c) {
  const n = c.states.length, legs = [];
  const m = c.closed === false ? n - 1 : n;
  for (let k = 0; k < m; k++) legs.push({ type: c.processes[k], a: c.states[k], b: c.states[(k + 1) % n], k });
  return legs;
}
// 両端が過程の種類と合っているか（相対誤差 tol）。合わなければ文の配列
export function cycleProblems(c, tol = 2e-3) {
  const g = c.gamma || 5 / 3, out = [];
  const n = c.states.length, need = c.closed === false ? n - 1 : n;
  if (c.processes.length !== need) { out.push(`過程の数は ${need} 個（状態 ${n} 個${c.closed === false ? '・開いた経路' : '・閉じたサイクル'}）にしてください`); return out; }
  c.states.forEach((s, i) => { if (!(s[0] > 0 && s[1] > 0)) out.push(`状態 ${i + 1} の体積と圧力は正の数にしてください`); });
  if (out.length) return out;
  const rel = (u, v) => Math.abs(u - v) / Math.max(Math.abs(u), Math.abs(v));
  for (const L of cycleLegs(c)) {
    const [Va, Pa] = L.a, [Vb, Pb] = L.b, i = L.k + 1, j = (L.k + 1) % n + 1;
    const bad = {
      isothermal: rel(Pa * Va, Pb * Vb) > tol && `等温（状態 ${i}→${j}）なのに PV が等しくありません（${+(Pa * Va).toPrecision(5)} と ${+(Pb * Vb).toPrecision(5)}）`,
      adiabatic: rel(Pa * Va ** g, Pb * Vb ** g) > tol && `断熱（状態 ${i}→${j}）なのに PV^γ が等しくありません（γ=${+g.toFixed(4)}）`,
      isobaric: rel(Pa, Pb) > tol && `定圧（状態 ${i}→${j}）なのに圧力が違います`,
      isochoric: rel(Va, Vb) > tol && `定積（状態 ${i}→${j}）なのに体積が違います`,
      line: false,
    }[L.type];
    if (bad) out.push(bad);
    if (bad === undefined) out.push(`過程「${L.type}」は ${PROCESSES.join('・')} のどれかにしてください`);
  }
  return out;
}
// 過程の曲線の点（P-V 図の座標 [V, P]）
export function legPoints(L, gamma = 5 / 3, n = 64) {
  const [Va, Pa] = L.a, [Vb, Pb] = L.b;
  if (L.type === 'isobaric' || L.type === 'isochoric' || L.type === 'line') return [L.a.slice(), L.b.slice()];
  const C = L.type === 'isothermal' ? Pa * Va : Pa * Va ** gamma, e = L.type === 'isothermal' ? 1 : gamma;
  const pts = [];
  for (let k = 0; k <= n; k++) { const V = Va * (Vb / Va) ** (k / n); pts.push([V, C / V ** e]); }   // 体積は等比で取る（曲がりの強いところを細かく）
  pts[pts.length - 1] = L.b.slice();
  return pts;
}
// 気体がした仕事 W = ∫P dV（過程ごとの式。1 周の和は、時計回りなら正）
export function legWork(L, gamma = 5 / 3) {
  const [Va, Pa] = L.a, [Vb, Pb] = L.b;
  switch (L.type) {
    case 'isothermal': return Pa * Va * Math.log(Vb / Va);
    case 'adiabatic': return (Pa * Va - Pb * Vb) / (gamma - 1);
    case 'isobaric': return Pa * (Vb - Va);
    case 'isochoric': return 0;
    default: return (Pa + Pb) / 2 * (Vb - Va);
  }
}
export const cycleWork = (c) => cycleLegs(c).reduce((s, L) => s + legWork(L, c.gamma || 5 / 3), 0);

// ---------------------------------------------------------------- 薄いレンズの近軸光線
// from = [x, y]、初めの傾き slope（または通る点 through）。lenses = [{x, f}]（f > 0 凸、f < 0 凹）。axis = 光軸の y。until = 終わりの x
// 返り値：points（折れ線）と、最後の区間の傾き
export function traceRay({ from, slope, through, lenses = [], axis = 0, until }) {
  let m = slope != null ? slope : (through[1] - from[1]) / (through[0] - from[0]);
  let p = from.slice();
  const pts = [p.slice()];
  const order = lenses.filter(L => L.x > from[0] && L.x < until).sort((a, b) => a.x - b.x);
  for (const L of order) {
    const y = p[1] + m * (L.x - p[0]);
    p = [L.x, y]; pts.push(p.slice());
    m = m - (y - axis) / L.f;
  }
  pts.push([until, p[1] + m * (until - p[0])]);
  return { points: pts, slope: m };
}
// 1 枚のレンズの像の位置（レンズの式 1/a + 1/b = 1/f。a = レンズから物体までの距離、b > 0 は実像）
export const lensImage = (a, f) => 1 / (1 / f - 1 / a);
