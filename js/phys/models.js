// 物理モデル（SPINOZA ワークベンチ・Phase 1：力学と振動）
//   各モデル：運動方程式（TeX）・仮定・パラメータと初期条件（単位つき）・右辺 rhs・
//   解析解（あれば。厳密解 exact か近似 approx かを明記）・理論値・保存量（またはエネルギーの収支）。
//   すべて AI が作成し、人の物理の確認前（reviewed: false）。画面にもそう表示する。
// 設計：docs/SPINOZA_INTEGRATED_ENV_PLAN.md 3-6

import { parse, compile, freeVars, toTeX } from '../parser.js';
import { checkDims, parseUnit, dimDiv, dimMul, dimEq, dimText } from './units.js';

export const FILE_VERSION = '0.14.0';
const { sqrt, exp, cos, sin, abs, PI, hypot, atan2 } = Math;

// ---------------------------------------------------------------- 共通の部品
// 減衰振動の同次解（x0, v0 から）。γ = b/2m、w0 = √(k/m)
function dampedHom(g, w0, x0, v0) {
  if (abs(g - w0) <= 1e-9 * w0) {           // 臨界減衰
    const c = v0 + g * x0;
    return (t) => { const e = exp(-g * t); return [e * (x0 + c * t), e * (c - g * (x0 + c * t))]; };
  }
  if (g < w0) {                              // 不足減衰
    const wd = sqrt(w0 * w0 - g * g), B = (v0 + g * x0) / wd;
    return (t) => {
      const e = exp(-g * t), C = cos(wd * t), S = sin(wd * t);
      return [e * (x0 * C + B * S), e * (-g * (x0 * C + B * S) + (-x0 * wd * S + B * wd * C))];
    };
  }
  const s = sqrt(g * g - w0 * w0), r1 = -g + s, r2 = -g - s;   // 過減衰
  const A = (v0 - r2 * x0) / (r1 - r2), B = x0 - A;
  return (t) => [A * exp(r1 * t) + B * exp(r2 * t), r1 * A * exp(r1 * t) + r2 * B * exp(r2 * t)];
}
function dampingKind(g, w0) {
  if (abs(g - w0) <= 1e-9 * w0) return '臨界減衰';
  return g < w0 ? (g === 0 ? '減衰なし' : '不足減衰（振動しながら減る）') : '過減衰（振動しない）';
}
// 台形公式で ∫ P dt を解の点の上で（エネルギーの収支の確認用。点の間隔による誤差を含む）
export function cumTrapz(t, P) {
  const out = [0];
  for (let i = 1; i < t.length; i++) out.push(out[i - 1] + (t[i] - t[i - 1]) * (P[i] + P[i - 1]) / 2);
  return out;
}
// 第 1 種完全楕円積分 K(k) = π / (2·AGM(1, √(1−k²)))
export function ellipticK(k) {
  let a = 1, b = sqrt(1 - k * k);
  for (let i = 0; i < 40 && abs(a - b) > 1e-15 * a; i++) [a, b] = [(a + b) / 2, sqrt(a * b)];
  return PI / (2 * a);
}

const P = (key, name, unit, value, min, max, step) => ({ key, name, unit, value, min, max, step });
const S = (key, name, unit, tex) => ({ key, name, unit, tex: tex || key });

// ---------------------------------------------------------------- モデル
export const MODELS = [
  {
    id: 'sho', name: '単振動', group: '振動', fields: ['WV-12'], tags: ['単振動'],
    tex: 'm\\ddot x = -kx',
    assumptions: ['ばねの力は変位に比例する（フックの法則・線形）', '抵抗・摩擦なし', '1 次元'],
    params: [P('m', '質量', 'kg', 1, 0.1, 10, 0.1), P('k', 'ばね定数', 'N/m', 4, 0.1, 50, 0.1)],
    state: [S('x', '位置', 'm'), S('v', '速度', 'm/s')],
    init: [1, 0], n: 1, tEnd: 20, h: 0.05,
    rhs: (p) => (t, [x, v]) => [v, -p.k / p.m * x],
    accel: (p) => (t, [x]) => [-p.k / p.m * x],
    analytic: (p, [x0, v0]) => {
      const w = sqrt(p.k / p.m);
      return { kind: 'exact', note: '厳密解 x = x₀cos ω₀t + (v₀/ω₀) sin ω₀t、ω₀ = √(k/m)',
        f: (t) => [x0 * cos(w * t) + v0 / w * sin(w * t), -x0 * w * sin(w * t) + v0 * cos(w * t)] };
    },
    theory: (p, [x0, v0]) => {
      const w = sqrt(p.k / p.m);
      return [{ name: '角振動数 ω₀ = √(k/m)', value: w, unit: 'rad/s' }, { name: '周期 T = 2π/ω₀', value: 2 * PI / w, unit: 's' },
        { name: '振幅 A = √(x₀² + (v₀/ω₀)²)', value: hypot(x0, v0 / w), unit: 'm' }];
    },
    energy: (p) => (t, [x, v]) => 0.5 * p.m * v * v + 0.5 * p.k * x * x,
    energyExpect: 'const', energyTex: 'E = \\tfrac12 m\\dot x^2 + \\tfrac12 kx^2',
  },
  {
    id: 'damped', name: '減衰振動', group: '振動', fields: ['WV-12'], tags: ['減衰振動'],
    tex: 'm\\ddot x = -kx - b\\dot x',
    assumptions: ['ばねは線形', '抵抗は速度に比例する（粘性抵抗）', '1 次元'],
    params: [P('m', '質量', 'kg', 1, 0.1, 10, 0.1), P('k', 'ばね定数', 'N/m', 4, 0.1, 50, 0.1), P('b', '抵抗の係数', 'kg/s', 0.4, 0, 20, 0.05)],
    state: [S('x', '位置', 'm'), S('v', '速度', 'm/s')],
    init: [1, 0], n: 1, tEnd: 20, h: 0.05,
    rhs: (p) => (t, [x, v]) => [v, (-p.k * x - p.b * v) / p.m],
    analytic: (p, [x0, v0]) => {
      const g = p.b / (2 * p.m), w0 = sqrt(p.k / p.m);
      return { kind: 'exact', note: `厳密解（${dampingKind(g, w0)}の場合の式）。γ = b/2m、ω₀ = √(k/m)`, f: dampedHom(g, w0, x0, v0) };
    },
    theory: (p) => {
      const g = p.b / (2 * p.m), w0 = sqrt(p.k / p.m);
      const rows = [{ name: '減衰の速さ γ = b/2m', value: g, unit: '1/s' }, { name: '固有角振動数 ω₀ = √(k/m)', value: w0, unit: 'rad/s' },
        { name: '状態', text: dampingKind(g, w0) }];
      if (g < w0) rows.push({ name: '減衰振動の角振動数 ω_d = √(ω₀² − γ²)', value: sqrt(w0 * w0 - g * g), unit: 'rad/s' });
      if (g > 0) rows.push({ name: 'Q 値 = ω₀/2γ', value: w0 / (2 * g), unit: '' });
      return rows;
    },
    energy: (p) => (t, [x, v]) => 0.5 * p.m * v * v + 0.5 * p.k * x * x,
    energyExpect: 'decreasing', energyTex: 'E = \\tfrac12 m\\dot x^2 + \\tfrac12 kx^2',
    // dE/dt = −b v²。E(t) + ∫ b v² dt = E(0) を確かめる
    power: (p) => (t, [x, v]) => -p.b * v * v, powerName: '抵抗の仕事率 −b v²',
  },
  {
    id: 'driven', name: '強制振動', group: '振動', fields: ['WV-12'], tags: ['強制振動', '共鳴'],
    tex: 'm\\ddot x = -kx - b\\dot x + F_0\\cos\\Omega t',
    assumptions: ['ばねは線形', '抵抗は速度に比例', '駆動力は余弦関数で、振幅・角振動数は一定', '1 次元'],
    params: [P('m', '質量', 'kg', 1, 0.1, 10, 0.1), P('k', 'ばね定数', 'N/m', 4, 0.1, 50, 0.1), P('b', '抵抗の係数', 'kg/s', 0.2, 0, 20, 0.05),
      P('F_0', '駆動力の振幅', 'N', 1, 0, 10, 0.1), P('Ω', '駆動の角振動数', 'rad/s', 1.5, 0.05, 10, 0.05)],
    state: [S('x', '位置', 'm'), S('v', '速度', 'm/s')],
    init: [0, 0], n: 1, tEnd: 60, h: 0.05,
    rhs: (p) => (t, [x, v]) => [v, (-p.k * x - p.b * v + p.F_0 * cos(p['Ω'] * t)) / p.m],
    analytic: (p, [x0, v0]) => {
      const g = p.b / (2 * p.m), w0 = sqrt(p.k / p.m), W = p['Ω'], f0 = p.F_0 / p.m;
      let xp;
      if (g === 0 && abs(W - w0) <= 1e-12 * w0) {   // 抵抗なしの共鳴：振幅が時間に比例して増える
        const c = f0 / (2 * w0);
        xp = (t) => [c * t * sin(w0 * t), c * (sin(w0 * t) + w0 * t * cos(w0 * t))];
      } else {
        const A = f0 / hypot(w0 * w0 - W * W, 2 * g * W), d = atan2(2 * g * W, w0 * w0 - W * W);
        xp = (t) => [A * cos(W * t - d), -A * W * sin(W * t - d)];
      }
      const [xp0, vp0] = xp(0);
      const xh = dampedHom(g, w0, x0 - xp0, v0 - vp0);
      return { kind: 'exact', note: '厳密解 = 特解（定常振動）＋同次方程式の解（過渡項）。初期条件は両方を合わせて満たす',
        f: (t) => { const a = xp(t), h = xh(t); return [a[0] + h[0], a[1] + h[1]]; } };
    },
    theory: (p) => {
      const g = p.b / (2 * p.m), w0 = sqrt(p.k / p.m), W = p['Ω'];
      const rows = [{ name: '固有角振動数 ω₀', value: w0, unit: 'rad/s' }];
      if (g === 0 && abs(W - w0) <= 1e-12 * w0) rows.push({ name: '定常振幅', text: '定常状態なし（抵抗なしの共鳴：振幅が t に比例して増える）' });
      else {
        rows.push({ name: '定常振幅 A = (F₀/m)/√((ω₀²−Ω²)² + (2γΩ)²)', value: (p.F_0 / p.m) / hypot(w0 * w0 - W * W, 2 * g * W), unit: 'm' });
        rows.push({ name: '位相の遅れ δ', value: atan2(2 * g * W, w0 * w0 - W * W), unit: 'rad' });
      }
      if (g > 0) rows.push({ name: '過渡項が e 分の 1 になる時間 1/γ', value: 1 / g, unit: 's' });
      if (w0 * w0 > 2 * g * g) rows.push({ name: '振幅が最大になる駆動の角振動数 √(ω₀² − 2γ²)', value: sqrt(w0 * w0 - 2 * g * g), unit: 'rad/s' });
      return rows;
    },
    energy: (p) => (t, [x, v]) => 0.5 * p.m * v * v + 0.5 * p.k * x * x,
    energyExpect: 'none', energyTex: 'E = \\tfrac12 m\\dot x^2 + \\tfrac12 kx^2',
    power: (p) => (t, [x, v]) => -p.b * v * v + p.F_0 * cos(p['Ω'] * t) * v, powerName: '駆動力と抵抗の仕事率 (F₀cos Ωt − b v) v',
    // 共鳴曲線（定常振幅と駆動の角振動数の関係）
    curve: (p) => {
      const g = p.b / (2 * p.m), w0 = sqrt(p.k / p.m), f0 = p.F_0 / p.m;
      if (g === 0) return null;
      const xs = [], ys = [];
      for (let i = 1; i <= 400; i++) { const W = 3 * w0 * i / 400; xs.push(W); ys.push(f0 / hypot(w0 * w0 - W * W, 2 * g * W)); }
      return { name: '共鳴曲線（定常振幅）', x: xs, y: ys, xlab: 'Ω [rad/s]', ylab: '定常振幅 [m]', mark: p['Ω'] };
    },
  },
  {
    id: 'pendulum', name: '単振り子（大振幅）', group: '振動', fields: ['WV-12', 'ME-07'], tags: ['振り子'],
    tex: 'L\\ddot\\theta = -g\\sin\\theta',
    assumptions: ['糸は伸びず質量がない', '質点', '抵抗なし', '鉛直な面内の運動', '振れ角は小さいと仮定しない（非線形のまま）'],
    params: [P('g', '重力加速度', 'm/s^2', 9.8, 1, 20, 0.1), P('L', '糸の長さ', 'm', 1, 0.1, 5, 0.1), P('m', '質量', 'kg', 1, 0.1, 10, 0.1)],
    state: [S('θ', '振れ角', 'rad', '\\theta'), S('ω', '角速度', 'rad/s', '\\omega')],
    init: [2.0, 0], n: 1, tEnd: 20, h: 0.02,
    rhs: (p) => (t, [th, w]) => [w, -p.g / p.L * sin(th)],
    accel: (p) => (t, [th]) => [-p.g / p.L * sin(th)],
    analytic: (p, [th0, w0_]) => {
      const w = sqrt(p.g / p.L);
      return { kind: 'approx', note: '小振幅の近似（sin θ ≈ θ）による単振動。振れ角が大きいほど合わない（θ ≪ 1 rad で成り立つ）。一般の解はヤコビの楕円関数で書けるが、ここでは周期だけを厳密に計算する',
        f: (t) => [th0 * cos(w * t) + w0_ / w * sin(w * t), -th0 * w * sin(w * t) + w0_ * cos(w * t)] };
    },
    theory: (p, [th0, w0_]) => {
      const w = sqrt(p.g / p.L);
      const c = cos(th0) - w0_ * w0_ / (2 * w * w);   // cos θ_max（エネルギー保存から）
      const rows = [{ name: '小振幅の周期 2π√(L/g)', value: 2 * PI / w, unit: 's' }];
      if (c <= -1) rows.push({ name: '運動', text: '一回りする回転運動（往復しない）。往復の周期は定義されない' });
      else {
        const thm = Math.acos(c);
        rows.push({ name: '最大の振れ角 θ_max', value: thm, unit: 'rad' });
        rows.push({ name: '厳密な周期 T = 4K(sin(θ_max/2))/ω₀（K は第 1 種完全楕円積分）', value: 4 * ellipticK(sin(thm / 2)) / w, unit: 's' });
      }
      return rows;
    },
    energy: (p) => (t, [th, w]) => p.m * (0.5 * p.L * p.L * w * w + p.g * p.L * (1 - cos(th))),
    energyExpect: 'const', energyTex: 'E = \\tfrac12 mL^2\\dot\\theta^2 + mgL(1-\\cos\\theta)',
  },
  {
    id: 'drag-linear', name: '空気抵抗のある放物運動（速度に比例）', group: '力学', fields: ['ME-07'], tags: ['空気抵抗', '斜方投射'],
    tex: 'm\\ddot{\\boldsymbol r} = m\\boldsymbol g - b\\dot{\\boldsymbol r}',
    assumptions: ['質点', '重力は一様（鉛直下向き）', '抵抗は速度に比例（遅い・小さい物体の粘性抵抗）', '地面（y = 0）に着いたら止める'],
    params: [P('m', '質量', 'kg', 1, 0.1, 10, 0.1), P('g', '重力加速度', 'm/s^2', 9.8, 1, 20, 0.1), P('b', '抵抗の係数', 'kg/s', 0.5, 0, 10, 0.05)],
    state: [S('x', '水平位置', 'm'), S('y', '高さ', 'm'), S('v_x', '水平の速度', 'm/s', 'v_x'), S('v_y', '鉛直の速度', 'm/s', 'v_y')],
    init: [0, 0, 10, 10], n: 2, tEnd: 5, h: 0.01, ground: 1, trajectory: [0, 1],
    rhs: (p) => (t, [x, y, vx, vy]) => [vx, vy, -p.b / p.m * vx, -p.g - p.b / p.m * vy],
    analytic: (p, [x0, y0, vx0, vy0]) => {
      if (p.b === 0) return { kind: 'exact', note: '厳密解（抵抗なし：放物線）',
        f: (t) => [x0 + vx0 * t, y0 + vy0 * t - p.g * t * t / 2, vx0, vy0 - p.g * t] };
      const tau = p.m / p.b, gt = p.g * tau;
      return { kind: 'exact', note: '厳密解（τ = m/b。水平・鉛直が独立に解ける）',
        f: (t) => { const e = exp(-t / tau);
          return [x0 + vx0 * tau * (1 - e), y0 + (vy0 + gt) * tau * (1 - e) - gt * t, vx0 * e, (vy0 + gt) * e - gt]; } };
    },
    theory: (p) => p.b > 0 ? [{ name: '終端速度 mg/b', value: p.m * p.g / p.b, unit: 'm/s' }, { name: '時定数 τ = m/b', value: p.m / p.b, unit: 's' }]
      : [{ name: '抵抗なし', text: '終端速度は無い（速さは増え続ける）' }],
    energy: (p) => (t, [x, y, vx, vy]) => 0.5 * p.m * (vx * vx + vy * vy) + p.m * p.g * y,
    energyExpect: 'decreasing', energyTex: 'E = \\tfrac12 m|\\dot{\\boldsymbol r}|^2 + mgy',
    power: (p) => (t, [x, y, vx, vy]) => -p.b * (vx * vx + vy * vy), powerName: '抵抗の仕事率 −b|v|²',
  },
  {
    id: 'drag-quadratic', name: '空気抵抗のある放物運動（速さの 2 乗に比例）', group: '力学', fields: ['ME-07'], tags: ['空気抵抗', '斜方投射'],
    tex: 'm\\ddot{\\boldsymbol r} = m\\boldsymbol g - c|\\dot{\\boldsymbol r}|\\dot{\\boldsymbol r}',
    assumptions: ['質点', '重力は一様', '抵抗は速さの 2 乗に比例し、速度と逆向き（速い・大きい物体の慣性抵抗）', '地面（y = 0）に着いたら止める'],
    params: [P('m', '質量', 'kg', 1, 0.1, 10, 0.1), P('g', '重力加速度', 'm/s^2', 9.8, 1, 20, 0.1), P('c', '抵抗の係数', 'kg/m', 0.05, 0, 2, 0.01)],
    state: [S('x', '水平位置', 'm'), S('y', '高さ', 'm'), S('v_x', '水平の速度', 'm/s', 'v_x'), S('v_y', '鉛直の速度', 'm/s', 'v_y')],
    init: [0, 0, 10, 10], n: 2, tEnd: 5, h: 0.01, ground: 1, trajectory: [0, 1],
    rhs: (p) => (t, [x, y, vx, vy]) => { const s = hypot(vx, vy), q = p.c / p.m * s; return [vx, vy, -q * vx, -p.g - q * vy]; },
    analytic: null,
    noAnalytic: '2 次元の運動は、水平と鉛直が |v| を通してつながるため、一般には閉じた形の解が求まらない（鉛直だけの運動なら解ける）。数値解だけを示す。',
    theory: (p) => p.c > 0 ? [{ name: '終端速度 √(mg/c)', value: sqrt(p.m * p.g / p.c), unit: 'm/s' }] : [{ name: '抵抗なし', text: '終端速度は無い' }],
    energy: (p) => (t, [x, y, vx, vy]) => 0.5 * p.m * (vx * vx + vy * vy) + p.m * p.g * y,
    energyExpect: 'decreasing', energyTex: 'E = \\tfrac12 m|\\dot{\\boldsymbol r}|^2 + mgy',
    power: (p) => (t, [x, y, vx, vy]) => -p.c * Math.pow(hypot(vx, vy), 3), powerName: '抵抗の仕事率 −c|v|³',
  },
  {
    id: 'kepler', name: 'ケプラー問題（惑星の運動）', group: '力学', fields: ['ME-09'], tags: ['ケプラー問題', '中心力', '惑星運動'],
    tex: '\\ddot{\\boldsymbol r} = -\\frac{GM}{r^3}\\boldsymbol r',
    assumptions: ['太陽は動かない（惑星の質量 ≪ 太陽の質量）', '万有引力だけ（ほかの惑星の影響なし）', '非相対論的', '公転面の中の 2 次元'],
    unitSystem: '天文単位系：長さ au・時間 yr。GM = 4π² au³/yr²（太陽）',
    params: [P('GM', '万有引力定数×太陽の質量', 'au^3/yr^2', 4 * PI * PI, 1, 80, 0.1)],
    state: [S('x', '位置 x', 'au'), S('y', '位置 y', 'au'), S('v_x', '速度 v_x', 'au/yr', 'v_x'), S('v_y', '速度 v_y', 'au/yr', 'v_y')],
    init: [1, 0, 0, 5], n: 2, tEnd: 3, h: 0.001, trajectory: [0, 1], equal: true,
    rhs: (p) => (t, [x, y, vx, vy]) => { const r3 = Math.pow(hypot(x, y), 3); return [vx, vy, -p.GM * x / r3, -p.GM * y / r3]; },
    accel: (p) => (t, [x, y]) => { const r3 = Math.pow(hypot(x, y), 3); return [-p.GM * x / r3, -p.GM * y / r3]; },
    analytic: null,
    noAnalytic: '軌道の形（円錐曲線）・周期・保存量は厳密に求まるが、時刻ごとの位置はケプラー方程式を数値的に解く必要がある。ここでは理論値（周期・長半径・離心率）と保存量で数値解を確かめる。',
    theory: (p, [x, y, vx, vy]) => {
      const r = hypot(x, y), E = 0.5 * (vx * vx + vy * vy) - p.GM / r, L = x * vy - y * vx;
      const e = sqrt(Math.max(0, 1 + 2 * E * L * L / (p.GM * p.GM)));
      const rows = [{ name: '単位質量あたりのエネルギー E', value: E, unit: 'au^2/yr^2' }, { name: '単位質量あたりの角運動量 L', value: L, unit: 'au^2/yr' },
        { name: '離心率 e', value: e, unit: '' }];
      if (E < 0) {
        const a = -p.GM / (2 * E);
        rows.push({ name: '軌道', text: e < 1e-6 ? '円' : '楕円（束縛）' }, { name: '長半径 a = −GM/2E', value: a, unit: 'au' },
          { name: '周期 T = 2π√(a³/GM)（ケプラーの第 3 法則）', value: 2 * PI * sqrt(a * a * a / p.GM), unit: 'yr' });
      } else rows.push({ name: '軌道', text: E === 0 ? '放物線（束縛されない）' : '双曲線（束縛されない）' });
      return rows;
    },
    energy: (p) => (t, [x, y, vx, vy]) => 0.5 * (vx * vx + vy * vy) - p.GM / hypot(x, y),
    energyExpect: 'const', energyTex: 'E = \\tfrac12|\\dot{\\boldsymbol r}|^2 - \\frac{GM}{r}\\ （単位質量あたり）',
    extra: [{ key: 'L', name: '角運動量 L = x v_y − y v_x（単位質量あたり）', expect: 'const', f: (p) => (t, [x, y, vx, vy]) => x * vy - y * vx }],
  },
  {
    id: 'coupled', name: '連成振動（2 質点・3 ばね）', group: '振動', fields: ['WV-13'], tags: ['連成振動', '基準振動'],
    tex: '\\begin{aligned} m\\ddot x_1 &= -kx_1 - k_c(x_1-x_2)\\\\ m\\ddot x_2 &= -kx_2 - k_c(x_2-x_1)\\end{aligned}',
    assumptions: ['質量の等しい 2 質点', '両端の壁につながるばねは同じ k、間のばねは k_c', 'ばねは線形・抵抗なし・1 次元'],
    params: [P('m', '質量', 'kg', 1, 0.1, 10, 0.1), P('k', '両端のばね定数', 'N/m', 4, 0.1, 50, 0.1), P('k_c', '間のばね定数', 'N/m', 0.4, 0, 50, 0.05)],
    state: [S('x_1', '質点 1 の位置', 'm', 'x_1'), S('x_2', '質点 2 の位置', 'm', 'x_2'), S('v_1', '質点 1 の速度', 'm/s', 'v_1'), S('v_2', '質点 2 の速度', 'm/s', 'v_2')],
    init: [1, 0, 0, 0], n: 2, tEnd: 60, h: 0.02,
    rhs: (p) => (t, [x1, x2, v1, v2]) => [v1, v2, (-p.k * x1 - p.k_c * (x1 - x2)) / p.m, (-p.k * x2 - p.k_c * (x2 - x1)) / p.m],
    accel: (p) => (t, [x1, x2]) => [(-p.k * x1 - p.k_c * (x1 - x2)) / p.m, (-p.k * x2 - p.k_c * (x2 - x1)) / p.m],
    analytic: (p, [x1, x2, v1, v2]) => {
      const w1 = sqrt(p.k / p.m), w2 = sqrt((p.k + 2 * p.k_c) / p.m);
      const s0 = (x1 + x2) / 2, d0 = (x1 - x2) / 2, sv = (v1 + v2) / 2, dv = (v1 - v2) / 2;
      return { kind: 'exact', note: '厳密解：基準座標 (x₁ ± x₂)/2 がそれぞれ ω₁ = √(k/m)（同位相）、ω₂ = √((k+2k_c)/m)（逆位相）で単振動する',
        f: (t) => {
          const s = s0 * cos(w1 * t) + sv / w1 * sin(w1 * t), d = d0 * cos(w2 * t) + dv / w2 * sin(w2 * t);
          const sd = -s0 * w1 * sin(w1 * t) + sv * cos(w1 * t), dd = -d0 * w2 * sin(w2 * t) + dv * cos(w2 * t);
          return [s + d, s - d, sd + dd, sd - dd];
        } };
    },
    theory: (p) => {
      const w1 = sqrt(p.k / p.m), w2 = sqrt((p.k + 2 * p.k_c) / p.m);
      const rows = [{ name: '同位相の基準振動 ω₁ = √(k/m)', value: w1, unit: 'rad/s' }, { name: '逆位相の基準振動 ω₂ = √((k+2k_c)/m)', value: w2, unit: 'rad/s' }];
      if (w2 > w1) rows.push({ name: 'うなりの周期 2π/(ω₂ − ω₁)（エネルギーが 2 質点の間を行き来する周期の 2 倍）', value: 2 * PI / (w2 - w1), unit: 's' });
      return rows;
    },
    energy: (p) => (t, [x1, x2, v1, v2]) => 0.5 * p.m * (v1 * v1 + v2 * v2) + 0.5 * p.k * (x1 * x1 + x2 * x2) + 0.5 * p.k_c * (x1 - x2) ** 2,
    energyExpect: 'const', energyTex: 'E = \\tfrac12 m(\\dot x_1^2+\\dot x_2^2) + \\tfrac12 k(x_1^2+x_2^2) + \\tfrac12 k_c(x_1-x_2)^2',
  },
];
MODELS.forEach(m => { m.reviewed = false; m.units = m.unitSystem ? 'astronomical' : 'SI'; });
export const modelById = Object.fromEntries(MODELS.map(m => [m.id, m]));

// パラメータの値の表（{ key: value }）
export const defaults = (m) => Object.fromEntries(m.params.map(p => [p.key, p.value]));

// ---------------------------------------------------------------- 自分で書く運動方程式（1 次元）
// 加速度 a(x, v, t) の式と、パラメータの行「k = 4 [N/m]」を読み、次元を確かめてからモデルにする。
// x の単位は既定で m、t は s（xUnit で変えられる）。
export function parseParamLines(text) {
  const out = [];
  for (const raw of String(text || '').split(/[\n,，、;]+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^([^=\s]+)\s*=\s*([-+0-9.eE]+)\s*(?:\[([^\]]*)\])?\s*$/);
    if (!m) throw new Error(`パラメータの行「${line}」が読めません（例：k = 4 [N/m]）`);
    let name;
    try { const a = parse(m[1]); if (a.t !== 'var') throw new Error(); name = a.n; } catch { throw new Error(`「${m[1]}」は変数の名前として読めません`); }
    if (['x', 'v', 't'].includes(name)) throw new Error(`「${name}」は位置・速度・時刻に使うので、パラメータの名前にできません`);
    const value = +m[2];
    if (!Number.isFinite(value)) throw new Error(`「${m[1]}」の値が数ではありません`);
    const unit = (m[3] ?? '').trim();
    try { parseUnit(unit); } catch (e) { throw new Error(`「${m[1]}」の単位：${e.message}`); }
    out.push({ key: name, name, unit, value });
  }
  return out;
}

export function customModel({ accel, params = '', xUnit = 'm', dimensionless = false }) {
  const ast = parse(accel);   // 読めなければ例外（画面で表示）
  const ps = parseParamLines(params);
  const names = new Set(ps.map(p => p.key));
  const free = [...freeVars(ast)];
  const missing = free.filter(v => !['x', 'v', 't'].includes(v) && !names.has(v));
  if (missing.length) throw new Error(`値の決まっていない文字があります：${missing.join('、')}（パラメータの行に「${missing[0]} = 1 [単位]」のように書いてください）`);
  // 次元の検査：a の次元は [x]/[t]²
  let dimCheck;
  if (dimensionless) dimCheck = { status: 'skipped', message: '無次元化した式として扱う（次元の検査の対象外）' };
  else {
    const xd = parseUnit(xUnit).d, td = parseUnit('s').d;
    const env = { x: xd, v: dimDiv(xd, td), t: td };
    for (const p of ps) env[p.key] = parseUnit(p.unit).d;
    const want = dimDiv(xd, dimMul(td, td));
    const r = checkDims(ast, env);
    if (r.status === 'ok') dimCheck = dimEq(r.dim, want) ? { status: 'ok', message: `加速度の次元（${dimText(want)}）と一致` }
      : { status: 'mismatch', message: `右辺の次元が ${dimText(r.dim)} で、加速度の次元 ${dimText(want)} と違います` };
    else dimCheck = r;
  }
  const fn = compile(ast);
  const posOnly = !free.includes('v') && !free.includes('t');
  const scope = (p, t, x, v) => ({ ...p, x, v, t });
  return {
    id: 'custom', name: '自分で書いた運動方程式', group: '自作', custom: true, tags: [],
    tex: `\\ddot x = ${toTeX(ast)}`, assumptions: ['入力した式のとおり（1 次元）'],
    params: ps.map(p => ({ ...p, min: null, max: null, step: null })),
    state: [S('x', '位置', dimensionless ? '' : xUnit), S('v', '速度', dimensionless ? '' : `${xUnit}/s`)],
    init: [1, 0], n: 1, tEnd: 20, h: 0.02, dimCheck, units: dimensionless ? 'dimensionless' : 'SI', reviewed: null,
    rhs: (p) => (t, [x, v]) => [v, fn(scope(p, t, x, v))],
    accel: posOnly ? (p) => (t, [x]) => [fn(scope(p, t, x, 0))] : undefined,
    analytic: null, noAnalytic: '自分で書いた方程式なので、解析解との比較はしない（数値解だけ）。',
    theory: () => [], energy: null,
  };
}
