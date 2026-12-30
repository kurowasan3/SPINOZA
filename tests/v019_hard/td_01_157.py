#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""TD-01-157（熱が壁へ逃げる気体の周期的な圧縮と自由振動）を，解説とは別の方法で検算する。

    python3 TD-01-157_test.py <TD-01-157.json>

答えの式を写して比べるのではなく，問題の前提から別の方法で数値を出し直し，JSON の「入力用の答え」と照合する。
  (1) 線形化しない第 1 法則 nC_V dT/dt = -p dV/dt - κ(T-T_0)，p=nRT/V を RK4 で積分し，周期的な状態での
      外部の仕事の平均と温度の平均を測る（ε→0 の 2 つの ε から最低次の係数を外挿）．
  (2) 同じ数値解でエントロピー生成 κ(T-T_0)(1/T_0-1/T) を積分し，P̄=T_0⟨Ṡ_gen⟩ と ω→∞ の極限を確かめる．
  (3) 球と気体の非線形の運動方程式を積分し（γ・τ は入力の答え），十分後の周期と最大の変位の比を測って問題文の値を
      再現するかを確かめる．さらに 3×3 の状態行列の固有値から，与えた周期・比に合う (γ,τ) をニュートン法で求め直す．
あわせて形式（キー・ID・tid・分類・タグ・解説の節）と tools/validate_new.py を確かめる。
AI（Claude）が書いた検算で，人の確認の代わりにはならない。リポジトリは読むだけ（SPINOZA_ROOT か，このファイルの 2 つ上）。
"""
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import sympy as sp

SRC = Path(sys.argv[1]).resolve()
ROOT = Path(os.environ.get('SPINOZA_ROOT') or Path(__file__).resolve().parents[2])
FAILS = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        FAILS.append(msg)


def close(a, b, rel):
    return abs(a - b) <= rel * max(abs(a), abs(b))


# ------------------------------------------------------------------ 形式
items = json.loads(SRC.read_text(encoding='utf-8'))
ok(isinstance(items, list) and len(items) == 1, 'JSON は 1 件のリスト')
it = items[0]
ref = json.loads((ROOT / 'new' / 'v019-thin.json').read_text(encoding='utf-8'))[0]
ok(set(it) == set(ref), 'キーが new/v019-thin.json と同じ')
ok(it['subject'] == '熱力学' and it['field'] == '第1法則と状態変化' and it['level'] == 4, '科目・分野・level 4')
ok(it['id'] == 'TD-01-157', 'ID は TD-01-157')

ids, tids = set(), set()
for f in list((ROOT / 'content' / 'problems').glob('*.json')) + [f for f in (ROOT / 'new').glob('*.json') if f.name != 'v019-hard.json']:   # この問題自身が入るファイルは除く
    d = json.loads(f.read_text(encoding='utf-8'))
    for p in (d if isinstance(d, list) else [d]):
        if isinstance(p, dict):
            ids.add(p.get('id'))
            tids.add(p.get('tid'))
cids = {p.get('id') for f in (ROOT / 'content' / 'problems').glob('*.json') for p in json.loads(f.read_text(encoding='utf-8')) if isinstance(p, dict)}
nums = [int(m.group(1)) for i in cids if i and (m := re.match(r'TD-01-(\d+)$', str(i)))]
# 取り込むときにぶつからないこと（後の回の番号とは比べない）
ok(157 > max(nums) and it['id'] not in ids, f'ID は TD-01 の content/ の最大 {max(nums)} より大きく，new/ のほかに無い')
ok(it['tid'].startswith('N-') and it['tid'] not in tids, f'tid {it["tid"]} は新しい名前')
tags = it['tags'].split(',')
ok('AI作成' in tags and '人の確認前' in tags and '誘導を外した版' not in tags, 'タグ：AI作成・人の確認前あり，誘導を外した版なし')
ok('$$' not in it['q'] + it['solution'] + it['answer'], '表示数式に $$ を使わない')
ok(all(k in it['solution'] for k in ['【方針】', '【前提】', '【導出】', '【結果と確認】', '【解釈】']), '解説に 方針・前提・導出・結果と確認・解釈')
lines = it['input'].split('\n')
ok(len(lines) == it['q'].count(r'\item') == 3, '小問 3 個と入力の行 3 行')
ok(sum('記述' in l for l in lines) == 1, '記述の小問は 1 つ')
for w in ['エネルギーの収支', '因数分解', 'エントロピー生成']:
    ok(w not in it['q'] and w not in it['theme'], f'問題文・テーマに方法の名前「{w}」が無い')

# 入力の式を読む
vals = {}
for l in lines:
    for part in re.sub(r'^\(\d+\)\s*', '', l).split(' ; '):
        lab, _, v = part.partition('：')
        vals[lab.strip()] = v.strip()
g_, p0_, V0_, T0_, e_, w_, t_ = sp.symbols('gamma p_0 V_0 T_0 epsilon omega tau', positive=True)


def expr(s):
    s = s.replace('γ', 'gamma').replace('ε', 'epsilon').replace('ω', 'omega').replace('τ', 'tau').replace('^', '**')
    s = re.sub(r'(?<=[\w)])\s+(?=[\w(])', '*', s)
    s = re.sub(r'(?<=[\d)])\(', '*(', s)
    loc = {'p_0': p0_, 'V_0': V0_, 'T_0': T0_, 'gamma': g_, 'epsilon': e_, 'omega': w_, 'tau': t_}
    return sp.lambdify((g_, p0_, V0_, T0_, e_, w_, t_), sp.sympify(s, locals=loc))


Pbar_f = expr(vals['P̄'])
dT_f = expr(vals['ΔT'])
gam_in = float(re.search(r'≈([\d.]+)', vals['γ']).group(1))
tau_in = float(re.search(r'≈([\d.]+)', vals['τ [s]']).group(1))


# ------------------------------------------------------------------ (1)(2) 非線形の数値解
def rk4(f, y, t, h):
    k1 = f(t, y); k2 = f(t + h / 2, y + h / 2 * k1); k3 = f(t + h / 2, y + h / 2 * k2); k4 = f(t + h, y + h * k3)
    return y + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4)


def driven(gam, tau, om, eps, T0=300.0, V0=0.0248, n=1.0, R=8.314):
    Cv = R / (gam - 1); kap = n * Cv / tau; p0 = n * R * T0 / V0
    def f(t, y):
        T = y[0]
        V = V0 * (1 + eps * math.sin(om * t)); Vd = V0 * eps * om * math.cos(om * t)
        p = n * R * T / V
        q = kap * (T - T0)
        return np.array([(-p * Vd - q) / (n * Cv), -p * Vd, T - T0, q * (1 / T0 - 1 / T)])
    per = 2 * math.pi / om
    nset = max(int(math.ceil(25 * tau / per)), 20)   # 過渡が消えるまで
    nav = 10
    m = 400
    h = per / m
    y = np.array([T0, 0.0, 0.0, 0.0]); t = 0.0
    for _ in range(nset * m):
        y = rk4(f, y, t, h); t += h
    y0 = y.copy()
    for _ in range(nav * m):
        y = rk4(f, y, t, h); t += h
    d = (y - y0) / (nav * per)
    return d[1], d[2], d[3], p0, T0, V0


print('— (1)(2) 線形化しない第 1 法則の数値積分（τ=1 s，周期的な状態で 10 周期の平均，ε=1e-3 と 2e-3 から ε² の係数を外挿）')
for gam, om in [(1.4, 0.3), (1.4, 1.0), (5 / 3, 3.0), (1.4, 8.0)]:
    tau = 1.0
    r1 = driven(gam, tau, om, 1e-3); r2 = driven(gam, tau, om, 2e-3)
    # 係数 c(ε)=X/ε² は c0 + c1 ε なので 2 点で外挿
    P = 2 * r1[0] / 1e-6 - r2[0] / 4e-6
    dT = 2 * r1[1] / 1e-6 - r2[1] / 4e-6
    S = 2 * r1[2] / 1e-6 - r2[2] / 4e-6
    p0, T0, V0 = r1[3], r1[4], r1[5]
    Pin = Pbar_f(gam, p0, V0, T0, 1.0, om, tau)
    dTin = dT_f(gam, p0, V0, T0, 1.0, om, tau)
    ok(close(P, Pin, 2e-3), f'γ={gam:.3f} ωτ={om}: P̄/ε² 数値 {P:.6g}，入力 {Pin:.6g}')
    ok(close(dT, dTin, 2e-3), f'γ={gam:.3f} ωτ={om}: ΔT/ε² 数値 {dT:.6g} K，入力 {dTin:.6g} K')
    ok(close(T0 * S, P, 2e-3), f'γ={gam:.3f} ωτ={om}: T_0⟨Ṡ_gen⟩/ε² {T0 * S:.6g} = P̄/ε²（(2) のエントロピーの関係）')

print('— (2) ω→∞ の極限（τ=1 s，ωτ=60）')
gam, tau, om = 1.4, 1.0, 60.0
r1 = driven(gam, tau, om, 1e-3)
lim = (gam - 1) * r1[3] * r1[5] / (2 * tau)
ok(close(r1[0] / 1e-6, lim, 1e-2), f'ωτ=60 の P̄/ε² {r1[0] / 1e-6:.6g} は (γ−1)p_0V_0/(2τ)={lim:.6g} に 1% 以内')
ok(close(Pbar_f(gam, r1[3], r1[5], 300, 1, 1e6, tau), lim, 1e-6), '入力の P̄ の ω→∞ の極限は (γ−1)p_0V_0ε²/(2τ)')
ok(re.search(r'\(γ−1\)p_0V_0ε²/\(2τ\)', vals['記述']) is not None, '記述の要点に極限 (γ−1)p_0V_0ε²/(2τ)')
# τ を動かすと ωτ=1 で最大（解説の主張）
taus = np.linspace(0.2, 5, 4801)
ok(abs(taus[np.argmax(Pbar_f(1.4, 1, 1, 1, 1, 1.0, taus))] - 1.0) < 2e-3, '入力の P̄ は ω=1 で τ=1 のとき最大（解説の主張）')

# ------------------------------------------------------------------ (3)
m_, A_, V0b, p0b = 0.0160, 2.00e-4, 1.00e-2, 1.020e5
Tobs, robs = 1.086, 0.645


def ball(gam, tau, x0=2e-4, tend=40.0, h=2e-4):
    T0 = 300.0; nR = p0b * V0b / T0
    def f(t, y):
        x, u, T = y
        V = V0b + A_ * x
        p = nR * T / V
        Vd = A_ * u
        return np.array([u, A_ * (p - p0b) / m_, (gam - 1) * (-p * Vd - nR / (gam - 1) / tau * (T - T0)) / nR])
    y = np.array([x0, 0.0, T0]); t = 0.0; xs = []
    for _ in range(int(tend / h)):
        y = rk4(f, y, t, h); t += h; xs.append((t, y[0]))
    return np.array(xs)


print('— (3) 球と気体の非線形の運動を積分（γ・τ は入力の答え，2 mm から 0.2 mm の振幅）')
tr = ball(gam_in, tau_in)
t, x = tr[:, 0], tr[:, 1]
mx = [i for i in range(1, len(x) - 1) if x[i] > x[i - 1] and x[i] >= x[i + 1] and t[i] > 5.0]
# 放物線で極大の位置と値を補間
pk = []
for i in mx[:8]:
    a, b, c = x[i - 1], x[i], x[i + 1]
    d = (a - c) / (2 * (a - 2 * b + c))
    pk.append((t[i] + d * (t[1] - t[0]), b - (a - c) * d / 4))
pk = np.array(pk)
Tsim = float(np.mean(np.diff(pk[:, 0])))
rsim = float(np.exp(np.mean(np.diff(np.log(pk[:, 1])))))
ok(round(Tsim, 3) == Tobs or abs(Tsim - Tobs) < 6e-4, f'周期 {Tsim:.5f} s（問題文 1.086 s）')
ok(abs(rsim - robs) < 6e-4, f'最大の変位の比 {rsim:.5f}（問題文 0.645）')


def eig(gam, tau):
    w02 = p0b * A_ ** 2 / (m_ * V0b)
    # 状態 (v, v̇, θ)：v̈ = w02(θ−v)，θ̇ = −(γ−1)v̇ − θ/τ
    M = np.array([[0, 1, 0], [-w02, 0, w02], [0, -(gam - 1), -1 / tau]])
    ev = np.linalg.eigvals(M)
    c = ev[np.argmax(ev.imag)]
    return 2 * np.pi / c.imag, math.exp(2 * np.pi * c.real / c.imag), ev


# 問題文の (周期, 比) に合う (γ, τ) を固有値のニュートン法で求め直す（解説の因数分解を使わない）
x = np.array([1.3, 0.5])
target = np.array([Tobs, math.log(robs)])
for _ in range(30):
    T1, r1_, _ = eig(*x)
    F = np.array([T1, math.log(r1_)]) - target
    J = np.zeros((2, 2))
    for k in range(2):
        dx = np.zeros(2); dx[k] = 1e-6
        T2, r2_, _ = eig(*(x + dx))
        J[:, k] = (np.array([T2, math.log(r2_)]) - np.array([T1, math.log(r1_)])) / 1e-6
    x = x - np.linalg.solve(J, F)
ok(close(x[0], gam_in, 0.01), f'固有値のニュートン法で γ={x[0]:.5f}（入力 {gam_in}，1% 以内）')
ok(close(x[1], tau_in, 0.01), f'固有値のニュートン法で τ={x[1]:.5f} s（入力 {tau_in} s，1% 以内）')
ev = eig(*x)[2]
lam = -ev[np.argmin(np.abs(ev.imag))].real
ok(abs(lam - 2.53) < 0.01, f'実数の根（温度の緩和）{lam:.4f} s⁻¹（解説 2.53）')
# 問題文の 3 桁の丸めの影響：周期・比を ±0.0005 動かしても 1% 以内か
spread = []
for dT_ in (-5e-4, 5e-4):
    for dr in (-5e-4, 5e-4):
        y = x.copy(); tg = np.array([Tobs + dT_, math.log(robs + dr)])
        for _ in range(20):
            T1, r1_, _ = eig(*y); F = np.array([T1, math.log(r1_)]) - tg
            J = np.zeros((2, 2))
            for k in range(2):
                dx = np.zeros(2); dx[k] = 1e-6
                T2, r2_, _ = eig(*(y + dx)); J[:, k] = (np.array([T2, math.log(r2_)]) - np.array([T1, math.log(r1_)])) / 1e-6
            y = y - np.linalg.solve(J, F)
        spread.append(y)
spread = np.array(spread)
ok(np.all(np.abs(spread[:, 0] / gam_in - 1) < 0.01) and np.all(np.abs(spread[:, 1] / tau_in - 1) < 0.01),
   f'データの丸め ±0.0005 で γ∈[{spread[:, 0].min():.4f},{spread[:, 0].max():.4f}]，τ∈[{spread[:, 1].min():.4f},{spread[:, 1].max():.4f}]（1% 以内）')
# 誤答の型は 1% の許容で区別される
w02 = p0b * A_ ** 2 / (m_ * V0b)
Om = 2 * np.pi / Tobs
ok(not close(Om ** 2 / w02, gam_in, 0.01), f'周期だけの断熱の式 γ={Om ** 2 / w02:.4f} は不正解になる')
G = math.log(1 / robs) / Tobs
z = complex(Om ** 2, 2 * Om * G) / w02
a = (z.real - 1) / z.imag
g2 = 1 + z.imag * (1 + a * a) / a
ok(not close(g2, gam_in, 0.01) or not close(a / Om, tau_in, 0.01), f'弱い減衰の近似 γ={g2:.4f}，τ={a / Om:.4f} s は 1% の許容で区別される')

# ------------------------------------------------------------------ validate_new.py
with tempfile.TemporaryDirectory() as wd:
    r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'validate_new.py'), str(SRC), wd], capture_output=True, text=True, cwd=ROOT)
ok(r.returncode == 0 and 'すべて OK' in r.stdout, 'tools/validate_new.py：すべて OK')

print(f'\n{"失敗 " + str(len(FAILS)) + " 件" if FAILS else "すべて通過"}')
sys.exit(1 if FAILS else 0)
