#!/bin/sh
# 作業を始める前に、ここが SPINOZA のリポジトリで、送信先が kurowasan3/spinoza であることを確かめる。
#   sh tools/check_repo.sh          確かめるだけ（違えば終了コード 1）
#   sh tools/check_repo.sh --fix    中身が SPINOZA なら、送信先を kurowasan3/spinoza に直す
# 背景：会話の再開時に作業環境が整えられ、送信先が旧名の kurowasan3/butsuriba（高校物理アプリ）に戻ることがある。
EXPECTED='https://github.com/kurowasan3/spinoza'
top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo 'git のリポジトリの中ではありません'; exit 1; }
cd "$top" || exit 1
echo "場所：$top"
echo "ブランチ：$(git branch --show-current)"
git remote -v
if ! head -1 README.md 2>/dev/null | grep -q 'SPINOZA'; then
  echo '中止：README が SPINOZA ではありません（別のリポジトリ）。編集・コミット・送信をしないでください。'
  exit 1
fi
url=$(git remote get-url origin 2>/dev/null)
case "$url" in
  "$EXPECTED"|"$EXPECTED.git") echo 'OK：SPINOZA のリポジトリで、送信先は kurowasan3/spinoza'; exit 0 ;;
esac
if [ "$1" = "--fix" ]; then
  git remote set-url origin "$EXPECTED" && echo "送信先を直しました：$url → $EXPECTED" && exit 0
fi
echo "中止：送信先が $url です（SPINOZA は $EXPECTED）。sh tools/check_repo.sh --fix で直してから作業してください。"
exit 1
