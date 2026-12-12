# SPINOZA 総合監査（PHASE 0）

> **この文書は PHASE 0（2026-12-12、v0.9）時点の記録で、数値は当時のもの**（解法カード 0 枚・物理図 0 枚・関連付けなし など）。
> 現在の数値は README の表（`tools/gen_stats.py` が実データから生成）、解法カードは [SPINOZA_TECHNIQUE_AUDIT.md](SPINOZA_TECHNIQUE_AUDIT.md)、
> 関連付けは [SPINOZA_LINKAGE_AUDIT.md](SPINOZA_LINKAGE_AUDIT.md)、変更の履歴は [SPINOZA_CHANGELOG.md](SPINOZA_CHANGELOG.md) を見る。

調査日：2026-12-12　対象：`kurowasan3/SPINOZA` main（v0.9、エンジン v0.34.0、commit 3665a83）
方針：この文書は現状の記録であり、アプリ本体は変更していない。数値はすべてリポジトリの実データから数えた（再現方法は各節に書く）。

---

## 0. 要約

| 項目 | 現状 | 評価 |
|---|---|---|
| 問題演習（PROBLEMS） | 9,423問・121分野・5段階。ID 一意、学習記録と互換 | **完成度が高い**（量は十分、質の確認が未了） |
| 復習・推薦・同期・オフライン | Lemma v0.34 のエンジンをそのまま継承（FSRS 風の復習、3方向マージ同期、SW の3層キャッシュ） | **完成度が高い** |
| 自動採点（COMPUTATION の一部） | 全小問が自動採点 3,616問（38%）、一部 4,007問、自己採点のみ 1,800問（19%） | 部分的 |
| 解法体系（METHODS） | 仕組み（`techniques.json`・`mastery.js`）はあるが **カード 0 枚** | **未実装（器だけ）** |
| 知識体系・物理図鑑（KNOWLEDGE） | なし（`content/` に概念のデータが無い） | **未実装** |
| 物理図（問題の図） | 仕組み（管理表「図の式」「答えの図」列）はあるが **使用 0 問** | **未実装（器だけ）** |
| シミュレーション（SIMULATION） | なし（グラフ電卓のプリセットだけ） | **未実装** |
| 計算ワークベンチ | 自前の式パーサ・2D/3D/複素数/ベクトルのグラフ・方程式の数値解・計算トレーニング8種 | 部分的（記号計算・ODE・行列計算なし） |
| 習熟度（MASTERY） | 問題単位の復習と分野別の定着度。解法の習熟はカード 0 枚のため動いていない | 部分的 |
| 品質保証 | 自動検証（KaTeX・入力の答え・SymPy 照合）は全問。**人による確認 0 問** | 不十分 |
| 権利関係 | 7,650問が演習書の類題。出典は非公開の別ファイルのみ、利用許諾の記録なし | **商用公開の最大の障害** |

**完成度の目安**：「問題演習アプリ」としては 8 割、目標とする「6要素を統合した学習プラットフォーム」としては 3 割程度。
足りないのは計算機能やエンジンではなく、**問題をつなぐ教材の層（解法カード・概念・図・シミュレーション）と、品質・権利の裏付け**。

---

## 1. 現在のアーキテクチャ

### 1.1 構成

素の ES モジュールの PWA（ビルド工程なし・フレームワークなし）。Lemma（受験数学、`kurowasan3/lemma`）v0.34 と同じエンジンを3方向マージで取り込み、物理用の差分を足している。

```
SPINOZA問題管理表.xlsx（手元のみ・.gitignore）
   │ tools/make_xlsx.py ← new/*.json（問題の元データ・公開）＋ private/sources.json（出典・非公開・.gitignore）
   ▼ tools/import_xlsx.py（xlsx_to_content.py → build_app_data.py → make_choices.mjs）
content/（正規データ：problems/<分野キー>.json 121個・taxonomy・tags・values・choices・collections・techniques・methods・figures）
   ▼ tools/build_app_data.py
data/（アプリ用：index.json・b/<科目-分野番号-塊>.json 535個・search.json・collections.json・techniques.json）
   ▼ tools/build_dist.py（CSP 付き _headers）
dist/ → GitHub Actions → GitHub Pages（kurowasan3.github.io/SPINOZA/）または Cloudflare Pages
```

### 1.2 アプリのモジュール（行数は `wc -l`）

| ファイル | 行数 | 責務 |
|---|---|---|
| `js/app.js` | 2,978 | 画面すべて（ルーター `route()`、今日・演習・検索・問題セット・定着度・設定・グラフ・解法カード画面、解答の流れ、図の表示 `answerFigureHTML`、グラフのプリセット `PRESETS`・`PRESETS3`・`PRESETS_C`・`PRESETS_V`） |
| `js/catalog.js` | 412 | 索引の読み込み・本文の塊の遅延読み込み（`bodyFile`・`getBody`）・出題の選択（`pickToday`・`pickPractice`・`similarTo`）・検索（`searchProblems`・`exactIdHit`）・解法カードの読み込み（`loadTechniques`） |
| `js/store.js` | 648 | 学習記録（`KEY='lemma-physics.v1'`、`SCHEMA=4`、`MIGRATIONS`、`audit`/`repair`、`mergeState`、バックアップ `BACKUP_FORMAT='butsuriba-backup'`） |
| `js/scheduler.js` | 165 | 復習（FSRS 風：`retrievability`＝1/(1+t/9S)、`TARGET_R=0.9`、`review`・`buildSession`） |
| `js/mastery.js` | 209 | 解法の習熟（`techMastery`・`transferTargets`・`masterChecklist`）。**カード 0 枚のため実質未使用** |
| `js/sync.js` | 209 | Supabase 同期（表 `butsuriba_state`、版番号つきの楽観的更新） |
| `js/parser.js` | 473 | 入力式のパーサ（物理の添字・ギリシャ文字・ħ・指数表記・Δt の一体読み・ζ 関数・逆双曲線関数） |
| `js/answer.js` | 470 | 入力用の答えの仕様（`parseSpec`・`checkField`：式・近似値 ≈・単位・順不同・比・範囲・場合分け） |
| `js/graph.js` / `plane.js` / `graph3d.js` | 727 / 767 / 521 | 2D グラフ・平面の方程式（`solveRoots`）・3D グラフ |
| `js/drill.js` | 433 | 計算トレーニング（`TOPICS`：order・vec・mat・gauss・series・diff・int・mix の8種） |
| `js/ui.js` | 202 | テーマ・音・マスコット（猫のシュレ。`BIRD_*` の名前は Lemma 由来） |
| `sw.js` | 182 | Service Worker（コード `spinoza-v0.9.0`、データ `spinoza-data-<版>`、本文の塊 `spinoza-chunks`） |
| `css/style.css` | 1,016 | デザインの基本設定（色・文字・余白の変数）と部品。配色は青緑（主色 `#0b7565`） |

ルート（`route()`）：`#today`・`#practice=`・`#search`・`#sets`・`#set=`・`#ids=`・`#techs`・`#tech=`・`#map`・`#graph`・`#drill`・`#settings`。

### 1.3 データの読み込み量（`data/` の実測）

| ファイル | 生 | gzip | 読み込む時 |
|---|---|---|---|
| `data/index.json` | 2.0 MB | 434 KB | 起動時（全問の索引） |
| `data/search.json` | 6.4 MB | 1.6 MB | 初めて検索した時 |
| `data/b/*.json`（535個） | 中央値 63 KB・最大 119 KB | — | 問題を開いた時に、その塊だけ |

### 1.4 学習記録・同期

- 端末：`localStorage['lemma-physics.v1']`（`freshState()`：`cards`・`problems`・`pstat`・`log`・`explains`・`bookmarks`・`settings`・`practice` など）、スナップショット `lemma-physics.snap.v1`、壊れた記録の退避 `lemma-physics.v1.broken.*`。
- 同期：Supabase プロジェクト「lemma」を Lemma と共用し、表は `butsuriba_state`（RLS は本人のみ。`supabase/guard.sql` のトリガーで形を検査）。マージは `mergeState`（`log` は `p|t` で和集合、`LWW_KEYS` は新しい方）。
- 退会（`delete_my_account`）は**アカウントごと**消すので Lemma の記録も消える（画面とプライバシーポリシーに明記済み）。

### 1.5 検査と配信

`node tests/run.mjs --e2e`：データ監査・スキーマ・採点（answer.test）・選択肢・KaTeX・catalog・mastery・recommend・sync・store・store_edge・server_guard（pglite）・plane・figures・dist・Playwright の通し操作（e2e・e2e_modes・e2e_dist・e2e_ui）。CI（`.github/workflows/ci.yml`）で push ごとに実行し、通れば GitHub Pages に配置。

---

## 2. 実装済み機能

- 演習：今日の演習（復習＋新規＋苦手、頻出度優先）、分野別・全分野ランダム・問題セット4つ（`content/collections/`）・ブックマーク・番号検索・タグ検索（別名つき）
- 解答：入力して自動採点（物理の記号・近似値・単位）、選択式（4択、`content/choices.json`）、自己採点、段階ヒント、自信度、「判定がおかしい？」
- 復習：問題ごとの安定度による間隔反復（`scheduler.js`）
- 定着度：科目のレーダー図・分野の色分け（`#map`）
- 計算：グラフ電卓（2D・3D・複素数平面・ベクトル、物理のプリセット：減衰振動・共鳴・有効ポテンシャル・プランク分布・フェルミ分布・ロジスティック写像・円柱まわりの流線 など）、計算トレーニング8種
- 記録：同期・書き出し・読み込み・消去、オフライン、ライト／ダーク
- 運用：問題管理表 ⇄ JSON、全問の「問題→解答」PDF（`tools/make_pdf.cjs`・`merge_pdf.py`）

## 3. 未実装機能（目標の6要素に対して）

| 要素 | 未実装のもの | 既存の器 |
|---|---|---|
| KNOWLEDGE | 概念・法則のデータ、知識マップ、概念ページ | なし |
| METHODS | 解法カードの中身（0枚）、物理用の分類 | `content/techniques.json`（schema `lemma.techniques/2`）・`audit_techniques.py`・`mastery.js`・`#techs`/`#tech=` 画面・管理表の「解法」列 |
| PROBLEMS | 図（0問）、解説の構成の統一、出典・権利の管理 | 管理表の「図の式」「答えの図」列、`answerFigureHTML` |
| COMPUTATION | 記号計算（微分・積分・極限）、行列の固有値、ODE の数値解、次元解析、フーリエ変換 | `parser.js` の AST・`graph.js`・`plane.js` の求根 |
| SIMULATION | すべて | グラフ電卓のスライダー（パラメータ）だけ |
| MASTERY | 思考能力の多軸評価、前提知識の不足の特定、学習ロードマップ | `mastery.js`（解法単位）・`#map`（分野単位） |

---

## 4. 技術的負債

| # | 内容 | 根拠 | 影響 |
|---|---|---|---|
| T1 | `content/taxonomy.json` の `subjects` に **生物物理学・場の量子論が無い**（`fields` は 14分野がこの2科目を参照） | `subjects` 18件、`fields` の科目は20種 | 科目一覧を taxonomy から作る処理・スキーマ検査で漏れる。アプリは `catalog.js` の `SUBJECT_ORDER` で並べるので表示は正常 |
| T2 | 記録の既定値 `practice.levels: [0,1,2,3,4,5]`（Lemma の6段階のまま） | `js/store.js` `freshState()` | 表示は `levelsLabel` で除外して回避済み。存在しない難易度 5 を持ち回る |
| T3 | `js/app.js` が 2,978 行で、画面すべてを持つ | `wc -l` | 新機能（図鑑・シミュレーション）を足すと保守できない。新機能は別モジュールにする必要 |
| T4 | Lemma 由来の名前・文書が残る（`BIRD_*`、`docs/improvement-plan.md`・`docs/simulation.md`（実は推薦のストレステスト）・`docs/architecture/*`） | ファイル内容 | 読み手が誤解する。`docs/README.md` で「Lemma の設計書」と注記済みだが、物理の設計書が無い |
| T5 | 出典などが `private/sources.json`（非公開・リポジトリ外）にだけある | `.gitignore` に `private/` | 1台の作業環境に依存。消えると管理表の「参考元」が失われる（実際に一度失い、元の表から復元した） |
| T6 | 照合ツール `tools/crosscheck_answers.py` の読み違い（`m_π` の π、`d` の後の文字を微分と読む、`\,` で区切る、`\big(`） | 改題作業の報告 | 正しい答えを不一致と出す（検査の偽陽性）。答えの書き方で回避している |
| T7 | 入力の読み方の慣習：`a/bc` は (a/b)c（Lemma と同じ） | `js/parser.js` | 物理の慣習（a/(bc)）と違う。プレビューで見えるが誤入力の原因になる |
| T8 | 分野の大きさの偏り：最小 15問、中央値 47問、最大 543問（導体と誘電体） | `data/index.json` | 分野別の演習・定着度の重みが偏る |
| T9 | 同期の表名 `butsuriba_state`・記録のキー `lemma-physics.v1` が旧名のまま | `js/sync.js`・`js/store.js` | 動作上の問題はない（互換のため意図的に維持）。文書で明示が必要 |

## 5. UI/UX 上の問題

1. **解法カードの導線が無い**：カード 0 枚のため「解法から選ぶ」を隠している（`app.js` の `loadTechniques().then(... remove('#techlink'))`）。解説から解法・概念へ移る手段が無い。
2. **図が無い**：力学の自由物体図・回路・電場などの問題も文章と数式だけ。図が要る問題で読解の負担が大きい。
3. **解説の構成が不統一**：取り込んだ 7,650問は解説の書式が出典ごとに違い、「問題の整理→立式→計算→検算」の区切りが無い。解説の長さは中央値 897 文字、最短 31 文字。
4. **数式入力**：キーパッドはあるが、分数・添字・ベクトルの入力は文字列。`a/bc` の慣習（T7）。
5. **長い表示数式の横はみ出し**：狭い画面で条件付きの表示数式（`\qquad (\alpha>0,\ a>0)` など）が右端で切れる（横スクロール）。
6. **良い点（維持する）**：操作対象 44px 以上を `tests/ui_measure.mjs` で検査、ライト／ダークのコントラストは 4.5:1 以上、キーボード操作（シートのフォーカス・Esc）、ランキングや連続日数で煽らない。

## 6. 教育的な問題

1. **難易度の偏り**：基礎 363問（3.9%）・標準 1,386（14.7%）・演習 4,401（46.7%）・院試 2,762（29.3%）・院試難関 511（5.4%）。大学1年の入口（基礎・標準）が薄い。取り込んだ 7,650問のうち基礎は 9問。
2. **問題が孤立している**：問題どうし・問題と法則のつながりは、タグ（平均 4.6 個）と分野だけ。「調和振動子」から関連問題・法則・計算へ移る構造が無い。
3. **解法の型を教えていない**：Lemma の核である解法カードが 0 枚。「核となるアイデア」（`idea`）は全問にあるが、問題ごとの文章で、横断的な型になっていない。
4. **改題の副作用**：数値を文字に置き換えた 3,972問は立式の練習になったが、数値の感覚（オーダー評価）の問題は 825問に減った。数値が要点の問題を意図して残す方針の明文化が要る。
5. **検算の習慣**：次元・極限・符号の検算を解説で扱う問題は一部だけ。

## 7. データ構造上の問題

| # | 内容 | 根拠 |
|---|---|---|
| D1 | taxonomy の科目の欠落（T1） | `content/taxonomy.json` |
| D2 | 問題の `methods` が全問空、`techniques`・`methods`・`figures` が空 | `content/*.json` |
| D3 | `provenance` は `created` だけ。出典・改変の種類・権利の状態が無い | 全 9,423問で `provenance` のキーは `created` のみ |
| D4 | `quality.checks`：`sympy: true` の 7,648問は**元の表の申告値**（取り込み元の「検証:SymPy等＝済」）で、この環境での検証結果ではない。`human` は全問 false | `content/problems/*.json` |
| D5 | 問題の要求する物理量の次元・記号の定義が構造化されていない（問題文の中だけ） | `statement` は `tex` のみ |
| D6 | 解説が1つの TeX 文字列（`solutions[0].tex`）で、段階（立式・計算・検算）に分かれていない | 同上 |
| D7 | 概念・法則・シミュレーションの ID 体系が無い | — |

## 8. セキュリティ・著作権上の問題

### 8.1 著作権（最重要）

- 9,423問のうち **7,650問は外部の問題管理表から取り込んだ演習書の類題**（参考元：Irodov『Problems in General Physics』、Kamal、『詳解力学演習』、Princeton Problems in Physics、Cahn・Nadgorny、Likharev、Tong の講義ノート ほか）。数値や設定を変えた類題と解答だが、**原題との距離（翻案にあたるか）を個別に確認していない**。
- 出典は `private/sources.json` と手元の管理表にだけあり、**利用許諾・ライセンス・商用可否の記録が無い**。
- 残る 1,773問（v0.6 までの作成分）は本プロジェクトで作成したもの。
- **結論**：権利の確認が済むまで、取り込んだ 7,650問は「商用不可（未確認）」として扱うべき。商用版は自作の 1,773問から始め、類題は原題との差が十分なものだけを個別に確認して戻す。

### 8.2 セキュリティ

- 配信：`tools/build_dist.py` が CSP（`_headers`）を付ける。GitHub Pages では `_headers` が効かないため、**CSP が付くのは Cloudflare Pages 配置のときだけ**。
- Supabase：RLS は本人の行のみ。publishable key は公開前提（`js/config.js`）。`guard.sql` のトリガーで記録の大きさ・形を検査。
- 同じオリジン（`kurowasan3.github.io`）に CELESTIA など他のアプリがあり、`localStorage` を共有する。キー名で分けているが、**他アプリのスクリプトから読める**（同一オリジンの制約）。商用公開時は独自ドメインが必要。
- 数式の表示：KaTeX（`trust` なし）。管理表の HTML は `latex_html.py` で生成し、利用者入力を HTML として出さない。

## 9. パフォーマンス上の問題

1. 起動時に `index.json`（gzip 434 KB）を読む。9,423問ならまだ許容だが、問題を倍にすると 1 MB 近くになる。
2. 初回検索で `search.json`（gzip 1.6 MB）を読む。モバイル回線で数秒かかる。
3. 本文は塊ごとの遅延読み込み（v0.32 由来）で良好。
4. 長い解説（数式 100 個超）の KaTeX 描画は一度に行う。
5. シミュレーションを足す場合、`app.js` に入れると起動時の解析コストが増える（別モジュールの動的 import が必要）。

## 10. 優先順位付き改善一覧

| 順 | 改善 | 効果 | コスト | 根拠 |
|---|---|---|---|---|
| 1 | **権利の整理**：出典・改変の種類・権利状態を `provenance` に入れ、未確認の問題を商用版から外せるようにする | 商用公開の前提 | 小（データ設計＋取り込み） | §8.1 |
| 2 | **taxonomy の科目の欠落を直す**（T1）と記録の既定値（T2） | 正しさ | 極小 | §4 |
| 3 | **解法カード（物理版）30〜40枚**を既存形式で作り、問題に結ぶ | 最大の差別化。既存の画面・習熟度がそのまま動く | 中 | §3・§6.3 |
| 4 | **概念（物理図鑑）の層**：まず中核 60〜80 概念と関係、問題・解法との結び | 「調和振動子から全部へ」の中心 | 中 | §6.2 |
| 5 | **問題の図**：既存の「図の式」で表せるものから（ポテンシャル・波形・PV 線図・電場の概形）。自由物体図・回路は SVG の部品 | 読解の負担を下げる | 中 | §5.2 |
| 6 | **シミュレーション基盤＋代表 6 本**（単振動〜強制振動・連成振動・波の重ね合わせ・井戸型と調和振動子・マクスウェル分布・ローレンツ変換） | 理解の深化 | 中〜大 | §3 |
| 7 | **品質監査の拡張**：次元・単位の自動検査、解説の欠け、人の確認の優先順位 | 正確性 | 中 | §7 |
| 8 | 計算ワークベンチ（記号微分・ODE 数値解・行列・次元解析） | 学習・検証 | 中 | §3 |
| 9 | 学習ロードマップと前提知識の不足の特定 | 学習経路 | 中（4 の後） | — |
| 10 | 思考能力の多軸評価 | 習熟の可視化 | 中（3・4 の後） | — |
| 11 | UI：`app.js` の分割、長い数式、検索の索引の軽量化 | 保守性・速度 | 中 | §4・§9 |
