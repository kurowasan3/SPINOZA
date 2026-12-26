# SPINOZA 自律開発の進捗（AI が書く作業記録）

この記録は Claude Code（AI）が自律開発の続きをするための引き継ぎ。**人の確認・判断を記録したものではない**。
置き場所：ブランチ `autodev-progress`（main には入れない。下書きの PR で見えるようにしている）。

## 再開するときの手順

1. `sh tools/check_repo.sh`（送信先が `https://github.com/kurowasan3/spinoza` か）
2. `sh tools/git_net.sh fetch` のあと `git show spinoza/autodev-progress:docs/SPINOZA_AUTODEV_PROGRESS.md` でこの記録を読む
3. `gh pr list -R kurowasan3/SPINOZA` で PR の状態（マージ済み・レビュー・CI）を確かめ，下の「開いている PR」と食い違えばこの記録を直す
4. 「次にすること」の先頭から続ける。終えたらこの記録を更新して `sh tools/git_net.sh push autodev-progress`

## 決まり（利用者の指示より）

- main への直接の送信・PR のマージ・本番リリースはしない。
- 人が確認していない問題・解説を正規データ（content/）に確認済みとして入れない。教育内容・権利の判断は確定しない。
- 週の使用量：開始時（3%）から +10%（13%）まで。+8%（11%）に達したら新しい大きな作業を始めない。
- 1 件で止まらない：調べる → 優先度を決める → 実装・テスト → 独立レビュー → PR → 次の課題。
- 問題を増やすこと自体を目的にしない。人の確認待ちで，独立して進められる作業まで止めない。

## 開いている PR と依存関係（2026-12-26 時点）

| PR | ブランチ → 向き先 | 内容 | 状態 |
|---|---|---|---|
| #11 | v0.18-derivations → main | v0.18.0 導出問題の体系（導出問題 7 問・derivations.json・問題セット・監査ツール） | CI 通過。人の確認待ち（新しい 7 問・導出の道筋は AI 作成） |
| #12 | v0.18.1-derivation-path → v0.18-derivations | 答えのあとに「導出の道筋」を出す画面・e2e_modes の経路の修正 | CI 通過。**#11 の後** |
| #13 | v0.18.2-guard-flaky → main | server_guard の揺らぎ（同時刻）・e2e_modes の経路（テストだけ） | 独立。どの順でも衝突しない |
| #15 | v0.18.3-text-commands → v0.18.1-derivation-path | v0.18.2：数式の外の \AA が「AA」と出るのを直す・未対応命令のテスト | 独立レビュー（AI）済み。**#12 の後** |
| #14 | autodev-progress → main | この記録（下書き） | **マージしない** |

- マージの順序：#11 → #12 → #15。#13 はいつでもよい（手元で 13→11→12 と 11→12→13 の両方を試して衝突なし）。
- #11 のブランチを消してマージすると，GitHub は #12 の向き先を main に付け替える。v0.18.3 も同様。
- **変更履歴（docs/SPINOZA_CHANGELOG.md）と data/ は生成物・先頭への追記で衝突しやすい。** data/ を作り直す変更や変更履歴を書く変更は，最上段のブランチに積む。main から独立に作るのはテストだけの変更などに限る。

## 終えた作業

- v0.18.0（#11）：解説の深さの監査（tools/audit_depth.py），導出問題 7 問（SymPy・数値で独立に検算，人は未確認），導出の体系 content/derivations.json（10 項目，AI 作成），問題セット col-derivation，行間を埋めた解説の下書き 4 件（drafts/，content には未取り込み）。
- v0.18.1（#12）：導出の道筋の画面。ブラウザでスマホ幅・暗い画面も確認。
- テストの揺らぎ（#13）：server_guard は同時刻の resetAt が原因（アプリは正しい）。e2e_modes は経路の空白（%20）が原因。
- v0.18.2（v0.18.3-text-commands）：SS-07-073 の「AA」→「Å」。tests/text_commands_test.py で全問題の数式の外の命令を確かめる。

## テストの状態

- `node tests/run.mjs --e2e`：#13 のブランチで 56 段すべて通過。#12 のブランチは server_guard の揺らぎ以外通過（#13 で直る）。
- 手元の環境：Python 3.9（tools/suggestion_eval.py は 3.10 の書き方を使うので，Path.write_text の newline を落とす薄い包みで走らせた）。e2e には `npm install --no-save --no-package-lock playwright @electric-sql/pglite` と `npx playwright install chromium` が要る。

## 人の確認が要るもの（保留。これを理由に他を止めない）

- #11 の新しい 7 問（EM-05-290, EM-02-793, SR-01-238, ME-03-334, ME-01-645, AS-02-330, SM-02-351）の物理と表現
- content/derivations.json の 10 項目（結果・仮定・成り立つ範囲・破綻の条件・段の割り振り）
- drafts/solutions/V018-GAPS.json の解説の書き直し 4 件（content に入れるかどうか）

## 次にすること（上から）

1. 解説の行間の機械的な検出（docs/SPINOZA_V018_AUDIT.md §8 の 2）：tools/audit_depth.py に (a) 標準積分を結果だけ書く (b) 適用の細部の省略 (c) 仮定の正当化の欠落 の検出を足し，件数と例を docs/audit/ に出す。直すのは drafts/ に下書きとして。
2. 分類・検索性：検索で 0 件になりやすい語（物理の同義語・表記ゆれ：「ローレンツ変換」「ローレンツ変換式」，「Å」「オングストローム」など）を data/search.json で調べ，辞書（content/tags.json など）で拾えるようにする。
3. スマホ幅での図の読みやすさの点検（v0.17.6 から持ち越し）：data/diagrams.json の図を 375px で描いて，文字が小さすぎるもの・はみ出すものを数える。
4. 導出の体系を 10 → 30 項目に（既存の問題を使う。新しい問題は増やさない方針で）。
