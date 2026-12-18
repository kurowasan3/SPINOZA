// 数値の列の折れ線グラフ（ワークベンチ用）：複数の系列・軸の名前と単位・拡大縮小・移動・元に戻す・ライト／ダーク
//   js/graph.js は「式を描く」部品なので、計算結果の列（時系列・位相空間・誤差）はこちらで描く。
export const FILE_VERSION = '0.14.0';

// 線種：true（旧）・'dash'・'dot'・'solid'
export const dashOf = (s) => s.dash === true || s.dash === 'dash' ? [6, 4] : s.dash === 'dot' ? [2, 3] : [];
function drawMarker(c, m, x, y) {
  c.beginPath();
  if (m === 'circle') c.arc(x, y, 3.6, 0, 2 * Math.PI);
  else if (m === 'square') c.rect(x - 3.4, y - 3.4, 6.8, 6.8);
  else if (m === 'triangle') { c.moveTo(x, y - 4.4); c.lineTo(x + 4, y + 3); c.lineTo(x - 4, y + 3); c.closePath(); }
  c.fill();
}
function markerSVG(m, x, y, col) {
  if (m === 'circle') return `<circle cx="${x}" cy="${y}" r="3.4" fill="${col}"/>`;
  if (m === 'square') return `<rect x="${x - 3.2}" y="${y - 3.2}" width="6.4" height="6.4" fill="${col}"/>`;
  if (m === 'triangle') return `<polygon points="${x},${y - 4} ${x + 3.8},${y + 3} ${x - 3.8},${y + 3}" fill="${col}"/>`;
  return '';
}
const css = (name, fb) => (getComputedStyle(document.documentElement).getPropertyValue(name) || '').trim() || fb;

function niceStep(span, n = 6) {
  const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / p;
  return (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * p;
}
function tickText(v, step) {
  if (Math.abs(v) < step * 1e-9) return '0';
  const a = Math.abs(v);
  if (a >= 1e5 || a < 1e-3) return v.toExponential(1).replace('e', '×10^').replace('+', '');
  const d = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  return v.toFixed(Math.min(6, d));
}

export class SeriesPlot {
  // opts：{ xlab, ylab, equal（縦横の縮尺を同じに）, height, aria }
  constructor(host, opts = {}) {
    this.host = host; this.opts = opts;
    host.classList.add('splot');
    host.innerHTML = `<canvas role="img" aria-label="${(opts.aria || 'グラフ').replace(/"/g, '')}"></canvas>
      <div class="splot-tools"><button type="button" class="splot-in" aria-label="拡大">＋</button><button type="button" class="splot-out" aria-label="縮小">−</button><button type="button" class="splot-home" aria-label="全体を表示">⤢</button></div>
      <div class="splot-legend"></div>`;
    this.canvas = host.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.series = []; this.marks = []; this.view = null; this.home = null;
    this.ptrs = new Map();
    host.querySelector('.splot-in').addEventListener('click', () => this.zoom(0.7));
    host.querySelector('.splot-out').addEventListener('click', () => this.zoom(1 / 0.7));
    host.querySelector('.splot-home').addEventListener('click', () => { this.view = { ...this.home }; this.draw(); });
    this.bind();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
  }
  destroy() { this.ro.disconnect(); }

  // series：[{ x, y, color, name, dash, width }]、marks：[{ x?, y?, label }]（縦・横の基準線）
  set(series, { marks = [], keepView = false, xlab, ylab, range = null } = {}) {
    this.series = series.filter(s => s && s.x && s.x.length);
    this.marks = marks;
    if (xlab !== undefined) this.opts.xlab = xlab;
    if (ylab !== undefined) this.opts.ylab = ylab;
    this.home = this.bounds();
    // 軸の範囲の指定（解説のグラフ）：指定された側だけ固定する
    if (range) {
      if (range.x && Number.isFinite(range.x[0])) this.home.x0 = range.x[0];
      if (range.x && Number.isFinite(range.x[1])) this.home.x1 = range.x[1];
      if (range.y && Number.isFinite(range.y[0])) this.home.y0 = range.y[0];
      if (range.y && Number.isFinite(range.y[1])) this.home.y1 = range.y[1];
    }
    if (!keepView || !this.view) this.view = { ...this.home };
    const legendLine = (s) => {
      const d = dashOf(s);
      const line = `<svg class="splot-key" width="30" height="12" aria-hidden="true"><line x1="1" y1="6" x2="29" y2="6" stroke="${s.color}" stroke-width="2.4"${d.length ? ` stroke-dasharray="${d.join(' ')}"` : ''}/>${markerSVG(s.marker, 15, 6, s.color)}</svg>`;
      return `<span>${line}${s.name}</span>`;
    };
    this.host.querySelector('.splot-legend').innerHTML = this.series.filter(s => s.name).map(legendLine).join('');
    this.resize();
  }
  bounds() {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of this.series) for (let i = 0; i < s.x.length; i++) {
      const x = s.x[i], y = s.y[i];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    for (const m of this.marks) { if (m.y != null) { y0 = Math.min(y0, m.y); y1 = Math.max(y1, m.y); } }
    if (!Number.isFinite(x0)) return { x0: 0, x1: 1, y0: -1, y1: 1 };
    if (x1 - x0 < 1e-300) { x0 -= 1; x1 += 1; }
    if (y1 - y0 < 1e-12 * Math.max(1, Math.abs(y0))) { const c = y0; y0 = c - Math.max(1e-12, Math.abs(c) * 1e-3); y1 = c + Math.max(1e-12, Math.abs(c) * 1e-3); }
    const py = (y1 - y0) * 0.06;
    return { x0, x1, y0: y0 - py, y1: y1 + py };
  }
  resize() {
    const r = this.host.getBoundingClientRect();
    const W = Math.max(1, Math.round(r.width)), H = Math.max(1, Math.round(this.opts.height || 240));
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = W * dpr; this.canvas.height = H * dpr;
    this.canvas.style.width = W + 'px'; this.canvas.style.height = H + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.W = W; this.H = H;
    this.draw();
  }
  // 描く範囲（余白の内側）
  // padTop：上に拡大縮小のボタンの場所を空ける（解説のグラフ。印のラベルがボタンに隠れないように）
  get box() { return { l: 56, r: this.W - 10, t: this.opts.padTop ?? 10, b: this.H - 34 }; }
  eff() {
    const v = this.view, b = this.box;
    if (!this.opts.equal) return v;
    // 縦横の縮尺を同じに：範囲を広げて合わせる
    const sx = (b.r - b.l) / (v.x1 - v.x0), sy = (b.b - b.t) / (v.y1 - v.y0), s = Math.min(sx, sy);
    const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2, hw = (b.r - b.l) / s / 2, hh = (b.b - b.t) / s / 2;
    return { x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh };
  }
  px(x, v = this.eff()) { const b = this.box; return b.l + (x - v.x0) / (v.x1 - v.x0) * (b.r - b.l); }
  py(y, v = this.eff()) { const b = this.box; return b.b - (y - v.y0) / (v.y1 - v.y0) * (b.b - b.t); }

  draw() {
    if (!this.W || !this.view) return;
    const c = this.ctx, b = this.box, v = this.eff();
    const C = { bg: css('--g-bg', '#fff'), grid: css('--g-grid', '#eee'), axis: css('--g-axis', '#444'), label: css('--g-label', '#777'), text: css('--text', '#222') };
    c.clearRect(0, 0, this.W, this.H);
    c.fillStyle = C.bg; c.fillRect(0, 0, this.W, this.H);
    c.font = '11px -apple-system, system-ui, sans-serif';
    const sx = niceStep(v.x1 - v.x0, Math.max(3, Math.floor((b.r - b.l) / 70))), sy = niceStep(v.y1 - v.y0, Math.max(3, Math.floor((b.b - b.t) / 40)));
    c.strokeStyle = C.grid; c.lineWidth = 1; c.fillStyle = C.label;
    c.textAlign = 'center'; c.textBaseline = 'top';
    for (let x = Math.ceil(v.x0 / sx) * sx; x <= v.x1 + sx * 1e-9; x += sx) {
      const X = Math.round(this.px(x, v)) + 0.5;
      c.beginPath(); c.moveTo(X, b.t); c.lineTo(X, b.b); c.stroke();
      c.fillText(tickText(x, sx), X, b.b + 4);
    }
    c.textAlign = 'right'; c.textBaseline = 'middle';
    for (let y = Math.ceil(v.y0 / sy) * sy; y <= v.y1 + sy * 1e-9; y += sy) {
      const Y = Math.round(this.py(y, v)) + 0.5;
      c.beginPath(); c.moveTo(b.l, Y); c.lineTo(b.r, Y); c.stroke();
      c.fillText(tickText(y, sy), b.l - 4, Y);
    }
    c.strokeStyle = C.axis; c.lineWidth = 1;
    c.strokeRect(b.l + 0.5, b.t + 0.5, b.r - b.l, b.b - b.t);
    if (v.y0 < 0 && v.y1 > 0) { const Y = Math.round(this.py(0, v)) + 0.5; c.beginPath(); c.moveTo(b.l, Y); c.lineTo(b.r, Y); c.stroke(); }
    c.fillStyle = C.text; c.textAlign = 'center'; c.textBaseline = 'bottom';
    if (this.opts.xlab) c.fillText(this.opts.xlab, (b.l + b.r) / 2, this.H - 1);
    if (this.opts.ylab) { c.save(); c.translate(11, (b.t + b.b) / 2); c.rotate(-Math.PI / 2); c.textBaseline = 'middle'; c.fillText(this.opts.ylab, 0, 0); c.restore(); }
    c.save(); c.beginPath(); c.rect(b.l, b.t, b.r - b.l, b.b - b.t); c.clip();
    for (const m of this.marks) {
      c.strokeStyle = C.label; c.setLineDash([4, 4]); c.beginPath();
      if (m.x != null) { const X = this.px(m.x, v); c.moveTo(X, b.t); c.lineTo(X, b.b); }
      if (m.y != null) { const Y = this.py(m.y, v); c.moveTo(b.l, Y); c.lineTo(b.r, Y); }
      c.stroke(); c.setLineDash([]);
      if (m.label) { c.fillStyle = C.label; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(m.label, (m.x != null ? this.px(m.x, v) : b.l) + 4, (m.y != null ? this.py(m.y, v) : b.t) + 2); }
    }
    for (const s of this.series) {
      c.strokeStyle = s.color; c.lineWidth = s.width || 1.8; c.setLineDash(dashOf(s));
      c.beginPath();
      let pen = false;
      // 画面の横 1 画素に点が何千もあるときは間引く（形は変えない：各画素で最小・最大を結ぶ）
      // x が単調に増える系列（時系列）だけ。軌道・位相空間のように x が行き来する系列では間引かない
      const n = s.x.length;
      let mono = n > 4 * this.W;
      for (let i = 1; mono && i < n; i++) if (s.x[i] < s.x[i - 1]) mono = false;
      const step = mono ? Math.floor(n / (2 * this.W)) : 1;
      for (let i = 0; i < n; i += step) {
        let x = s.x[i], y = s.y[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) { pen = false; continue; }
        if (step > 1) {   // 区間の最小・最大
          let lo = y, hi = y;
          for (let j = i + 1; j < Math.min(n, i + step); j++) { if (s.y[j] < lo) lo = s.y[j]; if (s.y[j] > hi) hi = s.y[j]; }
          const X = this.px(x, v);
          if (!pen) { c.moveTo(X, this.py(lo, v)); pen = true; } else c.lineTo(X, this.py(lo, v));
          c.lineTo(X, this.py(hi, v));
          continue;
        }
        const X = this.px(x, v), Y = this.py(y, v);
        if (!pen) { c.moveTo(X, Y); pen = true; } else c.lineTo(X, Y);
      }
      c.stroke();
      // 記号（色だけに頼らず系列を区別する）：系列を 10 等分した位置に描く
      if (s.marker && s.marker !== 'none') {
        c.setLineDash([]); c.fillStyle = s.color; c.strokeStyle = s.color;
        const N = s.x.length;
        for (let k = 0; k <= 10; k++) {
          const i = Math.min(N - 1, Math.round(k * (N - 1) / 10));
          if (!Number.isFinite(s.x[i]) || !Number.isFinite(s.y[i])) continue;
          drawMarker(c, s.marker, this.px(s.x[i], v), this.py(s.y[i], v));
        }
      }
      if (s.dot) { const i = s.x.length - 1; c.fillStyle = s.color; c.beginPath(); c.arc(this.px(s.x[i], v), this.py(s.y[i], v), 4, 0, 2 * Math.PI); c.fill(); }
    }
    c.setLineDash([]); c.restore();
  }

  zoom(f, cx, cy) {
    const v = this.view;
    const X = cx ?? (v.x0 + v.x1) / 2, Y = cy ?? (v.y0 + v.y1) / 2;
    this.view = { x0: X + (v.x0 - X) * f, x1: X + (v.x1 - X) * f, y0: Y + (v.y0 - Y) * f, y1: Y + (v.y1 - Y) * f };
    this.draw();
  }
  bind() {
    const cv = this.canvas;
    const wx = (px) => { const v = this.eff(), b = this.box; return v.x0 + (px - b.l) / (b.r - b.l) * (v.x1 - v.x0); };
    const wy = (py) => { const v = this.eff(), b = this.box; return v.y0 + (b.b - py) / (b.b - b.t) * (v.y1 - v.y0); };
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(); this.zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, wx(e.clientX - r.left), wy(e.clientY - r.top)); }, { passive: false });
    cv.addEventListener('dblclick', () => { this.view = { ...this.home }; this.draw(); });
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
    const end = (e) => { this.ptrs.delete(e.pointerId); this.pinch = null; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointermove', (e) => {
      const p = this.ptrs.get(e.pointerId);
      if (!p || !this.view) return;
      const v = this.eff(), b = this.box;
      if (this.ptrs.size === 1) {
        const dx = (e.clientX - p.x) / (b.r - b.l) * (v.x1 - v.x0), dy = (e.clientY - p.y) / (b.b - b.t) * (v.y1 - v.y0);
        this.view = { x0: this.view.x0 - dx, x1: this.view.x1 - dx, y0: this.view.y0 + dy, y1: this.view.y1 + dy };
        this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.draw();
      } else if (this.ptrs.size === 2) {
        const pts = [...this.ptrs.values()];
        const d0 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const q = [...this.ptrs.values()];
        const d1 = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y);
        if (d0 > 0 && d1 > 0) this.zoom(d0 / d1);
      }
    });
  }
}
