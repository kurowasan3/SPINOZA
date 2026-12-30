#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v0.19「誘導を外した版」3 問（new/v019-unguided.json）を検算する。

答えの式を写して比べるのではなく，問題の前提から別の方法で数値を出し直し，JSON の「入力用の答え」と照合する。
  EM-02-795：同軸の接地導体の間の電荷による誘導電荷を，有限体積法の差分（共役勾配法）で解いた電位から求める
  PM-07-067：エネルギー汎関数を直接離散化し，勾配流で最小化した値・乱数の試行関数・2 キンクの列で下限を確かめる
  SR-04-089：ローレンツ力の運動方程式を RK4 で積分し，γ の最大・平均の速度・ドリフト系での軌道の幅を測る
あわせて，形式（キー・ID・tid・分類），取り込みと同じ変換（xlsx_to_content.to_problem），KaTeX での表示を確かめる。
AI（Claude）が書いた検算で，人の確認の代わりにはならない。content/ は読むだけで変えない。
"""
import json
import math
import random
import re
import subprocess
import sys
from pathlib import Path

import sympy as sp

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'new' / 'v019-unguided.json'
REF = ROOT / 'new' / 'v018-derivations.json'
FAILS = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        FAILS.append(msg)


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
    content_ids = set()
    for f in (ROOT / 'content' / 'problems').glob('*.json'):
        content_ids |= {p['id'] for p in json.loads(f.read_text(encoding='utf-8'))}
    new_ids, new_tids = set(), set()
    for f in (ROOT / 'new').glob('*.json'):
        if f.name == SRC.name:
            continue
        try:
            d = json.loads(f.read_text(encoding='utf-8'))
        except ValueError:
            continue
        if isinstance(d, list):
            new_ids |= {x.get('id') for x in d if isinstance(x, dict)}
            new_tids |= {x.get('tid') for x in d if isinstance(x, dict)}
    tax = json.loads((ROOT / 'content' / 'taxonomy.json').read_text(encoding='utf-8'))
    originals = {'EM-02-795': 'EM-02-015', 'PM-07-067': 'PM-07-014', 'SR-04-089': 'SR-04-014'}
    for it in items:
        pid = it['id']
        ok(pid not in content_ids, f'{pid}: content/problems で未使用')
        ok(pid not in new_ids, f'{pid}: 他の new/*.json で未使用')
        ok(it['tid'] not in new_tids, f'{pid}: tid {it["tid"]} は他の new/*.json で未使用（tid→ID の対応を壊さない）')
        fld = [f for f in tax['fields'] if f['subject'] == it['subject'] and f['name'] == it['field']]
        ok(len(fld) == 1, f'{pid}: 科目・分野が taxonomy にある（{it["subject"]}／{it["field"]}）')
        if fld:
            pre = fld[0]['idPrefix']
            ok(re.fullmatch(re.escape(pre) + r'-\d{3}', pid) is not None, f'{pid}: ID の頭が分野の idPrefix {pre}')
            ok(originals[pid].startswith(pre + '-'), f'{pid}: 元の問題 {originals[pid]} と同じ分野')
            # 取り込むときにぶつからないこと：content/ の最大番号より大きい（new/ のほかのファイルとの重複は上で確かめる）。
            # new/ の後の回の問題まで比べると，後の回が次の番号を使うたびにこの確かめが壊れる
            nums = [int(i.split('-')[2]) for i in content_ids if i and re.fullmatch(re.escape(pre) + r'-\d+', i)]
            ok(int(pid.split('-')[2]) > max(nums), f'{pid}: content/ の最大番号 {max(nums)} より大きい')
        tags = it['tags'].split(',')
        ok({'AI作成', '人の確認前', '誘導を外した版'} <= set(tags), f'{pid}: タグに AI作成・人の確認前・誘導を外した版')
        ok(it['level'] in (3, 4), f'{pid}: level は 3 か 4')
        ok(all(re.match(r'\(\d\) ', ln) for ln in it['input'].splitlines()), f'{pid}: input が (n) で始まる行')
        for sec in ('【方針】', '【前提】', '【導出】', '【結果と確認】', '【解釈】'):
            ok(sec in it['solution'], f'{pid}: 解説に {sec}')
    return items


def convert(items):
    sys.path.insert(0, str(ROOT / 'tools'))
    from xlsx_to_content import Taxonomy, to_problem  # noqa: E402
    tax = Taxonomy(ROOT / 'content' / 'taxonomy.json')
    for it in items:   # tests/v018_physics_test.py problem() と同じ組み立て
        rec = {'id': it['id'], 'tags': it.get('tags'), 'level': it['level'], 'minutes': it.get('minutes'), 'theme': it.get('theme'),
               'q': it['q'], 'answer': it['answer'], 'solution': it['solution'], 'idea': it.get('idea'), 'input': it.get('input'),
               'date': '2026-12-26', 'v1': None, 'v2': None, 'v3': None, 'verified': None,
               '_rights': {'origin': 'original', 'rights': 'own'}}
        try:
            p = to_problem(rec, tax.key(it['subject'], it['field']), [])
            good = p['id'] == it['id'] and p['grading']['format'] == 'lemma-input/1' and p['statement']['tex']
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
    # node -e では最初のスクリプト引数が process.argv[1]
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
    for it in items:   # $ の数が偶数（数式の閉じ忘れが無い）
        for k in ('q', 'answer', 'solution', 'idea'):
            n = len(re.findall(r'(?<!\\)\$', re.sub(r'\\\[.+?\\\]', '', it[k], flags=re.S)))
            ok(n % 2 == 0, f'{it["id"]} {k}: $ の数が偶数')


def spec(it, n, name=None):
    """input の (n) 行から式の文字列を取り出す（name があれば「name：」の項）"""
    line = [ln for ln in it['input'].splitlines() if ln.startswith(f'({n}) ')][0][4:]
    parts = [p.strip() for p in line.split(';')]
    if name is None:
        return parts[0].split('：', 1)[1]
    return [p.split('：', 1)[1] for p in parts if re.sub(r'\s*\[[^\]]*\]', '', p.split('：', 1)[0]).strip() == name][0]


def to_fn(s, names):
    """入力用の答え（暗黙の積・^・ln）を数値の関数に。names は引数にする変数名の列"""
    from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication
    s = s.replace('^', '**').replace('ln(', 'log(').replace('lambda', 'lam')
    loc = {n: sp.Symbol(n, positive=True) for n in set(re.findall(r'[A-Za-z_]\w*', s)) if n not in ('sin', 'cos', 'log', 'sqrt', 'exp')}
    e = parse_expr(s, local_dict=loc, transformations=standard_transformations + (implicit_multiplication,))
    free = {str(x) for x in e.free_symbols}
    ok(free <= set(names), f'  入力用の答え「{s}」の文字 {sorted(free)} は問題文の記号 {names} の中')
    return sp.lambdify([sp.Symbol(n, positive=True) for n in names], e, 'math')


# ------------------------------------------------------------------ EM-02-795
def coax_fd(a, b, r, h=0.05, Z=6.0):
    """接地した同軸円筒 a<ρ<b の間，ρ=r, z=0 に全電荷 1 の輪（ε0=1）。有限体積法の離散ポアソン方程式を
    z≥0 の半分（z=0 は鏡映対称の面）で SOR 法で解き，内外の導体の全電荷を返す。点電荷の全誘導電荷は，
    軸のまわりに回しても変わらず重ね合わせが成り立つので，同じ半径の輪の電荷のものに等しい。
    z=Z も接地（電位は指数関数的に減るので影響は無視できる）。numpy を使わない純 Python"""
    N = int(round((b - a) / h))
    M = int(round(Z / h))
    rho = [a + h * i for i in range(N + 1)]
    ir = int(round((r - a) / h))
    assert abs(rho[ir] - r) < 1e-9
    cr = 2 * math.pi                      # Δρ=Δz=h なので（面積/距離）= 2πρ
    phi = [[0.0] * (M + 1) for _ in range(N + 1)]   # phi[i][j]，i=0,N と j=M は 0
    coef = []
    for i in range(1, N):
        cm, cp, cz = cr * (rho[i] - h / 2), cr * (rho[i] + h / 2), cr * rho[i]
        coef.append((cm, cp, cz))
    om = 2 / (1 + math.sin(math.pi * h / max(b - a, 2 * Z)))
    for sweep in range(20000):
        dmax = 0.0
        for i in range(1, N):
            cm, cp, cz = coef[i - 1]
            pm, p0, pp = phi[i - 1], phi[i], phi[i + 1]
            for j in range(0, M):
                if j == 0:     # 半分の高さのセル：径方向の係数は 1/2，z 方向は上の面だけ，電荷は 1/2
                    num = 0.5 * (cm * pm[0] + cp * pp[0]) + cz * p0[1] + (0.5 if i == ir else 0.0)
                    den = 0.5 * (cm + cp) + cz
                else:
                    num = cm * pm[j] + cp * pp[j] + cz * (p0[j + 1] + p0[j - 1])
                    den = cm + cp + 2 * cz
                new = p0[j] + om * (num / den - p0[j])
                dmax = max(dmax, abs(new - p0[j]))
                p0[j] = new
        if dmax < 1e-11:
            break
    w = [0.5] + [1.0] * (M - 1)
    Qa = -2 * sum(w[j] * cr * (a + h / 2) * phi[1][j] for j in range(M))
    Qb = -2 * sum(w[j] * cr * (b - h / 2) * phi[N - 1][j] for j in range(M))
    return Qa, Qb


def coax(it):
    Qa_f = to_fn(spec(it, 1, 'Q_a'), ['q', 'a', 'b', 'r'])
    Qb_f = to_fn(spec(it, 1, 'Q_b'), ['q', 'a', 'b', 'r'])
    I_f = to_fn(spec(it, 2, 'I'), ['q', 'u', 'a', 'b', 'r'])
    a, b = 1.0, 3.0
    res = {}
    for r in (1.5, 1.7, 1.9, 2.5):
        Qa, Qb = coax_fd(a, b, r)
        res[r] = Qa
        ok(abs(Qa - Qa_f(1, a, b, r)) < 2e-3 and abs(Qb - Qb_f(1, a, b, r)) < 2e-3,
           f'EM-02-795 (1) r={r}：差分の Q_a={Qa:.5f}, Q_b={Qb:.5f}（答え {Qa_f(1, a, b, r):.5f}, {Qb_f(1, a, b, r):.5f}）')
        ok(abs(Qa + Qb + 1) < 2e-3, f'EM-02-795 (1) r={r}：Q_a+Q_b={Qa + Qb:.5f}（-q）')
    # (2)：準静的な電流 = dQ_a/dt = (dQ_a/dr) u を差分の Q_a の中心差分で
    u = 0.7
    Inum = (res[1.9] - res[1.7]) / 0.2 * u
    ok(abs(Inum - I_f(1, u, a, b, 1.8)) < 5e-3 * abs(Inum), f'EM-02-795 (2) r=1.8：差分から I={Inum:.5f}（答え {I_f(1, u, a, b, 1.8):.5f}）')
    ok(I_f(1, u, a, b, 1.8) > 0, 'EM-02-795 (2) q>0 が外へ動くとき内側へ正の電流（Q_a が -q から 0 へ増える）')
    # 狭いすき間の極限で平行平板の比例配分に近づく
    a2, b2 = 100.0, 101.0
    ok(abs(Qa_f(1, a2, b2, 100.3) + 0.7) < 2e-3, 'EM-02-795 b-a≪a で平行平板の結果 -q(d-x)/d に近づく')


# ------------------------------------------------------------------ PM-07-067
def energy(phi, dx, V):
    E = 0.0
    for p0, p1 in zip(phi, phi[1:]):
        d = (p1 - p0) / dx
        E += 0.5 * d * d + V(0.5 * (p0 + p1))
    return E * dx


def grid(lo, hi, dx):
    return [lo + dx * i for i in range(int(round((hi - lo) / dx)) + 1)]


def bogomolny(it):
    lam_, v_ = 2.0, 1.0
    E1 = to_fn(spec(it, 1, 'E_1'), ['lam', 'v'])
    E2 = to_fn(spec(it, 3, 'E_2'), ['lam', 'v'])
    V4 = lambda p: lam_ / 4 * (p * p - v_ * v_)**2          # noqa: E731
    dV4 = lambda p: lam_ * p * (p * p - v_ * v_)            # noqa: E731
    # 勾配流 ∂φ/∂t = φ'' - V'(φ) で，非対称で単調でない初期値から最小化（端は ±v に固定）
    dx = 0.1
    x = grid(-10, 10, dx)
    phi = [max(-1.0, min(1.0, xx / 4 + 0.6)) + 0.5 * math.sin(xx) * math.exp(-xx * xx / 20) for xx in x]
    phi[0], phi[-1] = -v_, v_
    dt = 0.4 * dx * dx
    Es = []
    n_steps = int(40 / dt)
    for n in range(n_steps):
        lap = [(phi[k + 1] - 2 * phi[k] + phi[k - 1]) / (dx * dx) - dV4(phi[k]) for k in range(1, len(phi) - 1)]
        for k in range(1, len(phi) - 1):
            phi[k] += dt * lap[k - 1]
        if n % 500 == 0:   # 勾配流が下げるのは格子点で V を評価した離散エネルギー（こちらで単調性を見る）
            Es.append(sum(0.5 * ((p1 - p0) / dx)**2 for p0, p1 in zip(phi, phi[1:])) * dx + sum(V4(p) for p in phi[1:-1]) * dx)
    Emin = energy(phi, dx, V4)
    ok(all(e2 <= e1 + 1e-12 for e1, e2 in zip(Es, Es[1:])), f'PM-07-067 (1) 勾配流で（離散化した）エネルギーが単調に減る（{len(Es)} 点）')
    ok(abs(Emin - E1(lam_, v_)) < 3e-3, f'PM-07-067 (1) 勾配流の最小 {Emin:.5f} と答え E_1={E1(lam_, v_):.5f}（λ=2, v=1，格子 0.1）')
    k0 = max(k for k in range(len(phi)) if phi[k] <= 0)
    x0 = x[k0] - phi[k0] * dx / (phi[k0 + 1] - phi[k0])
    dev = max(abs(p - v_ * math.tanh(math.sqrt(lam_ / 2) * v_ * (xx - x0))) for p, xx in zip(phi, x))
    ok(dev < 1e-2, f'PM-07-067 (1) 最小化した形は tanh（中心 x0={x0:.3f}，最大のずれ {dev:.1e}）')
    # (2)：乱数の試行関数（単調でないもの・境界に戻る振動を含む）で E ≥ E_1，(3) の V でも E ≥ E_2
    lam6 = 1.0
    V6 = lambda p: lam6 / 2 * p * p * (p * p - 1)**2         # noqa: E731
    rng = random.Random(1)
    x = grid(-20, 20, 0.02)
    worst4, worst6 = 1e9, 1e9
    for _ in range(150):
        w, sh, sc = rng.uniform(0.2, 3), rng.uniform(-1, 1), rng.uniform(1, 6)
        modes = [(rng.uniform(-1.5, 1.5), rng.uniform(0.2, 4), rng.uniform(0, 6)) for _ in range(3)]
        phi = [math.tanh(xx / w + sh) + sum(A * math.sin(kk * xx + ph) for A, kk, ph in modes) * math.exp(-(xx / sc)**2) for xx in x]
        worst4 = min(worst4, energy(phi, 0.02, V4) - E1(lam_, v_))
        worst6 = min(worst6, energy(phi, 0.02, V6) - E2(lam6, 1.0))
    ok(worst4 > 0 and worst6 > 0, f'PM-07-067 (2)(3) 乱数の試行関数 150 個で E-E_1 の最小 {worst4:.4f}，E-E_2 の最小 {worst6:.4f}（どちらも正）')
    # (3)：2 つのキンクを遠ざけた列 φ_L のエネルギーが E_2 に上から近づく（エネルギーは数値積分）
    k = math.sqrt(lam6)
    php = lambda s: 1 / math.sqrt(1 + math.exp(-2 * k * s)) if s > -300 else 0.0   # noqa: E731
    xs = sp.Symbol('x', real=True)
    ph = 1 / sp.sqrt(1 + sp.exp(-2 * k * xs))
    ok(sp.simplify(sp.diff(ph, xs) - sp.sqrt(lam6) * ph * (1 - ph**2)) == 0, 'PM-07-067 (3) φ_+ は φ\'=√(2V) を満たす（0→v のキンク）')
    x = grid(-40, 40, 0.002)
    prev = None
    vals = []
    for Ls in (2.0, 4.0, 8.0):
        e = php(-Ls + 1.0)
        phi = [-php(-(xx + Ls)) if xx <= -1 else (php(xx - Ls) if xx >= 1 else -e + (xx + 1) * e) for xx in x]
        E = energy(phi, 0.002, V6)
        vals.append(E)
        ok(E > E2(lam6, 1.0) and (prev is None or E < prev), f'PM-07-067 (3) L={Ls}：E[φ_L]={E:.7f} > E_2 で，L とともに減る')
        prev = E
    ok(vals[-1] - E2(lam6, 1.0) < 1e-4, f'PM-07-067 (3) L=8 で E[φ_L]-E_2={vals[-1] - E2(lam6, 1.0):.2e}（下限に近づく）')
    ok(abs(float(sp.integrate(sp.sqrt(lam6) * xs * (1 - xs**2), (xs, 0, 1))) * 2 - E2(lam6, 1.0)) < 1e-12, 'PM-07-067 (3) 2 キンクのエネルギーの和 = E_2')
    # (4)：φ'=√(2V) を φ=-0.5 から解くと 0 に近づくだけで越えない（φ=0 を通る解は φ≡0 だけ）
    F = lambda p: math.sqrt(2 * V6(p))                      # noqa: E731
    p_, h = -0.5, 1e-3
    for _ in range(int(20 / h)):
        k1 = F(p_); k2 = F(p_ + h / 2 * k1); k3 = F(p_ + h / 2 * k2); k4 = F(p_ + h * k3)  # noqa: E702
        p_ += h / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
    ok(-1e-6 < p_ < 0, f'PM-07-067 (4) BPS 方程式の解は x=20 で φ={p_:.3e}（0 の手前に近づくだけで越えない）')
    ok('存在する' in it['answer'] and '存在しない' in it['answer'], 'PM-07-067 (4) 答えは (1) で存在する・(3) で存在しない')
    # 査読の指摘：(1)(3) を同じ「下限（inf）」で問い，(4) の答えを言葉の書き分けで渡さない。theme も実現の有無に触れない
    items_q = re.findall(r'\\item (.+)', it['q'])
    ok('下限' in items_q[0] and '下限' in items_q[2] and '最小値' not in it['q'], 'PM-07-067 (1)(3) はともに「下限」で問い，問題文に「最小値」が無い')
    ok('実現' not in it['theme'] and '最小' not in it['tags'], 'PM-07-067 theme・tags が (4) の答えを示唆しない')


# ------------------------------------------------------------------ SR-04-089
def laser_run(a0, periods=4, dt=2e-3):
    """m=c=ω=k=1，qE0=a0。粒子は t=0 に原点で静止，波の先端が到達"""
    def f(s):
        x, y, px, py = s
        g = math.sqrt(1 + px * px + py * py)
        vx, vy = px / g, py / g
        c_ = a0 * math.cos(0.0 + (s_t[0] - x))
        return [vx, vy, vy * c_, c_ * (1 - vx)]
    s = [0.0, 0.0, 0.0, 0.0]
    s_t = [0.0]
    out = [(0.0, 0.0, 0.0, 1.0, 0.0)]
    while True:
        t0 = s_t[0]
        k1 = f(s)
        s_t[0] = t0 + dt / 2
        k2 = f([a + dt / 2 * b for a, b in zip(s, k1)])
        k3 = f([a + dt / 2 * b for a, b in zip(s, k2)])
        s_t[0] = t0 + dt
        k4 = f([a + dt * b for a, b in zip(s, k3)])
        s = [a + dt / 6 * (b + 2 * c + 2 * d + e) for a, b, c, d, e in zip(s, k1, k2, k3, k4)]
        g = math.sqrt(1 + s[2]**2 + s[3]**2)
        out.append((s_t[0], s[0], s[1], g, s_t[0] - s[0]))
        if s_t[0] - s[0] > 2 * math.pi * periods + 0.1:
            return out


def laser(it):
    gm = to_fn(spec(it, 1, 'γ_max'), ['a_0'])
    vd = to_fn(spec(it, 2, 'v_d'), ['a_0', 'c'])
    ratio = to_fn(spec(it, 3, 'Δ_x/Δ_y'), ['a_0'])
    for a0 in (0.4, 1.0, 2.5):
        tr = laser_run(a0)
        gmax = max(p[3] for p in tr)
        ok(abs(gmax - gm(a0)) < 1e-4 * gm(a0), f'SR-04-089 (1) a0={a0}：RK4 の γ の最大 {gmax:.6f}（答え {gm(a0):.6f}）')
        # 位相がちょうど 2π×4 になる時刻で x/t（振動する項は 0）。時間が長くなっても同じ値に近づくことも見る
        def at_phase(P):
            for p0, p1 in zip(tr, tr[1:]):
                if p0[4] < P <= p1[4]:
                    w = (P - p0[4]) / (p1[4] - p0[4])
                    return [p0[j] + w * (p1[j] - p0[j]) for j in range(5)]
        t4, x4 = at_phase(8 * math.pi)[:2]
        t3, x3 = at_phase(6 * math.pi)[:2]
        ok(abs(x4 / t4 - vd(a0, 1)) < 1e-5 and abs((x4 - x3) / (t4 - t3) - vd(a0, 1)) < 1e-5,
           f'SR-04-089 (2) a0={a0}：RK4 の x/t={x4 / t4:.6f}（答え {vd(a0, 1):.6f}）')
        ok(all(p0[1] <= p1[1] + 1e-12 for p0, p1 in zip(tr, tr[1:])), f'SR-04-089 a0={a0}：x は減らない（v_x≥0）')
        # ドリフト系：x' = γ_d (x - v t)，y' = y を 2 周期目（位相 2π〜4π）で見て幅の比
        v = x4 / t4
        gd = 1 / math.sqrt(1 - v * v)
        seg = [p for p in tr if 2 * math.pi <= p[4] <= 4 * math.pi]
        xs_ = [gd * (p[1] - v * p[0]) for p in seg]
        ys_ = [p[2] for p in seg]
        r_num = (max(xs_) - min(xs_)) / (max(ys_) - min(ys_))
        ok(abs(r_num - ratio(a0)) < 2e-4 * max(1, ratio(a0) * 10), f'SR-04-089 (3) a0={a0}：RK4 の Δx\'/Δy={r_num:.6f}（答え {ratio(a0):.6f}）')
        # 閉じた曲線：1 周期後に同じ点に戻る
        s0, s1 = at_phase(2 * math.pi), at_phase(4 * math.pi)
        ok(abs(gd * (s1[1] - v * s1[0]) - gd * (s0[1] - v * s0[0])) < 1e-5 and abs(s1[2] - s0[2]) < 1e-6,
           f'SR-04-089 (3) a0={a0}：ドリフト系で 1 周期後に同じ点に戻る（閉じた軌道）')
    ok('t\\ge0' in it['q'].split('\\item')[3] and it['level'] == 3, 'SR-04-089 (3) は t≥0 の軌道に限って問う（査読の指摘）。level 3（査読：発展，IA=1）')
    ok(abs(ratio(1e3) - 1 / (4 * math.sqrt(2))) < 1e-4 and abs(ratio(1e-3) / 1e-3 - 1 / 8) < 1e-4, 'SR-04-089 (3) 極限 a0→∞ で 1/(4√2)，a0→0 で a0/8')


def main():
    items = load()
    convert(items)
    katex(items)
    by = {it['id']: it for it in items}
    coax(by['EM-02-795'])
    bogomolny(by['PM-07-067'])
    laser(by['SR-04-089'])
    print()
    if FAILS:
        print(f'✗ {len(FAILS)} 件の失敗')
        sys.exit(1)
    print('✓ すべて通過')


if __name__ == '__main__':
    main()
