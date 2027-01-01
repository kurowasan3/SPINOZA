"""解説の改善の下書き（drafts/solutions/V019-EXPL-*.json）の形を確かめる

- AI の下書きで content には未適用（status は ai-draft のまま。人の確認済みにしない）
- 問題 ID が正規のデータにある・重複しない
- 新しい解説が 方針・前提・導出・確認・解釈 の流れを持つ
- 数式がすべて KaTeX で描ける・アプリのデータの変換（tools/latex_html.py）で崩れない（$$ を使わない）
物理の正しさは下書きを書いた AI の検算（checks）と，別の AI の判定（V019-EXPL-review.json があれば）による。人の確認の代わりではない。
"""
import glob
import os
import re
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from latex_html import render  # noqa: E402
bad = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        bad.append(msg)


pids = {p['id'] for f in glob.glob(str(ROOT / 'content' / 'problems' / '*.json'))
        for p in json.load(open(f, encoding='utf-8'))}
# 番号が 2 桁になっても拾う（V019-EXPL-10.json など）。判定のファイル（V019-EXPL-review-*.json）は除く
files = sorted((f for f in glob.glob(str(ROOT / 'drafts' / 'solutions' / 'V019-EXPL-*.json'))
                if re.fullmatch(r'V019-EXPL-\d+\.json', os.path.basename(f))),
               key=lambda f: int(re.search(r'(\d+)\.json$', f).group(1)))
ok(len(files) >= 1, f'下書きのファイルがある（{len(files)} 個）')
seen, texts = set(), []
for f in files:
    d = json.load(open(f, encoding='utf-8'))
    name = Path(f).name
    ok(d.get('schema') == 'spinoza.solutionDrafts/1', f'{name}：schema')
    ok('AI' in d.get('note', '') and '未適用' in d.get('note', ''), f'{name}：AI の下書きで未適用と書いてある')
    for it in d['items']:
        pid = it['id']
        ok(pid in pids, f'{pid}：正規のデータにある')
        ok(pid not in seen, f'{pid}：重複しない')
        seen.add(pid)
        ok(it.get('status') == 'ai-draft', f'{pid}：status は ai-draft')
        sol = it.get('solution') or ''
        missing = [w for w in ('方針', '前提', '確認', '解釈') if w not in sol]
        ok(not missing, f'{pid}：解説に 方針・前提・確認・解釈 がある' + (f'（無い：{missing}）' if missing else ''))
        ok(bool(it.get('checks')), f'{pid}：検算の記録がある')
        # 取り込むとアプリのデータは tools/latex_html.py で作る。$$…$$ は扱えないので \\[…\\] で書く（content に $$ は無い）
        unk = set()
        render(sol, {'id': pid, 'unknown': unk})
        ok('$$' not in sol and not unk, f'{pid}：アプリのデータの変換（latex_html）で数式が崩れない' + (f'（未知の命令 {sorted(unk)[:5]}）' if unk else ''))
        texts.append(sol)
        for k in ('themeProposal',):
            if it.get(k):
                texts.append(it[k])

js = r"""
const k = require(process.argv[1]); const texts = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$([^$]+?)\$/g; let n = 0, bad = [];
for (const t of texts) for (const m of t.matchAll(re)) { n++; const s = m[1] || m[2] || m[3];
  try { k.renderToString(s, { throwOnError: true, strict: false, displayMode: !!(m[1] || m[2]) }); } catch (e) { bad.push(s.slice(0, 60) + ' | ' + e.message.slice(0, 80)); } }
console.log(JSON.stringify({ n, bad }));
"""
r = subprocess.run(['node', '-e', js, str(ROOT / 'vendor' / 'katex.min.js')], input=json.dumps(texts),
                   capture_output=True, text=True)
res = json.loads(r.stdout or '{"n":0,"bad":["node が失敗"]}')
ok(res['n'] > 0 and not res['bad'], f"KaTeX：数式 {res['n']} 個がすべて描ける" + (f"（失敗 {res['bad'][:3]}）" if res['bad'] else ''))

print(('✓ すべて通過' if not bad else f'✗ {len(bad)} 件') + '（形の検査。物理の正しさは人の確認の代わりにならない）')
sys.exit(1 if bad else 0)
