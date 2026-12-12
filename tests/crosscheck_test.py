#!/usr/bin/env python3
"""tools/crosscheck_answers.py（入力用の答えと元の答えの照合）の単体テスト。
PHASE 1-0 で直した読み違い（m_π・d の掛け算・\\, での分割・\\big）が戻らないことを確かめる。"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'tools'))
import crosscheck_answers as C

passed = failed = 0
def ok(c, m):
    global passed, failed
    if c: passed += 1
    else: failed += 1; print('  FAIL ' + m)

def match(tex, plain):
    vs = C.tex_values('$' + tex + '$')
    p = C.plain_to_sympy(plain)
    return any(C.same(v, p) for v in vs)

# ---- 直した読み違い：一致するべきもの
for tex, plain, m in [
    (r'm_\pi c^2', 'm_π c^2', 'm_π は1つの記号（π と m の積ではない）'),
    (r'2\, ab', '2ab', r'\, の「,」で式を分けない（係数 2 が落ちない）'),
    (r'3\,\mathrm{m/s}', '3', '末尾の単位を取る'),
    (r'\big(a+b\big)^2', '(a+b)^2', r'\big( \big) を括弧として読む'),
    (r'\Bigl(\frac{a}{b}\Bigr)', 'a/b', r'\Bigl \Bigr も同じ'),
    (r'dx', 'd x', 'dx は d と x の積（微分記号でない）'),
    (r'v\,dt', 'v d t', r'v\,dt も積'),
    (r'\frac{d}{2}', 'd/2', '単独の d は変数'),
    (r'\delta x', 'δ x', r'\delta の d は d として読まない'),
    (r'\frac{1}{2}mv^2', 'mv^2/2', '基本形'),
    (r'2\pi r', '2πr', 'π は定数'),
]:
    ok(match(tex, plain), m + f'：{tex} ≡ {plain}')

# ---- 一致してはいけないもの（照合が緩くなっていないこと）
for tex, plain, m in [
    (r'2\, ab', 'ab', '係数の違いを見逃さない'),
    (r'm_\pi c^2', 'π m c^2', 'm_π と π·m を区別する'),
    (r'\big(a+b\big)^2', 'a^2+b^2', '展開の誤りを見逃さない'),
]:
    ok(not match(tex, plain), m + f'：{tex} ≢ {plain}')

print(f'crosscheck_answers: {passed} 件合格' + (f'、{failed} 件失敗' if failed else ''))
sys.exit(1 if failed else 0)
