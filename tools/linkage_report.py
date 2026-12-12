#!/usr/bin/env python3
"""問題と解法カードの関連付けのレポート（docs/SPINOZA_LINKAGE_AUDIT.md）

    python3 tools/linkage_report.py     docs/audit/linkage/ に CSV と summary.json を書く

関連の種類（既存のデータ形式は変えず、ここで区別して数える）：
  Primary       主な解法（data/techniques.json の main）
  Secondary     補助的に使う解法（ids のうち main でないもの）
  Alternative   問題の主な解法の alt（同じ問題への別のアプローチ）に挙がっているカード（カードの関係から導く）
  Prerequisite  問題の主な解法の pre（必須の前提）に挙がっているカード（カードの関係から導く）
Alternative と Prerequisite は問題ごとに確かめたものではなく、カードどうしの関係から機械的に導いたもの。

書くもの：
  per_card.csv        カードごとの関連問題数（種類別）・分野が外れた結びつき・孤立の目印
  unlinked.csv        主な解法の無い問題と、問題文・タグから見つけた候補（候補は要確認。結びつきには使っていない）
  field_mismatch.csv  分野が外れている自動の結びつき（AI 判定の結果つき）
  summary.json        上の集計（docs の数値の出どころ）
"""
import csv
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'audit' / 'linkage'
ISOLATED = 20   # 主な解法として結びつく問題がこれより少ないカードを「孤立に近い」とする


def build_report(root=ROOT):
    sys.path.insert(0, str(root / 'tools'))
    import audit_techniques as AT
    _, _, rep = AT.check(root)
    idx = json.loads((root / 'data' / 'index.json').read_text(encoding='utf-8'))
    pidx = {e['id']: e for e in idx['problems']}
    fname = {f['key']: f['name'] for f in idx['fields']}
    cards = json.loads((root / 'content' / 'techniques.json').read_text(encoding='utf-8'))['techniques']
    data = {t['id']: t for t in json.loads((root / 'data' / 'techniques.json').read_text(encoding='utf-8'))['techniques']}
    C = {t['id']: t for t in cards}
    primary_of = {}
    for t in cards:
        for pid in data[t['id']]['main']:
            primary_of[pid] = t['id']
    alt_n, pre_n = Counter(), Counter()
    for pid, m in primary_of.items():
        for a in C[m].get('alt', []):
            alt_n[a] += 1
        for p in C[m].get('pre', []):
            pre_n[p] += 1
    ok = Counter(t for _, t in rep.get('suspect_ok', []))
    sec = Counter(t for _, t in rep.get('suspect_secondary', []))
    per_card = []
    for t in cards:
        d = data[t['id']]
        a = t.get('autoLink') or {}
        per_card.append({
            'id': t['id'], 'name': t['name'], 'status': t.get('status', ''), 'linked': len(d['ids']), 'primary': len(d['main']),
            'secondary': len(d['ids']) - len(d['main']), 'alternative': alt_n[t['id']], 'prerequisite': pre_n[t['id']],
            'offfield_ai_ok': ok[t['id']], 'offfield_secondary': sec[t['id']], 'excluded_fields': len(a.get('exclude', [])),
            'isolated': len(d['main']) < ISOLATED,
        })
    # 主な解法の無い問題と、問題文・タグからの候補（カードの名前の主要部と tags が問題文・タグに出てくるか）
    sp = root / 'data' / 'search.json'
    search = {it[0]: it[1] for it in json.loads(sp.read_text(encoding='utf-8'))['items']} if sp.exists() else {}
    keys = {}
    for t in cards:
        base = re.sub(r'[（(].*$', '', t['name'])
        words = {base}   # 名前を「と」「・」で分けた断片（例：断面積）は別の意味にも当たるので使わない
        words |= {x for x in t['tags'] if x not in set(t.get('weak', [])) and len(x) >= 3}
        keys[t['id']] = sorted(words)
    unlinked = []
    for e in idx['problems']:
        if e['id'] in primary_of:
            continue
        # 分野名は検索用の文字列に入っているので外す（同じ分野だから、という理由では候補にしない）
        text = search.get(e['id'], '').replace(fname.get(e['f'], '\0'), ' ') + ' ' + ' '.join(e.get('tg', []))
        cand = [(tid, [w for w in ws if w in text]) for tid, ws in keys.items()]
        cand = [(tid, ws) for tid, ws in cand if ws and e['f'] not in (C[tid].get('autoLink') or {}).get('exclude', [])]
        cand.sort(key=lambda x: -len(x[1]))
        linked_any = [x for x, d in data.items() if e['id'] in d['ids']]
        unlinked.append({'id': e['id'], 'field': e['f'], 'fieldName': fname.get(e['f'], ''), 'theme': e.get('th', ''), 'level': e.get('lv'),
                         'secondaryOnly': linked_any, 'candidates': [f'{tid}（{"・".join(ws[:3])}）' for tid, ws in cand[:4]]})
    by_field = Counter(u['field'] for u in unlinked)
    fields = Counter(e['f'] for e in idx['problems'])
    summary = {
        'problems': len(idx['problems']), 'cards': len(cards),
        'status': dict(Counter(t.get('status', 'なし') for t in cards)),
        'reviewed': sum(1 for t in cards if t.get('reviewed')),
        'linked': len({i for d in data.values() for i in d['ids']}), 'primary': len(primary_of),
        'secondaryLinks': sum(c['secondary'] for c in per_card), 'alternativeDerived': sum(alt_n.values()), 'prerequisiteDerived': sum(pre_n.values()),
        'unlinkedNoPrimary': len(unlinked), 'unlinkedWithCandidate': sum(1 for u in unlinked if u['candidates']),
        'offfieldAiOk': len(rep.get('suspect_ok', [])), 'offfieldSecondary': len(rep.get('suspect_secondary', [])),
        'isolatedCards': [c['id'] for c in per_card if c['isolated']],
        'fieldsWorstCoverage': [[f, fname.get(f, ''), n, fields[f]] for f, n in sorted(by_field.items(), key=lambda x: -x[1] / fields[x[0]])[:15]],
    }
    return per_card, unlinked, summary, rep, pidx, C


def main():
    per_card, unlinked, summary, rep, pidx, C = build_report()
    OUT.mkdir(parents=True, exist_ok=True)

    def w(name, head, rows):
        with open(OUT / name, 'w', newline='', encoding='utf-8-sig') as f:
            wr = csv.writer(f)
            wr.writerow(head)
            wr.writerows(rows)
    w('per_card.csv', ['解法ID', '名前', '状態', '関連問題数', 'Primary', 'Secondary', 'Alternative（導出）', 'Prerequisite（導出）',
                       '分野外・AI妥当', '分野外・補助に下げた', '除いた分野数', '孤立に近い'],
      [[c['id'], c['name'], c['status'], c['linked'], c['primary'], c['secondary'], c['alternative'], c['prerequisite'],
        c['offfield_ai_ok'], c['offfield_secondary'], c['excluded_fields'], '○' if c['isolated'] else ''] for c in per_card])
    w('unlinked.csv', ['問題ID', '分野', '分野名', 'テーマ', '難易度', '補助としてだけ結びつく解法', '候補（問題文・タグから。要確認）'],
      [[u['id'], u['field'], u['fieldName'], u['theme'], u['level'], '、'.join(u['secondaryOnly']), '、'.join(u['candidates'])] for u in unlinked])
    w('field_mismatch.csv', ['問題ID', '分野', 'テーマ', '解法ID', '判定'],
      [[p, pidx[p]['f'], pidx[p].get('th', ''), t, '妥当（AI 判定・人の確認待ち）'] for p, t in rep.get('suspect_ok', [])] +
      [[p, pidx[p]['f'], pidx[p].get('th', ''), t, '要確認（補助に下げた）'] for p, t in rep.get('suspect_secondary', [])])
    (OUT / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(json.dumps({k: v for k, v in summary.items() if k != 'fieldsWorstCoverage'}, ensure_ascii=False))


if __name__ == '__main__':
    main()
