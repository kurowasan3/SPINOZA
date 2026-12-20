# SPINOZA で作業するときの決まり

## 作業を始める前に（毎回）

```sh
sh tools/check_repo.sh
```

- 場所・ブランチ・送信先（`git remote -v`）を表示し，ここが SPINOZA で送信先が `https://github.com/kurowasan3/spinoza` であることを確かめる。
- **違っていたら，編集・コミット・送信をしない。** 中身が SPINOZA で送信先だけが違うとき（会話の再開時に旧名 `kurowasan3/butsuriba` に戻ることがある）は `sh tools/check_repo.sh --fix` で直す。
- `kurowasan3/butsuriba` は高校物理アプリ（CELESTIA／ぶつりば）の別のリポジトリ。ここから送ってはいけない。
- 送信の直前には `.githooks/pre-push` が送信先を確かめ，違えば送信を止める（`git config core.hooksPath .githooks`）。
- **通信を伴う git の操作（fetch・pull・push・ls-remote）は `sh tools/git_net.sh <操作> …` を通す**（v0.17〜）。専用の送信先 `spinoza` を使い，操作の直前に毎回 URL を確かめ，違えば止める。作業環境は会話の再開時だけでなく作業の途中でも origin を butsuriba に戻すことがある（v0.16〜v0.17 の間に 3 回）。`gh` は `-R kurowasan3/SPINOZA` を付ける。送信は `.githooks/pre-push` が送信先の名前も確かめ，`spinoza` 以外（`git push origin …` など，ラッパーを通さない送信）は URL が正しくても止める（v0.17.1〜）。**`--no-verify` は使わない**（送信直前の歯止めを飛ばせてしまう。歯止めは手元の保護策で，ラッパーとの二重の確認として運用する）。送信の直前には送信先の名前・URL・ブランチ・HEAD を確かめる。
- 会話を再開したときは，場所・ブランチ・HEAD・作業ツリー（`git status --short`）も確かめる。

## そのほか

- `private/`（出典・出自）と問題管理表の xlsx は公開しない（.gitignore 済み）。
- 人が確認していないものを確認済みにしない。AI の判定は AI と明記する。
- コミットの前にテストを走らせ，終了コードを確かめる：`node tests/run.mjs > log 2>&1; echo rc=$?`
