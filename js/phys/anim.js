// ワークベンチの動きの再生（v0.21.2〜）：計算した数値解を、時刻どおりに補間して動かして見せる
//   飾りの動きではない。描くのは数値解（R.sol）そのもので、解き直さない。再生は押したときだけ（自動では始めない）
//   計算の部分（補間・縮尺・図の決め方）は DOM を使わず、テストで確かめる（tests/phys_anim.test.mjs）
export const FILE_VERSION = '0.21.2';

// 図の種類。モデルの ID で決める（自作の式は、点が直線の上を動く図にする。ばねや振り子だと決めつけない）
export const SCENE = { sho: 'spring', damped: 'spring', driven: 'spring', pendulum: 'pendulum', 'drag-linear': 'projectile', 'drag-quadratic': 'projectile', kepler: 'orbit', coupled: 'coupled' };
export const sceneOf = (M) => SCENE[M && M.id] || 'line';
export const SCENE_NOTE = {
  spring: '横の位置は変位 x を、いちばん大きい変位が枠に収まるように拡大・縮小して描いています（ばねの長さは目安）。',
  pendulum: '振れ角 θ をそのまま使って描いています（糸の長さは枠に合わせた大きさ。点線は真下）。',
  projectile: '位置 (x, y) を縦横同じ縮尺で描いています。線は通った跡です。',
  orbit: '位置 (x, y) を縦横同じ縮尺で描いています。中心の点が太陽の位置、線は通った跡です（天体の大きさは目安）。',
  coupled: '2 つの質点の変位 x₁・x₂ を、いちばん大きい変位が枠に収まるように拡大・縮小して描いています（つり合いの位置は等間隔）。',
  line: '自分で書いた式なので、位置 x を直線の上の点として描いています（いちばん大きい値が枠に収まる縮尺）。',
};

// 時刻 t の状態を、前後の点から線形補間する（t は数値解の範囲に丸める）
export function sampleAt(sol, t) {
  const T = sol.t, Y = sol.y, n = T.length;
  if (!n) return null;
  if (t <= T[0]) return Y[0].slice();
  if (t >= T[n - 1]) return Y[n - 1].slice();
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; }
  const w = (t - T[lo]) / (T[hi] - T[lo] || 1);
  return Y[lo].map((v, i) => v + w * (Y[hi][i] - v));
}

// 図の縮尺：数値解の全体から一度だけ決める（再生中に縮尺が変わらないように）
export function layout(kind, sol) {
  const Y = sol.y, mx = (i) => Math.max(1e-300, ...Y.map(y => Math.abs(y[i])));
  if (kind === 'spring' || kind === 'line') return { xmax: mx(0) };
  if (kind === 'coupled') return { xmax: Math.max(mx(0), mx(1)) };
  if (kind === 'pendulum') return {};
  // 平面の軌道：範囲（原点も含める）
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const y of Y) { x0 = Math.min(x0, y[0]); x1 = Math.max(x1, y[0]); y0 = Math.min(y0, y[1]); y1 = Math.max(y1, y[1]); }
  if (kind === 'orbit' || kind === 'projectile') { x0 = Math.min(x0, 0); x1 = Math.max(x1, 0); y0 = Math.min(y0, 0); y1 = Math.max(y1, 0); }
  const pad = 0.06 * Math.max(x1 - x0, y1 - y0, 1e-9);
  return { x0: x0 - pad, x1: x1 + pad, y0: y0 - pad, y1: y1 + pad };
}

// 縦横同じ縮尺で、範囲を幅 w・高さ h の枠に収める写像
export function fitEqual(b, w, h, m = 14) {
  const s = Math.min((w - 2 * m) / (b.x1 - b.x0), (h - 2 * m) / (b.y1 - b.y0));
  const ox = (w - s * (b.x1 - b.x0)) / 2, oy = (h - s * (b.y1 - b.y0)) / 2;
  return { s, px: (x) => ox + s * (x - b.x0), py: (y) => h - (oy + s * (y - b.y0)) };
}

// 再生の長さ（通しで何秒か）と、実時間との比
export const DURATIONS = [5, 10, 20, 40];
export function speedText(tEnd, dur, units) {
  const r = tEnd / dur;
  if (units === 'astronomical') return `1 秒で ${+r.toPrecision(2)} 年分`;
  if (units === 'dimensionless') return `1 秒で時刻 ${+r.toPrecision(2)} だけ進む`;
  return Math.abs(r - 1) < 0.005 ? '実時間と同じ速さ' : r > 1 ? `実時間の ${+r.toPrecision(2)} 倍の速さ` : `実時間の ${+(1 / r).toPrecision(2)} 分の 1 の速さ`;
}

// 描画（canvas 2D）。col：{ ink, muted, line, accent, accent2 }
export function drawScene(c, w, h, kind, L, y, trail, col, M) {
  c.clearRect(0, 0, w, h);
  c.lineWidth = 2; c.strokeStyle = col.ink; c.fillStyle = col.ink; c.setLineDash([]);
  const mid = h / 2;
  const spring = (xa, xb, yy, coils = 10, amp = 7) => {
    c.beginPath(); c.moveTo(xa, yy);
    const seg = (xb - xa) / (coils * 2 + 2);
    c.lineTo(xa + seg, yy);
    for (let i = 0; i < coils * 2; i++) c.lineTo(xa + seg * (i + 1.5), yy + (i % 2 ? amp : -amp));
    c.lineTo(xb - seg, yy); c.lineTo(xb, yy); c.stroke();
  };
  const wall = (x) => { c.strokeStyle = col.muted; c.beginPath(); c.moveTo(x, mid - 30); c.lineTo(x, mid + 30); c.stroke(); c.strokeStyle = col.ink; };
  const block = (x, color, s = 30) => { c.fillStyle = color; c.fillRect(x - s / 2, mid - s / 2, s, s); };
  const eqMark = (x) => { c.save(); c.strokeStyle = col.muted; c.setLineDash([3, 3]); c.lineWidth = 1; c.beginPath(); c.moveTo(x, mid - 34); c.lineTo(x, mid + 34); c.stroke(); c.restore(); };
  if (kind === 'spring') {
    const x0 = 20, xe = w * 0.55, A = Math.min(w * 0.35, w - xe - 30) / L.xmax, xb = xe + A * y[0];
    wall(x0); eqMark(xe); spring(x0, xb - 15, mid); block(xb, col.accent);
  } else if (kind === 'line') {
    const xe = w / 2, A = (w / 2 - 24) / L.xmax, xb = xe + A * y[0];
    c.strokeStyle = col.muted; c.beginPath(); c.moveTo(12, mid); c.lineTo(w - 12, mid); c.stroke(); eqMark(xe);
    c.fillStyle = col.accent; c.beginPath(); c.arc(xb, mid, 9, 0, 2 * Math.PI); c.fill();
  } else if (kind === 'coupled') {
    const x0 = 14, x3 = w - 14, e1 = x0 + (x3 - x0) / 3, e2 = x0 + 2 * (x3 - x0) / 3, A = ((x3 - x0) / 6 - 20) / L.xmax;
    const b1 = e1 + A * y[0], b2 = e2 + A * y[1];
    wall(x0); wall(x3); eqMark(e1); eqMark(e2);
    spring(x0, b1 - 13, mid, 6); spring(b1 + 13, b2 - 13, mid, 6); spring(b2 + 13, x3, mid, 6);
    block(b1, col.accent, 26); block(b2, col.accent2, 26);
  } else if (kind === 'pendulum') {
    const r = Math.min(w, h) / 2 - 16, px = w / 2, py = h / 2;
    const bx = px + r * Math.sin(y[0]), by = py + r * Math.cos(y[0]);
    c.strokeStyle = col.muted; c.beginPath(); c.moveTo(px - 30, py); c.lineTo(px + 30, py); c.stroke();
    c.save(); c.setLineDash([3, 3]); c.lineWidth = 1; c.beginPath(); c.moveTo(px, py); c.lineTo(px, py + r); c.stroke(); c.restore();
    c.strokeStyle = col.ink; c.beginPath(); c.moveTo(px, py); c.lineTo(bx, by); c.stroke();
    c.fillStyle = col.accent; c.beginPath(); c.arc(bx, by, 11, 0, 2 * Math.PI); c.fill();
  } else {
    const F = fitEqual(L, w, h);
    if (kind === 'projectile') { c.strokeStyle = col.muted; c.beginPath(); c.moveTo(0, F.py(0)); c.lineTo(w, F.py(0)); c.stroke(); }
    if (kind === 'orbit') {
      c.fillStyle = col.accent2; c.beginPath(); c.arc(F.px(0), F.py(0), Math.max(4, (M && M.rc ? M.rc : 0) * F.s), 0, 2 * Math.PI); c.fill();
    }
    if (trail.length > 1) {
      c.strokeStyle = col.line; c.lineWidth = 1.5; c.beginPath(); c.moveTo(F.px(trail[0][0]), F.py(trail[0][1]));
      for (const q of trail) c.lineTo(F.px(q[0]), F.py(q[1]));
      c.stroke();
    }
    c.fillStyle = col.accent; c.beginPath(); c.arc(F.px(y[0]), F.py(y[1]), 7, 0, 2 * Math.PI); c.fill();
  }
}

// 通った跡：時刻 t までの数値解の点（平面の軌道だけ）
export function trailUntil(sol, t) {
  const out = [];
  for (let i = 0; i < sol.t.length && sol.t[i] <= t; i++) out.push(sol.y[i]);
  const last = sampleAt(sol, t);
  if (last) out.push(last);
  return out;
}

// 再生の部品：canvas・再生／一時停止・時刻のスライダー・再生の長さ。destroy() で止める
export class Player {
  constructor(host, { esc = (s) => s } = {}) {
    this.host = host; this.esc = esc; this.raf = 0; this.t = 0; this.dur = 10; this.playing = false;
    host.innerHTML = `<h3>動きの再生</h3>
      <canvas class="lab-anim-cv" role="img" aria-label="数値解の動き"></canvas>
      <div class="lab-anim-ctl">
        <button type="button" class="btn lab-anim-play" aria-pressed="false">再生</button>
        <input type="range" class="lab-anim-t" min="0" max="1000" step="1" value="0" aria-label="再生の時刻">
        <span class="lab-anim-now" aria-live="off"></span>
      </div>
      <label class="lab-field"><span>通しの長さ</span><select class="lab-anim-dur">${DURATIONS.map(d => `<option value="${d}" ${d === 10 ? 'selected' : ''}>${d} 秒</option>`).join('')}</select></label>
      <p class="muted small lab-anim-note"></p>`;
    this.cv = host.querySelector('canvas'); this.c = this.cv.getContext('2d');
    this.btn = host.querySelector('.lab-anim-play'); this.sl = host.querySelector('.lab-anim-t');
    this.btn.addEventListener('click', () => (this.playing ? this.pause() : this.play()));
    this.sl.addEventListener('input', () => { this.pause(); this.t = this.tEnd * (+this.sl.value / 1000); this.draw(); });
    host.querySelector('.lab-anim-dur').addEventListener('change', (e) => { this.dur = +e.target.value; this.noteText(); });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
  }
  set(M, R, params) {
    this.pause();
    this.M = M; this.sol = R.sol; this.kind = sceneOf(M);
    this.tEnd = this.sol.t[this.sol.t.length - 1];
    this.L = layout(this.kind, this.sol);
    this.rc = M.id === 'kepler' && params ? params.R_c : 0;
    this.stopLabel = R.event ? R.event.label : '';
    this.t = 0; this.noteText(); this.resize();
  }
  noteText() {
    if (!this.M) return;
    const unit = this.M.units === 'astronomical' ? 'yr' : this.M.units === 'dimensionless' ? '' : 's';
    this.host.querySelector('.lab-anim-note').textContent = `計算した数値解を時刻どおりに補間して動かしています（解き直していません）。${speedText(this.tEnd, this.dur, this.M.units)}。${SCENE_NOTE[this.kind]}${this.stopLabel ? `${this.stopLabel}時刻（t = ${+this.tEnd.toPrecision(4)}${unit ? ' ' + unit : ''}）で止まります。` : ''}`;
  }
  resize() {
    const cs = getComputedStyle(this.host), inner = this.host.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const w = Math.max(200, Math.floor(inner)), h = Math.round(Math.min(320, Math.max(180, w * 0.5))), dpr = window.devicePixelRatio || 1;
    this.w = w; this.h = h;
    this.cv.width = w * dpr; this.cv.height = h * dpr; this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }
  colors() {
    const cs = getComputedStyle(document.documentElement), v = (n, fb) => (cs.getPropertyValue(n) || '').trim() || fb;
    return { ink: v('--ink', '#222'), muted: v('--ink-3', '#888'), line: v('--ink-2', '#666'), accent: '#2f6fdf', accent2: '#d9463b' };
  }
  draw() {
    if (!this.sol || !this.w) return;
    const y = sampleAt(this.sol, this.t);
    const tr = this.kind === 'orbit' || this.kind === 'projectile' ? trailUntil(this.sol, this.t) : [];
    drawScene(this.c, this.w, this.h, this.kind, this.L, y, tr, this.colors(), { rc: this.rc });
    this.sl.value = String(Math.round(1000 * this.t / (this.tEnd || 1)));
    const unit = this.M.units === 'astronomical' ? 'yr' : this.M.units === 'dimensionless' ? '' : 's';
    this.host.querySelector('.lab-anim-now').textContent = `t = ${this.t.toFixed(this.tEnd >= 100 ? 0 : this.tEnd >= 10 ? 1 : 2)}${unit ? ' ' + unit : ''}`;
    this.cv.setAttribute('aria-label', `数値解の動き（t = ${this.t.toFixed(2)}${unit ? ' ' + unit : ''}）`);
  }
  play() {
    if (!this.sol) return;
    if (this.t >= this.tEnd) this.t = 0;
    this.playing = true; this.btn.textContent = '一時停止'; this.btn.setAttribute('aria-pressed', 'true');
    let last = performance.now();
    const step = (now) => {
      if (!this.playing) return;
      this.t = Math.min(this.tEnd, this.t + (now - last) / 1000 * this.tEnd / this.dur); last = now;
      this.draw();
      if (this.t >= this.tEnd) { this.pause(); return; }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  pause() {
    this.playing = false; cancelAnimationFrame(this.raf); this.raf = 0;
    if (this.btn) { this.btn.textContent = this.t >= this.tEnd && this.t > 0 ? 'はじめから再生' : '再生'; this.btn.setAttribute('aria-pressed', 'false'); }
  }
  destroy() { this.pause(); this.ro.disconnect(); }
}
