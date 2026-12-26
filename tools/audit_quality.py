#!/usr/bin/env python3
"""問題の質の全体監査（v0.19 Phase 0）：難易度の分布・科目ごとの分布・院試の実数・「代入だけ」の目安・
概念の接続・導出／近似／モデル化／証明の要求・誘導の強さ・問題文の近い重複を，科目 × 難易度で数える。

    python3 tools/audit_quality.py              docs/audit/v019/quality_by_stratum.csv・quality_summary.json を書く
    python3 tools/audit_quality.py --check      上の 2 つが今の問題データと合っているか（tests/run.mjs）
    python3 tools/audit_quality.py --sample N   科目 × 層（基礎・標準／演習／院試／院試難関）から N 問ずつの層化標本の ID を表示（種 19）

ここで数えるのは機械的な目安であり，判定ではない。読まないと決まらないもの（方針の発見の難しさ・前提の不一致・
物理的な意味の不明瞭さ・結論だけの解説）は，層化標本を読んで判定する（docs/SPINOZA_V019_QUALITY_AUDIT.md）。
目安の定義：
  代入だけ   … 小問 1 つあたりの解説が 160 字未満・別行立ての式が 1 つ以下で，問題文に導出／近似／モデル化／一般化／条件変化／説明の要求が無い
  概念の接続 … 結びついた解法カード（主・補助）の「群」が 2 つ以上（data/techniques.json），またはタグ「分野横断」
  要求       … 問題文の語：導出（導け・示せ・証明）・近似（近似・オーダー・誤差・次の次数）・モデル化（モデル・見積も・評価せよ・仮定して）
  誘導の強さ … 問題文の誘導の言い回し（「を用いて」「とおく」「の順に」など）の数
  近い重複   … 数式と数値を伏せた問題文の文字 5-gram の Jaccard 係数が 0.6 以上の組
AI（Claude）が作ったもので，人の確認前。
"""
import csv
import io
import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'audit' / 'v019'
LEVELS = ['基礎', '標準', '演習', '院試', '院試難関']
DERIVE = ['導け', '導出', '示せ', '証明', '導いて', 'を示し']
APPROX = ['近似', 'オーダー', '誤差', '次の次数', '程度か', '見積も', '桁']
MODEL = ['モデル', '評価せよ', '仮定して', 'とみなし', '単純化', '模型']
EXPLAIN = ['説明せよ', '理由', 'なぜ', '考察せよ', '議論せよ', '物理的意味', '解釈']
GENERAL = ['一般の', '任意の', '一般化', '一般に']
CHANGE = ['その後', '途中で', '切り替', 'もし', '代わりに', '変えると', 'としたら']
GUIDE = ['を用いて', 'を用いよ', 'を用いる', 'を使って', 'を使え', 'とおく', 'とおき', 'とおいて', 'とおけ', 'から順に', 'の順に',
         'に注意して', 'を利用して', 'を代入']


def problems():
    for f in sorted((ROOT / 'content' / 'problems').glob('*.json')):
        for p in json.loads(f.read_text(encoding='utf-8')):
            if (p.get('quality') or {}).get('status') != 'hidden' and '非表示' not in (p.get('tags') or []):
                yield p


def has(t, ws):
    return any(w in t for w in ws)


def tech_groups():
    d = json.loads((ROOT / 'data' / 'techniques.json').read_text(encoding='utf-8'))
    g = defaultdict(set)
    for t in d['techniques']:
        for pid in t.get('ids', []):
            g[pid].add(t.get('group'))
    return g


def measure(p, groups):
    q = (p.get('statement') or {}).get('tex', '')
    sol = ((p.get('solutions') or [{}])[0] or {}).get('tex', '') or ''
    items = q.count('\\item')
    display = len(re.findall(r'\\\[', sol))
    m = {'derive': has(q, DERIVE), 'approx': has(q, APPROX), 'model': has(q, MODEL), 'explain': has(q, EXPLAIN),
         'general': has(q, GENERAL), 'change': has(q, CHANGE)}
    demand = any(m.values())
    k = max(items, 1)   # 小問 1 つあたりで見る（ほとんどの問題は小問 3 つ）
    m['substitution'] = len(sol) / k < 160 and display / k <= 1 and not demand
    m['multi'] = len(groups.get(p['id'], set())) >= 2 or '分野横断' in (p.get('tags') or [])
    m['guide'] = sum(q.count(w) for w in GUIDE)
    return m


def norm_statement(s):
    s = re.sub(r'\$[^$]*\$', ' M ', s)
    s = re.sub(r'\\[a-zA-Z]+', ' ', s)
    s = re.sub(r'[0-9.]+', '0', s)
    return re.sub(r'\s+', '', s)


def near_duplicates(ps, threshold=0.6):
    """MinHash（種固定）で候補を絞り，Jaccard を計算し直す"""
    sh = {}
    for p in ps:
        t = norm_statement((p.get('statement') or {}).get('tex', ''))
        sh[p['id']] = {t[i:i + 5] for i in range(max(0, len(t) - 4))}
    import zlib
    K, B = 60, 20
    R = K // B
    seeds = [random.Random(i).getrandbits(32) for i in range(K)]
    buckets = defaultdict(list)
    for pid, s in sh.items():
        hs = [zlib.crc32(x.encode()) for x in s] or [0]
        m = [min((h ^ sd) & 0xffffffff for h in hs) for sd in seeds]
        for b in range(B):
            buckets[(b, tuple(m[b * R:(b + 1) * R]))].append(pid)
    pairs = set()
    for v in buckets.values():
        if 1 < len(v) < 50:
            for i in range(len(v)):
                for j in range(i + 1, len(v)):
                    pairs.add(tuple(sorted((v[i], v[j]))))
    out = []
    for a, b in sorted(pairs):
        A, Bs = sh[a], sh[b]
        if A and Bs:
            j = len(A & Bs) / len(A | Bs)
            if j >= threshold:
                out.append([a, b, round(j, 3)])
    return out


def main():
    ps = list(problems())
    groups = tech_groups()
    strata = defaultdict(list)
    for p in ps:
        strata[(p['id'].split('-')[0], p['level'])].append((p, measure(p, groups)))
    if '--sample' in sys.argv:
        n = int(sys.argv[sys.argv.index('--sample') + 1])
        rnd = random.Random(19)
        for subj in sorted({k[0] for k in strata}):
            for band, lvs in (('基礎標準', (0, 1)), ('演習', (2,)), ('院試', (3,)), ('院試難関', (4,))):
                pool = sorted([p['id'] for lv in lvs for p, _ in strata.get((subj, lv), [])])
                if pool:
                    print(subj, band, ' '.join(rnd.sample(pool, min(n, len(pool)))))
        return
    rows = []
    for (subj, lv), xs in sorted(strata.items()):
        n = len(xs)
        f = lambda k: round(sum(1 for _, m in xs if m[k]) / n, 3)
        rows.append({'subject': subj, 'level': LEVELS[lv], 'n': n, 'substitution': f('substitution'), 'multi': f('multi'),
                     'derive': f('derive'), 'approx': f('approx'), 'model': f('model'), 'explain': f('explain'),
                     'general': f('general'), 'change': f('change'),
                     'guide_mean': round(sum(m['guide'] for _, m in xs) / n, 2)})
    tot = Counter(p['level'] for p in ps)
    allm = [m for xs in strata.values() for _, m in xs]
    bylv = defaultdict(list)
    for (subj, lv), xs in strata.items():
        bylv[lv] += [m for _, m in xs]
    summary = {
        'note': 'AI が機械的に数えた目安（判定ではない）。定義は tools/audit_quality.py の先頭',
        'problems': len(ps), 'byLevel': {LEVELS[k]: tot[k] for k in sorted(tot)},
        'gradShare': round((tot[3] + tot[4]) / len(ps), 3), 'gradHardShare': round(tot[4] / len(ps), 3),
        'byLevelRates': {LEVELS[lv]: {k: round(sum(1 for m in ms if m[k]) / len(ms), 3)
                                      for k in ('substitution', 'multi', 'derive', 'approx', 'model', 'explain', 'general', 'change')}
                         | {'guide_mean': round(sum(m['guide'] for m in ms) / len(ms), 2)} for lv, ms in sorted(bylv.items())},
        'overall': {k: round(sum(1 for m in allm if m[k]) / len(allm), 3) for k in ('substitution', 'multi', 'derive', 'approx', 'model')},
        'gradHardBySubject': {s: [sum(len(strata.get((s, lv), [])) for lv in (4,)), sum(len(strata.get((s, lv), [])) for lv in range(5))]
                              for s in sorted({k[0] for k in strata})},
        'nearDuplicates': near_duplicates(ps),
    }
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=list(rows[0]), lineterminator='\n')
    w.writeheader()
    w.writerows(rows)
    files = {OUT / 'quality_summary.json': json.dumps(summary, ensure_ascii=False, indent=1) + '\n', OUT / 'quality_by_stratum.csv': buf.getvalue()}
    if '--check' in sys.argv:
        stale = [f.name for f, t in files.items() if not f.exists() or f.read_text(encoding='utf-8') != t]
        print('質の監査（docs/audit/v019/quality_*）は最新' if not stale else f'古い：{", ".join(stale)} → python3 tools/audit_quality.py')
        sys.exit(1 if stale else 0)
    OUT.mkdir(parents=True, exist_ok=True)
    for f, t in files.items():
        f.write_text(t, encoding='utf-8')
    print(f'書いた：docs/audit/v019/quality_summary.json・quality_by_stratum.csv（{len(ps)} 問・{len(rows)} 層）')


if __name__ == '__main__':
    main()
