#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AS-02-331（A-COORD-U）の独立な検算。

解説の座標変換を使わずに確かめる：
  (1) 元の計量のリーマンテンソルを SymPy で直接計算して 0，入力の T,R のヤコビアンで計量がミンコフスキーになること
  (2) 入力の T,R の像が T>R の領域に入り，逆に T>R の乱数点がすべて τ>0 の点から得られること
  (3) 元の座標 (τ,ψ,φ) の測地線方程式を RK4 で τ≈1e5 τ1 まで数値積分し，(ψ,φ) の行き先を入力の式と比べる
  (4) 同じ測地線を過去へ τ→0 まで積分して固有時間を測り，入力の式と比べる
AI（Claude）が書いた検算で，人の確認の代わりにはならない。
使い方：python3 AS-02-331_test.py AS-02-331.json
"""
import json
import math
import re
import sys

import numpy as np
import sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication_application

FAILS = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        FAILS.append(msg)


item = json.load(open(sys.argv[1], encoding='utf-8'))[0]
ok(item['id'] == 'AS-02-331' and item['tid'] == 'A-COORD-U', 'ID と tid')
for t in ['方針発見', '誘導を外した版', 'AI作成', '人の確認前']:
    ok(t in item['tags'].split(','), f'タグ {t}')
ok('$$' not in item['solution'], '解説に $$ を使っていない')

tau, psi, th, ph, tau1, psi1, v = sp.symbols('tau psi theta phi tau1 psi1 v', positive=True)
SUB = [('ψ_1', 'psi1'), ('τ_1', 'tau1'), ('ψ', 'psi'), ('τ', 'tau')]


def parse_line(n):
    line = [l for l in item['input'].split('\n') if l.startswith(f'({n})')][0]
    vals = []
    for part in line[len(f'({n})'):].split(' ; '):
        e = part.split('：', 1)[1]
        for a, b in SUB:
            e = e.replace(a, b)
        e = e.replace('^', '**')
        vals.append(parse_expr(e, local_dict={'tau': tau, 'psi': psi, 'tau1': tau1, 'psi1': psi1, 'v': v},
                               transformations=standard_transformations + (implicit_multiplication_application,)))
    return vals


# ---------------- (1)
x = [tau, psi, th, ph]
g = sp.diag(-1, tau**2, tau**2 * sp.sinh(psi)**2, tau**2 * sp.sinh(psi)**2 * sp.sin(th)**2)
gi = g.inv()
Gam = [[[sp.simplify(sum(gi[a, d] * (sp.diff(g[d, b], x[c]) + sp.diff(g[d, c], x[b]) - sp.diff(g[b, c], x[d])) for d in range(4)) / 2)
         for c in range(4)] for b in range(4)] for a in range(4)]
nz = 0
for a in range(4):
    for b in range(4):
        for c in range(4):
            for d in range(c + 1, 4):
                R = sp.diff(Gam[a][b][d], x[c]) - sp.diff(Gam[a][b][c], x[d]) + sum(
                    Gam[a][c][e] * Gam[e][b][d] - Gam[a][d][e] * Gam[e][b][c] for e in range(4))
                if sp.simplify(sp.expand(sp.simplify(R).rewrite(sp.exp))) != 0:
                    nz += 1
                    print('   nonzero', a, b, c, d, sp.simplify(R))
ok(nz == 0, '元の計量のリーマンテンソルはすべて 0（直接計算）')
T, Rr = parse_line(1)
J = sp.Matrix([[sp.diff(T, tau), sp.diff(T, psi)], [sp.diff(Rr, tau), sp.diff(Rr, psi)]])
g2 = sp.simplify(J.T * sp.diag(-1, 1) * J)
ok(sp.simplify(g2 - sp.diag(-1, tau**2)) == sp.zeros(2), '入力の T,R で -dT^2+dR^2 = -dτ^2+τ^2dψ^2')
ok(sp.simplify(Rr**2 - tau**2 * sp.sinh(psi)**2) == 0, '角度の部分 R^2 = τ^2 sinh^2ψ')
ok(sp.limit(T, tau, 0) == 0 and sp.limit(Rr, tau, 0) == 0 and Rr.subs(psi, 0) == 0, 'τ→0 で原点，ψ=0 で R=0')

# ---------------- (2)
fT = sp.lambdify((tau, psi), T, 'numpy')
fR = sp.lambdify((tau, psi), Rr, 'numpy')
rng = np.random.default_rng(1)
tt = rng.uniform(1e-3, 5, 20000)
pp = rng.uniform(0, 6, 20000)
TT, RR = fT(tt, pp), fR(tt, pp)
ok(bool(np.all(TT > RR) and np.all(RR >= 0)), '像はすべて T>R≥0（未来光円錐の内部）')
Tq = rng.uniform(0, 10, 20000)
Rq = rng.uniform(0, 10, 20000)
m = Tq > Rq
ti = np.sqrt(Tq[m]**2 - Rq[m]**2)
pi_ = np.arctanh(Rq[m] / Tq[m])
err = np.max(np.abs(fT(ti, pi_) - Tq[m]) + np.abs(fR(ti, pi_) - Rq[m]))
ok(err < 1e-8, f'T>R の点はすべて τ>0 の点の像（誤差 {err:.1e}）')


# ---------------- (3)(4) 元の座標で測地線を数値積分（赤道面）
def rhs(y):
    t, p, f, dt, dp, df = y
    sh, ch = math.sinh(p), math.cosh(p)
    return np.array([dt, dp, df,
                     -t * (dp**2 + sh**2 * df**2),
                     -2 * dt * dp / t + sh * ch * df**2,
                     -2 * dt * df / t - 2 * ch / sh * dp * df])


def rk4(y, h):
    k1 = rhs(y); k2 = rhs(y + h / 2 * k1); k3 = rhs(y + h / 2 * k2); k4 = rhs(y + h * k3)
    return y + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4)


c3a, c3b = parse_line(3)
(c4,) = parse_line(4)
for (P1, V) in [(0.5, 0.3), (1.2, 0.8), (2.0, 0.6), (0.3, 0.95)]:
    gam = 1 / math.sqrt(1 - V**2)
    y0 = np.array([1.0, P1, 0.0, gam, 0.0, gam * V / (1.0 * math.sinh(P1))])
    norm = -y0[3]**2 + y0[0]**2 * (y0[4]**2 + math.sinh(y0[1])**2 * y0[5]**2)
    ok(abs(norm + 1) < 1e-12, f'ψ1={P1}, v={V}: 初期 4 元速度の規格化')
    # 行き先への近づき方は τ1/τ の 1 次なので，τ=1e5 と 1e6 の値から 1/τ→0 へ外挿する
    y, got = y0.copy(), []
    for stop in (1e5, 1e6):
        while y[0] < stop:
            y = rk4(y, min(0.002 * y[0], stop - y[0]) if stop - y[0] > 1e-9 else 0.002 * y[0])
        got.append((y[0], math.cosh(y[1]), math.tan(y[2])))
    (t1, c1, n1), (t2, c2, n2) = got
    num_ch = (c2 * t2 - c1 * t1) / (t2 - t1)
    num_tan = (n2 * t2 - n1 * t1) / (t2 - t1)
    a = float(c3a.subs({psi1: P1, v: V}))
    b = float(c3b.subs({psi1: P1, v: V}))
    ok(abs(num_ch / a - 1) < 1e-7 and abs(num_tan / b - 1) < 1e-7,
       f'ψ1={P1}, v={V}: 元の座標の測地線を数値積分（1/τ→0 へ外挿）coshψ_∞={num_ch:.9f}, tanφ_∞={num_tan:.9f} ↔ 入力 {a:.9f}, {b:.9f}')
    # 過去へ：τ→0 まで（τ が小さくなるほど刻みを細かく）
    y, s = y0.copy(), 0.0
    while y[0] > 2e-4:
        h = -min(0.002 * y[0], 0.02 * y[0] / abs(y[3]))
        y = rk4(y, h)
        s += h
    # 残りは τ^2 が s の 1 次で 0 になる区間：τ dτ/ds で外挿
    s_end = s - y[0] / y[3]
    want = float(c4.subs({tau1: 1.0, v: V}))
    ok(abs(-s_end / want - 1) < 1e-5, f'ψ1={P1}, v={V}: 過去へ数値積分した固有時間 {-s_end:.7f} ↔ 入力 {want:.7f}')

print('\n失敗 %d 件' % len(FAILS) if FAILS else '\nすべて ✓')
sys.exit(1 if FAILS else 0)
