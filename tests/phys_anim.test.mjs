// ワークベンチの動きの再生（js/phys/anim.js）：補間・縮尺・図の種類・速さの表示と、全モデルの数値解で描画が崩れないこと
import { sampleAt, layout, fitEqual, speedText, sceneOf, drawScene, trailUntil, SCENE_NOTE, DURATIONS } from '../js/phys/anim.js';
import { MODELS, modelById, defaults, customModel } from '../js/phys/models.js';
import { runModel, STATUS } from '../js/phys/workbench.js';

let n = 0, bad = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.log('✗ ' + msg); } };

// 補間
const sol = { t: [0, 1, 3], y: [[0, 10], [2, 20], [6, 0]] };
ok(JSON.stringify(sampleAt(sol, 0.5)) === '[1,15]', '前後の点の線形補間');
ok(JSON.stringify(sampleAt(sol, 2)) === '[4,10]', '間隔が違う区間の補間');
ok(JSON.stringify(sampleAt(sol, -1)) === '[0,10]' && JSON.stringify(sampleAt(sol, 9)) === '[6,0]', '範囲の外は端に丸める');
ok(JSON.stringify(sampleAt(sol, 1)) === '[2,20]', '点の上はその値');
const s0 = sampleAt(sol, 0); s0[0] = 99; ok(sol.y[0][0] === 0, '数値解を書き換えない');
ok(sampleAt({ t: [], y: [] }, 0) === null, '空の数値解');
ok(trailUntil(sol, 2).length === 3 && trailUntil(sol, 2)[2][0] === 4, '通った跡は時刻までの点と今の位置');

// 縮尺
ok(layout('spring', { t: [0, 1], y: [[1, 0], [-3, 0]] }).xmax === 3, 'ばね：いちばん大きい変位');
ok(layout('coupled', { t: [0, 1], y: [[1, -2, 0, 0], [0.5, 0, 0, 0]] }).xmax === 2, '連成：2 つの質点の大きい方');
const ob = layout('orbit', { t: [0, 1], y: [[1, 1], [2, 3]] });
ok(ob.x0 < 0 && ob.y0 < 0 && ob.x1 > 2 && ob.y1 > 3, '軌道：原点（太陽）を含める');
const F = fitEqual({ x0: 0, x1: 2, y0: 0, y1: 1 }, 300, 300);
ok(Math.abs((F.px(1) - F.px(0)) - (F.py(0) - F.py(1))) < 1e-12, '縦横同じ縮尺');
ok(F.px(0) >= 14 && F.px(2) <= 286, '枠に収まる');

// 速さの表示
ok(speedText(10, 10, 'SI') === '実時間と同じ速さ', '実時間と同じ');
ok(speedText(60, 10, 'SI') === '実時間の 6 倍の速さ', '実時間の 6 倍');
ok(speedText(5, 20, 'SI') === '実時間の 4 分の 1 の速さ', '実時間の 4 分の 1');
ok(speedText(3, 10, 'astronomical') === '1 秒で 0.3 年分', '天文単位');
ok(DURATIONS.includes(10), '通しの長さの初期値 10 秒');

// 図の種類
ok(sceneOf(modelById.pendulum) === 'pendulum' && sceneOf(modelById.kepler) === 'orbit' && sceneOf(modelById.coupled) === 'coupled' && sceneOf(modelById['drag-linear']) === 'projectile' && sceneOf(modelById.sho) === 'spring', 'モデルごとの図');
const cm = customModel({ accel: '-k/m x', params: 'k = 1 [N/m]\nm = 1 [kg]' });
ok(sceneOf(cm) === 'line', '自作の式はばねと決めつけず直線の上の点');
ok(MODELS.every(m => SCENE_NOTE[sceneOf(m)]), 'すべての図に説明の文がある');

// 全モデルの数値解で描く（記録する偽の canvas）。座標に NaN・無限大が出ない
const fake = () => { const calls = []; const h = { get: (o, k) => (k === 'calls' ? calls : (...a) => { calls.push([k, ...a]); }), set: () => true }; return new Proxy({}, h); };
const col = { ink: '#000', muted: '#888', line: '#444', accent: '#00f', accent2: '#f00' };
for (const M of [...MODELS, cm]) {
  const p = defaults(M);
  const R = runModel(M, { params: p, init: M.init, tEnd: M.tEnd, method: 'rk4', h: M.h, rtol: 1e-6 });
  if (!(STATUS[R.status] && STATUS[R.status].ok)) { ok(false, `${M.id}：初期値で解けない（${R.status}）`); continue; }
  const kind = sceneOf(M), L = layout(kind, R.sol), tEnd = R.sol.t[R.sol.t.length - 1];
  let finite = true, drew = 0;
  for (const f of [0, 0.13, 0.5, 0.77, 1]) {
    const c = fake(), t = tEnd * f;
    drawScene(c, 360, 200, kind, L, sampleAt(R.sol, t), kind === 'orbit' || kind === 'projectile' ? trailUntil(R.sol, t) : [], col, { rc: p.R_c || 0 });
    drew += c.calls.length;
    for (const [, ...a] of c.calls) if (a.some(v => typeof v === 'number' && !Number.isFinite(v))) finite = false;
  }
  ok(finite && drew > 20, `${M.id}：描画の座標が有限（呼び出し ${drew}）`);
  // 数値解の時刻の上では、補間は数値解そのもの
  const k = Math.floor(R.sol.t.length / 2);
  ok(sampleAt(R.sol, R.sol.t[k]).every((v, i) => v === R.sol.y[k][i]), `${M.id}：数値解の時刻では数値解の値そのもの`);
}
// 振り子の図：振れ角そのもの（真下から θ）。初期値 θ = 2 rad のとき、おもりは支点から見て角度 2 rad
{
  const c = fake();
  drawScene(c, 400, 200, 'pendulum', {}, [2, 0], [], col);
  const arcs = c.calls.filter(x => x[0] === 'arc'), bob = arcs[arcs.length - 1];
  ok(Math.abs(Math.atan2(bob[1] - 200, bob[2] - 100) - 2) < 1e-12, `振り子のおもりの角度が θ ${bob}`);
}

console.log(`動きの再生：${n - bad} 件合格、${bad} 件失敗`);
process.exit(bad ? 1 : 0);
