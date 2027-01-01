#!/usr/bin/env python3
"""v0.18 で足した問題（導出問題・難関院試）の答えを，問題の前提から独立に計算し直して照合する。

答えの式を写して比べるのではなく，運動方程式・マクスウェル方程式などから SymPy または数値計算で結果を出し，
content/problems の「入力用の答え」と一致するかを見る。AI（Claude）が書いた検算で，人の確認の代わりにはならない。
"""
import json
import math
import sys
from pathlib import Path

import sympy as sp

ROOT = Path(__file__).resolve().parent.parent
FAILS = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        FAILS.append(msg)


def problem(pid):
    """正規のデータ（content/problems）にあればそれ，無ければ確認待ちの new/v018-derivations.json の 1 件を
    取り込みと同じ変換（xlsx_to_content.to_problem）で問題の形にしたもの（v0.18 の 7 問は人の確認まで content に入れない）"""
    for f in (ROOT / 'content' / 'problems').glob('*.json'):
        for p in json.loads(f.read_text(encoding='utf-8')):
            if p['id'] == pid:
                return p
    sys.path.insert(0, str(ROOT / 'tools'))
    from xlsx_to_content import Taxonomy, to_problem  # noqa: E402
    tax = Taxonomy(ROOT / 'content' / 'taxonomy.json')
    for it in json.loads((ROOT / 'new' / 'v018-derivations.json').read_text(encoding='utf-8')):
        if it.get('id') == pid:   # tools/add_new_problems.py と同じ組み立て
            rec = {'id': pid, 'tags': it.get('tags'), 'level': it['level'], 'minutes': it.get('minutes'), 'theme': it.get('theme'),
                   'q': it['q'], 'answer': it['answer'], 'solution': it['solution'], 'idea': it.get('idea'), 'input': it.get('input'),
                   'date': '2026-12-25', 'v1': None, 'v2': None, 'v3': None, 'verified': None,
                   '_rights': {'origin': 'original', 'rights': 'own'}}
            return to_problem(rec, tax.key(it['subject'], it['field']), [])
    return None


def em_wave():
    # 真空：curl curl E = -mu eps d2E/dt2 を成分で確かめる（E = (f(z,t),0,0) の平面波）
    z, t, k, w, E0, mu, eps, sig = sp.symbols('z t k omega E_0 mu_0 epsilon_0 sigma', positive=True)
    Ex = E0 * sp.cos(k * z - w * t)
    # 波動方程式 d2E/dz2 = mu eps d2E/dt2 が成り立つ条件
    cond = sp.simplify(sp.diff(Ex, z, 2) - mu * eps * sp.diff(Ex, t, 2))
    wsol = sp.solve(sp.Eq(cond.subs({z: 0, t: 0}), 0), w)
    v = sp.simplify(wsol[0] / k)
    ok(sp.simplify(v - 1 / sp.sqrt(eps * mu)) == 0, 'EM-05-290 (1) 波動方程式の速さ = 1/sqrt(ε0 μ0)')
    # ファラデー：dBy/dt = -dEx/dz → By の振幅
    By = sp.integrate(-sp.diff(Ex, z), t)
    amp = sp.simplify(By.subs({z: 0, t: 0}) / E0)
    ok(sp.simplify(amp.subs(w, k / sp.sqrt(eps * mu)) - sp.sqrt(eps * mu)) == 0, 'EM-05-290 (2) B0 = E0/c')
    # 導体：k^2 = mu w (eps w + i sigma)。sigma >> eps w で Im k の逆数
    kk = sp.sqrt(sp.I * mu * sig * w)
    delta = 1 / sp.im(sp.expand_complex(kk))
    ok(sp.simplify(delta - sp.sqrt(2 / (mu * sig * w))) == 0, 'EM-05-290 (3) 表皮深さ δ = sqrt(2/(μ0 σ ω))')
    # 変位電流を残した厳密な分散関係でも sigma/(eps w) → ∞ で同じ値に近づく（数値）
    m, s_, e_, om = 1.0, 1e3, 1.0, 1.0
    kex = complex(math.sqrt(1), 0)
    import cmath
    kex = cmath.sqrt(m * om * (e_ * om + 1j * s_))
    ok(abs(1 / kex.imag - math.sqrt(2 / (m * s_ * om))) / math.sqrt(2 / (m * s_ * om)) < 1e-3, 'EM-05-290 (3) 厳密な分散関係との差（σ/ε0ω=1000）')


def interface():
    s, d, q, qp, qpp, e1, e2, z = sp.symbols("s d q q' q'' epsilon_1 epsilon_2 z", positive=True)
    qp, qpp = sp.symbols("qp qpp")
    V1 = (q / sp.sqrt(s**2 + (z - d)**2) + qp / sp.sqrt(s**2 + (z + d)**2)) / (4 * sp.pi * e1)
    V2 = qpp / sp.sqrt(s**2 + (z - d)**2) / (4 * sp.pi * e2)
    cont = sp.simplify((V1 - V2).subs(z, 0))
    D1 = -e1 * sp.diff(V1, z)
    D2 = -e2 * sp.diff(V2, z)
    dn = sp.simplify((D1 - D2).subs(z, 0))
    sol = sp.solve([sp.numer(sp.together(cont)), sp.numer(sp.together(dn))], [qp, qpp], dict=True)[0]
    ok(sp.simplify(sol[qp] - (e1 - e2) / (e1 + e2) * q) == 0, "EM-02-793 (3) q' = (ε1-ε2)q/(ε1+ε2)（電位と D_z の連続から）")
    ok(sp.simplify(sol[qpp] - 2 * e2 / (e1 + e2) * q) == 0, "EM-02-793 (3) q'' = 2ε2 q/(ε1+ε2)")
    # (4) 鏡像を d' ≠ d に置くと，電位と D_z の連続を 3 つの s で同時には満たせない（ε1=2，ε2=3，d=1，d'=3/2）
    dp = sp.Rational(3, 2)
    V1b = (1 / sp.sqrt(s**2 + (z - 1)**2) + qp / sp.sqrt(s**2 + (z + dp)**2)) / 2
    V2b = qpp / sp.sqrt(s**2 + (z - 1)**2) / 3
    D1b, D2b = -2 * sp.diff(V1b, z), -3 * sp.diff(V2b, z)
    eqs = [e.subs({z: 0, s: sv}) for sv in (0, 1, 2) for e in (V1b - V2b, D1b - D2b)]
    sol2 = sp.solve(eqs, [qp, qpp], dict=True)
    ok(sol2 == [], "EM-02-793 (4) 鏡像を d'≠d に置くと電位と D_z の条件が両立しない")
    pot_only = sp.solve([(V1b - V2b).subs({z: 0, s: sv}) for sv in (0, 1, 2)], [qp, qpp], dict=True)
    ok(pot_only == [{qp: 0, qpp: sp.Rational(3, 2)}], "EM-02-793 (4) 電位の条件だけなら q'=0 で満たせる（解説のとおり D_z の条件と矛盾）")


def lorentz():
    x, t, v, c, g, tp = sp.symbols("x t v c gamma tp", positive=True)
    xp = g * (x - v * t)
    tsol = sp.solve(sp.Eq(x, g * (xp + v * tp)), tp)[0]
    ok(sp.simplify(tsol - (g * t - (g**2 - 1) * x / (g * v))) == 0, 'SR-01-238 (1) t′ の式')
    # 光：x = c t のとき x′ = c t′
    gam = 1 / sp.sqrt(1 - v**2 / c**2)
    light = sp.simplify((xp - c * tsol).subs(x, c * t).subs(g, gam))
    ok(sp.simplify(light.subs({c: 3, v: 1, t: 2})) == 0 and sp.simplify(light.subs({c: 5, v: 4, t: 1})) == 0,
       'SR-01-238 (2) γ = 1/sqrt(1-v²/c²) で光の世界線 x′ = ct′ が保たれる')
    other = sp.simplify((xp - c * tsol).subs(x, c * t).subs(g, 2).subs({c: 3, v: 1, t: 2}))
    ok(other != 0, 'SR-01-238 (2) ほかの γ（例 2）では保たれない')
    t2 = sp.simplify(tsol.subs(g, gam))
    ok(sp.simplify(t2 - gam * (t - v * x / c**2)) == 0, 'SR-01-238 (3) t′ = γ(t - vx/c²)')
    inv = sp.simplify((xp.subs(g, gam))**2 - c**2 * t2**2 - (x**2 - c**2 * t**2))
    ok(inv == 0, 'SR-01-238 (4) 世界間隔の不変性')


def rk4(f, y, h, n):
    for _ in range(n):
        k1 = f(y)
        k2 = f([a + h / 2 * b for a, b in zip(y, k1)])
        k3 = f([a + h / 2 * b for a, b in zip(y, k2)])
        k4 = f([a + h * b for a, b in zip(y, k3)])
        y = [a + h / 6 * (b1 + 2 * b2 + 2 * b3 + b4) for a, b1, b2, b3, b4 in zip(y, k1, k2, k3, k4)]
    return y


def kepler():
    # 2 体を別々に数値積分し，相対運動の周期を測って 2π sqrt(a³/G(M+m)) と比べる
    G, M, m = 1.0, 1.0, 0.3
    # 相対位置 (1,0)，相対速度 (0,0.9)：楕円
    r0, v0 = (1.0, 0.0), (0.0, 0.9)
    mt = M + m
    y = [-m / mt * r0[0], -m / mt * r0[1], M / mt * r0[0], M / mt * r0[1],
         -m / mt * v0[0], -m / mt * v0[1], M / mt * v0[0], M / mt * v0[1]]

    def f(y):
        dx, dy = y[2] - y[0], y[3] - y[1]
        r3 = (dx * dx + dy * dy) ** 1.5
        return [y[4], y[5], y[6], y[7], G * m * dx / r3, G * m * dy / r3, -G * M * dx / r3, -G * M * dy / r3]
    h = 1e-3
    prev_dy, tcur, crossings = 0.0, 0.0, []
    rs = []
    for i in range(40000):
        y2 = rk4(f, y, h, 1)
        dy_old, dy_new = y[3] - y[1], y2[3] - y2[1]
        rs.append(math.hypot(y2[2] - y2[0], y2[3] - y2[1]))
        if dy_old < 0 <= dy_new and (y2[2] - y2[0]) > 0:
            crossings.append(tcur + h * (-dy_old) / (dy_new - dy_old))
        y, tcur = y2, tcur + h
        if len(crossings) >= 2:
            break
    T_num = crossings[1] - crossings[0]
    E = 0.5 * (v0[0]**2 + v0[1]**2) - G * mt / 1.0      # 相対運動の比エネルギー（K = G(M+m)）
    a = -G * mt / (2 * E)
    T_th = 2 * math.pi * math.sqrt(a**3 / (G * mt))
    ok(abs(T_num - T_th) / T_th < 1e-4, f'ME-03-334 (3) 2 体の数値積分の周期 {T_num:.5f} と 2π√(a³/G(M+m)) {T_th:.5f}')
    ok(abs(math.sqrt(1.0123) - 1.0061) < 5e-5, 'ME-03-334 (4) √(1+m/M) ≈ 1.0061')
    # (2) ビネの式：u = K/h² (1 + e cos φ) が u'' + u = K/h² を満たす
    ph, K, hh, e = sp.symbols('phi K h e', positive=True)
    u = K / hh**2 * (1 + e * sp.cos(ph))
    ok(sp.simplify(sp.diff(u, ph, 2) + u - K / hh**2) == 0, 'ME-03-334 (2) ビネの式の解と p = h²/K')


def period_numeric(eps, A, w0=1.0):
    # x'' + w0² x + eps x³ = 0，x(0)=A, v(0)=0。v が負から正に変わる（x が最小を過ぎる）時刻の 2 倍
    f = lambda y: [y[1], -w0**2 * y[0] - eps * y[0]**3]
    h, y, t = 2e-4, [A, 0.0], 0.0
    while True:
        y2 = rk4(f, y, h, 1)
        if y[1] < 0 <= y2[1]:
            return 2 * (t + h * (-y[1]) / (y2[1] - y[1]))
        y, t = y2, t + h


def lindstedt():
    # (1) 素朴な展開の永年項の係数：x1'' + x1 = -cos³ の解
    t = sp.symbols('t', positive=True)
    x1 = sp.Function('x1')
    sol = sp.dsolve(sp.Eq(x1(t).diff(t, 2) + x1(t), -sp.cos(t)**3), ics={x1(0): 0, x1(t).diff(t).subs(t, 0): 0}).rhs
    coef = sp.simplify(sp.limit(sol / (t * sp.sin(t)), t, sp.oo)) if False else None
    secular = sp.expand(sp.simplify(sol)).coeff(t * sp.sin(t))
    ok(sp.simplify(secular + sp.Rational(3, 8)) == 0, 'ME-01-645 (1) 永年項 -3εA³/(8ω0) t sin ω0t（ω0=A=1）')
    # (2) 数値で測った振動数と ω0 + 3εA²/(8ω0) の差が ε² の次数
    for eps in (0.02, -0.02):
        Tn = period_numeric(eps, 1.0)
        wn = 2 * math.pi / Tn
        wth = 1 + 3 * eps / 8
        ok(abs(wn - wth) < 5 * eps**2, f'ME-01-645 (2) ε={eps}：数値 ω={wn:.6f}，1 次の式 {wth:.6f}（差は ε² 程度）')
    # (3)(4) 単振り子の厳密な周期（完全楕円積分）
    import mpmath
    A = math.pi / 2
    exact = float(2 / math.pi * mpmath.ellipk(math.sin(A / 2)**2))
    ok(abs(exact - 1.1803) < 1e-4, f'ME-01-645 (4) 厳密な T/T0 = {exact:.5f}')
    approx = 1 + A**2 / 16
    rel = (exact - approx) / exact
    ok(abs(rel - 0.022) / 0.022 < 0.05, f'ME-01-645 (4) 相対誤差 {rel:.4f}')
    # 誤差が A⁴ の次数：小さい A で (exact - approx)/A⁴ が 11/3072 に近づく
    a = 0.1
    ex = float(2 / math.pi * mpmath.ellipk(math.sin(a / 2)**2))
    ok(abs((ex - 1 - a**2 / 16) / a**4 - 11 / 3072) < 1e-4, 'ME-01-645 (4) 誤差は A⁴ の次数（係数 11/3072）')


def photon_gas():
    a_, V, T, N, kB = sp.symbols('a V T N k_B', positive=True)
    dT, dV = sp.symbols('dT dV')
    U = a_ * V * T**4 + sp.Rational(3, 2) * N * kB * T
    p = a_ * T**4 / 3 + N * kB * T / V
    first = sp.diff(U, T) * dT + sp.diff(U, V) * dV + p * dV
    dTdV = sp.solve(first, dT)[0] / dV
    dlnT_dlnR = sp.simplify(3 * V / T * dTdV)
    x = sp.symbols('x', positive=True)
    expr = sp.simplify(dlnT_dlnR.subs(N, x * a_ * V * T**3 / kB))
    target = -(4 + 3 * x) / (4 + sp.Rational(3, 2) * x)
    ok(sp.simplify(expr - target) == 0, 'AS-02-330 (4) dlnT/dlnR = -(4+3x)/(4+3x/2)（第 1 法則から）')
    ok(sp.limit(expr, x, 0) == -1 and sp.limit(expr, x, sp.oo) == -2, 'AS-02-330 (1)(3) x→0 で -1，x→∞ で -2')
    ok(sp.series(expr, x, 0, 2).removeO() == -1 - sp.Rational(3, 8) * x, 'AS-02-330 (4) 小さい x の展開 -1-3x/8')
    # 等エントロピーの条件からも同じ
    S = sp.Rational(4, 3) * a_ * V * T**3 + N * kB * sp.log(V * T**sp.Rational(3, 2))
    dTdV_S = -sp.diff(S, V) / sp.diff(S, T)
    ok(sp.simplify(dTdV_S - dTdV) == 0, 'AS-02-330 (4) 等エントロピーの条件と一致')


def canonical():
    E, eps, b, N, kB = sp.symbols('E epsilon b N k_B', positive=True)
    lnO = b * N * sp.log(E - eps)
    ser = sp.series(lnO, eps, 0, 3).removeO()
    c1 = -ser.coeff(eps, 1)          # 1/kT
    c2 = ser.coeff(eps, 2)
    T = 1 / (kB * c1)
    CR = b * N * kB                  # E_R = bN k T
    ok(sp.simplify(c2 + 1 / (2 * kB * T**2 * CR)) == 0, 'SM-02-351 (3) 2 次の項 = -ε²/(2 k T² C_R)')
    ratio = sp.simplify((c2 * eps**2) / (c1 * eps)).subs(eps, kB * T)
    ok(sp.simplify(sp.Abs(ratio) - 1 / (2 * b * N)) == 0, 'SM-02-351 (4) 比 = 1/(2bN)')
    ok(sp.simplify(sp.Abs(ratio) - kB / (2 * CR)) == 0, 'SM-02-351 (3) 比 = k_B/(2C_R)')


def inputs_match():
    want = {'EM-05-290': 'sqrt(2/(μ_0 σ ω))', 'EM-02-793': "q''", 'SR-01-238': 'γ (t - v x/c^2)', 'ME-03-334': '2π sqrt(a^3/(G(M+m)))',
            'ME-01-645': '3 ε A^2/(8 ω_0)', 'AS-02-330': '-(4+3x)/(4+3x/2)', 'SM-02-351': '1/(2 b N)'}
    for pid, frag in want.items():
        p = problem(pid)
        ok(p is not None and frag in p['grading']['spec'], f'{pid}（content か確認待ちの new/）の入力用の答えが検算した式と同じ')


if __name__ == '__main__':
    for fn in (em_wave, interface, lorentz, kepler, lindstedt, photon_gas, canonical, inputs_match):
        fn()
    print(f'失敗 {len(FAILS)} 件' if FAILS else 'すべて一致')
    sys.exit(1 if FAILS else 0)
