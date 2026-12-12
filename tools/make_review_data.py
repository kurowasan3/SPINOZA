#!/usr/bin/env python3
"""確認ワークベンチ（review/）のデータを作る（docs/SPINOZA_REVIEW_WORKFLOW.md）

    python3 tools/make_review_data.py           review/data.json を書く
    python3 tools/make_review_data.py --check   書き換えが要るかだけ確かめる（テスト用。要るなら終了コード 1）

入れるもの：
  cards        解法カード 40 枚の内容と、6 観点ごとの人の確認の状態・確認者・日付・変わった項目・指紋（digest）
  links        分野をまたぐ結びつきで AI が「妥当」とした組（人の確認待ち）。問題文の冒頭・結びつきの種類・当たったタグ・AI の理由・指紋
  suggestions  主な解法の無い問題への提案（suggestion_eval.py と同じ）。根拠の種類・印・AI の標本判定・指紋
  progress     進み具合（人の確認だけを数える。AI の判定は ai の下に分けて置く）
人の判定は content/techniques.json の review.aspects と content/link_reviews.json から読む（このファイルは書かない）。
"""
import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import techreview as TR  # noqa: E402
from import_reviews import link_digest, load_problems  # noqa: E402
from build_app_data import plain  # noqa: E402

OUT = ROOT / 'review' / 'data.json'
SNIP = 220
LINK_AI = '妥当（AI 判定）'


def link_decisions(root=ROOT):
    """content/link_reviews.json の、組ごとの最後の判定（人の判定だけ）"""
    lp = root / 'content' / 'link_reviews.json'
    out = {}
    if lp.exists():
        for r in json.loads(lp.read_text(encoding='utf-8'))['reviews']:
            if not TR.is_ai(r.get('by')):
                out[(r['problem'], r['technique'])] = r
    return out


def subject(pid):
    return pid.split('-')[0]


def collect(root=ROOT):
    cards = json.loads((root / 'content' / 'techniques.json').read_text(encoding='utf-8'))['techniques']
    data = {t['id']: t for t in json.loads((root / 'data' / 'techniques.json').read_text(encoding='utf-8'))['techniques']}
    idx = json.loads((root / 'data' / 'index.json').read_text(encoding='utf-8'))
    fname = {f['key']: f['name'] for f in idx['fields']}
    pidx = {e['id']: e for e in idx['problems']}
    probs = load_problems(root)
    human = link_decisions(root)

    out_cards = []
    for t in cards:
        TR.migrate_legacy(t)
        d = data.get(t['id'], {})
        content = {k: v for k, v in t.items() if k not in TR.NOT_CONTENT}
        out_cards.append({
            'id': t['id'], 'name': t['name'], 'group': t.get('group'), 'content': content,
            'status': TR.derived_status(t), 'lastReviewed': TR.last_reviewed(t),
            'aspects': TR.summary(t), 'digest': {a: TR.aspect_digest(t, a) for a in TR.ASPECTS},
            'fields': sorted({subject(p) for p in d.get('ids', [])}),
            'main': len(d.get('main', [])), 'secondary': len(d.get('ids', [])) - len(d.get('main', [])),
            'examples': d.get('main', [])[:6],
        })

    def snippet(pid):
        return plain(probs[pid]['statement']['tex'])[:SNIP]

    def decision(pid, tid):
        h = human.get((pid, tid))
        return {'decision': h['decision'], 'by': h['by'], 'at': h['at']} if h else None

    links = []
    with open(root / 'docs' / 'audit' / 'linkage' / 'suspect_verdicts.csv', encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            if r['判定'] != LINK_AI:
                continue
            pid, tid = r['問題ID'], r['解法ID']
            if pid not in probs or tid not in data:
                continue
            d = data[tid]
            typ = 'main' if pid in d['main'] else 'secondary' if pid in d['ids'] else 'none'
            links.append({'p': pid, 't': tid, 'f': r['分野'], 'fn': fname.get(r['分野'], ''), 'th': r['テーマ'], 's': snippet(pid),
                          'type': typ, 'tags': r['当たったタグ'], 'ai': r['理由'], 'digest': link_digest(probs[pid], tid),
                          'human': decision(pid, tid)})

    import suggestion_eval as SE
    _, per, _, _ = SE.build()
    suggestions = []
    for pid, v in per.items():
        e = pidx[pid]
        cands = []
        for c in v['cands'][:4]:
            s = SE.SAMPLE.get((pid, c['id']))
            cands.append({'t': c['id'], 'ev': c['evidence'], 'w': c['words'][:4], 'digest': link_digest(probs[pid], c['id']),
                          **({'ai': s[0], 'aiWhy': s[1]} if s else {}), 'human': decision(pid, c['id'])})
        suggestions.append({'p': pid, 'f': e['f'], 'fn': fname.get(e['f'], ''), 'th': e.get('th', ''), 's': snippet(pid),
                            'flags': v['flags'], 'cands': cands})
    build.bodies = {k: idx['bodies'][k] for k in ('dir', 'size', 'chunks')} if idx.get('bodies') else None
    return out_cards, links, suggestions, fname


def progress(cards, links, suggestions):
    """進み具合。human は人の記録だけ、ai は AI の判定だけ（混ぜない）"""
    st = Counter(c['status'] for c in cards)
    full = sum(1 for c in cards if all(a['state'] == 'ok' for a in c['aspects'].values()))
    stale = sum(1 for c in cards if any(a['state'] == 'stale' for a in c['aspects'].values()))
    asp = {a: dict(Counter(c['aspects'][a]['state'] for c in cards)) for a in TR.ASPECTS}
    dec = Counter((l['human'] or {}).get('decision', 'unreviewed') for l in links)
    reviewed = len(links) - dec['unreviewed'] - dec['hold']
    by_subj = defaultdict(lambda: [0, 0])
    for l in links:
        s = subject(l['p'])
        by_subj[s][1] += 1
        if l['human'] and l['human']['decision'] != 'hold':
            by_subj[s][0] += 1
    sd = Counter(c['human']['decision'] for s in suggestions for c in s['cands'] if c['human'])
    ai_s = Counter(c['ai'] for s in suggestions for c in s['cands'] if c.get('ai'))
    return {
        'human': {
            'cards': {'total': len(cards), 'allAspectsOk': full, 'notConfirmed': len(cards) - full, 'needReReview': stale,
                      'status': dict(st), 'aspects': asp},
            'links': {'total': len(links), 'reviewed': reviewed, 'unreviewed': dec['unreviewed'], 'hold': dec['hold'],
                      'appropriate': dec['appropriate'], 'inappropriate': dec['inappropriate'], 'secondary': dec['secondary'],
                      'bySubject': {k: {'reviewed': v[0], 'total': v[1]} for k, v in sorted(by_subj.items())}},
            'suggestions': {'problems': len(suggestions), 'judged': sum(sd.values()), **dict(sd)},
        },
        'ai': {
            'links': {'aiAppropriateAwaitingHuman': len(links)},
            'suggestionSample': dict(ai_s),
        },
    }


def build(root=ROOT):
    build.bodies = None
    cards, links, suggestions, fname = collect(root)
    return {'schema': 'spinoza.reviewData/1',
            'aspects': {a: {'name': v[0], 'fields': v[1] or 'all'} for a, v in TR.ASPECTS.items()},
            'progress': progress(cards, links, suggestions),
            # 問題文の全文は ../data/b/ の塊から画面に出す分だけ読む（tools/build_app_data.py の chunk_of と同じ規則）
            'bodies': build.bodies,
            'cards': cards, 'links': links, 'suggestions': suggestions}


def main():
    doc = build()
    text = json.dumps(doc, ensure_ascii=False, separators=(',', ':')) + '\n'
    if '--check' in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding='utf-8') != text:
            sys.exit('review/data.json が古い：python3 tools/make_review_data.py')
        print('review/data.json は最新')
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(text, encoding='utf-8')
    print(json.dumps(doc['progress'], ensure_ascii=False))
    print(f'{OUT.relative_to(ROOT)}：{len(text.encode()) // 1024} KB')


if __name__ == '__main__':
    main()
