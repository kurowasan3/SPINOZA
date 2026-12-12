#!/usr/bin/env python3
"""人による確認の仕組みのテスト（tools/techreview.py・tools/import_reviews.py・build の関連付けの判定）

確かめること：
  - 確認の記録が観点ごとに正しく保存され、状態が記録から計算される
  - 人の確認なしに確認済みにならない（AI の名前・名前なし・指紋の違う行は拒否。1 行でも誤りがあれば何も書かない）
  - 内容が変わると、その観点の確認が無効になり、状態が下がる（ほかの観点は残る）
  - 6 観点すべてが有効なときだけカード全体の確認済み（pedagogy-reviewed）。公開はその後だけ
  - 旧形式（カード全体の review.physics）からの移行が正確
  - 関連付けの判定：不適切は外す・補助は主から下げる・提案の適切は足す・保留は変えない。人の判定が無い結びつきは変えない
  - カード ID・問題 ID は変わらない
"""
import copy
import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import techreview as TR  # noqa: E402
import import_reviews as IR  # noqa: E402

passed = failed = 0


def ok(c, m):
    global passed, failed
    if c:
        passed += 1
    else:
        failed += 1
        print('  FAIL ' + m)


doc = json.loads((ROOT / 'content' / 'techniques.json').read_text(encoding='utf-8'))
base = copy.deepcopy(next(t for t in doc['techniques'] if t['id'] == 'equation-of-motion'))
base.pop('review', None)
base['status'], base['reviewed'] = 'auto-checked', False

# ---- 1. 記録と状態の計算
c = copy.deepcopy(base)
ok(TR.derived_status(c) == 'auto-checked', '記録なし → auto-checked')
TR.record(c, ['physics'], '確認者A', '2026-12-12')
ok(c['status'] == 'auto-checked' and not c['reviewed'], '物理だけでは physics-reviewed にならない（数学も要る）')
TR.record(c, ['math'], '確認者A', '2026-12-12')
ok(c['status'] == 'physics-reviewed' and c['reviewed'], '物理と数学 → physics-reviewed・reviewed=true')
ok(c['review']['aspects']['math']['hash'] == TR.aspect_hash(c, 'math'), '観点の指紋を保存')
for a in ('conditions', 'explanation', 'compare'):
    TR.record(c, [a], '確認者A', '2026-12-12')
ok(c['status'] == 'physics-reviewed', '5 観点でもカード全体の確認済みにはならない')
TR.record(c, ['pedagogy'], '確認者B', '2026-12-13')
ok(c['status'] == 'pedagogy-reviewed', '6 観点すべて → pedagogy-reviewed（カード全体の確認済み）')
ok(TR.last_reviewed(c) == '2026-12-13', '最終確認日')
TR.record(c, ['conditions'], '確認者A', '2026-12-14', 'ng', '条件が足りない')
ok(c['status'] == 'physics-reviewed' and TR.aspect_state(c, 'conditions') == 'ng', '「要修正」の観点があればカード全体の確認済みでなくなる')
ok(any(h['kind'] == 'conditions' for h in c['review']['history']), '前の確認は履歴に残る')

# ---- 2. 人の確認なしに確認済みにならない
for bad in ('', 'AI', 'Claude', 'claude（自動）', 'GPT'):
    try:
        TR.record(copy.deepcopy(base), ['physics'], bad, '2026-12-12')
        ok(False, f'確認者「{bad}」を拒否する')
    except ValueError:
        ok(True, '')
c2 = copy.deepcopy(base)
c2['review'] = {'aspects': {a: {'by': 'AI', 'at': '2026-12-12', 'result': 'ok', 'hash': TR.aspect_hash(c2, a)} for a in TR.ASPECTS}}
ok(TR.derived_status(c2) == 'auto-checked', 'AI の名前の記録が content に紛れても状態は上がらない')
ok(any('AI' in e for e in TR.problems({**c2, 'status': 'auto-checked', 'reviewed': False})), 'AI の名前の記録を検査で見つける')
c3 = copy.deepcopy(base)
c3['status'], c3['reviewed'] = 'physics-reviewed', True
ok(any('計算した状態' in e for e in TR.problems(c3)), '記録の無い physics-reviewed を検査で見つける（手で status を書き換えても通らない）')

# ---- 3. 内容の変更で無効になる
c = copy.deepcopy(base)
TR.record(c, list(TR.ASPECTS), '確認者A', '2026-12-12')
ok(c['status'] == 'pedagogy-reviewed', '前提：全観点確認済み')
c['formulas'] = c['formulas'] + [{'tex': 'x=1', 'means': '追加'}]
ok(TR.aspect_state(c, 'physics') == 'stale' and TR.aspect_state(c, 'math') == 'stale', '式を変えると物理・数学の確認が無効')
ok(TR.aspect_state(c, 'conditions') == 'ok' and TR.aspect_state(c, 'compare') == 'ok', '関係しない観点の確認は残る')
ok(TR.aspect_state(c, 'pedagogy') == 'stale', '教育面（全項目が対象）も無効')
ok(TR.derived_status(c) == 'auto-checked', '状態は記録から計算すると下がる')
ok(any('計算した状態' in e for e in TR.problems(c)), '保存した status が古いままなら検査で誤り（--sync が要る）')
ok('formulas' in TR.stale_fields(c), '変わった項目を出す')
c = copy.deepcopy(base)
TR.record(c, ['compare'], '確認者A', '2026-12-12')
c['newField'] = '足した項目'
ok(TR.aspect_state(c, 'pedagogy') == 'none' and TR.aspect_state(c, 'compare') == 'ok', '項目の追加は、全項目が対象の観点だけに効く')
TR.record(c, ['pedagogy'], '確認者A', '2026-12-12')
c['newField2'] = 'さらに足す'
ok(TR.aspect_state(c, 'pedagogy') == 'stale', '確認後に項目が増えると教育面は無効')
ok(TR.aspect_digest(c, 'pedagogy') != TR.aspect_digest(base, 'pedagogy'), '指紋（digest）は内容で変わる')

# ---- 4. 旧形式からの移行
legacy = copy.deepcopy(base)
legacy['review'] = {'physics': {'by': '確認者A', 'at': '2026-12-12', 'hash': TR.fingerprint(legacy)}}
ok(TR.migrate_legacy(legacy) and TR.aspect_state(legacy, 'physics') == 'ok' and TR.aspect_state(legacy, 'math') == 'ok', '旧形式 → 物理・数学の観点（有効）')
ok(TR.aspect_state(legacy, 'compare') == 'none' and legacy['review']['history'][0]['kind'] == 'physics', 'ほかの観点は未確認・元の記録は履歴に')
legacy2 = copy.deepcopy(base)
legacy2['review'] = {'physics': {'by': '確認者A', 'at': '2026-12-12', 'hash': TR.fingerprint(legacy2)}}
legacy2['steps'] = ['変えた']
TR.migrate_legacy(legacy2)
ok(TR.aspect_state(legacy2, 'math') == 'stale' and TR.aspect_state(legacy2, 'physics') == 'ok', '確認のあとに変わった項目は、移行後も正しく無効（手順→数学）')

# ---- 5. 公開
c = copy.deepcopy(base)
TR.record(c, list(TR.ASPECTS), '確認者A', '2026-12-12')
c['review']['published'] = {'by': '確認者A', 'at': '2026-12-12'}
ok(TR.derived_status(c) == 'published', '全観点＋公開の記録 → published')
c['summary'] += '（変更）'
ok(TR.derived_status(c) == 'physics-reviewed', '公開後に要約が変わると published でなくなる（説明・教育面が無効。物理・数学は残る）')

# ---- 6. CSV の取り込み（一時フォルダに content を写して）
with tempfile.TemporaryDirectory() as d:
    d = Path(d)
    shutil.copytree(ROOT / 'content', d / 'content')
    tdoc = json.loads((d / 'content' / 'techniques.json').read_text(encoding='utf-8'))
    t = next(x for x in tdoc['techniques'] if x['id'] == 'faraday-law')
    probs = IR.load_problems(d)
    pid = next(i for i in sorted(probs) if i.startswith('EM-04'))
    good = [
        {'kind': 'card', 'card_id': 'faraday-law', 'aspect': 'physics', 'result': 'ok', 'reviewer': '確認者A', 'date': '2026-12-12', 'note': '', 'digest': TR.aspect_digest(t, 'physics')},
        {'kind': 'link', 'problem_id': pid, 'technique_id': 'faraday-law', 'decision': 'appropriate', 'reviewer': '確認者A', 'date': '2026-12-12', 'note': '', 'digest': IR.link_digest(probs[pid], 'faraday-law'), 'source': 'link'},
    ]
    for bad, why in [({'reviewer': 'Claude'}, 'AI の名前'), ({'reviewer': ''}, '名前なし'), ({'digest': '000000000000'}, '指紋の違い'),
                     ({'aspect': 'feeling'}, '無い観点'), ({'date': '12/12'}, '日付の形'), ({'card_id': 'no-such'}, '無いカード')]:
        rows = [dict(good[0], **bad), good[1]]
        n, errs = IR.check_and_apply(rows, d)
        ok(errs and json.loads((d / 'content' / 'techniques.json').read_text(encoding='utf-8')) == tdoc and not (d / 'content' / 'link_reviews.json').exists(),
           f'{why}の行があれば何も書かない（{errs[:1]}）')
    n, errs = IR.check_and_apply(good, d)
    ok(not errs and n == {'card': 1, 'link': 1}, f'正しい CSV は取り込める（{errs}）')
    after = {x['id']: x for x in json.loads((d / 'content' / 'techniques.json').read_text(encoding='utf-8'))['techniques']}
    ok(TR.aspect_state(after['faraday-law'], 'physics') == 'ok' and after['faraday-law']['status'] == 'auto-checked', '取り込んだ確認は観点に入り、状態は記録から計算（物理だけ → auto-checked のまま）')
    ok([x['id'] for x in after.values()] == [x['id'] for x in tdoc['techniques']], 'カード ID と順序は変わらない')
    lr = json.loads((d / 'content' / 'link_reviews.json').read_text(encoding='utf-8'))
    ok(lr['reviews'][-1] == {'problem': pid, 'technique': 'faraday-law', 'decision': 'appropriate', 'kind': 'link', 'by': '確認者A', 'at': '2026-12-12'}, '関連付けの判定を追記')
    # 同じ CSV をもう一度：カードの確認は同じ指紋なので有効なまま、関連付けは履歴として増える
    n, errs = IR.check_and_apply(good, d)
    ok(not errs and len(json.loads((d / 'content' / 'link_reviews.json').read_text(encoding='utf-8'))['reviews']) == 2, '再取り込みは追記（後の判定が有効）')
    # 書き出し（CSV の文字列）→ 読み込み の往復
    import csv
    import io
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=['kind', 'card_id', 'aspect', 'result', 'problem_id', 'technique_id', 'decision', 'source', 'reviewer', 'date', 'note', 'digest'])
    w.writeheader()
    for r in good:
        w.writerow(r)
    rows = IR.read_rows('﻿' + buf.getvalue())
    ok(len(rows) == 2 and rows[0]['card_id'] == 'faraday-law' and rows[1]['problem_id'] == pid, 'CSV（BOM つき）の往復')

# ---- 7. 関連付けの判定の反映（build の select_techniques）
from build_app_data import select_techniques, MISSING  # noqa: E402
t2t = {'a': [('X', False)], 'b': [('Y', False)], 'c': [('Z', True)]}
tn = {'X': 'X', 'Y': 'Y', 'Z': 'Z', 'W': 'W'}
S = lambda tags, human=None: select_techniques(MISSING, MISSING, tags, t2t, tn, frozenset(), None, human)   # noqa: E731
ok(S(['a', 'b']) == ('auto', ['X', 'Y'], ['X'], []), '人の判定なし：今まで通り')
ok(S(['a', 'b'], {'X': ('inappropriate', 'link')}) == ('auto', ['Y'], ['Y'], []), '不適切：結びつきから外し、次の解法が主に')
ok(S(['a', 'b'], {'X': ('secondary', 'link')}) == ('auto', ['X', 'Y'], ['Y'], []), '補助：主から下げる（結びつきは残す）')
ok(S(['a', 'b'], {'X': ('hold', 'link')}) == S(['a', 'b']), '保留：変えない')
ok(S(['a', 'b'], {'X': ('appropriate', 'link')}) == S(['a', 'b']), '適切（既存の結びつき）：変えない（確定の印だけ）')
ok(S(['c'], {'W': ('appropriate', 'suggestion')}) == ('auto', ['Z', 'W'], ['W'], []), '提案の適切：主な解法が無ければ主として足す')
ok(S(['a'], {'W': ('appropriate', 'suggestion')}) == ('auto', ['X', 'W'], ['X'], []), '提案の適切：主な解法があれば補助として足す')
ok(S(['a'], {'W': ('secondary', 'suggestion')}) == ('auto', ['X', 'W'], ['X'], []), '提案の補助：補助として足す')
ok(S(['a'], {'W': ('inappropriate', 'suggestion')}) == S(['a']), '提案の不適切：何も足さない')

# ---- 8. 進み具合（make_review_data.progress）：人の記録だけを数え、AI の判定と混ぜない
import make_review_data as MR  # noqa: E402
asp_ok = {a: {'state': 'ok'} for a in TR.ASPECTS}
asp_mix = {**asp_ok, 'compare': {'state': 'stale'}, 'pedagogy': {'state': 'ai'}}
pc = [{'status': 'pedagogy-reviewed', 'aspects': asp_ok}, {'status': 'physics-reviewed', 'aspects': asp_mix}]
pl = [{'p': 'EM-01-001', 'human': {'decision': 'inappropriate'}}, {'p': 'EM-01-002', 'human': {'decision': 'hold'}},
      {'p': 'QM-01-001', 'human': None}, {'p': 'QM-01-002', 'human': {'decision': 'secondary'}}]
ps = [{'cands': [{'ai': 'main', 'human': None}, {'ai': 'wrong', 'human': {'decision': 'appropriate'}}]}]
P = MR.progress(pc, pl, ps)
H = P['human']
ok(H['cards']['allAspectsOk'] == 1 and H['cards']['needReReview'] == 1, '進み具合：6 観点すべて確認済み・要再確認を数える')
ok(H['cards']['aspects']['pedagogy'].get('ai') == 1 and H['cards']['aspects']['pedagogy'].get('ok') == 1, '進み具合：AI の名前の記録は確認済みに数えない')
ok(H['links']['reviewed'] == 2 and H['links']['hold'] == 1 and H['links']['unreviewed'] == 1 and H['links']['inappropriate'] == 1, '進み具合：関連付け（保留は確認済みに入れない）')
ok(H['links']['bySubject'] == {'EM': {'reviewed': 1, 'total': 2}, 'QM': {'reviewed': 1, 'total': 2}}, '進み具合：科目ごとの確認率')
ok(H['suggestions']['judged'] == 1 and P['ai']['suggestionSample'] == {'main': 1, 'wrong': 1}, '進み具合：提案の人の判定と AI の標本判定を分ける')
with tempfile.TemporaryDirectory() as tmp:
    r = Path(tmp)
    (r / 'content').mkdir()
    (r / 'content' / 'link_reviews.json').write_text(json.dumps({'schema': 'spinoza.linkReviews/1', 'reviews': [
        {'problem': 'A', 'technique': 'x', 'decision': 'appropriate', 'kind': 'link', 'by': '山田', 'at': '2026-12-01'},
        {'problem': 'A', 'technique': 'x', 'decision': 'inappropriate', 'kind': 'link', 'by': '山田', 'at': '2026-12-02'},
        {'problem': 'B', 'technique': 'x', 'decision': 'appropriate', 'kind': 'link', 'by': 'Claude', 'at': '2026-12-02'}]}), encoding='utf-8')
    d = MR.link_decisions(r)
    ok(d[('A', 'x')]['decision'] == 'inappropriate' and ('B', 'x') not in d, 'ワークベンチの人の記録：同じ組は最後の判定・AI の名前は数えない')

print(f'review: {passed} 件合格' + (f'、{failed} 件失敗' if failed else ''))
sys.exit(1 if failed else 0)
