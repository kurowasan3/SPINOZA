#!/usr/bin/env python3
"""v0.19 監査で誤りが確定した 5 問の訂正案（drafts/solutions/V019-ERRATA.json）を，問題の前提から独立に計算し直して照合する。

訂正案の式を写して比べるのではなく，ハミルトニアン・力の向き・化学ポテンシャル・質量超過・球とひもの幾何から
SymPy または数値計算で結果を出し，下書きの答えと一致するか（と元の誤りが本当に誤りか）を見る。
AI（Claude）が書いた検算で，人の確認の代わりにはならない。content/ は読まない・変えない。
"""
import json
import math
import sys
from pathlib import Path

import sympy as sp

ROOT = Path(__file__).resolve().parent.parent
DRAFT = ROOT / 'drafts' / 'solutions' / 'V019-ERRATA.json'
FAILS = []
IDS = ['X-01-005', 'AM-01-039', 'TD-04-093', 'NU-03-036', 'ME-05-363']


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        FAILS.append(msg)


def load_draft():
    try:
        doc = json.loads(DRAFT.read_text(encoding='utf-8'))
    except (OSError, ValueError) as e:
        ok(False, f'下書きが読めない・JSON でない：{e}')
        return None
    ok(doc.get('schema') == 'spinoza.solutionDrafts/1', '下書き：schema = spinoza.solutionDrafts/1')
    ok(doc.get('group') == 'V019-ERRATA', '下書き：group = V019-ERRATA')
    ok('人の確認' in doc.get('note', '') and 'content' in doc.get('note', ''), '下書き：note に「人の確認前・content に未適用」がある')
    items = {it.get('id'): it for it in doc.get('items', [])}
    ok(sorted(items) == sorted(IDS), '下書き：5 問がそろっている')
    for pid in IDS:
        it = items.get(pid, {})
        ok(it.get('status') == 'ai-draft', f'{pid} status = ai-draft')
        ok(bool(it.get('errors')) and bool(it.get('fix')) and bool(it.get('checks')), f'{pid} errors・fix・checks がある')
    ok(any('要人の判断' in f.get('kind', '') for f in items.get('ME-05-363', {}).get('flags', [])),
       'ME-05-363 に「要人の判断（問題の作り直し）」の印')
    ok(any('要人の確認' in f.get('kind', '') for f in items.get('NU-03-036', {}).get('flags', [])),
       'NU-03-036 に AME 原典を人が確かめる印')
    return items


# ---------------------------------------------------------------- X-01-005
def landau():
    x, ky, hb, q, B, m, px = sp.symbols('x k_y hbar q B m p_x', real=True)
    q, B, m, hb = [sp.Symbol(s, positive=True) for s in ('q', 'B', 'm', 'hbar')]
    charge = -q
    A_y = B * x
    # 運動量は p - (charge) A。p_y -> hbar k_y
    kin_y = hb * ky - charge * A_y
    ok(sp.expand(kin_y - (hb * ky + q * B * x)) == 0, 'X-01-005 (1) 電荷 -q では p_y + qBx（解説の p_y - qBx は誤り）')
    V = kin_y**2 / (2 * m)
    wc = q * B / m
    x0 = sp.solve(sp.diff(V, x), x)[0]
    ok(sp.simplify(x0 + hb * ky / (q * B)) == 0, 'X-01-005 (1) 中心座標 x0 = -ħk_y/(qB)')
    ok(sp.simplify(V - m * wc**2 * (x - x0)**2 / 2) == 0, 'X-01-005 (1) V = mω_c²(x-x0)²/2，ω_c = qB/m')
    # (2) 0 < x0 < Lx を満たす j（k_y = 2πj/Ly）の個数：数値で数える
    qv, Bv, hv, Lx, Ly = 1.0, 3.7, 1.0, 11.0, 13.0
    cnt = sum(1 for j in range(-2000, 2001) if 0 < -hv * (2 * math.pi * j / Ly) / (qv * Bv) < Lx)
    ok(abs(cnt - qv * Bv * Lx * Ly / (2 * math.pi * hv)) <= 1, f'X-01-005 (2) 状態数 {cnt} ≈ qBLxLy/(2πħ)（j<0 の範囲）')
    # (3) スピンなし 2 次元：n_s = πk_F²/(2π)² → A = πk_F² = 4π² n_s
    kF, ns = sp.symbols('k_F n_s', positive=True)
    kF2 = sp.solve(sp.Eq(ns, sp.pi * kF**2 / (2 * sp.pi)**2), kF**2)
    Aval = sp.pi * kF**2
    kF_sol = sp.solve(sp.Eq(ns, sp.pi * kF**2 / (2 * sp.pi)**2), kF)[0]
    Aval = sp.simplify(Aval.subs(kF, kF_sol))
    ok(sp.simplify(Aval - 4 * sp.pi**2 * ns) == 0, 'X-01-005 (3) A = 4π² n_s（スピンなし）')
    onsager = lambda A: 2 * sp.pi * q / (hb * A)
    ok(sp.simplify(onsager(Aval) - q / (2 * sp.pi * hb * ns)) == 0, 'X-01-005 (3) オンサーガー → q/(2πħ n_s) で (3) と一致')
    ok(sp.simplify(onsager(2 * sp.pi**2 * ns) - q / (2 * sp.pi * hb * ns)) != 0, 'X-01-005 (3) 元の A = 2π² n_s では一致しない（元の誤りの確認）')
    del kF2
    # (4) 3 次元・スピン 2
    n3 = sp.Symbol('n_3', positive=True)
    k3 = sp.solve(sp.Eq(n3, 2 * (4 * sp.pi * kF**3 / 3) / (2 * sp.pi)**3), kF)[0]
    ok(sp.simplify(onsager(sp.pi * k3**2) - 2 * q / (hb * (3 * sp.pi**2 * n3)**sp.Rational(2, 3))) == 0,
       'X-01-005 (4) Δ(1/B) = 2q/(ħ(3π²n3)^{2/3})（変更なし）')


# ---------------------------------------------------------------- AM-01-039
def capstan():
    mu, phi, T2, ds, g, m2 = sp.symbols('mu phi T_2 delta_s g m_2', positive=True)
    T = sp.Function('T')
    sol = sp.dsolve(sp.Eq(T(phi).diff(phi), mu * T(phi)), T(phi), ics={T(0): T2}).rhs
    T1 = sol.subs(phi, sp.pi)
    ok(sp.simplify(T1 / T2 - sp.exp(mu * sp.pi)) == 0, 'AM-01-039 (1) T1/T2 = e^{μπ}')
    ok(sp.simplify(sol.subs(phi, (2 * 3 + 1) * sp.pi) / T2 - sp.exp(7 * mu * sp.pi)) == 0, 'AM-01-039 (3) N=3 で e^{7μπ}')
    # (2) 仮想変位：m1 が δs 下がる（y1 = -δs），m2 が δs 上がる。張力はおもりに上向き
    T1s, T2s = sp.symbols('T_1 T_2', positive=True)
    dy1, dy2 = -ds, +ds
    W_tension = T1s * dy1 + T2s * dy2
    ok(sp.expand(W_tension + (T1s - T2s) * ds) == 0, 'AM-01-039 (2) 張力がおもりにする仕事の和 = -(T1-T2)δs（元の答えの + は誤り）')
    m1 = sp.Symbol('m_1', positive=True)
    eq = {T1s: m1 * g, T2s: m2 * g}
    W_grav = -m1 * g * dy1 - m2 * g * dy2      # 重力は下向き
    ok(sp.expand(W_tension.subs(eq) + (m1 - m2) * g * ds) == 0, 'AM-01-039 (2) = -(m1-m2)gδs')
    ok(sp.expand(W_grav - (m1 - m2) * g * ds) == 0, 'AM-01-039 (2) 重力の仮想仕事 = +(m1-m2)gδs ≠ 0')
    # 糸（質量なし）：両端でおもりから受ける力（下向き T1, T2）の仕事 + 摩擦の仕事 = 0
    W_ends = T1s * ds + T2s * (-ds)
    W_fric = -W_ends
    ok(sp.expand(W_fric + (T1s - T2s) * ds) == 0, 'AM-01-039 (2) 摩擦の仕事 = -(T1-T2)δs')
    ok(sp.expand((W_grav + W_fric).subs(eq)) == 0, 'AM-01-039 (2) 系全体：重力 + 摩擦 = 0')
    ok(sp.expand(W_tension + W_fric) != 0, 'AM-01-039 (2) 元の説明（張力の仕事と摩擦の仕事の打ち消し）は成り立たない')


# ---------------------------------------------------------------- TD-04-093
def glass():
    T, a, b, eps = sp.symbols('T alpha beta epsilon', positive=True)
    t = sp.Symbol('t', positive=True)
    sX = sp.integrate(a * t**3 / t, (t, 0, T))
    sG = sp.integrate(b * t / t, (t, 0, T))
    eX = sp.integrate(a * t**3, (t, 0, T))
    eG = eps + sp.integrate(b * t, (t, 0, T))
    dmu = sp.expand((eX - T * sX) - (eG - T * sG))      # μ_X - μ_G（e0 は消える）
    ok(sp.expand(dmu + (a * T**4 / 12 - b * T**2 / 2 + eps)) == 0, 'TD-04-093 (1) α T⁴/12 - β T²/2 + ε = 0')
    L = sp.expand(T * (sG - sX))
    x = sp.Symbol('x', positive=True)
    eps_c = 3 * b**2 / (4 * a)
    poly = sp.expand(12 * (a * x**2 / 12 - b * x / 2 + eps) )
    disc = sp.discriminant(poly, x)
    ok(sp.simplify(disc.subs(eps, eps_c)) == 0, 'TD-04-093 (3) ε = 3β²/(4α) で判別式 0（重根）')
    roots = sp.solve(poly.subs(eps, eps_c), x)
    ok(len(roots) == 1 and sp.simplify(roots[0] - 3 * b / a) == 0, 'TD-04-093 (3) 重根 x = T² = 3β/α')
    ok(sp.simplify(L.subs(T, sp.sqrt(3 * b / a))) == 0, 'TD-04-093 (3) 等号では L = 0')
    ok(sp.simplify(dmu.subs(eps, eps_c) + a / 12 * (T**2 - 3 * b / a)**2) == 0,
       'TD-04-093 (3) 等号では μ_X - μ_G = -(α/12)(T² - 3β/α)² ≤ 0（接するだけで交わらない）')
    # 数値：上限の少し下では T_m で符号が変わり L > 0
    av, bv = 1.3, 0.7
    for frac, expect in ((0.999, True), (0.5, True), (0.1, True)):
        ev = frac * 3 * bv**2 / (4 * av)
        xm = (3 * bv - math.sqrt(9 * bv**2 - 12 * av * ev)) / av
        f = lambda xx: -(av * xx**2 / 12 - bv * xx / 2 + ev)
        crosses = f(xm * 0.99) * f(xm * 1.01) < 0
        Lv = xm * (bv - av * xm / 3)
        ok(crosses == expect and Lv > 0, f'TD-04-093 (3) ε = {frac}·3β²/(4α)：μ の曲線が交わり L = {Lv:.4g} > 0')
    ev = 3 * bv**2 / (4 * av)
    xs = [i * 0.01 for i in range(1, 2000)]
    ok(all(-(av * xx**2 / 12 - bv * xx / 2 + ev) <= 1e-12 for xx in xs), 'TD-04-093 (3) 等号では μ_X ≤ μ_G がどこでも成り立つ（転移なし）')


# ---------------------------------------------------------------- NU-03-036
def nuclear(items):
    fix = items['NU-03-036']['fix']
    D = fix['data_micro_u']
    U = 931.494e-6   # MeV / μu
    # verify_results.json の AME2020 由来の原子質量から質量超過を出し直す
    vr = json.loads((ROOT / 'docs' / 'audit' / 'v019' / 'verify_results.json').read_text(encoding='utf-8'))
    calc = vr['NU-03-036']['calc']
    masses = {'Th229': (229, 229.0317614), 'Ra225': (225, 225.0236105), 'Ac229': (229, 229.032947),
              'Pa229': (229, 229.0320956), 'He4': (4, 4.00260325)}
    for k, (A, M) in masses.items():
        ok(str(M) in calc, f'NU-03-036 {k} の原子質量 {M} u が verify_results.json にある')
        ok(abs((M - A) * 1e6 - D[k]) <= 1.0, f'NU-03-036 {k}：Δ = {(M - A) * 1e6:.1f} μu ≈ 下書き {D[k]}')
    Qa = (D['Th229'] - D['Ra225'] - D['He4']) * U
    Ta, TRa = Qa * 225 / 229, Qa * 4 / 229
    # 非相対論の 2 体崩壊：運動量保存とエネルギー保存から独立に解く
    Tal, TR = sp.symbols('T_a T_R', positive=True)
    s = sp.solve([sp.Eq(Tal + TR, Qa), sp.Eq(4 * Tal, 225 * TR)], [Tal, TR])
    ok(abs(float(s[Tal]) - Ta) < 1e-9 and abs(float(s[TR]) - TRa) < 1e-9, 'NU-03-036 (1) 運動量保存から T_α・T_Ra')
    Qb = (D['Ac229'] - D['Th229']) * U
    Qec = (D['Pa229'] - D['Th229']) * U
    ans = fix['answer']
    for name, val, txt in (('Q_α', Qa, '5.17'), ('T_α', Ta, '5.08'), ('T_Ra', TRa, '0.090'),
                           ('Q_β-', Qb, '1.10'), ('Q_EC', Qec, '0.312')):
        ok(f'{float(txt):.{len(txt.split(".")[1])}f}' == f'{val:.{len(txt.split(".")[1])}f}' and txt in ans,
           f'NU-03-036 {name} = {val:.4f} MeV → 答えの {txt}')
    ok(Qb > 0 and 0 < Qec < 2 * 0.511, 'NU-03-036 (2) Ac は β-，Pa は EC のみ（β+ は不可）')
    ok(D['Th229'] < D['Ac229'] and D['Th229'] < D['Pa229'], 'NU-03-036 (3) Th は同重体の極小')
    # verify_results.json の実際の Q 値（5.168・1.104・0.311）と 0.002 MeV 以内
    for v, ref in ((Qa, 5.168), (Qb, 1.104), (Qec, 0.311)):
        ok(abs(v - ref) < 2e-3, f'NU-03-036 {v:.4f} MeV ≈ 独立の検算の {ref}')
    ok(all(str(D[k]) in fix['statement'] for k in D), 'NU-03-036 問題文の案に下書きの数値がすべて入っている')


# ---------------------------------------------------------------- ME-05-363
def _sub(p, q):
    return (p[0] - q[0], p[1] - q[1])


def _dot(p, q):
    return p[0] * q[0] + p[1] * q[1]


def _segdist(c, p0, p1):
    d = _sub(p1, p0)
    if _dot(d, d) < 1e-30:
        return math.hypot(*_sub(c, p0))
    t = max(0.0, min(1.0, _dot(_sub(c, p0), d) / _dot(d, d)))
    return math.hypot(c[0] - p0[0] - t * d[0], c[1] - p0[1] - t * d[1])


def _solve2(u, v, b):
    det = u[0] * v[1] - u[1] * v[0]
    return ((b[0] * v[1] - b[1] * v[0]) / det, (u[0] * b[1] - u[1] * b[0]) / det)


def spheres(L, r, a=1.0):
    """釘 P を原点。d1, d2 はモーメントのつりあいと d1 + d2 = L + 2a から（m2 = 1, g = 1）。"""
    D = L + 2 * a
    d1, d2 = D / (1 + r), r * D / (1 + r)
    c2t = (d1 * d1 + d2 * d2 - 4 * a * a) / (2 * d1 * d2)
    if abs(c2t) > 1 - 1e-12:
        return None
    th = math.acos(c2t) / 2
    C1 = (-d1 * math.sin(th), -d1 * math.cos(th))
    C2 = (d2 * math.sin(th), -d2 * math.cos(th))
    A1 = (C1[0] * (d1 - a) / d1, C1[1] * (d1 - a) / d1)
    A2 = (C2[0] * (d2 - a) / d2, C2[1] * (d2 - a) / d2)
    n = _sub(C1, C2)
    nn = math.hypot(*n)
    n = (n[0] / nn, n[1] / nn)
    # 各球：張力（P の向き）+ 重力 + 接触抗力 = 0
    T1, N1 = _solve2((-C1[0] / d1, -C1[1] / d1), n, (0.0, r))
    T2, N2 = _solve2((-C2[0] / d2, -C2[1] / d2), (-n[0], -n[1]), (0.0, 1.0))
    return dict(d1=d1, d2=d2, c2t=c2t, th=th, T1=T1, T2=T2, N1=N1, N2=N2,
                clear21=_segdist(C1, (0.0, 0.0), A2), clear12=_segdist(C2, (0.0, 0.0), A1),
                alpha=math.degrees(math.asin((d2 - d1) * math.cos(th) / (2 * a))))


def feasible(L, r):
    c = spheres(L, r)
    return (c is not None and c['d1'] >= 1 - 1e-12 and c['clear21'] >= 1 - 1e-12
            and c['clear12'] >= 1 - 1e-12 and c['N1'] >= 0 and c['N2'] >= 0)


def geometry(items):
    # 元の誤りの確認
    c = spheres(1.0, 3.0)
    ok(c['d1'] < 1, f'ME-05-363 元の (3)：L=a, m1/m2=3 は (L+4a)/L=5 以下だが d1 = {c["d1"]:.2f}a < a')
    c = spheres(3.0, 2.0)
    ok(abs(c['c2t'] - 0.89) < 1e-12, 'ME-05-363 元の (4)：cos2θ = 0.89（計算そのものは合う）')
    ok(abs(c['clear21'] - 0.760) < 1e-3, f'ME-05-363 元の (4)：球 2 へのひもが球 1 の中心から {c["clear21"]:.3f}a を通る（< a，配置不可能）')
    # 上限の走査
    ref = {0.5: 1.5, 1.0: 1.917, 2.0: 1.953, 3.0: 1.798, 5.0: 1.565, 10.0: 1.315}
    for L, want in ref.items():
        top = (L + 4) / L
        rs = [1 + (top - 1) * i / 40000 for i in range(1, 40001)]
        f = [feasible(L, r) for r in rs]
        k = max(i for i in range(len(rs)) if f[i])
        ok(all(f[:k + 1]) and abs(rs[k] - want) < 2e-3, f'ME-05-363 L={L}a：上限 {rs[k]:.4f}（独立の検算 {want}，元の答え {top:.3f}）')
    # SymPy：境界 d1² sin²2θ = a² の多項式
    Ls, r = sp.symbols('L r', positive=True)
    d1 = (Ls + 2) / (1 + r)
    d2 = r * (Ls + 2) / (1 + r)
    cc = (d1**2 + d2**2 - 4) / (2 * d1 * d2)
    num = sp.numer(sp.together(d1**2 * (1 - cc**2) - 1))
    P = ((Ls**4 + 8 * Ls**3 + 20 * Ls**2 + 16 * Ls + 16) * r**2
         - 2 * Ls * (Ls + 4) * (Ls**2 + 4 * Ls + 8) * r + Ls**2 * (Ls + 4)**2)
    ratio = sp.cancel(num / P)
    ok(sp.expand(ratio + (r + 1)**2) == 0, 'ME-05-363 (3) d1²sin²2θ - a² の分子 = -(1+r)²×（下書きの 2 次式）なので，条件は 2 次式 ≤ 0')
    ok(sp.expand(P.subs(Ls, 3) - (541 * r**2 - 1218 * r + 441)) == 0, 'ME-05-363 (3) L=3a で 541r² - 1218r + 441')
    rmax = (609 + 210 * sp.sqrt(3)) / 541
    ok(sp.simplify((541 * r**2 - 1218 * r + 441).subs(r, rmax)) == 0 and abs(float(rmax) - 1.798) < 1e-3,
       f'ME-05-363 (3) L=3a の上限 (609+210√3)/541 = {float(rmax):.4f}')
    c = spheres(3.0, float(rmax))
    ok(abs(c['d1'] * math.cos(2 * c['th'])) <= c['d2'] - 1 and c['th'] < math.pi / 4,
       'ME-05-363 (3) 上限で垂線の足はひもの上（d1 sin2θ が距離そのもの）')
    # (i) と (iii) の切り替わり L = (√3-1)a
    Lc = math.sqrt(3) - 1
    c = spheres(Lc, Lc + 1)
    ok(abs(c['d1'] - 1) < 1e-12 and abs(c['c2t']) < 1e-9, 'ME-05-363 (3) L=(√3-1)a で d1 = a かつ 2θ = 90°')
    # 案の (4)：L = 3a, m1 = 3/2 m2
    c = spheres(3.0, 1.5)
    ok(feasible(3.0, 1.5), 'ME-05-363 案 (4)：L=3a, m1/m2=3/2 はすべての条件を満たす')
    ok(abs(c['d1'] - 2) < 1e-12 and abs(c['d2'] - 3) < 1e-12 and abs(c['c2t'] - 0.75) < 1e-12, 'ME-05-363 案 (4) d1=2a, d2=3a, cos2θ=3/4')
    ok(abs(c['T1'] - 5 / math.sqrt(14)) < 1e-12 and abs(c['T2'] - 5 / math.sqrt(14)) < 1e-12,
       f'ME-05-363 案 (4) 各球のつりあいの張力が一致：T = 5/√14 = {5 / math.sqrt(14):.3f} m2 g')
    ok(c['N1'] > 0 and abs(c['N1'] - c['N2']) < 1e-12, 'ME-05-363 案 (4) 接触抗力 > 0（作用反作用で等しい）')
    ok(abs(c['alpha'] - math.degrees(math.asin(math.sqrt(14) / 8))) < 1e-9 and abs(c['alpha'] - 27.9) < 0.05,
       f'ME-05-363 案 (4) α = {c["alpha"]:.2f}°')
    ok(abs(c['clear21'] - math.sqrt(7) / 2) < 1e-12, 'ME-05-363 案 (4) d1 sin2θ = √7/2 a ≥ a')
    ans = items['ME-05-363']['fix']['answer']
    ok('541r^2-1218r+441' in ans and '27.9' in ans and '\\sqrt{14}' in ans, 'ME-05-363 下書きの答えに上の数値がある')
    ok(items['ME-05-363']['fix'].get('proposal_only') is True, 'ME-05-363 fix は提案（proposal_only）')


def main():
    items = load_draft()
    landau()
    capstan()
    glass()
    if items:
        nuclear(items)
        geometry(items)
    print()
    if FAILS:
        print(f'✗ {len(FAILS)} 件が失敗')
        sys.exit(1)
    print('✓ すべて通過（AI の検算。人の確認の代わりではない）')


if __name__ == '__main__':
    main()
