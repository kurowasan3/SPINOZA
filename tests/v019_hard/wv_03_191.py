#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""WV-03-191（弓でこすられる弦の固着とすべり）の独立な検算．

解説の導出（折れ目の運動学）は使わず，弦を進行波の格子（デジタル導波路，Δx=cΔt なので自由な弦では厳密）で解き，
弓の点に「静止摩擦の上限と，相対速度とともに下がる動摩擦」の摩擦の法則を置いて，静止した弦から弓を動かし始める．
駒側に小さな損失（反射率 0.98 と弱い平滑化）を入れると，弦はひとりでに 1 周期 1 回の固着・すべりの定常状態に落ち着く．
その定常状態から，固着の割合・すべりの速度・中点の振れ・エネルギー（弓の力の静的なたわみを除いた変動部分）・
基本振動の割合を測り，JSON の「入力用の答え」の値（SymPy で数値化）と比べる．β を変えた 2 組で行う．
摩擦の係数や弓の押しつけの力は答えに現れないはずなので，押しつけの力を変えても同じになることも確かめる．
あわせて形式（キー・ID・tid・分類・タグ・解説の形）と tools/validate_new.py を確かめる．
使い方：python3 WV-03-191_test.py <json のパス>　（リポジトリの根は環境変数 SPINOZA_ROOT，無ければ Path(__file__).resolve().parents[2]）
AI（Claude）が書いた検算で，人の確認の代わりにはならない．
"""
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication_application
TR = standard_transformations + (implicit_multiplication_application,)

ROOT = Path(os.environ.get('SPINOZA_ROOT') or Path(__file__).resolve().parents[2])
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name('WV-03-191.json')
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
ok(it['id'] == 'WV-03-191' and it['subject'] == '振動・波動' and it['field'] == '波動方程式と弦・膜', 'ID・科目・分野')
ok(it['level'] == 3, 'level 3（独立の査読で level 4 の門を満たさないとされ下げた）')
sys.path.insert(0, str(ROOT / 'tools'))
from physics_fields import FIELDS  # noqa: E402
ok(it['field'] in FIELDS['振動・波動'], '分野は physics_fields.py の正しい組')
ids, tids, nums = set(), set(), []
for f in list((ROOT / 'content' / 'problems').glob('*.json')) + [f for f in (ROOT / 'new').glob('*.json') if f.name != 'v019-hard.json']:   # この問題自身が入るファイルは除く
    d = json.loads(f.read_text(encoding='utf-8'))
    for p in (d if isinstance(d, list) else [d]):
        if not isinstance(p, dict):
            continue
        ids.add(p.get('id')); tids.add(p.get('tid'))
        m = re.match(r'WV-03-(\d+)$', str(p.get('id', '')))
        if m and 'content' in f.parts:
            nums.append(int(m.group(1)))
# 取り込むときにぶつからないこと：content/ の最大より大きく，new/ のほかのファイルに無い（後の回の番号とは比べない）
ok(it['id'] not in ids and int(it['id'][-3:]) > max(nums), f'ID は WV-03 の content/ の最大番号 {max(nums)} より大きく，new/ のほかに無い')
ok(it['tid'] not in tids and it['tid'].startswith('N-'), f'tid {it["tid"]} は新しい名前')
tags = it['tags'].split(',')
ok('AI作成' in tags and '人の確認前' in tags and '誘導を外した版' not in tags, 'タグ（AI作成・人の確認前，誘導を外した版なし）')
s = it['solution']
ok(all(h in s for h in ['【方針】', '【前提】', '【導出】', '【結果と確認】', '【解釈】']), '解説の見出し')
ok('$$' not in s and '\\[' in s, '別行立ての式は \\[ \\]')
ok(not re.search(r'ヘルムホルツ|1-\\beta|6/\\pi|放物線', it['q'] + it['theme']), '問題文・テーマに答えや方法の名前が無い')

# ------------------------------------------------------------------ 入力用の答えを数値にする
vals = {}
for line in it['input'].split('\n'):
    body = re.sub(r'^\(\d+\)\s*', '', line)
    for part in body.split(' ; '):
        lab, v = part.split('：')
        vals[lab.strip()] = v.strip()
sym = {k: sp.Symbol(k) for k in ['beta', 'V', 'L', 'c', 'mu']}
def ev(key, **num):
    e = parse_expr(vals[key].replace('^', '**'), local_dict=dict(sym, pi=sp.pi), transformations=TR)
    return float(e.subs({sym[k]: v for k, v in num.items()}).evalf())

# ------------------------------------------------------------------ 導路モデルのシミュレーション
def simulate(beta, V, L=0.33, f1=440.0, mu=6e-4, Fn=0.3, N=400, nper=500):
    c = 2 * L * f1; Z = mu * c; T = mu * c * c; dx = L / N
    nb = int(round(beta * N))
    ms, md, v0 = 0.8, 0.3, 0.1
    fric = lambda d: md + (ms - md) * v0 / (v0 + d)
    rb, lp = -0.98, 0.05
    vr = np.zeros(N + 1); vl = np.zeros(N + 1)
    stick, prev, vprev = True, 0.0, V
    grid = np.linspace(-30, V - 1e-9, 60001)
    rec_v, rec_st, rec_S, rec_U = [], [], [], []
    for n in range(2 * N * nper):
        vr[1:] = vr[:-1].copy(); vl[:-1] = vl[1:].copy()
        x = vl[0]; vr[0] = rb * ((1 - lp) * x + lp * prev); prev = x
        vl[N] = -vr[N]
        vh = vr[nb] + vl[nb]
        if stick and abs(2 * Z * (V - vh)) <= Fn * ms:
            v = V
        else:
            g = 2 * Z * (grid - vh) - Fn * fric(V - grid)
            idx = np.where(np.sign(g[:-1]) != np.sign(g[1:]))[0]
            if len(idx) == 0:
                v, stick = V, True
            else:
                roots = grid[idx]
                v = roots[np.argmin(abs(roots - vprev))] if not stick else roots[-1]
                stick = False
        F = 2 * Z * (v - vh); vprev = v
        vr[nb] += F / (2 * Z); vl[nb] += F / (2 * Z)
        if n >= 2 * N * (nper - 1):
            rec_v.append(v); rec_st.append(stick)
            rec_S.append((vl - vr) / c); rec_U.append(vr + vl)
    v = np.array(rec_v); st = np.array(rec_st); S = np.array(rec_S); U = np.array(rec_U)
    nrel = int(np.sum(st & ~np.roll(st, -1)))   # 固着→すべりの切り替え（周期的に数える）
    runs = (nrel, int((~st).sum()), int(st.sum()))
    Sf = S - S.mean(axis=0)                      # 弓の力による静的なたわみ（時間平均の形）を除く
    y = np.concatenate([np.zeros((len(Sf), 1)), np.cumsum(Sf, axis=1)[:, :-1] * dx], axis=1)
    y = y - y[:, -1:] * np.linspace(0, 1, N + 1)[None, :]   # 端 x=L での累積誤差を 0 に戻す
    ymid = y[:, N // 2]
    E = 0.5 * mu * np.einsum('ij,ij->i', U, U) * dx + 0.5 * T * np.einsum('ij,ij->i', Sf, Sf) * dx
    xs = np.linspace(0, L, N + 1)
    def mode_E(k):
        ph = np.sin(k * np.pi * xs / L)
        a = np.einsum('ij,j->i', y, ph) * dx * 2 / L
        ad = np.einsum('ij,j->i', U, ph) * dx * 2 / L
        w = k * np.pi * c / L
        return 0.25 * mu * L * (ad ** 2 + w ** 2 * a ** 2)
    return dict(stick=st.mean(), vslip=v[~st].mean(), runs=runs, D=ymid.max() - ymid.min(),
                E=E.mean(), Erel=E.std() / E.mean(), frac1=mode_E(1).mean() / E.mean(),
                Esum=sum(mode_E(k).mean() for k in range(1, 120)) / E.mean(), c=c)

L, f1, mu = 0.33, 440.0, 6e-4
for beta, V in [(0.100, 0.200), (0.150, 0.300)]:
    r = simulate(beta, V)
    c = r['c']
    if beta == 0.100:
        r1 = r
    print(f'--- β={beta}, V={V} m/s（シミュレーション）')
    ok(r['runs'][0] == 1, f'1 周期に固着とすべりが 1 回ずつ（切り替え・すべり・固着のステップ数 {r["runs"]}）')
    num = dict(beta=beta, V=V, L=L, c=c, mu=mu)
    ok(close(r['stick'], ev('r', **num), 0.01), f'(1) 固着の割合 {r["stick"]:.4f} ≈ 入力 {ev("r", **num):.4f}')
    ok(close(-r['vslip'], ev('v_s', **num), 0.02), f'(1) すべりの速さ {-r["vslip"]:.4f} ≈ 入力 {ev("v_s", **num):.4f} m/s')
    ok(close(r['D'], ev('D', **num), 0.02), f'(2) 中点の振れ {r["D"]*1e3:.4f} mm ≈ 入力 {ev("D", **num)*1e3:.4f} mm')
    if beta == 0.100:
        Dmm = float(vals['D [mm]'].split('≈')[1].split()[0])
        ok(close(r['D'] * 1e3, Dmm, 0.01), f'(2) 数値 {Dmm} mm と一致')
    ok(close(r['E'], ev('E', **num), 0.01), f'(3) エネルギー {r["E"]:.5e} J ≈ 入力 {ev("E", **num):.5e} J')
    ok(r['Erel'] < 0.03, f'(3) エネルギーの時間変化は小さい（相対標準偏差 {r["Erel"]:.4f}，損失と角の丸みによる）')
    ok(close(r['frac1'], ev('割合'), 0.02), f'(4) 基本振動の割合 {r["frac1"]:.4f} ≈ 入力 {ev("割合"):.4f}')
    ok(close(r['Esum'], 1.0, 0.03), f'モード 1〜119 のエネルギーの和 / E = {r["Esum"]:.4f}')

r2 = simulate(0.100, 0.200, Fn=0.25)
ok(close(r2['stick'], 0.9, 0.01) and close(-r2['vslip'], 1.8, 0.03) and close(r2['E'], ev('E', beta=0.1, V=0.2, L=L, c=880*L, mu=mu), 0.015),
   f'押しつけの力を変えても同じ（固着 {r2["stick"]:.4f}，すべり {-r2["vslip"]:.4f} m/s，E {r2["E"]:.4e} J）')

# 入れ替えた運動学的な解（固着が短い方）を答えると合わないことの確認
ok(abs(r1['stick'] - 0.1) > 0.5, f'固着とすべりを入れ替えた運動学的な解（固着の割合 β=0.1）は現れない（観測 {r1["stick"]:.3f}）')

# ------------------------------------------------------------------ validate_new.py
with tempfile.TemporaryDirectory() as w:
    p = subprocess.run([sys.executable, str(ROOT / 'tools' / 'validate_new.py'), str(SRC.resolve()), w], capture_output=True, text=True, cwd=ROOT)
    ok(p.returncode == 0 and 'すべて OK' in p.stdout, 'tools/validate_new.py が通る')

print(f'\n{"失敗 " + str(len(FAILS)) + " 件" if FAILS else "すべて通過"}')
sys.exit(1 if FAILS else 0)
