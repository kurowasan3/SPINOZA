// 模式図：構造化データ（座標・ベクトル・物体・線・ラベル）から SVG を描く（spinoza.explanation/1 の diagram.figure）
//   座標は物理の座標（y 上向き）。view = [xmin, xmax, ymin, ymax]。
//   layoutFigure() は DOM を使わない（テストで座標・ラベルの位置関係を確かめる）。figureHTML() が SVG と KaTeX のラベルの層を作る。
//   色は CSS 変数（ライト／ダーク）。線の意味は色だけでなく線種（実線・破線・点線）でも区別する。
import { parse, compile } from '../parser.js';
import { fieldLines, potentialAt, contourSegments, joinSegments, cycleLegs, legPoints, traceRay } from './physfig.js';

export const FILE_VERSION = '0.16.0';
const W = 1000;   // SVG の viewBox の幅（高さは view の縦横比から）
const DASH = { solid: '', dash: '14 9', dot: '3 7' };
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function layoutFigure(fig) {
  const [x0, x1, y0, y1] = fig.view;
  // 縦横の縮尺は同じ（丸めない）。aspect（高さ ÷ 幅）を指定したときだけ縦横の縮尺が違ってよい（P-V 図など、軸の単位が違う図）
  const H = fig.aspect ? W * fig.aspect : W * (y1 - y0) / (x1 - x0);
  const X = (x) => (x - x0) / (x1 - x0) * W, Y = (y) => (y1 - y) / (y1 - y0) * H;
  const P = (p) => [X(p[0]), Y(p[1])];
  const sx = W / (x1 - x0), sy = H / (y1 - y0);   // 物理の長さ 1 が何画素か（aspect が無ければ sx = sy）
  const out = { W, H, svg: [], labels: [], vectors: [], warnings: [], lines: [], contours: [], legs: [], rays: [] };
  const f2 = (v) => +v.toFixed(2);
  const ptsPx = (arr) => arr.map(p => p.map(f2).join(',')).join(' ');
  const cls = (it, base) => `fg ${base} tone-${it.tone || 'ink'}`;
  const dash = (it) => it.style && DASH[it.style] ? ` stroke-dasharray="${DASH[it.style]}"` : '';
  const pts = (arr) => arr.map(p => P(p).map(v => +v.toFixed(2)).join(',')).join(' ');
  const label = (at, tex, anchor = 'c', offset = [0, 0], src = '') => {
    const [lx, ly] = [X(at[0]) + offset[0] * sx, Y(at[1]) - offset[1] * sy];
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
      case 'charge': {
        const c = P(it.at), r = (it.r || (x1 - x0) * 0.03) * sx, t = { ...it, tone: it.tone || (it.q > 0 ? 'pos' : 'neg') };
        const g = r * 0.55;
        const glyph = `M ${f2(c[0] - g)} ${f2(c[1])} H ${f2(c[0] + g)}${it.q > 0 ? ` M ${f2(c[0])} ${f2(c[1] - g)} V ${f2(c[1] + g)}` : ''}`;
        // ghost：実在しない電荷（鏡像電荷など）。塗らずに破線の円と、色の付いた符号で描く
        out.svg.push(it.ghost
          ? `<circle class="${cls({ ...t, style: 'dash' }, 'stroke thin')}" cx="${f2(c[0])}" cy="${f2(c[1])}" r="${f2(r)}" stroke-dasharray="${DASH.dash}"/><path class="${cls(t, 'stroke thin')}" d="${glyph}"/>`
          : `<circle class="${cls(t, 'fill')}" cx="${f2(c[0])}" cy="${f2(c[1])}" r="${f2(r)}"/><path class="fg glyph" d="${glyph}"/>`);
        if (it.label) label(it.at, it.label, 'c', it.offset || [0, -(it.r || (x1 - x0) * 0.03) * 2.2], 'charge');
        break;
      }
      case 'fieldlines': {
        const t = { ...it, tone: it.tone || 'accent' };
        const lines = fieldLines(it.charges, { bounds: fig.view, density: it.density || 8 });
        // region：力線を描く範囲（物理の座標 [xmin, xmax, ymin, ymax]）。場はすべての電荷から計算し、描くのはこの中だけ
        //   （導体の外だけに場があるときなど。導体の中の部分は描かない）
        const rg = it.region, inR = (q) => !rg || (q[0] >= rg[0] - 1e-9 && q[0] <= rg[1] + 1e-9 && q[1] >= rg[2] - 1e-9 && q[1] <= rg[3] + 1e-9);
        for (const L of lines) {
          const pieces = [];
          let cur = [];
          for (const q of L.points) { if (inR(q)) cur.push(q); else if (cur.length) { pieces.push(cur); cur = []; } }
          if (cur.length) pieces.push(cur);
          L.visible = pieces;
          const main = pieces.reduce((a, b) => (b.length > a.length ? b : a), []);
          for (const pc of pieces) if (pc.length > 1) out.svg.push(`<polyline class="${cls(t, 'stroke thin')}" points="${ptsPx(pc.map(P))}"${dash(t)}/>`);
          const px = main.map(P);
          // 向きの矢印：図の中に見えている部分（いちばん長いひと続き）の、長さの真ん中
          const inside = px.filter(q => q[0] >= 0 && q[0] <= W && q[1] >= 0 && q[1] <= H);
          if (it.arrows !== false && inside.length > 4) {
            let tot = 0; const cum = [0];
            for (let k = 1; k < inside.length; k++) { tot += Math.hypot(inside[k][0] - inside[k - 1][0], inside[k][1] - inside[k - 1][1]); cum.push(tot); }
            const k = Math.max(1, cum.findIndex(v => v >= tot * 0.5));
            const a = inside[k - 1], b = inside[k];
            const [ua, ub] = L.dir > 0 ? [a, b] : [b, a];
            if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.01) out.svg.push(arrowHead(ua, ub, t, 13));
          }
        }
        out.lines.push(...lines);
        break;
      }
      case 'equipotential': {
        const t = { ...it, tone: it.tone || 'aux', style: it.style || 'dash' };
        const rMask = (x1 - x0) * 0.02;
        const rg = it.region;
        const skip = (x, y) => it.charges.some(c => Math.hypot(x - c.at[0], y - c.at[1]) < rMask) || (rg && (x < rg[0] || x > rg[1] || y < rg[2] || y > rg[3]));
        for (const lv of it.levels) {
          const segs = contourSegments((x, y) => potentialAt(it.charges, [x, y]), fig.view, lv, { nx: it.grid || 160, skip });
          if (!segs.length) { out.warnings.push(`等電位線 V=${lv} が図の中にありません`); continue; }
          // 線分をつないだ折れ線で描く（破線の模様が線分ごとに最初からにならないように。v0.17.2）
          const span = Math.max(x1 - x0, y1 - y0), paths = joinSegments(segs, span * 1e-9);
          out.svg.push(`<path class="${cls(t, 'stroke thin')}" d="${paths.map(pl => pl.map((q, k) => { const Q = P(q); return `${k ? 'L' : 'M'}${f2(Q[0])} ${f2(Q[1])}`; }).join('')).join('')}"${dash(t)} stroke-linejoin="round"/>`);
          out.contours.push({ level: lv, segs, paths });
        }
        break;
      }
      case 'element': {
        const a = P(it.from), b = P(it.to), Lp = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(Lp > 0)) { out.warnings.push('回路の素子の両端が同じ点です'); break; }
        const u = [(b[0] - a[0]) / Lp, (b[1] - a[1]) / Lp], n = [u[1], -u[0]];   // n は画面での左（物理の座標で from→to の左）
        const S = Math.min(it.size ? it.size * sx : Math.min(Lp * 0.5, W * 0.13), Lp), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const at = (s, h = 0) => [m[0] + u[0] * s + n[0] * h, m[1] + u[1] * s + n[1] * h];
        const seg = (p, q) => `M ${f2(p[0])} ${f2(p[1])} L ${f2(q[0])} ${f2(q[1])} `;
        let d = '', extra = '';
        const lead = (s0, s1) => seg(a, at(-s0)) + seg(at(s1), b);
        switch (it.el) {
          case 'resistor':
            if (it.shape === 'zigzag') {
              d = lead(S / 2, S / 2) + `M ${at(-S / 2).map(f2).join(' ')} `;
              for (let k = 1; k <= 6; k++) d += `L ${at(-S / 2 + S * (k - 0.5) / 6, (k % 2 ? 1 : -1) * S * 0.16).map(f2).join(' ')} `;
              d += `L ${at(S / 2).map(f2).join(' ')}`;
            } else d = lead(S / 2, S / 2) + `M ${at(-S / 2, S * 0.15).map(f2).join(' ')} L ${at(S / 2, S * 0.15).map(f2).join(' ')} L ${at(S / 2, -S * 0.15).map(f2).join(' ')} L ${at(-S / 2, -S * 0.15).map(f2).join(' ')} Z`;
            break;
          case 'capacitor': {
            const g = S * 0.12;
            d = lead(g, g) + seg(at(-g, S * 0.4), at(-g, -S * 0.4)) + seg(at(g, S * 0.4), at(g, -S * 0.4));
            break;
          }
          case 'battery': {   // to の側が正極（長い板）
            const g = S * 0.1;
            d = lead(g, g) + seg(at(g, S * 0.42), at(g, -S * 0.42));
            extra = `<path class="${cls(it, 'stroke thick')}" d="${seg(at(-g, S * 0.2), at(-g, -S * 0.2))}"/>`;
            break;
          }
          case 'inductor': {
            const k = 4, r = S / (2 * k);
            d = lead(S / 2, S / 2) + `M ${at(-S / 2).map(f2).join(' ')} `;
            for (let j = 1; j <= k; j++) d += `A ${f2(r)} ${f2(r)} 0 0 ${u[0] >= 0 ? 1 : 0} ${at(-S / 2 + 2 * r * j).map(f2).join(' ')} `;
            break;
          }
          case 'acsource': {
            const r = S * 0.32, c = at(0);
            d = lead(r, r);
            let w = '';
            for (let k = 0; k <= 24; k++) { const s = -r * 0.6 + 1.2 * r * k / 24; const q = at(s, -Math.sin(2 * Math.PI * k / 24) * r * 0.3); w += `${k ? 'L' : 'M'} ${q.map(f2).join(' ')} `; }
            extra = `<circle class="${cls(it, 'stroke')}" cx="${f2(c[0])}" cy="${f2(c[1])}" r="${f2(r)}"/><path class="${cls(it, 'stroke thin')}" d="${w}"/>`;
            break;
          }
          case 'switch': {
            const p0 = at(-S / 2), ang = Math.PI / 6, q = [p0[0] + S * (u[0] * Math.cos(ang) + n[0] * Math.sin(ang)), p0[1] + S * (u[1] * Math.cos(ang) + n[1] * Math.sin(ang))];
            d = lead(S / 2, S / 2) + (it.closed ? seg(p0, at(S / 2)) : seg(p0, q));
            extra = [p0, at(S / 2)].map(c => `<circle class="${cls(it, 'stroke')}" cx="${f2(c[0])}" cy="${f2(c[1])}" r="${f2(S * 0.05)}"/>`).join('');
            break;
          }
          default: out.warnings.push(`未対応の回路の素子「${it.el}」`); d = seg(a, b);
        }
        out.svg.push(`<path class="${cls(it, 'stroke')}" d="${d}"${dash(it)}/>` + extra);
        if (it.label) {
          const mp = [(it.from[0] + it.to[0]) / 2, (it.from[1] + it.to[1]) / 2], up = [(it.to[0] - it.from[0]), (it.to[1] - it.from[1])], ul = Math.hypot(up[0], up[1]);
          const ext = { resistor: 0.17, capacitor: 0.4, battery: 0.42, inductor: 0.14, acsource: 0.32, switch: 0.5 }[it.el] || 0.3;
          const h = (ext * S + 26) / sx;   // 素子の左（物理の座標）に、記号の幅＋26px 離して置く
          label([mp[0] - up[1] / ul * h, mp[1] + up[0] / ul * h], it.label, 'c', it.offset || [0, 0], 'element');
        }
        break;
      }
      case 'cycle': {
        const g = it.gamma || 5 / 3, t = { ...it, tone: it.tone || 'accent' };
        const legs = cycleLegs(it);
        for (const L of legs) {
          const pp = legPoints(L, g), px = pp.map(P);
          out.svg.push(`<polyline class="${cls(t, 'stroke')}" points="${ptsPx(px)}"${dash(t)}/>`);
          if (it.arrows !== false) {   // 過程の向き：曲線の長さの真ん中
            let tot = 0; const cum = [0];
            for (let k = 1; k < px.length; k++) { tot += Math.hypot(px[k][0] - px[k - 1][0], px[k][1] - px[k - 1][1]); cum.push(tot); }
            const k = Math.max(1, cum.findIndex(v => v >= tot * 0.55));
            const A = px[k - 1], B = px[k];
            const dd = Math.hypot(B[0] - A[0], B[1] - A[1]);
            const back = [B[0] - (B[0] - A[0]) / dd * 10, B[1] - (B[1] - A[1]) / dd * 10];
            if (dd > 0) out.svg.push(arrowHead(back, B, t, 18));
          }
          out.legs.push({ ...L, points: pp });
        }
        const cxp = it.states.reduce((s, q) => s + X(q[0]), 0) / it.states.length, cyp = it.states.reduce((s, q) => s + Y(q[1]), 0) / it.states.length;
        it.states.forEach((q, i) => {
          const c = P(q);
          out.svg.push(`<circle class="${cls(t, 'fill')}" cx="${f2(c[0])}" cy="${f2(c[1])}" r="7"/>`);
          if (it.names && it.names[i]) {   // 重心から外向きに 34px 離す
            const dx = c[0] - cxp, dy = c[1] - cyp, dn = Math.hypot(dx, dy) || 1;
            const lp = [c[0] + dx / dn * 34, c[1] + dy / dn * 34];
            out.labels.push({ x: lp[0] / W * 100, y: lp[1] / H * 100, px: lp, tex: it.names[i], anchor: 'c', src: 'cycle' });
          }
        });
        break;
      }
      case 'lens': {
        const y0 = it.axis || 0, t = { ...it, tone: it.tone || 'ink' };
        const top = P([it.x, y0 + it.h]), bot = P([it.x, y0 - it.h]);
        // 凸レンズは外向き、凹レンズは内向きの矢じり（教科書の略記）
        const tip = (p, q) => it.f > 0 ? arrowHead(q, p, t, 16) : arrowHead([p[0], p[1] - Math.sign(q[1] - p[1]) * 14], p, t, 16);
        out.svg.push(`<line class="${cls(t, 'stroke thick')}" x1="${f2(top[0])}" y1="${f2(top[1])}" x2="${f2(bot[0])}" y2="${f2(bot[1])}"/>` + tip(top, bot) + tip(bot, top));
        if (it.foci) for (const s of [-1, 1]) { const c = P([it.x + s * Math.abs(it.f), y0]); out.svg.push(`<circle class="${cls(t, 'fill')}" cx="${f2(c[0])}" cy="${f2(c[1])}" r="6"/>`); }
        break;
      }
      case 'ray': {
        const t = { ...it, tone: it.tone || 'accent' };
        const R = traceRay({ from: it.from, slope: it.slope, through: it.through, lenses: it.lenses || [], axis: it.axis || 0, until: it.until });
        const px = R.points.map(P);
        out.svg.push(`<polyline class="${cls(t, 'stroke')}" points="${ptsPx(px)}"${dash(t)}/>`);
        for (let k = 1; k < px.length; k++) {   // 各区間の真ん中に向きの矢じり
          const A = px[k - 1], B = px[k], M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], dd = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (dd > 40) out.svg.push(arrowHead([M[0] - (B[0] - A[0]) / dd, M[1] - (B[1] - A[1]) / dd], M, t, 14));
        }
        if (it.virtual != null) {   // 虚像：最後の区間を x = virtual まで逆にのばす（点線）
          const last = R.points[R.points.length - 2], q = [it.virtual, last[1] + R.slope * (it.virtual - last[0])];
          const A = P(last), B = P(q);
          out.svg.push(`<line class="${cls({ ...t, style: 'dot' }, 'stroke thin')}" x1="${f2(A[0])}" y1="${f2(A[1])}" x2="${f2(B[0])}" y2="${f2(B[1])}" stroke-dasharray="${DASH.dot}"/>`);
        }
        out.rays.push(R);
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
