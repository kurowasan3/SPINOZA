#!/usr/bin/env python3
"""解説の深さ・難易度の実態・導出問題の有無を、問題データ（content/problems/）から量的に調べる（v0.18 監査）。

    python3 tools/audit_depth.py                 docs/audit/v018/ に summary.json と flagged.csv を書く
    python3 tools/audit_depth.py --print         要約を表示するだけ

ここで出すのは「手がかり」であって判定ではない。数え方：
  - 解説の長さ：solutions[0].tex の文字数（数式を含む）
  - 段落の数・別行立ての式の数（\\[ … \\]）・小問の数（問題文の \\item）
  - 飛躍の目印：「明らか」「容易に」「直ちに」「同様に」「簡単な計算」「計算すると」「整理すると」「とわかる」など、
    途中を省いたときに使われやすい言い回しの数（使っていても飛躍とは限らない。人が読んで判断する）
  - 検算の目印：「検算」「次元」「極限」「確かめ」「特別な場合」「一致」
  - 難しさの目印（問題文）：近似の評価（「近似」「次の次数」「誤差」「オーダー」）・一般化（「一般の」「任意の」）・
    条件の変化（「その後」「途中で」「切り替」）・導出（「導け」「示せ」「導出」）・物理的な説明（「説明せよ」「理由」「なぜ」）
  - 「1 段で解ける」の目安：小問が 1 つ以下、解説が 400 字未満、別行立ての式が 2 つ以下
AI（Claude）が作ったもので、数え方は機械的。人の確認前。
"""
import csv
import json
import re
import statistics as st
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'audit' / 'v018'
LEVELS = ['基礎', '標準', '演習', '院試', '院試難関']

JUMP = ['明らか', '容易に', '直ちに', '同様に', '同様にして', '簡単な計算', '計算すると', '整理すると', 'とわかる', 'となる．', 'を用いると', 'を使うと']
JUMP_STRONG = ['明らか', '容易に', '直ちに', '簡単な計算', '計算すると', '整理すると']
CHECK = ['検算', '次元', '極限', '確かめ', '特別な場合', '特殊な場合', '一致', '整合']
HARD = {
    'approx': ['近似', '次の次数', '誤差', 'オーダー', '程度か', '展開して'],
    'general': ['一般の', '任意の', '一般化'],
    'change': ['その後', '途中で', '切り替', '外した', '外れ', '急に'],
    'derive': ['導け', '示せ', '導出', '証明せよ'],
    'explain': ['説明せよ', '理由', 'なぜ', '論ぜよ', '議論せよ'],
}
# 誘導の強さ：問題文が解き方（使う式・置き方・順番）を指定している言い回し
GUIDE = ['を用いて', 'を用いよ', 'を用いる', 'を使って', 'を使え', 'とおく', 'とおき', 'とおいて', 'とおけ', 'として', 'から順に', 'の順に', 'に注意して', 'を利用して', 'を代入']


def problems():
    for f in sorted((ROOT / 'content' / 'problems').glob('*.json')):
        d = json.loads(f.read_text(encoding='utf-8'))
        for p in (d if isinstance(d, list) else d.get('problems', [])):
            yield p


def count(text, words):
    return sum(text.count(w) for w in words)


def measure(p):
    q = (p.get('statement') or {}).get('tex', '')
    sol = ((p.get('solutions') or [{}])[0] or {}).get('tex', '')
    m = {
        'id': p['id'], 'field': p.get('field'), 'level': p.get('level'), 'minutes': p.get('minutes'),
        'sol_len': len(sol),
        'paras': len([s for s in re.split(r'\n\s*\n', sol) if s.strip()]),
        'display': len(re.findall(r'\\\[', sol)) + len(re.findall(r'\$\$', sol)) // 2,
        'items': q.count('\\item'),
        'jump': count(sol, JUMP_STRONG),
        'check': 1 if count(sol, CHECK) else 0,
        'derive_q': 1 if count(q, HARD['derive']) else 0,
    }
    for k, ws in HARD.items():
        m['h_' + k] = 1 if count(q, ws) else 0
    m['guide'] = count(q, GUIDE)
    m['hard_kinds'] = sum(m['h_' + k] for k in HARD)
    m['one_step'] = 1 if (m['items'] <= 1 and m['sol_len'] < 400 and m['display'] <= 2) else 0
    hidden = (p.get('quality') or {}).get('status') == 'hidden' or '非表示' in (p.get('tags') or [])
    m['hidden'] = 1 if hidden else 0
    return m


def main():
    rows = [measure(p) for p in problems()]
    rows = [r for r in rows if not r['hidden']]
    by = defaultdict(list)
    for r in rows:
        by[r['level']].append(r)
    summary = {'total': len(rows), 'byLevel': {}}
    for lv in sorted(by):
        rs = by[lv]
        n = len(rs)
        summary['byLevel'][LEVELS[lv]] = {
            'n': n,
            'solLenMedian': int(st.median(r['sol_len'] for r in rs)),
            'displayMedian': st.median(r['display'] for r in rs),
            'itemsMedian': st.median(r['items'] for r in rs),
            'minutesMedian': st.median(r['minutes'] or 0 for r in rs),
            'oneStepShare': round(sum(r['one_step'] for r in rs) / n, 3),
            'noCheckShare': round(1 - sum(r['check'] for r in rs) / n, 3),
            'jumpWordShare': round(sum(1 for r in rs if r['jump']) / n, 3),
            'guideMean': round(sum(r['guide'] for r in rs) / n, 2),
            'guide2plusShare': round(sum(1 for r in rs if r['guide'] >= 2) / n, 3),
            'hardKindsMean': round(sum(r['hard_kinds'] for r in rs) / n, 2),
            'hardKinds0Share': round(sum(1 for r in rs if r['hard_kinds'] == 0) / n, 3),
            'approxShare': round(sum(r['h_approx'] for r in rs) / n, 3),
            'generalShare': round(sum(r['h_general'] for r in rs) / n, 3),
            'changeShare': round(sum(r['h_change'] for r in rs) / n, 3),
            'deriveShare': round(sum(r['h_derive'] for r in rs) / n, 3),
            'explainShare': round(sum(r['h_explain'] for r in rs) / n, 3),
        }
    # 院試・院試難関なのに「1 段で解ける」形の問題
    flagged = [r for r in rows if r['level'] >= 3 and (r['one_step'] or (r['sol_len'] < 500 and r['hard_kinds'] == 0))]
    summary['gradLevelShallow'] = {'n': len(flagged), 'share': round(len(flagged) / max(1, sum(len(by[l]) for l in (3, 4))), 3)}
    # 導出を問う問題の分野ごとの数（科目記号）
    der = Counter(r['id'].split('-')[0] for r in rows if r['derive_q'])
    tot = Counter(r['id'].split('-')[0] for r in rows)
    summary['deriveBySubject'] = {k: [der[k], tot[k]] for k in sorted(tot)}
    if '--print' in sys.argv:
        print(json.dumps(summary, ensure_ascii=False, indent=1))
        return
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    with open(OUT / 'grad_shallow.csv', 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh)
        w.writerow(['id', 'level', 'minutes', 'sol_len', 'display', 'items', 'hard_kinds', 'jump', 'check'])
        for r in sorted(flagged, key=lambda r: (r['level'], r['sol_len'])):
            w.writerow([r[k] for k in ('id', 'level', 'minutes', 'sol_len', 'display', 'items', 'hard_kinds', 'jump', 'check')])
    print(f'書いた：{OUT / "summary.json"}・{OUT / "grad_shallow.csv"}（院試以上で浅い形 {len(flagged)} 問）')


if __name__ == '__main__':
    main()
