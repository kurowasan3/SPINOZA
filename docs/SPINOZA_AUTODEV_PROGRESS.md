# SPINOZA 自律開発の進捗（AI が書く作業記録）

この記録は Claude Code（AI）が自律開発の続きをするための引き継ぎ。**人の確認・判断を記録したものではない**。
置き場所：ブランチ `autodev-progress`（main には入れない。下書きの PR #14 で見えるようにしている）。

## 再開するときの手順

1. `sh tools/check_repo.sh`（送信先が `https://github.com/kurowasan3/spinoza` か）
2. `sh tools/git_net.sh fetch` のあと `git show spinoza/autodev-progress:docs/SPINOZA_AUTODEV_PROGRESS.md` でこの記録を読む
3. `gh pr list -R kurowasan3/SPINOZA` で PR の状態（マージ済み・レビュー・CI）を確かめ，下の表と食い違えばこの記録を直す
4. 「次にすること」の先頭から続ける。区切りごとにこの記録を更新して `sh tools/git_net.sh push autodev-progress`
5. 使用量：`get_usage` の Weekly。開始時 3%。13% が上限，11% で新しい大きな作業を始めない

## 利用者の指示（要点）

- 2026-12-26（2 回目）「全面的品質改善計画」：最優先は (1) 難易度の幅（難関院試レベルの不足），(2) 人が設計したような非自明な発想・捻りの不足と，それに耐える解説の論理性。Phase 0 監査 → 1 難易度体系の再設計（6 層・8 観点）→ 2 問題設計（A〜I の型）→ 3 解説の全面改善 → 4 既存の分類（維持・改訂・発展化・置換・新規）→ 5 検証 → 6 評価指標。ラベルだけ上げる・数値だけ変える・長文化は解決とみなさない。
- 新しい問題は正規のデータと分けて管理し，採用は人の確認の後。`quality.checks.human` などを AI が変えない。
- main への直接の送信・マージをしない。学習記録・問題 ID を壊さない。週の使用量 10% 以内。1 件で止まらない。

## 開いている PR と依存関係（2026-12-26 時点）

| PR | ブランチ → 向き先 | 内容 | 状態 |
|---|---|---|---|
| #11 | v0.18-derivations → main | v0.18.0 導出問題の体系。**新しい 7 問は new/ に置き content からは外した（作業中のコミット，下記）** | CI 通過（外す前） |
| #12 | v0.18.1-derivation-path → v0.18-derivations | 答えのあとの「導出の道筋」 | #11 の後 |
| #15 | v0.18.3-text-commands → v0.18.1-derivation-path | \AA の表示・未対応命令のテスト | #12 の後 |
| #16 | v0.18.4-gap-detect → v0.18.3-text-commands | 解説の行間の候補（tools/audit_gaps.py） | #15 の後 |
| #13 | v0.18.2-guard-flaky → main | テストの揺らぎ 2 件（テストだけ） | 独立。どの順でも衝突しない |
| #14 | autodev-progress → main | この記録（下書き） | **マージしない** |

- マージの順：#11 → #12 → #15 → #16。#13 はいつでも。
- data/・変更履歴は衝突しやすいので，data を作り直す変更は最上段に積む。

## いま作業中（2026-12-26 の時点で中断した場合）

1. **#11 の訂正（ブランチ v0.18-derivations，未コミット）**：content/problems/*・tests/golden/ids.txt を main と同じに戻し，7 問は new/v018-derivations.json のみ。new/src_derivations.py は問題セットを公開中の問題だけにする。tests/derivations_test.py は「new/ にあって content に無い ID」を確認待ちとして許す。生成物を作り直し済み。README・変更履歴・V018 監査の記述を直した。全体テスト（一時置き場 scratchpad/t12.log）の結果を見てからコミット → push → #12・#15・#16 に順に `git merge`（data/ の衝突は作り直しで解く）。見えるようになる導出の項目は 10 中 4。
2. **Phase 0 の監査（ブランチ未作成，作業ツリーに未追跡）**：`tools/audit_quality.py`（新）と `docs/audit/v019/quality_summary.json`・`quality_by_stratum.csv`。層化標本 80 問（科目 × 基礎標準／演習／院試／院試難関 から 1 問，種 19）を AI のサブエージェント 4 体が 6 層・8 観点・設計の型・解説の問題・正しさ・維持／改訂／発展化／置換で判定中。結果は一時置き場の review_out/part_*.json（消えるので，docs/audit/v019/sample_review.json に移す）。
   - 監査の主な数（機械的な目安）：17,974 問。院試 33.9%・院試難関 5.9%。院試難関の割合は科目でばらつく（ME 2.2%・EM 2.4%・WV 2.7%・SR 2.9% ↔ QF 33.6%）。概念の接続（解法カードの群 ≥2）は院試 20.9% → 院試難関 11.7% と下がる。誘導の言い回しは難易度とともに増える（基礎 0.19 → 院試難関 0.62）。代入型の目安は基礎 26.8% → 院試難関 1.4%。問題文の近い重複は 1 組（PM-02-035／PM-02-040，Jaccard 0.63）。

## 次にすること（上から）

1. 上の「いま作業中」の 1 を終える（テスト → コミット → スタックへの merge → push）。
2. Phase 0 の報告書 `docs/SPINOZA_V019_QUALITY_AUDIT.md`：機械的な数（科目 × 層）と層化標本の判定（ID と根拠つき）。PR はスタックの最上段（v0.18.4-gap-detect の上）に `v0.19.0-quality-audit` として。`tests/run.mjs` に `python3 tools/audit_quality.py --check` を登録。
3. Phase 1：難易度体系の再設計（6 層：基礎・標準・応用・発展・院試難関・研究準備，8 観点 0〜3）。既存の level は変えず，`docs/SPINOZA_DIFFICULTY_V2.md` に定義と判定の手順，標本 80 問の判定で較正。ラベルの付け替えは人の判断（提案だけ）。
4. Phase 2〜4：院試難関が手薄な ME・EM・WV・SR で，誘導の強い院試難関の問題の「誘導を外した版」・条件変更型・逆問題型などを設計。**新しい問題は new/（または drafts/problems/）に置き，content には入れない**。独立した検算（SymPy・数値）を付ける。既存の問題との類似を調べて「何が新しいか」を書く。
5. 解説の改善：tools/audit_gaps.py の候補（#16）と標本の判定から，改訂の下書きを drafts/solutions/ に。
6. 後回し：検索の同義語（「ハイゼンベルグ」0 件・「相対性理論」0 件・「キルヒホフ」1 件など。catalog.js の searchProblems で語の言い換えを試す。調べた結果は会話のみで未実装），スマホ幅の図の点検。

## 人の確認が要るもの（保留。これを理由に他を止めない）

- new/v018-derivations.json の 7 問（EM-05-290, EM-02-793, SR-01-238, ME-03-334, ME-01-645, AS-02-330, SM-02-351）
- content/derivations.json の 10 項目
- drafts/solutions/V018-GAPS.json の解説の書き直し 4 件
- 難易度ラベルの付け替えの提案（Phase 1 の後）

## テストの状態

- #13 のブランチ：`node tests/run.mjs --e2e` 56 段すべて通過。
- #16（スタック最上段）：60 段中 59 段通過。落ちたのは server_guard の既知の揺らぎ（#13 で修正済み）。
- 手元の環境：Python 3.9（suggestion_eval.py は Path.write_text の newline を落とす薄い包み（一時置き場の se.py。中身は Path.write_text を newline 付きの open で置き換えて runpy で走らせるだけ） で走らせる）。e2e には playwright と @electric-sql/pglite（node_modules に入れてある，未追跡）。
