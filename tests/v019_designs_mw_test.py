#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v0.19 の設計問題（力学 2 問・振動波動 1 問，new/v019-designs-mw.json）を検算する。

答えの式を写して比べるのではなく，問題の前提（座標・拘束・運動量の収支・運動方程式）から
SymPy と手書きの RK4 で結果を出し直し，JSON の「入力用の答え」と照合する。
あわせて，形式（キー・ID・分類），取り込みと同じ変換（xlsx_to_content.to_problem），KaTeX での表示を確かめる。
AI（Claude）が書いた検算で，人の確認の代わりにはならない。content/ は読むだけで変えない。
"""
import json
import math
import re
import subprocess
import sys
from pathlib import Path

import sympy as sp

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'new' / 'v019-designs-mw.json'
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
    ok(len(set(ids)) == len(ids), 'ID が重複しない')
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
        fld = [f for f in tax['fields'] if f['subject'] == it['subject'] and f['name'] == it['field']]
        ok(len(fld) == 1, f'{pid}: 科目・分野が taxonomy にある（{it["subject"]}／{it["field"]}）')
        if fld:
            pre = fld[0]['idPrefix']
            ok(re.fullmatch(re.escape(pre) + r'-\d{3}', pid) is not None, f'{pid}: ID の頭が分野の idPrefix {pre}')
            # 取り込むときにぶつからないこと：content/ の最大番号より大きい（new/ のほかのファイルとの重複は上で確かめる）。
            # new/ の後の回の問題まで比べると，後の回が次の番号を使うたびにこの確かめが壊れる
            nums = [int(i.split('-')[2]) for i in content_ids if i and re.fullmatch(re.escape(pre) + r'-\d+', i)]
            ok(int(pid.split('-')[2]) > max(nums), f'{pid}: content/ の最大番号 {max(nums)} より大きい')
        tags = it['tags'].split(',')
        ok('AI作成' in tags and '人の確認前' in tags, f'{pid}: タグに AI作成・人の確認前')
        ok(it['level'] in (3, 4), f'{pid}: level は 3 か 4')
        ok(all(re.match(r'\(\d\) ', ln) for ln in it['input'].splitlines()), f'{pid}: input が (n) で始まる行')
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
            ok(n % 2 == 0, f'{it["id"]} {k}: $ が対になっている') if n % 2 else None


def spec(it, n, name=None):
    """input の (n) 行から式の文字列を取り出す（name があれば「name：」の項）"""
    line = [ln for ln in it['input'].splitlines() if ln.startswith(f'({n}) ')][0][4:]
    parts = [p.strip() for p in line.split(';')]
    if name is None:
        return parts[0].split('：', 1)[1]
    # ラベルの単位 [ ] は外して照合する（例「γ [s^-1]」→「γ」）
    return [p.split('：', 1)[1] for p in parts if re.sub(r'\s*\[[^\]]*\]', '', p.split('：', 1)[0]).strip() == name][0]


def to_sym(s, names):
    """入力用の答え（暗黙の積・^・ln）を SymPy の式に。記号はすべて正の実数として，検算側と同じ名前の Symbol にそろえる"""
    from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication
    s = s.replace('^', '**').replace('ln(', 'log(')
    for a, b in names:
        s = s.replace(a, b)
    loc = {n: sp.Symbol(n, positive=True) for n in set(re.findall(r'[A-Za-z_]\w*', s)) if n not in ('sin', 'cos', 'log', 'sqrt', 'exp')}
    for n in ('W', 'TH'):
        if n in loc:
            loc[n] = sp.Symbol(n)
    return parse_expr(s, local_dict=loc, transformations=standard_transformations + (implicit_multiplication,))


def rk4(f, y, t, dt):
    k1 = f(t, y)
    k2 = f(t + dt / 2, [a + dt / 2 * b for a, b in zip(y, k1)])
    k3 = f(t + dt / 2, [a + dt / 2 * b for a, b in zip(y, k2)])
    k4 = f(t + dt, [a + dt * b for a, b in zip(y, k3)])
    return [a + dt / 6 * (b + 2 * c + 2 * d + e) for a, b, c, d, e in zip(y, k1, k2, k3, k4)]


# ------------------------------------------------------------------ ME-05-799
def rolling(it):
    t = sp.symbols('t')
    M, R, d, IG, g = sp.symbols('M R d IG g', positive=True)
    th = sp.Function('th')(t)
    w = th.diff(t)
    # 前提：すべらずに転がる → O=(R th, R)，G = O + (時計回りに th 回した (0,-d))
    xG, yG = R * th - d * sp.sin(th), R - d * sp.cos(th)
    L = sp.Rational(1, 2) * M * (xG.diff(t)**2 + yG.diff(t)**2) + sp.Rational(1, 2) * IG * w**2 - M * g * yG
    EL = sp.expand(sp.diff(L.diff(w), t) - L.diff(th))
    acc_true = sp.solve(EL, th.diff(t, 2))[0]
    W, TH = sp.symbols('W TH')
    names = [("θ'", 'W'), ('θ', 'TH'), ('I_G', 'IG')]
    # (1) は記述（自己採点）なので，答えの式をここに書いて照合する（answer の (1) と同じ式）
    acc_ans = to_sym("-(M R d sin(θ) θ'^2 + M g d sin(θ))/(I_G + M (R^2 + d^2 - 2 R d cos(θ)))", names)
    ok('[I_G+M(R^2+d^2-2Rd\\cos\\theta)]\\ddot\\theta+MRd\\sin\\theta\\,\\dot\\theta^2+Mgd\\sin\\theta=0' in it['answer'].replace('\\left','').replace('\\right',''), 'ME-05-799 (1) 答えの式が照合した式と同じ')
    sub = {th.diff(t): W, th: TH}
    diff = sp.simplify(acc_true.subs(th.diff(t, 2), 0).subs(th.diff(t), W).subs(th, TH) - acc_ans)
    ok(diff == 0, 'ME-05-799 (1) 運動方程式：ラグランジュ方程式から出した θ̈ と一致')
    # 学生の式の誤りの分解：P（幾何学的な接触点）のまわりの角運動量（反時計回りを正）
    xP = R * th
    Lz = M * ((xG - xP) * yG.diff(t) - yG * xG.diff(t)) + IG * (-w)
    Nz = (xG - xP) * (-M * g)
    corr = -(xP.diff(t) * M * yG.diff(t))       # -(v_P × M v_G)_z
    IP = IG + M * (R**2 + d**2 - 2 * R * d * sp.cos(th))
    ok(sp.simplify(Lz + IP * w) == 0, 'ME-05-799 (1) 段階 A：L_P = I_P θ̇（時計回り）は各瞬間に正しい')
    onshell = sp.simplify((Lz.diff(t) - Nz - corr).subs(th.diff(t, 2), acc_true))
    ok(onshell == 0, 'ME-05-799 (1) 動く点のまわりの式 dL_P/dt = N_P - v_P×Mv_G は運動方程式の上で成り立つ')
    naive = sp.simplify((Lz.diff(t) - Nz).subs(th.diff(t, 2), acc_true))
    ok(sp.simplify(naive - corr.subs(th.diff(t, 2), acc_true)) == 0 and sp.simplify(naive) != 0,
       'ME-05-799 (1) dL_P/dt = N_P は破れ，そのずれは v_P×Mv_G の項')
    dIP = sp.simplify(sp.diff(IP, t) * w)
    ok(sp.simplify(dIP - 2 * M * R * d * sp.sin(th) * w**2) == 0 and sp.simplify(-corr - M * R * d * sp.sin(th) * w**2) == 0,
       'ME-05-799 (1) 欠落 2MRd sinθ θ̇²（İ_P）と -MRd sinθ θ̇²（動く点）の和が差 MRd sinθ θ̇²')
    star = -M * g * d * sp.sin(TH) / IP.subs(th, TH)
    ok(sp.simplify(acc_ans - star + M * R * d * sp.sin(TH) * W**2 / IP.subs(th, TH)) == 0, 'ME-05-799 (1) (★) との差は MRd sinθ θ̇²/I_P だけ')

    Om = to_sym(spec(it, 2), names)
    wc = to_sym(spec(it, 3, 'ω_c'), names)
    ws = to_sym(spec(it, 3, 'ω_s'), names)
    cases = [dict(M=2.0, R=1.0, d=0.5, IG=1.5, g=9.8),         # 円輪 M0=1 + 縁の質点 M0=1
             dict(M=1.3, R=0.7, d=0.31, IG=0.11, g=9.8)]       # 適当な値
    for c in cases:
        vals = {M: c['M'], R: c['R'], d: c['d'], IG: c['IG'], g: c['g']}
        ft = sp.lambdify((TH, W), acc_true.subs(th.diff(t, 2), 0).subs(th.diff(t), W).subs(th, TH).subs(vals), 'math')
        fs = sp.lambdify((TH, W), star.subs(vals), 'math')

        def bottom(fa, th0=math.pi - 1e-6, dt=2e-4):
            y, tt = [th0, 0.0], 0.0
            while y[0] > 0:
                yp = y
                y = rk4(lambda _t, s: [s[1], fa(s[0], s[1])], y, tt, dt)
                tt += dt
            f = yp[0] / (yp[0] - y[0])
            return abs(yp[1] + f * (y[1] - yp[1]))
        oc, os_ = bottom(ft), bottom(fs)
        ok(abs(oc - float(wc.subs(vals))) < 1e-4 * oc, f'ME-05-799 (3) ω_c：RK4 {oc:.6f} と答え {float(wc.subs(vals)):.6f}（{c}）')
        ok(abs(os_ - float(ws.subs(vals))) < 1e-4 * os_, f'ME-05-799 (3) ω_s：(★) の RK4 {os_:.6f} と答え {float(ws.subs(vals)):.6f}')
        ok(os_ < oc, 'ME-05-799 (3) ω_s < ω_c')
        # 微小振動：振幅 1e-3 の半周期から角振動数
        y, tt, dt = [1e-3, 0.0], 0.0, 1e-4
        sgn = None
        while True:
            yp = y
            y = rk4(lambda _t, s: [s[1], ft(s[0], s[1])], y, tt, dt)
            tt += dt
            if yp[1] < 0 <= y[1]:
                tpk = tt - dt + dt * (-yp[1]) / (y[1] - yp[1])
                break
        ok(abs(math.pi / tpk - float(Om.subs(vals))) < 1e-4 * float(Om.subs(vals)), f'ME-05-799 (2) 微小振動 Ω：RK4 {math.pi / tpk:.6f} と答え {float(Om.subs(vals)):.6f}')
    # 円輪＋質点の例：θ=π から 0 まで転がる間の垂直抗力 N = M(g + ÿ_G) と，すべらないのに要る |f|/N（f = M ẍ_G）
    c = cases[0]
    vals = {M: c['M'], R: c['R'], d: c['d'], IG: c['IG'], g: c['g']}
    ft = sp.lambdify((TH, W), acc_true.subs(th.diff(t, 2), 0).subs(th.diff(t), W).subs(th, TH).subs(vals), 'math')
    y, tt, Nmin, fmax = [math.pi - 1e-6, 0.0], 0.0, 1e9, 0.0
    while y[0] > 0:
        a = ft(y[0], y[1])
        N = c['M'] * (c['g'] + c['d'] * (math.cos(y[0]) * y[1]**2 + math.sin(y[0]) * a))
        f = c['M'] * (c['R'] * a - c['d'] * (math.cos(y[0]) * a - math.sin(y[0]) * y[1]**2))
        Nmin, fmax = min(Nmin, N), max(fmax, abs(f) / N)
        y = rk4(lambda _t, s_: [s_[1], ft(s_[0], s_[1])], y, tt, 1e-4)
        tt += 1e-4
    r = Nmin / (c['M'] * c['g'])
    ok(abs(r - 0.81) < 0.005 and '0.81' in it['solution'], f'ME-05-799 仮定の確認：N の最小値 {r:.4f} Mg（解説の 0.81 Mg と一致，正なので跳ねない）')
    ok(0.195 < fmax < 0.21 and '0.21' in it['solution'], f'ME-05-799 仮定の確認：必要な |f|/N の最大 {fmax:.4f}（解説の約 0.20，μ≳0.21 で十分）')
    ok(it['level'] == 3, 'ME-05-799 level 3（査読の T=9 → 発展）')
    ok(abs(float(sp.log(3) / 2) - (float(ws.subs(vals)) / float(wc.subs(vals)))**2) < 1e-12, 'ME-05-799 (3) 円輪＋質点の例 ω_s²/ω_c² = ln3/2')


# ------------------------------------------------------------------ ME-02-387
def fountain(it):
    lam, v, g, H, a, al, be = sp.symbols('lambda v g H a alpha beta', positive=True)
    x, c = sp.symbols('x c', real=True)
    # 頂点の弧：上に凸な懸垂線 y = c - a cosh(x/a)。T' = T - λv² が d(T' t)/ds = λ g ŷ を満たす T' を求める
    y = c - a * sp.cosh(x / a)
    ds = sp.sqrt(1 + y.diff(x)**2)
    Tp = sp.Function('Tp')(x)
    tx, ty = 1 / ds, y.diff(x) / ds
    cand = -lam * g * a * sp.cosh(x / a)
    ex = sp.simplify((sp.diff(cand * tx, x) / ds))
    ey = sp.simplify((sp.diff(cand * ty, x) / ds) - lam * g)
    ok(sp.simplify(ex.rewrite(sp.exp)) == 0 and sp.simplify(ey.rewrite(sp.exp)) == 0,
       'ME-02-387 懸垂線の頂点弧で T\' = -λ g a cosh(x/a) が流れる鎖の式を満たす（頂点で T - λv² = -λ g a）')
    ok(sp.simplify(cand - lam * g * y + lam * g * c) == 0, 'ME-02-387 その弧に沿って T\' - λ g y が一定')
    # 定常な流れの収支：未知数 T0, Ttop, Tf, h1, V2(=v²)
    T0, Tt, Tf, h1, V2 = sp.symbols('T0 Ttop Tf h1 V2')
    eqs = [sp.Eq(T0 + al * lam * V2, lam * V2),                       # 拾い上げ：運動量の流れ
           sp.Eq(T0 - lam * V2 - 0, Tt - lam * V2 - lam * g * h1),     # 自由部分の不変量（拾い上げ直上 y=0 → 頂点 y=h1）
           sp.Eq(Tt - lam * V2, -lam * g * a),                         # 頂点の弧
           sp.Eq(Tf, be * lam * V2),                                   # 着地の直上
           sp.Eq(T0 - lam * V2 - lam * g * 0, Tf - lam * V2 - lam * g * (-H))]   # 拾い上げ（y=0）→ 着地の直上（y=-H）
    sol = sp.solve(eqs, [T0, Tt, Tf, h1, V2], dict=True)[0]
    names = [('α', 'alpha'), ('β', 'beta')]
    v_ans = to_sym(spec(it, 2, 'v'), names)
    h_ans = to_sym(spec(it, 2, 'h_1'), names)
    ha_ans = to_sym(spec(it, 2, 'h_1（曲率半径 a）'), names)
    ok(sp.simplify(sol[V2] - v_ans**2) == 0, 'ME-02-387 (2) v² = gH/(1-α-β)')
    ok(sp.simplify(sol[h1] - ha_ans) == 0, 'ME-02-387 (2) 曲率半径 a を入れた h_1')
    ok(sp.simplify(sol[h1].subs(a, 0) - h_ans) == 0, 'ME-02-387 (2) a→0 の h_1')
    sol0 = {k: sp.simplify(vv.subs(al, 0)) for k, vv in sol.items()}
    ok(sp.simplify(sol0[h1] + a) == 0, 'ME-02-387 (1) α=0 では h_1 = -a ≤ 0：縁より上に自由な弧をつくれない')
    ok(spec(it, 1, 'h_1') == '0' and sp.simplify(sol0[V2] - to_sym(spec(it, 1, 'v'), names)**2) == 0, 'ME-02-387 (1) h_1=0，v² = gH/(1-β)')
    # エネルギー：拾い上げと着地の散逸が負にならない条件
    vv = sp.sqrt(sol[V2])
    Dp = sp.simplify(sol[T0] * vv - lam * vv**3 / 2)
    Dl = sp.simplify(lam * vv**3 / 2 - sol[Tf] * vv)
    ok(sp.simplify(Dp - (sp.Rational(1, 2) - al) * lam * vv**3) == 0 and sp.simplify(Dl - (sp.Rational(1, 2) - be) * lam * vv**3) == 0,
       'ME-02-387 (2) 散逸 (1/2-α)λv³，(1/2-β)λv³ → α≤1/2，β≤1/2')
    ok(sp.simplify(Dp + Dl - lam * vv * g * H) == 0, 'ME-02-387 (2) 散逸の和 = 重力の仕事率 λ v g H')
    # (3) 棒の撃力：重心 V，角速度 W，撃力 JA, JB
    m, l = sp.symbols('m l', positive=True)
    V, W, JA, JB = sp.symbols('V W JA JB')
    s3 = sp.solve([sp.Eq(m * V, JA + JB), sp.Eq(m * l**2 / 12 * W, (JA - JB) * l / 2),
                   sp.Eq(V + l / 2 * W, v), sp.Eq(V - l / 2 * W, 0)], [V, W, JA, JB], dict=True)[0]
    ok(sp.simplify(s3[JA] - to_sym(spec(it, 3, '撃力 A'), [])) == 0 and sp.simplify(s3[JB] - to_sym(spec(it, 3, '撃力 B'), [])) == 0,
       'ME-02-387 (3) 撃力 J_A = mv/3，J_B = mv/6')
    J = sp.symbols('J', positive=True)
    vB_free = sp.simplify(J / m - l / 2 * (6 * J / (m * l)))
    ok(s3[JB].is_positive and vB_free.is_negative, 'ME-02-387 (3) 底が無ければ B は下へ動く（J_B>0 で底が押す）')


# ------------------------------------------------------------------ WV-01-253
def drycoulomb(it):
    data = [0.160, -0.074, 0.040, -0.014, 0.010]
    tau, gg = 0.500, 9.80

    def num(name, n):
        return float(re.match(r'[-+0-9.]+(?:e-?\d+)?', spec(it, n, name).strip().lstrip('≈').strip()).group(0))
    gam, w0, muk, xe = num('γ', 2), num('ω_0', 2), num('μ_k', 2), num('x_e', 2) * 1e-3
    # 前提の運動方程式を数値で解く：ẍ = -ω0²(x-xe) - 2γẋ - μk g sgn(ẋ)，折り返しで静止摩擦を判定
    def simulate(mus_ratio=1.5, nmax=12):
        xs, ts, x, t = [data[0]], [0.0], data[0], 0.0
        dt = 2e-5
        for _ in range(nmax):
            if w0**2 * abs(x - xe) <= mus_ratio * muk * gg:
                return xs, ts, True
            dirn = -1.0 if x > xe else 1.0
            y, started = [x, 0.0], False
            while True:
                yp = y
                y = rk4(lambda _t, s: [s[1], -w0**2 * (s[0] - xe) - 2 * gam * s[1] - muk * gg * dirn], y, t, dt)
                t += dt
                if y[1] * dirn > 0:
                    started = True
                elif started:
                    f = yp[1] / (yp[1] - y[1])
                    x = yp[0] + f * (y[0] - yp[0])
                    t = t - dt + f * dt
                    break
            xs.append(x)
            ts.append(t)
        return xs, ts, False
    xs, ts, stopped = simulate()
    err = max(abs(a - b) for a, b in zip(xs[:5], data)) * 1e3
    ok(err < 0.3, f'WV-01-253 (2) 答えの丸めた γ,ω0,μk,xe で運動方程式を解くと x0..x4 を再現（最大のずれ {err:.3f} mm．丸めの影響）')
    halfs = [b - a for a, b in zip(ts, ts[1:])]
    ok(all(abs(h - tau) < 2e-3 for h in halfs[:4]), f'WV-01-253 (2) 折り返しの間隔 ≈ τ（{[round(h, 4) for h in halfs[:4]]}）')
    nmore = len(xs) - 5            # x4 の後に速度 0 になる点の数（最後は停止点）
    ok(stopped and nmore - 1 == int(spec(it, 3, '折り返しの回数')), f'WV-01-253 (3) x4 の後 速度 0 の点 {nmore} 個，折り返し {nmore - 1} 回（答え {spec(it, 3, "折り返しの回数")}）')
    stop_ans = float(spec(it, 3, '停止位置').strip().lstrip('≈')) * 1e-3
    ok(abs(xs[-1] - stop_ans) < 2e-4, f'WV-01-253 (3) 停止位置 {xs[-1] * 1e3:.3f} mm（答え {stop_ans * 1e3} mm）')
    # 厳密な値（γ=ln2/τ 等）でも同じ（丸めの影響が小さい）
    gam, w0 = math.log(2) / tau, math.hypot(math.pi / tau, math.log(2) / tau)
    muk = 1e-3 * w0**2 / gg
    xs2, _, _ = simulate()
    ok(max(abs(a - b) for a, b in zip(xs2[:5], data)) < 1e-5, 'WV-01-253 (2) 丸めない値では x0..x4 を 0.01 mm 以内で再現')
    ok(abs(xs2[-1] - stop_ans) < 1e-5 and len(xs2) == len(xs), 'WV-01-253 (3) 丸めない値でも停止位置・回数が同じ')

    scan(it, [v * 1e3 for v in data], tau, gg)


def scan(it, data, tau, gg, err=0.1):
    """データ（mm）と整合する (q, x_e, A0, δ) をすべて調べる。q を固定すると x_n = x_e + (-1)^n A_n は (x_e, A0, δ) の 1 次式なので，
    |x_n - data_n| ≤ err を満たす組は凸多面体。各量（とその 1 次式）の最大・最小は頂点でとられるので，q を細かく動かして頂点を列挙する"""
    import itertools
    n = len(data)

    def rows(q):
        return [[1.0, (-1)**k * q**k, -(-1)**k * (1 + q) * sum(q**j for j in range(k))] for k in range(n)]

    def solve(A, b):
        m = len(A)
        Mx = [list(A[i]) + [b[i]] for i in range(m)]
        for c in range(m):
            p = max(range(c, m), key=lambda r_: abs(Mx[r_][c]))
            if abs(Mx[p][c]) < 1e-12:
                return None
            Mx[c], Mx[p] = Mx[p], Mx[c]
            for r_ in range(m):
                if r_ != c:
                    f = Mx[r_][c] / Mx[c][c]
                    Mx[r_] = [x - f * y for x, y in zip(Mx[r_], Mx[c])]
        return [Mx[i][m] / Mx[i][i] for i in range(m)]

    def vertices(q, e, dims):
        R_ = [r_[:dims] for r_ in rows(q)]
        cons = [(R_[k], data[k] + sgn * e) for k in range(n) for sgn in (1, -1)]
        out = []
        for tri in itertools.combinations(cons, dims):
            x = solve([c[0] for c in tri], [c[1] for c in tri])
            if x and all(abs(sum(a * b for a, b in zip(R_[k], x)) - data[k]) <= e + 1e-9 for k in range(n)):
                out.append(x)
        return out
    qs = [i / 2000 for i in range(1, 2000)]
    # (1) 粘性だけ（δ=0）：誤差を 5 倍（±0.5 mm）に広げても整合する (q, x_e, A0) が無い
    ok(not any(vertices(q, 5 * err, 2) for q in qs), 'WV-01-253 (1) 粘性だけ：±0.5 mm（誤差の 5 倍）でも 5 点に合う q, x_e, A0 が無い')
    ok(not vertices(1.0, 5 * err, 3), 'WV-01-253 (1) 摩擦だけ（q=1）：±0.5 mm でも 5 点に合う x_e, A0, δ が無い')
    V = [(q, *v) for q in qs for v in vertices(q, err, 3)]
    ok(len(V) > 20, f'WV-01-253 (2) 両方のモデルでは ±0.1 mm で整合する組がある（頂点 {len(V)} 個）')
    rng = lambda xs: (min(xs), max(xs))  # noqa: E731
    q_, xe_, d_ = rng([v[0] for v in V]), rng([v[1] for v in V]), rng([v[3] for v in V])
    G, Wn, MU = [], [], []
    for (q, xe, A0, dl) in V:
        for t_ in (tau - 0.002, tau, tau + 0.002):
            gm = -math.log(q) / t_
            w = math.hypot(math.pi / t_, gm)
            G.append(gm), Wn.append(w), MU.append(dl * 1e-3 * w**2 / gg)
    near = lambda a, b, tol: abs(a - b) <= tol  # noqa: E731
    claims = [('q', q_, (0.498, 0.502), 0.0006), ('δ [mm]', d_, (0.90, 1.10), 0.006), ('x_e [mm]', xe_, (2.90, 3.10), 0.006),
              ('γ', rng(G), (1.37, 1.40), 0.006), ('ω_0', rng(Wn), (6.41, 6.46), 0.006), ('μ_k', rng(MU), (3.8e-3, 4.7e-3), 0.06e-3)]
    for name, got, want, tol in claims:
        ok(near(got[0], want[0], tol) and near(got[1], want[1], tol),
           f'WV-01-253 (2) 誤差の範囲 {name}：{got[0]:.4g}〜{got[1]:.4g}（解答 {want[0]}〜{want[1]}）')
    ok('0.498' in it['answer'] and '3.8' in it['answer'] and '4.7' in it['answer'], 'WV-01-253 (2) 解答に誤差の範囲が書いてある')
    # (3) 整合するすべての組で：x0..x4 では動き，x5 で折り返し，x6 で止まる（μs = 1.5 μk）
    res, x5s, x6s = [], [], []
    for (q, xe, A0, dl) in V:
        A = [A0]
        for _ in range(7):
            A.append(q * A[-1] - (1 + q) * dl)
        moves = [A[k] > 1.5 * dl for k in range(6)]
        res.append(all(moves) and abs(A[6]) <= 1.5 * dl)
        x5s.append(xe - A[5])
        x6s.append(xe + A[6])
    ok(all(res), f'WV-01-253 (3) 整合する頂点 {len(V)} 個すべてで「x5 で折り返し 1 回，x6 で停止」')
    ok(min(x6s) > 2.25 and max(x6s) < 2.75 and min(x5s) > 0.65 and max(x5s) < 1.35,
       f'WV-01-253 (3) x5 = {min(x5s):.2f}〜{max(x5s):.2f} mm，x6 = {min(x6s):.2f}〜{max(x6s):.2f} mm（解答 0.7〜1.3，2.3〜2.7）')


def main():
    items = load()
    convert(items)
    katex(items)
    by = {it['id']: it for it in items}
    rolling(by['ME-05-799'])
    fountain(by['ME-02-387'])
    drycoulomb(by['WV-01-253'])
    print()
    if FAILS:
        print(f'✗ {len(FAILS)} 件の失敗')
        sys.exit(1)
    print('✓ すべて通過')


if __name__ == '__main__':
    main()
