#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v0.19 の「薄い分野」の新しい問題 3 問（new/v019-thin.json）を検算する。

答えの式を写して比べるのではなく，問題の前提から別の方法で数値を出し直し，JSON の「入力用の答え」と照合する。
  BP-07-017：膜の面内にポアソン配置したアクセプターを乱数で置き，ドナーごとの減衰と効率を平均する（モンテカルロ）．
             あわせて面内の 2 次元積分を直接数値積分し（Γ 関数を使わない），低密度の係数は n→0 の差分で，
             (3) は層から離したドナーで同じことをする
  EX-01-017：時刻の誤差の共分散行列（101×101）を組み，推定量の重みを最小二乗の正規方程式から数値で作って分散を直接計算する．
             さらに時刻の列を乱数で作る模擬実験で，差の標準偏差（12.0・15.0 ms）と 2 つの推定量のばらつきを測る
  RQ-02-018：4×4 のディラック行列を具体的に書き，3 次元の格子の差分で Hψ=Eψ を確かめる．別に，動径方程式を仮定なしに
             外向きに積分する射撃法で最低の固有値を求め，その数値解から下成分の確率と ⟨V⟩ を積分する
あわせて，形式（キー・ID・tid・分類・タグ），取り込みと同じ変換（xlsx_to_content.to_problem），KaTeX での表示，
tools/validate_new.py が通ることを確かめる。
AI（Claude）が書いた検算で，人の確認の代わりにはならない。content/ は読むだけで変えない。
（環境変数 V019_THIN_SRC で別の場所の JSON を，V019_ROOT で別のリポジトリの根を指せる。既定はこのリポジトリの new/v019-thin.json）
"""
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import mpmath as mp
import numpy as np
import sympy as sp

ROOT = Path(os.environ.get('V019_ROOT') or Path(__file__).resolve().parent.parent)
SRC = Path(os.environ.get('V019_THIN_SRC') or ROOT / 'new' / 'v019-thin.json')
REF = ROOT / 'new' / 'v018-derivations.json'
IDS = {'BP-07-017': 'BP-111', 'EX-01-017': 'EX-48', 'RQ-02-018': 'RQ-64'}
FAILS = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        FAILS.append(msg)


def close(a, b, rel):
    return abs(a - b) <= rel * max(abs(a), abs(b))


# ------------------------------------------------------------------ 形式
def load():
    items = json.loads(SRC.read_text(encoding='utf-8'))
    ok(isinstance(items, list) and len(items) == 3, 'JSON は 3 件のリスト')
    keys = set(json.loads(REF.read_text(encoding='utf-8'))[0].keys())
    for it in items:
        ok(set(it.keys()) == keys, f'{it.get("id")}: キーが v018 と同じ {sorted(keys)}')
    ids = [it['id'] for it in items]
    tids = [it['tid'] for it in items]
    ok(len(set(ids)) == len(ids) and len(set(tids)) == len(tids), 'ID と tid がファイル内で重複しない')
    ok(set(ids) == set(IDS), f'ID は {sorted(IDS)}')
    content_ids = set()
    for f in (ROOT / 'content' / 'problems').glob('*.json'):
        content_ids |= {p['id'] for p in json.loads(f.read_text(encoding='utf-8'))}
    new_ids, new_tids = set(), set()
    for f in (ROOT / 'new').glob('*.json'):
        if f.resolve() == SRC.resolve():
            continue
        try:
            d = json.loads(f.read_text(encoding='utf-8'))
        except ValueError:
            continue
        if isinstance(d, list):
            new_ids |= {x.get('id') for x in d if isinstance(x, dict)}
            new_tids |= {x.get('tid') for x in d if isinstance(x, dict)}
    tax = json.loads((ROOT / 'content' / 'taxonomy.json').read_text(encoding='utf-8'))
    for it in items:
        pid = it['id']
        ok(pid not in content_ids, f'{pid}: content/problems で未使用')
        ok(pid not in new_ids, f'{pid}: 他の new/*.json で未使用')
        ok(it['tid'] not in new_tids, f'{pid}: tid {it["tid"]} は他の new/*.json で未使用')
        fld = [f for f in tax['fields'] if f['subject'] == it['subject'] and f['name'] == it['field']]
        ok(len(fld) == 1 and fld[0]['key'] == IDS[pid], f'{pid}: 科目・分野が taxonomy の {IDS[pid]}（{it["subject"]}／{it["field"]}）')
        if fld:
            pre = fld[0]['idPrefix']
            ok(re.fullmatch(re.escape(pre) + r'-\d{3}', pid) is not None, f'{pid}: ID の頭が分野の idPrefix {pre}')
            # 取り込むときにぶつからないこと：content/ の最大番号より大きい（new/ のほかのファイルとの重複は上で確かめる）。
            # new/ の後の回の問題まで比べると，後の回が次の番号を使うたびにこの確かめが壊れる
            nums = [int(i.split('-')[2]) for i in content_ids if i and re.fullmatch(re.escape(pre) + r'-\d+', i)]
            ok(int(pid.split('-')[2]) > max(nums), f'{pid}: content/ の最大番号 {max(nums)} より大きい')
        tags = it['tags'].split(',')
        ok({'AI作成', '人の確認前'} <= set(tags), f'{pid}: タグに AI作成・人の確認前')
        ok('誘導を外した版' not in tags, f'{pid}: 新しい問題なので「誘導を外した版」のタグは付けない')
        ok(it['level'] in (3, 4), f'{pid}: level は 3 か 4')
        ok(all(re.match(r'\(\d\) ', ln) for ln in it['input'].splitlines()), f'{pid}: input が (n) で始まる行')
        q_noitem = re.sub(r'\\begin\{itemize\}.*?\\end\{itemize\}', '', it['q'], flags=re.S)
        n_item = len(re.findall(r'\\item\b', q_noitem))
        ok(n_item == len(it['input'].splitlines()), f'{pid}: 小問 {n_item} 個と input の行数が同じ')
        for sec in ('【方針】', '【前提】', '【導出】', '【確認】', '【解釈】'):
            ok(sec in it['solution'], f'{pid}: 解説に {sec}')
        ok(not re.search('[。、]', it['q'] + it['solution']), f'{pid}: 句読点は全角の「，．」（。、が無い）')
    # テーマ・問題文に答えや方法の名前が出ていない
    leaks = {'BP-07-017': ['1/3', 't^{1/3}', 'ポアソン平均', '引き伸ばされた', 'h^{-4}', 'h^4', 'e^{\\pi'],
             'EX-01-017': ['min(', '\\min', 'ランダムウォーク', '2\\sigma_r^2', '7.65', '5.20', '0.531'],
             'RQ-02-018': ['ヘルマン', 'ファインマン', 'ビリアル', '\\sqrt{1-\\xi^2}', 'r^{\\gamma', '1s_{1/2}']}
    for it in items:
        txt = it['q'] + it['theme']
        found = [w for w in leaks[it['id']] if w in txt]
        ok(not found, f'{it["id"]}: 問題文・テーマに答えや方法の語が無い' + (f' 見つかった {found}' if found else ''))
    return items


def convert(items):
    sys.path.insert(0, str(ROOT / 'tools'))
    from xlsx_to_content import Taxonomy, to_problem  # noqa: E402
    tax = Taxonomy(ROOT / 'content' / 'taxonomy.json')
    for it in items:
        rec = {'id': it['id'], 'tags': it.get('tags'), 'level': it['level'], 'minutes': it.get('minutes'), 'theme': it.get('theme'),
               'q': it['q'], 'answer': it['answer'], 'solution': it['solution'], 'idea': it.get('idea'), 'input': it.get('input'),
               'date': '2026-12-29', 'v1': None, 'v2': None, 'v3': None, 'verified': None,
               '_rights': {'origin': 'original', 'rights': 'own'}}
        try:
            p = to_problem(rec, tax.key(it['subject'], it['field']), [])
            good = p['id'] == it['id'] and p['field'] == IDS[it['id']] and p['grading']['format'] == 'lemma-input/1' and p['statement']['tex']
            ok(bool(good), f'{it["id"]}: to_problem で問題の形に変換できる（field={p["field"]}）')
        except Exception as e:  # noqa: BLE001
            ok(False, f'{it["id"]}: to_problem が失敗：{e!r}')


MATH = re.compile(r'\\\[(.+?)\\\]|(?<!\\)\$(.+?)(?<!\\)\$', re.S)


def katex(items):
    segs = []
    for it in items:
        for k in ('q', 'answer', 'solution', 'idea', 'theme'):
            for m in MATH.finditer(it[k]):
                segs.append({'id': it['id'], 'k': k, 'd': m.group(1) is not None, 'tex': m.group(1) or m.group(2)})
    js = r"""
const katex = require(process.argv[1]);
let s = ''; process.stdin.on('data', c => s += c); process.stdin.on('end', () => {
  const out = [];
  for (const g of JSON.parse(s)) {
    try { katex.renderToString(g.tex, {displayMode: g.d, throwOnError: true, strict: false}); }
    catch (e) { out.push(g.id + ' ' + g.k + ': ' + e.message.slice(0, 160) + ' | ' + g.tex.slice(0, 80)); }
  }
  console.log(JSON.stringify(out));
});"""
    r = subprocess.run(['node', '-e', js, str(ROOT / 'vendor' / 'katex.min.js')], input=json.dumps(segs),
                       capture_output=True, text=True)
    errs = json.loads(r.stdout) if r.returncode == 0 and r.stdout.strip() else [r.stderr[:300]]
    for e in errs:
        print('   ', e)
    ok(not errs and len(segs) > 100, f'KaTeX：数式 {len(segs)} 個がすべて表示できる（throwOnError, strict=false）')
    for it in items:
        for k in ('q', 'answer', 'solution', 'idea'):
            n = len(re.findall(r'(?<!\\)\$', re.sub(r'\\\[.+?\\\]', '', it[k], flags=re.S)))
            ok(n % 2 == 0, f'{it["id"]} {k}: $ の数が偶数')


def validator():
    with tempfile.TemporaryDirectory() as w:
        r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'validate_new.py'), str(SRC), w], capture_output=True, text=True)
    tail = (r.stdout.strip().splitlines() or [''])[-1]
    ok(r.returncode == 0 and 'すべて OK' in r.stdout, f'tools/validate_new.py が通る（{tail}）')
    if r.returncode:
        print(r.stdout[-1500:], r.stderr[-800:])


# ------------------------------------------------------------------ input の読み取り
def spec(it, n, name):
    """input の (n) 行から「name：」の項の文字列を取り出す（ラベルの [単位] は無視）"""
    line = [ln for ln in it['input'].splitlines() if ln.startswith(f'({n}) ')][0][4:]
    parts = [p.strip() for p in line.split(';')]
    return [p.split('：', 1)[1].strip() for p in parts if re.sub(r'\s*\[[^\]]*\]', '', p.split('：', 1)[0]).strip() == name][0]


def approx(s):
    s = s.strip()
    assert s.startswith('≈'), s
    return float(s[1:].split()[0])


def to_expr(s, names):
    """input の文字式を SymPy の式に（names: 記号名→SymPy の記号）"""
    t = s.replace('ξ', 'xi').replace('^', '**')
    t = re.sub(r'(?<=[0-9A-Za-z_)])\s+(?=[A-Za-z(])', '*', t.strip())
    loc = dict(names)
    loc.update({'pi': sp.pi, 'sqrt': sp.sqrt})
    return sp.sympify(t, locals=loc)


# ------------------------------------------------------------------ BP-07-017
def fret2d(it):
    print('-- BP-07-017（2 次元に散らばったアクセプターへの移動）')
    R0, n, h = 5.0, 5.0e-3, 3.0
    mp.mp.dps = 20

    def mlnS(s, hh=0.0):
        """−ln S を面内の 2 次元積分で直接（Γ 関数を使わない）"""
        f = lambda rho: (1 - mp.e**(-s * R0**6 / (rho * rho + hh * hh)**3)) * 2 * mp.pi * rho
        return n * mp.quad(f, [0, 1, R0, 4 * R0, 40 * R0, mp.inf])

    # (1) べき指数：s を 10 倍にしたときの比
    beta_num = float(mp.log(mlnS(10.0) / mlnS(1.0)) / mp.log(10))
    beta_in = float(sp.Rational(spec(it, 1, 'β')))
    ok(abs(beta_num - beta_in) < 1e-8, f'(1) −ln S(10τ)/−ln S(τ) から指数 {beta_num:.10f}，入力 {beta_in}')
    C_num = float(mlnS(1.0))
    ok(close(C_num, approx(spec(it, 1, 'C')), 2e-3), f'(1) C=−ln S(τ) の 2 次元積分 {C_num:.5f}，入力 {spec(it, 1, "C")}')

    # モンテカルロ：半径 15 R0 の円内にポアソン個数のアクセプターを一様に置く
    rng = np.random.default_rng(20261229)
    Rmax = 15 * R0
    lam = n * math.pi * Rmax**2
    S1, E1, Sh5, S05, cnt = 0.0, 0.0, 0.0, 0.0, 0
    for _ in range(10):
        M = 20000
        Ns = rng.poisson(lam, size=M)
        L = Ns.max()
        rho = Rmax * np.sqrt(rng.random((M, L)))
        mask = np.arange(L)[None, :] < Ns[:, None]
        K0 = np.where(mask, (R0 / rho)**6, 0.0).sum(axis=1)                         # 同じ面：Σ k_i τ
        Kh = np.where(mask, R0**6 / (rho**2 + h * h)**3, 0.0).sum(axis=1)           # 層から h 離れたドナー
        S1 += np.exp(-K0).sum()
        E1 += (K0 / (1 + K0)).sum()          # ドナー 1 個の効率 kτ/(1+kτ) の平均
        S05 += np.exp(-5 * K0).sum()
        Sh5 += np.exp(-5 * Kh).sum()
        cnt += M
    C_mc = -math.log(S1 / cnt)
    E_mc = E1 / cnt
    ok(close(C_mc, approx(spec(it, 1, 'C')), 0.01), f'(1) モンテカルロ（{cnt} 配置）で −ln S(τ)={C_mc:.4f}')
    # (2) 効率：数値積分（C は 2 次元積分の値）とモンテカルロ
    E_int = float(1 - mp.quad(lambda x: mp.e**(-x - C_num * mp.cbrt(x)), [0, 1, 10, mp.inf]))
    ok(close(E_int, approx(spec(it, 2, 'E')), 2e-3), f'(2) 𝓔 の数値積分 {E_int:.5f}，入力 {spec(it, 2, "E")}')
    ok(close(E_mc, approx(spec(it, 2, 'E')), 0.01), f'(2) モンテカルロでドナーごとの効率の平均 {E_mc:.4f}')
    # 低密度の係数：n→0 で 𝓔/(n R0^2) を，ドナーごとの効率の 2 次元積分の差分で
    n_s = 1e-6
    coef_num = float(mp.quad(lambda r: (R0 / r)**6 / (1 + (R0 / r)**6) * 2 * mp.pi * r, [0, R0, 10 * R0, mp.inf])) / R0**2
    nn, RR = sp.symbols('n R_0', positive=True)
    lin = to_expr(spec(it, 2, 'E（n の 1 次）'), {'n': nn, 'R_0': RR})
    coef_in = float(lin.subs({nn: 1, RR: 1}))
    ok(close(coef_num, coef_in, 1e-8) and sp.simplify(lin - lin.subs(nn, 1) * nn) == 0,
       f'(2) 1 次の係数：アクセプター 1 個ごとの効率の積分 {coef_num:.8f}，入力 {coef_in:.8f}（n に比例）')
    E_small = float(1 - mp.quad(lambda x: mp.e**(-x - float(mlnS(1.0)) * n_s / n * mp.cbrt(x)), [0, 1, 10, mp.inf]))
    ok(close(E_small / (n_s * R0**2), coef_in, 1e-4), f'(2) n={n_s:g} での 𝓔/(nR0²)={E_small / (n_s * R0**2):.6f}（1 次の係数に近づく）')
    # (3) 初期の速さ：小さい s での −ln S_h / s
    s0 = 1e-7
    k0 = float(mlnS(s0, h) / s0)
    ok(close(k0, approx(spec(it, 3, 'k_0 τ')), 5e-3), f'(3) k0τ = lim −ln S_h/s の数値積分 {k0:.5f}，入力 {spec(it, 3, "k_0 τ")}')
    ratios = [float(mp.e**(mlnS(s) - mlnS(s, h))) for s in (3.0, 30.0, 300.0)]
    ok(all(close(r, approx(spec(it, 3, 'S_h/S')), 3e-3) for r in ratios[1:]),
       f'(3) S_h/S の数値積分 t=3,30,300τ：{", ".join(f"{r:.5f}" for r in ratios)}')
    r_mc = (Sh5 / cnt) / (S05 / cnt)
    ok(close(r_mc, approx(spec(it, 3, 'S_h/S')), 0.015), f'(3) モンテカルロで S_h/S（t=5τ）={r_mc:.4f}')


# ------------------------------------------------------------------ EX-01-017
def timing(it):
    print('-- EX-01-017（周期の測定と相関のある誤差）')
    N = 100
    sr = approx(spec(it, 1, 'σ_r'))
    spp = approx(spec(it, 1, 'σ_p'))
    # (1) 入力の σ から差の標準偏差を共分散行列で計算し，与えた 12.0・15.0 ms に戻ることを確かめる
    k = np.arange(N + 1)
    Sig = sr**2 * np.eye(N + 1) + spp**2 * np.minimum.outer(k, k).astype(float)

    def var_of(w):
        return float(np.einsum('i,ij,j->', w, Sig, w))

    for m, target in ((1, 12.0), (4, 15.0)):
        w = np.zeros(N + 1)
        w[10 + m], w[10] = 1.0, -1.0
        sd = math.sqrt(var_of(w))
        ok(close(sd, target, 3e-3), f'(1) 入力の σ から t_(k+{m})−t_k の標準偏差 {sd:.4f} ms（与えた値 {target}）')
    # 模擬実験：長い記録から差の標準偏差を測る
    rng = np.random.default_rng(7)
    L = 1_000_000
    t = np.cumsum(1000.0 + spp * rng.standard_normal(L)) + sr * rng.standard_normal(L)
    d1, d4 = np.std(t[1:] - t[:-1]), np.std(t[4:] - t[:-4])
    ok(close(d1, 12.0, 6e-3) and close(d4, 15.0, 6e-3), f'(1) 模擬の長い記録（{L} 点）で差の標準偏差 {d1:.3f}, {d4:.3f} ms')
    # (2) 両端の差
    w1 = np.zeros(N + 1)
    w1[N], w1[0] = 1.0 / N, -1.0 / N
    u1 = math.sqrt(var_of(w1))
    ok(close(u1, approx(spec(it, 2, 'u_1')), 2e-3), f'(2) 共分散行列から u1={u1:.5f} ms，入力 {spec(it, 2, "u_1")}')
    naive = 12.0 / math.sqrt(N)
    ok(close(naive / u1, approx(spec(it, 2, '倍率')), 3e-3), f'(2) 12.0/√N ÷ u1 = {naive / u1:.4f}')
    # (3) 最小二乗：正規方程式から重みを数値で作る
    X = np.stack([np.ones(N + 1), k.astype(float)], axis=1)
    XtX = np.einsum('ki,kj->ij', X, X)
    W = np.einsum('ij,kj->ik', np.linalg.inv(XtX), X)   # (X^T X)^{-1} X^T
    w2 = W[1]
    ok(abs(w2.sum()) < 1e-12 and abs(np.einsum('i,i->', w2, k) - 1) < 1e-10, '(3) 傾きの重みは Σw=0，Σkw=1')
    u2 = math.sqrt(var_of(w2))
    ok(close(u2, approx(spec(it, 3, 'u_2')), 2e-3), f'(3) 共分散行列から u2={u2:.5f} ms，入力 {spec(it, 3, "u_2")}')
    ok(u1 < u2, f'(3) u1 < u2（両端の差の方がよい）')
    # 解説の和の公式を SymPy で
    j, NN = sp.symbols('j N', positive=True, integer=True)
    ssum = sp.simplify(sp.summation(j**2 * (NN + 1 - j)**2, (j, 1, NN)) - NN * (NN + 1) * (NN + 2) * (NN**2 + 2 * NN + 2) / 30)
    ok(ssum == 0, '(3) Σ j²(N+1−j)² = N(N+1)(N+2)(N²+2N+2)/30（SymPy）')
    # 模擬実験：推定量のばらつき
    R = 40000
    eta = spp * rng.standard_normal((R, N))
    tt = np.concatenate([np.zeros((R, 1)), np.cumsum(1000.0 + eta, axis=1)], axis=1) + sr * rng.standard_normal((R, N + 1))
    T1 = (tt[:, N] - tt[:, 0]) / N
    T2 = np.einsum('k,rk->r', w2, tt)
    s1, s2 = float(np.std(T1)), float(np.std(T2))
    ok(close(s1, u1, 0.015) and close(s2, u2, 0.015), f'(2)(3) 模擬実験 {R} 回で T1, T2 の標準偏差 {s1:.4f}, {s2:.4f} ms')


# ------------------------------------------------------------------ RQ-02-018
def dirac(it):
    print('-- RQ-02-018（クーロン場のディラック粒子の基底状態）')
    m = 1.0
    xi = 80 / 137.04
    xs, ms = sp.symbols('xi m', positive=True)
    E_in = float(to_expr(spec(it, 1, 'E'), {'xi': xs, 'm': ms}).subs({xs: xi, ms: m}))
    s_in = float(to_expr(spec(it, 1, 's'), {'xi': xs, 'm': ms}).subs({xs: xi, ms: m}))

    # 射撃法：動径方程式 f'+2f/r=(E−m−V)g，g'=−(E+m−V)f を x=ln r で外向きに積分（形を仮定しない）
    # 原点付近の始まりは，1/r の項だけ残した連立方程式の固有ベクトル（指数は数値の固有値）
    A = np.array([[0.0, -xi], [xi, -2.0]])        # r d/dr (g,f) = A (g,f)（r→0）
    ev, evec = np.linalg.eig(A)
    i0 = int(np.argmax(ev.real))
    s_num = float(ev[i0].real)
    ok(abs(s_num - s_in) < 1e-10, f'(1) 原点付近の指数（数値の固有値）{s_num:.10f}，入力 {s_in:.10f}')
    v0 = evec[:, i0].real
    v0 = v0 / v0[0]

    x0, x1, H = math.log(1e-6), math.log(25.0 / (m * xi)), 2e-3
    nsteps = int((x1 - x0) / H)

    def rhs(x, g, f, E):
        r = math.exp(x)
        V = -xi / r
        return -r * (E + m - V) * f, -2 * f + r * (E - m - V) * g

    def shoot(E, keep=False):
        g, f = math.exp(x0 * s_num), v0[1] * math.exp(x0 * s_num)
        x = x0
        out = []
        for _ in range(nsteps):
            if keep:
                out.append((x, g, f))
            k1 = rhs(x, g, f, E)
            k2 = rhs(x + H / 2, g + H / 2 * k1[0], f + H / 2 * k1[1], E)
            k3 = rhs(x + H / 2, g + H / 2 * k2[0], f + H / 2 * k2[1], E)
            k4 = rhs(x + H, g + H * k3[0], f + H * k3[1], E)
            g += H / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0])
            f += H / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])
            x += H
            if abs(g) > 1e30:
                break
        return (g, out) if keep else g

    lo, hi = 0.5 * m, 0.99 * m       # 範囲の中で g(遠方) の符号が変わるところ（節の無い解）
    glo, ghi = shoot(lo), shoot(hi)
    ok(glo * ghi < 0, f'(1) 射撃法：E=0.5m と 0.99m で遠方の g の符号が逆（{glo:.2e}, {ghi:.2e}）')
    for _ in range(45):
        mid = (lo + hi) / 2
        gm = shoot(mid)
        if gm * glo > 0:
            lo, glo = mid, gm
        else:
            hi = mid
    E_num = (lo + hi) / 2
    ok(close(E_num, E_in, 1e-7), f'(1) 射撃法の最低の固有値 E={E_num:.10f} m，入力 {E_in:.10f} m')
    # 節の数（g の符号の変化）が 0 であること，および 0 から E_num の間に固有値が無いこと
    _, path = shoot(E_num, keep=True)
    xs_ = np.array([p[0] for p in path])
    gs = np.array([p[1] for p in path])
    fs = np.array([p[2] for p in path])
    cut = xs_ < math.log(14.0 / (m * xi))           # 数値解の発散が始まる前で打ち切る
    ok(np.all(gs[cut] > 0), '(1) 固有関数 g は節をもたない（基底状態）')
    gl = [shoot(E) for E in np.linspace(0.02, 0.5, 13)]
    ok(all(v * gl[0] > 0 for v in gl), '(1) 0.02m〜0.5m に固有値は無い（遠方の g の符号が変わらない）')
    # 数値解の確率と ⟨V⟩（x=ln r の台形積分，r^2 dr = r^3 dx）
    r = np.exp(xs_[cut])
    wgt = r**3
    def trap(y):
        return float(np.sum((y[1:] + y[:-1]) / 2 * np.diff(xs_[cut])))
    up, low = trap(gs[cut]**2 * wgt), trap(fs[cut]**2 * wgt)
    P_num = low / (up + low)
    V_num = trap(-xi / r * (gs[cut]**2 + fs[cut]**2) * wgt) / (up + low)
    P_in = approx(spec(it, 2, 'P（Z=80）'))
    P_expr = float(to_expr(spec(it, 2, 'P'), {'xi': xs}).subs(xs, xi))
    ok(close(P_num, P_in, 2e-3) and close(P_num, P_expr, 1e-5), f'(2) 射撃法の数値解で下成分の確率 {P_num:.6f}，入力 {P_in} / 式 {P_expr:.6f}')
    V_in = approx(spec(it, 3, '⟨V⟩（Z=80）'))
    V_expr = float(to_expr(spec(it, 3, '⟨V⟩'), {'xi': xs, 'm': ms}).subs({xs: xi, ms: m}))
    ok(close(V_num * 511.0, V_in, 1e-3) and close(V_num, V_expr, 1e-5),
       f'(3) 数値解で ⟨V⟩={V_num * 511.0:.3f} keV，入力 {V_in} keV / 式 {V_expr * 511.0:.3f} keV')

    # 具体的な 4×4 行列で 3 次元の Hψ=Eψ を差分で確かめる．ψ は入力の E と s，原点付近の固有ベクトルの比 f/g，
    # 束縛状態の一般の減衰 λ=√(m²−E²) だけで組む（解説の c, λ の式は使わない）．χ=(1,0)
    I2 = np.eye(2)
    sig = [np.array([[0, 1], [1, 0]], complex), np.array([[0, -1j], [1j, 0]]), np.array([[1, 0], [0, -1]], complex)]
    Z2 = np.zeros((2, 2))
    beta = np.block([[I2, Z2], [Z2, -I2]]).astype(complex)
    alph = [np.block([[Z2, s_], [s_, Z2]]) for s_ in sig]
    acomm = max(np.abs(np.einsum('ij,jk->ik', a, b) + np.einsum('ij,jk->ik', b, a) - 2 * (ia == ib) * np.eye(4)).max()
                for ia, a in enumerate(alph) for ib, b in enumerate(alph))
    acb = max(np.abs(np.einsum('ij,jk->ik', a, beta) + np.einsum('ij,jk->ik', beta, a)).max() for a in alph)
    ok(acomm < 1e-14 and acb < 1e-14, '(1) 4×4 の α, β が反交換関係を満たす')
    lam_b = math.sqrt(m * m - E_in * E_in)
    ratio = float(v0[1])
    chi = np.array([1, 0], complex)

    def norm(p):
        return math.sqrt(float(np.einsum('i,i->', p, p)))

    def psi(p, sgn=1.0):
        rr = norm(p)
        g = rr**s_in * math.exp(-lam_b * rr)
        sr = sum(sig[i] * p[i] / rr for i in range(3))
        return np.concatenate([g * chi, 1j * sgn * ratio * g * np.einsum('ij,j->i', sr, chi)])

    def resid(sgn):
        rng = np.random.default_rng(3)
        worst, dh = 0.0, 1e-5
        for _ in range(8):
            p = rng.normal(size=3)
            p *= rng.uniform(0.3, 3.0) / (m * xi) / norm(p)
            ps = psi(p, sgn)
            Hp = (m * np.einsum('ij,j->i', beta, ps) - xi / norm(p) * ps).astype(complex)
            for i in range(3):
                e = np.zeros(3)
                e[i] = dh
                Hp += -1j * np.einsum('ij,j->i', alph[i], (psi(p + e, sgn) - psi(p - e, sgn)) / (2 * dh))
            worst = max(worst, float(np.abs(Hp - E_in * ps).max() / np.abs(ps).max()))
        return worst

    w_ok, w_bad = resid(1.0), resid(-1.0)
    ok(w_ok < 1e-6 and w_bad > 1e-2, f'(1) 3 次元の差分で |Hψ−Eψ|/|ψ| の最大 {w_ok:.1e}（8 点．下成分の符号を逆にすると {w_bad:.1e}）')


def main():
    items = load()
    convert(items)
    katex(items)
    validator()
    by = {it['id']: it for it in items}
    fret2d(by['BP-07-017'])
    timing(by['EX-01-017'])
    dirac(by['RQ-02-018'])
    print()
    if FAILS:
        print(f'✗ {len(FAILS)} 件が失敗')
        sys.exit(1)
    print('すべて通過')


if __name__ == '__main__':
    main()
