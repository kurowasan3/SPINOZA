// 計算パネルの画面（#calc。v0.21.1〜）：グラフのタブの 3 つ目。講義の計算パネルと同じ部品（js/explain/render.js の calc ブロック）を並べる
//   記号計算（運動方程式）と数値計算（定積分・行列の固有値）を分けて表示する。入力の例はこの画面の初期値で、学習内容（講義・カード）ではない
//   記録は残さない（学習記録・端末の記録のどちらにも書かない）
import { blocksHTML, mountBlocks } from '../explain/render.js';
import { appSwitch } from '../lab.js';

export const FILE_VERSION = '0.21.1';
export const PANEL_BLOCKS = [
  { type: 'calc', id: 'cp-eom', op: 'eom-from-lagrangian', input: "m*l^2*θ'^2/2 + m*g*l*cos(θ)", vars: ['θ'], text: 'ラグランジアンから、オイラー・ラグランジュ方程式で運動方程式を出します。例は単振り子。' },
  { type: 'calc', id: 'cp-int', op: 'integrate', input: 'exp(-x^2) @ -3..3', text: '定積分の値を数値で出します。例はガウス積分（−∞〜∞ なら √π ≈ 1.772454）。' },
  { type: 'calc', id: 'cp-eig', op: 'eigen', input: '2 -1; -1 2', text: '行列の固有値を数値で出します。例は、2 つの質点を 3 本の同じばねで壁と壁の間につないだ系の行列（k/m = 1）で、固有値が基準振動の ω² になります。' },
];

let cleanup = null;
export function renderCalcPanel(view, ctx) {
  if (cleanup) { cleanup(); cleanup = null; }
  view.innerHTML = `<div class="fade-in">${appSwitch('calc')}<div class="lx-page"><div class="lx-body lx-calcpage">
    <h1>計算パネル</h1>
    <p class="muted small">記号計算の結果は、数値微分と照合して一致したときだけ出します。数値計算の結果は近似で、手法と誤差の目安を添えます。この画面の計算は記録に残りません。</p>
    <h2>記号計算</h2>${blocksHTML([PANEL_BLOCKS[0]], 'cp')}
    <h2>数値計算</h2>${blocksHTML(PANEL_BLOCKS.slice(1), 'cp')}
  </div></div></div>`;
  cleanup = mountBlocks(view, PANEL_BLOCKS, ctx) || null;
}
