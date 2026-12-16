#!/usr/bin/env python3
"""学習者に見せる文に，作成時の内部メモ（「原題は…」など）が入っている問題を探す（docs/SPINOZA_SOLUTION_QUALITY.md §7）。

    python3 tools/audit_idea_memos.py           docs/audit/idea_memos.csv を書く
    python3 tools/audit_idea_memos.py --check   書き換えが要るかだけ確かめる（テスト用）

扱うのは「学習者に表示する文として適切か」だけ。参考元との類似性の検証はしない。問題データは書きかえない。

状態の列：
  未対応          まだ何もしていない
  AI下書き        drafts/solutions/*.json に差し替え案がある（人の確認前）
  人確認済み      drafts/solutions/*.json の項目に reviewed（確認者・日付）がある
"""
import csv
import glob
import io
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'audit' / 'idea_memos.csv'
# 作成の経緯を書いた文の目印（標本で確かめた語。「改題」は問題の中身の語としても使うので，文の頭の形だけ）
MEMO = re.compile(r'原題|原問題|元の問題|元問題|原典|^改題|元の設問|原文では')
FIELDS = (('idea', '核となるアイデア'), ('q', '問題文'), ('solution', '解説'), ('answer', '答え'))


def load(root=ROOT):
    items = []
    for f in sorted((root / 'new').glob('import*.json')):
        batch = 'v0.13' if f.name.startswith('import2-') else 'v0.7'
        for x in json.loads(f.read_text(encoding='utf-8')):
            items.append((batch, x))
    return items


def draft_states(root=ROOT):
    st = {}
    for f in sorted((root / 'drafts' / 'solutions').glob('*.json')):
        for it in json.loads(f.read_text(encoding='utf-8')).get('items', []):
            if it.get('idea'):
                st[it['id']] = '人確認済み' if it.get('reviewed') else 'AI下書き'
    return st


def sentences(t):
    return [s.strip() for s in re.split(r'(?<=[．。])', t) if s.strip()]


def build(root=ROOT):
    st = draft_states(root)
    rows = []
    for batch, x in load(root):
        for key, name in FIELDS:
            hit = [s for s in sentences(x.get(key) or '') if MEMO.search(s)]
            if hit:
                rows.append([x['id'], batch, name, ' ／ '.join(hit)[:200], st.get(x['id'], '未対応') if key == 'idea' else '未対応'])
    rows.sort(key=lambda r: (r[1] != 'v0.13', r[0], r[2]))
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator='\r\n')
    w.writerow(['問題ID', '取り込み', '欄', '該当する文', '状態（未対応/AI下書き/人確認済み）'])
    w.writerows(rows)
    return '﻿' + buf.getvalue(), rows


def main():
    text, rows = build()
    if '--check' in sys.argv:
        if not OUT.exists() or OUT.read_bytes().decode('utf-8') != text:
            sys.exit('docs/audit/idea_memos.csv が古い：python3 tools/audit_idea_memos.py')
        print('内部メモの一覧は最新')
        return
    OUT.write_text(text, encoding='utf-8', newline='')
    from collections import Counter
    print(len({r[0] for r in rows}), '問', dict(Counter((r[1], r[2]) for r in rows)), dict(Counter(r[4] for r in rows)))


if __name__ == '__main__':
    main()
