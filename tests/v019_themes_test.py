"""テーマの言い換え案（drafts/themes/V019-THEMES.json，AI の下書き・人の確認前）の形を確かめる

- 問題 ID が正規のデータにあり，theme_leak.csv で答え漏れと判定された問題である
- 案が漏れていた値を含まない（tools/audit_theme_leak.py と同じ見方の簡単な版：文字列として含まない）
- status は ai-draft のまま
"""
import csv
import glob
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
bad = []


def ok(c, m):
    print(('✓ ' if c else '✗ ') + m)
    if not c:
        bad.append(m)


P = {p['id']: p for f in glob.glob(str(ROOT / 'content' / 'problems' / '*.json')) for p in json.load(open(f, encoding='utf-8'))}
leak = {r['id'] for r in csv.DictReader(open(ROOT / 'docs' / 'audit' / 'v019' / 'theme_leak.csv', encoding='utf-8'))}
d = json.load(open(ROOT / 'drafts' / 'themes' / 'V019-THEMES.json', encoding='utf-8'))
ok('AI' in d['note'] and '未適用' in d['note'], 'AI の下書きで未適用と書いてある')
for it in d['items']:
    i, t = it['id'], it['themeProposal']
    ok(i in P and i in leak, f'{i}：正規のデータにあり，答え漏れの候補')
    ok(it['status'] == 'ai-draft', f'{i}：status は ai-draft')
    hit = [x for x in it['leaked'] if x in t]
    ok(not hit and t != P[i]['theme'], f'{i}：案に漏れていた値が無い' + (f'（{hit}）' if hit else ''))
print('✓ すべて通過' if not bad else f'✗ {len(bad)} 件')
sys.exit(1 if bad else 0)
