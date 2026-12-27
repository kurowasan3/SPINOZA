#!/usr/bin/env python3
"""下書きの確認画面（review/drafts.html）のデータを作る（docs/SPINOZA_REVIEW_WORKFLOW.md §8）

    python3 tools/make_draft_review_data.py           review/drafts.json を書く
    python3 tools/make_draft_review_data.py --check   書き換えが要るかだけ確かめる（テスト用。要るなら終了コード 1）

読むもの（どれも書き換えない）：
  drafts/solutions/V019-EXPL-<n>.json     AI の解説の下書き（schema spinoza.solutionDrafts/1）
  drafts/solutions/V019-ERRATA.json       誤り確定の問題の直し方の下書き（同じ schema。解説の一部を置き換える形）
  drafts/solutions/V019-EXPL-review*.json 別の AI の判定（schema spinoza.draftReview/1）。AI の判定で、人の確認ではない
  content/problems/*.json                 元の問題（問題文・公式の答え・今の解説・テーマ・段階）
1 問ごとに：元の問題・下書き・AI の判定（判定のファイルが複数あれば全部）・指紋（digest）。
指紋は人が判断した下書きの中身（解説・答えの問題点・テーマの案。ERRATA は直し方 fix）の sha256 の先頭 12 文字。
下書きが変わると指紋が変わり、前の判断は画面でも CSV の読み込みでも無効になる。
文字列はアプリと同じ変換（tools/latex_html.py）で HTML にし、数式は画面で KaTeX が描く。
時刻は入れない（同じ入力なら同じファイル）。
"""
import hashlib
import html
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from latex_html import render  # noqa: E402
from import_reviews import load_problems  # noqa: E402

OUT = ROOT / 'review' / 'drafts.json'
LABEL = {'quote': '該当箇所', 'problem': '問題', 'corrected': '直し方', 'claim': '指摘', 'reason': '理由', 'note': '注'}


def nat(pid):
    head, _, num = pid.rpartition('-')
    return (head, int(num)) if num.isdigit() else (pid, 0)


def group_key(g):
    """V019-EXPL-1 … V019-EXPL-10、V019-ERRATA の順"""
    tail = g.rsplit('-', 1)[-1]
    return (0, int(tail)) if tail.isdigit() else (1, g)


def digest(obj):
    s = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(s.encode('utf-8')).hexdigest()[:12]


def draft_files(root):
    d = root / 'drafts' / 'solutions'
    out = [f for f in sorted(d.glob('V019-EXPL-*.json')) if '-review' not in f.name]
    if (d / 'V019-ERRATA.json').exists():
        out.append(d / 'V019-ERRATA.json')
    return out


def review_files(root):
    return sorted((root / 'drafts' / 'solutions').glob('V019-EXPL-review*.json'))


def build(root=ROOT):
    probs = load_problems(root)
    unknown = set()

    def h(tex, pid):
        return render(tex or '', {'id': pid, 'unknown': unknown}) if tex else ''

    def hx(x, pid):
        """指摘の 1 件。文字列のほか {quote, problem, corrected} などの組もある（項目名を付けて並べる）"""
        if isinstance(x, dict):
            return '<br>'.join(f'<b>{html.escape(LABEL.get(k, k))}</b>：' + (h(v, pid) if isinstance(v, str) else h(json.dumps(v, ensure_ascii=False), pid))
                               for k, v in x.items())
        return h(x, pid)

    reviews = {}
    review_meta = []
    for f in review_files(root):
        doc = json.loads(f.read_text(encoding='utf-8'))
        assert doc.get('schema') == 'spinoza.draftReview/1', f'{f.name}：schema が spinoza.draftReview/1 でない'
        review_meta.append({'file': f.name, 'reviewer': doc.get('reviewer', ''), 'note': doc.get('note', '')})
        for r in doc['items']:
            pid = r['id']
            reviews.setdefault(pid, []).append({
                'file': f.name,
                'verdict': r.get('verdict'),
                'answersAgree': r.get('answersAgree'),
                'betterThanOriginal': r.get('betterThanOriginal'),
                'themeOk': r.get('themeOk'),
                'newErrors': [hx(x, pid) for x in r.get('newErrors') or []],
                'remainingGaps': [hx(x, pid) for x in r.get('remainingGaps') or []],
                'assumptionConcerns': [hx(x, pid) for x in r.get('assumptionConcerns') or []],
                'detail': h(r.get('detail'), pid),
            })

    items, groups, missing = [], [], []
    for f in draft_files(root):
        doc = json.loads(f.read_text(encoding='utf-8'))
        assert doc.get('schema') == 'spinoza.solutionDrafts/1', f'{f.name}：schema が spinoza.solutionDrafts/1 でない'
        g = doc.get('group') or f.stem
        drafted = doc.get('drafted')
        groups.append({'group': g, 'file': f.name, 'note': doc.get('note', ''),
                       'drafted': drafted.get('at') if isinstance(drafted, dict) else drafted})
        errata = 'fix' in (doc['items'][0] if doc['items'] else {})
        for it in doc['items']:
            pid = it['id']
            p = probs.get(pid)
            if p is None:
                missing.append(pid)
            original = None if p is None else {
                'theme': h(p.get('theme'), pid), 'topic': h(p.get('topic'), pid) if p.get('topic') != p.get('theme') else '',
                'level': p.get('level'), 'field': p.get('field'), 'status': (p.get('quality') or {}).get('status'),
                'statement': h(p['statement']['tex'], pid), 'answer': h(p['answer']['tex'], pid),
                'explanation': [{'id': s.get('id', ''), 'kind': s.get('kind', ''), 'html': h(s.get('tex'), pid)} for s in p.get('solutions') or []],
                'idea': h((p.get('idea') or {}).get('tex'), pid),
            }
            if errata:
                fix = it.get('fix') or {}
                approved = fix
                draft = {
                    'kind': 'errata',
                    'solution': '',
                    'fixes': [{'replaces': h(x.get('replaces'), pid), 'html': h(x.get('text'), pid)} for x in fix.get('solution') or []],
                    'statement': h(fix.get('statement'), pid) if isinstance(fix.get('statement'), str) else '',
                    'answer': h(fix.get('answer'), pid) if isinstance(fix.get('answer'), str) else '',
                    'proposalOnly': bool(fix.get('proposal_only')),
                    'extra': [{'key': k, 'html': h(v if isinstance(v, str) else json.dumps(v, ensure_ascii=False), pid)}
                              for k, v in sorted(fix.items()) if k not in ('solution', 'statement', 'answer', 'proposal_only')],
                    'issuesFound': [{'kind': 'error', 'where': '', 'detail': h(x, pid)} for x in it.get('errors') or []],
                    'flags': [{'kind': x.get('kind', ''), 'detail': h(x.get('text'), pid)} for x in it.get('flags') or []],
                    'answerIssue': None, 'themeProposal': '', 'reviewerClaimsRejected': [],
                    'checks': [hx(x, pid) for x in it.get('checks') or []],
                }
            else:
                approved = {'solution': it.get('solution'), 'answerIssue': it.get('answerIssue'), 'themeProposal': it.get('themeProposal')}
                ai = it.get('answerIssue')
                draft = {
                    'kind': 'explanation',
                    'solution': h(it.get('solution'), pid),
                    'issuesFound': [{'kind': x.get('kind', ''), 'where': x.get('where', ''), 'detail': h(x.get('detail'), pid)} for x in it.get('issuesFound') or []],
                    'answerIssue': None if not ai else {'kind': ai.get('kind', ''), 'detail': h(ai.get('detail'), pid),
                                                        'sources': [h(s, pid) for s in ai.get('sources') or []]},
                    'themeProposal': h(it.get('themeProposal'), pid),
                    'reviewerClaimsRejected': [hx(x, pid) for x in it.get('reviewerClaimsRejected') or []],
                    'checks': [hx(x, pid) for x in it.get('checks') or []],
                }
            items.append({'id': pid, 'group': g, 'status': it.get('status', ''), 'digest': digest(approved),
                          'original': original, 'draft': draft, 'aiReview': reviews.get(pid, [])})

    ids = [x['id'] for x in items]
    dup = sorted({i for i in ids if ids.count(i) > 1})
    assert not dup, f'下書きの問題 ID が重複：{dup}'
    orphans = sorted(set(reviews) - set(ids), key=nat)
    groups.sort(key=lambda x: group_key(x['group']))
    items.sort(key=lambda x: (group_key(x['group']), nat(x['id'])))
    return {
        'schema': 'spinoza.draftReviewData/1',
        'note': '下書きと判定はどれも AI のもの。人の判断はこの画面で端末に保存し、CSV で書き出す。このファイルに人の判断は入らない',
        'groups': groups, 'reviewFiles': review_meta,
        'counts': {'items': len(items), 'answerIssue': sum(1 for x in items if x['draft']['answerIssue']),
                   'aiFix': sum(1 for x in items if any(r['verdict'] == 'fix' for r in x['aiReview'])),
                   'aiReviewed': sum(1 for x in items if x['aiReview'])},
        'warnings': {'missingProblems': sorted(set(missing), key=nat), 'reviewsWithoutDraft': orphans,
                     'unknownCommands': sorted(unknown)},
        'items': items,
    }


def main():
    doc = build()
    text = json.dumps(doc, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n'
    if '--check' in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding='utf-8') != text:
            sys.exit('review/drafts.json が古い：python3 tools/make_draft_review_data.py')
        print('review/drafts.json は最新')
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(text, encoding='utf-8')
    print(json.dumps({**doc['counts'], **{k: v for k, v in doc['warnings'].items() if v}}, ensure_ascii=False))
    print(f'{OUT.relative_to(ROOT)}：{len(text.encode()) // 1024} KB')


if __name__ == '__main__':
    main()
