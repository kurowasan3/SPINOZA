#!/usr/bin/env python3
"""tools/import_draft_decisions.py（確認画面の人の判断の CSV を content/ に取り込む）のテスト。
本物の content/ は触らない：使う問題だけを一時ディレクトリに写して取り込む。"""
import csv
import io
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import import_draft_decisions as ID  # noqa: E402
from make_draft_review_data import NEW_FILES  # noqa: E402

passed = failed = 0


def ok(c, m):
    global passed, failed
    if c:
        passed += 1
    else:
        failed += 1
        print('  FAIL ' + m)


PAGE = json.loads((ROOT / 'review' / 'drafts.json').read_text(encoding='utf-8'))
ITEMS = PAGE['items']


def find(pred):
    return next(x for x in ITEMS if pred(x))


THEME = find(lambda x: x['kind'] == 'draft' and x['draft'].get('kind') != 'errata' and not x['draft']['answerIssue'] and x['draft'].get('themeProposal'))
PLAIN = find(lambda x: x['kind'] == 'draft' and x['draft'].get('kind') != 'errata' and not x['draft']['answerIssue'] and not x['draft'].get('themeProposal'))
ISSUE = find(lambda x: x['kind'] == 'draft' and x['draft']['answerIssue'])
ERRATA = find(lambda x: x['kind'] == 'draft' and x['draft'].get('kind') == 'errata')
# 置き換えの組だけで書かれた直し方（解説と問題文）：機械で当てる（v0.19.21〜）
FIXSOL = find(lambda x: x['kind'] == 'draft' and x['group'] == 'V019-ERRATA-2')
FIXST = find(lambda x: x['kind'] == 'draft' and x['group'] == 'V019-ERRATA-3')
NEW = find(lambda x: x['kind'] == 'newproblem')
NEW2 = find(lambda x: x['kind'] == 'newproblem' and x['id'] != NEW['id'])

# --- 指紋が確認画面（review/drafts.json）と同じ作り方であること：全 74 件 ---
items = ID.load_items(ROOT)
ok(len(items) == len(ITEMS), f'項目の数：{len(items)} と確認画面 {len(ITEMS)}')
bad = [x['id'] for x in ITEMS if (items.get((x['kind'], x['group'], x['id'])) or {}).get('digest') != x['digest']]
ok(not bad, f'確認画面と指紋が違う：{bad[:5]}')


def make_root():
    """使う問題のファイルだけを写した一時の root"""
    t = Path(tempfile.mkdtemp(prefix='spinoza-decisions-'))
    (t / 'content' / 'problems').mkdir(parents=True)
    shutil.copy(ROOT / 'content' / 'taxonomy.json', t / 'content' / 'taxonomy.json')
    shutil.copytree(ROOT / 'drafts' / 'solutions', t / 'drafts' / 'solutions')
    (t / 'new').mkdir()
    for stem in NEW_FILES:
        shutil.copy(ROOT / 'new' / f'{stem}.json', t / 'new' / f'{stem}.json')
    _, where = ID.load_content(ROOT)
    for x in (THEME, PLAIN, ISSUE, ERRATA, FIXSOL, FIXST):
        f = where[x['id']]
        if not (t / 'content' / 'problems' / f.name).exists():
            shutil.copy(f, t / 'content' / 'problems' / f.name)
    return t


def csv_text(rows, header=ID.COLUMNS):
    s = io.StringIO()
    w = csv.writer(s)
    w.writerow(header)
    for r in rows:
        w.writerow([r.get(c, '') for c in header])
    return '\ufeff' + s.getvalue()


def row(x, decision='adopt', reviewer='山田', date='2026-12-28', **kw):
    return {'kind': x['kind'], 'problem_id': x['id'], 'group': x['group'], 'digest': x['digest'],
            'decision': decision, 'reviewer': reviewer, 'date': date, **kw}


def run(root, rows, write=True, header=ID.COLUMNS):
    h, rs = ID.read_rows(csv_text(rows, header))
    return ID.check_and_apply(h, rs, root, write=write, now='2026-12-28T00:00:00Z')


def snapshot(root):
    return {str(p.relative_to(root)): p.read_bytes() for p in sorted((root / 'content').rglob('*')) if p.is_file()}


def problem(root, pid):
    _, where = ID.load_content(root)
    if pid not in where:
        return None
    return next(p for p in json.loads(where[pid].read_text(encoding='utf-8')) if p['id'] == pid)


def raw_draft(x):
    return ID.load_items(ROOT)[(x['kind'], x['group'], x['id'])]['raw']


# --- 採用：解説の下書き（テーマの案あり・なし）と新しい問題 ---
R = make_root()
before = {x['id']: problem(R, x['id']) for x in (THEME, PLAIN, ISSUE, ERRATA)}
n, manual, errs = run(R, [row(THEME, note='よい'), row(PLAIN), row(NEW), row(ISSUE), row(ERRATA), row(NEW2, 'fix', note='(2) を直す')])
ok(not errs, f'誤りが出た：{errs}')
ok(n == {'applied': 3, 'same': 0, 'manual': 2, 'notApplied': 1}, f'数え：{n}')
for x in (THEME, PLAIN):
    p, b = problem(R, x['id']), before[x['id']]
    d = raw_draft(x)
    ok(ID.main_solution(p)['tex'] == d['solution'], f'{x["id"]}：主な解説が下書きになっていない')
    ok(p['theme'] == (d.get('themeProposal') or b['theme']), f'{x["id"]}：テーマ')
    for k in ('statement', 'answer', 'idea', 'quality', 'level', 'tags', 'provenance'):
        ok(p.get(k) == b.get(k), f'{x["id"]}：{k} が変わった')
    ok([s['id'] for s in p['solutions']] == [s['id'] for s in b['solutions']], f'{x["id"]}：solutions の並び')
ok(problem(R, ISSUE['id']) == before[ISSUE['id']], '答えの問題がある下書きを書いた')
ok(problem(R, ERRATA['id']) == before[ERRATA['id']], '誤りの直し方を機械で書いた')
ok(any(ISSUE['id'] in m and '答え' in m for m in manual), '答えの問題のある下書きが「手で」に無い')
ok(any(ERRATA['id'] in m for m in manual), '誤りの直し方が「手で」に無い')
ok(any(NEW2['id'] in m and '(2) を直す' in m for m in manual), '直してから採用が「手で」に無い')
np = problem(R, NEW['id'])
ok(np is not None, '新しい問題が足されていない')
ok(np and np['quality']['checks'] == {'dual': False, 'sympy': False, 'human': False}, f'新しい問題の検証の印：{np and np["quality"]}')
ok(problem(R, NEW2['id']) is None, '直してから採用の新しい問題を足した')
log = [json.loads(s) for s in (R / 'content' / ID.LOG).read_text(encoding='utf-8').splitlines()]
ok(len(log) == 3 and {x['pid'] for x in log} == {THEME['id'], PLAIN['id'], NEW['id']}, f'記録：{log}')
ok(all(x['by'] == '山田' and x['decision'] == 'adopt' and len(x['digest']) == 12 for x in log), '記録の中身')
ok(next(x for x in log if x['pid'] == THEME['id']).get('note') == 'よい', '記録のメモ')
# ほかの問題は変わらない
_, where = ID.load_content(R)
f = where[PLAIN['id']]
orig = {p['id']: p for p in json.loads((ROOT / 'content' / 'problems' / f.name).read_text(encoding='utf-8'))}
now = {p['id']: p for p in json.loads(f.read_text(encoding='utf-8'))}
ok(all(now[k] == orig[k] for k in orig if k not in (THEME['id'], PLAIN['id'], ISSUE['id'], ERRATA['id'])), 'ほかの問題が変わった')

# 再実行：同じなら何もしない（記録も足さない）
snap = snapshot(R)
n, manual, errs = run(R, [row(THEME), row(PLAIN), row(NEW)])
ok(not errs and n['applied'] == 0 and n['same'] == 3, f'再実行：{n} {errs}')
ok(snapshot(R) == snap, '再実行で書いた')
# テーマを置き換えたら単元・テーマ（topic・unit）も作り直す
p = problem(R, THEME['id'])
ok(p.get('topic') == p['theme'] and 'unit' not in p if '／' not in p['theme'] else p.get('topic') != before[THEME['id']].get('topic'),
   f'topic が古いまま：{p.get("topic")}')
# 取り込んだあとに人が content/ を直した：古い CSV を読み直しても上書きしない
_, where = ID.load_content(R)
f = where[PLAIN['id']]
ps = json.loads(f.read_text(encoding='utf-8'))
q = next(x for x in ps if x['id'] == PLAIN['id'])
ID.main_solution(q)['tex'] += '\n（人が足した注）'
q['theme'] = '人が直したテーマ'
f.write_text(json.dumps(ps, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
snap = snapshot(R)
n, manual, errs = run(R, [row(PLAIN), row(NEW)])
ok(not errs and n['applied'] == 0 and n['same'] == 2 and snapshot(R) == snap, f'人の直しを上書きした：{n} {errs}')
shutil.rmtree(R)

# --- 記録が無く content/ がすでに同じ中身：記録だけ足す ---
R = make_root()
_, where = ID.load_content(R)
f = where[PLAIN['id']]
ps = json.loads(f.read_text(encoding='utf-8'))
ID.main_solution(next(x for x in ps if x['id'] == PLAIN['id']))['tex'] = raw_draft(PLAIN)['solution']
f.write_text(json.dumps(ps, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
n, manual, errs = run(R, [row(PLAIN)])
log = [json.loads(s) for s in (R / 'content' / ID.LOG).read_text(encoding='utf-8').splitlines()]
ok(not errs and n == {'applied': 0, 'same': 1, 'manual': 0, 'notApplied': 0} and [x['action'] for x in log] == ['record-only'], f'記録だけ：{n} {log}')
# --- 人の確認の印がある問題は置き換えず「手で」（SymPy 等の印だけなら置き換える） ---
f = where[THEME['id']]
ps = json.loads(f.read_text(encoding='utf-8'))
next(x for x in ps if x['id'] == THEME['id'])['quality']['checks']['human'] = True
f.write_text(json.dumps(ps, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
snap = snapshot(R)
n, manual, errs = run(R, [row(THEME)])
ok(not errs and n['manual'] == 1 and any(THEME['id'] in m and '印' in m for m in manual) and snapshot(R) == snap, f'人の確認の印：{n} {manual}')
ok(not list((R / 'content' / 'problems').glob('*.tmp')), '一時ファイルが残った')
shutil.rmtree(R)

# --- 誤りがあれば何も書かない ---
R = make_root()
snap = snapshot(R)
cases = {
    'AI の名前': [row(PLAIN), row(THEME, reviewer='Claude')],
    '空の確認者': [row(PLAIN), row(THEME, reviewer='')],
    '日付': [row(PLAIN), row(THEME, date='2026/12/28')],
    '指紋が古い': [row(PLAIN), {**row(THEME), 'digest': '000000000000'}],
    '知らない ID': [row(PLAIN), {**row(THEME), 'problem_id': 'ZZ-99-999'}],
    'kind が違う': [row(PLAIN), {**row(NEW), 'kind': 'draft'}],
    'decision': [row(PLAIN), row(THEME, decision='yes')],
}
for name, rows in cases.items():
    n, manual, errs = run(R, rows)
    ok(errs, f'{name}：誤りにならない')
    ok(snapshot(R) == snap, f'{name}：誤りがあるのに書いた')
n, manual, errs = run(R, [row(PLAIN)], header=[c for c in ID.COLUMNS if c != 'digest'])
ok(errs and '列' in errs[0], f'列が足りない：{errs}')
# --dry-run 相当（write=False）は書かない
n, manual, errs = run(R, [row(PLAIN), row(NEW)], write=False)
ok(not errs and n['applied'] == 2 and snapshot(R) == snap, f'書かない確かめ：{n}')
# 同じ項目の行が複数：日付の新しい方（保留）が勝つ
n, manual, errs = run(R, [row(PLAIN, date='2026-12-29', decision='hold'), row(PLAIN, date='2026-12-20')])
ok(not errs and n['applied'] == 0 and n['notApplied'] == 1 and snapshot(R) == snap, f'新しい判断が勝つ：{n}')
# 同じ日付なら後の行
n, manual, errs = run(R, [row(PLAIN, decision='hold'), row(PLAIN)], write=False)
ok(n['applied'] == 1, f'同じ日付なら後の行：{n}')

shutil.rmtree(R)

# --- 誤りの直し方：置き換えの組だけのものは機械で当てる（v0.19.21〜） ---
R = make_root()
b_sol, b_st = problem(R, FIXSOL['id']), problem(R, FIXST['id'])
fs, ft = raw_draft(FIXSOL)['fix'], raw_draft(FIXST)['fix']
n, manual, errs = run(R, [row(FIXSOL), row(FIXST), row(ERRATA)])
ok(not errs and n['applied'] == 2 and n['manual'] == 1, f'直し方の取り込み：{n} {errs} {manual}')
a_sol, a_st = problem(R, FIXSOL['id']), problem(R, FIXST['id'])
ok(all(x['replaces'] not in ID.main_solution(a_sol)['tex'] and ID.main_solution(a_sol)['tex'].count(x['text']) == 1 for x in fs['solution']),
   f'{FIXSOL["id"]}：解説の置き換え')
ok(ID.main_solution(a_sol)['tex'] == ID.main_solution(b_sol)['tex'].replace(fs['solution'][0]['replaces'], fs['solution'][0]['text'])
   if len(fs['solution']) == 1 else True, f'{FIXSOL["id"]}：置き換えた箇所のほかは変わらない')
ok(all(a_sol.get(k) == b_sol.get(k) for k in ('statement', 'answer', 'idea', 'quality', 'theme')), f'{FIXSOL["id"]}：解説のほかは変わらない')
ok(a_st['statement']['tex'] == b_st['statement']['tex'].replace(ft['statement'][0]['replaces'], ft['statement'][0]['text']), f'{FIXST["id"]}：問題文の置き換え')
ok(all(a_st.get(k) == b_st.get(k) for k in ('answer', 'solutions', 'idea', 'quality')), f'{FIXST["id"]}：問題文のほかは変わらない（答えも）')
ok(any(ERRATA['id'] in m for m in manual), '言葉で箇所を示した直し方は「手で」のまま')
log = [json.loads(x) for x in (R / 'content' / ID.LOG).read_text(encoding='utf-8').splitlines()]
ok(sorted(x['action'] for x in log) == ['apply-errata', 'apply-errata'], f'記録：{log}')
snap = snapshot(R)
n, manual, errs = run(R, [row(FIXSOL), row(FIXST)])
ok(not errs and n['applied'] == 0 and n['same'] == 2 and snapshot(R) == snap, f'直し方の再実行：{n}')
shutil.rmtree(R)
# 元の文が変わっていて当たらない・人の確認の印がある → 「手で」で何も書かない
R = make_root()
_, where = ID.load_content(R)
f = where[FIXSOL['id']]
ps = json.loads(f.read_text(encoding='utf-8'))
q = next(x for x in ps if x['id'] == FIXSOL['id'])
ID.main_solution(q)['tex'] = ID.main_solution(q)['tex'].replace(fs['solution'][0]['replaces'], '（人が書き直した文）')
f.write_text(json.dumps(ps, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
f = where[FIXST['id']]
ps = json.loads(f.read_text(encoding='utf-8'))
next(x for x in ps if x['id'] == FIXST['id'])['quality']['checks']['human'] = True
f.write_text(json.dumps(ps, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
snap = snapshot(R)
n, manual, errs = run(R, [row(FIXSOL), row(FIXST)])
ok(not errs and n['manual'] == 2 and n['applied'] == 0 and snapshot(R) == snap, f'当たらない・印がある：{n} {manual}')
ok(any(FIXSOL['id'] in m and 'ちょうど 1 回でない' in m for m in manual) and any(FIXST['id'] in m and '印' in m for m in manual), f'「手で」の理由：{manual}')
shutil.rmtree(R)

# --- 直し方を当てる関数の端の場合（コードの確かめの指摘から） ---
def prob(sol='foo A bar', st='問題 A'):
    return {'id': 'T', 'statement': {'tex': st}, 'solutions': [{'id': 'main', 'kind': 'main', 'tex': sol}], 'quality': {'checks': {}}}


EA = ID.errata_applied
a, why = EA(prob(), {'solution': [{'replaces': 'A', 'text': 'A B'}]})
ok(a is None and '含む' in why, f'直した文が元の文を含む組は手で（二重に当てない）：{why}')
for bad_text in ('', None, 3):
    a, why = EA(prob(), {'solution': [{'replaces': 'A', 'text': bad_text}]})
    ok(a is None and '形でない' in why, f'text={bad_text!r} は落ちずに手で：{why}')
a, why = EA({**prob(), 'statement': None}, {'statement': [{'replaces': 'A', 'text': 'C'}]})
ok(a is None and why == '問題文が無い', f'問題文が無いときの理由：{why}')
a, why = EA(prob(sol='x aaa y'), {'solution': [{'replaces': 'aa', 'text': 'b'}]})
ok(a is None and 'ちょうど 1 回でない' in why, f'重なって 2 か所に当たる組は手で：{why}')
a, why = EA(prob(), {'solution': [{'replaces': 'A', 'text': 'C'}], 'statement': [{'replaces': '問題', 'text': '設問'}]})
ok(a is not None and a['solutions'][0]['tex'] == 'foo C bar' and a['statement']['tex'] == '設問 A', '解説と問題文を同時に当てる')
a2, why = EA(a, {'solution': [{'replaces': 'A', 'text': 'C'}], 'statement': [{'replaces': '問題', 'text': '設問'}]})
ok(a2 == a, f'当てた後にもう一度当てても同じ：{why}')
a, why = EA(prob(sol='foo C bar A'), {'solution': [{'replaces': 'A', 'text': 'C'}]})
ok(a is not None and a['solutions'][0]['tex'] == 'foo C bar C', '元の文が 1 か所なら，直した文が別の場所にあっても当てる')
a2, why = EA(a, {'solution': [{'replaces': 'A', 'text': 'C'}]})
ok(a2 is None, f'その後は「直してあるか」を決められないので手で（同じ判断の再実行は記録で飛ばす）：{why}')
ok(ID.answer_checked({'quality': {'checks': {'sympy': True}}}) and not ID.answer_checked(prob()), '答えの検算の印')
# 答えの検算の印がある問題の問題文の直しは手で（解説だけの直しは当てる）
R = make_root()
_, where = ID.load_content(R)
f = where[FIXST['id']]
ps = json.loads(f.read_text(encoding='utf-8'))
next(x for x in ps if x['id'] == FIXST['id'])['quality']['checks']['sympy'] = True
f.write_text(json.dumps(ps, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
snap = snapshot(R)
n, manual, errs = run(R, [row(FIXST)])
ok(not errs and n['manual'] == 1 and snapshot(R) == snap and any('答えの検算' in m for m in manual), f'SymPy の印がある問題の問題文の直し：{n} {manual}')
shutil.rmtree(R)

# --- コマンドとして：--dry-run は書かない・誤りは終了コード 1 ---
R = make_root()
csvf = R / 'd.csv'
csvf.write_text(csv_text([row(PLAIN, reviewer='AI')]), encoding='utf-8')
r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'import_draft_decisions.py'), str(csvf), '--dry-run'], capture_output=True, text=True)
ok(r.returncode != 0 and '何も書きませんでした' in r.stderr, f'コマンドの誤り：{r.returncode} {r.stderr[-200:]}')
shutil.rmtree(R)

print(f'import_draft_decisions：通過 {passed}・失敗 {failed}')
sys.exit(1 if failed else 0)
