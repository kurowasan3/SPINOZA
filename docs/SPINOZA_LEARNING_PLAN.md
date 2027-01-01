# SPINOZA：講義・学習カード・計算・導出物理の統合（設計の要点と進み具合）

作成：2027-01-01（AI が調査・設計。人の確認前）　対象：main v0.17.10（8bb0274）を調べ、v0.20.0 から実装。

詳しい報告書（15 項目・図 2 枚）は claude.ai のドキュメント「SPINOZA 統合構想 Phase 0・1：現状調査と設計」にある。ここにはリポジトリで作業するときに要る決まりだけを写す。

## 決めたこと

- 新しい 4 機能（学習カード・講義・計算／可視化・導出物理）は、既存の 4 つの基盤を広げて作る：構造化解説のブロック（`js/explain/`）・解法カード（`content/techniques.json`）・物理ワークベンチ（`js/phys/`）・v0.18 の導出体系（`content/derivations.json`）。
- 問題 17,974 問・問題 ID・分野 ID・学習記録の形（`lemma-physics.v1`、schema 4）は変えない。問題のデータに書き込まない（問題から講義・カードへのリンクは逆向きの索引から作る）。
- 本文は共通ブロックで書く。構造化解説の 16 種に 9 種を足した 25 種（`content/schema/learn.schema.json`。生成物）。構造化解説そのものは 16 種のまま。
- 講義の階層：科目 → 分野（既存の 124）→ 章（講義の索引の中の並びだけ。ID を持たない）→ 講義（`lec-…`）→ 講義の中の節（`section` ブロック）。
- 学習カードは 8 種（concept・definition・formula・theorem・law・caution・compare・example）と属性 2 つ（figure・level）。解法カードと同じ対象のカードは作らず、ID は解法カードと同じ名前空間で重複させない。
- 導出物理：「導く」問題は通常の問題 ID で、記録は既存の `log`（任意の `dv` を足す）。登録の基準は 3 つ（名前のある法則を導く・出発点と使ってよいものが明示・導く対象そのものを使えない）。途中の論理は自己評価で、自動採点と分けて記録・表示する。
- 講義・カードの記録は、まずこの端末だけのキー `spinoza.study.v1`。同期（`state.study`、schema 5）は人が決めてから。
- 確認の状態：AI が書いたものは `ai-draft` で、画面に「AI 作成・人の確認前」と出す。人だけが確認済みにでき、中身を変えると確認は外れる。

## 試作（Phase 2）：解析力学「ラグランジュ形式」（AM-17・AM-18）1 単元

| 段 | 中身 | 状態 |
|---|---|---|
| 1 | 共通ブロックの拡張（9 種） | v0.20.1 |
| 2 | 講義 1 本「変分原理からラグランジュ方程式へ」と `#lec=` | v0.20.2（講義は AI 作成・人の確認待ち） |
| 3 | 学習カード 8 枚前後と `#card=`・`#cards=` | v0.20.3（9 枚。AI 作成・人の確認待ち） |
| 4 | 導出 1 項目「停留作用の原理からオイラー＝ラグランジュ方程式」と `#der=` | v0.20.4（AI 作成・人の確認待ち） |
| 5 | 記号微分と計算パネル（`calc`：ラグランジアン → 運動方程式 → ワークベンチ） | 未 |
| 6 | `spinoza.study.v1` と「学ぶ」の入口 | 未 |

完了条件：テストがすべて通り、講義・カード・導出を人が「物理・数学」と「教育」の 2 面で確かめたこと。

## 報告書から変えたこと

- 報告書は「導く」問題を通常の問題 ID にして記録を `log` に入れるとした。しかし v0.18 で、AI が作った新しい問題は人が確認するまで正規の問題データに入れない（`new/` に置く）と決めている。そこで試作では、導出の画面そのものに課題文を持たせ、記録は第 6 段のこの端末だけのキーに入れる。人が問題を確認して取り込んだら、`stages.derive` にその問題 ID を書き、記録を `log` に移す。

- 報告書は導出の各段に `by`（使った法則）を足すとしたが、既存の `derivation` の各段に `reason`（根拠。必須）が既にあるので、それを使い、`by` は足さない。
- 計算パネル `calc` はスキーマには入れたが、表示は第 5 段で足す（それまでは「この版では表示できない要素」）。

## 新しい 9 種のブロック（v0.20.1）

| 型 | 役割 | 必須 |
|---|---|---|
| `definition` | 厳密な定義 | term・text |
| `theorem` | 定理（仮定・結論・証明への参照を分ける） | name・assumptions（1 つ以上）・statement |
| `approximation` | 近似 | what・condition・validity・breakdown |
| `example` | 例・反例（`counter: true`） | title・text |
| `aside` | 補足・発展（畳む。入れ子は不可） | title・blocks |
| `card` | 学習カードの参照（本文に丸写ししない） | ref |
| `quiz` | 理解度チェック（choice・truefalse・expr。expr は問題の答えと同じ書き方で自動採点） | form・prompt・answer・explain |
| `plot` | 操作できるグラフ（`graph.js` の式とスライダー） | exprs・view・alt |
| `calc` | 計算パネル（第 5 段） | op・input・text |

検査：`validateLearnBlocks`（`js/explain/validate.js`）。描画：`blocksHTML`・`mountBlocks`（`js/explain/render.js`）。テスト：`tests/learn_blocks.test.mjs`。

## 講義（v0.20.2）

- データ：`content/lectures/<講義ID>.json`（`spinoza.lecture/1`、スキーマは `learn.schema.json` の `$defs.lecture`）→ `tools/build_app_data.py` の `write_learn` → `data/learn/index.json`（一覧）と `data/learn/lec/<講義ID>.json`（1 本ずつ、`?h=` 付きで読む）。
- 検査：`tools/check_learn.mjs`（スキーマ・ブロックの意味・数式・学習目標ごとの理解度チェック・分野・関連問題・モデル・確認の状態・data/learn の一致）。
- 確認の状態：`ai-draft` → `physics-checked`（物理・数学を人が確認）→ `human-checked`（教育も人が確認）。`review.human` の `physics`・`pedagogy` に人の名前と日付。AI は書かない。
- 画面：`js/learn/lecture.js`（`#lec=<ID>`、`#lec=<ID>/<節ID>`）。入口（「学ぶ」）は第 6 段で作るので、今は URL で開く。
- 講義の記録はまだ取らない（第 6 段）。理解度チェックに答えても学習記録は変わらない（テストで確かめる）。

## 学習カード（v0.20.3）

- データ：`content/cards/<科目>.json`（`spinoza.cards/1`、`$defs.cardFile`）→ `data/learn/cards/<科目>.json`（`?h=` 付き）。一覧は `data/learn/index.json` の `cards`・`cardFiles`・`teaches`（講義 → カード）。
- 検査（`tools/check_learn.mjs`）：ID の重複と解法カードの ID（以前の ID を含む）との衝突、定義・公式・定理・法則には主張の式、定理・法則には仮定、比較には表、理解度チェックは quiz だけ、分野は科目のもの、題・概要に数式を書かない、参照（カード・解法カード・問題・講義・モデル）の存在、前提（requires）の循環、確認の状態。
- 画面：`js/learn/cards.js`（`#card=<ID>`、`#cards=<分野>`・`#cards=<科目>`）。講義の本文の `card` ブロックは、題が入り、開くと概要・主張・意味が出る。
- 解析力学の 9 枚：一般化座標と自由度（概念）・ラグランジアン・作用（定義）・停留作用の原理（法則）・オイラー＝ラグランジュ方程式・循環座標（定理）・作用は最小とは限らない（注意）・ニュートン形式とラグランジュ形式（比較）・平面極座標の自由粒子（例題）。解法カードの `variational-method`・`lagrangian-eom`・`symmetry-reduction` を「問題での使い方」として指す。

## 導出物理（v0.20.4）

- データ：`content/derivations/<導出ID>.json`（`spinoza.derivation/2`、`$defs.derivation`）→ `data/learn/der/<導出ID>.json`（`?h=` 付き）。v0.18 の `content/derivations.json`（`spinoza.derivations/1`、10 項目）と「導出の道筋」の表示はそのまま。ID は重ならないことを検査する。v0.18 の 10 項目を /2 に移すのは Phase 4。
- 項目の中身：導くもの（式と課題文）・出発点（文とカード）・使ってよいもの・使ってはいけないもの（必須）・数学の道具・仮定・方針の問い（pick）・要所の式の問い（key）・ヒント（1〜5 段）・チェックポイント（3〜8 個、必須の印）・完全な導出・解釈・成り立つ範囲・成り立たない場合・特別な場合・次に解く問題（導く・使う・条件を変える・成立条件）・関連。難しさ `dlv` は通常の問題の難易度と別。
- 「導出できた」：方針と要所の式（自動採点）が正しく、必須のチェックポイント（自己評価）をすべてつけたとき。画面でも分けて出す。
- 画面：`js/learn/derivation.js`（`#der=<ID>`）。講義の定理ブロックの「導出物理で自分で導く」から開く。
