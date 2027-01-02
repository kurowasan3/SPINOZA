// 力学の導出物理（v0.22.1〜）の数学を、数値で独立に確かめる（AI の検算で、人の確認の代わりではない）
//   平行軸の定理：乱数の質点の集まりで、定義から直接計算した値と一致
//   ケプラーの第 3 法則：2 体の運動方程式を数値積分して周期を測り、結果の式と一致。途中の式（面積速度一定・軌道の式 u(θ)・半直弦）も確かめる
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));
const D = (id) => JSON.parse(readFileSync(join(ROOT, `content/derivations/${id}.json`), 'utf8'));
let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

// ---------------------------------------------------------------- 平行軸の定理
{
  const dv = D('parallel-axis-theorem');
  ok(dv.result === 'I=I_{\\mathrm G}+Md^2' && dv.review.status === 'human-checked' && dv.review.human.physics.by === 'Mitoka' && dv.review.human.pedagogy.by === 'Mitoka', '平行軸の定理：結果の式・人が確認済み（Mitoka・2027-01-02）');
  let worst = 0, cross = 0;
  for (let trial = 0; trial < 50; trial++) {
    const n = 3 + Math.floor(rnd() * 20);
    const pts = Array.from({ length: n }, () => ({ m: 0.1 + rnd() * 5, x: rnd() * 4 - 2, y: rnd() * 4 - 2, z: rnd() * 4 - 2 }));
    const M = pts.reduce((s, p) => s + p.m, 0);
    const G = ['x', 'y', 'z'].map(k => pts.reduce((s, p) => s + p.m * p[k], 0) / M);
    const dx = rnd() * 6 - 3, dy = rnd() * 6 - 3;
    const IG = pts.reduce((s, p) => s + p.m * ((p.x - G[0]) ** 2 + (p.y - G[1]) ** 2), 0);          // 重心を通る z 軸
    const I = pts.reduce((s, p) => s + p.m * ((p.x - G[0] - dx) ** 2 + (p.y - G[1] - dy) ** 2), 0); // (G+d) を通る平行な軸
    worst = Math.max(worst, rel(I, IG + M * (dx * dx + dy * dy)));
    cross = Math.max(cross, Math.abs(pts.reduce((s, p) => s + p.m * (p.x - G[0]), 0)), Math.abs(pts.reduce((s, p) => s + p.m * (p.y - G[1]), 0)));
  }
  ok(worst < 1e-12, `乱数の剛体 50 個で I = I_G + Md² が定義からの計算と一致（相対誤差 ${worst.toExponential(1)}）`);
  ok(cross < 1e-12, '交差項 Σ mᵢρᵢ は重心を原点にすると 0（導出の第 2 段）');
  // 破綻する場合：重心を通らない 2 軸の間で I1 = I2 + M d² は誤り、I1 − I2 = M(d1² − d2²) は正しい
  const pts = [{ m: 1, x: 0, y: 0 }, { m: 3, x: 2, y: 0 }], M = 4, gx = 1.5;
  const Iat = (ax) => pts.reduce((s, p) => s + p.m * (p.x - ax) ** 2 + p.m * p.y ** 2, 0);
  const a1 = 4, a2 = 3;   // 重心から 2.5 と 1.5
  ok(Math.abs(Iat(a1) - Iat(a2) - M * ((a1 - gx) ** 2 - (a2 - gx) ** 2)) < 1e-12 && Math.abs(Iat(a1) - (Iat(a2) + M * (a1 - a2) ** 2)) > 1, '破綻する場合の記述（重心を通らない 2 軸）が正しい');
}

// ---------------------------------------------------------------- ケプラーの第 3 法則
{
  const dv = D('kepler-third-law');
  const v18 = JSON.parse(readFileSync(join(ROOT, 'content/derivations.json'), 'utf8')).items.find(x => x.id === 'kepler-third-law');
  ok(dv.v18 === true && dv.result === v18.result && dv.review.status === 'human-checked' && dv.review.human.physics.by === 'Mitoka' && dv.review.human.pedagogy.by === 'Mitoka', 'ケプラー：v0.18 の項目の書き直し・結果の式が同じ・人が確認済み（Mitoka・2027-01-02）');
  // 2 体を別々に数値積分（RK4）。G = 1、M = 3、m = 1、近点から出発
  const Gc = 1, Mb = 3, mb = 1, mu = Gc * (Mb + mb);
  const a = 1.7, e = 0.6, rp = a * (1 - e), vp = Math.sqrt(mu * (1 + e) / rp);   // 近点の相対速度（vis-viva）
  // 重心を原点・静止に
  let s = [-mb / (Mb + mb) * rp, 0, 0, -mb / (Mb + mb) * vp, Mb / (Mb + mb) * rp, 0, 0, Mb / (Mb + mb) * vp];   // xM,yM,vxM,vyM,xm,ym,vxm,vym
  const f = (y) => { const dx = y[4] - y[0], dy = y[5] - y[1], r3 = Math.hypot(dx, dy) ** 3; return [y[2], y[3], Gc * mb * dx / r3, Gc * mb * dy / r3, y[6], y[7], -Gc * Mb * dx / r3, -Gc * Mb * dy / r3]; };
  const step = (y, h) => { const k1 = f(y), k2 = f(y.map((v, i) => v + h / 2 * k1[i])), k3 = f(y.map((v, i) => v + h / 2 * k2[i])), k4 = f(y.map((v, i) => v + h * k3[i])); return y.map((v, i) => v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])); };
  const Tth = 2 * Math.PI * Math.sqrt(a ** 3 / (Gc * (Mb + mb)));
  const h = Tth / 200000; let t = 0, prevY = 0, Tnum = null, hmin = Infinity, hmax = -Infinity, pworst = 0;
  const p = a * (1 - e * e);
  for (let i = 0; i < 260000 && Tnum === null; i++) {
    const y0 = s; s = step(s, h); t += h;
    const rx = s[4] - s[0], ry = s[5] - s[1], vx = s[6] - s[2], vy = s[7] - s[3];
    const hh = rx * vy - ry * vx; hmin = Math.min(hmin, hh); hmax = Math.max(hmax, hh);
    const r = Math.hypot(rx, ry), th = Math.atan2(ry, rx);
    if (i % 997 === 0) pworst = Math.max(pworst, rel(1 / r, (mu / (hh * hh)) * (1 + e * Math.cos(th))));   // u(θ) = (G(M+m)/h²)(1 + e cos θ)
    const yPrev = y0[5] - y0[1];
    if (t > Tth / 2 && yPrev < 0 && ry >= 0) Tnum = t - h * ry / (ry - yPrev);   // 近点（y = 0 を下から上へ）に戻った時刻
    prevY = ry;
  }
  ok(Tnum !== null && rel(Tnum, Tth) < 1e-7, `2 体の数値積分で測った周期 ${Tnum} が T = 2π√(a³/G(M+m)) = ${Tth} と一致`);
  ok((hmax - hmin) / hmax < 1e-9, '面積速度（h = r²θ̇）が一定（導出の第 2 段）');
  ok(pworst < 1e-8, `軌道が u = (G(M+m)/h²)(1 + e cos θ) に乗る（導出の第 5 段、相対誤差 ${pworst.toExponential(1)}）`);
  const h0 = rp * vp;
  ok(rel(h0 * h0 / mu, p) < 1e-12, '半直弦 p = h²/G(M+m)（導出の第 6 段）');
  ok(rel(2 * Math.PI * a * Math.sqrt(a * p) / h0, Tth) < 1e-12, 'T = 2πab/h = 2π√(a³/G(M+m))（導出の第 7・8 段）');
  // M だけにすると合わない（1 体として扱う誤り）：pick の誤答の説明どおり
  ok(rel(2 * Math.PI * Math.sqrt(a ** 3 / (Gc * Mb)), Tnum) > 0.1, '重いほうを止める（M+m → M）と周期が合わない（pick の誤りの選択肢）');
}

console.log(`力学の導出の数値検算：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
