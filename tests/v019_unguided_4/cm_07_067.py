#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CM-07-067（A-CONSV-U：水門の下をくぐる流れと下流の跳水）の独立な検算。

    python3 CM-07-067_test.py CM-07-067.json

答えの閉じた式を写して比べるのではなく，別の方法で数値を出し直して JSON の「入力用の答え」と照合する。
  (1) 流量 q を与えたときの比エネルギー E(h)=h+q^2/(2gh^2) の 2 つの根（常流・射流）を二分法で求め，
      上流の H から出発してエネルギーの等しい射流の根が h_1 になる q を二分法で探す（乱数で 20 通り）
  (2) 検査体積の運動量の収支を数値で組み立て，水門の力を数値で出して入力の式と比べる
  (3)(4)(5) 1 次元の浅水方程式を有限体積法（ルサノフ流束）で時間発展させる。上流端は射流の流入 (h_1,u_1)，
      下流端は水深を固定。下流の水深を入力の h_2 にすると跳水は止まり，5% 大きくすると上流へ，
      5% 小さくすると下流へ動くことを確かめる。定常になった跳水の前後のエネルギーの流れの差から失われる割合を測る
あわせて形式（キー・ID・tid・分野・タグ・入力の行数）と，問題文・テーマに方法を示す語が無いことを確かめる。
AI（Claude）が書いた検算で，人の確認の代わりにはならない。
"""
import json
import math
import re
import sys

import numpy as np
import sympy as sp

FAILS = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        FAILS.append(msg)


KEYS = {'id', 'tid', 'subject', 'field', 'level', 'minutes', 'theme', 'q', 'answer', 'solution', 'idea', 'tags', 'input'}
src = sys.argv[1] if len(sys.argv) > 1 else 'CM-07-067.json'
items = json.load(open(src, encoding='utf-8'))
ok(isinstance(items, list) and len(items) == 1, 'JSON は 1 件のリスト')
P = items[0]
ok(set(P.keys()) == KEYS, 'キーが v019-unguided-3 と同じ')
ok(P['id'] == 'CM-07-067' and P['tid'] == 'A-CONSV-U', 'ID・tid')
ok(P['subject'] == '連続体力学' and P['field'] == '流体の波と不安定性', '科目と分野（元 CM-07-014 と同じ）')
ok(P['level'] in (3, 4), f'level {P["level"]}')
tags = P['tags'].split(',')
ok(all(t in tags for t in ['方針発見', '誘導を外した版', 'AI作成', '人の確認前']), 'タグ')
for w in ['保存', '運動量', 'ベルヌーイ', '跳水', 'フルード', '静水圧']:
    ok(w not in P['q'] and w not in P['theme'], f'問題文・テーマに「{w}」が無い')
ok('$$' not in P['solution'], '解説に $$ が無い')
n_items = len(re.findall(r'\\item\b', P['q']))
lines = P['input'].split('\n')
ok(n_items == len(lines) == 5, f'小問 {n_items} 個と入力 {len(lines)} 行')

# 入力の式を SymPy で読む
g, H, h1, rho = sp.symbols('g H h_1 rho', positive=True)


def expr_of(line, label):
    body = re.sub(r'^\(\d+\)\s*', '', line)
    for f in body.split(' ; '):
        lab, val = f.split('：', 1)
        if lab.strip() == label:
            return val.strip()
    raise KeyError(label)


def parse(s):
    s = s.replace('^', '**')
    s = re.sub(r'(?<=[\w)])\s+(?=[\w(])', '*', s)
    s = re.sub(r'(?<=\))(?=[\w(])', '*', s)
    s = re.sub(r'(?<=\d)(?=\()', '*', s)
    return sp.sympify(s, locals={'g': g, 'H': H, 'h_1': h1, 'rho': rho, 'sqrt': sp.sqrt})


q_in = sp.lambdify((g, H, h1), parse(expr_of(lines[0], 'q')))
F_in = sp.lambdify((rho, g, H, h1), parse(expr_of(lines[1], 'F')))
h2_in = sp.lambdify((H, h1), parse(expr_of(lines[2], 'h_2')))
h2_num = float(expr_of(lines[3], 'h_2').lstrip('≈').split()[0])
frac_num = float(expr_of(lines[3], '割合').lstrip('≈').split()[0])


def bisect(f, a, b, n=200):
    fa = f(a)
    for _ in range(n):
        m = 0.5 * (a + b)
        fm = f(m)
        if (fm > 0) == (fa > 0):
            a, fa = m, fm
        else:
            b = m
    return 0.5 * (a + b)


# ---------------- (1)(2) 比エネルギーの根と運動量の収支（乱数）
rng = np.random.default_rng(67)
err_q, err_F = 0.0, 0.0
for _ in range(20):
    gg = rng.uniform(1, 20); HH = rng.uniform(0.5, 5); hh = HH * rng.uniform(0.02, 0.95)

    def shot(qq):
        # H のエネルギーと等しいエネルギーの射流の水深（臨界水深より浅い根）を求め h_1 との差を返す
        E0 = HH + qq ** 2 / (2 * gg * HH ** 2)
        hc = (qq ** 2 / gg) ** (1 / 3)
        hs = bisect(lambda h: h + qq ** 2 / (2 * gg * h ** 2) - E0, 1e-9 * hc, hc)
        return hs - hh
    qmax = math.sqrt(gg * HH ** 3)   # H が臨界水深になる流量が上限（そこでは射流の根も H）
    qq = bisect(shot, 1e-9 * qmax, qmax * (1 - 1e-12))
    err_q = max(err_q, abs(qq / q_in(gg, HH, hh) - 1))
    # 検査体積：入る運動量＋上流の圧力 − 出る運動量 − 下流の圧力 = 水門が水から受ける力
    Fnum = 1000 * (qq ** 2 / HH + gg * HH ** 2 / 2 - qq ** 2 / hh - gg * hh ** 2 / 2)
    err_F = max(err_F, abs(Fnum / F_in(1000, gg, HH, hh) - 1))
ok(err_q < 1e-9, f'(1) 比エネルギーの射流の根から探した q と入力の式（20 通り，最大相対差 {err_q:.1e}）')
ok(err_F < 1e-8, f'(2) 運動量の収支から数値で出した F と入力の式（最大相対差 {err_F:.1e}）')
ok(abs(F_in(1000, 9.8, 2.0, 2.0)) < 1e-12, '(2) 水門を全開（h_1=H）で F=0')


# ---------------- (3)(4)(5) 浅水方程式の有限体積法
def simulate(gg, h1v, u1, h_right, T=12.0, L=24.0, N=960):
    dx = L / N
    x = (np.arange(N) + 0.5) * dx
    qv = h1v * u1
    h2g = h2_in_val
    h = np.where(x < L / 2, h1v, h2g)
    m = np.full(N, qv)
    t = 0.0
    while t < T:
        u = m / h
        smax = np.max(np.abs(u) + np.sqrt(gg * h))
        dt = min(0.45 * dx / smax, T - t)
        # ゴースト：左は射流の流入（両方の値を固定），右は水深固定・流速は外挿
        hL = np.concatenate(([h1v], h, [h_right]))
        mR_last = m[-1] / h[-1] * h_right
        mL = np.concatenate(([qv], m, [mR_last]))
        uL = mL / hL
        fh = mL
        fm = mL * uL + 0.5 * gg * hL ** 2
        a = np.maximum(np.abs(uL[:-1]) + np.sqrt(gg * hL[:-1]), np.abs(uL[1:]) + np.sqrt(gg * hL[1:]))
        Fh = 0.5 * (fh[:-1] + fh[1:]) - 0.5 * a * (hL[1:] - hL[:-1])
        Fm = 0.5 * (fm[:-1] + fm[1:]) - 0.5 * a * (mL[1:] - mL[:-1])
        h = h - dt / dx * (Fh[1:] - Fh[:-1])
        m = m - dt / dx * (Fm[1:] - Fm[:-1])
        t += dt
    mid = 0.5 * (h1v + h_right)
    i = int(np.argmax(h > mid))
    xj = x[i - 1] + (mid - h[i - 1]) / (h[i] - h[i - 1]) * dx
    return x, h, m, xj


def run_case(gg, HH, hh, label):
    global h2_in_val
    qq = bisect(lambda Q: (lambda E0, hc: bisect(lambda h: h + Q ** 2 / (2 * gg * h ** 2) - E0, 1e-9 * hc, hc))(
        HH + Q ** 2 / (2 * gg * HH ** 2), (Q ** 2 / gg) ** (1 / 3)) - hh, 1e-9, math.sqrt(gg * HH ** 3) * (1 - 1e-12))
    u1 = qq / hh
    h2_in_val = h2_in(HH, hh)
    L = 24.0 * HH / 2
    _, h, m, xj = simulate(gg, hh, u1, h2_in_val, L=L)
    drift = (xj - L / 2) / L
    ok(abs(drift) < 0.01, f'{label} (3) 下流の水深を入力の h_2={h2_in_val:.4f} にすると跳水はほぼ止まる（移動 {drift * 100:+.2f}% of L）')
    hd = h[-5]
    ok(abs(hd / h2_in_val - 1) < 1e-3 and abs(m[-5] / qq - 1) < 1e-3, f'{label}     下流の一様な部分 h={hd:.4f}, 流量比 {m[-5] / qq:.5f}')
    # (4) 跳水の前後のエネルギーの流れ（単位重量・単位流量あたり）を数値解から測る
    E_up = h[5] + (m[5] / h[5]) ** 2 / (2 * gg)
    E_dn = h[-5] + (m[-5] / h[-5]) ** 2 / (2 * gg)
    E0 = HH + qq ** 2 / (2 * gg * HH ** 2)
    _, _, _, xu = simulate(gg, hh, u1, 1.05 * h2_in_val, T=30.0, L=L)
    _, _, _, xd = simulate(gg, hh, u1, 0.95 * h2_in_val, T=30.0, L=L)
    ok(xu < L / 2 - 0.02 * L and xd > L / 2 + 0.02 * L,
       f'{label} (5) 下流の水深 +5% で跳水は上流へ（{xu - L / 2:+.2f} m），−5% で下流へ（{xd - L / 2:+.2f} m）')
    return qq, h2_in_val, (E_up - E_dn) / E0


qq, h2v, frac = run_case(9.8, 2.0, 0.2, '[H=2.00, h1=0.200]')
ok(abs(h2v / h2_num - 1) < 0.005, f'(4) h_2 = {h2v:.4f} m と入力の ≈{h2_num}')
ok(abs(frac / frac_num - 1) < 0.005, f'(4) 数値解のエネルギーの流れから測った失われる割合 {frac:.4f} と入力の ≈{frac_num}')
ok(abs(qq - 1.19392) < 1e-4, f'(参考) q = {qq:.5f} m^2/s, F = {F_in(1000, 9.8, 2.0, 0.2):.1f} N/m')
run_case(3.7, 1.3, 0.5, '[g=3.7, H=1.30, h1=0.500]')

print()
if FAILS:
    print(f'失敗 {len(FAILS)} 件')
    sys.exit(1)
print('すべて通過')
