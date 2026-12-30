#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v0.19「誘導を外した版」第 3 弾 3 問（new/v019-unguided-3.json）を検算する。

答えの式を写して比べるのではなく，問題の前提から別の方法で数値を出し直し，JSON の「入力用の答え」と照合する。
  BP-02-046：跳ね返す平面上の吸収円板への流れを境界要素法（積分方程式）で解き 4Ds に近づくことを，
             球面の外部のノイマンのグリーン関数を使って球面上の N 個の吸収円板を直接解き，直列の式との比が
             s√N/R→0 で 1 に近づくことを確かめる。部分吸収面の k は SymPy の dsolve で解き直す
  NU-04-118：重心系を使わず，実験室系の運動量・エネルギー保存の 2 次方程式を直接解いて，判別式が 0 になる角，
             エネルギーの範囲（二分法），0° の 2 つのエネルギーを求める（質量をいろいろ変えて (1) の式とも比べる）
  GR-02-113：成分が多項式の 3 次元計量でリーマンテンソルを直接計算して (1) の式と比べ，対称性の空間の次元を数値の
             階数で数える。(2) はド・ジッター型の計量，(3) は滑らかなダストの円板の静的な計量を SymPy で作り，
             全質量の数値積分と遠方の dC/dL から δ を測る
あわせて，形式（キー・ID・tid・分類・タグ），取り込みと同じ変換（xlsx_to_content.to_problem），KaTeX での表示，
tools/validate_new.py が通ることを確かめる。
AI（Claude）が書いた検算で，人の確認の代わりにはならない。content/ は読むだけで変えない。
（環境変数 V019_U3_SRC で別の場所の JSON を，V019_ROOT で別のリポジトリの根を指せる。既定はこのリポジトリの new/v019-unguided-3.json）
"""
import itertools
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
SRC = Path(os.environ.get('V019_U3_SRC') or ROOT / 'new' / 'v019-unguided-3.json')
REF = ROOT / 'new' / 'v018-derivations.json'
ORIGINALS = {'BP-02-046': 'BP-02-044', 'NU-04-118': 'NU-04-116', 'GR-02-113': 'GR-02-052'}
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
    ok(set(ids) == set(ORIGINALS), f'ID は {sorted(ORIGINALS)}')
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
    for it in items:
        pid = it['id']
        ok(pid not in content_ids, f'{pid}: content/problems で未使用')
        ok(pid not in new_ids, f'{pid}: 他の new/*.json で未使用')
        ok(it['tid'] not in new_tids, f'{pid}: tid {it["tid"]} は他の new/*.json で未使用（tid→ID の対応を壊さない）')
        ok(ORIGINALS[pid] in content_ids, f'{pid}: 元の問題 {ORIGINALS[pid]} は content にある（元は変えない）')
        fld = [f for f in tax['fields'] if f['subject'] == it['subject'] and f['name'] == it['field']]
        ok(len(fld) == 1, f'{pid}: 科目・分野が taxonomy にある（{it["subject"]}／{it["field"]}）')
        if fld:
            pre = fld[0]['idPrefix']
            ok(re.fullmatch(re.escape(pre) + r'-\d{3}', pid) is not None, f'{pid}: ID の頭が分野の idPrefix {pre}')
            ok(ORIGINALS[pid].startswith(pre + '-'), f'{pid}: 元の問題 {ORIGINALS[pid]} と同じ分野')
            # 取り込むときにぶつからないこと：content/ の最大番号より大きい（new/ のほかのファイルとの重複は上で確かめる）。
            # new/ の後の回の問題まで比べると，後の回が次の番号を使うたびにこの確かめが壊れる
            nums = [int(i.split('-')[2]) for i in content_ids if i and re.fullmatch(re.escape(pre) + r'-\d+', i)]
            ok(int(pid.split('-')[2]) > max(nums), f'{pid}: content/ の最大番号 {max(nums)} より大きい')
        tags = it['tags'].split(',')
        ok({'AI作成', '人の確認前', '誘導を外した版', '方針発見'} <= set(tags), f'{pid}: タグに AI作成・人の確認前・誘導を外した版・方針発見')
        ok(it['level'] in (3, 4), f'{pid}: level は 3 か 4')
        ok(all(re.match(r'\(\d\) ', ln) for ln in it['input'].splitlines()), f'{pid}: input が (n) で始まる行')
        n_item = len(re.findall(r'\\item\b', it['q']))
        ok(n_item == len(it['input'].splitlines()), f'{pid}: 小問 {n_item} 個と input の行数が同じ')
        for sec in ('【方針】', '【前提】', '【導出】', '【結果と確認】', '【解釈】'):
            ok(sec in it['solution'], f'{pid}: 解説に {sec}')
    # 誘導を外したこと：問題文・テーマ・タグに方法の名前や元の問題が与えていた式が無い
    hints = {'BP-02-046': ['\\kappa', '直列', '抵抗', '静電容量', '容量', '鏡像', '4Ds', '4 D s', 'Dc\'', 'スモルコフスキー',
                           'バーグ', 'パーセル', 'Ns+'],
             'NU-04-118': ['\\gamma', '重心', 'v_G', '\\tan\\theta', 'E_{\\mathrm{rel}}', '1/\\gamma'],
             'GR-02-113': ['ワイル', 'Weyl', '\\varepsilon', '\\epsilon', 'レヴィ', 'ガウス＝ボネ', 'ガウス曲率', 'Gauss',
                           '成分数', '独立な成分', '円錐', '欠損', 'g_{\\mu\\rho}R_{\\nu\\sigma}', 'N\\Delta']}
    for it in items:
        txt = it['q'] + it['theme'] + it['tags']
        leaked = [w for w in hints[it['id']] if w in txt]
        ok(not leaked, f'{it["id"]}: 問題文・テーマ・タグに方法の語が無い（{hints[it["id"]]}）' + (f' 見つかった {leaked}' if leaked else ''))
    return items


def convert(items):
    sys.path.insert(0, str(ROOT / 'tools'))
    from xlsx_to_content import Taxonomy, to_problem  # noqa: E402
    tax = Taxonomy(ROOT / 'content' / 'taxonomy.json')
    for it in items:   # tests/v019_unguided_test.py と同じ組み立て
        rec = {'id': it['id'], 'tags': it.get('tags'), 'level': it['level'], 'minutes': it.get('minutes'), 'theme': it.get('theme'),
               'q': it['q'], 'answer': it['answer'], 'solution': it['solution'], 'idea': it.get('idea'), 'input': it.get('input'),
               'date': '2026-12-29', 'v1': None, 'v2': None, 'v3': None, 'verified': None,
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


def spec(it, n, name):
    """input の (n) 行から「name：」の項の文字列を取り出す"""
    line = [ln for ln in it['input'].splitlines() if ln.startswith(f'({n}) ')][0][4:]
    parts = [p.strip() for p in line.split(';')]
    return [p.split('：', 1)[1] for p in parts if re.sub(r'\s*\[[^\]]*\]', '', p.split('：', 1)[0]).strip() == name][0]


GREEK = [('Λ', 'Lam'), ('δ', 'delta'), ('θ', 'theta')]


def to_fn(s, names):
    """入力用の答え（暗黙の積・^）を数値の関数に。names は引数にする変数名（ASCII に直した名前）の列"""
    from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication
    for g, a in GREEK:
        s = s.replace(g, a)
    s = s.replace('^', '**')
    loc = {n: sp.Symbol(n, real=True) for n in set(re.findall(r'[A-Za-z_]\w*', s)) if n not in ('sin', 'cos', 'log', 'sqrt', 'exp', 'pi')}
    e = parse_expr(s, local_dict=loc, transformations=standard_transformations + (implicit_multiplication,))
    free = {str(x) for x in e.free_symbols}
    ok(free <= set(names), f'  入力用の答え「{s}」の文字 {sorted(free)} は問題文の記号 {names} の中')
    return sp.lambdify([sp.Symbol(n, real=True) for n in names], e, 'math')


def approx(s):
    m = re.fullmatch(r'\s*≈\s*([-+0-9.eE]+)\s*(\([0-9.]+%\))?\s*', s)
    return float(m.group(1)) if m else None


# ------------------------------------------------------------------ BP-02-046
C_SQ = 4 * math.log(1 + math.sqrt(2))   # 1 辺 h の正方形の上での ∫∫ dA/r（中心から）＝ C_SQ·h


def disk_panels(n, s):
    h = 2.0 / n
    xs = (np.arange(n) + 0.5) * h - 1
    X, Y = np.meshgrid(xs, xs)
    m = X**2 + Y**2 < 1
    return X[m] * s, Y[m] * s, h * s


def disk_on_plane(n, s=1.0):
    """跳ね返す平面上の吸収円板（D=c=1）：c(x)=1-∫ j(x')/(2π|x-x'|) dA' = 0 を円板上で解き，全流量を返す"""
    x, y, h = disk_panels(n, s)
    d = np.hypot(x[:, None] - x[None, :], y[:, None] - y[None, :])
    np.fill_diagonal(d, 1.0)
    G = h * h / d / (2 * math.pi)
    np.fill_diagonal(G, C_SQ * h / (2 * math.pi))
    return np.linalg.solve(G, np.ones(len(x))).sum() * h * h, len(x) * h * h


def fib_sphere(N):
    i = np.arange(N) + 0.5
    z = 1 - 2 * i / N
    ph = math.pi * (1 + 5**0.5) * i
    r = np.sqrt(1 - z * z)
    return np.stack([r * np.cos(ph), r * np.sin(ph), z], 1)


def sphere_patches(N, s, n):
    """半径 1 の球面（D=c_0=1）上に一様に N 個の吸収円板。表面上の外部ノイマンのグリーン関数
       K(γ)=[1/sin(γ/2) - ln(1+1/sin(γ/2))]/(4π) で c=1-∫K j dA=0 を円板上で解き，全流量を返す"""
    x, y, h = disk_panels(n, s)
    pts = []
    for c in fib_sphere(N):
        a = np.cross(c, [0.3, 0.5, 0.81])
        a /= np.linalg.norm(a)
        b = np.cross(c, a)
        p = c[None, :] + x[:, None] * a[None, :] + y[:, None] * b[None, :]
        pts.append(p / np.linalg.norm(p, axis=1)[:, None])
    P = np.concatenate(pts)
    d = np.linalg.norm(P[:, None, :] - P[None, :, :], axis=2)
    np.fill_diagonal(d, 1.0)
    sg = d / 2
    G = (1 / sg - np.log(1 + 1 / sg)) / (4 * math.pi) * h * h
    np.fill_diagonal(G, C_SQ * h / (2 * math.pi) - h * h * np.log(1 + 2 / (0.4 * h)) / (4 * math.pi))
    return np.linalg.solve(G, np.ones(len(P))).sum() * h * h


def receptor(it):
    J = to_fn(spec(it, 1, 'J'), ['D', 'R', 'c_0', 'N', 's'])
    # (a) 受容体 1 個：平面上の円板への流量 → 4 D s c
    vals = {}
    for n in (40, 60, 80):
        Jd, area = disk_on_plane(n)
        vals[n] = Jd / math.sqrt(area / math.pi)   # 小片の面積と同じ面積の円の半径で割る
    ok(abs(vals[80] / 4 - 1) < 3e-3 and abs(vals[80] - 4) < abs(vals[40] - 4),
       f'BP-02-046 (1) 境界要素法：平面上の円板の流量/(Ds c)= {vals[40]:.4f}, {vals[60]:.4f}, {vals[80]:.4f}（→4）')
    # (b) 球面上の N 個の円板を直接解き，(1) の式（受容体 1 個の流量を同じ離散化の値に置き換えたもの）と比べる
    xs, ys = [], []
    for N, s in ((50, 0.06), (100, 0.03), (200, 0.015), (400, 0.0075)):
        Jn = sphere_patches(N, s, 4)
        g1, _ = disk_on_plane(4, s)
        Jf = J(1.0, 1.0, 1.0, N, g1 / 4)      # (1) の式で s を「同じ離散化での 1 個の流量/4」に
        xs.append(s * math.sqrt(N))
        ys.append(Jn / Jf)
        print(f'    N={N:3d} s={s:<7} Ns/πR={N * s / math.pi:.3f}  J(直接)/J(式)={Jn / Jf:.4f}')
    c = np.polyfit(xs, ys, 2)
    ok(all(a > b for a, b in zip(ys, ys[1:])) and abs(c[-1] - 1) < 0.01,
       f'BP-02-046 (1) 球面上の N 個の円板：式との比が s√N/R→0 で 1 に近づく（外挿 {c[-1]:.4f}）')
    # (2) N と面積の割合
    Rv, sv = 4e-6, 1e-9
    lo, hi = 1.0, 1e9
    for _ in range(200):
        mid = math.sqrt(lo * hi)
        if J(1.0, Rv, 1.0, mid, sv) / (4 * math.pi * Rv) < 0.9:
            lo = mid
        else:
            hi = mid
    Nn = lo
    frac = Nn * math.pi * sv**2 / (4 * math.pi * Rv**2)
    Na, fa = approx(spec(it, 2, 'N')), approx(spec(it, 2, '割合'))
    ok(abs(Na / Nn - 1) < 5e-3 and abs(fa / frac - 1) < 5e-3, f'BP-02-046 (2) N={Nn:.4e}，割合={frac:.4e}（入力 {Na}, {fa}）')
    # (3) 部分吸収面：c''+2c'/r=0，D c'(R)=k c(R)，c(∞)=c_0 を dsolve で解き J を出して (1) と等しくする k
    r, D, R, c0, k, Ns, Nn_, ss = sp.symbols('r D R c_0 k N_s N s', positive=True)
    cf = sp.Function('c')
    sol = sp.dsolve(sp.Eq(cf(r).diff(r, 2) + 2 / r * cf(r).diff(r), 0), cf(r)).rhs
    consts = sorted(sol.free_symbols - {r}, key=str)
    cs = sp.solve([sp.Eq(sp.limit(sol, r, sp.oo), c0), sp.Eq(D * sol.diff(r).subs(r, R), k * sol.subs(r, R))], consts, dict=True)[0]
    sol = sol.subs(cs)
    Jk = sp.simplify(4 * sp.pi * R**2 * D * sol.diff(r).subs(r, R))   # 内向きの全流量
    k_sol = sp.solve(sp.Eq(Jk, 4 * sp.pi * D * R * c0 * Nn_ * ss / (Nn_ * ss + sp.pi * R)), k)
    kf = to_fn(spec(it, 3, 'k'), ['N', 's', 'D', 'R'])
    test = dict(N=37.0, s=0.013, D=2.3, R=1.7)
    kv = float(k_sol[0].subs({Nn_: test['N'], ss: test['s'], D: test['D'], R: test['R']}))
    ok(len(k_sol) == 1 and abs(kf(**test) / kv - 1) < 1e-12, f'BP-02-046 (3) dsolve で解き直した k={kv:.6g}（入力の式 {kf(**test):.6g}）')


# ------------------------------------------------------------------ NU-04-118
def lab_roots(m, E, Q, th):
    """実験室系：p_b^2/2m3 + |p-p_b|^2/2m4 = E+Q を p_b について解く（正の根の運動エネルギー）"""
    m1, m2, m3, m4 = m
    p = math.sqrt(2 * m1 * E)
    a = 1 / (2 * m3) + 1 / (2 * m4)
    b = -p * math.cos(th) / m4
    c = p * p / (2 * m4) - (E + Q)
    disc = b * b - 4 * a * c
    if disc < 0:
        return []
    return [q * q / (2 * m3) for q in ((-b + math.sqrt(disc)) / (2 * a), (-b - math.sqrt(disc)) / (2 * a)) if q > 0]


def max_angle(m, E, Q):
    lo, hi = 0.0, math.pi
    if lab_roots(m, E, Q, math.pi):
        return math.pi
    for _ in range(100):
        mid = (lo + hi) / 2
        if lab_roots(m, E, Q, mid):
            lo = mid
        else:
            hi = mid
    return lo


def cone(it):
    sinf = to_fn(spec(it, 1, 'sin θ_m'), ['m_1', 'm_2', 'm_3', 'm_4', 'E', 'Q'])
    rng = np.random.default_rng(3)
    errs = []
    for _ in range(400):
        if len(errs) == 12:
            break
        m1, m2, m3 = rng.uniform(0.5, 5, 3)
        m4 = m1 + m2 - m3
        if m4 < 0.3 or m2 * m4 <= m1 * m3:
            continue
        Q = -rng.uniform(0.5, 3)
        M = m1 + m2
        Elo, Ehi = M / m2 * -Q, M * m4 * -Q / (m2 * m4 - m1 * m3)
        E = Elo + rng.uniform(0.1, 0.9) * (Ehi - Elo)
        th = max_angle((m1, m2, m3, m4), E, Q)
        errs.append(abs(math.sin(th) - sinf(m1, m2, m3, m4, E, Q)))
    ok(len(errs) == 12 and max(errs) < 1e-8, f'NU-04-118 (1) 質量をいろいろ変えた {len(errs)} 例で，実験室系の判別式が 0 になる角と式が一致（最大の差 {max(errs):.1e}）')
    m, Q = (1, 7, 1, 7), -1.644
    # (2) 反応の起こるしきい値：どこかの方向に解がある最小の E。円錐の上端：後ろ向き（θ=π）に解が出はじめる E
    def bis(f, a, b):
        for _ in range(200):
            c = (a + b) / 2
            a, b = (c, b) if not f(c) else (a, c)
        return b
    Eth = bis(lambda E: bool(lab_roots(m, E, Q, 0.0)), 1.0, 3.0)
    Eup = bis(lambda E: bool(lab_roots(m, E, Q, math.pi)) or bool(lab_roots(m, E, Q, math.pi / 2)), Eth + 1e-9, 3.0)
    lo, hi = approx(spec(it, 2, '下限')), approx(spec(it, 2, '上限'))
    ok(abs(lo - Eth) < 1e-3 and abs(hi - Eup) < 1e-3, f'NU-04-118 (2) 二分法で {Eth:.5f} MeV < E < {Eup:.5f} MeV（入力 {lo}, {hi}）')
    E = 1.900
    thm = math.degrees(max_angle(m, E, Q))
    T = sorted(lab_roots(m, E, Q, 0.0), reverse=True)
    ta, fa, sa = approx(spec(it, 3, 'θ_m')), approx(spec(it, 3, '速い方')), approx(spec(it, 3, '遅い方'))
    ok(abs(thm - ta) < 0.05, f'NU-04-118 (3) θ_m={thm:.3f}°（入力 {ta}）')
    ok(len(T) == 2 and abs(T[0] * 1e3 / fa - 1) < 2e-3 and abs(T[1] * 1e3 / sa - 1) < 3e-3,
       f'NU-04-118 (3) 0° の中性子 {T[0] * 1e3:.3f} keV と {T[1] * 1e3:.4f} keV（入力 {fa}, {sa}）')
    # 乱数で重心系の向きを振り，実験室系の角の最大を見る（シミュレーション）
    M = 8
    V = math.sqrt(2 * 1 * E) / M
    vp = math.sqrt(2 * 7 / (1 * M) * (7 / M * E + Q))
    u = rng.normal(size=(200000, 3))
    u /= np.linalg.norm(u, axis=1)[:, None]
    v = u * vp
    v[:, 2] += V
    ang = np.degrees(np.arccos(v[:, 2] / np.linalg.norm(v, axis=1)))
    ok(ang.max() < thm + 1e-6 and ang.max() > thm - 0.3, f'NU-04-118 (3) 乱数 20 万個の放出方向の最大角 {ang.max():.3f}°（境界 {thm:.3f}°）')


# ------------------------------------------------------------------ GR-02-113
def curvature(g, X):
    """g: SymPy 行列，X: 座標。R^ρ_{σμν}=∂_μΓ^ρ_{νσ}-∂_νΓ^ρ_{μσ}+Γ^ρ_{μλ}Γ^λ_{νσ}-Γ^ρ_{νλ}Γ^λ_{μσ}，R_{σν}=R^ρ_{σρν}"""
    n = len(X)
    gi = g.inv()
    Gam = [[[sp.simplify(sum(gi[r, l] * (sp.diff(g[l, a], X[b]) + sp.diff(g[l, b], X[a]) - sp.diff(g[a, b], X[l])) for l in range(n)) / 2)
             for b in range(n)] for a in range(n)] for r in range(n)]
    Rud = [[[[sp.diff(Gam[r][nu][s], X[mu]) - sp.diff(Gam[r][mu][s], X[nu])
              + sum(Gam[r][mu][l] * Gam[l][nu][s] - Gam[r][nu][l] * Gam[l][mu][s] for l in range(n))
              for nu in range(n)] for mu in range(n)] for s in range(n)] for r in range(n)]
    Rd = [[[[sum(g[a, r] * Rud[r][s][mu][nu] for r in range(n)) for nu in range(n)] for mu in range(n)] for s in range(n)] for a in range(n)]
    Ric = sp.Matrix(n, n, lambda s, nu: sum(Rud[r][s][r][nu] for r in range(n)))
    Rs = sum(gi[a, b] * Ric[a, b] for a in range(n) for b in range(n))
    return Rd, Ric, Rs


def sym_dim(d):
    """反対称・対称・第 1 ビアンキの条件を課した 4 階テンソルの空間の次元（数値の階数）と，3 次元ではリッチへの写像の階数"""
    idx = list(itertools.product(range(d), repeat=4))
    pos = {t: i for i, t in enumerate(idx)}
    rows = []
    for (a, b, c, e) in idx:
        for t2, sgn in (((b, a, c, e), 1), ((a, b, e, c), 1), ((c, e, a, b), -1)):
            r = np.zeros(len(idx)); r[pos[(a, b, c, e)]] += 1; r[pos[t2]] += sgn; rows.append(r)
        r = np.zeros(len(idx)); r[pos[(a, b, c, e)]] += 1; r[pos[(a, c, e, b)]] += 1; r[pos[(a, e, b, c)]] += 1; rows.append(r)
    A = np.array(rows)
    _, sv, vt = np.linalg.svd(A)
    rank = int((sv > 1e-9).sum())
    null = vt[rank:]
    ric = np.zeros((d * d, len(idx)))
    for (a, b, c, e) in idx:
        if a == c:
            ric[b * d + e, pos[(a, b, c, e)]] += 1     # ユークリッド計量で R_{be}=Σ_a R_{abae}
    # 行列の積は einsum で（macOS の Accelerate の matmul は条件によって偽の divide by zero 警告を出すため）
    prod = np.einsum('ij,kj->ik', ric, null)
    assert np.isfinite(prod).all(), 'リッチへの写像の行列に有限でない値'
    return len(idx) - rank, np.linalg.matrix_rank(prod, tol=1e-9)


def gravity3(it):
    # (1) 次元の数え上げ
    dims = {d: sym_dim(d) for d in (2, 3, 4)}
    ok([dims[d][0] for d in (2, 3, 4)] == [1, 6, 20] and dims[3][1] == 6,
       f'GR-02-113 (1) 対称性の空間の次元 d=2,3,4: {[dims[d][0] for d in (2, 3, 4)]}，3 次元でリッチへの写像の階数 {dims[3][1]}（=6 で 1 対 1）')
    # (1) 多項式の計量でリーマンテンソルを直接計算し，答えの式と比べる
    t, x, y = X = sp.symbols('t x y', real=True)
    metrics = [sp.Matrix([[-(1 + x**2), x * y / 3, 0], [x * y / 3, 1 + y**2, t * x / 5], [0, t * x / 5, 1 + t**2 + x]]),
               sp.Matrix([[-1 - y**2 / 2, 0, t / 4], [0, 2 + x * t, 0], [t / 4, 0, 1 + x**2 * y]]),
               sp.Matrix([[1 + x * y, t / 3, 0], [t / 3, 2 + t**2, y / 4], [0, y / 4, 1 + x**2]])]   # 3 つ目はユークリッド符号
    pt = {t: sp.Rational(1, 3), x: sp.Rational(-1, 2), y: sp.Rational(2, 5)}
    worst = 0
    for g in metrics:
        Rd, Ric, Rs = curvature(g, X)
        g0 = g.subs(pt)
        R0 = Ric.subs(pt)
        s0 = Rs.subs(pt)
        for a, b, c, e in itertools.product(range(3), repeat=4):
            lhs = Rd[a][b][c][e].subs(pt)
            rhs = (g0[a, c] * R0[b, e] + g0[b, e] * R0[a, c] - g0[a, e] * R0[b, c] - g0[b, c] * R0[a, e]
                   - s0 / 2 * (g0[a, c] * g0[b, e] - g0[a, e] * g0[b, c]))
            worst = max(worst, abs(float(sp.N(lhs - rhs, 30))))
    ok(worst < 1e-20, f'GR-02-113 (1) 多項式の 3 次元計量 3 つ（ローレンツ 2・ユークリッド 1）でリーマン＝答えの式（最大の差 {worst:.1e}）')
    # (2) ds^2=-(1-Λr^2)dt^2+dr^2/(1-Λr^2)+r^2dφ^2
    tt, r, ph, L = sp.symbols('t r phi Lam', real=True)
    f = 1 - L * r**2
    g = sp.diag(-f, 1 / f, r**2)
    Rd, Ric, Rs = curvature(g, [tt, r, ph])
    Gein = sp.simplify(Ric - Rs / 2 * g + L * g)
    Rv = sp.simplify(Rs)
    Kmax = max(sp.simplify(Rd[a][b][c][e] - L * (g[a, c] * g[b, e] - g[a, e] * g[b, c])) != 0
               for a, b, c, e in itertools.product(range(3), repeat=4))
    Rin, Kin = to_fn(spec(it, 2, 'R'), ['Lam']), to_fn(spec(it, 2, 'K'), ['Lam'])
    ok(Gein == sp.zeros(3, 3) and not Kmax, 'GR-02-113 (2) SymPy：計量が G+Λg=0 を満たし，R_{μνρσ}=Λ(gg-gg)')
    ok(abs(Rin(0.7) - float(Rv.subs(L, 0.7))) < 1e-12 and abs(Kin(-1.3) - (-1.3)) < 1e-12, f'GR-02-113 (2) R={Rv}，K=Λ（入力の式と一致）')
    # (3) 一般の時間の伸び N(r) と共形因子 φ(r)：R_tt=N Δ_h N を確かめ，N=1 で G_ij=0，8πGρ=G_tt
    Nf, vf = sp.Function('N')(r), sp.Function('v')(r)
    g = sp.diag(-Nf**2, sp.exp(2 * vf), sp.exp(2 * vf) * r**2)
    _, Ric, Rs = curvature(g, [tt, r, ph])
    lapN = sp.exp(-2 * vf) / r * sp.diff(r * sp.diff(Nf, r), r)
    ok(sp.simplify(Ric[0, 0] - Nf * lapN) == 0, 'GR-02-113 (3) SymPy：静的な計量で R_tt = N Δ_h N（ダストでは R_tt=0 なので N は調和）')
    al, a = sp.Rational(3, 10), sp.Integer(1)
    vexp = -al / 2 * sp.log(1 + r**2 / a**2)
    g = sp.diag(-1, sp.exp(2 * vexp), sp.exp(2 * vexp) * r**2)
    _, Ric, Rs = curvature(g, [tt, r, ph])
    Gm = sp.simplify(Ric - Rs / 2 * g)
    ok(sp.simplify(Gm[1, 1]) == 0 and sp.simplify(Gm[2, 2]) == 0 and sp.simplify(Gm[1, 2]) == 0,
       'GR-02-113 (3) N=1 の計量で G_ij=0（圧力のないダストと両立）')
    rho8piG = sp.lambdify(r, sp.simplify(Gm[0, 0]), 'mpmath')     # 8πG ρ = G_tt
    vfun = sp.lambdify(r, vexp, 'mpmath')
    eightpiGM = mp.quad(lambda q: rho8piG(q) * mp.e**(2 * vfun(q)) * 2 * mp.pi * q, [0, 1, 10, mp.inf])
    Rbig = mp.mpf(10)**8
    dCdL = mp.diff(lambda q: 2 * mp.pi * q * mp.e**vfun(q), Rbig) / mp.e**vfun(Rbig)
    delta_num = 2 * mp.pi - dCdL
    dfun = to_fn(spec(it, 3, 'δ'), ['G', 'M'])
    Gv = 0.37
    ok(abs(delta_num - 2 * mp.pi * float(al)) < 1e-6 and abs(dfun(Gv, float(eightpiGM) / (8 * math.pi * Gv)) - float(delta_num)) < 1e-6,
       f'GR-02-113 (3) ダストの円板：8πGM={float(eightpiGM):.8f}，遠方の 2π-dC/dL={float(delta_num):.8f}（入力の式で一致）')


def main():
    items = load()
    convert(items)
    katex(items)
    validator()
    by = {it['id']: it for it in items}
    receptor(by['BP-02-046'])
    cone(by['NU-04-118'])
    gravity3(by['GR-02-113'])
    print()
    if FAILS:
        print(f'✗ {len(FAILS)} 件の失敗')
        sys.exit(1)
    print('✓ すべて通過')


if __name__ == '__main__':
    main()
