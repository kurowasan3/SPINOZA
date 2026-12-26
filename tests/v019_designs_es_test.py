#!/usr/bin/env python3
"""v0.19 の設計問題（電磁気 2・特殊相対論 1．new/v019-designs-es.json）の答えを，問題の前提から独立に計算し直して照合する。

    python3 tests/v019_designs_es_test.py

- 答えの式を写して比べるのではなく，境界値問題（SymPy）・鏡像法の厳密な力・3 次元の数値積分・
  粒子ごとの相対論的運動量の足し上げ・ローレンツ変換の行列による光子の反射などで結果を出し，答えと比べる。
- あわせて JSON の項目・ID（content/ と他の new/*.json に無いこと）・取り込みの変換（to_problem）・KaTeX の描画を確かめる。
- AI（Claude）が書いた検算で，人の確認の代わりにはならない。Python 3.9・SymPy・mpmath だけを使う（NumPy・SciPy なし）。
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import mpmath as mp
import sympy as sp

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'new' / 'v019-designs-es.json'
FAILS = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        FAILS.append(msg)


def close(a, b, rel=1e-6, absol=0.0):
    return abs(a - b) <= max(rel * max(abs(a), abs(b)), absol)


def gauss_legendre(n):
    """[-1,1] の Gauss-Legendre 節点と重み（ニュートン法）"""
    xs, ws = [], []
    for i in range(1, n + 1):
        x = math.cos(math.pi * (i - 0.25) / (n + 0.5))
        for _ in range(100):
            p0, p1 = 1.0, x
            for k in range(2, n + 1):
                p0, p1 = p1, ((2 * k - 1) * x * p1 - (k - 1) * p0) / k
            dp = n * (x * p1 - p0) / (x * x - 1)
            dx = p1 / dp
            x -= dx
            if abs(dx) < 1e-15:
                break
        xs.append(x)
        ws.append(2 / ((1 - x * x) * dp * dp))
    return xs, ws


def gl_interval(a, b, n):
    xs, ws = gauss_legendre(n)
    h = (b - a) / 2
    return [(a + b) / 2 + h * x for x in xs], [h * w for w in ws]


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


# ---------------------------------------------------------------- データの形・ID・変換
def records():
    return json.loads(SRC.read_text(encoding='utf-8'))


def check_format(items):
    ref = json.loads((ROOT / 'new' / 'v018-derivations.json').read_text(encoding='utf-8'))
    keys = set(ref[0].keys())
    ok(all(set(it.keys()) == keys for it in items), f'項目は v018 と同じ {sorted(keys)}')
    ids = [it['id'] for it in items]
    ok(len(set(ids)) == len(ids) == 3, f'ID は 3 つで重複なし {ids}')
    content_ids = set()
    for f in (ROOT / 'content' / 'problems').glob('*.json'):
        content_ids |= {p['id'] for p in json.loads(f.read_text(encoding='utf-8'))}
    ok(not (set(ids) & content_ids), 'ID は content/problems に無い')
    other = set()
    for f in (ROOT / 'new').glob('*.json'):
        if f.name == SRC.name:
            continue
        try:
            d = json.loads(f.read_text(encoding='utf-8'))
        except Exception:
            continue
        if isinstance(d, list):
            other |= {r['id'] for r in d if isinstance(r, dict) and r.get('id')}
    ok(not (set(ids) & other), 'ID は他の new/*.json に無い')
    sys.path.insert(0, str(ROOT / 'tools'))
    from xlsx_to_content import Taxonomy, to_problem  # noqa: E402
    tax = Taxonomy(ROOT / 'content' / 'taxonomy.json')
    types = set()
    for it in items:
        key = tax.key(it['subject'], it['field'])
        ok(key is not None, f'{it["id"]} 分野 {it["subject"]}／{it["field"]} は taxonomy にある（{key}）')
        prefix = next(f['idPrefix'] for f in tax.data['fields'] if f['key'] == key)
        ok(it['id'].startswith(prefix + '-'), f'{it["id"]} の接頭辞が分野 {prefix} と合う')
        tags = it['tags'].split(',')
        ok('AI作成' in tags and '人の確認前' in tags, f'{it["id"]} タグに AI作成・人の確認前')
        types |= {t for t in tags if t.startswith('設計型')}
        ok(it['level'] in (3, 4), f'{it["id"]} level={it["level"]}（院試以上）')
        rec = {'id': it['id'], 'tags': it.get('tags'), 'level': it['level'], 'minutes': it.get('minutes'), 'theme': it.get('theme'),
               'q': it['q'], 'answer': it['answer'], 'solution': it['solution'], 'idea': it.get('idea'), 'input': it.get('input'),
               'date': '2026-12-26', 'v1': None, 'v2': None, 'v3': None, 'verified': None,
               '_rights': {'origin': 'original', 'rights': 'own'}}
        p = to_problem(rec, key, [])
        ok(p['id'] == it['id'] and p['field'] == key and p['statement']['tex'] == it['q'], f'{it["id"]} は to_problem で問題の形に変換できる')
    ok(len(types) >= 2, f'設計の型が 2 種類以上 {sorted(types)}')


# ---------------------------------------------------------------- KaTeX
def math_segments(text):
    segs, i, n = [], 0, len(text)
    while i < n:
        if text.startswith('\\[', i):
            j = text.index('\\]', i + 2)
            segs.append((text[i + 2:j], True))
            i = j + 2
        elif text[i] == '$':
            j = text.index('$', i + 1)
            segs.append((text[i + 1:j], False))
            i = j + 1
        else:
            i += 1
    return segs


def check_katex(items):
    segs = []
    for it in items:
        for k in ('q', 'answer', 'solution', 'idea'):
            segs += [{'id': it['id'], 'k': k, 'tex': t, 'display': d} for t, d in math_segments(it[k])]
    js = r"""
const katex = require('./vendor/katex.min.js');
let s = ''; process.stdin.on('data', d => s += d); process.stdin.on('end', () => {
  const bad = [];
  for (const x of JSON.parse(s)) {
    try { katex.renderToString(x.tex, {throwOnError: true, strict: false, displayMode: x.display}); }
    catch (e) { bad.push(x.id + ' ' + x.k + ': ' + e.message.slice(0, 120)); }
  }
  console.log(JSON.stringify(bad));
});"""
    r = subprocess.run(['node', '-e', js], input=json.dumps(segs), capture_output=True, text=True, cwd=str(ROOT))
    bad = json.loads(r.stdout) if r.returncode == 0 and r.stdout.strip() else ['node が失敗: ' + r.stderr[-300:]]
    ok(not bad, f'KaTeX：{len(segs)} 個の数式がすべて描ける' + ('' if not bad else ' ' + '; '.join(bad[:5])))


# ---------------------------------------------------------------- EM-02-794（逆問題）
def em_dielectric():
    pid = 'EM-02-794'
    eps, r, a, d = sp.symbols('epsilon_r r a d', positive=True)
    A, B = sp.symbols('A B')
    # (i) 境界値問題を l ごとに SymPy で解く（φ_in = A r^l/d^{l+1}，φ_out = r^l/d^{l+1} + B a^{2l+1}/(d^{l+1} r^{l+1})）
    for l in (1, 2, 3):
        pin = A * r**l / d**(l + 1)
        pout = r**l / d**(l + 1) + B * a**(2 * l + 1) / (d**(l + 1) * r**(l + 1))
        sol = sp.solve([sp.Eq(pin.subs(r, a), pout.subs(r, a)),
                        sp.Eq(eps * sp.diff(pin, r).subs(r, a), sp.diff(pout, r).subs(r, a))], [A, B], dict=True)[0]
        cl = l * (eps - 1) / ((eps + 1) * l + 1)
        ok(sp.simplify(sol[B] + cl) == 0, f'{pid} 誘電体の応答 B_{l} = -l(ε-1)/((ε+1)l+1)（境界条件を解いて）')
        ok(sp.limit(-sol[B], eps, sp.oo) == 1, f'{pid} ε→∞ で導体の応答 1（l={l}）')
    c1 = (eps - 1) / (eps + 2)
    c2 = 2 * (eps - 1) / (2 * eps + 3)

    # (ii) 力の級数を，導体球の鏡像法の厳密な力と比べる（Q を持つ孤立導体：-qa/d を a²/d に，Q+qa/d を中心に）
    def series_force(q, Q, aa, dd, ee, L=60):   # 4πε0=1
        s = q * Q / dd**2
        for l in range(1, L + 1):
            c = 1.0 if ee is None else l * (ee - 1) / ((ee + 1) * l + 1)
            s -= q * q * (l + 1) * c * (aa / dd)**(2 * l + 1) / dd**2
        return s

    def image_force(q, Q, aa, dd):
        qi = -q * aa / dd
        return q * (Q - qi) / dd**2 + q * qi / (dd - aa * aa / dd)**2

    for dd in (1.5, 3.0, 8.0):
        ok(close(series_force(1.0, 0.7, 1.0, dd, None, L=400), image_force(1.0, 0.7, 1.0, dd), 1e-9),
           f'{pid} 導体の力の級数 = 鏡像法の厳密な力（d/a={dd}）')

    # (iii) 正解のモデル（ε=4，a=2 cm，Q=0.5 q0）から合成データを作り，最小二乗で λ, β1, β2 を取り出す
    q0, Qt, at, et = 1.0, 0.5, 2.0, 4.0
    ds = [10 + 1.5 * k for k in range(25)]
    Fp = [series_force(q0, Qt, at, x, et) for x in ds]
    Fm = [series_force(-q0, Qt, at, x, et) for x in ds]
    odd = [(p - m) / 2 for p, m in zip(Fp, Fm)]
    even = [(p + m) / 2 for p, m in zip(Fp, Fm)]
    lam = sum(o * x**2 for o, x in zip(odd, ds)) / len(ds)
    ok(close(lam, 0.5, 1e-12), f'{pid} q の奇数次から λ = Q/q0 = 0.5')
    basis = [lambda x: -1 / x**5, lambda x: -1 / x**7, lambda x: -1 / x**9]
    M = mp.matrix([[f(x) for f in basis] for x in ds])
    y = mp.matrix(even)
    coef = mp.lu_solve(M.T * M, M.T * y)
    b1, b2 = float(coef[0]), float(coef[1])
    ok(abs(b1 - 8.0) < 0.05 and abs(b2 - 52.4) < 0.5, f'{pid} 合成データの当てはめ β1={b1:.3f} cm³（8.0），β2={b2:.2f} cm⁵（52.4）')
    rel9 = 4 * (9 / 16) * at**7 / 10**9 / (8.0 / 10**5)
    ok(abs(4 * (9 / 16) * at**7 - 288) < 1e-9 and 0.003 < rel9 < 0.004, f'{pid} 次の項 288 cm⁷/d⁹ は d=10 cm で β1 項の {100*rel9:.2f}%')

    # (iv) 与えられたデータ（8.0，52.4）から逆に解く。f(ε)=Λ の根を対数格子の符号変化で数え，二分法で求める
    B1, B2 = 8.0, 52.4
    Lam = (B2 / 3) / (B1 / 2)**(5 / 3)
    f = sp.lambdify(eps, c2 / c1**sp.Rational(5, 3))
    grid = [1 + 10**(k / 50) for k in range(-300, 401)]
    vals = [f(e) - Lam for e in grid]
    roots = [i for i in range(len(grid) - 1) if vals[i] * vals[i + 1] < 0]
    ok(len(roots) == 1, f'{pid} f(ε_r)=Λ={Lam:.4f} の解は 1 つ（ε_r ∈ (1, 1e8] の走査）')
    lo, hi = grid[roots[0]], grid[roots[0] + 1]
    for _ in range(200):
        mid = (lo + hi) / 2
        if (f(lo) - Lam) * (f(mid) - Lam) <= 0:
            hi = mid
        else:
            lo = mid
    e_sol = (lo + hi) / 2
    a_sol = (B1 / 2 / float(c1.subs(eps, e_sol)))**(1 / 3)
    ok(round(e_sol, 1) == 4.0 and round(a_sol, 1) == 2.0, f'{pid} (1) ε_r={e_sol:.3f}≈4.0，a={a_sol:.3f} cm≈2.0')
    pred_cond = 3 * (B1 / 2)**(5 / 3)
    ok(abs(pred_cond - 30.24) < 0.01 and abs(pred_cond - B2) > 10, f'{pid} (1) 導体なら β2={pred_cond:.2f} cm⁵ で測定値と矛盾（導体ではない）')

    # (v) 不等式 f>1 と単調性（SymPy）
    u = sp.symbols('u', positive=True)
    diff = sp.expand(8 * (u + 3)**5 - u**2 * (2 * u + 5)**3)
    ok(diff == 60 * u**4 + 570 * u**3 + 2035 * u**2 + 3240 * u + 1944 and all(c > 0 for c in sp.Poly(diff, u).all_coeffs()),
       f'{pid} (2) 8(u+3)^5-u²(2u+5)³ = {diff}（係数がすべて正 → Λ>1）')
    fu = 2 * u**sp.Rational(-2, 3) * (u + 3)**sp.Rational(5, 3) / (2 * u + 5)
    ok(sp.simplify(fu - (c2 / c1**sp.Rational(5, 3)).subs(eps, u + 1)) == 0, f'{pid} f の u 表示')
    dl = sp.simplify(sp.diff(sp.log(fu), u) + 5 * (u + 2) / (u * (u + 3) * (2 * u + 5)))
    ok(dl == 0, f'{pid} d ln f/du = -5(u+2)/(u(u+3)(2u+5)) < 0（単調減少）')
    ok(sp.limit(fu, u, sp.oo) == 1 and sp.limit(fu, u, 0, '+') == sp.oo, f'{pid} f(∞)=1，f(1+)=∞')


# ---------------------------------------------------------------- EM-05-291（隠れた運動量）
def em_hidden_momentum():
    pid = 'EM-05-291'
    # 単位：1/(4πε0)=1，μ0/(4π)=1 → ε0=1/(4π)，μ0=4π，c=1．
    # (i) 場の運動量を 3 次元の数値積分で直接求める：双極子 m=ẑ を原点，電荷 q=1 を D=(1,0,0) に置く。
    #     期待値：答えの式 μ0 q/(4π) (R×m)/R³，R = 双極子 - 電荷 = (-1,0,0) → (0,1,0)。ε0∫E×B = ŷ。
    Dq = (1.0, 0.0, 0.0)
    m = (0.0, 0.0, 1.0)

    def E(p):
        v = (p[0] - Dq[0], p[1] - Dq[1], p[2] - Dq[2])
        s3 = dot(v, v)**1.5
        return (v[0] / s3, v[1] / s3, v[2] / s3)

    def Bdip(p):
        r2 = dot(p, p)
        r = math.sqrt(r2)
        mr = dot(m, p)
        return tuple((3 * mr * p[i] / r2 - m[i]) / r**3 for i in range(3))

    def w(r):   # 双極子の近くを受け持つ滑らかな重み（r<0.2 で 1，r>0.45 で 0）
        if r <= 0.2:
            return 1.0
        if r >= 0.45:
            return 0.0
        x = (r - 0.2) / 0.25
        g = lambda t: math.exp(-1 / t) if t > 0 else 0.0
        return g(1 - x) / (g(1 - x) + g(x))

    def sph_integral(center, rnodes, f, nth, nph):
        cts, wts = gauss_legendre(nth)
        tot = [0.0, 0.0, 0.0]
        for rr, wr in rnodes:
            for ct, wt in zip(cts, wts):
                st = math.sqrt(1 - ct * ct)
                for k in range(nph):
                    ph = 2 * math.pi * (k + 0.5) / nph
                    p = (center[0] + rr * st * math.cos(ph), center[1] + rr * st * math.sin(ph), center[2] + rr * ct)
                    v = f(p)
                    fac = wr * wt * (2 * math.pi / nph) * rr * rr
                    for i in range(3):
                        tot[i] += fac * v[i]
        return tot

    def f1(p):
        r = math.sqrt(dot(p, p))
        ww = w(r)
        if ww == 0:
            return (0.0, 0.0, 0.0)
        c = cross(E(p), Bdip(p))
        return tuple(ww * x for x in c)

    def f2(p):
        r = math.sqrt(dot(p, p))
        ww = 1 - w(r)
        if ww == 0:
            return (0.0, 0.0, 0.0)
        c = cross(E(p), Bdip(p))
        return tuple(ww * x for x in c)

    xs, ws = gl_interval(0.0, 0.45, 48)
    I1 = sph_integral((0, 0, 0), list(zip(xs, ws)), f1, 24, 24)
    rn = []
    for (lo, hi, n) in ((0.0, 0.5, 24), (0.5, 0.8, 24), (0.8, 1.2, 48), (1.2, 1.5, 24), (1.5, 4.0, 24)):
        xs, ws = gl_interval(lo, hi, n)
        rn += list(zip(xs, ws))
    ts, wt_ = gl_interval(0.0, 1.0, 32)      # s = 4/t で [4, ∞)
    rn += [(4 / t, 4 / t**2 * ww_) for t, ww_ in zip(ts, wt_)]
    I2 = sph_integral(Dq, rn, f2, 48, 64)
    E0 = E((0.0, 0.0, 0.0))
    contact = tuple(8 * math.pi / 3 * x for x in cross(E0, m))    # (2μ0/3) m δ³ の寄与（μ0/4π=1 で 8π/3）
    P = tuple((I1[i] + I2[i] + contact[i]) / (4 * math.pi) for i in range(3))   # ε0 = 1/(4π)
    Rv = (-1.0, 0.0, 0.0)
    expect = cross(Rv, m)   # μ0 q/(4π) (R×m)/R³ = (R×m)
    ok(abs(P[1] - expect[1]) < 0.01 and abs(P[0]) < 0.01 and abs(P[2]) < 0.01,
       f'{pid} (1) ε0∫E×B dV の 3 次元数値積分 = ({P[0]:.4f}, {P[1]:.4f}, {P[2]:.4f})，答えの式 (0, 1, 0)')
    Eat = E((0.0, 0.0, 0.0))
    ok(all(abs(x - y) < 1e-12 for x, y in zip(cross(Eat, m), expect)), f'{pid} (1) (1/c²)E×m（E はループの位置の電場）と同じ')

    # (ii) 粒子ごとの相対論的運動量を足し上げる（有限の円形ループ，任意の向き・位置，q の厳密なクーロン電位）
    def loop(center, n_hat, radius, N):
        n_hat = tuple(x / math.sqrt(dot(n_hat, n_hat)) for x in n_hat)
        t = (1.0, 0.0, 0.0) if abs(n_hat[0]) < 0.9 else (0.0, 1.0, 0.0)
        e1 = cross(n_hat, t)
        e1 = tuple(x / math.sqrt(dot(e1, e1)) for x in e1)
        e2 = cross(n_hat, e1)
        pts = []
        for k in range(N):
            th = 2 * math.pi * k / N
            pts.append(tuple(center[i] + radius * (math.cos(th) * e1[i] + math.sin(th) * e2[i]) for i in range(3)))
        return pts, n_hat

    def mech_momentum(pts, I, e, mu, Wtot, qc, relativistic=True):
        N = len(pts)
        P = [0.0, 0.0, 0.0]
        for k in range(N):
            a_, b_ = pts[k], pts[(k + 1) % N]
            mid = tuple((a_[i] + b_[i]) / 2 for i in range(3))
            dl = tuple(b_[i] - a_[i] for i in range(3))
            L = math.sqrt(dot(dl, dl))
            phi = qc / math.sqrt(dot(mid, mid))
            gam = (Wtot - e * phi) / mu                    # γμc² + eφ = W
            v = math.sqrt(1 - 1 / gam**2)
            if not relativistic:
                gam = 1.0
            n_lin = I / (e * v)                            # e n v = I
            p_each = gam * mu * v                          # 1 粒子の運動量
            for i in range(3):
                P[i] += n_lin * L * p_each * dl[i] / L
        return P

    def A_at_origin(pts, I):   # クーロンゲージの A(0) = (μ0 I/4π)∮dl/|r|
        N = len(pts)
        A = [0.0, 0.0, 0.0]
        for k in range(N):
            a_, b_ = pts[k], pts[(k + 1) % N]
            mid = tuple((a_[i] + b_[i]) / 2 for i in range(3))
            for i in range(3):
                A[i] += I * (b_[i] - a_[i]) / math.sqrt(dot(mid, mid))
        return A

    qc = 1.0
    for (center, nh, rad, e, mu, Wt) in (((0.3, -1.2, 0.8), (0.2, 0.5, 1.0), 0.9, 0.3, 1.0, 5.0),
                                         ((2.0, 0.5, -0.4), (1.0, -1.0, 0.3), 1.5, -0.7, 0.05, 3.0),
                                         ((0.0, 1.0, 0.0), (0.0, 0.0, 1.0), 0.5, 2.0, 1e3, 1.2e3)):
        pts, nhat = loop(center, nh, rad, 4000)
        Pm = mech_momentum(pts, 1.0, e, mu, Wt, qc)
        Pf = tuple(qc * x for x in A_at_origin(pts, 1.0))
        ok(all(abs(Pm[i] + Pf[i]) < 1e-9 * (1 + abs(Pf[i])) for i in range(3)),
           f'{pid} (3) 有限ループ（半径 {rad}，e={e}，μ={mu}）：P_mech = -qA(0)，|P|={math.sqrt(dot(Pf, Pf)):.4f}')
        Pn = mech_momentum(pts, 1.0, e, mu, Wt, qc, relativistic=False)
        ok(max(abs(x) for x in Pn) < 1e-9, f'{pid} (2) 非相対論的に数えると物質の運動量は 0（半径 {rad}）')

    # 小さいループの極限：(1/c²) m×E と答えの式 μ0 q/(4π) (m×R)/R³ に近づく
    center = (0.4, -1.1, 0.7)
    pts, nhat = loop(center, (0.3, 0.8, -0.5), 0.01, 400)
    S = math.pi * 0.01**2
    mvec = tuple(S * x for x in nhat)
    Pm = mech_momentum(pts, 1.0, 0.5, 1.0, 4.0, qc)
    Rv = center   # 電荷（原点）からループへ
    R3 = dot(Rv, Rv)**1.5
    expect = tuple(qc * x / R3 for x in cross(mvec, Rv))   # μ0 q/(4π)=q
    ok(all(abs(Pm[i] - expect[i]) < 1e-3 * math.sqrt(dot(expect, expect)) for i in range(3)),
       f'{pid} (2) 小さいループ：P_mech = μ0 q/(4π) (m×R)/R³（相対誤差 1e-3 以内）')
    # 長方形の例：下の辺と上の辺の γ の差だけで P_x = -I l w E/c²
    Iv, l_, w_, Ef, e, mu = 1.0, 0.7, 0.4, 2.0, 1.0, 1.0
    g0 = 3.0
    gw = g0 + e * Ef * w_ / mu
    ok(close(Iv * mu * l_ / e * (g0 - gw), -Iv * l_ * w_ * Ef), f'{pid} 長方形の例 P_x = -IlwE/c²（= m×E/c² の x 成分）')
    # 数値の例：q=1 μC，R=1 cm，m=1 A m²
    val = 1e-7 * 1e-6 * 1 / 1e-4
    ok(close(val, 1e-9), f'{pid} 数値例 |P| = {val:.1e} kg m/s')


# ---------------------------------------------------------------- SR-01-239（反射光の振動数から世界線）
def boost(beta):
    g = 1 / math.sqrt(1 - beta * beta)
    return [[g, -g * beta], [-g * beta, g]]


def matvec(M, v):
    return [M[0][0] * v[0] + M[0][1] * v[1], M[1][0] * v[0] + M[1][1] * v[1]]


def sr_mirror():
    pid = 'SR-01-239'
    tau0 = 1.0   # 単位：年・光年（c=1）

    def make(C):
        x = lambda t: -C / 2 + math.sqrt((t - C / 2)**2 + tau0**2)
        v = lambda t: (t - C / 2) / math.sqrt((t - C / 2)**2 + tau0**2)
        return x, v

    def reflect_event(x, te, tmax=1e6):
        """光線 x = t - te と世界線の交点（二分法）。無ければ None"""
        h = lambda t: x(t) - (t - te)
        lo, hi = te, te + 1.0
        if h(lo) <= 0:
            return None
        while h(hi) > 0:
            hi = te + 2 * (hi - te)
            if hi - te > tmax:
                return None
        for _ in range(200):
            mid = (lo + hi) / 2
            if h(mid) > 0:
                lo = mid
            else:
                hi = mid
        return (lo + hi) / 2

    def echo(C, te):
        x, v = make(C)
        t = reflect_event(x, te)
        if t is None:
            return None
        tr = t + x(t)
        # 光子の 4 元運動量 (ν, ν) を鏡の瞬間静止系へ（行列のブースト），反射で空間成分を反転，戻す
        b = v(t)
        k_in = [1.0, 1.0]
        k_rest = matvec(boost(b), k_in)
        k_ref = [k_rest[0], -k_rest[1]]
        k_out = matvec(boost(-b), k_ref)
        return tr, k_out[0], t, b, -k_out[1] / k_out[0]

    C = 0.5 * tau0
    worst, n = 0.0, 0
    for te in [-50, -5, -2, -1, -0.5, -0.1, 0.0, 0.2, 0.4, 0.45, 0.49]:
        r = echo(C, te)
        if r is None:
            continue
        tr, ratio, t, b, dirn = r
        worst = max(worst, abs(ratio - (tau0 / tr)**2) / ratio)
        n += 1
        ok(close(dirn, 1.0, 1e-12) or abs(dirn - 1) < 1e-12, f'{pid} 反射光は -x 向きに戻る（t_e={te}）') if te == 0.0 else None
    ok(n == 11 and worst < 1e-8, f'{pid} (1) 答えの世界線で，ローレンツ変換による反射の振動数比 = (τ0/t_r)²（{n} 点，最大相対誤差 {worst:.1e}）')
    tr0 = echo(C, 0.0)[0]
    ok(close(tr0, 2 * tau0, 1e-10), f'{pid} (1) 目印パルス t_e=0 → t_r={tr0:.6f}（2τ0）')
    trs = [echo(C, te)[0] for te in (-1e4, -1e2, -1)]
    ok(all(t > 0 for t in trs) and trs[0] < 1e-3, f'{pid} 反射光は t_r>0 にだけ届き，t_e→-∞ で t_r→0+（{trs[0]:.1e}）')
    ok(echo(C, 0.5 * tau0 + 1e-6) is None and echo(C, 0.6) is None and echo(C, 0.5 * tau0 - 1e-3) is not None,
       f'{pid} (3) t_e ≥ τ0/2 の光は戻らず，その直前の光は戻る')
    x, v = make(C)
    # 固有加速度 γ³ d²x/dt²（数値微分）が c/τ0 で一定
    accs = []
    for t in (-3.0, -0.5, 0.25, 1.0, 4.0):
        hh = 1e-4
        a2 = (x(t + hh) - 2 * x(t) + x(t - hh)) / hh**2
        gam = 1 / math.sqrt(1 - v(t)**2)
        accs.append(gam**3 * a2)
    ok(all(abs(a_ - 1 / tau0) < 1e-5 for a_ in accs), f'{pid} (2) 固有加速度 γ³ẍ = {[round(a_, 6) for a_ in accs]} = c/τ0')
    g_si = 299792458.0 / (365.25 * 86400)
    ok(round(g_si, 1) == 9.5, f'{pid} (2) g = c/(1 年) = {g_si:.3f} m/s²')
    # 最接近（黄金分割）
    lo, hi = -2.0, 2.0
    for _ in range(200):
        m1, m2 = lo + (hi - lo) * 0.382, lo + (hi - lo) * 0.618
        if x(m1) < x(m2):
            hi = m2
        else:
            lo = m1
    tmin = (lo + hi) / 2
    ok(abs(tmin - tau0 / 4) < 1e-6 and close(x(tmin), 0.75 * tau0, 1e-9), f'{pid} (2) 最接近 t={tmin:.6f}（τ0/4），x={x(tmin):.6f}（3cτ0/4）')
    # 目印が無い場合：別の C でも振動数のデータは同じ，目印の時刻と最接近は違う
    for C2 in (-1.0, 0.0, 1.5):
        worst = 0.0
        for te in (-20, -3, C2 - 1.0, C2 - 0.5, C2 - 0.01):
            r = echo(C2, te)
            worst = max(worst, abs(r[1] - (tau0 / r[0])**2) / r[1])
        x2, _ = make(C2)
        ok(worst < 1e-8 and abs(x2(C2 / 2) - (tau0 - C2 / 2)) < 1e-12,
           f'{pid} (3) C={C2}：同じ振動数のデータ（誤差 {worst:.1e}），最接近は t=C/2・距離 c(τ0-C/2)={tau0 - C2 / 2}')
    # 族どうしは -x 向きの光線の方向への平行移動 (t,x)→(t+Δ/2, x-cΔ/2) で移り合い，t_r=t+x/c は不変
    xa, _ = make(0.5)
    for C2 in (-1.0, 0.0, 1.5):
        dlt = C2 - 0.5
        xb, _ = make(C2)
        errs = [abs(xb(t + dlt / 2) - (xa(t) - dlt / 2)) for t in (-5.0, -0.3, 0.25, 2.0, 7.0)]
        ok(max(errs) < 1e-12, f'{pid} (3) C=0.5 の世界線を光的に Δ={dlt} ずらすと C={C2} の世界線（t_r 不変）')
    # 素朴な読み：往復ドップラーの β は反射の瞬間の速さとしては正しい
    for te in (-2.0, 0.0, 0.3):
        tr, ratio, t, b, _ = echo(C, te)
        ok(close(b, (tr**2 - tau0**2) / (tr**2 + tau0**2), 1e-9), f'{pid} 反射の事象（t={t:.3f}）の速さ = (t_r²-τ0²)/(t_r²+τ0²)，t≠t_r')


def main():
    items = records()
    check_format(items)
    check_katex(items)
    em_dielectric()
    em_hidden_momentum()
    sr_mirror()
    print()
    if FAILS:
        print(f'✗ {len(FAILS)} 件の失敗')
        sys.exit(1)
    print('✓ すべて OK')


if __name__ == '__main__':
    main()
