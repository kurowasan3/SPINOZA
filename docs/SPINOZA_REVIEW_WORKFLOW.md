# 人による確認の手順（確認ワークベンチ）

解法カードと「問題 ↔ 解法」の結びつきを、**人が**確かめて記録するための手順と仕組み。
関連付けの質の評価は [SPINOZA_LINKAGE_QUALITY.md](SPINOZA_LINKAGE_QUALITY.md)、問題そのものの品質管理は [quality.md](quality.md)。

原則：

- **人の確認を AI の確認で置き換えない。** AI の判定は「AI」と明示して別に数え、確認済みには数えない。確認者が空・AI の名前（ai・claude・gpt など）の記録は、画面でも取り込みでも拒否する。
- **人が確認していないものを確認済みにしない。** 状態（`status`）は手で書かず、確認の記録から毎回計算する。
- **内容が変わったら、その観点の確認は無効になる**（要再確認）。ほかの観点の確認は残る。
- **提案は自動では適用しない。** 人が「適切」「補助」と判定して取り込んだものだけが結びつく。
- カード ID・問題 ID・学習記録の形は変えない。

## 1. 既存の品質確認の仕組み（Phase 1 の調査）

| 対象 | 仕組み | 人か自動か | この段階の前の課題 |
|---|---|---|---|
| 問題 | `verify_math.py`（自動検証）・`crosscheck_answers.py`・`audit_problems.py`・`priority.csv`（[quality.md](quality.md)） | 自動と人を分けて記録 | — |
| 解法カード | `techreview.py`（確認の記録と確認後の変更の検出）・`audit_techniques.py` | 人（12 枚）／自動（28 枚） | 確認が「カード全体で 1 つ」。6 観点に分かれていない |
| 結びつき（分野外） | `linkage_verdicts.py`：2,360 件をカード × 科目で判定 | **AI** | 「妥当」（v0.12 で 1,451 件）に人の確認の経路が無い |
| 結びつき（提案） | `linkage_report.py` の `unlinked.csv`（候補） | 自動 | 候補の質が測られていない |
| 物理図 | `diagrams.json` の `status`（7 枚すべて auto-checked） | 自動 | 人の確認待ち |
| 数式 | `check_katex.cjs`（全数式の描画） | 自動 | — |
| 権利 | `audit_rights.py`・`build_dist.py --commercial` | 人（権利の記入） | — |

確認の画面が無く、記録は CLI（`techreview.py`）だけだった。iPad でも確認できるよう、静的なページ（ワークベンチ）を作り、記録は CSV で受け渡す形にした。

## 2. 解法カードの 6 観点

| 観点（`aspect`） | 名前 | 内容の指紋に入る項目 |
|---|---|---|
| `physics` | 物理的正確性 | meaning・essence・formulas・errors・byField・caution |
| `math` | 数学的正確性 | formulas・essence・steps |
| `conditions` | 適用条件 | conditions・notFor・caution |
| `explanation` | 解法の説明 | name・summary・when・cue・steps |
| `compare` | 他の解法との使い分け | compare・alt・rel・pre・rec・see |
| `pedagogy` | 教育的な分かりやすさ | 内容のすべての項目（tags・weak・examples・status・review・reviewed・autoLink を除く） |

記録は `content/techniques.json` の `review.aspects.<観点>` に `{by, at, result: ok|ng|hold, hash: {項目: 指紋}, note?}`。

観点の状態（`tools/techreview.py` の `aspect_state`）：

| 状態 | 意味 |
|---|---|
| none | 記録なし（未確認） |
| ok | 人が「問題なし」とし、そのあと内容が変わっていない |
| stale | 確認したあとに対象の項目が変わった（**要再確認**。どの項目かも出す） |
| ng / hold | 人が「要修正」「判断保留」とした |
| ai | 確認者が AI の名前（無効。確認済みに数えない） |

カードの状態は記録から計算する（`derived_status`）：

- 6 観点すべて ok → `pedagogy-reviewed`（さらに `review.published` があれば `published`）。**6 観点すべてが確認されるまで、カード全体は確認済みにならない。**
- 物理・数学の 2 観点が ok → `physics-reviewed`
- それ以外 → `auto-checked`（記録上 draft のものは draft）

前の形（カード全体の `review.physics`）の 12 枚は、物理・数学の 2 観点の確認に正確に移した（元の記録は `review.history` に残す）。この 12 枚は今も physics-reviewed で、残り 4 観点は未確認。

## 3. ワークベンチの使い方

開く：配信版の `/review/`（例 `https://kurowasan3.github.io/SPINOZA/review/`）。手元では `python3 -m http.server` で `review/` を開く。
アプリからはリンクしていない・Service Worker は保存しない・検索の対象にしない（`noindex`）。**商用版には入れない。**

1. **確認者**に自分の名前を入れる（空・AI の名前では何も記録されない）。
2. タブを選ぶ。
   - **解法カード**：40 枚の一覧（人の確認の数・要再確認の有無）。カードを選ぶと、内容（式は KaTeX）と 6 観点が出る。観点ごとに「問題なし／要修正／判断保留」とメモ。各観点に、記録済みの確認者・日付・確認後に変わった項目が出る。
   - **関連付け**：AI が「妥当」とした分野外の結びつき（v0.13 で 2,449 件）。問題 ID・問題文の冒頭・分野・カード・結びつきの種類（主／補助）・使ったタグ・AI の理由（AI と明示）。「適切／不適切／主解法ではなく補助解法／判断保留」。科目・カード・状態・語で絞れる。
   - **提案**：主な解法の無い問題への提案（[SPINOZA_LINKAGE_QUALITY.md](SPINOZA_LINKAGE_QUALITY.md)）。候補ごとに根拠の種類・当たった語・印・AI の標本判定。判定は関連付けと同じ 4 つ。
   - **進み具合**：記録済みの人の確認・この端末の未取り込みの判定・AI の判定を、別々の枠で出す。
3. 判定は**この端末**（localStorage）に保存され、「この端末：…（未取り込み）」と表示される。記録済みの確認とは見た目も数も分ける。同じボタンをもう一度押すと取り消し。
4. **CSV を書き出す**。別の端末で続けるときは、その CSV を「CSV を読み込む」で戻せる（AI の名前の行・内容が変わった行は入れない）。
5. CSV を取り込む（リポジトリで）：

```sh
python3 tools/import_reviews.py spinoza-review-2026-12-12.csv --dry-run   # 確かめるだけ
python3 tools/import_reviews.py spinoza-review-2026-12-12.csv             # 取り込む
python3 tools/build_app_data.py && python3 tools/make_review_data.py && python3 tools/gen_stats.py
node tests/run.mjs
```

CSV の列：`kind, card_id, aspect, result, problem_id, technique_id, decision, source, reviewer, date, note, digest`（BOM つき UTF-8。カードの行と関連付けの行が混ざってよい）。

### 取り込みで確かめること（`tools/import_reviews.py`）

- 確認者が人の名前（空・AI の名前は拒否）。日付は YYYY-MM-DD。
- カード・観点・問題・解法が存在する。結果・判定の値が正しい。
- **指紋（digest）が今の内容と一致する。** カードは観点の項目の指紋、関連付けは「問題文・タグ・解法 ID」の指紋。確認したあとに内容が変わっていたら、その行は古いので取り込まない。
- **1 行でも誤りがあれば何も書かない**（一部だけ取り込まれる事故を防ぐ）。
- 関連付けの判定は `content/link_reviews.json`（schema `spinoza.linkReviews/1`）に**追記**する。同じ組は後の判定が有効で、前の判定も残る。

### 取り込んだ判定がアプリに与える影響（`build_app_data.py` の `select_techniques`）

| 判定 | 既存の結びつき（source=link） | 提案（source=suggestion） |
|---|---|---|
| 適切 | 変えない（確定の印） | 足す。その問題に主な解法が無ければ主、あれば補助 |
| 主解法ではなく補助解法 | 結びつきは残し、主から下げる | 補助として足す |
| 不適切 | 外す | 足さない |
| 判断保留 | 変えない | 足さない |

人の判定が無い結びつきは今まで通り。自動の結びつきの順番も変えない。

## 4. 進み具合

<!-- stats:review -->
| 項目（人の確認・記録済みだけ） | 値 |
|---|---|
| 6 観点すべて確認済みのカード | 0 / 40枚 |
| 未確認の観点が残るカード | 40枚（うち内容が変わって要再確認 0枚） |
| 観点ごとの確認済み | 物理 12・数学 12・適用条件 0・説明 0・使い分け 0・教育 0 |
| 関連付け（AI が妥当とした分野外の組） | 確認済み 0 / 2,449件・未確認 2,449・保留 0 |
| 関連付けの判定 | 適切 0・補助 0・不適切 0 |
| 提案への人の判定 | 0件（提案のある問題 3,441問） |
| 確認率の低い科目 | EM 0/394・QM 0/286・AM 0/265・WV 0/233・ME 0/228 |
| 参考：AI の判定（人の確認ではない） | 分野外の組で AI が妥当 2,449件・提案の標本 主な解法 30・補助 25・不適切 29・決められない 1 |
<!-- /stats:review -->

「確認済み」は人の記録だけ。保留は確認済みに数えない。AI の判定は最後の行に「参考」として分けて出す（`python3 tools/gen_stats.py` が `review/data.json` から書く）。

## 5. 安全装置とテスト

| 確かめること | テスト |
|---|---|
| 確認の記録が観点ごとに保存され、状態が記録から計算される | `tests/review_test.py` |
| 人の確認なしに確認済みにならない（AI の名前・名前なし・指紋の違い・1 行でも誤りがあれば何も書かない） | `tests/review_test.py`・`tests/e2e_review.mjs` |
| 内容が変わるとその観点の確認が無効になる（ほかの観点は残る） | `tests/review_test.py` |
| CSV の書き出し → 取り込みの往復（カンマ・引用符を含むメモ、BOM） | `tests/e2e_review.mjs`（画面で判定 → 書き出し → `import_reviews.py --dry-run`） |
| CSV の読み込みで別の端末の続きに戻せる | `tests/e2e_review.mjs` |
| 進み具合が人の記録だけを数え、AI と混ぜない | `tests/review_test.py` |
| 関連付けの判定の反映（不適切は外す・補助は下げる・提案は人の判定でだけ足す） | `tests/review_test.py`・`tests/technique_links_test.py` |
| 問題 ID・カード ID が変わらない | `tests/review_test.py`・`tools/audit_techniques.py` |
| 学習記録の互換 | `tests/store.test.mjs`・`store_edge.test.mjs`・`sync.test.mjs`・`server_guard.test.mjs`（形は変えていない） |
| ライト・ダーク、スマホの幅で横にはみ出さない、CSP の違反なし | `tests/e2e_review.mjs` |
| 商用版に review/ が入らない（通常版には入る） | `tests/data_tools_test.py`・`build_dist.py --commercial` の検査 |
| `review/data.json`・提案の評価が今のデータと合っている | `make_review_data.py --check`・`suggestion_eval.py --check` |

## 6. 互換性

- カード ID・問題 ID は変えていない。`data/techniques.json` に `aspects`・`lastReviewed`・`stale` を足しただけ（`status`・`reviewed` は前と同じ意味）。
- 学習記録（localStorage・同期・サーバー側の検査）の形は変えていない。
- ワークベンチの保存名は `spinoza.review.v1`（アプリの記録とは別）。

## 7. 未解決事項

- 40 枚とも 6 観点の確認が済んでいない（物理・数学だけ済み 12 枚）。関連付け 2,449 件・提案 3,441 問は人の確認がまだ（v0.13 時点）。
- ワークベンチの判定は端末ごとで、取り込むまでデータに入らない（サーバーに保存する仕組みは作っていない。人が CSV を渡して取り込む）。
- 物理図 7 枚の確認は、このワークベンチにはまだ入れていない。
- 「適切」と取り込んだ既存の結びつきは、アプリ上の見た目は変わらない（確定の印は記録だけ）。

## 8. 解説の下書きと新しい問題の確認画面（review/drafts.html）

AI が書いた解説の下書き（`drafts/solutions/V019-EXPL-<n>.json` の 60 問（v0.19.16 時点）と、誤り確定の直し方 `V019-ERRATA.json` の 5 問と，標本の外の検算で見つかった直し方 `V019-ERRATA-2.json`（言い回し 4 問）・`V019-ERRATA-3.json`（問題文 1 問）・`V019-ERRATA-4.json`（言い回し・打ち間違い 3 問）・`V019-ERRATA-5.json`（答えの絶対値の付け忘れ 1 問。答えを直すので人が当てる）。問題文の直しは置き換えの組 `{replaces, text}` の並びでも書ける）を、人が元の問題と並べて読み、採るかどうかを決めるための画面。v0.19.13 から、**AI が作った新しい問題で content/ にまだ入っていないもの**（`new/v018-derivations.json`・`new/v019-designs-es.json`・`new/v019-designs-mw.json`・`new/v019-unguided.json`・`new/v019-unguided-2.json`・`new/v019-unguided-3.json`・`new/v019-thin.json` の 25 問）も同じ画面で確認する。**下書きも、別の AI の判定（`V019-EXPL-review*.json`）も AI のもので、人の確認ではない。** 画面でも「AI の判定（人の確認ではない）」と書いて別の枠に出す。

開く：**手元だけ**。`python3 -m http.server` でリポジトリの直下を配信して `review/drafts.html` を開く。人の確認前の AI の下書き・答えの直しの案・アプリに入っていない新しい問題を含むので，配信版には入れない（`build_dist.py` が `review/drafts.*` を除き，`tests/data_tools_test.py` と `tests/e2e_drafts.mjs` が確かめる）。確認ワークベンチ（`review/index.html`）からはリンクしていない。アプリからもリンクしない・Service Worker は保存しない・`noindex`。商用版には `review/` ごと入らない。

- データ：`python3 tools/make_draft_review_data.py` が `review/drafts.json` を作る（`--check` は古いかどうかだけ。`tests/run.mjs` に入っている）。下書き・判定・元の問題（`content/problems/`）を読むだけで、どれも書き換えない。
- 1 問ごとに：元の問題文・公式の答え・今の解説（とテーマ・段階）／下書き（テーマの案・解説・見つかった問題・AI の検算・退けた指摘。ERRATA は置き換える箇所ごとの直し方）／答え・問題文の問題（`answerIssue`。赤い枠で目立たせる）／AI の判定。広い画面では元の問題と下書きを横に並べ、スマホでは縦に並べる。
- **新しい問題（kind `newproblem`）**：「この問題はまだアプリに入っていない」と示し、テーマ・科目・分野・段階・目安の時間・タグ・問題文・答え・解説・着想・入力の行（答えの照合用）を出す。誘導を外した版は元にした問題の ID（AI の判定の `from`、無ければ設計メモの見出し「（元 …）」）を読み、content/ にある元の問題文と公式の答えを横に並べる。設計メモ（`drafts/designs/*.md`。v0.18 の 7 問は `docs/SPINOZA_V018_AUDIT.md` §5.3）はパスだけ示す。AI の判定は `drafts/designs/*review*.json`（`spinoza.designReview/1`：小問ごとの独立な検算・必ず直すところ・厳密さの指摘・鍵となる考えを渡していないか・段階・元の問題より良くなったか）を同じ黄色の枠「AI の判定（人の確認ではない）」に出す。**v0.18 の 7 問（`new/v018-derivations.json`）には drafts/ に AI の判定のファイルが無い**（画面にもそう出す。検算は `tests/v018_physics_test.py`）。content/ に入った問題は自動で外れる（`warnings.newProblemsAlreadyInContent`）。
- 絞り込み：すべて・解説の下書き・新しい問題（AI 作成）・答え・問題文に問題あり・AI の判定が「直してから」（新しい問題の判定も数える）・未判断。
- 人の判断：**採用・直してから採用・採用しない・保留**とメモ。確認者が空・AI の名前（解法カードと同じ規則）では記録しない。判断はこの端末（localStorage の `spinoza.review.drafts.v1`）に置く。
- **指紋（digest）**：判断した下書きの中身（解説・`answerIssue`・テーマの案。ERRATA は `fix`）の sha256 の先頭 12 文字。下書きが変わると前の判断は「下書きが変わった：判断をやり直す」になり、未判断に数える。元の問題の変更は指紋に入れていない。新しい問題の指紋は `{q, answer, solution, input, level, idea, theme, tags, minutes, field, subject}` の sha256 の先頭 12 文字（問題が変わると判断をやり直す）。新しい問題を加えたときも、下書きの指紋の作り方は変えていない（前の判断はそのまま有効）。
- CSV の列：`kind（draft|newproblem）, problem_id, group, digest, decision（adopt|fix|reject|hold）, reviewer, date, note`（BOM つき UTF-8）。読み込むと別の端末の続きに戻せる。指紋の合わない行・AI の名前の行・知らない ID や判断・種類（kind）が項目と合わない行は入れず、この端末の判断の方が新しい日付なら置き換えず、入れなかった行の数（うち下書きが変わった行の数）を出す。
- **取り込み（v0.19.15〜）**：`python3 tools/import_draft_decisions.py FILE.csv [--dry-run]`、そのあと `python3 tools/build_app_data.py` と `python3 tools/make_draft_review_data.py`。採用（adopt）の行だけ content/ に入れる：解説の下書きは主な解説（とテーマの案。unit・topic も作り直す）を置き換え（人の確認の印がある問題は置き換えず「手で」）、新しい問題は `tools/add_new_problems.py` と同じ変換で足す（検証の印は「未」のまま）。答え・問題文の問題（`answerIssue`）がある下書き・直してから採用（fix）は書かず「手で行うこと」に出す（答え・問題文は人が直す）。誤りの直し方（ERRATA*）は，置き換えの組 `[{replaces, text}]` だけで書かれ，`replaces` が今の解説・問題文にちょうど 1 回あるもの（`V019-ERRATA-2`・`-3`）を機械で置き換え（v0.19.21〜），言葉で箇所を示したもの（`V019-ERRATA`）・答えの直しを含むもの・作り直しの提案・元の文が変わって当たらないもの・答えの検算の印（二重解答・SymPy 等）がある問題の問題文の直しは「手で行うこと」に出す。1 行でも誤り（AI の名前・空の確認者・日付・知らない項目・**指紋が今の中身と合わない**）があれば何も書かない。同じ項目の行が複数なら日付の新しい方。再実行：記録に同じ項目・同じ指紋の採用があれば何もしない（取り込んだあとの人の直しを古い CSV で上書きしない）。
- **人の確認の印（`quality.checks.human`）は変えない。** 採用は「この解説・問題を使ってよい」という判断で、答えを人が検算したことではないため。判断の記録は `content/draft_decisions_log.jsonl` に足す（誰が・いつ・どの指紋の中身を採ったか。消さない）。管理表に反映するには、管理表のある環境で `tools/make_xlsx.py`。
- テスト：`tests/import_draft_decisions_test.py`（取り込み）・`tests/e2e_drafts.mjs`（種類ごとの数と、新しい問題が new/ の 7 ファイルの全問で content/ に無いこと・新しい問題の表示と元にした問題・新しい問題の判断と CSV の往復・全件の数式が描ける・幅 375 で横にはみ出さない・絞り込み・AI の名前を拒否・再読み込みで残る・CSV の往復・古い指紋の行を入れない・ダーク）。
