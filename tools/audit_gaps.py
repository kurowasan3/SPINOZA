#!/usr/bin/env python3
"""解説の「行間」の候補を機械的に拾う（v0.18 監査 §8 の 2。docs/SPINOZA_V018_AUDIT.md の行間の 3 類型）。

    python3 tools/audit_gaps.py            docs/audit/v018/gap_candidates.csv と gap_summary.json を書く
    python3 tools/audit_gaps.py --print    件数だけ表示
    python3 tools/audit_gaps.py --sample N [--seed S]  類型ごとに N 件を無作為に表示（精度を確かめるため。種は既定 18）

対象：演習以上（level 2〜4）の表示中の問題の solutions[0].tex。文（「．」「。」・改行で区切る）ごとに見る。
  (a) integral  … 定積分（\\int_ や \\int\\limits）を「=」で結果まで書いた文で，その文と前後の文に
                   求め方（置換・部分積分・ガウス積分・留数・偶関数／奇関数・公式・ガンマ関数など）が無く，
                   被積分関数が初等的でない（指数の負べき・根号・三角関数・対数・分母の和・特殊関数）
  (b) analogy   … 「同様に」は標本で行間と言えるものが無く，拾わない（§9）
  (c) approx    … 近似（\\approx・\\simeq・「近似」「無視」「省略」）を使った文で，その文と直前の文に
                   近似の根拠（\\ll・\\gg・「比べて」「十分」「程度」「オーダー」「条件」「とき」「場合」など）が無い。
                   数値の丸め（\\approx の直後が数字）だけの文は除く
これは「手がかり」であって判定ではない（拾ったものが行間とは限らず，拾わない行間もある）。
類型ごとの精度は，--sample で無作為に選んだものを読んで見積もる（docs/SPINOZA_V018_AUDIT.md に記録）。
AI（Claude）が作ったもので，人の確認前。
"""
import csv
import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'audit' / 'v018'
LEVELS = ['基礎', '標準', '演習', '院試', '院試難関']

INTEGRAL = re.compile(r'\\int(?:\\limits)?_')
INT_HOW = ['置換', '部分積分', 'ガウス積分', '留数', '偶関数', '奇関数', '公式', '積分表', 'ガンマ関数', 'ベータ関数', '\\Gamma',
           '変数変換', '原始関数', '展開', '対称性', '既知', 'よく知られ', '初等的', 'とおく', 'とおき', 'とおいて', 'とおけば', '極座標', '球座標',
           '円筒座標', '積分変数', 'ヤコビ', '等比級数', '幾何級数', 'ゼータ', '\\zeta', 'フーリエ', 'ラプラス', '複素積分', '経路',
           '閉曲線', '半円', 'ジョルダン', '微分して', 'パラメータ微分', '\\partial_a', 'Feynman', '母関数']
# 初等的でない被積分関数の目印（多項式・単純な指数だけの積分は結果だけでも行間とみない）
NONELEM = ['e^{-', 'e^{x', '\\exp', '\\sqrt', '\\ln', '\\cos', '\\sin', '\\tan', '\\cosh', '\\sinh', '\\tanh', '^{3/2}', '^{1/2}',
           '^{-1/2}', ')^2}', ')^{2}}', '+1}', '-1}', '^2+', '^2)', 'J_', 'I_', 'K_', '\\delta']
# 「(b) 同様に」は v0.18.4 の標本（12 件中 0 件）で行間と言えるものが無く，拾うのをやめた（§9）


def numeric_only(s):
    """近似の記号がすべて数値の丸め（\\approx の直後が数字）で，「近似」「無視」「省略」などの語も無い"""
    if re.search(r'近似|無視|省略|落と(?:す|し|せ)', s):
        return False
    marks = re.findall(r'(?:\\approx|\\simeq)((?:\s|\\[,;:! ])*)(.{0,3})', s)
    return bool(marks) and all(re.match(r'[-−]?\s*[\d.]', rest) for _, rest in marks)
APPROX = re.compile(r'\\approx|\\simeq|近似|無視|省略|落と(?:す|し|せ)')
WHY = ['\\ll', '\\gg', '≪', '≫', '比べて', '比べ', '十分', '程度', 'オーダー', '条件', 'とき', '場合', 'ので', 'から', 'ため',
       '仮定', '小さい', '大きい', '限り', '範囲', '次の項', '高次', '1次', '2次', '一次', '二次', '\\mathcal{O}', 'O(', '近似の', '精度',
       '%', '桁', ' 次', '次まで', '次の', '\\to', '→', '極限', '厳密', '誤差', '展開して', 'の範囲']
SPLIT = re.compile(r'(?<=[．。])|\n')


def problems():
    for f in sorted((ROOT / 'content' / 'problems').glob('*.json')):
        d = json.loads(f.read_text(encoding='utf-8'))
        for p in (d if isinstance(d, list) else d.get('problems', [])):
            hidden = (p.get('quality') or {}).get('status') == 'hidden' or '非表示' in (p.get('tags') or [])
            if not hidden and (p.get('level') or 0) >= 2:
                yield p


def sentences(sol):
    """文に分ける。別行立ての式 \\[ … \\] は直前の文に付ける（式の中の改行で切らない）"""
    out, buf = [], ''
    parts = re.split(r'(\\\[.*?\\\])', sol, flags=re.S)
    for part in parts:
        if part.startswith('\\['):
            if not buf.strip() and out:   # 改行の直後の別行立ての式は，直前の文に付ける
                out[-1] += part
            else:
                buf += part
            continue
        for i, s in enumerate(SPLIT.split(part)):
            if i == 0:
                buf += s
            else:
                if buf.strip():
                    out.append(buf.strip())
                buf = s
    if buf.strip():
        out.append(buf.strip())
    return out


def skip_script(s, j):
    """s[j] から始まる上付き・下付きの中身（{…}・\\命令・1 文字）を読み飛ばした位置"""
    if j >= len(s):
        return j
    if s[j] == '{':
        depth = 0
        for k in range(j, len(s)):
            depth += {'{': 1, '}': -1}.get(s[k], 0)
            if depth == 0:
                return k + 1
        return len(s)
    if s[j] == '\\':
        m = re.match(r'\\[a-zA-Z]+|\\.', s[j:])
        return j + len(m.group(0))
    return j + 1


def skip_limits(s, j):
    """s[j] が「_」：積分の下限・上限（_… ^…）を読み飛ばした位置"""
    while j < len(s) and s[j] in '_^':
        j = skip_script(s, j + 1)
    return j


def has(text, words):
    return any(w in text for w in words)


def detect(p):
    sol = ((p.get('solutions') or [{}])[0] or {}).get('tex', '') or ''
    ss = sentences(sol)
    hits = []
    for i, s in enumerate(ss):
        near = ' '.join(ss[max(0, i - 1):i + 2])
        prev = ' '.join(ss[max(0, i - 1):i + 1])
        m = INTEGRAL.search(s)
        j = skip_limits(s, m.end() - 1) if m else 0
        if m and '=' in s[j:] and not has(near, INT_HOW):
            body = s[j:s.index('=', j)]   # 積分の上下限の後から最初の「=」まで（被積分関数）
            if has(body, NONELEM):
                hits.append(('integral', i, s))
        if APPROX.search(s) and not has(prev, WHY) and not numeric_only(s):
            hits.append(('approx', i, s))
    return hits


def snippet(s, n=90):
    s = re.sub(r'\s+', ' ', s)
    return s if len(s) <= n else s[:n] + '…'


def main():
    rows, n_by_level = [], Counter()
    for p in problems():
        n_by_level[p['level']] += 1
        for kind, i, s in detect(p):
            rows.append({'id': p['id'], 'level': p['level'], 'kind': kind, 'sentence': i, 'snippet': snippet(s)})
    probs = defaultdict(set)
    for r in rows:
        probs[(r['kind'], r['level'])].add(r['id'])
    summary = {'note': 'AI が機械的に拾った行間の候補（判定ではない）。精度は docs/SPINOZA_V018_AUDIT.md の §9',
               'problems': {LEVELS[l]: n_by_level[l] for l in sorted(n_by_level)}, 'byKind': {}}
    for kind in ('integral', 'approx'):
        summary['byKind'][kind] = {
            'hits': sum(1 for r in rows if r['kind'] == kind),
            'problems': len({r['id'] for r in rows if r['kind'] == kind}),
            'shareByLevel': {LEVELS[l]: round(len(probs[(kind, l)]) / n_by_level[l], 3) for l in sorted(n_by_level)},
        }
    if '--sample' in sys.argv:
        k = int(sys.argv[sys.argv.index('--sample') + 1])
        seed = int(sys.argv[sys.argv.index('--seed') + 1]) if '--seed' in sys.argv else 18
        rnd = random.Random(seed)
        for kind in ('integral', 'approx'):
            pool = [r for r in rows if r['kind'] == kind]
            pick = rnd.sample(pool, min(k, len(pool)))
            print(f'== {kind}')
            for r in pick:
                print(r['id'], r['sentence'], r['snippet'])
        return
    if '--print' in sys.argv:
        print(json.dumps(summary, ensure_ascii=False, indent=1))
        return
    import io
    buf = io.StringIO(newline='')
    w = csv.DictWriter(buf, fieldnames=['id', 'level', 'kind', 'sentence', 'snippet'], lineterminator='\n')
    w.writeheader()
    w.writerows(sorted(rows, key=lambda r: (r['kind'], -r['level'], r['id'], r['sentence'])))
    files = {OUT / 'gap_summary.json': json.dumps(summary, ensure_ascii=False, indent=1) + '\n', OUT / 'gap_candidates.csv': buf.getvalue()}
    if '--check' in sys.argv:   # tests/run.mjs：今の問題データと合っているか
        stale = [f.name for f, t in files.items() if not f.exists() or f.read_text(encoding='utf-8') != t]
        print('行間の候補（docs/audit/v018/gap_*）は最新' if not stale else f'古い：{", ".join(stale)} → python3 tools/audit_gaps.py')
        sys.exit(1 if stale else 0)
    OUT.mkdir(parents=True, exist_ok=True)
    for f, t in files.items():
        f.write_text(t, encoding='utf-8')
    print(f'書いた：{OUT / "gap_summary.json"}・{OUT / "gap_candidates.csv"}（候補 {len(rows)} 件）')


if __name__ == '__main__':
    main()
