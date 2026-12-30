#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SR-04-090（蓄積リングのスピンの凍結）を，解説とは別の道で検算する．

    python3 SR-04-090_test.py <SR-04-090.json>

解説はトーマス歳差の公式と場の変換（または BMT 方程式）を使う．ここではそれらの公式を使わず，
  ・実験室系で 4 元速度を共変なローレンツ力 du^μ/dτ=(q/m)F^μ_ν u^ν で RK4 積分し，
  ・粒子の「回転しない静止系」の基底（テトラッド）を，各ステップで直前の静止系からの純粋なブーストを掛けてつなぎ，
  ・その系に F^{μν} を変換して得た B' のまわりに，問題文の式 ds/dτ=(gq/2m) s×B' でスピンを回し，
  ・実験室系からの純粋なブーストで得た静止系で，スピンと速度の向きの角度の累積を数える
ことで ν を数値で出す（トーマス歳差はテトラッドの回転として自動的に現れる）．
JSON の「入力用の答え」（式と数値）と照合し，あわせて形式とリポジトリ内での ID・tid の一意性を確かめる．
リポジトリの根は環境変数 SPINOZA_ROOT，無ければこのファイルの 2 つ上のフォルダ．AI（Claude）が書いた検算で，人の確認の代わりにはならない．
"""
import json
import math
import os
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import sympy as sp

ROOT = Path(os.environ.get('SPINOZA_ROOT') or Path(__file__).resolve().parents[2])
SRC = Path(sys.argv[1]).resolve()
FAILS = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        FAILS.append(msg)


def close(a, b, rel):
    return abs(a - b) <= rel * max(abs(a), abs(b))


# ------------------------------------------------------------------ 数値シミュレーション（c=1，q=1，m=1，R=1）
ETA = np.diag([1., -1, -1, -1])
EPS = np.zeros((3, 3, 3))
for i, j, k in [(0, 1, 2), (1, 2, 0), (2, 0, 1)]:
    EPS[i, j, k], EPS[j, i, k] = 1, -1


def ftensor(x, Ein, B0):
    """F^{μν}．E は動径方向で中心向きの成分 Ein（軌道上），E∝1/r．B は -z 向き（反時計回りの正電荷に中心向きの力）"""
    X, Y = x[1], x[2]
    r = math.hypot(X, Y)
    Ev = -Ein / r * np.array([X / r, Y / r, 0.])
    Bv = np.array([0., 0., -B0])
    F = np.zeros((4, 4))
    F[1:, 0], F[0, 1:] = Ev, -Ev
    F[1:, 1:] = -np.einsum('ijk,k->ij', EPS, Bv)
    return F


def boost(w):
    """静止の 4 元速度 (1,0,0,0) を w に移す純粋なブースト"""
    L = np.eye(4)
    L[0, 0] = w[0]
    L[0, 1:] = L[1:, 0] = w[1:]
    L[1:, 1:] += np.einsum('i,j->ij', w[1:], w[1:]) / (1 + w[0])
    return L


def inv(e):
    return np.einsum('ab,cb,cd->ad', ETA, e, ETA)


def mdot(a, b):
    return np.einsum('m,mn,n->', a, ETA, b)


def gram_schmidt(e, u):
    f = np.array(e, dtype=float)
    f[:, 0] = u / math.sqrt(mdot(u, u))
    for a in range(1, 4):
        v = f[:, a].copy()
        for b in range(a):
            v = v - mdot(f[:, b], v) / mdot(f[:, b], f[:, b]) * f[:, b]
        f[:, a] = v / math.sqrt(-mdot(v, v))
    return f


def rotate(s, Om, dt):
    w = float(np.linalg.norm(Om))
    if w == 0:
        return s
    k, th = Om / w, w * dt
    return s * math.cos(th) + np.cross(k, s) * math.sin(th) + k * np.dot(k, s) * (1 - math.cos(th))


def simulate(a, p, Ein, B0, turns=2, nper=3000, fermi_walker=True):
    """ν（1 周あたりの，スピンの速度に対する回転数）と軌道半径の最小・最大"""
    g = math.sqrt(1 + p * p)
    x = np.array([0., 1., 0., 0.])
    u = np.array([g, 0., p, 0.])
    e = boost(u)
    s = np.array([0., 1., 0.])            # はじめスピンは速度の向き
    dt = 2 * math.pi / (p / g) / g / nper  # 固有時間の刻み
    gfac = 2 * (1 + a)

    def bprime(e, x):
        Fp = np.einsum('am,bn,mn->ab', inv(e), inv(e), ftensor(x, Ein, B0))
        return np.array([-Fp[2, 3], -Fp[3, 1], -Fp[1, 2]])

    def acc(x, u):
        return np.einsum('mr,rn,n->m', ftensor(x, Ein, B0), ETA, u)

    def rel_angle(u, e, s):
        S = np.einsum('ma,a->m', e[:, 1:], s)
        sstd = np.einsum('mn,n->m', inv(boost(u)), S)[1:]
        vh = u[1:] / np.linalg.norm(u[1:])
        return math.atan2(np.cross(vh, sstd)[2], np.dot(vh, sstd))

    phv = phs = 0.
    pv, ps = math.atan2(u[2], u[1]), rel_angle(u, e, s)
    rmin, rmax = 9., 0.
    for _ in range(turns * nper):
        s = rotate(s, -gfac / 2 * bprime(e, x), dt / 2)
        k1x, k1u = u, acc(x, u)
        k2x, k2u = u + dt / 2 * k1u, acc(x + dt / 2 * k1x, u + dt / 2 * k1u)
        k3x, k3u = u + dt / 2 * k2u, acc(x + dt / 2 * k2x, u + dt / 2 * k2u)
        k4x, k4u = u + dt * k3u, acc(x + dt * k3x, u + dt * k3u)
        x = x + dt / 6 * (k1x + 2 * k2x + 2 * k3x + k4x)
        u = u + dt / 6 * (k1u + 2 * k2u + 2 * k3u + k4u)
        if fermi_walker:
            e = gram_schmidt(np.einsum('ma,ab->mb', e, boost(np.einsum('am,m->a', inv(e), u))), u)
        else:   # 誤り：実験室系からの純粋なブーストの系でスピンの式を使う（トーマス歳差なし）
            e = boost(u)
        s = rotate(s, -gfac / 2 * bprime(e, x), dt / 2)
        av = math.atan2(u[2], u[1])
        phv += (av - pv + math.pi) % (2 * math.pi) - math.pi
        pv = av
        a_s = rel_angle(u, e, s)
        phs += (a_s - ps + math.pi) % (2 * math.pi) - math.pi
        ps = a_s
        r = math.hypot(x[1], x[2])
        rmin, rmax = min(rmin, r), max(rmax, r)
    return phs / phv, rmin, rmax


def fields_for_f(p, f):
    """向心力 p v（R=1）を電気 f・磁気 1-f に分ける（Ein, B0）"""
    v = p / math.sqrt(1 + p * p)
    return f * p * v, (1 - f) * p


# ------------------------------------------------------------------ 入力用の答え
A, G = sp.symbols('a g', real=True)


def parse_formula(s):
    s = s.replace('γ', 'g').replace('^', '**')
    s = re.sub(r'(?<=[\w)])\s+(?=[\w(])', '*', s.strip())
    return sp.sympify(s, locals={'a': A, 'g': G})


def parse_input(inp):
    vals = {}
    for line in inp.split('\n'):
        m = re.match(r'^\((\d+)\)\s*(.*)$', line)
        n = int(m.group(1))
        for k, part in enumerate(m.group(2).split(' ; ')):
            label, val = part.split('：', 1)
            val = val.strip()
            if val.startswith('≈'):
                vals[(n, k)] = float(re.match(r'≈\s*([-0-9.eE+]+)', val).group(1))
            else:
                vals[(n, k)] = parse_formula(val)
    return vals


def main():
    items = json.loads(SRC.read_text(encoding='utf-8'))
    ok(isinstance(items, list) and len(items) == 1, 'JSON は 1 件のリスト')
    it = items[0]

    # ---------------- 形式
    ref = json.loads((ROOT / 'new' / 'v019-thin.json').read_text(encoding='utf-8'))[0]
    ok(set(it) == set(ref), f'キーが new/v019-thin.json と同じ {sorted(ref)}')
    sys.path.insert(0, str(ROOT / 'tools'))
    from physics_fields import FIELDS
    ok(it['field'] in FIELDS.get(it['subject'], []), f'科目と分野の組が有効：{it["subject"]}／{it["field"]}')
    ok(it['level'] == 4, 'level 4')
    tags = it['tags'].split(',')
    ok('AI作成' in tags and '人の確認前' in tags and '誘導を外した版' not in tags, 'タグ：AI作成・人の確認前あり，誘導を外した版なし')
    ok('$$' not in it['solution'] and '\\[' in it['solution'], '解説の別行立ての式は \\[ \\]（$$ なし）')
    ok(all(h in it['solution'] for h in ['【方針】', '【前提】', '【導出】', '【結果と確認】', '【解釈】']), '解説に 方針・前提・導出・結果と確認・解釈')
    # ID は取り込んでもぶつからない，tid は他に無い
    ids, tids = set(), set()
    files = list((ROOT / 'content' / 'problems').glob('*.json')) + [f for f in (ROOT / 'new').glob('*.json') if f.name != 'v019-hard.json']   # この問題自身が入るファイルは除く
    for f in files:
        if f.resolve() == SRC:
            continue
        txt = f.read_text(encoding='utf-8')
        ids |= set(re.findall(r'"(SR-04-\d{3})"', txt))
        tids |= set(re.findall(r'"tid"\s*:\s*"([^"]+)"', txt))
    cids = set()
    for f in (ROOT / 'content' / 'problems').glob('*.json'):
        cids |= set(re.findall(r'"(SR-04-\d{3})"', f.read_text(encoding='utf-8')))
    mx = max(int(i[-3:]) for i in cids)
    # 取り込むときにぶつからないこと：content/ の最大より大きく，new/ のほかのファイルに無い（後の回の番号とは比べない）
    ok(it['id'] not in ids and int(it['id'][-3:]) > mx, f'ID {it["id"]} は SR-04 の content/ の最大 {mx:03d} より大きく，new/ のほかに無い')
    ok(it['tid'] not in tids, f'tid {it["tid"]} は content・new に無い')
    for w in ['トーマス', 'Thomas', 'BMT', 'a\\gamma^2']:
        ok(w not in it['q'] and w not in it['theme'], f'問題文・テーマに方法・答えの手がかり「{w}」が無い')

    vals = parse_input(it['input'])
    nuB_f, nuB_num = vals[(1, 0)], vals[(1, 1)]
    nuE_f, p_magic = vals[(2, 0)], vals[(2, 1)]
    f_f, E_MV, B_T = vals[(3, 0)], vals[(3, 1)], vals[(3, 2)]

    # ---------------- 定数（問題文）
    c = 2.998e8
    md, ad = 1875.613, -0.142987
    mp, ap = 938.272, 1.792847
    pd = 1000.0 / md                     # 重陽子 p/(mc)
    gd = math.sqrt(1 + pd * pd)

    # (1) 磁場だけ
    nu, rmin, rmax = simulate(ad, pd, 0.0, pd)
    ok(abs(rmax - 1) < 1e-9 and abs(rmin - 1) < 1e-9, f'(1) 磁場だけの軌道は半径 R の円（{rmin:.12f}〜{rmax:.12f}）')
    ok(close(nu, nuB_num, 0.003), f'(1) 重陽子 1 GeV/c：シミュレーション ν={nu:.6f}，入力 {nuB_num}')
    ok(close(nu, float(nuB_f.subs({A: ad, G: gd})), 1e-5), f'(1) 入力の式 a γ の値 {float(nuB_f.subs({A: ad, G: gd})):.6f} と一致')
    nu2, _, _ = simulate(1.2, 1.5, 0.0, 1.5)
    ok(close(nu2, float(nuB_f.subs({A: 1.2, G: math.sqrt(1 + 1.5 ** 2)})), 1e-5), f'(1) 別の a=1.2，p=1.5mc でも式と一致（ν={nu2:.6f}）')
    nu0, _, _ = simulate(0.0, 2.0, 0.0, 2.0)
    ok(abs(nu0) < 2e-5, f'(1) g=2（a=0）ではスピンが速度について行く（ν={nu0:.2e}）')
    nun, _, _ = simulate(ad, pd, 0.0, pd, fermi_walker=False)
    ok(abs(nun - nu) > 0.1, f'(1) 感度：トーマス歳差を落とした誤りの系では ν={nun:.4f}（正しい値と区別できる）')
    nu_c, _, _ = simulate(ad, pd, 0.0, pd, nper=1500)
    ok(abs(nu_c - nu) < 1e-5, f'(1) 刻みを 2 倍にしても ν の差 {abs(nu_c - nu):.1e}')

    # (2) 電場だけ
    pm = p_magic / mp
    nu, rmin, rmax = simulate(ap, pm, *fields_for_f(pm, 1.0))
    ok(abs(nu) < 2e-4, f'(2) 陽子 p={p_magic} MeV/c，電場だけ：ν={nu:.2e}（≈0）')
    ok(abs(rmax - 1) < 1e-6 and abs(rmin - 1) < 1e-6, f'(2) 電場だけの軌道も半径 R の円（{rmin:.9f}〜{rmax:.9f}）')
    for (aa, pp) in [(ap, 0.5), (ad, pd), (0.0, 1.0)]:
        nu, _, _ = simulate(aa, pp, *fields_for_f(pp, 1.0))
        fv = float(nuE_f.subs({A: aa, G: math.sqrt(1 + pp * pp)}))
        ok(close(nu, fv, 1e-5), f'(2) a={aa}，p={pp:.4f}mc：シミュレーション ν={nu:.6f}，入力の式 {fv:.6f}')
    root = sp.nsolve(nuE_f.subs(A, ap), G, 1.5)
    ok(close(mp * math.sqrt(float(root) ** 2 - 1), p_magic, 0.001), f'(2) 入力の式の根から p={mp * math.sqrt(float(root) ** 2 - 1):.2f} MeV/c')

    # (3) 両方：入力の E, B（SI）を自然単位に直して重陽子を走らせる
    R = 10.00
    Ein = E_MV * 1e6 * R / (md * 1e6)        # q E R /(m c^2)
    B0 = B_T * c * R / (md * 1e6)            # q B c R /(m c^2)
    nu, rmin, rmax = simulate(ad, pd, Ein, B0)
    ok(abs(nu) < 2e-3, f'(3) 入力の E={E_MV} MV/m，B={B_T} T で重陽子 1 GeV/c：ν={nu:.2e}（≈0）')
    ok(abs(rmax - 1) < 2e-3 and abs(rmin - 1) < 2e-3, f'(3) その場で軌道は半径 10 m の円にとどまる（r/R={rmin:.5f}〜{rmax:.5f}）')
    ok(E_MV < 0, '(3) 電場は外向き（E<0）')
    for (aa, pp) in [(ad, pd), (0.5, 0.8), (-0.3, 2.0), (1.0, 0.7)]:
        fv = float(f_f.subs({A: aa, G: math.sqrt(1 + pp * pp)}))
        nu, _, _ = simulate(aa, pp, *fields_for_f(pp, fv))
        nu_p, _, _ = simulate(aa, pp, *fields_for_f(pp, fv + 0.05), turns=1)
        ok(abs(nu) < 2e-5 and abs(nu_p) > 1e-2, f'(3) a={aa}，p={pp:.4f}mc：入力の f={fv:.5f} で ν={nu:.1e}（f を 0.05 ずらすと {nu_p:.4f}）')
    # ν(f) は f の 1 次なので，f=0 と f=1 の 2 回のシミュレーションから根を出す（入力の f の式を使わない）
    n0, _, _ = simulate(ad, pd, *fields_for_f(pd, 0.0), turns=1)
    n1, _, _ = simulate(ad, pd, *fields_for_f(pd, 1.0), turns=1)
    nh, _, _ = simulate(ad, pd, *fields_for_f(pd, 0.5), turns=1)
    ok(abs(nh - (n0 + n1) / 2) < 1e-6, f'(3) ν は f の 1 次（f=1/2 の値 {nh:.6f} が両端の平均）')
    froot = n0 / (n0 - n1)
    vd = pd / gd
    E_sim = froot * pd * vd * md / R            # MV/m
    B_sim = (1 - froot) * pd * md * 1e6 / (c * R)
    ok(close(E_sim, E_MV, 0.005) and close(B_sim, B_T, 0.003), f'(3) シミュレーションの根 f={froot:.5f} から E={E_sim:.3f} MV/m，B={B_sim:.4f} T')

    # ---------------- validate_new
    work = SRC.parent / 'validate_work'   # 一時フォルダ（tests/v019_hard_test.py が作る）の中
    r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'validate_new.py'), str(SRC), str(work)], capture_output=True, text=True, cwd=ROOT)
    ok(r.returncode == 0 and 'すべて OK' in r.stdout, 'tools/validate_new.py が「すべて OK」')

    print()
    if FAILS:
        print(f'失敗 {len(FAILS)} 件')
        sys.exit(1)
    print('すべて通過')


if __name__ == '__main__':
    main()
