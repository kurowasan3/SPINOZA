#!/usr/bin/env python3
"""標本の外の独立の検算（docs/audit/v019/verify_batch2.json）と，そこで見つかった解説の言い回しの直し方
（drafts/solutions/V019-ERRATA-2.json）の形を確かめる。

- 検算の結果：20 問，選び方（level 4 の ME・EM・WV・SR，標本の外，SymPy 等の印なし）に合う，判定の値
- 直し方は AI の下書き（人の確認済みにしない），MINOR の問題とちょうど対応する
- replaces は今の content/ の主な解説にちょうど 1 回現れる（解説が変わったら直し方を見直す合図）
- 置き換えた後も数式が KaTeX で描ける
AI の検算と下書きで，人の確認の代わりにはならない。content/ は読むだけ。
"""
import glob
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
bad = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        bad.append(msg)


probs = {p['id']: p for f in glob.glob(str(ROOT / 'content' / 'problems' / '*.json'))
         for p in json.load(open(f, encoding='utf-8'))}
sample = {x['id'] for x in json.load(open(ROOT / 'docs' / 'audit' / 'v019' / 'sample_review.json', encoding='utf-8'))['items']}

V = json.load(open(ROOT / 'docs' / 'audit' / 'v019' / 'verify_batch2.json', encoding='utf-8'))
res = V['results']
ok(V.get('schema') == 'spinoza.verifyBatch/1' and 'AI' in V.get('by', '') and '人の確認ではない' in V.get('note', ''), '検算：schema と AI の検算である旨')
ok(len(res) == 20, f'検算：20 問（{len(res)}）')
sel = [i for i in res if i in probs and probs[i].get('level') == 4 and i[:2] in ('ME', 'EM', 'WV', 'SR')
       and i not in sample and not (probs[i].get('quality') or {}).get('checks', {}).get('sympy')]
ok(len(sel) == len(res), f'検算：すべて選び方に合う（level 4・4 科目・標本の外・SymPy の印なし）{len(sel)}/{len(res)}')
ok(all(v.get('verdict') in ('OK', 'MINOR', 'SUSPECTED_ERROR', 'AMBIGUOUS') for v in res.values()), '検算：判定の値')
ok(all(v.get('parts') and all('agree' in x for x in v['parts']) for v in res.values()), '検算：小問ごとの照合がある')
minor = {i for i, v in res.items() if v['verdict'] == 'MINOR'}

D = json.load(open(ROOT / 'drafts' / 'solutions' / 'V019-ERRATA-2.json', encoding='utf-8'))
ok(D.get('schema') == 'spinoza.solutionDrafts/1' and D.get('group') == 'V019-ERRATA-2', '直し方：schema と group')
ok('AI' in D.get('note', '') and '人の確認前' in D.get('note', '') and '適用していない' in D.get('note', ''), '直し方：AI の下書きで未適用と書いてある')
ids = [it['id'] for it in D['items']]
ok(set(ids) == minor and len(ids) == len(set(ids)), f'直し方：MINOR の問題とちょうど対応（{sorted(ids)}）')
texts = []
for it in D['items']:
    pid = it['id']
    ok(bool(it.get('errors')) and bool(it.get('checks')), f'{pid}：誤りと検算の記録がある')
    main = [s for s in probs[pid]['solutions'] if s.get('id') == 'main' or s.get('kind') == 'main']
    tex = main[0]['tex'] if len(main) == 1 else ''
    for r in it['fix']['solution']:
        n = tex.count(r['replaces'])
        ok(n == 1, f'{pid}：置き換える文が今の解説にちょうど 1 回ある（{n} 回）')
        ok(r['text'] != r['replaces'], f'{pid}：置き換えで中身が変わる')
        texts.append(tex.replace(r['replaces'], r['text']))
    texts += it['errors'] + it['checks']

# 置き換えた後の解説と記録の数式が KaTeX で描ける（tests/v019_expl_test.py と同じ確かめ方）
js = r"""
const k = require(process.argv[1]); const texts = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$([^$]+?)\$/g; let n = 0, bad = [];
for (const t of texts) for (const m of t.matchAll(re)) { n++; const s = m[1] || m[2] || m[3];
  try { k.renderToString(s, { throwOnError: true, strict: false, displayMode: !!(m[1] || m[2]) }); } catch (e) { bad.push(s.slice(0, 60) + ' | ' + e.message.slice(0, 80)); } }
console.log(JSON.stringify({ n, bad }));
"""
r = subprocess.run(['node', '-e', js, str(ROOT / 'vendor' / 'katex.min.js')], input=json.dumps(texts),
                   capture_output=True, text=True)
k = json.loads(r.stdout or '{"n":0,"bad":["node が失敗"]}')
ok(k['n'] > 0 and not k['bad'], f"KaTeX：数式 {k['n']} 個がすべて描ける" + (f"（失敗 {k['bad'][:3]}）" if k['bad'] else ''))

print('✓ すべて通過' if not bad else f'✗ {len(bad)} 件の失敗')
sys.exit(1 if bad else 0)
