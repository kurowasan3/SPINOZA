// 導出物理（v0.20.4〜 試作）の単体テスト：検査器・「導出できた」の判定（自動採点と自己評価を分ける）・
// euler-lagrange-equation の数学を数値で独立に確かめる（AI の検算で、人の確認の代わりではない）
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLearn, learnContext, validateDerivation } from '../tools/check_learn.mjs';
import { derivationVerdict } from '../js/learn/derivation.js';
import { gradeQuiz } from '../js/explain/render.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const dv = JSON.parse(readFileSync(join(ROOT, 'content/derivations/euler-lagrange-equation.json'), 'utf8'));

// ---------------------------------------------------------------- 検査器
const { report, derivations } = checkLearn();
const nDer = (await import('node:fs')).readdirSync(join(ROOT, 'content/derivations')).filter(f => f.endsWith('.json')).length;
ok(report.length === 0 && derivations === nDer, `導出 ${derivations} 項目と講義・カードが検査を通る ${report.map(r => r.file + r.path + r.msg).join(' / ')}`);
ok(dv.review.status === 'human-checked' && dv.review.human.physics.by === 'Mitoka' && dv.review.human.pedagogy.by === 'Mitoka' && /確認済み・問題なし/.test(dv.review.human.physics.note), '試作の導出は人が確認済み（2027-01-02、Mitoka の回答を記録）。AI の判定で確認済みにしていない');
ok(dv.stages.derive.length === 0 && /人の確認が済むまで/.test(dv.stages.newProblem), '「導く」問題は正規のデータに入れていない（v0.18 の決まり）。理由を書いている');
const ctx = learnContext();
const broken = (f) => { const x = JSON.parse(JSON.stringify(dv)); f(x); return validateDerivation(x, ctx, 'euler-lagrange-equation.json'); };
const has = (errs, re) => errs.some(e => re.test(e.msg));
ok(has(broken(x => { x.forbidden = []; }), /1 個以上必要/), '「使ってはいけないもの」が空');
ok(has(broken(x => { x.checkpoints.forEach(c => { c.required = false; }); }), /必須のチェックポイントが 1 つも無い/), '必須のチェックポイントが無い');
ok(has(broken(x => { x.checkpoints[1].id = x.checkpoints[0].id; }), /重複/), 'チェックポイントの ID の重複');
ok(has(broken(x => { x.solution = [{ type: 'paragraph', id: 'p', text: 'x' }]; }), /derivation ブロック/), '完全な導出が無い');
ok(has(broken(x => { x.id = 'kepler-third-law'; }), /v0\.18 の導出体系.*"v18": true/), 'v0.18 の導出体系と同じ ID は「書き直し」の印が無ければ誤り');
ok(has(broken(x => { x.v18 = true; }), /v0\.18 の導出体系に「euler-lagrange-equation」がありません/), 'v0.18 に無い ID に「書き直し」の印は付けられない');
ok(has(broken(x => { x.rel = {}; }), /境界の条件 1/), '境界の条件 1：対象の出てくるカード・講義が無い');
ok(has(broken(x => { x.allowed = []; }), /1 個以上必要|境界の条件 2/), '境界の条件 2：使ってよいものが空');
{
  // v0.18 の項目との一致（結果の式・段の公開中の問題）
  const { v18Mismatch } = await import('../tools/check_learn.mjs');
  const old = { result: 'T^2\\propto a^3', stages: { derive: ['AM-01-006', 'NEW-1'], apply: ['AM-01-007'], extend: [], limits: [] } };
  const pids = new Set(['AM-01-006', 'AM-01-007']);
  const same = { result: old.result, stages: { derive: ['AM-01-006'], apply: ['AM-01-007'], extend: [], limits: [] } };
  ok(v18Mismatch(same, old, pids).length === 0, 'v0.18 と同じ式・公開中の問題だけの段なら一致（new/ の問題は数えない）');
  ok(v18Mismatch({ ...same, result: 'T^2=a^3' }, old, pids).some(e => e.path === '$.result'), '結果の式が違えば誤り');
  ok(v18Mismatch({ ...same, stages: { ...same.stages, apply: [] } }, old, pids).some(e => e.path === '$.stages.apply'), '段の問題が違えば誤り');
}
ok(has(broken(x => { x.stages.apply = ['AM-99-999']; }), /問題「AM-99-999」/), '無い問題');
ok(has(broken(x => { x.stages.newProblem = undefined; delete x.stages.newProblem; }), /理由（newProblem）/), '「導く」問題が無く理由も無い');
ok(has(broken(x => { x.startCards = ['no-card']; }), /カード「no-card」/), '無い出発点のカード');
ok(has(broken(x => { x.review.status = 'physics-checked'; }), /物理・数学の確認の記録だけ/), '人の記録なしに physics-checked にできない');
ok(has(broken(x => { x.key.choices = ['a', 'a', 'b']; }), /同じ選択肢/), '問いのブロックの意味の検査');

// ---------------------------------------------------------------- 「導出できた」の判定
const all = new Set(dv.checkpoints.map(c => c.id)), req = new Set(dv.checkpoints.filter(c => c.required).map(c => c.id));
ok(derivationVerdict(dv, { pick: true, key: true, checked: req }).done === true, '方針と要所の式が正しく、必須をすべてつけたら「導出できた」');
ok(derivationVerdict(dv, { pick: true, key: true, checked: new Set([...req].slice(1)) }).done === false, '必須が 1 つ欠けたら「導出できた」にしない');
ok(derivationVerdict(dv, { pick: true, key: false, checked: all }).done === false, '要所の式が誤りなら、自己評価が満点でも「導出できた」にしない');
ok(derivationVerdict(dv, { pick: null, key: true, checked: all }).done === false, '方針が未回答なら「導出できた」にしない');
const v = derivationVerdict(dv, { pick: true, key: false, checked: req });
ok(v.auto === false && v.selfOk === true && v.nAuto === 1 && v.nSelf === v.nReq, '自動採点と自己評価を別々に数える');
ok(gradeQuiz(dv.pick, 0).ok === true && gradeQuiz(dv.key, 0).ok === true && gradeQuiz(dv.key, 1).ok === false, '方針・要所の式の答え');

// ---------------------------------------------------------------- 数学：Φ′(0) を数値で求め、要所の式（部分積分の後の形）と一致するか
//   L = ½ m q̇² − ½ k q² + c q q̇ t（時間によらない項・q と q̇ の積を含む一般的な形）、解でない経路 q(t) で Φ′(0) ≠ 0 のときも一致を見る
{
  const m = 1.3, k = 0.7, c = 0.4;
  const L = (q, qd, t) => 0.5 * m * qd * qd - 0.5 * k * q * q + c * q * qd * t;
  const t1 = 0.2, t2 = 2.1;
  const q = (t) => Math.sin(1.7 * t) + 0.3 * t * t, qd = (t) => 1.7 * Math.cos(1.7 * t) + 0.6 * t;
  const eta = (t) => (t - t1) * (t2 - t) * Math.cos(t), etad = (t) => (t2 - t - (t - t1)) * Math.cos(t) - (t - t1) * (t2 - t) * Math.sin(t);
  const simpson = (f, n = 4000) => { const h = (t2 - t1) / n; let s = f(t1) + f(t2); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(t1 + i * h); return s * h / 3; };
  const S = (e) => simpson(t => L(q(t) + e * eta(t), qd(t) + e * etad(t), t));
  const e = 1e-4, phi = (S(e) - S(-e)) / (2 * e);
  // 要所の式：∫ (∂L/∂q − d/dt ∂L/∂q̇) η dt。∂L/∂q = −kq + c q̇ t、∂L/∂q̇ = m q̇ + c q t → d/dt = m q̈ + c q̇ t + c q
  const qdd = (t) => -1.7 * 1.7 * Math.sin(1.7 * t) + 0.6;
  const key = simpson(t => ((-k * q(t) + c * qd(t) * t) - (m * qdd(t) + c * qd(t) * t + c * q(t))) * eta(t));
  ok(Math.abs(phi) > 0.1 && near(phi, key, 1e-6), `解でない経路：数値の Φ′(0) = ${phi.toFixed(6)} と要所の式の積分 ${key.toFixed(6)} が一致（符号を含む）`);
  const wrong = simpson(t => ((-k * q(t) + c * qd(t) * t) + (m * qdd(t) + c * qd(t) * t + c * q(t))) * eta(t));
  ok(!near(phi, wrong, 1e-3), '符号を逆にした選択肢（∂L/∂q + d/dt ∂L/∂q̇）は一致しない');
  // 境界の項：η が両端で 0 でないとき、Φ′(0) = 要所の式の積分 + [∂L/∂q̇ η] になる（端点を固定する理由）
  const eta2 = (t) => Math.cos(t), eta2d = (t) => -Math.sin(t);
  const S2 = (e2) => simpson(t => L(q(t) + e2 * eta2(t), qd(t) + e2 * eta2d(t), t));
  const phi2 = (S2(e) - S2(-e)) / (2 * e);
  const p = (t) => m * qd(t) + c * q(t) * t;
  const key2 = simpson(t => ((-k * q(t) + c * qd(t) * t) - (m * qdd(t) + c * qd(t) * t + c * q(t))) * eta2(t)) + (p(t2) * eta2(t2) - p(t1) * eta2(t1));
  ok(near(phi2, key2, 1e-6), '端点を動かすと境界の項 [∂L/∂q̇ η] が残る（端点を固定する必要）');
  // 実際の運動（この L のオイラー＝ラグランジュ方程式の解）では Φ′(0) = 0：m q̈ = −k q − c q（c q̇ t の項は打ち消し合う）→ 単振動 ω² = (k + c)/m
  const w = Math.sqrt((k + c) / m), qs = (t) => Math.cos(w * t) + 0.5 * Math.sin(w * t), qsd = (t) => -w * Math.sin(w * t) + 0.5 * w * Math.cos(w * t);
  const S3 = (e3) => simpson(t => L(qs(t) + e3 * eta(t), qsd(t) + e3 * etad(t), t));
  ok(Math.abs((S3(e) - S3(-e)) / (2 * e)) < 1e-7, '方程式の解では、どの η でも Φ′(0) = 0（停留）');
}

console.log(`導出物理：${pass} 件合格、${fail} 件失敗`);
if (fail) process.exit(1);
