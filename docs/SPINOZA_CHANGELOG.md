# SPINOZA 変更履歴

数値の今は README の表（`python3 tools/gen_stats.py` が実データから書く）。各項目のコミットは `git log` で追える。

## v0.12（2026-12-12）人による確認のワークベンチと関連付けの評価

### データ

- **解法カードの確認を 6 観点に分けた**：物理的正確性・数学的正確性・適用条件・解法の説明・他の解法との使い分け・教育的な分かりやすさ。記録は `review.aspects`（観点ごとに確認者・日付・結果・対象項目の指紋）。状態（`status`）は記録から計算し、6 観点すべてが有効なときだけ pedagogy-reviewed。内容が変わった観点だけが要再確認になる。
- 前の形の確認（12 枚、カード全体の `review.physics`）は、物理・数学の 2 観点に正確に移した（元の記録は `review.history`）。12 枚は physics-reviewed のまま、28 枚は auto-checked のまま。**新しく確認済みにしたものは無い。**
- 関連付けへの人の判定 `content/link_reviews.json`（schema `spinoza.linkReviews/1`、適切・不適切・補助・保留）を読む仕組みを追加。**まだ判定は 0 件**で、結びつきは変わっていない。
- `data/techniques.json` に `aspects`・`lastReviewed`・`stale` を追加（`status`・`reviewed` は前と同じ意味）。

### 機能

- **確認ワークベンチ** `review/`（通常版の `/review/`。アプリからはリンクしない・SW は保存しない・商用版には入れない）：解法カード 40 枚の 6 観点、AI が妥当とした分野外の結びつき 1,451 件、提案 1,623 問、進み具合。判定は端末に保存し CSV で書き出す。確認者が空・AI の名前では記録しない。ライト・ダーク。
- 解法カードの画面：観点ごとの人の確認と最終確認日を表示。
- 記録の形・同期・端末の保存名は変えていない。sw のキャッシュ名 `spinoza-v0.12.0`。

### 道具・検査

- `tools/import_reviews.py`：ワークベンチの CSV を取り込む（人の名前・日付・指紋を確かめ、1 行でも誤りがあれば何も書かない）
- `tools/make_review_data.py`：ワークベンチのデータと進み具合（人の記録と AI の判定を分ける）。`--check` をテストに登録
- `tools/suggestion_eval.py`：提案の規則の正本。根拠の種類（問題文・テーマ・タグだけ）と印、AI の標本判定 85 件。`linkage_report.py` も同じ規則を使う。`--check` をテストに登録
- `tools/techreview.py`：6 観点・状態の計算・旧形式の移行。`gen_stats.py` に review・suggestions の表
- テスト：`tests/review_test.py`（59 件）、`tests/e2e_review.mjs`（34 件：AI の名前の拒否・CSV の往復・読み込み・ライト／ダーク・CSP）、商用版に review/ が入らないこと

### ドキュメント

- 新規：`SPINOZA_REVIEW_WORKFLOW.md`・`SPINOZA_LINKAGE_QUALITY.md`、`docs/audit/linkage/suggestions.csv`・`suggestion_summary.json`
- 更新：`SPINOZA_LINKAGE_AUDIT.md`（候補の数 1,500 → 1,623 と、その理由）・`techniques.md`・`SPINOZA_TECHNIQUE_AUDIT.md`（数値）

### 既知の限界

- 人の確認は進んでいない（6 観点すべて確認済みのカード 0 枚、関連付けと提案の人の判定 0 件）。この版は確認の**仕組み**まで。
- 提案の評価は AI の標本判定（85 件）で、主として適切なのは 35%。提案は適用していない。
- ワークベンチの判定はサーバーに保存しない（CSV を渡して取り込む）。物理図の確認はワークベンチに未対応。

## v0.11（2026-12-12）解法体系の品質・関連付けの精度・ドキュメントの整合

### データ

- **解法カード**：36 → 40 枚。追加：ビオ＝サバールの法則とアンペールの法則・剛体の回転・多重極展開・散乱と断面積（不足の調査で優先度が高かったもの。status: auto-checked）。
- **確認の状態**：`status`（draft／auto-checked／physics-reviewed／pedagogy-reviewed／published）と人の確認の記録 `review` を追加。最初の 12 枚は Mitoka の確認（2026-12-12）を physics-reviewed として記録、残りは auto-checked。`reviewed` は physics-reviewed 以上と同じ値で互換。
- **使い分け**（`compare`）を全カードに追加。確認済みの 12 枚では「確認のあとに足した項目」として要再確認。
- **数式の誤りを修正**：ローレンツ変換と不変量の核心のプライムが `\'`（KaTeX ではアクセント記号）になっていた。
- **関連付け**：分野が外れた自動の結びつき 2,307 件をカード × 科目で判定（AI 判定）。妥当 1,451・要確認（補助に下げた）684・不適切（結びつけない）225（新しく疑義に入った 53 件を含む累計）。別の意味でも使われるタグ 19 個をカードから外した。カードに `autoLink`（exclude・secondary・aiOk）を追加。主な解法のある問題 5,074 → 4,787 問（50.8%）。
- **物理図**：`content/diagrams.json`（schema spinoza.diagrams/1）と 7 枚の SVG（式から生成）。
- `content/techniques.json` の `note` を SPINOZA の項目に書き直した（Lemma の説明が残っていた）。

### 機能

- **解法のヒント**（問題の画面、答えの前）：種類 → 解法の名前と着眼点 → 要約と手順 の 3 段階。名前まで開いた回は記録に `k: 't'` と `th` を付け、「ヒントあり」と同じ採点、「解法は浮かんだか」は聞かない。
- **解法カード**：確認の状態の表示、確認後に変わった項目の表示、使い分けの節、図の節、問題の絞り込み（語・問題番号・主に使う問題だけ）、難易度の見出しに基礎・発展。
- **答えのあとの「関連する図」**。
- 記録の形・同期・端末の保存名は変えていない（log の要素に任意の `th` が増えるだけ）。sw のキャッシュ名 `spinoza-v0.11.0`。

### 道具・検査

- `tools/techreview.py`（確認の記録・確認後の変更の検出。AI の名前での確認を拒否）
- `tools/linkage_verdicts.py`（関連付けの判定と反映。`--check` をテストに登録）・`tools/linkage_report.py`（Primary／Secondary／Alternative／Prerequisite の数、主な解法の無い問題と候補、CSV）
- `tools/make_diagrams.py`（物理図の生成。`--check` で生成物・参照先・SVG の安全性を検査）
- `tools/gen_stats.py`（README・docs の数値を実データから生成。`--check` をテストに登録）
- `audit_techniques.py`：状態の矛盾、AI の名前での確認、文章の制御文字、数式の `\'`、使い分け・autoLink・物理図の参照
- `check_katex.cjs`：本文の塊（`data/b/`）を読んでいなかったのを直し、カードの全項目も検査（518,000 個超の数式で誤り 0）
- テスト：autoLink の規則（単体）、解法のヒントの段階と記録・絞り込み・使い分け・図の表示（e2e）

### ドキュメント

- 新規：`SPINOZA_TECHNIQUE_AUDIT.md`・`SPINOZA_LINKAGE_AUDIT.md`・`SPINOZA_CONTENT_ROADMAP.md`・この変更履歴、`docs/audit/linkage/*.csv`
- 更新：README（「解法カード 0 枚」の記述を削除、数値を生成に、利用者向けの説明を先に）、`techniques.md`（schema 名・項目・確認の状態・関連付け・解法のヒント）、`SPINOZA_COMPREHENSIVE_AUDIT.md`（PHASE 0 時点の記録であることを明記）、`SPINOZA_ROADMAP.md`（済・一部・未着手の表）、`docs/README.md`（一覧）

### テストの結果

`node tests/run.mjs --e2e`：すべて通過（e2e 250 件を含む）。商用版のビルド（権利の絞り込み）・学習記録の互換（store・sync・サーバー側の検査）のテストも通過。

### 既知の限界

- 関連付けの判定・物理図・28 枚のカードは、人の確認がまだ（画面にもそう表示する）。
- 解法カードのスクリーンショットによる見た目の確認は、自動の安全確認で止められたため行っていない（e2e で表示と操作は確かめている）。物理図は SVG 単体を明るい・暗い背景で描画して確かめた。

## v0.10（2026-12-12）PHASE 1-0〜1-2

- 1-0：分類表に生物物理学・場の量子論を追加、17 分野の idPrefix、演習の既定の段階を 0〜4 に、照合ツールの読み違い 4 件を修正。
- 1-1：出典・権利の移行（`private/provenance.json`、公開の要約 origin・rights）、管理表の「出自」「権利」「改変」列、`build_dist.py --commercial`、`audit_rights.py`。
- 1-2：解法カードのスキーマ（`spinoza.techniques/1`）と画面（`js/techcard.js`）、36 枚（最初の 12 枚は人の確認済み）。主な解法のある問題 50.2%。

## v0.9 以前

[README.md](../README.md) と Lemma の履歴を参照（名前の変更：v0.8 までは「ぶつりば」）。
