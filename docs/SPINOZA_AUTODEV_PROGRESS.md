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
| #11 | v0.18-derivations → main | v0.18.0 導出問題の体系。新しい 7 問は new/ に置き content からは外した | 外した後の CI は未確認 |
| #12 | v0.18.1-derivation-path → v0.18-derivations | 答えのあとの「導出の道筋」 | #11 の後 |
| #15 | v0.18.3-text-commands → v0.18.1-derivation-path | \AA の表示・未対応命令のテスト | #12 の後 |
| #16 | v0.18.4-gap-detect → v0.18.3-text-commands | 解説の行間の候補（tools/audit_gaps.py） | #15 の後 |
| #13 | v0.18.2-guard-flaky → main | テストの揺らぎ 2 件（テストだけ） | 独立。どの順でも衝突しない |
| #17 | v0.19.0-quality-audit → v0.18.4-gap-detect | Phase 0 問題の質の全面監査（誤り確定 5 問） | 全体テスト通過。**#16 の後** |
| #18 | v0.19.1-errata → v0.19.0-quality-audit | 誤り確定 5 問の直し方の下書き（drafts/，content 不変）・テーマの答え漏れ 604 問の検出 | **#17 の後** |
| #19 | v0.18.5-safe-area → main | ホーム画面のアプリで中断の × が上部バーに隠れる不具合（.player-top を sticky に）。実機未確認 | 独立。sw.js の版の 1 行が #11 と衝突（大きい方を残す） |
| #20 | v0.19.2-difficulty → v0.19.1-errata | Phase 1 難易度体系 v2 の提案（6 層 × 8 観点，較正 68/80 は同じ標本で甘め） | **#18 の後** |
| #21 | v0.19.3-designs → v0.19.2-difficulty | 新しい問題 6 問（ME 2・WV 1・EM 2・SR 1，型 C・D・F）を new/ に。独立の検算・別の AI の解き直し | **#20 の後** |
| #22 | v0.19.4-explanations → v0.19.3-designs | 解説の改善の下書き 10 問（drafts/，content 不変）。別の AI の判定 9 採用・1 修正済み | **#21 の後** |
| #23 | v0.18.6-search-variants → main | 検索の言い換え（表記の揺れ・かなの種類・英語の物理用語）。索引・データは不変 | 独立。sw.js の版（v0.17.9）が #11・#19 と衝突 |
| #24 | v0.19.5-unguided → v0.19.4-explanations | 誘導を外した版 3 問（EM-02-795・PM-07-067・SR-04-089）を new/ に。全体テスト 68 段通過 | **#22 の後** |
| #14 | autodev-progress → main | この記録（下書き） | **マージしない** |

- マージの順：#11 → #12 → #15 → #16 → #17 → #18 → #20 → #21 → #22 → #24。#19 は独立（main から）。#13 はいつでも。
- data/・変更履歴は衝突しやすいので，data を作り直す変更は最上段に積む。

## 状態（2026-12-26 夜）

- 7 問を正規のデータから外す訂正を #11 に入れ，#12・#15・#16 に merge 済み（いずれも push 済み）。アプリに出る導出の道筋は 10 項目中 4。
- Phase 0 の監査は #17（v0.19.0-quality-audit → v0.18.4-gap-detect）。全体テスト 61 段すべて通過。
- スタック（#11〜#16）の全体テストは server_guard の既知の揺らぎだけが落ちる（#13 で修正）。

## 次にすること（上から）

**使用量**：週の使用量は開始時 3% → 9%（2026-12-26 夜）。上限 13%，新しい大きな作業は 11% で止める。サブエージェントを使う設計・検算の 1 周期で約 2% 使う。**次の週（2026-12-28 21:00 UTC にリセット）までは小さな作業だけ**にする。

1. 小さな作業（サブエージェントなし）：
   - ~~スマホ幅の図の点検~~（2026-12-26 済み・直すところ無し）：幅 375px で物理図 7 枚すべて（解法カードの #tdiag）を測った。はみ出し 0，図の幅 317px，図の中の文字の最小 10.0px（infinite-well-levels）。問題画面のグラフの面もはみ出し 0（描画 347px）。問題は図を持たない（図は content/diagrams の 7 枚だけ）。
   - CI の状態の確認と PR の説明の更新（#11・#12 は 2026-12-26 に訂正の注記を追加済み）
2. 週がリセットした後：
   - 解説の改善の下書きの続き（sample_review.json の残り 16 問，audit_gaps の候補）
   - 誘導を外した版の続き（guided_away の残り）
   - 新しい問題の設計の続き（手薄な科目，型 A・C・D・F）。各周期で「設計 → 別の AI の解き直し → 直す → テスト → PR」

## 人の確認が要るもの（保留。これを理由に他を止めない）

- new/v018-derivations.json の 7 問（EM-05-290, EM-02-793, SR-01-238, ME-03-334, ME-01-645, AS-02-330, SM-02-351）
- content/derivations.json の 10 項目
- drafts/solutions/V018-GAPS.json の解説の書き直し 4 件
- 難易度ラベルの付け替えの提案（Phase 1 の後）
- drafts/solutions/V019-ERRATA.json の 5 問（NU-03-036 の質量は AME の原典で確認，ME-05-363 は作り直すかの判断）
- 難易度 v2 の規則と quality.difficulty のスキーマ変更（#20）
- 新しい問題 6 問を content に入れるか（#21。ME-02-387 は既知のモデル，EM-05-291 は有名な話題）
- 解説の下書き 10 問を content に反映するか（#22）
- 誘導を外した版 3 問を content に入れるか，元の問題と並べるか置き換えるか（#24）
- テーマの答え漏れ 604 問（docs/audit/v019/theme_leak.csv）を直すか

## テストの状態

- #13 のブランチ：`node tests/run.mjs --e2e` 56 段すべて通過。
- #16（スタック最上段）：60 段中 59 段通過。落ちたのは server_guard の既知の揺らぎ（#13 で修正済み）。
- 手元の環境：Python 3.9（suggestion_eval.py は Path.write_text の newline を落とす薄い包み（一時置き場の se.py。中身は Path.write_text を newline 付きの open で置き換えて runpy で走らせるだけ） で走らせる）。e2e には playwright と @electric-sql/pglite（node_modules に入れてある，未追跡）。
