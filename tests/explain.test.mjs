// 構造化解説（v0.15）の単体テスト：スキーマと不正なデータの検出・新旧の共存・描画（DOM なし）・グラフの数値・図の配置・
// ワークベンチへの引き継ぎ・解説の数学そのもの（独立の計算で確かめる）
//   期待値は、解説の式を写すのではなく、運動方程式に数値微分で代入する・テストの中の別の積分で投射体を飛ばす、などで独立に導く。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateExplanation, validateSchema, KNOWN_BLOCKS } from '../js/explain/validate.js';
import { layoutFigure } from '../js/explain/figure.js';
import { explanationHTML, graphData, simURL } from '../js/explain/render.js';
import { checkAll, loadContext } from '../tools/check_explanations.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const load = (id) => JSON.parse(readFileSync(join(ROOT, 'content/explanations', id + '.json'), 'utf8'));
const ctx = loadContext();
const blk = (ex, id) => ex.blocks.find(b => b.id === id);
const ser = (ex, gid, i) => graphData(blk(ex, gid))[i];

// ================================================================ スキーマ・意味の検査
const { files, report, nTex } = checkAll(ctx);
ok(files.length === 9 && report.length === 0, `構造化解説 ${files.length} 件（パイロット 4・v0.17 の 5）がスキーマ・意味・数式（${nTex} 個）の検査を通る ${report.map(r => r.file + r.path + r.msg).join(' / ')}`);
ok(ctx.schema.$id === 'spinoza.explanation/1' && ctx.schema.properties.schema.const === 'spinoza.explanation/1', 'スキーマの版');
const blockTypes = ctx.schema.properties.blocks.items.oneOf.map(b => b.properties.type.const);
ok(blockTypes.length === 16 && blockTypes.every(t => KNOWN_BLOCKS.has(t)) && KNOWN_BLOCKS.size === 16, 'スキーマの 16 種のブロックと、表示の側の既知のブロックが一致');
const usedTypes = new Set(files.flatMap(f => load(f.replace('.json', '')).blocks.map(b => b.type)));
ok(blockTypes.every(t => usedTypes.has(t) || t === 'reference' || t === 'table') && usedTypes.has('reference') && usedTypes.has('table'), `パイロットで 16 種すべてのブロックを使う（${[...usedTypes].length} 種）`);

// 不正なデータの検出（1 か所ずつ壊す）
const base = load('PM-03-001');
const broken = (f) => { const x = JSON.parse(JSON.stringify(base)); f(x); return validateExplanation(x, ctx.schema, { ...ctx, fileName: 'PM-03-001.json' }); };
const has = (errs, re) => errs.some(e => re.test(e.msg));
ok(has(broken(x => { delete x.review; }), /「review」がありません/), '必須の項目が無い');
ok(has(broken(x => { x.blocks.push({ type: 'hologram', id: 'h1' }); }), /未対応のブロック「hologram」/), '未対応のブロックを検出');
ok(has(broken(x => { x.blocks[1].id = 'Bad_ID'; }), /形が違います/), 'ID の形');
ok(has(broken(x => { x.blocks[2].id = x.blocks[1].id; }), /重複/), 'ID の重複');
ok(has(broken(x => { x.review.status = 'human-checked'; }), /人の確認の記録（human）が無い/), '人の確認の記録なしに human-checked にできない');
ok(has(broken(x => { x.review.human = { by: 'x', at: '2026-12-18' }; }), /ai-draft のまま|「ai-draft」のまま/), '人の確認の記録があるのに ai-draft は誤り');
ok(has(broken(x => { blk(x, 'g-x').series[0].fn = 'exp(-2t) cos(q t)'; }), /値の決まっていない文字/), 'グラフの式の未定義の文字');
ok(has(broken(x => { blk(x, 'g-x').series[0] = { name: 'a', data: { x: [0, 1, 2], y: [0, 1] } }; }), /個数が違います/), 'グラフの数値の個数の不一致');
ok(has(broken(x => { blk(x, 'g-x').series[0].data = { x: [0, 1], y: [0, 1] }; }), /複数の形に当てはまります/), 'グラフの系列は式か数値のどちらか一方');
ok(has(broken(x => { blk(x, 'g-x').xAxis.extra = 1; }), /知らない項目/), '知らない項目');
ok(has(broken(x => { blk(x, 'sim').model = 'warp-drive'; }), /モデル「warp-drive」がありません/), 'シミュレーションの未知のモデル');
ok(has(broken(x => { blk(x, 'sim').params.zz = 1; }), /パラメータ「zz」/) && has(broken(x => { blk(x, 'sim').init.y0 = 1; }), /初期条件「y0」/), 'シミュレーションの未知のパラメータ・初期条件');
ok(has(broken(x => { x.problemId = 'ZZ-99-999'; }), /問題 ZZ-99-999 がありません/), '存在しない問題 ID');
ok(has(broken(x => { x.blocks.push({ type: 'diagram', id: 'dx', ref: 'no-such', alt: 'x' }); }), /物理図「no-such」がありません/), '存在しない物理図');
ok(has(broken(x => { x.blocks.push({ type: 'diagram', id: 'dy', alt: 'x', figure: { view: [0, 1, 0, 1], items: [{ kind: 'vector', from: [0, 0] }] } }); }), /終点 to か成分 d/), '終点の無いベクトル');
ok(has(broken(x => { x.blocks.push({ type: 'diagram', id: 'dz', alt: 'x', figure: { view: [0, 1, 0, 1], items: [{ kind: 'sparkle', at: [0, 0] }] } }); }), /未対応の図の要素/), '未対応の図の要素');
ok(has(broken(x => { x.blocks.push({ type: 'graph', id: 'gq', alt: 'x', xAxis: { label: 'a' }, yAxis: { label: 'b' }, series: [{ name: 'n', fn: '1/x', x: [0, 0] }] }); }), /範囲は/), 'グラフの範囲の逆転');
ok(has(broken(x => { x.blocks[0].type = 'section'; delete x.blocks[0].title; }), /「title」がありません/), 'ブロックの必須の項目');
ok(validateExplanation(base, ctx.schema, { ...ctx, fileName: 'WRONG.json' }).some(e => /ファイル名/.test(e.msg)), 'ファイル名と問題 ID の不一致');
ok(validateSchema({}, ctx.schema).length >= 5, '空のデータは多くの誤り');

// ================================================================ 新旧の共存・問題データへの非干渉
{
  // v0.16〜：問題ごとに分けた形（data/x/index.json ＋ data/x/<問題ID>.json）
  const built = JSON.parse(readFileSync(join(ROOT, 'data/x/index.json'), 'utf8'));
  ok(Object.keys(built.items).sort().join() === files.map(f => f.replace('.json', '')).sort().join() && built.schema === 'spinoza.explanation/1' && built.layout === 'per-problem', 'ビルドの data/x/index.json に全件の一覧（問題本文には混ぜない）');
  ok(!existsSync(join(ROOT, 'data/explanations.json')), 'v0.15 の 1 ファイルの形（data/explanations.json）は出力しない');
  ok(readdirSync(join(ROOT, 'data/x')).filter(f => f !== 'index.json').sort().join() === files.slice().sort().join(), 'data/x には一覧にある解説のファイルだけがある');
  for (const [id, h] of Object.entries(built.items)) {
    const text = readFileSync(join(ROOT, 'data/x', id + '.json'), 'utf8');
    ok(createHash('sha1').update(text).digest('hex').slice(0, 10) === h, `${id}：一覧のハッシュがファイルの中身と合う`);
    ok(JSON.stringify(JSON.parse(text)) === JSON.stringify(load(id)), `${id}：出力が content/explanations の中身と同じ`);
  }
  const idx = JSON.parse(readFileSync(join(ROOT, 'data/index.json'), 'utf8'));
  const probs = readdirSync(join(ROOT, 'content/problems')).flatMap(f => JSON.parse(readFileSync(join(ROOT, 'content/problems', f), 'utf8')));
  for (const id of Object.keys(built.items)) {
    const p = probs.find(q => q.id === id);
    ok(p && p.solutions && p.solutions[0].tex.length > 50 && !('explanation' in p) && p.provenance.rights === 'own' && p.quality.checks.human === false,
      `${id}：旧形式の解説が残り、問題データに解説を書き込まず、権利（own）・人の確認（false）は変わらない`);
    ok(idx.problems.some(e => e.id === id), `${id}：問題の一覧にある`);
  }
  ok(probs.filter(p => 'explanation' in p).length === 0, '問題データのどれにも構造化解説を混ぜていない');
}

// ================================================================ 描画（DOM なし）
for (const f of files) {
  const ex = load(f.replace('.json', ''));
  const html = explanationHTML(ex);
  ok(ex.blocks.every(b => html.includes(`id="ex-${ex.problemId}-${b.id}"`) || (b.type === 'graph' && html.includes(`data-graph="${b.id}"`))), `${ex.problemId}：全ブロックを描く（${ex.blocks.length} 個）`);
  const rv = ex.review;
  ok(rv.status === 'human-checked'
     ? html.includes(`人が確認済み（${rv.human.by}・${rv.human.at}）`) && !/AI 作成・人による確認待ち/.test(html)
     : /AI 作成・人による確認待ち/.test(html) && rv.status === 'ai-draft' && rv.human === null, `${ex.problemId}：確認の状態（${rv.status}）のとおりに表示`);
}
// 人が確認済みの解説には、確認の記録（content/explanation_review_log.jsonl の check）が必ずある（記録なしに確認済みにしない。v0.17.3）
{
  const logPath = join(ROOT, 'content/explanation_review_log.jsonl');
  const log = existsSync(logPath) ? readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  const checked = files.map(f => load(f.replace('.json', ''))).filter(ex => ex.review.status === 'human-checked');
  for (const ex of checked) {
    const last = log.filter(r => r.pid === ex.problemId && /^(check|revoke|revoke-by-edit)$/.test(r.action)).at(-1);
    ok(last && last.action === 'check' && last.by === ex.review.human.by && last.at.slice(0, 10) <= new Date().toISOString().slice(0, 10), `${ex.problemId}：人の確認（${ex.review.human.by}・${ex.review.human.at}）に対応する確認の記録がある`);
  }
  ok(log.filter(r => r.action === 'check').every(r => typeof r.by === 'string' && r.by.trim() && !/^(ai|claude|gpt)\b/i.test(r.by)), '確認の記録の名前はすべて人の名前（AI の名前で確認していない）');
}
{
  const x = JSON.parse(JSON.stringify(base));
  x.blocks.splice(1, 0, { type: 'hologram', id: 'h1' }, { type: 'paragraph', id: 'evil', text: '<script>alert(1)</script> $x<y$' });
  const html = explanationHTML(x);
  ok(/この版では表示できない要素（hologram）/.test(html) && html.includes('id="ex-PM-03-001-s1"'), '未対応のブロックは小さく知らせ、ほかは表示する');
  ok(!html.includes('<script>') && html.includes('&lt;script&gt;') && html.includes('$x&lt;y$'), '本文の HTML はエスケープする（数式の $ は残す）');
}

// ================================================================ グラフ：描く数値と、独立に導いた値の整合
{
  // PM-03-001：描く x(t) が運動方程式 ẍ + 4ẋ + 13x = 0 と初期条件を満たす（グラフの点の上で数値微分して代入。差分の打ち切り誤差は h² 程度なので 2×10⁻² まで許す：式が違えば残差は 1 の桁になる）
  const ex = load('PM-03-001');
  const resid = (s, c) => { let w = 0; const h = s.x[1] - s.x[0]; for (let i = 1; i < s.x.length - 1; i += 7) { const d1 = (s.y[i + 1] - s.y[i - 1]) / (2 * h), d2 = (s.y[i + 1] - 2 * s.y[i] + s.y[i - 1]) / (h * h); w = Math.max(w, Math.abs(d2 + c * d1 + 13 * s.y[i])); } return w; };
  const x = ser(ex, 'g-x', 0), cU = ser(ex, 'g-cmp', 0), cC = ser(ex, 'g-cmp', 1), cO = ser(ex, 'g-cmp', 2);
  ok(resid(x, 4) < 2e-2 && near(x.y[0], 1, 1e-12) && Math.abs((x.y[1] - x.y[0]) / (x.x[1] - x.x[0])) < 13 * (x.x[1] - x.x[0]), `PM-03-001：x(t) が方程式（残差 ${resid(x, 4).toExponential(1)}）と x(0)=1・ẋ(0)≈0 を満たす`);
  ok(resid(cC, 2 * Math.sqrt(13)) < 2e-2 && resid(cO, 12) < 2e-2 && near(cC.y[0], 1, 1e-12) && near(cO.y[0], 1, 1e-12), 'PM-03-001：臨界（c = 2√13）と過減衰（c = 12）の曲線もそれぞれの方程式と初期条件を満たす');
  ok(cC.y.every(v => v >= -1e-12) && cO.y.every(v => v >= -1e-12) && cU.y.some(v => v < -0.05), 'PM-03-001：臨界・過減衰は 0 を横切らず、不足減衰は横切る');
  const env = ser(ex, 'g-x', 1);
  ok(x.y.every((v, i) => Math.abs(v) <= env.y[Math.round(i * (env.y.length - 1) / (x.y.length - 1))] + 1e-2), 'PM-03-001：x(t) は包絡線の内側');
}
{
  // PM-03-002：共鳴曲線の最大の位置と値が、手で導いた ω_r = √(1−2γ²)、|X|max = 1/(2γ√(1−γ²)) と一致。表の数値も
  const ex = load('PM-03-002'), tb = blk(ex, 't-res');
  [0.1, 0.2, 0.4].forEach((g, i) => {
    const s = ser(ex, 'g-res', i);
    let k = 0; s.y.forEach((v, j) => { if (v > s.y[k]) k = j; });
    const wr = Math.sqrt(1 - 2 * g * g), Xm = 1 / (2 * g * Math.sqrt(1 - g * g));
    ok(Math.abs(s.x[k] - wr) <= 0.0026 && near(s.y[k], Xm, 2e-4), `PM-03-002 γ=${g}：グラフの山 (${s.x[k].toFixed(4)}, ${s.y[k].toFixed(4)}) ≈ (${wr.toFixed(4)}, ${Xm.toFixed(4)})`);
    ok(near(+tb.rows[i][1], wr, 5e-5) && near(+tb.rows[i][2], Xm, 5e-5), `PM-03-002 γ=${g}：表の数値が式と一致`);
    ok(near(s.y[0], 1, 1e-12), `PM-03-002 γ=${g}：ω → 0 で静的な変位 F/(mω₀²) = 1`);
  });
}
{
  // WV-01-010：(1) の解が ẍ + x = cos ωt と初期条件を、共鳴の解が ẍ + x = cos t を満たす。包絡線の 0 の間隔 = 2π/|1−ω|
  const ex = load('WV-01-010');
  const resid = (s, w) => { let r = 0; const h = s.x[1] - s.x[0]; for (let i = 1; i < s.x.length - 1; i += 11) { const d2 = (s.y[i + 1] - 2 * s.y[i] + s.y[i - 1]) / (h * h); r = Math.max(r, Math.abs(d2 + s.y[i] - Math.cos(w * s.x[i]))); } return r; };
  const beat = ser(ex, 'g-beat', 0), res = ser(ex, 'g-res', 0), b95 = ser(ex, 'g-cmp', 0);
  ok(resid(beat, 0.9) < 2e-3 && Math.abs(beat.y[0]) < 1e-12, `WV-01-010：(1) の解が方程式（残差 ${resid(beat, 0.9).toExponential(1)}）と x(0) = 0 を満たす`);
  ok(resid(res, 1) < 2e-3 && resid(b95, 0.95) < 2e-3, 'WV-01-010：共鳴の解・ω = 0.95 の解も方程式を満たす');
  const env = ser(ex, 'g-beat', 1), zeros = [];
  for (let i = 1; i < env.y.length - 1; i++) if (env.y[i] < 0.1 && env.y[i] <= env.y[i - 1] && env.y[i] <= env.y[i + 1]) zeros.push(env.x[i]);   // 包絡線の極小（格子の上なので 0 ちょうどではない）
  ok(zeros.length >= 2 && Math.abs(zeros[1] - zeros[0] - 2 * Math.PI / 0.1) < 0.5, `WV-01-010：包絡線の 0 の間隔 ${(zeros[1] - zeros[0]).toFixed(2)} ≈ 2π/0.1 = ${(20 * Math.PI).toFixed(2)}`);
  ok(beat.y.every((v, i) => Math.abs(v) <= 2 * Math.abs(Math.sin(0.05 * beat.x[i])) / 0.19 + 1e-9), 'WV-01-010：x(t) は包絡線の内側');
  const gap = (t0, t1) => Math.max(...b95.x.map((t, i) => (t >= t0 && t <= t1 ? Math.abs(b95.y[i] - res.y[i]) : 0)));
  const amp5 = Math.max(...res.x.map((t, i) => (t <= 5 ? Math.abs(res.y[i]) : 0)));
  ok(gap(0, 5) / amp5 < 0.08 && gap(30, 40) > 2, `WV-01-010：はじめ（t ≤ 5）は共鳴の解とほぼ重なり（差は振幅の ${(gap(0, 5) / amp5 * 100).toFixed(1)}%）、あと（t = 30〜40）で離れる（差 ${gap(30, 40).toFixed(1)}）`);
}
{
  // ME-01-003：テストの中の別の積分で投射体を飛ばし、斜面（y = x tan α）に当たる時刻と距離を求めて、解説の式・グラフと比べる
  const g = 9.8, v0 = 10, a = 25 * Math.PI / 180;
  const fly = (th) => {
    let t = 0, x = 0, y = 0, vx = v0 * Math.cos(th), vy = v0 * Math.sin(th);
    const h = 1e-5;
    for (;;) {
      const nx = x + vx * h, ny = y + vy * h - 0.5 * g * h * h, nvy = vy - g * h;
      if (t > 1e-3 && ny - nx * Math.tan(a) < 0) {
        const f0 = y - x * Math.tan(a), f1 = ny - nx * Math.tan(a), w = f0 / (f0 - f1);
        return { t: t + w * h, R: (x + w * (nx - x)) / Math.cos(a) };
      }
      t += h; x = nx; y = ny; vy = nvy;
    }
  };
  const ex = load('ME-01-003'), s = ser(ex, 'g-r', 0), s0 = ser(ex, 'g-r', 1);
  for (const deg of [40, 57.5, 75]) {
    const th = deg * Math.PI / 180, r = fly(th);
    const t1 = 2 * v0 * Math.sin(th - a) / (g * Math.cos(a)), R = 2 * v0 * v0 * Math.cos(th) * Math.sin(th - a) / (g * Math.cos(a) ** 2);
    const k = s.x.findIndex(x => Math.abs(x - deg) < 1e-9 || x > deg), Rg = s.y[k] + (s.y[k] - s.y[k - 1]) * (deg - s.x[k]) / (s.x[k] - s.x[k - 1]);
    ok(near(r.t, t1, 1e-5) && near(r.R, R, 1e-5) && near(Rg, R, 1e-4), `ME-01-003 θ=${deg}°：飛ばした結果 t=${r.t.toFixed(5)}・R=${r.R.toFixed(5)} が解説の式・グラフと一致`);
  }
  let km = 0; s.y.forEach((v, j) => { if (v > s.y[km]) km = j; });
  ok(Math.abs(s.x[km] - 57.5) < 0.2 && near(s.y[km], v0 * v0 / (g * (1 + Math.sin(a))), 1e-4) && near(fly(57.5 * Math.PI / 180).R, s.y[km], 1e-4), `ME-01-003：グラフの最大 (${s.x[km].toFixed(2)}°, ${s.y[km].toFixed(4)} m) が θ = 45° + α/2、R_max = v₀²/(g(1+sin α))、飛ばした結果と一致`);
  ok(fly(57.5 * Math.PI / 180).R > fly(55 * Math.PI / 180).R && fly(57.5 * Math.PI / 180).R > fly(60 * Math.PI / 180).R, 'ME-01-003：飛ばした結果でも 57.5° の前後より遠い');
  let k0 = 0; s0.y.forEach((v, j) => { if (v > s0.y[k0]) k0 = j; });
  ok(Math.abs(s0.x[k0] - 45) < 0.3 && near(s0.y[k0], v0 * v0 / g, 1e-4), 'ME-01-003：α = 0 の曲線は 45° で v₀²/g');
  ok(blk(ex, 'ref').text.includes('t_1\\approx1.292') && near(fly(Math.PI / 3).t, 1.2916, 1e-4) && near(fly(Math.PI / 3).R, 7.1255, 1e-4), 'ME-01-003：参考に書いた数値（t₁ ≈ 1.292 s、R ≈ 7.13 m）が飛ばした結果と一致');
}

// ================================================================ 図：座標・ラベル・ベクトルの位置関係
{
  const ex = load('ME-01-003'), fig = blk(ex, 'fig').figure, L = layoutFigure(fig);
  ok(L.warnings.length === 0 && L.labels.length >= 9 && L.labels.every(l => l.x > 0 && l.x < 100 && l.y > 0 && l.y < 100), `ME-01-003 の図：警告なし、ラベル ${L.labels.length} 個の基準点がすべて図の中`);
  const a = 25 * Math.PI / 180;
  const vg = L.vectors.find(v => v.label === 'g'), vs = L.vectors.find(v => v.label === 'g\\sin\\alpha'), vc = L.vectors.find(v => v.label === 'g\\cos\\alpha');
  const d = (v) => [v.to[0] - v.from[0], v.to[1] - v.from[1]];
  ok(near(d(vs)[0] + d(vc)[0], d(vg)[0], 1e-3) && near(d(vs)[1] + d(vc)[1], d(vg)[1], 1e-3), '重力の 2 つの成分の和が重力のベクトル');
  ok(Math.abs(d(vs)[0] * Math.sin(a) - d(vs)[1] * Math.cos(a)) < 1e-3 && Math.abs(d(vc)[0] * Math.cos(a) + d(vc)[1] * Math.sin(a)) < 1e-3, '成分の向き：g sin α は斜面に平行、g cos α は斜面に垂直');
  ok(near(Math.hypot(...d(vs)), 2 * Math.sin(a), 1e-3) && near(Math.hypot(...d(vc)), 2 * Math.cos(a), 1e-3), '成分の大きさ：|g| sin α、|g| cos α');
  const v0 = L.vectors.find(v => v.label === 'v_0');
  ok(near(Math.atan2(d(v0)[1], d(v0)[0]) * 180 / Math.PI, 60, 1e-3), '初速度のベクトルの向きは θ = 60°');
  const curve = L.curves[0], end = curve[curve.length - 1], ball = fig.items.find(it => it.kind === 'circle' && it.tone === 'accent').at;
  ok(Math.abs(end[1] - end[0] * Math.tan(a)) < 1e-3 && near(end[0], ball[0], 1e-3) && near(end[1], ball[1], 1e-3), '軌道の終点が斜面の上にあり、着地点の印と一致');
  const top = fig.items.find(it => it.kind === 'circle' && it.tone === 'ink').at;
  ok(near(Math.max(...curve.map(p => p[1])), top[1], 1e-3) && near(vg.from[1], top[1], 1e-9), '力を描いた小球は軌道の最高点にある');
  const ax = fig.items.find(it => it.kind === 'axes');
  ok(Math.abs(ax.x[0] * ax.y[0] + ax.x[1] * ax.y[1]) < 1e-3 && Math.abs(ax.x[1] / ax.x[0] - Math.tan(a)) < 1e-3, 's 軸は斜面に沿い、n 軸と直交');
  const sx = L.W / (fig.view[1] - fig.view[0]), sy = L.H / (fig.view[3] - fig.view[2]);
  ok(Math.abs(sx - sy) < 1e-6 * sx, '図は縦横同じ縮尺（角度が正しく見える）');
  // 図の要素の SVG：未対応の要素は飛ばして警告
  const L2 = layoutFigure({ view: [0, 1, 0, 1], items: [{ kind: 'sparkle', at: [0, 0] }, { kind: 'label', at: [2, 2], tex: 'X' }] });
  ok(L2.warnings.some(w => /未対応の図の要素/.test(w)) && L2.warnings.some(w => /図の外/.test(w)), '図：未対応の要素と、図の外のラベルを警告');
}

// ================================================================ ワークベンチへの引き継ぎ
for (const f of files) {
  const ex = load(f.replace('.json', ''));
  for (const b of ex.blocks.filter(b => b.type === 'simulation')) {
    const u = simURL(b, ex.problemId);
    const [id, q] = decodeURIComponent(u.replace('#lab=', '')).split('?');
    const sp = new URLSearchParams(q);
    ok(id === b.model && sp.get('from') === ex.problemId && Object.entries(b.params).every(([k, v]) => +sp.get(k) === v) && Object.entries(b.init).every(([k, v]) => +sp.get(k) === v) && +sp.get('t') === b.tEnd,
      `${ex.problemId}：シミュレーションの URL が条件と戻り先を引き継ぐ（${u.slice(0, 60)}…）`);
  }
}
{
  // 引き継いだ条件で、ワークベンチの理論値が解説の答えと一致する
  const { modelById, defaults } = await import('../js/phys/models.js');
  const m = modelById.damped, p = { ...defaults(m), m: 1, k: 13, b: 4 };
  const th = m.theory(p, [1, 0]);
  ok(near(th.find(r => r.name.startsWith('減衰の速さ')).value, 2, 1e-12) && near(th.find(r => r.name.startsWith('減衰振動の角振動数')).value, 3, 1e-12), 'PM-03-001 の条件でワークベンチの理論値 γ = 2・ω_d = 3（解説の答え）');
  const d = modelById.driven, pd = { ...defaults(d), m: 1, k: 1, b: 0.4, F_0: 1, 'Ω': 0.959 };
  ok(near(d.theory(pd, [0, 0]).find(r => r.name.startsWith('定常振幅')).value, 2.5516, 2e-4) && near(d.theory(pd, [0, 0]).find(r => r.name.startsWith('振幅が最大')).value, Math.sqrt(1 - 0.08), 1e-12), 'PM-03-002 の条件でワークベンチの定常振幅 ≈ 2.55・共振の角振動数 = √(1−2γ²)（解説の答え）');
}

console.log(`explain.test: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
