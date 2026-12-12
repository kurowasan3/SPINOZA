#!/usr/bin/env python3
"""解法カードの確認の状態（docs/SPINOZA_TECHNIQUE_AUDIT.md §2）

    python3 tools/techreview.py                       状態の一覧（確認後に変わった項目も）
    python3 tools/techreview.py ID… --physics --by 名前 [--at 2026-12-12]   人が物理・数学を確認した、を記録
    python3 tools/techreview.py ID… --pedagogy --by 名前                    人が教育面を確認した、を記録
    python3 tools/techreview.py ID… --publish                               公開（physics・pedagogy の両方が済んでいるときだけ）

status（低い順）：
  draft              書きかけ。自動検査も通っていない
  auto-checked       Schema・参照・KaTeX などの自動検査が通った（人は確認していない）
  physics-reviewed   人が物理・数学の正確さを確認した（AI の確認だけではこの状態にしない）
  pedagogy-reviewed  さらに人が教育面（粒度・手順・誤りの例・使い分け）を確認した
  published          両方の確認が済み、公開版として扱う
reviewed（lemma.techniques/2 からの項目）は「physics-reviewed 以上」と同じ値にそろえる（互換のため残す）。

人が確認したときの内容の指紋（項目ごとの短いハッシュ）を review に残し、その後に変わった・増えた項目を
「要再確認」として出す。結びつきのための項目（tags・weak・examples）と状態の項目は指紋に含めない。
"""
import hashlib
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATUSES = ['draft', 'auto-checked', 'physics-reviewed', 'pedagogy-reviewed', 'published']
NOT_CONTENT = {'tags', 'weak', 'examples', 'status', 'review', 'reviewed', 'autoLink'}


def rank(status):
    return STATUSES.index(status) if status in STATUSES else -1


def fingerprint(card):
    """内容の項目ごとの指紋（並びは項目名の順）"""
    return {k: hashlib.sha1(json.dumps(v, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()[:10]
            for k, v in sorted(card.items()) if k not in NOT_CONTENT}


def stale_fields(card):
    """人が物理の確認をしたあとに、変わった・増えた・消えた項目（確認していなければ空）"""
    snap = ((card.get('review') or {}).get('physics') or {}).get('hash')
    if not snap:
        return []
    now = fingerprint(card)
    return sorted(k for k in set(now) | set(snap) if now.get(k) != snap.get(k))


def problems(card):
    """状態の矛盾（検査用）"""
    errs, st, rv = [], card.get('status'), card.get('review') or {}
    if st is None:
        return []   # status の無い旧形式（reviewed だけ）は互換として認める
    if st not in STATUSES:
        return [f'status「{st}」は {"・".join(STATUSES)} のどれか']
    if bool(card.get('reviewed')) != (rank(st) >= rank('physics-reviewed')):
        errs.append(f'reviewed（{card.get("reviewed")}）と status（{st}）が合わない')
    if rank(st) >= rank('physics-reviewed') and not (rv.get('physics') or {}).get('by'):
        errs.append(f'status が {st} なのに、人の物理の確認の記録（review.physics.by）が無い')
    if rank(st) >= rank('pedagogy-reviewed') and not (rv.get('pedagogy') or {}).get('by'):
        errs.append(f'status が {st} なのに、人の教育面の確認の記録（review.pedagogy.by）が無い')
    for k in ('physics', 'pedagogy'):
        by = (rv.get(k) or {}).get('by', '')
        if by and by.lower() in ('ai', 'claude', 'auto', 'gpt'):
            errs.append(f'review.{k}.by が「{by}」：AI の確認は人の確認として記録しない')
    return errs


def main():
    p = ROOT / 'content' / 'techniques.json'
    doc = json.loads(p.read_text(encoding='utf-8'))
    args = sys.argv[1:]
    ids = [a for a in args if not a.startswith('--') and (args.index(a) == 0 or not args[args.index(a) - 1] in ('--by', '--at'))]
    opt = lambda k: args[args.index(k) + 1] if k in args else None   # noqa: E731
    if not ids:
        for t in doc['techniques']:
            s = stale_fields(t)
            print(f'{t.get("status", "（なし）"):18s} {t["id"]:30s} ' + (f'確認後に変わった項目：{"・".join(s)}' if s else ''))
        return
    by, at = opt('--by'), opt('--at') or date.today().isoformat()
    byid = {t['id']: t for t in doc['techniques']}
    for i in ids:
        t = byid.get(i) or sys.exit(f'解法カード {i} が無い')
        rv = t.setdefault('review', {})
        if '--physics' in args or '--pedagogy' in args:
            if not by:
                sys.exit('--by に確認した人を書く')
            if by.lower() in ('ai', 'claude', 'auto', 'gpt'):
                sys.exit('AI の確認は人の確認として記録しない')
        if '--physics' in args:
            rv['physics'] = {'by': by, 'at': at, 'hash': fingerprint(t)}
            t['status'] = STATUSES[max(rank(t.get('status')), rank('physics-reviewed'))]
        if '--pedagogy' in args:
            if rank(t.get('status')) < rank('physics-reviewed'):
                sys.exit(f'{i}：教育面の確認は物理の確認のあとに')
            rv['pedagogy'] = {'by': by, 'at': at}
            t['status'] = STATUSES[max(rank(t['status']), rank('pedagogy-reviewed'))]
        if '--publish' in args:
            if rank(t.get('status')) < rank('pedagogy-reviewed') or stale_fields(t):
                sys.exit(f'{i}：公開は物理・教育面の確認が済み、その後に変わった項目が無いときだけ')
            t['status'] = 'published'
        t['reviewed'] = rank(t['status']) >= rank('physics-reviewed')
    p.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'{len(ids)}枚の状態を書きました')


if __name__ == '__main__':
    main()
