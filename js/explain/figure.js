// 模式図：構造化データ（座標・ベクトル・物体・線・ラベル）から SVG を描く（spinoza.explanation/1 の diagram.figure）
//   座標は物理の座標（y 上向き）。view = [xmin, xmax, ymin, ymax]。
//   layoutFigure() は DOM を使わない（テストで座標・ラベルの位置関係を確かめる）。figureHTML() が SVG と KaTeX のラベルの層を作る。
//   色は CSS 変数（ライト／ダーク）。線の意味は色だけでなく線種（実線・破線・点線）でも区別する。
import { parse, compile } from '../parser.js';

export const FILE_VERSION = '0.15.0';
const W = 1000;   // SVG の viewBox の幅（高さは view の縦横比から）
const DASH = { solid: '', dash: '14 9', dot: '3 7' };
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function layoutFigure(fig) {
  const [x0, x1, y0, y1] = fig.view;
  const H = W * (y1 - y0) / (x1 - x0);   // 丸めない（縦横の縮尺をちょうど同じに）
  const X = (x) => (x - x0) / (x1 - x0) * W, Y = (y) => (y1 - y) / (y1 - y0) * H;
  const P = (p) => [X(p[0]), Y(p[1])];
  const sx = W / (x1 - x0);   // 物理の長さ 1 が何画素か（縦横同じ縮尺）
  const out = { W, H, svg: [], labels: [], vectors: [], warnings: [] };
  const cls = (it, base) => `fg ${base} tone-${it.tone || 'ink'}`;
  const dash = (it) => it.style && DASH[it.style] ? ` stroke-dasharray="${DASH[it.style]}"` : '';
  const pts = (arr) => arr.map(p => P(p).map(v => +v.toFixed(2)).join(',')).join(' ');
  const label = (at, tex, anchor = 'c', offset = [0, 0], src = '') => {
    const [lx, ly] = [X(at[0]) + offset[0] * sx, Y(at[1]) - offset[1] * sx];
    out.labels.push({ x: lx / W * 100, y: ly / H * 100, px: [lx, ly], tex, anchor, src });
  };
  const arrowHead = (a, b, it, size = 18) => {
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), s = size, w = 0.45;
    const p1 = [b[0] - s * Math.cos(ang - w), b[1] - s * Math.sin(ang - w)], p2 = [b[0] - s * Math.cos(ang + w), b[1] - s * Math.sin(ang + w)];
    return `<polygon class="${cls(it, 'head')}" points="${[b, p1, p2].map(p => p.map(v => +v.toFixed(2)).join(',')).join(' ')}"/>`;
  };
  for (const it of fig.items) {
    switch (it.kind) {
      case 'line': {
        const [a, b] = [P(it.from), P(it.to)];
        out.svg.push(`<line class="${cls(it, 'stroke')}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"${dash(it)}/>`);
        break;
      }
      case 'polyline':
        out.svg.push(`<${it.closed ? 'polygon' : 'polyline'} class="${cls(it, it.fill ? 'fill' : 'stroke')}" points="${pts(it.points)}"${dash(it)}/>`);
        break;
      case 'circle': {
        const c = P(it.at);
        out.svg.push(`<circle class="${cls(it, it.fill === false ? 'stroke' : 'fill')}" cx="${c[0]}" cy="${c[1]}" r="${+(it.r * sx).toFixed(2)}"${dash(it)}/>`);
        break;
      }
      case 'rect': {
        const c = P(it.at), w = it.w * sx, h = it.h * sx;
        out.svg.push(`<rect class="${cls(it, it.fill === false ? 'stroke' : 'fill')}" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" transform="translate(${c[0]} ${c[1]}) rotate(${-(it.angle || 0)})"${dash(it)}/>`);
        break;
      }
      case 'vector': {
        const to = it.to || [it.from[0] + it.d[0], it.from[1] + it.d[1]];
        const a = P(it.from), b = P(to);
        out.vectors.push({ from: it.from, to, px: [a, b], label: it.label || '' });
        out.svg.push(`<line class="${cls(it, 'stroke vec')}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"${dash(it)}/>` + arrowHead(a, b, it));
        if (it.label) {
          const at = it.labelAt === 'mid' ? [(it.from[0] + to[0]) / 2, (it.from[1] + to[1]) / 2] : to;
          label(at, it.label, 'c', it.offset || [0, 0], 'vector');
        }
        break;
      }
      case 'axes': {
        const o = P(it.origin), ex = P([it.origin[0] + it.x[0], it.origin[1] + it.x[1]]), ey = P([it.origin[0] + it.y[0], it.origin[1] + it.y[1]]);
        const ax = { ...it, tone: it.tone || 'muted' };
        out.svg.push(`<line class="${cls(ax, 'stroke axis')}" x1="${o[0]}" y1="${o[1]}" x2="${ex[0]}" y2="${ex[1]}"${dash(ax)}/>` + arrowHead(o, ex, ax, 14));
        out.svg.push(`<line class="${cls(ax, 'stroke axis')}" x1="${o[0]}" y1="${o[1]}" x2="${ey[0]}" y2="${ey[1]}"${dash(ax)}/>` + arrowHead(o, ey, ax, 14));
        if (it.xLabel) label([it.origin[0] + it.x[0] * 1.08, it.origin[1] + it.x[1] * 1.08], it.xLabel, 'c', [0, 0], 'axis');
        if (it.yLabel) label([it.origin[0] + it.y[0] * 1.08, it.origin[1] + it.y[1] * 1.08], it.yLabel, 'c', [0, 0], 'axis');
        break;
      }
      case 'angle': {
        const r = it.r, a0 = it.from * Math.PI / 180, a1 = it.to * Math.PI / 180;
        const p0 = P([it.at[0] + r * Math.cos(a0), it.at[1] + r * Math.sin(a0)]), p1 = P([it.at[0] + r * Math.cos(a1), it.at[1] + r * Math.sin(a1)]);
        const large = Math.abs(it.to - it.from) > 180 ? 1 : 0, sweep = it.to > it.from ? 0 : 1;
        out.svg.push(`<path class="${cls(it, 'stroke thin')}" d="M ${p0[0]} ${p0[1]} A ${r * sx} ${r * sx} 0 ${large} ${sweep} ${p1[0]} ${p1[1]}"${dash(it)}/>`);
        if (it.label) { const am = (a0 + a1) / 2, rr = r * 1.45; label([it.at[0] + rr * Math.cos(am), it.at[1] + rr * Math.sin(am)], it.label, 'c', it.offset || [0, 0], 'angle'); }
        break;
      }
      case 'spring': {
        const n = it.coils || 8, wdt = (it.width || 0.15);
        const [ax, ay] = it.from, [bx, by] = it.to, L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L;
        const arr = [it.from, [ax + ux * L * 0.1, ay + uy * L * 0.1]];
        for (let k = 0; k < 2 * n; k++) {
          const s = 0.1 + 0.8 * (k + 0.5) / (2 * n), sgn = k % 2 ? -1 : 1;
          arr.push([ax + ux * L * s - uy * wdt * sgn, ay + uy * L * s + ux * wdt * sgn]);
        }
        arr.push([ax + ux * L * 0.9, ay + uy * L * 0.9], it.to);
        out.svg.push(`<polyline class="${cls(it, 'stroke')}" points="${pts(arr)}"${dash(it)}/>`);
        break;
      }
      case 'ground': {
        const a = P(it.from), b = P(it.to), L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
        let hatch = '';
        for (let s = 0; s <= L; s += 22) { const p = [a[0] + ux * s, a[1] + uy * s]; hatch += `M ${p[0].toFixed(1)} ${p[1].toFixed(1)} l ${(-uy * 14 - ux * 10).toFixed(1)} ${(ux * 14 - uy * 10).toFixed(1)} `; }
        out.svg.push(`<line class="${cls(it, 'stroke')}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><path class="${cls({ ...it, tone: 'muted' }, 'stroke thin')}" d="${hatch}"/>`);
        break;
      }
      case 'curve': {
        const n = it.n || 200, arr = [];
        const [t0, t1] = it.x || [x0, x1];
        const f = it.param ? null : compile(parse(it.fn)), fx = it.param ? compile(parse(it.fx)) : null, fy = it.param ? compile(parse(it.fy)) : null;
        for (let k = 0; k <= n; k++) {
          const u = t0 + (t1 - t0) * k / n, sc = { ...(it.params || {}), x: u, t: u };
          const p = it.param ? [fx(sc), fy(sc)] : [u, f(sc)];
          if (Number.isFinite(p[0]) && Number.isFinite(p[1])) arr.push(p);
        }
        if (arr.length >= 2) out.svg.push(`<polyline class="${cls(it, 'stroke')}" points="${pts(arr)}"${dash(it)}/>`);
        else out.warnings.push('曲線の点が足りません');
        out.curves = (out.curves || []).concat([arr]);
        break;
      }
      case 'label':
        label(it.at, it.tex, it.anchor || 'c', [0, 0], 'label');
        break;
      default:
        out.warnings.push(`未対応の図の要素「${it.kind}」を飛ばしました`);
    }
  }
  // ラベルの基準点が図の外に出ていないか（KaTeX の大きさは描くまで分からないので、ここでは基準点だけ。大きさは e2e で確かめる）
  for (const l of out.labels) if (l.x < 0 || l.x > 100 || l.y < 0 || l.y > 100) out.warnings.push(`ラベル「${l.tex}」が図の外にあります`);
  return out;
}

// SVG とラベルの層。ラベルは KaTeX で描く（ctx.tex(el, src)）
export function figureHTML(fig, { alt, caption, idAttr = '' } = {}) {
  const L = layoutFigure(fig);
  const ratio = (L.H / L.W * 100).toFixed(3);
  const labels = L.labels.map(l => `<span class="exfig-label a-${l.anchor}" style="left:${l.x.toFixed(2)}%;top:${l.y.toFixed(2)}%" data-tex="${escAttr(l.tex)}"></span>`).join('');
  return `<figure class="exfig"${idAttr}>
    <div class="exfig-box" role="img" aria-label="${escAttr(alt || '')}" style="padding-top:${ratio}%">
      <svg viewBox="0 0 ${L.W} ${L.H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">${L.svg.join('')}</svg>
      <div class="exfig-labels" aria-hidden="true">${labels}</div>
    </div>
    ${caption ? `<figcaption>${caption}</figcaption>` : ''}
  </figure>`;
}
