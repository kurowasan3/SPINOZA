#!/usr/bin/env python3
"""下書きの確認画面（review/drafts.html）のデータを作る（docs/SPINOZA_REVIEW_WORKFLOW.md §8）

    python3 tools/make_draft_review_data.py           review/drafts.json を書く
    python3 tools/make_draft_review_data.py --check   書き換えが要るかだけ確かめる（テスト用。要るなら終了コード 1）

読むもの（どれも書き換えない）：
  drafts/solutions/V019-EXPL-<n>.json     AI の解説の下書き（schema spinoza.solutionDrafts/1）
  drafts/solutions/V019-ERRATA*.json      誤り確定の問題の直し方の下書き（同じ schema。解説の一部を置き換える形）
  drafts/solutions/V019-EXPL-review*.json 別の AI の判定（schema spinoza.draftReview/1）。AI の判定で、人の確認ではない
  content/problems/*.json                 元の問題（問題文・公式の答え・今の解説・テーマ・段階）
  new/<NEW_FILES>.json                    AI が作った新しい問題（content/ に入っていない。人の確認待ち）
  drafts/designs/*review*.json            新しい問題への別の AI の判定（schema spinoza.designReview/1）。人の確認ではない
1 問ごとに：元の問題・下書き・AI の判定（判定のファイルが複数あれば全部）・指紋（digest）。
指紋は人が判断した下書きの中身（解説・答えの問題点・テーマの案。ERRATA は直し方 fix）の sha256 の先頭 12 文字。
新しい問題（kind "newproblem"）の指紋は {q, answer, solution, input, level, idea, theme, tags, minutes, field, subject} の sha256 の先頭 12 文字。
下書き（kind "draft"）の指紋の作り方は変えていない（前の判断が有効なまま）。
下書きが変わると指紋が変わり、前の判断は画面でも CSV の読み込みでも無効になる。
文字列はアプリと同じ変換（tools/latex_html.py）で HTML にし、数式は画面で KaTeX が描く。
時刻は入れない（同じ入力なら同じファイル）。
"""
import hashlib
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from latex_html import render  # noqa: E402
from import_reviews import load_problems  # noqa: E402

OUT = ROOT / 'review' / 'drafts.json'
# AI が作った新しい問題（content/ に入っていない。人の確認待ち）：ファイル → 設計メモ（リンクだけ。中身は載せない）
NEW_FILES = {
    'v018-derivations': 'docs/SPINOZA_V018_AUDIT.md',   # v0.18 の設計メモは drafts/designs に無く，監査の §5.3 にある
    'v019-designs-es': 'drafts/designs/v019-es.md',
    'v019-designs-mw': 'drafts/designs/v019-mw.md',
    'v019-unguided': 'drafts/designs/v019-unguided.md',
    'v019-unguided-2': 'drafts/designs/v019-unguided-2.md',
    'v019-unguided-3': 'drafts/designs/v019-unguided-3.md',
    'v019-unguided-4': 'drafts/designs/v019-unguided-4.md',
    'v019-hard': 'drafts/designs/v019-hard.md',
    'v019-thin': 'drafts/designs/v019-thin.md',
}
LABEL = {'quote': '該当箇所', 'problem': '問題', 'corrected': '直し方', 'claim': '指摘', 'reason': '理由', 'note': '注'}


def nat(pid):
    head, _, num = pid.rpartition('-')
    return (head, int(num)) if num.isdigit() else (pid, 0)


def group_key(g):
    """V019-EXPL-1 … V019-EXPL-10、V019-ERRATA、V019-ERRATA-2 …、V019-GAP-1 … の順"""
    m = re.fullmatch(r'(.*?)(?:-(\d+))?', g)
    head, num = m.group(1), int(m.group(2) or 1)
    return (2 if 'GAP' in head else 1 if 'ERRATA' in head else 0, num, g)


def digest(obj):
    s = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(s.encode('utf-8')).hexdigest()[:12]


def draft_files(root):
    d = root / 'drafts' / 'solutions'
    out = [f for f in sorted(d.glob('V019-EXPL-*.json')) if '-review' not in f.name]
    # 誤りの直し方：V019-ERRATA.json（v0.19.1），V019-ERRATA-2.json（v0.19.19，標本の外の検算）…
    errata = [f for f in d.glob('V019-ERRATA*.json') if re.fullmatch(r'V019-ERRATA(-\d+)?\.json', f.name)]
    # 行間の補い：V019-GAP-1.json（v0.19.27，tools/audit_gaps.py の候補を読んで本当に行間だったものだけ）。形は誤りの直し方と同じ
    errata += [f for f in d.glob('V019-GAP-*.json') if re.fullmatch(r'V019-GAP-\d+\.json', f.name)]
    return out + sorted(errata, key=lambda f: group_key(f.stem))


def review_files(root):
    return sorted((root / 'drafts' / 'solutions').glob('V019-EXPL-review*.json'))


def design_review_files(root):
    return sorted((root / 'drafts' / 'designs').glob('*review*.json'))


def source_from_note(root, note, pid):
    """設計メモの見出し「## <ID>　…（元 <元の ID>）」から元の問題の ID を読む"""
    f = root / note
    if not f.exists():
        return None
    m = re.search(r'^## ' + re.escape(pid) + r'\b.*（元 ([A-Z]+-\d+-\d+)）', f.read_text(encoding='utf-8'), re.M)
    return m.group(1) if m else None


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
                    'gap': g.startswith('V019-GAP'),   # 行間の補い（誤りの直しではない）
                    'solution': '',
                    'fixes': [{'replaces': h(x.get('replaces'), pid), 'html': h(x.get('text'), pid)} for x in fix.get('solution') or []],
                    # 問題文の直し：文字列（直した問題文）か，置き換えの組の並び [{replaces, text}]（v0.19.20〜）
                    'statement': h(fix.get('statement'), pid) if isinstance(fix.get('statement'), str) else
                    '<br>'.join(f'<b>{LABEL["quote"]}</b>：{h(x.get("replaces"), pid)}<br><b>{LABEL["corrected"]}</b>：{h(x.get("text"), pid)}'
                                for x in fix.get('statement') or []),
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

    # ---------- AI が作った新しい問題 ----------
    dreviews = {}
    for f in design_review_files(root):
        doc = json.loads(f.read_text(encoding='utf-8'))
        assert doc.get('schema') == 'spinoza.designReview/1', f'{f.name}：schema が spinoza.designReview/1 でない'
        review_meta.append({'file': f.name, 'reviewer': doc.get('reviewer', ''), 'note': doc.get('note', '')})
        for r in doc['items']:
            pid = r['id']
            hl = lambda xs, pid=pid: [hx(x, pid) for x in xs or []]  # noqa: E731
            dreviews.setdefault(pid, []).append({
                'type': 'design', 'file': f'drafts/designs/{f.name}', 'verdict': r.get('verdict'), 'from': r.get('from', ''),
                'parts': [{'part': str(x.get('part', '')), 'status': x.get('status', ''), 'detail': h(x.get('detail'), pid)} for x in r.get('parts') or []],
                'wellPosed': r.get('wellPosed'), 'wellPosedNote': h(r.get('wellPosedNote'), pid),
                'givesAwayKeyIdea': h(r.get('givesAwayKeyIdea'), pid),
                'rigorIssues': hl(r.get('rigorIssues')), 'mustFix': hl(r.get('mustFix')), 'suggestions': hl(r.get('suggestions')),
                'axes': r.get('axes') or {}, 'tier': r.get('tier', ''), 'levelHonest': r.get('levelHonest'), 'levelNote': h(r.get('levelNote'), pid),
                'nearest': r.get('nearest') or [], 'novelty': r.get('novelty', ''), 'improvesOnOriginal': h(r.get('improvesOnOriginal'), pid),
            })
    new_groups, in_content, no_source = [], [], []
    for stem, note in NEW_FILES.items():
        f = root / 'new' / f'{stem}.json'
        recs = json.loads(f.read_text(encoding='utf-8'))
        n_rev = 0
        for p in recs:
            pid = p['id']
            if pid in probs:
                in_content.append(pid)   # content/ に入ったものはもう確認待ちでない
                continue
            revs = dreviews.get(pid, [])
            n_rev += bool(revs)
            src_id = next((r['from'] for r in revs if r['from']), None) or source_from_note(root, note, pid)
            sp = probs.get(src_id) if src_id else None
            source = None if not src_id else {
                'id': src_id, 'found': sp is not None,
                'theme': h(sp.get('theme'), src_id) if sp else '', 'level': sp.get('level') if sp else None,
                'statement': h(sp['statement']['tex'], src_id) if sp else '', 'answer': h(sp['answer']['tex'], src_id) if sp else '',
            }
            tags = p.get('tags') or ''
            tags = tags if isinstance(tags, list) else [t.strip() for t in tags.split(',') if t.strip()]
            if src_id is None and '誘導を外した版' in tags:
                no_source.append(pid)
            inp = p.get('input') or ''
            items.append({
                'id': pid, 'kind': 'newproblem', 'group': stem, 'status': '',
                # 人が読んで判断する中身をすべて指紋に入れる（着想・テーマもアプリに取り込まれるので，あとで変われば判断をやり直す）
                'digest': digest({k: p.get(k) for k in ('q', 'answer', 'solution', 'input', 'level', 'idea', 'theme', 'tags', 'minutes', 'field', 'subject')}),
                'file': f'new/{stem}.json', 'designNote': note,
                'problem': {
                    'tid': p.get('tid', ''), 'subject': p.get('subject', ''), 'field': p.get('field', ''),
                    'level': p.get('level'), 'minutes': p.get('minutes'), 'theme': h(p.get('theme'), pid), 'tags': tags,
                    'q': h(p.get('q'), pid), 'answer': h(p.get('answer'), pid), 'solution': h(p.get('solution'), pid),
                    'idea': h(p.get('idea'), pid),
                    'input': [html.escape(x) for x in (inp if isinstance(inp, list) else inp.split('\n')) if x.strip()],
                },
                'source': source, 'aiReview': revs,
            })
        new_groups.append({'group': stem, 'file': f'new/{stem}.json', 'designNote': note, 'reviewed': n_rev,
                           'problems': sum(1 for x in recs if x['id'] not in probs)})
    for x in items:
        x.setdefault('kind', 'draft')

    ids = [x['id'] for x in items]
    dup = sorted({i for i in ids if ids.count(i) > 1})
    assert not dup, f'下書きの問題 ID が重複：{dup}'
    orphans = sorted(set(reviews) - set(ids), key=nat)
    design_orphans = sorted(set(dreviews) - set(ids), key=nat)
    groups.sort(key=lambda x: group_key(x['group']))
    order = list(NEW_FILES)
    items.sort(key=lambda x: (0, group_key(x['group']), nat(x['id'])) if x['kind'] == 'draft'
               else (1, (order.index(x['group']), 0), nat(x['id'])))
    return {
        'schema': 'spinoza.draftReviewData/1',
        'note': '下書きと判定はどれも AI のもの。人の判断はこの画面で端末に保存し、CSV で書き出す。このファイルに人の判断は入らない',
        'groups': groups, 'newGroups': new_groups, 'reviewFiles': review_meta,
        'counts': {'items': len(items), 'drafts': sum(1 for x in items if x['kind'] == 'draft'),
                   'newProblems': sum(1 for x in items if x['kind'] == 'newproblem'),
                   'answerIssue': sum(1 for x in items if x['kind'] == 'draft' and x['draft']['answerIssue']),
                   'aiFix': sum(1 for x in items if any(r['verdict'] == 'fix' for r in x['aiReview'])),
                   'aiReviewed': sum(1 for x in items if x['aiReview'])},
        'warnings': {'missingProblems': sorted(set(missing), key=nat), 'reviewsWithoutDraft': orphans,
                     'designReviewsWithoutProblem': design_orphans, 'newProblemsAlreadyInContent': sorted(in_content, key=nat),
                     'unguidedWithoutSource': sorted(no_source, key=nat),
                     'unknownCommands': sorted(unknown)},
        'items': items,
    }


def main():
    doc = build()
    text = json.dumps(doc, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n'
    if '--check' in sys.argv:
        bad = {k: v for k, v in doc['warnings'].items() if v}
        if bad:   # 下書きと判定・元の問題の食い違い（落とした問題・元の見つからない版など）はテストで止める
            sys.exit('review/drafts.json の元のデータに食い違い：' + json.dumps(bad, ensure_ascii=False))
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
