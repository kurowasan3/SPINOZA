# SPINOZA で作業するときの決まり

## 作業を始める前に（毎回）

```sh
sh tools/check_repo.sh
```

- 場所・ブランチ・送信先（`git remote -v`）を表示し，ここが SPINOZA で送信先が `https://github.com/kurowasan3/spinoza` であることを確かめる。
- **違っていたら，編集・コミット・送信をしない。** 中身が SPINOZA で送信先だけが違うとき（会話の再開時に旧名 `kurowasan3/butsuriba` に戻ることがある）は `sh tools/check_repo.sh --fix` で直す。
- `kurowasan3/butsuriba` は高校物理アプリ（CELESTIA／ぶつりば）の別のリポジトリ。ここから送ってはいけない。
- 送信の直前には `.githooks/pre-push` が送信先を確かめ，違えば送信を止める（`git config core.hooksPath .githooks`）。

## そのほか

- `private/`（出典・出自）と問題管理表の xlsx は公開しない（.gitignore 済み）。
- 人が確認していないものを確認済みにしない。AI の判定は AI と明記する。
- コミットの前にテストを走らせ，終了コードを確かめる：`node tests/run.mjs > log 2>&1; echo rc=$?`
