#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PP-02-145（A-BOSE-U）の検算。  python3 PP-02-145_test.py PP-02-145.json

解説の G パリティの議論を使わず，終状態を「枠」（運動量）ごとの基底で明示的に作って数え上げる：
  ・アイソスピンは CG の表を使わず，1 個の π の I_x,I_y,I_z 行列のクロネッカー積から全 I^2 を作り，
    I_3=0 の部分空間で対角化して各 I の状態を得る。
  ・2 個の π：空間部分 Y_l（入れ替えで (-1)^l）との積を枠の入れ替えで対称化し（同種ボソン），残った状態の
    π+π- 成分と π0π0 成分，C（各枠の電荷を反転，位相 Cπ±=-π∓）の固有値を数値で出す。
  ・3 個の π：I_3=0 の 7 次元空間で C の行列を各 I の部分に制限して固有値を出す。さらに具体的な運動量の配置で，
    J と P の決まった空間関数（ベクトル・テンソル）とアイソスピン状態の積を S_3 で対称化し，C の固有値と
    π+π-π0 の振幅が 0 でない状態が存在するかを数値で調べる。
  ・ηπ0：l ごとに J^{PC} と I を数える。
JSON の「入力用の答え」（集合・比）と照合する。AI（Claude）が書いた検算で，人の確認の代わりにはならない。
"""
import itertools
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

FAILS = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        FAILS.append(msg)


def mm(*ms):
    out = ms[0]
    for m in ms[1:]:
        out = np.einsum('ij,jk->ik', out, m)
    return out


SRC = Path(sys.argv[1])
ROOT = Path(os.environ.get('SPINOZA_ROOT') or Path(__file__).resolve().parents[2])
items = json.loads(SRC.read_text(encoding='utf-8'))
ok(isinstance(items, list) and len(items) == 1, 'JSON は 1 件のリスト')
it = items[0]
ref = json.loads((ROOT / 'new' / 'v019-unguided-3.json').read_text(encoding='utf-8'))[0]
ok(set(it) == set(ref), 'キーが new/v019-unguided-3.json と同じ')
ok(it['id'] == 'PP-02-145' and it['tid'] == 'A-BOSE-U', 'ID・tid')
ok(it['subject'] == '素粒子物理学' and it['field'] == '対称性とクォーク模型', '科目・分野（元の PP-02-038 と同じ PP-67）')
for t in ['方針発見', '誘導を外した版', 'AI作成', '人の確認前']:
    ok(t in it['tags'].split(','), f'タグ {t}')
ban = ['G パリティ', 'Gパリティ', 'G-パリティ', 'ボース統計', '一般化', '(-1)^{l+I}', 'e^{i\\pi I']
txt = it['q'] + it['theme'] + it['tags']
ok(not any(b in txt for b in ban), '問題文・テーマ・タグに方法の語（G パリティ・一般化ボース統計など）が無い')
ok(not re.search(r'\bG\b', it['q']), '問題文に記号 G が無い')
ok('$$' not in it['solution'] and all(k in it['solution'] for k in ['【方針】', '【前提】', '【導出】', '【結果と確認】', '【解釈】']), '解説の形式（\\[ \\]・見出し）')
# 既存の ID・tid と重複しない
ids, tids = set(), set()
for f in (ROOT / 'content' / 'problems').glob('*.json'):
    ids |= {p['id'] for p in json.loads(f.read_text(encoding='utf-8'))}
for f in (ROOT / 'new').glob('*.json'):
    if f.name == 'v019-unguided-4.json':   # この問題自身が入るファイル
        continue
    try:
        d = json.loads(f.read_text(encoding='utf-8'))
    except Exception:  # noqa: BLE001
        continue
    for p in (d if isinstance(d, list) else [d]):
        if isinstance(p, dict):
            ids.add(p.get('id')); tids.add(p.get('tid'))
ok(it['id'] not in ids and it['tid'] not in tids, 'ID・tid が content/ と new/ のほかのファイルに無い')

# 入力用の答えを読む
lines = it['input'].split('\n')
def sets(line):
    return [set(int(x) for x in s.split(',')) for s in re.findall(r'\{([^}]*)\}', line)]
S_pm, S_00 = sets(lines[0]); S_3pi, S_etapi = sets(lines[1])
R = dict((k, eval(v)) for k, v in re.findall(r'(X_\d)：([0-9/]+)', lines[2]))

# ------------------------------------------------------------------ アイソスピンの行列（m = +1, 0, -1 の順）
M = [1, 0, -1]
Jp = np.zeros((3, 3))
for k in range(1, 3):  # I+|1,m> = sqrt(2 - m(m+1)) |1,m+1>
    m = M[k]
    Jp[k - 1, k] = np.sqrt(2 - m * (m + 1))
Jm = Jp.T
Jx, Jy, Jz = (Jp + Jm) / 2, (Jp - Jm) / 2j, np.diag(M).astype(float)
C1 = np.zeros((3, 3))
for k, m in enumerate(M):
    C1[M.index(-m), k] = (-1) ** abs(m)   # Cπ± = -π∓, Cπ0 = π0
w, V = np.linalg.eigh(Jy)
Ry = mm(V, np.diag(np.exp(-1j * np.pi * w)), V.conj().T)   # e^{-iπ I_y}
G1 = mm(C1, Ry)
ok(np.allclose(G1, -np.eye(3)), '1 個の π で C·e^{-iπI_y} = -1（3 成分とも．解説とは独立の行列計算）')


def tot(op, n):
    out = 0
    for k in range(n):
        mats = [np.eye(3)] * n
        mats[k] = op
        t = mats[0]
        for x in mats[1:]:
            t = np.kron(t, x)
        out = out + t
    return out


def kronall(op, n):
    t = op
    for _ in range(n - 1):
        t = np.kron(t, op)
    return t


def iso_sectors(n):
    """I_3=0 の部分空間で I^2 を対角化．{I: [ベクトル(3^n)]}"""
    X, Y, Z = tot(Jx, n), tot(Jy, n), tot(Jz, n)
    I2 = mm(X, X) + mm(Y, Y) + mm(Z, Z)
    basis = [i for i, ms in enumerate(itertools.product(M, repeat=n)) if sum(ms) == 0]
    sub = I2[np.ix_(basis, basis)].real
    ev, U = np.linalg.eigh(sub)
    out = {}
    for e, u in zip(ev, U.T):
        I = int(round((-1 + np.sqrt(1 + 4 * e)) / 2))
        assert abs(I * (I + 1) - e) < 1e-9, (n, e)
        v = np.zeros(3 ** n, complex)
        v[basis] = u
        out.setdefault(I, []).append(v)
    return out


X = {1: (0, 2, +1, +1), 2: (1, 2, +1, +1), 3: (1, 1, -1, -1), 4: (0, 1, -1, -1), 5: (1, 1, -1, +1), 6: (2, 0, +1, +1)}  # I, J, P, C

# ------------------------------------------------------------------ 2 個の π
sec2 = iso_sectors(2)
ok(sorted((I, len(v)) for I, v in sec2.items()) == [(0, 1), (1, 1), (2, 1)], '2π の I_3=0：I=0,1,2 が 1 つずつ（I^2 の対角化）')
C2 = kronall(C1, 2)
idx = {ms: i for i, ms in enumerate(itertools.product(M, repeat=2))}
swap = np.zeros((9, 9))
for (a, b), i in idx.items():
    swap[idx[(b, a)], i] = 1
states2 = []   # (I, l, J, P, C, w+-, w00)
for l in range(7):
    for I, vs in sec2.items():
        chi = vs[0]
        S = (chi + (-1) ** l * mm(swap, chi[:, None])[:, 0]) / 2   # 枠の入れ替え（アイソスピン）×空間の (-1)^l で対称化
        nrm = np.vdot(S, S).real
        if nrm < 1e-12:
            continue
        S = S / np.sqrt(nrm)
        Cv = np.vdot(S, mm(C2, S[:, None])[:, 0]).real
        ok(np.allclose(mm(C2, S[:, None])[:, 0], Cv * S), f'2π l={l} I={I}: C の固有状態（C={Cv:+.0f}）') if l < 3 else None
        wpm = abs(S[idx[(1, -1)]]) ** 2 + abs(S[idx[(-1, 1)]]) ** 2
        w00 = abs(S[idx[(0, 0)]]) ** 2
        states2.append((I, l, l, (-1) ** l, int(round(Cv)), wpm, w00))
ok(all((st[0] + st[1]) % 2 == 0 for st in states2) and len(states2) == sum(1 for l in range(7) for I in range(3) if (l + I) % 2 == 0),
   '対称化で残る (l,I) は l+I 偶数のものだけ（解説の G の議論と独立に）')
pm, z0, ratio = set(), set(), {}
for k, (I, J, P, Cx) in X.items():
    for st in states2:
        if st[0] == I and st[2] == J and st[3] == P and st[4] == Cx:
            if st[5] > 1e-12:
                pm.add(k)
            if st[6] > 1e-12:
                z0.add(k)
            ratio[k] = st[6] / st[5]
ok(pm == S_pm, f'π+π- へ許される {sorted(pm)} = 入力 {sorted(S_pm)}')
ok(z0 == S_00, f'π0π0 へ許される {sorted(z0)} = 入力 {sorted(S_00)}')
for k in (1, 3, 6):
    ok(abs(ratio[k] - R[f'X_{k}']) < 1e-12, f'X_{k}: Γ(π0π0)/Γ(π+π-) = {ratio[k]:.6f}（対称化した状態の成分）= 入力 {R[f"X_{k}"]}')
# (4) 一般の条件：許される (I, J, P, C) の組
allowed = {(st[0], st[2], st[3], st[4]) for st in states2}
rule = {(I, J, (-1) ** J, (-1) ** J) for J in range(7) for I in range(3) if (I - J) % 2 == 0}
ok(allowed == rule, '(4) J≤6 で ππ の (I,J^{PC}) は「J 偶数：J^{++}, I=0,2／J 奇数：J^{--}, I=1」と一致')

# ------------------------------------------------------------------ 3 個の π
sec3 = iso_sectors(3)
ok(sorted((I, len(v)) for I, v in sec3.items()) == [(0, 1), (1, 3), (2, 2), (3, 1)], '3π の I_3=0：I=0,1,2,3 の重複度 1,3,2,1')
C3 = kronall(C1, 3)
C_of_I = {}
for I, vs in sec3.items():
    B = np.array(vs).T
    Cr = mm(B.conj().T, C3, B)
    evs = np.linalg.eigvals(Cr)
    ok(np.allclose(evs, evs[0]) and np.allclose(Cr, evs[0] * np.eye(len(vs))), f'3π の I={I} の部分で C は定数 {evs[0].real:+.0f}')
    C_of_I[I] = int(round(evs[0].real))
ok(all(C_of_I[I] == -(-1) ** I for I in C_of_I), '3π では C=-(-1)^I（どの運動量の配置でも；C は枠の運動量を変えない）')

rng = np.random.default_rng(1)
idx3 = {ms: i for i, ms in enumerate(itertools.product(M, repeat=3))}


def spatial_funcs(J, s):
    """J と空間のパリティ s をもつ関数 f(p1,p2,p3) の候補（ある 1 成分）．スカラーの因子 1,E1,E2,E3 を掛ける"""
    def E(p, a):
        return np.linalg.norm(p[a])
    scal = [lambda p: 1.0] + [lambda p, a=a: E(p, a) for a in range(3)] + [lambda p, a=a: E(p, a) ** 2 for a in range(3)]
    base = []
    if J == 1 and s == +1:
        base = [lambda p, c=c: np.cross(p[0], p[1])[c] for c in range(3)]
    if J == 1 and s == -1:
        base = [lambda p, a=a, c=c: p[a][c] for a in range(3) for c in range(3)]
    if J == 2:
        def st(u, v, i, j):
            t = 0.5 * (u[i] * v[j] + u[j] * v[i])
            return t - (np.dot(u, v) / 3 if i == j else 0)
        if s == +1:
            base = [lambda p, a=a, b=b: st(p[a], p[b], 0, 2) for a in range(3) for b in range(3)] + \
                   [lambda p, a=a, b=b: st(p[a], p[b], 2, 2) for a in range(3) for b in range(3)]
        else:
            base = [lambda p, a=a: st(np.cross(p[0], p[1]), p[a], 0, 2) for a in range(3)] + \
                   [lambda p, a=a: st(np.cross(p[0], p[1]), p[a], 1, 2) for a in range(3)]
    if J == 0 and s == +1:
        base = [lambda p: 1.0]
    if J == 0 and s == -1:
        base = [lambda p, a=a, b=b: np.dot(np.cross(p[0], p[1]), p[a]) * (1 + np.linalg.norm(p[b])) for a in range(3) for b in range(3)]
    return [lambda p, g=g, h=h: g(p) * h(p) for g in base for h in scal]


def psi(chi, f, ms, ps):
    """S_3 で対称化した Ψ(m1 p1, m2 p2, m3 p3)"""
    tot_ = 0
    for perm in itertools.permutations(range(3)):
        mp = tuple(ms[perm[k]] for k in range(3))
        pp = [ps[perm[k]] for k in range(3)]
        tot_ += chi[idx3[mp]] * f(pp)
    return tot_


pts = []
for _ in range(4):
    p1, p2 = rng.normal(size=3), rng.normal(size=3)
    pts.append([p1, p2, -p1 - p2])
three = set()
for k, (I, J, P, Cx) in X.items():
    s = -P  # π 3 個の固有パリティ (-1)^3
    found, wrongC = False, True
    for chi in sec3.get(I, []):
        for f in spatial_funcs(J, s):
            vals = [psi(chi, f, (1, -1, 0), ps) for ps in pts]
            if max(abs(v) for v in vals) < 1e-10:
                continue
            # C：各枠の電荷を反転（位相の積 (-1)(-1)(+1)=+1），運動量はそのまま
            cvals = [psi(chi, f, (-1, 1, 0), ps) for ps in pts]
            cratio = [cv / v for cv, v in zip(cvals, vals) if abs(v) > 1e-10]
            if np.allclose(cratio, Cx):
                found = True
            # パリティの確認
            pv = [psi(chi, f, (1, -1, 0), [-q for q in ps]) for ps in pts]
            assert np.allclose(pv, [s * v for v in vals])
    if found:
        three.add(k)
ok(three == S_3pi, f'π+π-π0 へ許される {sorted(three)}（対称化した状態を直接作って存在を確認）= 入力 {sorted(S_3pi)}')
ok(all((C_of_I.get(X[k][0]) == X[k][3]) == (k in three) for k in X), '3π：許否は C=-(-1)^I の一致だけで決まっている（J^P はどれも作れる）')

# ------------------------------------------------------------------ ηπ0
etapi = set()
for k, (I, J, P, Cx) in X.items():
    for l in range(7):
        # η(I=0)⊗π(I=1) は I=1 だけ；J=l，P=(-1)(-1)(-1)^l，C=C_η C_π0=+1（粒子を入れ替えない）
        if I == 1 and J == l and P == (-1) ** l and Cx == +1:
            etapi.add(k)
ok(etapi == S_etapi, f'ηπ0 へ許される {sorted(etapi)} = 入力 {sorted(S_etapi)}')

# ------------------------------------------------------------------ validate_new
if (ROOT / 'tools' / 'validate_new.py').exists():
    r = subprocess.run([sys.executable, 'tools/validate_new.py', str(SRC.resolve()), str(SRC.resolve().parent / 'vwork')], cwd=ROOT, capture_output=True, text=True)
    ok(r.returncode == 0 and 'すべて OK' in r.stdout, 'tools/validate_new.py：すべて OK')

print(f'\n失敗 {len(FAILS)}件' if FAILS else '\nすべて通過')
sys.exit(1 if FAILS else 0)
