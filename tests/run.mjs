// Lemma の検査をまとめて実行する（GitHub Actions でも同じものを実行）
//   node tests/run.mjs          データと単体テスト
//   node tests/run.mjs --e2e    ブラウザでの通し操作も（Playwright が必要）
// どれか1つでも失敗したら終了コード 1。
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const py = process.env.PYTHON || 'python3';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lemma-'));

const steps = [
  ['データの監査（ID の重複・消えた ID・一覧と本文の一致）', py, ['tools/audit_data.py']],
  ['正規データの Schema', py, ['tools/check_schema.py']],
  ['出典・権利の監査（origin・rights の欠け・自作でないのに own）', py, ['tools/audit_rights.py']],
  ['関連付けの監査の判定が反映済み（autoLink・外したタグ）', py, ['tools/linkage_verdicts.py', '--check']],
  ['物理図が式から生成したものと一致', py, ['tools/make_diagrams.py', '--check']],
  ['README・docs の数値が実データと一致', py, ['tools/gen_stats.py', '--check']],
  ['content/ から data/ を作り直すと同じになる', py, ['-c', `
import json, sys, subprocess
sys.path.insert(0, 'tools')
import build_app_data as BA, compare_data as CD
r = BA.build('content', ${JSON.stringify(path.join(tmp, 'data'))})
ok = CD.report(CD.compare('data', ${JSON.stringify(path.join(tmp, 'data'))}))
v = json.load(open('data/index.json')).get('dataVersion')
if v != r['dataVersion']:
    print('data/ の dataVersion', v, 'と content/ から作った', r['dataVersion'], 'が違う → python3 tools/build_app_data.py'); ok = False
sys.exit(0 if ok else 1)`]],
  ['内蔵問題の書き出し（builtin.json・methods.json）が js/content.js と同じ', 'node', ['-e', `
const { execFileSync } = require('child_process'); const fs = require('fs'); const p = require('path');
const t = ${JSON.stringify(path.join(tmp, 'content'))};
fs.mkdirSync(t, { recursive: true }); fs.copyFileSync('content/taxonomy.json', p.join(t, 'taxonomy.json'));
execFileSync('node', ['tools/builtin_to_content.mjs', t]);
let ok = true;
for (const f of ['problems/builtin.json', 'methods.json']) {
  if (fs.readFileSync(p.join(t, f), 'utf8') !== fs.readFileSync(p.join('content', f), 'utf8')) { console.log(f + ' が古い → node tools/builtin_to_content.mjs'); ok = false; }
}
process.exit(ok ? 0 : 1);`]],
  ['解法カードと問題の結びつき（参照先・循環・ID の消失・索引との整合）', py, ['tools/audit_techniques.py']],
  ['入力用の答え（読める・正解を入れると正解になる）', 'node', ['tools/check_answers.mjs', 'data']],
  ['選択式の選択肢（content/choices.json）が入力用の答えと合っている', 'node', ['tools/make_choices.mjs', 'content', '--check']],
  // SPINOZA：自動の図（make_figures.mjs）は使わないので、figures.json と問題文の照合はしない（tests/figures.test.mjs が空であることを確かめる）
  ['すべての数式を KaTeX で描画できる', 'node', ['tools/check_katex.cjs']],
  ['数式の外の命令がすべて変換できる（\\AA が「AA」と出ない）', 'python3', ['tests/text_commands_test.py']],
  ['自動採点の回帰テスト', 'node', ['tests/answer.test.mjs']],
  ['catalog.js の単体テスト（getProblem・v0.6 の学習記録）', 'node', ['tests/catalog.test.mjs']],
  ['解法の習熟度（mastery.js）の単体テスト', 'node', ['tests/mastery.test.mjs']],
  ['物理学ワークベンチの計算（単位・次元・数値解法・モデルの解析解・保存則）', 'node', ['tests/phys.test.mjs']],
  ['物理ワークベンチの回帰テスト（独立監査の再現入力：C1〜C3・M1〜M7）', 'node', ['tests/phys_regress.test.mjs']],
  ['構造化解説の検査（スキーマ・意味・数式）', 'node', ['tools/check_explanations.mjs', '--quiet']],
  ['構造化解説の単体テスト（不正なデータ・新旧の共存・グラフの数値・図の配置・解説の数学）', 'node', ['tests/explain.test.mjs']],
  ['学習コンテンツの共通ブロック（25 種のスキーマが最新・新しい 9 種の検査と描画・理解度チェックの採点）', 'node', ['tests/learn_blocks.test.mjs']],
  ['講義の検査（スキーマ・意味・数式・data/learn の一致）と lec-lagrange-equation の数学の独立の検算（AI の検算）', 'node', ['tests/lec_lagrange.test.mjs']],
  ['学習カードの検査（解法カードとの ID の名前空間・前提の循環・確認の状態）と解析力学のカード 9 枚の答え・例の数学（AI の検算）', 'node', ['tests/learn_cards.test.mjs']],
  ['導出物理の検査・「導出できた」の判定（自動採点と自己評価を分ける）・オイラー＝ラグランジュ方程式の導出の数値の検算（AI の検算）', 'node', ['tests/learn_derivation.test.mjs']],
  ['記号微分とラグランジアンから運動方程式（数値微分・手で解いた式・動く楔の既知の式・ワークベンチのモデルと照合、扱えない入力）', 'node', ['tests/calc_diff.test.mjs']],
  ['数値積分・数値微分（解析値と比較・誤差の見積もり・求められない場合）とグラフの接線・法線・面積の行', 'node', ['tests/calc_quad.test.mjs']],
  ['行列の数値計算（連立・行列式・固有値と固有ベクトル、解析値と比較）と計算パネルの定積分・固有値・講義の計算ブロックの検査', 'node', ['tests/calc_linalg.test.mjs']],
  ['ワークベンチの動きの再生（補間・縮尺・図の種類・速さの表示・全モデルで描画の座標が有限）', 'node', ['tests/phys_anim.test.mjs']],
  ['力学の導出物理の数値検算（平行軸の定理を乱数の剛体で・ケプラーの第 3 法則を 2 体の数値積分で、途中の式も。AI の検算）', 'node', ['tests/der_mechanics.test.mjs']],
  ['振動・波動の導出物理の数値検算（弦を傾きの近似なしに数値積分してパルスの速さ・振動数の振幅依存を数値積分の周期で、誤差の次数も。AI の検算）', 'node', ['tests/der_waves.test.mjs']],
  ['電磁気学の導出物理の数値検算（平面波とマクスウェル方程式・恒等式・既知の解で境界条件・任意の場でポインティングの定理を差分で。AI の検算）', 'node', ['tests/der_em.test.mjs']],
  ['熱・統計の導出物理の数値検算（ファンデルワールス気体で C_p − C_V・放射の断熱膨張を別の道筋で積分・有限の熱浴からボルツマン因子へ。AI の検算）', 'node', ['tests/der_thermo.test.mjs']],
  ['相対論・量子力学の導出物理の数値検算（光を保つ変換は A = γ だけ・世界間隔・調和振動子の固有値を位置表示の差分で・交換子を多項式の上で厳密に。AI の検算）', 'node', ['tests/der_relquant.test.mjs']],
  ['学習履歴の統合：講義・カード・導出の進み具合の集計（見ただけを理解と数えない・分野ごと・壊れた記録・習得の判定と問題の記録に触れない）', 'node', ['tests/learn_summary.test.mjs']],
  ['講義・カード・導出の記録（この端末だけのキー・壊れた記録の退避・見たと理解を分ける・学習記録の本体に触らない）', 'node', ['tests/learn_study.test.mjs']],
  ['図の部品の物理（電気力線・等電位線・P-V サイクル・薄いレンズの光線・回路の素子）', 'node', ['tests/physfig.test.mjs']],
  ['構造化解説の制作・確認環境（確認の状態を守る・テンプレート・配信に入らない）', 'node', ['tests/author.test.mjs']],
  ['v0.17 の構造化解説 5 問の数学（独立の計算：鏡像電荷・RC 回路・2 枚のレンズ・長方形サイクル・ブレイトン）', 'node', ['tests/explain_v017.test.mjs']],
  ['構造化解説の配信データ data/x の整合（ハッシュ・過不足・content との一致。わざとずらした 8 通りで止まる）', 'node', ['tests/xdata.test.mjs']],
  ['通信を伴う git の操作の歯止め（tools/git_net.sh が SPINOZA 以外への操作を止める）', 'node', ['tests/git_net.test.mjs']],
  ['品質監査（人の記入の検証・優先順）の単体テスト', py, ['tests/audit_problems_test.py']],
  ['自動検証（verify_math）の単体テスト', py, ['tests/verify_math_test.py']],
  ['答えの照合（crosscheck_answers）の単体テスト', py, ['tests/crosscheck_test.py']],
  ['人による確認（観点・無効化・CSV の取り込み・関連付けの判定・進み具合）', py, ['tests/review_test.py']],
  ['確認ワークベンチのデータ（review/data.json）が今の内容と合っている', py, ['tools/make_review_data.py', '--check']],
  ['下書きの確認画面のデータ（review/drafts.json）が今の下書きと合っている', py, ['tools/make_draft_review_data.py', '--check']],
  ['解説の行間の候補（docs/audit/v018/gap_*）が今のデータと合っている', py, ['tools/audit_gaps.py', '--check']],
  ['問題の質の監査（docs/audit/v019/quality_*）が今のデータと合っている', py, ['tools/audit_quality.py', '--check']],
  ['テーマの答え漏れの候補（docs/audit/v019/theme_leak*）が今のデータと合っている', py, ['tools/audit_theme_leak.py', '--check']],
  ['誤り確定 5 問の直し方の下書き（drafts/solutions/V019-ERRATA.json）を独立に検算', py, ['tests/v019_errata_test.py']],
  ['標本の外の独立の検算（verify_batch2・3）と直し方（V019-ERRATA-2・3）', py, ['tests/v019_verify_batches_test.py']],
  ['難易度 v2 の較正（docs/audit/v019/difficulty_calibration.json）が標本の判定と合っている', py, ['tools/calibrate_difficulty.py', '--check']],
  ['新しく設計した問題（new/v019-designs-mw.json，人の確認前）の答えを独立に検算', py, ['tests/v019_designs_mw_test.py']],
  ['新しく設計した問題（new/v019-designs-es.json，人の確認前）の答えを独立に検算', py, ['tests/v019_designs_es_test.py']],
  ['誘導を外した版（new/v019-unguided.json，人の確認前）の答えを独立に検算', py, ['tests/v019_unguided_test.py']],
  ['誘導を外した版 第 2 弾（new/v019-unguided-2.json，人の確認前）の答えを独立に検算', py, ['tests/v019_unguided_2_test.py']],
  ['誘導を外した版 第 3 弾（new/v019-unguided-3.json，人の確認前）の答えを独立に検算', py, ['tests/v019_unguided_3_test.py']],
  ['誘導を外した版 第 4 弾（new/v019-unguided-4.json，人の確認前）の答えを独立に検算', py, ['tests/v019_unguided_4_test.py']],
  ['院試難関の少ない科目の新しい問題 3 問（new/v019-hard.json，人の確認前）の答えを独立に検算', py, ['tests/v019_hard_test.py']],
  ['行間の候補を読んだ記録と行間の補い・答えの誤りの直し方（V019-GAP-1・-2・V019-ERRATA-6，人の確認前）の形と当てられること', py, ['tests/v019_gap_test.py']],
  ['手薄な分野の新しい問題 3 問（new/v019-thin.json，人の確認前）の答えを独立に検算', py, ['tests/v019_thin_test.py']],
  ['テーマの言い換え案（drafts/themes/V019-THEMES.json，人の確認前）の形', py, ['tests/v019_themes_test.py']],
  ['解説の改善の下書き（drafts/solutions/V019-EXPL-*.json，人の確認前）の形と数式', py, ['tests/v019_expl_test.py']],
  ['提案の評価（docs/audit/linkage/suggestions.csv）が今のデータと合っている', py, ['tools/suggestion_eval.py', '--check']],
  ['v0.13 で足した問題の品質監査（docs/audit/import_v013_quality.csv）が今のデータと合っている', py, ['tools/audit_import.py', '--check']],
  ['学習者向けの文に入った作成メモの一覧（docs/audit/idea_memos.csv）が今のデータと合っている', py, ['tools/audit_idea_memos.py', '--check']],
  ['管理表の「答えの図」列の読み取り', py, ['tests/answer_figures_test.py']],
  ['取り込みの安全装置（古い管理表で項目が消えるのを止める）', py, ['tests/import_guard_test.py']],
  ['本文の置き方と監査ツールの異常系（compare_data・check_answers・build_dist・validate_new）', py, ['tests/data_tools_test.py']],
  ['確認画面の人の判断の CSV を content/ に取り込む（import_draft_decisions）', py, ['tests/import_draft_decisions_test.py']],
  ['解法カードの主な解法（問題ごとに確かめた結びつき）', py, ['tests/technique_links_test.py']],
  ['v0.18 の導出問題・難関院試の答えを前提から独立に計算し直す（SymPy・数値積分）', py, ['tests/v018_physics_test.py']],
  ['導出問題の体系（content/derivations.json）と問題セットの整合', py, ['tests/derivations_test.py']],
  ['自動検証の記録が今のデータと合っているか（内容が変わった問題の数）', py, ['tools/verify_math.py', '--status']],
  ['推薦のストレステスト（架空の学習者8人）', 'node', ['tests/recommend.test.mjs']],
  ['同期の単体テスト（記録の合わせ方・にせ Supabase との通信）', 'node', ['tests/sync.test.mjs']],
  ['学習記録の保存・点検・バックアップ・移行（store.js）の単体テスト', 'node', ['tests/store.test.mjs']],
  ['学習記録の保全の境界条件（新しい schema・バックアップ形式・保存先の障害・複数タブ・移行の再試行）', 'node', ['tests/store_edge.test.mjs']],
  ['学習記録の点検ツール（v0.6 の実際の記録にエラーが無い）', 'node', ['tools/audit_state.mjs', 'tests/fixtures/state-v0.6-lemma.json']],
  ['サーバー側の書き込み制限（supabase/guard.sql を PostgreSQL＝PGlite で）', 'node', ['tests/server_guard.test.mjs']],
  ['CSS の変数に定義の無いものが無い', 'node', ['tools/css_unused.mjs', '--check']],
  ['複素数平面・ベクトルの式（plane.js）の単体テスト', 'node', ['tests/plane.test.mjs']],
  ['問題の図（自動で取り出した式・管理表の「図の式」）', 'node', ['tests/figures.test.mjs']],
  ['配信用の dist/（必要なファイルだけ・CSP・配信してはいけないものが無い）', py, ['tools/build_dist.py', path.join(tmp, 'dist')]],
];
if (process.argv.includes('--e2e')) steps.push(['ブラウザでの通し操作', 'node', ['tests/e2e.mjs']], ['解答の形式（記述式・選択式・自己採点）', 'node', ['tests/e2e_modes.mjs']], ['配信用の dist/ を CSP つきで動かす', 'node', ['tests/e2e_dist.mjs']], ['確認ワークベンチ（人の名前だけ記録・CSV の往復・ライト／ダーク）', 'node', ['tests/e2e_review.mjs']], ['解説の下書きの確認画面（全件の数式・絞り込み・人の名前だけ記録・CSV の往復と古い指紋・幅 375・ダーク）', 'node', ['tests/e2e_drafts.mjs']], ['画面の測定（コントラスト・フォーカス・aria-pressed。自動で測れる範囲だけ）', 'node', ['tests/e2e_ui.mjs']], ['物理ワークベンチの通し操作（#lab）', 'node', ['tests/e2e_lab.mjs']], ['構造化解説の通し操作（画面幅・ダーク・オフライン・分けた読み込み・ワークベンチへの引き継ぎ・学習記録への非干渉）', 'node', ['tests/e2e_explain.mjs']], ['構造化解説の制作・確認画面（テンプレート・プレビュー・人の確認）', 'node', ['tests/e2e_author.mjs']], ['制作 → ビルド → アプリの一致と、解説 320 件のときのオフライン', 'node', ['tests/e2e_pipeline.mjs']], ['ホーム画面のアプリで上部バーが中身を覆わない（問題の画面の × が押せる。上端の余白 0・47・59px）', 'node', ['tests/e2e_safearea.mjs']], ['講義・学習カード・導出物理・計算パネル・「学ぶ」の入口と記録の画面の通し操作（全ブロック・目次・理解度チェック・グラフ・ワークベンチ・カードの一覧と絞り込み・講義の中のカード・スマホ／PC・ダーク・オフライン・学習記録への非干渉）', 'node', ['tests/e2e_learn.mjs']], ['計算パネルの画面（#calc）の通し操作（運動方程式・定積分・固有値・記号と数値の区別・誤りの知らせ方・スマホ／PC・ダーク・記録への非干渉）', 'node', ['tests/e2e_calc.mjs']], ['ワークベンチの動きの再生の通し操作（押すまで動かない・再生と一時停止・時刻のスライダー・5 種の図・計算できないときは隠す・画面を離れると止まる・スマホ／PC・ダーク・記録への非干渉）', 'node', ['tests/e2e_lab_anim.mjs']], ['導出物理とカードの全件（全導出の 7 段・正しく答えると導出できた・全カード・導出の道筋からの入口・スマホ／PC・ダーク・記録への非干渉）', 'node', ['tests/e2e_derivations.mjs']], ['学習履歴の統合：定着度の画面の講義・カード・導出の欄と分野の行（開いただけは数えない・演習の数字と学習記録は変わらない・消すと 0・一覧を読めないとき・スマホ／PC・ダーク）', 'node', ['tests/e2e_learn_history.mjs']], ['品質検証（Phase 6）：幅 320・タブレット 768 で講義・カード・導出・学ぶ・計算パネル・定着度・ワークベンチ・グラフの全画面、一度開いた画面のオフライン、起動時に学習の部品を読まないこと、データの大きさ', 'node', ['tests/e2e_quality.mjs']]);

let failed = 0, checks = 0, counted = 0;
const uncounted = [];
// 確認項目の数：各段の出力の「N 件 OK」「N 件合格」（いちばん最後のもの）。出さない段（データの照合など）は数えず、そう表示する
const countOf = (lines) => { for (let i = lines.length - 1; i >= 0; i--) { const m = /(\d+) 件(?: OK|合格)/.exec(lines[i]); if (m) return +m[1]; } return null; };
for (const [name, cmd, args] of steps) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8' });
  const ok = r.status === 0;
  const out = ((r.stdout || '') + (r.stderr || '')).split('\n')
    .filter(l => l.trim() && !/No character metrics|UserWarning|warn\(msg\)/.test(l));
  const n = countOf(out);
  if (n === null) uncounted.push(name); else { counted++; checks += n; }
  console.log(`${ok ? '✓' : '✗'} ${name}（${n === null ? '' : `確認 ${n} 件・`}${((Date.now() - t0) / 1000).toFixed(1)}秒）`);
  if (!ok) {
    failed++;
    console.log(out.slice(-25).map(l => '    ' + l).join('\n') || `    ${r.error || '終了コード ' + r.status}`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
// 数え方（v0.17.1〜）：「検査」＝この一覧の段（1 段 ＝ 1 つのテストファイルかツール）。「確認項目」＝段の中の個々の確認
console.log(`\n検査 ${steps.length} 段（通過 ${steps.length - failed}・失敗 ${failed}）。確認項目は、件数を出す ${counted} 段で合計 ${checks} 件（件数を出さない ${uncounted.length} 段：データの照合など）`);
console.log(failed ? `${failed} 段が失敗しました` : 'すべて通りました');
process.exitCode = failed ? 1 : 0;
