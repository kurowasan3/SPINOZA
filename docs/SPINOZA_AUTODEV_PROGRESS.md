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

## いま作業中（2026-12-26 夕方に中断した場合）

1. **#11 の訂正は済み**（コミット 8985817，push 済み）：7 問を content から外し new/ のみに。
2. **#12 への merge が途中**（ブランチ v0.18.1-derivation-path，未コミット）：衝突した data/ は作り直し済み（一時置き場の regen.sh＝make_choices・build_app_data・linkage_verdicts --check・suggestion_eval（包み）・make_review_data・audit_gaps・gen_stats）。tests/derivations_test.py は「アプリに出るのは導く問題が公開中の項目だけ（いま 10 中 4）」に直した。全体テスト → `git commit`（merge のコミット）→ push。続けて #15（v0.18.3-text-commands）・#16（v0.18.4-gap-detect）に同じように merge。
3. **Phase 0 の監査はほぼ完成（未追跡のまま作業ツリーにある）**：tools/audit_quality.py・docs/SPINOZA_V019_QUALITY_AUDIT.md・docs/audit/v019/（quality_summary.json・quality_by_stratum.csv・sample_review.json（標本 80 問の判定）・verify_results.json（誤りの独立の検算））。#16 の上に `v0.19.0-quality-audit` ブランチを作ってコミットし，`tests/run.mjs` に `['問題の質の監査（docs/audit/v019/quality_*）が今のデータと合っている', py, ['tools/audit_quality.py', '--check']]` を登録，PR を作る。
   - 監査の結論：院試難関ラベル 20 問中その水準は 5 問。標本 80 問で「発展」以上は 6 問。方針発見（型 A）は 80 問中 1 問。誘導の言い回しは難しいほど多い。院試難関は ME 2.2%・EM 2.4%・WV 2.7%・SR 2.9%（QF 33.6%）。解説の指摘の無い問題は 80 問中 6 問（行間 60・前提の不一致 24・結論だけ 15 など）。
   - **誤りが確定した 5 問**（別の AI の独立の検算）：X-01-005（解説の途中の符号と $A=4\pi^2n_s$）・ME-05-363（$d_1\ge a$ の条件が抜け，(4) の配置が成り立たない。作り直しは人の判断）・AM-01-039（(2) の仕事の符号）・NU-03-036（質量超過のデータ，AME2020 で取り直し）・TD-04-093（条件は狭義の不等号）。PP-03-083 は言葉のあいまいさ，X-01-001 は誤りではない。直し方の下書きを drafts/ に置く（content は人の確認の後）。

## 次にすること（上から）

1. 上の「いま作業中」の 2・3 を終える。
2. 誤りが確定した 5 問の直し方の下書き（drafts/solutions/V019-ERRATA.json），答えを漏らすテーマの全数検査（CM-04-083 の型）。
3. （済み・コミット前）Phase 0 の報告書 `docs/SPINOZA_V019_QUALITY_AUDIT.md`：機械的な数（科目 × 層）と層化標本の判定（ID と根拠つき）。PR はスタックの最上段（v0.18.4-gap-detect の上）に `v0.19.0-quality-audit` として。`tests/run.mjs` に `python3 tools/audit_quality.py --check` を登録。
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
