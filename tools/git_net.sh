#!/bin/sh
# 通信を伴う git の操作（fetch・pull・push・ls-remote）は、すべてこれを通す（v0.17〜）。
#   sh tools/git_net.sh fetch
#   sh tools/git_net.sh push <ブランチ>[:<送信先のブランチ>]
#   sh tools/git_net.sh ls-remote [<参照>]
#   sh tools/git_net.sh pull --ff-only <ブランチ>
#
# 背景：作業環境が .git/config の origin を旧名 kurowasan3/butsuriba（高校物理アプリ、別のプロジェクト）に書き戻すことがある。
#   会話の再開時だけでなく、作業の途中でも起きた（v0.16〜v0.17 の間に 3 回）。
# 対策：通信には origin を使わず、専用の名前 spinoza の送信先を使う。操作の直前に毎回、
#   ①ここが SPINOZA の中身であること（README）②送信先 spinoza の URL が kurowasan3/spinoza であること を確かめ、
#   違えば操作をしない（終了コード 1）。spinoza が無ければ作る。URL が違っていても自動では直さない（人が調べる）。
#   取ってきた記録は refs/remotes/spinoza/* に入るので、origin が butsuriba のときに取った記録と混ざらない。
EXPECTED='https://github.com/kurowasan3/spinoza'
REMOTE=spinoza
top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo '中止：git のリポジトリの中ではありません' >&2; exit 1; }
cd "$top" || exit 1
head -1 README.md 2>/dev/null | grep -q 'SPINOZA' || { echo '中止：README が SPINOZA ではありません（別のリポジトリ）' >&2; exit 1; }
cmd="$1"
case "$cmd" in
  fetch|push|ls-remote|pull) shift ;;
  *) echo "使い方：sh tools/git_net.sh fetch|push|ls-remote|pull [引数]（$cmd は通しません）" >&2; exit 2 ;;
esac
if ! git remote get-url "$REMOTE" >/dev/null 2>&1; then
  git remote add "$REMOTE" "$EXPECTED" || exit 1
  echo "送信先 $REMOTE を作りました：$EXPECTED" >&2
fi
for kind in '' '--push'; do
  url=$(git remote get-url $kind "$REMOTE")
  case "$url" in
    "$EXPECTED"|"$EXPECTED.git") ;;
    *) echo "中止：送信先 $REMOTE の URL${kind:+（送信用）}が $url です（$EXPECTED のはず）。git の操作をしません。" >&2; exit 1 ;;
  esac
done
# origin が戻されていたら知らせる（通信には使わないので止めない。CLAUDE.md の確認のために直すときは check_repo.sh --fix）
o=$(git remote get-url origin 2>/dev/null)
case "$o" in "$EXPECTED"|"$EXPECTED.git"|'') ;; *) echo "注意：origin が $o に戻されています（この操作は $REMOTE を使います）" >&2 ;; esac
echo "→ git $cmd $REMOTE $*（$EXPECTED）" >&2
exec git "$cmd" "$REMOTE" "$@"
