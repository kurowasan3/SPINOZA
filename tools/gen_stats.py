#!/usr/bin/env python3
"""README・docs の数値を実データから作る（手で書いた数値と食い違わないように）

    python3 tools/gen_stats.py           README.md と docs の <!-- stats:… --> の間を書き換える
    python3 tools/gen_stats.py --check   書き換えが要るかだけ確かめる（テスト用。要るなら終了コード 1）

差し込み先：ファイルの中の
    <!-- stats:NAME -->
    （ここが生成した内容に置き換わる）
    <!-- /stats:NAME -->
NAME は summary（README 向けの短い表）・techniques（解法カードの状態の表）・linkage（関連付けの表）・diagrams（物理図の一覧）。
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TARGETS = ['README.md', 'docs/SPINOZA_TECHNIQUE_AUDIT.md', 'docs/SPINOZA_LINKAGE_AUDIT.md', 'docs/SPINOZA_CONTENT_ROADMAP.md',
           'docs/SPINOZA_ROADMAP.md', 'docs/techniques.md']
STATUS_JA = {'draft': '下書き', 'auto-checked': '自動検査済み（人の確認待ち）', 'physics-reviewed': '物理・数学を人が確認',
             'pedagogy-reviewed': '教育面も人が確認', 'published': '公開'}
CAT_JA = {'principle': 'A 法則・原理', 'technique': 'B 問題解決', 'math': 'C 数学', 'domain': 'D 分野固有'}


def facts():
    idx = json.loads((ROOT / 'data' / 'index.json').read_text(encoding='utf-8'))
    tax = json.loads((ROOT / 'content' / 'taxonomy.json').read_text(encoding='utf-8'))
    T = json.loads((ROOT / 'content' / 'techniques.json').read_text(encoding='utf-8'))
    D = {t['id']: t for t in json.loads((ROOT / 'data' / 'techniques.json').read_text(encoding='utf-8'))['techniques']}
    probs = []
    for f in sorted((ROOT / 'content' / 'problems').glob('*.json')):
        probs += json.loads(f.read_text(encoding='utf-8'))
    dg = json.loads((ROOT / 'content' / 'diagrams.json').read_text(encoding='utf-8'))['diagrams'] if (ROOT / 'content' / 'diagrams.json').exists() else []
    linked = {i for d in D.values() for i in d['ids']}
    main = {i for d in D.values() for i in d['main']}
    sys.path.insert(0, str(ROOT / 'tools'))
    import techreview as TR
    from build_dist import COMMERCIAL_RIGHTS
    rights = Counter((p.get('provenance') or {}).get('rights') for p in probs)
    lk = ROOT / 'docs' / 'audit' / 'linkage'
    ver = {}
    if (lk / 'suspect_verdicts.csv').exists():
        import csv
        with open(lk / 'suspect_verdicts.csv', encoding='utf-8-sig') as f:
            ver = Counter(r['判定'] for r in csv.DictReader(f))
    return {
        'n': len(idx['problems']), 'subjects': len(tax['subjects']), 'fields': len(idx['fields']),
        'levels': Counter(e['lv'] for e in idx['problems']),
        'cards': T['techniques'], 'groups': len(T['groups']), 'D': D, 'linked': len(linked), 'main': len(main),
        'stale': {t['id']: TR.stale_fields(t) for t in T['techniques'] if TR.stale_fields(t)},
        'rights': rights, 'commercial': sum(n for r, n in rights.items() if r in COMMERCIAL_RIGHTS),
        'diagrams': dg, 'verdicts': ver,
    }


def pct(a, b):
    return f'{a / b * 100:.1f}%'


def render(name, F):
    n = F['n']
    if name == 'summary':
        st = Counter(t.get('status') for t in F['cards'])
        lv = F['levels']
        return '\n'.join([
            '| 項目 | 値 |', '|---|---|',
            f'| 問題 | {n:,}問（{F["subjects"]}科目・{F["fields"]}分野） |',
            f'| 難易度別 | 基礎 {lv[0]:,}・標準 {lv[1]:,}・演習 {lv[2]:,}・院試 {lv[3]:,}・院試難関 {lv[4]:,} |',
            f'| 解法カード | {len(F["cards"])}枚（' + '・'.join(f'{STATUS_JA[k]} {st[k]}' for k in STATUS_JA if st[k]) + '） |',
            f'| 解法に結びつく問題 | {F["linked"]:,}問（{pct(F["linked"], n)}）・うち主な解法がある {F["main"]:,}問（{pct(F["main"], n)}） |',
            f'| 物理図 | {len(F["diagrams"])}枚（式から生成。人の確認待ち {sum(1 for d in F["diagrams"] if d["status"] == "auto-checked")}枚） |',
            f'| 権利 | 自作 {F["rights"]["own"]:,}問・未確認 {F["rights"]["unverified"]:,}問（商用版に入るのは {F["commercial"]:,}問） |',
        ])
    if name == 'techniques':
        rows = ['| 分類 | 解法カード | 状態 | 主な解法として結びつく問題 | 確認のあとに変わった項目 |', '|---|---|---|---|---|']
        for t in sorted(F['cards'], key=lambda t: (list(CAT_JA).index(t['category']), t['group'])):
            rows.append(f'| {CAT_JA[t["category"]]} | {t["name"]}（`{t["id"]}`） | {STATUS_JA.get(t.get("status"), "?")} | {len(F["D"][t["id"]]["main"])} | '
                        + ('・'.join(F['stale'].get(t['id'], [])) or '—') + ' |')
        return '\n'.join(rows)
    if name == 'linkage':
        v = F['verdicts']
        return '\n'.join([
            '| 項目 | 値 |', '|---|---|',
            f'| 結びつく問題 | {F["linked"]:,}問（{pct(F["linked"], n)}） |',
            f'| 主な解法（Primary）がある問題 | {F["main"]:,}問（{pct(F["main"], n)}） |',
            f'| 主な解法の無い問題 | {n - F["main"]:,}問 |',
            '| 分野が外れた自動の結びつきの判定（累計） | ' + '・'.join(f'{k} {c:,}件' for k, c in v.most_common()) + ' |',
        ])
    if name == 'diagrams':
        rows = ['| 図 | 種類 | 関連する解法カード | 関連問題 | 状態 |', '|---|---|---|---|---|']
        for d in F['diagrams']:
            rows.append(f'| {d["title"]}（`{d["id"]}`） | {d["type"]} | {"・".join(d["techniques"])} | {"・".join(d["problems"])} | {STATUS_JA.get(d["status"], d["status"])} |')
        return '\n'.join(rows)
    raise SystemExit(f'不明な stats：{name}')


def main():
    F = facts()
    stale = []
    for rel in TARGETS:
        p = ROOT / rel
        if not p.exists():
            continue
        s = p.read_text(encoding='utf-8')
        new = re.sub(r'(<!-- stats:([a-z]+) -->)\n(?:.*?\n)?(<!-- /stats:\2 -->)', lambda m: m.group(1) + '\n' + render(m.group(2), F) + '\n' + m.group(3), s, flags=re.S)
        if new != s:
            stale.append(rel)
            if '--check' not in sys.argv:
                p.write_text(new, encoding='utf-8')
    if '--check' in sys.argv:
        if stale:
            sys.exit(f'docs の数値が実データと違う：{", ".join(stale)} → python3 tools/gen_stats.py')
        print('docs の数値は実データと一致')
    else:
        print(f'書き換えたファイル：{", ".join(stale) or "なし"}')


if __name__ == '__main__':
    main()
