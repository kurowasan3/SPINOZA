// 構造化解説の制作用テンプレート（ブロック・図・グラフ・解説の骨組み）。DOM を使わない（制作サーバーとテストからも読む）
//   ・書くべきところは「【要記入】」で始まる。残っていると検査が誤りにする（content/ に保存できない・公開されない）
//   ・図とグラフのテンプレートは、形と数値が正しい「見本」として入る（電気力線・等電位線・サイクル・光線は physfig.js が計算する）。
//     問題の数値に合わせて直し、説明（alt・caption）を書く
//   ・確認の状態は必ず ai-draft・human=null で始まる（人の確認は制作画面の「確認」からだけ）
import { PLACEHOLDER as T } from '../js/explain/validate.js';

export const FILE_VERSION = '0.16.0';

// 品質基準 A〜G（docs/SPINOZA_EXPLANATION_SYSTEM_PLAN.md §5）の順の骨組み
export function skeleton(pid, theme = '', author = '') {
  return {
    schema: 'spinoza.explanation/1', problemId: pid, version: 1, title: theme || `${T}解説の題`,
    review: { status: 'ai-draft', author: author || `${T}作成者`, human: null },
    blocks: [
      { type: 'section', id: 'situation', title: '状況をつかむ' },
      { type: 'paragraph', id: 's1', text: `${T}何が起きている場面か、何を求めるか` },
      { type: 'prerequisite', id: 'pre', items: [{ text: `${T}前提の知識` }] },
      { type: 'section', id: 'model', title: 'モデルを立てる' },
      { type: 'paragraph', id: 'm1', text: `${T}座標系・近似・使う法則` },
      { type: 'why', id: 'why1', q: `${T}なぜこの方法を選ぶのですか？`, a: `${T}選んだ理由と、ほかの方法との比較` },
      { type: 'section', id: 'p1', part: 1, title: `${T}小問 1` },
      { type: 'calculation', id: 'c1', steps: [{ tex: 'x=0', reason: `${T}この行の根拠（式も直す）` }], result: `${T}結果` },
      { type: 'check', id: 'k1', kind: 'dimension', text: `${T}次元・極限・特別な場合で確かめる` },
      { type: 'pitfall', id: 'pf1', text: `${T}よくある間違い`, wrong: `${T}誤り`, right: `${T}正しい考え` },
      { type: 'summary', id: 'sum', points: [`${T}要点`], criteria: [`${T}次に似た問題で何を見れば次の一手が分かるか`] },
    ],
  };
}

// ブロック 1 つ（id は挿入するときに重ならないように付け直す）
export const BLOCKS = {
  section: () => ({ type: 'section', id: 'sec', title: `${T}見出し` }),
  paragraph: () => ({ type: 'paragraph', id: 'para', text: `${T}本文（数式は $...$）` }),
  intuition: () => ({ type: 'intuition', id: 'int', text: `${T}直観的な見方` }),
  prerequisite: () => ({ type: 'prerequisite', id: 'pre', items: [{ text: `${T}前提` }] }),
  formula: () => ({ type: 'formula', id: 'f', name: `${T}式の名前`, tex: 'F=ma', meaning: `${T}式の意味`, symbols: [['F', `${T}記号の意味`]], conditions: `${T}成り立つ条件` }),
  derivation: () => ({ type: 'derivation', id: 'd', title: `${T}導く式`, steps: [{ tex: 'a=b', reason: `${T}根拠` }, { tex: 'b=c', reason: `${T}根拠` }], result: `${T}結果` }),
  calculation: () => ({ type: 'calculation', id: 'c', steps: [{ tex: 'x=1', reason: `${T}根拠` }], result: `${T}結果` }),
  table: () => ({ type: 'table', id: 'tb', columns: [`${T}列 1`, `${T}列 2`], rows: [[`${T}`, `${T}`]], caption: `${T}表の説明` }),
  why: () => ({ type: 'why', id: 'why', q: `${T}なぜ…？`, a: `${T}答え` }),
  check: () => ({ type: 'check', id: 'k', kind: 'limit', text: `${T}極限・次元・特別な場合で確かめる` }),
  pitfall: () => ({ type: 'pitfall', id: 'pf', text: `${T}よくある間違い`, wrong: `${T}誤り`, right: `${T}正しい考え` }),
  summary: () => ({ type: 'summary', id: 'sum', points: [`${T}要点`], criteria: [`${T}次に何を見ればよいか`] }),
  simulation: () => ({ type: 'simulation', id: 'sim', model: 'damped', params: { m: 1, k: 1, b: 0.2 }, init: { x0: 1, v0: 0 }, tEnd: 20, method: 'rk4', h: 0.01, text: `${T}ワークベンチで何を見るか` }),
  reference: () => ({ type: 'reference', id: 'ref', text: `${T}参考（自分で書いた説明。他の教材の文章を写さない）` }),
};

const fig = (id, view, items, extra = {}) => ({ type: 'diagram', id, alt: `${T}図の内容を文で（目の見えない人にも分かるように）`, caption: `${T}図の説明`, figure: { view, items, ...extra } });

// 図の見本
export const FIGURES = {
  incline: { name: '斜面と物体（力の分解）', make: () => {
    const a = 30 * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), P = [2.6 * c, 2.6 * s], n = [-s, c];
    const r = (v) => +v.toFixed(4);
    return fig('fig-incline', [-0.6, 5.2, -0.8, 3.2], [
      { kind: 'ground', from: [-0.4, 0], to: [5, 0] },
      { kind: 'polyline', points: [[0, 0], [4.6, 0], [4.6, r(4.6 * Math.tan(a))]], closed: true, tone: 'muted', fill: true },
      { kind: 'rect', at: [r(P[0] + 0.35 * n[0]), r(P[1] + 0.35 * n[1])], w: 0.9, h: 0.7, angle: 30, fill: false },
      { kind: 'vector', from: [r(P[0] + 0.35 * n[0]), r(P[1] + 0.35 * n[1])], d: [0, -1.4], tone: 'force', label: 'mg', offset: [0.3, 0] },
      { kind: 'vector', from: [r(P[0] + 0.35 * n[0]), r(P[1] + 0.35 * n[1])], d: [r(1.4 * c * n[0]), r(1.4 * c * n[1])], tone: 'force', label: 'N', offset: [-0.15, 0.2] },
      { kind: 'angle', at: [0, 0], from: 0, to: 30, r: 0.9, label: '\\theta' },
    ]);
  } },
  springMass: { name: 'ばねと物体（水平）', make: () => fig('fig-spring', [-0.4, 6, -0.7, 1.6], [
    { kind: 'line', from: [0, 0], to: [0, 1.4], width: 4 },
    { kind: 'ground', from: [0, 0], to: [5.8, 0] },
    { kind: 'spring', from: [0, 0.5], to: [3, 0.5], coils: 9 },
    { kind: 'rect', at: [3.5, 0.5], w: 1, h: 1, fill: false },
    { kind: 'vector', from: [3.5, 1.25], d: [1.3, 0], tone: 'velocity', label: 'x', offset: [0.2, 0.15] },
    { kind: 'label', at: [1.5, 1.05], tex: 'k' },
    { kind: 'label', at: [3.5, 0.5], tex: 'm' },
  ]) },
  projectile: { name: '投射の軌道と座標軸', make: () => fig('fig-proj', [-0.6, 8.6, -0.8, 3.6], [
    { kind: 'axes', origin: [0, 0], x: [7.8, 0], y: [0, 3.1], xLabel: 'x', yLabel: 'y' },
    { kind: 'curve', fn: 'x tan(a) - g x^2/(2 v^2 cos(a)^2)', params: { a: 0.785398, g: 9.8, v: 8.8 }, x: [0, 7.9], tone: 'accent', style: 'dash' },
    { kind: 'vector', from: [0, 0], d: [1.2, 1.2], tone: 'velocity', label: 'v_0', offset: [0.1, 0.25] },
  ]) },
  pointCharges: { name: '点電荷の電気力線と等電位線（双極子）', make: () => {
    const ch = [{ at: [-1, 0], q: 1 }, { at: [1, 0], q: -1 }];
    return fig('fig-dipole', [-3, 3, -2, 2], [
      { kind: 'equipotential', charges: ch, levels: [-1.5, -0.6, -0.25, 0, 0.25, 0.6, 1.5] },
      { kind: 'fieldlines', charges: ch, density: 12 },
      { kind: 'charge', at: [-1, 0], q: 1, label: '+q' },
      { kind: 'charge', at: [1, 0], q: -1, label: '-q' },
    ]);
  } },
  likeCharges: { name: '同符号の 2 電荷の電気力線', make: () => {
    const ch = [{ at: [-1, 0], q: 1 }, { at: [1, 0], q: 1 }];
    return fig('fig-like', [-3, 3, -2, 2], [
      { kind: 'fieldlines', charges: ch, density: 10 },
      { kind: 'charge', at: [-1, 0], q: 1 }, { kind: 'charge', at: [1, 0], q: 1 },
    ]);
  } },
  rcCircuit: { name: 'RC 直列回路（電池・スイッチ）', make: () => fig('fig-rc', [-0.8, 6.8, -0.6, 4.6], [
    { kind: 'element', el: 'battery', from: [0, 0.4], to: [0, 3.4], label: 'V' },
    { kind: 'line', from: [0, 3.4], to: [0, 3.6] }, { kind: 'line', from: [0, 0.4], to: [0, 0.2] },
    { kind: 'element', el: 'switch', from: [0, 3.6], to: [2.6, 3.6], label: 'S' },
    { kind: 'element', el: 'resistor', from: [2.6, 3.6], to: [6, 3.6], label: 'R' },
    { kind: 'element', el: 'capacitor', from: [6, 3.6], to: [6, 0.2], label: 'C' },
    { kind: 'line', from: [6, 0.2], to: [0, 0.2] },
  ]) },
  rlcCircuit: { name: 'RLC 直列回路（交流電源）', make: () => fig('fig-rlc', [-2.4, 9.4, -0.6, 4.7], [
    { kind: 'element', el: 'acsource', from: [0, 0.2], to: [0, 3.6], label: 'V_0\\sin\\omega t' },
    { kind: 'element', el: 'resistor', from: [0, 3.6], to: [2.8, 3.6], label: 'R' },
    { kind: 'element', el: 'inductor', from: [2.8, 3.6], to: [5.6, 3.6], label: 'L' },
    { kind: 'line', from: [5.6, 3.6], to: [8, 3.6] },
    { kind: 'element', el: 'capacitor', from: [8, 3.6], to: [8, 0.2], label: 'C' },
    { kind: 'line', from: [8, 0.2], to: [0, 0.2] },
  ]) },
  carnot: { name: 'カルノー・サイクル（P-V 図）', make: () => {
    // nR = 1、T_H = 500、T_C = 300、γ = 1.4、V_A = 1、V_B = 3（C・D は断熱の式 TV^{γ−1} = 一定 で計算した値）
    const g = 1.4, TH = 500, TC = 300, k = (TH / TC) ** (1 / (g - 1)), r = (v) => +v.toPrecision(10);
    const st = [[1, TH], [3, TH / 3], [r(3 * k), r(TC / (3 * k))], [r(k), r(TC / k)]];
    return fig('fig-carnot', [0, 14.4, -50, 600], [
      { kind: 'axes', origin: [0.3, 0], x: [12.6, 0], y: [0, 530], xLabel: 'V', yLabel: 'P' },
      { kind: 'cycle', states: st, processes: ['isothermal', 'adiabatic', 'isothermal', 'adiabatic'], gamma: g, names: ['A', 'B', 'C', 'D'] },
    ], { aspect: 0.62 });
  } },
  otto: { name: 'オットー・サイクル（P-V 図）', make: () => {
    // nR = 1、圧縮比 r = 4、γ = 1.4、T_1 = 300、T_3 = 2000（2・4 は断熱の式で計算した値）
    const g = 1.4, rr = 4, Ta = 300, Tc = 2000, Tb = Ta * rr ** (g - 1), Td = Tc / rr ** (g - 1), r = (v) => +v.toPrecision(10);
    return fig('fig-otto', [0, 5.8, -200, 2400], [
      { kind: 'axes', origin: [0.15, 0], x: [4.95, 0], y: [0, 2050], xLabel: 'V', yLabel: 'P' },
      { kind: 'cycle', states: [[rr, r(Ta / rr)], [1, r(Tb)], [1, Tc], [rr, r(Td / rr)]], processes: ['adiabatic', 'isochoric', 'adiabatic', 'isochoric'], gamma: g, names: ['1', '2', '3', '4'] },
    ], { aspect: 0.62 });
  } },
  convexLens: { name: '凸レンズの作図（実像）', make: () => fig('fig-lens', [-4, 4, -1.6, 1.6], [
    { kind: 'line', from: [-4, 0], to: [4, 0], tone: 'muted' },
    { kind: 'lens', x: 0, h: 1.4, f: 1, foci: true },
    { kind: 'vector', from: [-3, 0], to: [-3, 1], tone: 'ink', label: '物体', offset: [0, 0.25] },
    { kind: 'ray', from: [-3, 1], slope: 0, lenses: [{ x: 0, f: 1 }], until: 3.6 },
    { kind: 'ray', from: [-3, 1], through: [0, 0], lenses: [{ x: 0, f: 1 }], until: 3.6, tone: 'aux' },
    { kind: 'ray', from: [-3, 1], through: [-1, 0], lenses: [{ x: 0, f: 1 }], until: 3.6, tone: 'velocity' },
    { kind: 'vector', from: [1.5, 0], to: [1.5, -0.5], tone: 'ink', label: '像', offset: [0, -0.25] },
    { kind: 'label', at: [1, -0.22], tex: 'F' }, { kind: 'label', at: [-1, -0.22], tex: "F'" },
  ]) },
  concaveLens: { name: '凹レンズの作図（虚像）', make: () => fig('fig-concave', [-3.2, 3.2, -1.6, 1.6], [
    { kind: 'line', from: [-3.2, 0], to: [3.2, 0], tone: 'muted' },
    { kind: 'lens', x: 0, h: 1.4, f: -1, foci: true },
    { kind: 'vector', from: [-2, 0], to: [-2, 1], tone: 'ink', label: '物体', offset: [0, 0.25] },
    { kind: 'ray', from: [-2, 1], slope: 0, lenses: [{ x: 0, f: -1 }], until: 3, virtual: -1 },
    { kind: 'ray', from: [-2, 1], through: [0, 0], lenses: [{ x: 0, f: -1 }], until: 3, tone: 'aux' },
    { kind: 'vector', from: [-0.6667, 0], to: [-0.6667, 0.3333], tone: 'muted', style: 'dash', label: '虚像', offset: [-0.1, 0.25] },
  ]) },
};

const graph = (id, xAxis, yAxis, series, extra = {}) => ({ type: 'graph', id, alt: `${T}グラフの内容を文で`, caption: `${T}グラフから何を読み取るか`, xAxis, yAxis, series, ...extra });

// グラフの見本
export const GRAPHS = {
  decay: { name: '減衰振動と包絡線', make: () => graph('g-decay', { label: 't', unit: 's', min: 0, max: 10 }, { label: 'x', unit: 'm' }, [
    { name: 'x(t)', fn: 'exp(-g t) cos(w t)', params: { g: 0.3, w: 3 }, x: [0, 10] },
    { name: '包絡線 +e^(−γt)', fn: 'exp(-g t)', params: { g: 0.3 }, x: [0, 10], dash: 'dash' },
    { name: '包絡線 −e^(−γt)', fn: '-exp(-g t)', params: { g: 0.3 }, x: [0, 10], dash: 'dash', color: 1 },
  ]) },
  resonance: { name: '共鳴曲線（減衰の大きさ 3 通り）', make: () => graph('g-res', { label: 'ω/ω₀', min: 0, max: 2 }, { label: '振幅 |X|（F₀/k を 1）', min: 0 },
    [0.1, 0.2, 0.4].map(z => ({ name: `γ/ω₀ = ${z}`, fn: '1/sqrt((1-x^2)^2 + (2 z x)^2)', params: { z }, x: [0, 2] }))) },
  potential: { name: 'ポテンシャルと全エネルギー', make: () => graph('g-pot', { label: 'x', unit: 'm', min: -2, max: 2 }, { label: 'エネルギー', unit: 'J', min: -0.5, max: 2 }, [
    { name: 'U(x) = x⁴/2 − x²', fn: 'x^4/2 - x^2', x: [-2, 2] },
    { name: '全エネルギー E', fn: '0*x + E', params: { E: 0.3 }, x: [-2, 2], dash: 'dash' },
  ]) },
  compare: { name: 'パラメータを変えた比較（3 通り）', make: () => graph('g-cmp', { label: 't', unit: 's', min: 0, max: 5 }, { label: 'y' },
    [0.5, 1, 2].map(k => ({ name: `k = ${k}`, fn: '1 - exp(-k t)', params: { k }, x: [0, 5] }))) },
  isotherms: { name: '理想気体の等温線（P-V）', make: () => graph('g-iso', { label: 'V', unit: 'L', min: 0.5, max: 4 }, { label: 'P', unit: 'atm', min: 0, max: 6 },
    [200, 300, 400].map(T => ({ name: `T = ${T} K`, fn: 'n R T / x', params: { n: 0.1, R: 0.08206, T }, x: [0.5, 4] }))) },
};

// 解説の中で重ならない id（base, base-2, base-3, …）
export function uniqueId(ex, base) {
  const used = new Set((ex.blocks || []).map(b => b.id));
  if (!used.has(base)) return base;
  for (let k = 2; ; k++) if (!used.has(`${base}-${k}`)) return `${base}-${k}`;
}
// ブロックを index の後ろに入れる（index = −1 なら先頭、省略なら最後）。新しい ex を返す
export function insertBlock(ex, block, index = (ex.blocks || []).length - 1) {
  const b = { ...block, id: uniqueId(ex, block.id) };
  const blocks = (ex.blocks || []).slice();
  blocks.splice(index + 1, 0, b);
  return { ex: { ...ex, blocks }, id: b.id };
}
export function moveBlock(ex, index, delta) {
  const blocks = ex.blocks.slice(), j = index + delta;
  if (j < 0 || j >= blocks.length) return ex;
  [blocks[index], blocks[j]] = [blocks[j], blocks[index]];
  return { ...ex, blocks };
}
export function removeBlock(ex, index) {
  const blocks = ex.blocks.slice(); blocks.splice(index, 1);
  return { ...ex, blocks };
}
