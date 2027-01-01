#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""行間の候補を読んだ記録（docs/audit/v019/gap_review_n.json）と，行間の補い（drafts/solutions/V019-GAP-n.json）・
そこで見つかった答えの誤りの直し方（V019-ERRATA-6.json）の形を確かめる。第 1 弾は近似，第 2 弾は積分の候補。

- 読んだ問題は選び方（tools/audit_gaps.py の候補のうち level 4・近似，人の確認の印なし）に合い，判定の値が正しい
- 補いは「行間だった」と判定した問題だけにあり，置き換える文字列は今の解説にちょうど 1 回あり，書き足しが元を含まない
  （取り込みの道具が当てられる形），置き換えた後の解説の数式が KaTeX で描け，アプリのデータの変換で崩れない
- 答えを直す QM-06-157 は ERRATA-6 にあり，取り込みの道具は当てずに「手で」に出す。補いの問題は当てられる
AI の判断と下書きで，人の確認の代わりにはならない。content/ は読むだけ。
"""
import csv
import json
import glob
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from latex_html import render  # noqa: E402
import import_draft_decisions as ID  # noqa: E402

bad = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        bad.append(msg)


probs = {p['id']: p for f in glob.glob(str(ROOT / 'content' / 'problems' / '*.json')) for p in json.load(open(f, encoding='utf-8'))}
cands = {}
for r in csv.DictReader(open(ROOT / 'docs' / 'audit' / 'v018' / 'gap_candidates.csv', encoding='utf-8')):
    cands.setdefault(r['id'], set()).add((r['level'], r['kind']))

# 回ごと：(記録, 候補の類型, 補いのファイル, 答えの直しのファイル)
ROUNDS = [('gap_review_1.json', 'approx', 'V019-GAP-1', 'V019-ERRATA-6'),
          ('gap_review_2.json', 'integral', 'V019-GAP-2', None)]
texts = []
files, where = ID.load_content(ROOT)
seen = set()
for rec, kind, gname, ename in ROUNDS:
    R = json.load(open(ROOT / 'docs' / 'audit' / 'v019' / rec, encoding='utf-8'))
    res = R['results']
    ok(R.get('schema') == 'spinoza.gapReview/1' and 'AI' in R.get('by', '') and '人の確認ではない' in R.get('note', ''), f'{rec}：schema と AI の判断である旨')
    ok(len(res) == 12 and not set(res) & seen, f'{rec}：12 問で，前の回と重ならない（{len(res)}）')
    seen |= set(res)
    ok(all(('4', kind) in cands.get(i, set()) for i in res), f'{rec}：すべて level 4・{kind} の候補')
    ok(all(not (probs[i].get('quality') or {}).get('checks', {}).get('human') for i in res), f'{rec}：人の確認の印のある問題は無い')
    ok(all(v['spots'] and all(s.get('judgement') in ('gap', 'not_gap') and s.get('reason') for s in v['spots']) for v in res.values()), f'{rec}：候補の箇所ごとに判定と理由')
    gap_ids = {i for i, v in res.items() if any(s['judgement'] == 'gap' for s in v['spots'])}
    G = json.load(open(ROOT / 'drafts' / 'solutions' / f'{gname}.json', encoding='utf-8'))
    E = json.load(open(ROOT / 'drafts' / 'solutions' / f'{ename}.json', encoding='utf-8')) if ename else {'items': []}
    for D, name in ((G, gname), (E, ename)):
        if name:
            ok(D.get('schema') == 'spinoza.solutionDrafts/1' and D.get('group') == name, f'{name}：schema と group')
            ok('AI' in D['note'] and '人の確認前' in D['note'] and '適用していない' in D['note'], f'{name}：AI の下書きで未適用と書いてある')
    gids = [it['id'] for it in G['items']]
    eids = [it['id'] for it in E['items']]
    ok(set(gids) | set(eids) == gap_ids and not set(gids) & set(eids), f'{gname}：行間だった問題とちょうど対応（{sorted(gap_ids)}）')
    if ename:
        ok(eids == ['QM-06-157'] and 'answer' in E['items'][0]['fix'], '答えを直す QM-06-157 は ERRATA-6 で答えの直しを含む')
    ok(all(set(it['fix']) == {'solution'} for it in G['items']), f'{gname}：解説の置き換えだけ（答え・問題文は変えない）')

    for it in G['items'] + E['items']:
        pid = it['id']
        p = probs[pid]
        main = [s for s in p['solutions'] if s.get('id') == 'main' or s.get('kind') == 'main']
        t = main[0]['tex'] if len(main) == 1 else ''
        for r in it['fix']['solution']:
            ok(t.count(r['replaces']) == 1, f'{pid}：置き換える文字列が今の解説にちょうど 1 回')
            ok(r['replaces'] not in r['text'] and r['replaces'].count('$') % 2 == 0, f'{pid}：書き足しが元を含まず，数式の区切りが閉じている')
            t = t.replace(r['replaces'], r['text'])
        unk = set()
        render(t, {'id': pid, 'unknown': unk})
        ok('$$' not in t and not unk, f'{pid}：置き換えた後の解説がアプリのデータの変換で崩れない')
        texts += [t] + it['errors'] + it['checks']
        after, why = ID.errata_applied(next(x for x in files[where[pid]] if x['id'] == pid), it['fix'])
        if pid in gids:
            ok(after is not None, f'{pid}：取り込みの道具が当てられる（{why}）')
        else:
            ok(after is None and 'answer' in why, f'{pid}：答えを直すので取り込みの道具は当てない（{why}）')

js = r"""
const k = require(process.argv[1]); const texts = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$([^$]+?)\$/g; let n = 0, bad = [];
for (const t of texts) for (const m of t.matchAll(re)) { n++; const s = m[1] || m[2] || m[3];
  try { k.renderToString(s, { throwOnError: true, strict: false, displayMode: !!(m[1] || m[2]) }); } catch (e) { bad.push(s.slice(0, 60) + ' | ' + e.message.slice(0, 80)); } }
console.log(JSON.stringify({ n, bad }));
"""
r = subprocess.run(['node', '-e', js, str(ROOT / 'vendor' / 'katex.min.js')], input=json.dumps(texts), capture_output=True, text=True)
out = json.loads(r.stdout or '{"n":0,"bad":["node が失敗"]}')
ok(out['n'] > 0 and not out['bad'], f"KaTeX：数式 {out['n']} 個がすべて描ける" + (f"（失敗 {out['bad'][:3]}）" if out['bad'] else ''))
print('✓ すべて通過' if not bad else f'✗ {len(bad)} 件')
sys.exit(1 if bad else 0)
