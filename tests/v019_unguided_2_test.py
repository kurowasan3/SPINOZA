#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v0.19「誘導を外した版」第 2 弾 3 問（new/v019-unguided-2.json）を検算する。

答えの式を写して比べるのではなく，問題の前提から別の方法で数値を出し直し，JSON の「入力用の答え」と照合する。
  AM-01-227：l(t) の振り子の線形の運動方程式を RK4 で積分し，ゆっくり変えたときの振幅の比，
             1 周期の写像（モノドロミー行列）の固有値から成長率，二分法で不安定な Ω の区間の幅を測る
  RQ-04-062：1 階の方程式を射撃法で解いて h_0 を求め，その配位のエネルギーを数値積分して下限と比べる。
             1 階の方程式が 2 階のオイラー＝ラグランジュ方程式を満たすことを SymPy で，
             1 階の方程式を満たさない試行関数のエネルギーが下限より大きいことを数値で確かめる
  WV-04-218：ガウス型のスペクトルで縞の可視度 |Γ(x)| を数値積分し，最大の位置を探す（幅を小さくして極限を見る）
あわせて，形式（キー・ID・tid・分類・タグ），取り込みと同じ変換（xlsx_to_content.to_problem），KaTeX での表示，
tools/validate_new.py が通ることを確かめる。
AI（Claude）が書いた検算で，人の確認の代わりにはならない。content/ は読むだけで変えない。
"""
import cmath
import json
import math
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import sympy as sp

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'new' / 'v019-unguided-2.json'
REF = ROOT / 'new' / 'v018-derivations.json'
ORIGINALS = {'AM-01-227': 'AM-01-157', 'RQ-04-062': 'RQ-04-061', 'WV-04-218': 'WV-04-123'}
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
    # 誘導を外したこと：問題文・テーマ・タグに方法の名前が無い
    hints = {'AM-01-227': ['断熱', '作用変数', 'パラメータ励振', '平均化', 'マシュー', '未定乗数', '仕事率', '\\cos\\omega_0t'],
             'RQ-04-062': ['ボゴモルニ', 'Bogomol', '平方完成', '1 階', '射撃', 'タウベス', 'D_1\\phi+iD_2\\phi', "h'="],
             'WV-04-218': ['群屈折率', '群速度', 'd\\phi/dk', 'dk', '停留', '包絡']}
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
               'date': '2026-12-27', 'v1': None, 'v2': None, 'v3': None, 'verified': None,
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


GREEK = [('ω_0', 'omega0'), ('λ_0', 'lam0'), ('δ', 'delta'), ('θ', 'theta')]


def to_fn(s, names):
    """入力用の答え（暗黙の積・^）を数値の関数に。names は引数にする変数名（ASCII に直した名前）の列"""
    from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication
    for g, a in GREEK:
        s = s.replace(g, a)
    s = s.replace('^', '**')
    loc = {n: sp.Symbol(n, positive=True) for n in set(re.findall(r'[A-Za-z_]\w*', s)) if n not in ('sin', 'cos', 'log', 'sqrt', 'exp', 'pi')}
    e = parse_expr(s, local_dict=loc, transformations=standard_transformations + (implicit_multiplication,))
    free = {str(x) for x in e.free_symbols}
    ok(free <= set(names), f'  入力用の答え「{s}」の文字 {sorted(free)} は問題文の記号 {names} の中')
    return sp.lambdify([sp.Symbol(n, positive=True) for n in names], e, 'math')


def approx(s):
    m = re.fullmatch(r'\s*≈\s*([-+0-9.eE]+)\s*', s)
    return float(m.group(1)) if m else None


def rk4(f, t, y, h):
    k1 = f(t, y)
    k2 = f(t + h / 2, [a + h / 2 * b for a, b in zip(y, k1)])
    k3 = f(t + h / 2, [a + h / 2 * b for a, b in zip(y, k2)])
    k4 = f(t + h, [a + h * b for a, b in zip(y, k3)])
    return [a + h / 6 * (b + 2 * c + 2 * d + e) for a, b, c, d, e in zip(y, k1, k2, k3, k4)]


# ------------------------------------------------------------------ AM-01-227
def pend_rhs(l_fun, lp_fun, g=1.0):
    """d/dt(l^2 θ') + g l θ = 0（トルクの式）を 1 階の連立に"""
    def f(t, y):
        th, v = y
        l, lp = l_fun(t), lp_fun(t)
        return [v, -2 * lp / l * v - g / l * th]
    return f


def floquet(w0, d, Om, n=3000):
    """l = l0(1+δ sin Ωt)，l0=1, g=w0^2。1 周期の写像の固有値から最大の指数と行列式"""
    f = pend_rhs(lambda t: 1 + d * math.sin(Om * t), lambda t: d * Om * math.cos(Om * t), g=w0 * w0)
    T = 2 * math.pi / Om
    h = T / n
    cols = []
    for y in ([1.0, 0.0], [0.0, 1.0]):
        t = 0.0
        for _ in range(n):
            y = rk4(f, t, y, h)
            t += h
        cols.append(y)
    (a, c), (b, dd) = cols
    tr, det = a + dd, a * dd - b * c
    disc = cmath.sqrt(tr * tr / 4 - det)
    mu = max(abs(tr / 2 + disc), abs(tr / 2 - disc))
    return math.log(mu) / T, det


def swing(it):
    ratio = to_fn(spec(it, 1, 'θ_2/θ_1'), ['l_1', 'l_2'])
    sig = to_fn(spec(it, 2, 'σ'), ['delta', 'omega0'])
    width = to_fn(spec(it, 3, '幅'), ['delta', 'omega0'])
    # (1)：l を l1→l2 に一定の速さで Ts かけて変え，その後の振幅（|θ| の最大）を測る
    for l1, l2 in ((1.0, 2.0), (2.0, 0.5)):
        Ts = 2000.0
        f = pend_rhs(lambda t: l1 + (l2 - l1) * min(t, Ts) / Ts, lambda t: (l2 - l1) / Ts if t < Ts else 0.0)
        y, t = [0.01, 0.0], 0.0
        h = 2 * math.pi * math.sqrt(min(l1, l2)) / 200
        amp = 0.0
        while t < Ts + 20 * 2 * math.pi * math.sqrt(l2):
            y = rk4(f, t, y, h)
            t += h
            if t > Ts:
                amp = max(amp, abs(y[0]))
        r = amp / 0.01
        ok(abs(r / ratio(l1, l2) - 1) < 2e-3, f'AM-01-227 (1) l: {l1}→{l2}（約 {Ts / (2 * math.pi * math.sqrt((l1 + l2) / 2)):.0f} 周期）で RK4 の振幅の比 {r:.5f}（答え {ratio(l1, l2):.5f}）')
    # (2)：Ω=2ω0 の写像の固有値。行列式が 1（指数は ±σ の対）
    w0 = 1.0
    for d in (0.01, 0.02):
        s, det = floquet(w0, d, 2 * w0)
        ok(abs(s - sig(d, w0)) < 0.02 * sig(d, w0) and abs(det - 1) < 1e-9,
           f'AM-01-227 (2) δ={d}：写像の固有値から σ={s:.6f}（答え {sig(d, w0):.6f}），行列式 {det:.12f}')
    s_mathieu = None
    # 誤答の確認：θ' の項を落とした（g/l だけ変える）方程式では σ≈δω0/4 になり，答えと区別できる
    d = 0.02
    fM = lambda t, y: [y[1], -w0 * w0 / (1 + d * math.sin(2 * w0 * t)) * y[0]]  # noqa: E731
    T, n = math.pi / w0, 3000
    cols = []
    for y in ([1.0, 0.0], [0.0, 1.0]):
        t = 0.0
        for _ in range(n):
            y = rk4(fM, t, y, T / n)
            t += T / n
        cols.append(y)
    (a, c), (b, dd) = cols
    disc = cmath.sqrt((a + dd)**2 / 4 - (a * dd - b * c))
    s_mathieu = math.log(max(abs((a + dd) / 2 + disc), abs((a + dd) / 2 - disc))) / T
    ok(abs(s_mathieu - d * w0 / 4) < 0.03 * d * w0 / 4 and abs(s_mathieu - sig(d, w0)) > 0.3 * sig(d, w0),
       f'AM-01-227 (2) θ\' の項を落とすと σ={s_mathieu:.5f}（δω0/4={d * w0 / 4:.5f}）で答えと違う（誤答の型の確認）')

    # (3)：不安定な区間の端を二分法で
    def edge(d, side):
        lo, hi = (2 * w0, 2 * w0 + 4 * d) if side > 0 else (2 * w0 - 4 * d, 2 * w0)
        for _ in range(30):
            m = (lo + hi) / 2
            inside = floquet(w0, d, m, 1500)[0] > 1e-9
            if side > 0:
                lo, hi = (m, hi) if inside else (lo, m)
            else:
                lo, hi = (lo, m) if inside else (m, hi)
        return (lo + hi) / 2
    for d in (0.01, 0.005):
        ep, em = edge(d, 1), edge(d, -1)
        ok(abs((ep - em) - width(d, w0)) < 0.01 * width(d, w0) and abs((ep + em) / 2 - 2 * w0) < 2 * d * d,
           f'AM-01-227 (3) δ={d}：不安定な区間 [{em:.6f}, {ep:.6f}]，幅 {ep - em:.6f}（答え {width(d, w0):.6f}），中心のずれ O(δ^2)')


# ------------------------------------------------------------------ RQ-04-062
def bps(h0, R=12.0, r0=1e-3, n=23998, energy=False):
    """h'=(1-f)h/r，f'=r(1-h^2)/2 を原点の級数から RK4 で。戻り値 (判定, 到達した r, E)。
    E は各刻みの台形則で 2π∫ r[½(f'/r)^2+½h'^2+(1-f)^2h^2/(2r^2)+(1-h^2)^2/8] dr（エネルギーの定義そのもの）"""
    y = [h0 * r0 * (1 - r0 * r0 / 8), r0 * r0 / 4 - h0 * h0 * r0**4 / 8]
    F = lambda r, y: [(1 - y[1]) * y[0] / r, r * (1 - y[0]**2) / 2]   # noqa: E731

    def dens(r, y):
        dh, df = F(r, y)
        return 2 * math.pi * r * (0.5 * (df / r)**2 + 0.5 * dh * dh + ((1 - y[1]) * y[0] / r)**2 / 2 + (1 - y[0]**2)**2 / 8)
    dr = (R - r0) / n
    r, E = r0, 0.0
    E0 = math.pi * r0 * r0 * (0.5 * 0.25 + 0.5 * h0 * h0 + 0.5 * h0 * h0 + 1 / 8)   # 0<r<r0 の寄与（ほぼ一定の密度）
    for _ in range(n):
        d0 = dens(r, y) if energy else 0.0
        slope_h = F(r, y)[0]
        y = rk4(F, r, y, dr)
        r += dr
        if energy:
            E += (d0 + dens(r, y)) / 2 * dr
        if y[0] > 1:
            return 1, r, None
        if slope_h < 0:
            return -1, r, None
    return 0, r, E + E0


def vortex(it):
    E_ans = float(sp.sympify(spec(it, 1, 'E')))
    B0_ans = float(sp.Rational(spec(it, 2, 'B_0')))
    h0_ans = approx(spec(it, 3, 'h_0'))
    lo, hi = 0.5, 0.7
    for _ in range(55):
        m = (lo + hi) / 2
        s = bps(m)[0]
        if s > 0:
            hi = m
        elif s < 0:
            lo = m
        else:
            break
    h0 = (lo + hi) / 2
    ok(abs(h0 - h0_ans) < 5e-4, f'RQ-04-062 (3) 射撃法（二分法）で h_0={h0:.6f}（答え {h0_ans}）')
    s, rr, E = bps(h0, energy=True)
    ok(s == 0 and E is not None and abs(E - E_ans) < 1e-4, f'RQ-04-062 (1) 射撃の解のエネルギー {E:.6f}（答え E={E_ans:.6f}）')
    for fac in (1.01, 0.99):
        s2, r2, _ = bps(h0 * fac)
        ok(s2 == (1 if fac > 1 else -1) and r2 < 5, f'RQ-04-062 (3) h_0 を {fac} 倍にすると r={r2:.2f} で {"h>1" if s2 > 0 else "h が減りはじめる"}（3 桁が射撃で決まる）')
    # (2)：B=f'/r=(1-h^2)/2 → 原点で 1/2（h(0)=0）。小さい r の級数から直接
    r0 = 1e-4
    ok(abs((r0 * (1 - (h0 * r0)**2) / 2) / r0 - B0_ans) < 1e-6 and abs(B0_ans - 0.5) < 1e-12, f'RQ-04-062 (2) B_0={B0_ans}')
    # 1 階の方程式 ⇒ 2 階のオイラー＝ラグランジュ方程式（SymPy）
    r = sp.Symbol('r', positive=True)
    H, Fn = sp.Function('h')(r), sp.Function('f')(r)
    from sympy.calculus.euler import euler_equations
    dens = r * (sp.diff(Fn, r)**2 / (2 * r**2) + sp.diff(H, r)**2 / 2 + (1 - Fn)**2 * H**2 / (2 * r**2) + (1 - H**2)**2 / 8)
    hp, fp = (1 - Fn) * H / r, r * (1 - H**2) / 2
    first = {sp.Derivative(H, r): hp, sp.Derivative(Fn, r): fp}
    second = {sp.Derivative(H, (r, 2)): sp.diff(hp, r).subs(first), sp.Derivative(Fn, (r, 2)): sp.diff(fp, r).subs(first)}
    res = [sp.simplify(q.lhs.subs(second).subs(first)) for q in euler_equations(dens, [H, Fn], r)]
    ok(res == [0, 0], 'RQ-04-062 1 階の方程式の解は 2 階のオイラー＝ラグランジュ方程式を満たす（SymPy）')
    # 1 階の方程式を満たさない試行関数（巻き数 1）のエネルギーは下限より大きい
    worst = 1e9
    for a in (0.5, 0.8, 1.0, 1.5):
        for b in (0.4, 0.7, 1.0, 1.6):
            def hh(x): return math.tanh(a * x)
            def ff(x): return 1 - math.exp(-b * x * x)
            Etr, n, R = 0.0, 6000, 15.0
            for i in range(n):
                x = (i + 0.5) * R / n
                e = 1e-6
                dh = (hh(x + e) - hh(x - e)) / (2 * e)
                df = (ff(x + e) - ff(x - e)) / (2 * e)
                Etr += 2 * math.pi * x * (0.5 * (df / x)**2 + 0.5 * dh * dh + ((1 - ff(x)) * hh(x) / x)**2 / 2 + (1 - hh(x)**2)**2 / 8) * R / n
            worst = min(worst, Etr - E_ans)
    ok(worst > 0, f'RQ-04-062 (1) 試行関数 tanh(ar), 1-exp(-br^2) の 16 通りで E-π の最小 {worst:.4f}（正）')


# ------------------------------------------------------------------ WV-04-218
def group(it):
    xm = to_fn(spec(it, 1, 'x_m'), ['h', 'l', 'A', 'B', 'lam0', 'd'])
    diff_ans = approx(spec(it, 2, '差'))
    A, B, lam0 = 1.505, 4.20e-15, 550e-9
    h, d, l = 20e-6, 0.5e-3, 1.0
    k0 = 2 * math.pi / lam0

    def n_of_k(k):
        return A + B * k * k / (4 * math.pi**2)

    def vis(x, s):
        num, den, N = 0j, 0.0, 801
        for i in range(N):
            k = k0 + s * (-6 + 12 * i / (N - 1))
            w = math.exp(-((k - k0) / s)**2 / 2)
            num += w * cmath.exp(1j * k * (x * d / l - h * (n_of_k(k) - 1)))
            den += w
        return abs(num) / den
    x_ans = xm(h, l, A, B, lam0, d)
    x0 = h * l * (n_of_k(k0) - 1) / d
    errs = []
    for frac in (0.05, 0.02, 0.01):
        s = frac * k0
        a, b = x_ans - 3e-3, x_ans + 3e-3      # 黄金分割で |Γ| の最大を探す（縞の間隔 1.1 mm の数本分の範囲）
        for _ in range(70):
            m1, m2 = a + (b - a) * 0.382, a + (b - a) * 0.618
            if vis(m1, s) > vis(m2, s):
                b = m2
            else:
                a = m1
        xmax = (a + b) / 2
        errs.append(abs(xmax - x_ans) / x_ans)
        ok(vis(xmax, s) > vis(x0, s), f'WV-04-218 (1) 幅 {frac}k0：可視度の最大 {xmax * 1e3:.5f} mm（答え {x_ans * 1e3:.5f} mm，光路差 0 の点 {x0 * 1e3:.5f} mm）')
    ok(errs[-1] < 2e-5 and errs[0] > errs[1] > errs[2] and 3 < errs[0] / errs[1] < 9,
       f'WV-04-218 (1) 幅→0 でずれが幅の 2 乗で 0 に近づく（相対誤差 {", ".join(f"{e:.1e}" for e in errs)}）')
    n_est = 1 + x_ans * d / (h * l)
    ok(abs((n_est - n_of_k(k0)) - diff_ans) < 5e-5, f'WV-04-218 (2) n_est-n(λ0)={n_est - n_of_k(k0):.6f}（答え {diff_ans}）')
    # 停留の条件を SymPy で（位相差 Φ(k,x) の k 微分 = 0）
    k, x, hs, ls, ds, As, Bs = sp.symbols('k x h l d A B', positive=True)
    Phi = k * (x * ds / ls - hs * (As + Bs * k**2 / (4 * sp.pi**2) - 1))
    sol = sp.solve(sp.diff(Phi, k).subs(k, 2 * sp.pi / sp.Symbol('lam0', positive=True)), x)[0]
    lam = sp.Symbol('lam0', positive=True)
    ok(sp.simplify(sol - hs * ls * (As + 3 * Bs / lam**2 - 1) / ds) == 0, 'WV-04-218 (1) SymPy：∂Φ/∂k=0 の点が答えの式')
    ok('記述' in it['input'].splitlines()[2], 'WV-04-218 (3) は記述')


def main():
    items = load()
    convert(items)
    katex(items)
    validator()
    by = {it['id']: it for it in items}
    swing(by['AM-01-227'])
    vortex(by['RQ-04-062'])
    group(by['WV-04-218'])
    print()
    if FAILS:
        print(f'✗ {len(FAILS)} 件の失敗')
        sys.exit(1)
    print('✓ すべて通過')


if __name__ == '__main__':
    main()
