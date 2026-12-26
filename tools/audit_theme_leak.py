#!/usr/bin/env python3
"""題名（theme）が答えを明かしている問題の候補を機械的に拾う（v0.19 監査）。

    python3 tools/audit_theme_leak.py            docs/audit/v019/theme_leak.csv と theme_leak_summary.json を書く
    python3 tools/audit_theme_leak.py --check    書いてあるものが今の問題データと合っているか（古ければ exit 1）
    python3 tools/audit_theme_leak.py --print    件数だけ表示
    python3 tools/audit_theme_leak.py --sample N [--seed S]  N 件を無作為に表示（精度を確かめるため。種は既定 19）

theme は解く前に一覧・見出しに出るので，答えが書いてあると問題を解く意味が薄れる。
対象：表示中の問題（quality.status == 'hidden' と「非表示」タグを除く）。次のどちらかで拾う。
  (number)   theme の数値（有効数字 2 桁以上）が answer.tex の数値と一致し（theme の桁で丸めて一致も可），
             statement.tex には現れない（問題文にある数値は与えられた条件なので除く）
  (relation) theme の「左辺 = 右辺」の右辺（文字を含む式）を正規化したものが answer.tex の正規化に含まれ，
             statement.tex の正規化には含まれない
これは「手がかり」であって判定ではない。精度の見積もりは theme_leak_summary.json の note（AI の判断）。
AI（Claude）が作ったもので，人の確認前。
"""
import csv
import io
import json
import random
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'audit' / 'v019'
LEVELS = ['基礎', '標準', '演習', '院試', '院試難関']

GREEK = {
    'alpha': 'α', 'beta': 'β', 'gamma': 'γ', 'delta': 'δ', 'epsilon': 'ε', 'varepsilon': 'ε', 'zeta': 'ζ', 'eta': 'η',
    'theta': 'θ', 'vartheta': 'θ', 'iota': 'ι', 'kappa': 'κ', 'lambda': 'λ', 'mu': 'μ', 'nu': 'ν', 'xi': 'ξ', 'pi': 'π',
    'rho': 'ρ', 'varrho': 'ρ', 'sigma': 'σ', 'tau': 'τ', 'upsilon': 'υ', 'phi': 'φ', 'varphi': 'φ', 'chi': 'χ', 'psi': 'ψ',
    'omega': 'ω', 'Gamma': 'Γ', 'Delta': 'Δ', 'Theta': 'Θ', 'Lambda': 'Λ', 'Xi': 'Ξ', 'Pi': 'Π', 'Sigma': 'Σ',
    'Phi': 'Φ', 'Psi': 'Ψ', 'Omega': 'Ω', 'hbar': 'ħ', 'ell': 'ℓ', 'infty': '∞', 'sqrt': '√', 'odot': '⊙',
}
SUP = str.maketrans('⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺', '0123456789-+')
SUB = str.maketrans('₀₁₂₃₄₅₆₇₈₉', '0123456789')
UNI = str.maketrans({'−': '-', '–': '-', '×': '*', '·': '*', '⋅': '*', '＝': '=', '（': '(', '）': ')', '，': ',', '／': '/',
                     'ϵ': 'ε', 'ϕ': 'φ', 'ϑ': 'θ', '∝': '∝'})


def problems():
    for f in sorted((ROOT / 'content' / 'problems').glob('*.json')):
        d = json.loads(f.read_text(encoding='utf-8'))
        for p in (d if isinstance(d, list) else d.get('problems', [])):
            hidden = (p.get('quality') or {}).get('status') == 'hidden' or '非表示' in (p.get('tags') or [])
            if not hidden:
                yield p


def tex(p, key):
    v = p.get(key)
    if isinstance(v, dict):
        return v.get('tex') or ''
    return v if isinstance(v, str) else ''


# ---------- 数値 ----------
def plain_numbers(s):
    """LaTeX・Unicode を外して数値の文字列を取り出す（3{,}0 や 1\\,000 も 1 つの数として）"""
    s = s.translate(UNI)
    s = re.sub(r'\{,\}', '.', s)                       # 3{,}0 → 3.0
    s = re.sub(r'(?<=\d)\\[,;! ](?=\d{3}\b)', '', s)   # 1\,000 → 1000
    s = re.sub(r'(?<=\d)[ ,](?=\d{3}(?!\d))', '', s)   # 1 000 / 1,000 → 1000
    s = s.translate(SUP).translate(SUB)
    out = []
    for m in re.finditer(r'(?<![A-Za-z_^\d.])(\d+(?:\.\d+)?)(?![\d])', s):
        prev = s[max(0, m.start() - 2):m.start()]
        if prev.endswith('^') or prev.endswith('_') or re.search(r'[\^_]\{$', prev):
            continue                                   # 指数・添字は値ではない
        out.append(m.group(1))
    return out


def sig_digits(t):
    d = t.replace('.', '').lstrip('0')
    if '.' not in t:
        d = d.rstrip('0')
    return len(d)


def matches(theme_num, ans_nums):
    """theme の数値が answer の数値と一致（theme の小数桁で丸めて一致も可）"""
    a = float(theme_num)
    dec = len(theme_num.split('.')[1]) if '.' in theme_num else 0
    for b in ans_nums:
        bv = float(b)
        if abs(a - bv) <= 1e-9 * max(1, abs(a)):
            return b
        if dec > 0 and sig_digits(b) > sig_digits(theme_num) and round(bv, dec) == a:
            return b
    return None


def number_hits(p):
    theme, st, ans = p.get('theme') or '', tex(p, 'statement'), tex(p, 'answer')
    st_nums = {float(x) for x in plain_numbers(st)}
    ans_nums = plain_numbers(ans)
    hits = []
    for t in dict.fromkeys(plain_numbers(theme)):
        if sig_digits(t) < 2 or float(t) in st_nums:
            continue
        if re.fullmatch(r'(1[5-9]|20)\d\d', t) and re.search(t + r'\s*年', theme):
            continue                                   # 西暦
        b = matches(t, ans_nums)
        if b is not None:
            hits.append((t, f'number: theme の {t} が answer の {b} と一致し，statement に無い'))
    return hits


# ---------- 式 ----------
def norm_expr(s):
    """式の比較用の正規化：LaTeX と Unicode を同じ素朴な文字列にそろえる（空白・括弧・添字記号を消す）"""
    s = s.translate(UNI)
    s = re.sub(r'\\(?:left|right|big|Big|bigg|Bigg|displaystyle|mathrm|mathit|text|rm|operatorname)\b', '', s)
    s = re.sub(r'\\[dt]?frac', r'\\frac', s)
    for _ in range(4):                                 # \frac{a}{b} → a/b（入れ子も数回で）
        s = re.sub(r'\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}', r'(\1)/(\2)', s)
        s = re.sub(r'\\frac\s*(\\?[A-Za-z0-9])\s*\{([^{}]*)\}', r'\1/(\2)', s)
        s = re.sub(r'\\frac\s*\{([^{}]*)\}\s*(\\?[A-Za-z0-9]+)', r'(\1)/\2', s)
        s = re.sub(r'\\frac\s*(\\?[A-Za-z0-9])\s*(\\?[A-Za-z0-9])', r'\1/\2', s)
    s = re.sub(r'\\([A-Za-z]+)', lambda m: GREEK.get(m.group(1), ''), s)
    s = s.translate(SUP).translate(SUB)
    s = re.sub(r'\\.', '', s)
    s = re.sub(r'[\s{}()\[\]$_^*]', '', s)
    return s


EQ = re.compile(r'([^\s=：:，,、（(]{1,12})\s*(?<![<>≤≥≠])=(?!=)\s*([^\s：:，,、]+(?:\s*[^\sぁ-んァ-ヶ一-龥：:，,、][^\s：:，,、]*)*)')


def relation_hits(p):
    theme, st, ans = p.get('theme') or '', tex(p, 'statement'), tex(p, 'answer')
    nst, nans = norm_expr(st), norm_expr(ans)
    hits = []
    for m in EQ.finditer(theme.translate(UNI)):
        rhs_raw = re.split(r'[ぁ-んァ-ヶ一-龥]', m.group(2))[0].strip()
        while rhs_raw.count(')') > rhs_raw.count('(') and rhs_raw.endswith(')'):
            rhs_raw = rhs_raw[:-1].rstrip()            # 「（Q = …，U = 3 m/s）」の閉じ括弧
        if re.match(r'^[-+]?[\d.]+(?:\s*\*\s*10\S*)?\s+[A-Za-zμΩ°%]', rhs_raw):
            continue                                   # 数値＋単位は number で扱う（調整 1）
        rhs = norm_expr(rhs_raw)
        if not re.search(r'[A-Za-zα-ωΑ-Ωħℓ√]', rhs) or len(rhs) < 3:
            continue                                   # 純粋な数値は number で扱う／短すぎる式は偶然一致する
        if re.fullmatch(r'[\d.]+[A-Za-zμΩ°%]{1,4}', rhs):
            continue                                   # 「10 cm」のような数値＋単位
        if rhs in nst or rhs not in nans:
            continue
        hits.append((rhs_raw[:40], f'relation: theme の式 {rhs_raw[:40]} が answer にあり，statement に無い'))
    return hits


def snippet(s, n=60):
    s = re.sub(r'\s+', ' ', s)
    return s if len(s) <= n else s[:n - 1] + '…'


def detect():
    rows, n_by_level = [], Counter()
    for p in problems():
        n_by_level[p['level']] += 1
        seen = set()
        for tok, why in relation_hits(p) + number_hits(p):
            if tok in seen:
                continue
            seen.add(tok)
            rows.append({'id': p['id'], 'level': p['level'], 'theme': snippet(p.get('theme') or ''),
                         'leaked': tok, 'reason': why})
    rows.sort(key=lambda r: (r['id'], r['leaked'], r['reason']))
    return rows, n_by_level


NOTE = ('AI（Claude）が機械的に拾った「theme が答えを明かしている」候補（判定ではない）。'
        '精度の見積もりも AI の判断：未調整版で seed=19 の 15 件を読み，誤検出の型を除くよう 1 回だけ調整し，'
        '調整後に別の seed=2026 の 15 件（調整に使っていない標本）を読んで判定した：14/15（0.93）。詳細は precisionUnseen。人の確認前。')


def main():
    rows, n_by_level = detect()
    ids = sorted({r['id'] for r in rows})
    lv = Counter(); subj = Counter()
    for i in ids:
        r = next(x for x in rows if x['id'] == i)
        lv[r['level']] += 1
        subj[i.split('-')[0]] += 1
    summary = {
        'note': NOTE,
        'precisionUnseen': PRECISION,
        'problemsScanned': sum(n_by_level.values()),
        'flaggedProblems': len(ids),
        'flaggedRows': len(rows),
        'byReason': dict(sorted(Counter(r['reason'].split(':')[0] for r in rows).items())),
        'byLevel': {LEVELS[l]: lv[l] for l in sorted(n_by_level)},
        'bySubject': dict(sorted(subj.items())),
    }
    if '--sample' in sys.argv:
        k = int(sys.argv[sys.argv.index('--sample') + 1])
        seed = int(sys.argv[sys.argv.index('--seed') + 1]) if '--seed' in sys.argv else 19
        rnd = random.Random(seed)
        allp = {p['id']: p for p in problems()}
        for i in rnd.sample(ids, min(k, len(ids))):
            p = allp[i]
            print('==', i, p['level'], '|', p.get('theme'))
            for r in rows:
                if r['id'] == i:
                    print('   ', r['reason'])
            print('   ST:', snippet(tex(p, 'statement'), 300))
            print('   AN:', snippet(tex(p, 'answer'), 300))
        return
    if '--print' in sys.argv:
        print(json.dumps(summary, ensure_ascii=False, indent=1))
        return
    buf = io.StringIO(newline='')
    w = csv.DictWriter(buf, fieldnames=['id', 'level', 'theme', 'leaked', 'reason'], lineterminator='\n')
    w.writeheader()
    w.writerows(rows)
    files = {OUT / 'theme_leak_summary.json': json.dumps(summary, ensure_ascii=False, indent=1) + '\n',
             OUT / 'theme_leak.csv': buf.getvalue()}
    if '--check' in sys.argv:
        stale = [f.name for f, t in files.items() if not f.exists() or f.read_text(encoding='utf-8') != t]
        print('theme の答え漏れ候補（docs/audit/v019/theme_leak*）は最新' if not stale
              else f'古い：{", ".join(stale)} → python3 tools/audit_theme_leak.py')
        sys.exit(1 if stale else 0)
    OUT.mkdir(parents=True, exist_ok=True)
    for f, t in files.items():
        with open(f, 'w', encoding='utf-8', newline='\n') as fh:
            fh.write(t)
    print(f'書いた：{OUT / "theme_leak_summary.json"}・{OUT / "theme_leak.csv"}（{len(ids)} 問・{len(rows)} 行）')


# 別 seed の標本を AI が読んだ結果（調整後のコードに対して）。数値はここに固定して summary に入れる。
PRECISION = {
    'judgedBy': 'AI（Claude）の判断。人の確認前',
    'method': 'flagged 問題から --sample 15 で無作為抽出し，theme・statement・answer を読んで「解く前に答えの値・式が分かるか」を判定',
    'tuningSample': {'seed': 19, 'sampled': 15, 'judgedLeak': 15, 'note': '調整前のコード。数値はすべて本物の漏れ。relation の右辺に「数値＋単位」や閉じ括弧が混ざる型を別に見つけ除いた'},
    'unseenSample': {'seed': 2026, 'sampled': 15, 'judgedLeak': 14, 'precision': 0.93,
                     'falsePositives': ['SM-02-043（F=Nμ−pV は statement の G=F+pV=Nμ の変形で，与えられている）']},
    'knownFalsePositivePatterns': [
        'relation：statement に同じ式が別の形（移項・別記法）で書かれている',
        '「〜を導く／示す」型で theme が導く結果を題として掲げている（意図的な題名かもしれない。人の判断が要る）',
        'number：単位換算した与条件や，有効数字 2 桁の偶然の一致',
    ],
}

if __name__ == '__main__':
    main()
