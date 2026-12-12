#!/usr/bin/env python3
"""出典・権利の監査（docs/SPINOZA_DATA_MODEL.md §6）

    python3 tools/audit_rights.py           集計とエラー（エラーがあれば終了コード 1）
    python3 tools/audit_rights.py --works   出典ごとの問題数・許諾の状態も出す（private/provenance.json が要る）

エラー：
- provenance.origin・rights が欠けている
- 出自が derived・imported なのに権利が own（自作ではないのに自作の扱い）
- private/provenance.json に出典がある問題の出自が original
- private/provenance.json の出典の許諾が「不可」（commercialUse=no）なのに、その出典の問題の権利が licensed
private/ が無い環境（配信の CI など）では、公開データだけで調べる。
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from build_dist import COMMERCIAL_RIGHTS  # noqa: E402


def load():
    out = []
    for f in sorted((ROOT / 'content' / 'problems').glob('*.json')):
        if f.name != 'builtin.json':
            out += json.loads(f.read_text(encoding='utf-8'))
    return out


def audit(problems, private=None):
    errs, by = [], Counter()
    priv = (private or {}).get('problems', {})
    works = (private or {}).get('works', {})
    for p in problems:
        pv = p.get('provenance') or {}
        o, r = pv.get('origin'), pv.get('rights')
        by[(o, r)] += 1
        if not o or not r:
            errs.append(f'{p["id"]}: provenance の origin・rights が欠けている')
            continue
        if o in ('derived', 'imported') and r == 'own':
            errs.append(f'{p["id"]}: 出自が {o} なのに権利が own')
        if p['id'] in priv:
            if o == 'original':
                errs.append(f'{p["id"]}: 非公開の出典があるのに出自が original')
            w = works.get(priv[p['id']].get('work'), {})
            if w.get('commercialUse') == 'no' and r == 'licensed':
                errs.append(f'{p["id"]}: 出典「{w.get("title", "?")}」は商用不可なのに権利が licensed')
    commercial = sum(n for (o, r), n in by.items() if r in COMMERCIAL_RIGHTS)
    return errs, by, commercial


def main():
    problems = load()
    pp = ROOT / 'private' / 'provenance.json'
    private = json.loads(pp.read_text(encoding='utf-8')) if pp.exists() else None
    errs, by, commercial = audit(problems, private)
    print(f'問題 {len(problems)}問の出典・権利' + ('' if private else '（private/provenance.json が無いので公開データだけで確認）'))
    for (o, r), n in sorted(by.items(), key=lambda x: -x[1]):
        print(f'  出自 {o or "（なし）"}・権利 {r or "（なし）"}：{n}問')
    print(f'商用版（build_dist.py --commercial）に入る問題：{commercial}問／未確認（unverified）：'
          f'{sum(n for (o, r), n in by.items() if r == "unverified")}問')
    if private and '--works' in sys.argv:
        cnt = Counter(v.get('work') for v in private['problems'].values())
        print('\n出典ごと（問題数・許諾・商用）')
        for wid, n in cnt.most_common():
            w = private['works'].get(wid, {})
            print(f'  {n:5d}  {w.get("license", "?"):10s} {w.get("commercialUse", "?"):8s} {w.get("title", wid)}')
    for e in errs[:30]:
        print('✗', e)
    if len(errs) > 30:
        print(f'…ほか {len(errs) - 30}件')
    sys.exit(1 if errs else 0)


if __name__ == '__main__':
    main()
