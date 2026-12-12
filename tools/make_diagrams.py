#!/usr/bin/env python3
"""物理図（模式図）を式から描いて content/diagrams/*.svg と content/diagrams.json を作る（docs/SPINOZA_CONTENT_ROADMAP.md §3）

    python3 tools/make_diagrams.py           書き出す
    python3 tools/make_diagrams.py --check   書き出したものと一致するかだけ確かめる（テスト用）

図は手で描かず、ここに書いた式（等温線・断熱線・波動関数・分散関係・電気力線の数値積分など）から座標を計算する。
色は CSS の変数（--ink・--primary など）と currentColor で指定し、明るい画面と暗い画面の両方で読めるようにする。
文字は SVG の text（数式の組版はしない）。外部の参照・スクリプトは入れない。

各図の情報（content/diagrams.json、schema spinoza.diagrams/1）：
  id・type（図の種類）・title・caption・vars（記号と意味）・method（作り方）・source（出典。自作）・license・
  status（draft／auto-checked／physics-reviewed）・problems（関連問題）・techniques（関連する解法カード）・concepts（物理概念。層ができてから）
"""
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / 'content' / 'diagrams'

INK = 'var(--ink, #1d2b29)'
SUB = 'var(--ink-2, #4b5d59)'
ACC = 'var(--primary, #0b7565)'
BAD = 'var(--bad-ink, #b8382c)'
LINE = 'var(--line, #d4e2de)'


# 矢印の先（色ごと。context-stroke はブラウザによって効かないので使わない）
ARROW = {INK: 'ink', SUB: 'sub', ACC: 'acc', BAD: 'bad'}
MARKERS = ''.join(f'<marker id="ah-{k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
                  f'<path d="M0 0L10 5L0 10z" style="fill:{c};stroke:none"/></marker>' for c, k in ARROW.items())


def f(x):
    return f'{x:.1f}'.rstrip('0').rstrip('.')


def to_style(markup):
    """stroke・fill の属性に var(--…) を書いた要素は、style のプロパティに移す（属性の中の var() はブラウザによって効かない）"""
    def fix(m):
        tag = m.group(0)
        props = []
        for k in ('stroke', 'fill'):
            mm = re.search(rf' {k}="(var\([^"]*\))"', tag)
            if mm:
                props.append(f'{k}:{mm.group(1)}')
                tag = tag.replace(mm.group(0), '')
        if props:
            tag = re.sub(r'(/?>)$', f' style="{";".join(props)}"' + r'\1', tag)
        return tag
    return re.sub(r'<[a-z]+\b[^<>]*>', fix, markup)


def svg(w, h, body, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="{title}" '
            f'font-family="system-ui, sans-serif" font-size="12" fill="none" stroke-linecap="round" stroke-linejoin="round">'
            f'<defs>{MARKERS}</defs>{to_style(body)}</svg>\n')


def line(x1, y1, x2, y2, color=INK, w=1.5, arrow=False, dash=None):
    return (f'<line x1="{f(x1)}" y1="{f(y1)}" x2="{f(x2)}" y2="{f(y2)}" stroke="{color}" stroke-width="{w}"'
            + (f' stroke-dasharray="{dash}"' if dash else '') + (f' marker-end="url(#ah-{ARROW[color]})"' if arrow else '') + '/>')


def path(pts, color=INK, w=1.5, dash=None, close=False, fill='none', arrow=False):
    d = 'M' + ' L'.join(f'{f(x)} {f(y)}' for x, y in pts) + (' Z' if close else '')
    return (f'<path d="{d}" stroke="{color}" stroke-width="{w}" fill="{fill}"' + (f' stroke-dasharray="{dash}"' if dash else '')
            + (f' marker-end="url(#ah-{ARROW[color]})"' if arrow else '') + '/>')


def text(x, y, s, color=INK, anchor='middle', size=12, italic=False):
    return (f'<text x="{f(x)}" y="{f(y)}" fill="{color}" stroke="none" text-anchor="{anchor}" font-size="{size}"'
            + (' font-style="italic"' if italic else '') + f'>{s}</text>')


# ---------------------------------------------------------------- 1. 斜面上の物体の自由物体図
def incline():
    th = math.radians(25)
    B = (300, 170)
    L = 280
    C = (B[0] - L, B[1] - L * math.tan(th))
    u = ((C[0] - B[0]) / math.hypot(C[0] - B[0], C[1] - B[1]), (C[1] - B[1]) / math.hypot(C[0] - B[0], C[1] - B[1]))  # 斜面を上る向き
    n = (-u[1], u[0]) if -u[1] * 0 + u[0] * -1 < 0 else (u[1], -u[0])
    n = (math.sin(th), -math.cos(th))   # 斜面から外向きの法線（画面の y は下向き）
    P = (B[0] + u[0] * 150, B[1] + u[1] * 150)
    s = 34
    Q = (P[0] + n[0] * s / 2, P[1] + n[1] * s / 2)
    g = 62
    b = [path([(B[0] - L, B[1]), B, C], INK, 1.5, close=True, fill='var(--surface-2, #f4f8f7)'),
         f'<rect x="{f(Q[0] - s / 2)}" y="{f(Q[1] - s / 2)}" width="{s}" height="{s}" fill="var(--surface, #fff)" stroke="{INK}" stroke-width="1.5" '
         f'transform="rotate({math.degrees(th):.1f} {f(Q[0])} {f(Q[1])})"/>',
         text(Q[0], Q[1] + 4, 'm', INK, italic=True)]
    # 重力とその分解（破線）
    b += [line(*Q, Q[0], Q[1] + g, ACC, 2, True), text(Q[0] + 8, Q[1] + g + 4, 'mg', ACC, 'start', italic=True)]
    a1 = (-u[0] * g * math.sin(th), -u[1] * g * math.sin(th))
    a2 = (-n[0] * g * math.cos(th), -n[1] * g * math.cos(th))
    b += [line(*Q, Q[0] + a1[0], Q[1] + a1[1], ACC, 1.2, True, '4 3'), line(*Q, Q[0] + a2[0], Q[1] + a2[1], ACC, 1.2, True, '4 3'),
          text(Q[0] + a1[0] + 6, Q[1] + a1[1] - 4, 'mg sinθ', SUB, 'start', 11),
          text(Q[0] + a2[0] - 6, Q[1] + a2[1] + 2, 'mg cosθ', SUB, 'end', 11)]
    # 垂直抗力・摩擦
    b += [line(*Q, Q[0] + n[0] * 58, Q[1] + n[1] * 58, INK, 2, True), text(Q[0] + n[0] * 58 + 8, Q[1] + n[1] * 58, 'N', INK, 'start', italic=True),
          line(Q[0] + u[0] * 17, Q[1] + u[1] * 17, Q[0] + u[0] * 62, Q[1] + u[1] * 62, BAD, 2, True),
          text(Q[0] + u[0] * 62 - 4, Q[1] + u[1] * 62 - 6, 'f', BAD, 'end', italic=True)]
    # 角 θ
    r = 34
    b += [f'<path d="M{f(B[0] - r)} {f(B[1])} A{r} {r} 0 0 1 {f(B[0] - r * math.cos(th))} {f(B[1] - r * math.sin(th))}" stroke="{SUB}" stroke-width="1.2"/>',
          text(B[0] - r - 10, B[1] - 6, 'θ', SUB, italic=True)]
    return svg(320, 190, ''.join(b), '斜面上の物体に働く力'), {
        'type': 'mechanics', 'title': '斜面上の物体に働く力（自由物体図）',
        'caption': '物体だけを切り出し、外から働く力（重力・垂直抗力・摩擦）をすべて描く。重力は斜面に沿う成分と垂直な成分に分けて考える（破線）。摩擦の向きは、物体がすべろうとする向きの逆（ここでは下にすべろうとする場合）。',
        'vars': [['m', '物体の質量'], ['g', '重力加速度'], ['θ', '斜面の傾き'], ['N', '垂直抗力'], ['f', '摩擦力（静止摩擦なら f ≤ μN）']],
        'problems': ['ME-02-027', 'ME-01-047'], 'techniques': ['free-body', 'equation-of-motion']}


# ---------------------------------------------------------------- 2. 接地導体平面と鏡像電荷
def image_plane():
    W, H, y0 = 320, 230, 130          # 導体面は y = y0
    q = (160, 70)
    im = (160, 2 * y0 - q[1])

    def E(x, y):
        ex = ey = 0.0
        for (cx, cy), s in ((q, 1), (im, -1)):
            dx, dy = x - cx, y - cy
            r3 = (dx * dx + dy * dy) ** 1.5 + 1e-9
            ex += s * dx / r3
            ey += s * dy / r3
        return ex, ey
    b = []
    for k in range(16):
        a = 2 * math.pi * (k + 0.5) / 16
        x, y = q[0] + 7 * math.cos(a), q[1] + 7 * math.sin(a)
        pts = [(x, y)]
        for _ in range(900):
            ex, ey = E(x, y)
            m = math.hypot(ex, ey)
            x, y = x + 1.5 * ex / m, y + 1.5 * ey / m
            if y >= y0:
                # 面に着いた点まで線形に詰める
                pts.append((x, y0))
                break
            if not (-10 < x < W + 10 and -10 < y < H):
                break
            pts.append((x, y))
        b.append(path(pts[::3] + [pts[-1]], ACC, 1.1))
    # 鏡像の側（導体の中。実際の場は無い）
    b += [f'<rect x="0" y="{y0}" width="{W}" height="{H - y0}" fill="var(--surface-2, #f4f8f7)" stroke="none"/>',
          line(0, y0, W, y0, INK, 2)]
    b += [line(x, y0 + 2, x - 8, y0 + 12, SUB, 1) for x in range(12, W, 16)]
    b += [f'<circle cx="{q[0]}" cy="{q[1]}" r="7" fill="{ACC}" stroke="none"/>', text(q[0] + 14, q[1] - 8, '+q', ACC, 'start'),
          f'<circle cx="{im[0]}" cy="{im[1]}" r="7" fill="none" stroke="{SUB}" stroke-width="1.5" stroke-dasharray="3 2"/>',
          text(im[0] + 14, im[1] + 4, '−q（鏡像：実在しない）', SUB, 'start', 11),
          line(40, q[1], 40, y0, SUB, 1, False, '3 3'), text(34, (q[1] + y0) / 2 + 4, 'd', SUB, 'end', italic=True),
          line(40, y0, 40, im[1], SUB, 1, False, '3 3'), text(34, (y0 + im[1]) / 2 + 4, 'd', SUB, 'end', italic=True),
          text(W - 8, y0 - 8, '接地導体（電位 0）', INK, 'end', 11)]
    return svg(W, H, ''.join(b), '接地した導体平面と鏡像電荷'), {
        'type': 'field', 'title': '接地した導体平面の上の点電荷と鏡像電荷',
        'caption': '電気力線は +q と鏡像 −q の場の和を数値積分して描いた。導体面ではどの電気力線も面に垂直に入る（面が等電位）。導体の上側の場は、導体を取り去って −q を置いた場と同じになる（解の一意性）。',
        'vars': [['q', '点電荷'], ['d', '導体面からの距離'], ['−q', '鏡像電荷（面に対して対称な位置）']],
        'problems': ['EM-01-151', 'EM-02-059'], 'techniques': ['image-method', 'boundary-conditions']}


# ---------------------------------------------------------------- 3. 2 質点・3 ばねの基準振動
def two_mass_modes():
    W, H = 320, 200

    def spring(x1, x2, y, n=7):
        pts = [(x1, y)]
        L = x2 - x1
        for i in range(1, 2 * n):
            pts.append((x1 + 6 + (L - 12) * i / (2 * n), y + (7 if i % 2 else -7)))
        pts += [(x2 - 6, y), (x2, y)]
        return path([(x1, y), (x1 + 6, y)] + pts[1:], SUB, 1.3)

    def row(y, signs, label):
        b = [line(20, y - 22, 20, y + 22, INK, 2), line(300, y - 22, 300, y + 22, INK, 2)]
        b += [line(20, y + 22 - i * 8, 14, y + 16 - i * 8, SUB, 1) for i in range(6)]
        b += [line(300, y + 22 - i * 8, 306, y + 16 - i * 8, SUB, 1) for i in range(6)]
        xs = [110, 210]
        b += [spring(20, xs[0] - 13, y), spring(xs[0] + 13, xs[1] - 13, y), spring(xs[1] + 13, 300, y)]
        for x, sgn in zip(xs, signs):
            b += [f'<rect x="{x - 13}" y="{y - 13}" width="26" height="26" rx="3" fill="var(--surface, #fff)" stroke="{INK}" stroke-width="1.5"/>',
                  text(x, y + 4, 'm', INK, italic=True),
                  line(x, y - 22, x + 26 * sgn, y - 22, ACC, 2, True)]
        b.append(text(160, y + 40, label, INK, 'middle', 12))
        return b
    b = row(55, [1, 1], '同位相：中央のばねは伸び縮みしない　ω₁ = √(k/m)') + row(145, [1, -1], '逆位相：中央のばねが 2 倍伸び縮みする　ω₂ = √(3k/m)')
    b += [text(65, 40, 'k', SUB, italic=True), text(160, 40, 'k', SUB, italic=True), text(255, 40, 'k', SUB, italic=True)]
    return svg(W, H + 10, ''.join(b), '2 質点・3 ばねの基準振動'), {
        'type': 'mode', 'title': '2 質点・3 ばねの基準振動（同位相と逆位相）',
        'caption': '壁—ばね k—質点 m—ばね k—質点 m—ばね k—壁。運動方程式 $M\\ddot{x}=-Kx$ の固有値問題を解くと、2 つの基準振動は同位相（ω₁²=k/m）と逆位相（ω₂²=3k/m）。矢印は各質点の変位の向き。どんな運動もこの 2 つの重ね合わせ。',
        'vars': [['m', '質点の質量'], ['k', 'ばね定数'], ['ω₁, ω₂', '基準振動の角振動数']],
        'problems': ['PM-03-057', 'PM-02-002'], 'techniques': ['normal-modes', 'symmetry-reduction']}


# ---------------------------------------------------------------- 4. 理想気体のカルノーサイクル（p-V 図）
def carnot():
    W, H = 320, 220
    g = 5 / 3
    TH, TL = 2.0, 1.0
    VA, VB = 1.0, 3.0
    VC = VB * (TH / TL) ** (1 / (g - 1))
    VD = VA * (TH / TL) ** (1 / (g - 1))
    X = lambda V: 46 + (V - 0.5) / (9.0 - 0.5) * 250    # noqa: E731
    Y = lambda p: 190 - p / 2.2 * 165                   # noqa: E731
    iso = lambda T, v1, v2: [(X(v1 + (v2 - v1) * i / 60), Y(T / (v1 + (v2 - v1) * i / 60))) for i in range(61)]   # noqa: E731
    pA = TH / VA

    def adi(v1, v2):   # p V^γ = 一定（A または B を通る）
        c = (TH / (VA if v1 in (VA, VD) else VB)) * (VA if v1 in (VA, VD) else VB) ** g
        return [(X(v1 + (v2 - v1) * i / 60), Y(c / (v1 + (v2 - v1) * i / 60) ** g)) for i in range(61)]
    AB, BC, CD, DA = iso(TH, VA, VB), adi(VB, VC), iso(TL, VC, VD), adi(VD, VA)
    loop = AB + BC + CD + DA
    b = [path(loop, 'none', 0, close=True, fill='var(--primary-soft, rgba(11,117,101,.12))'),
         line(46, 190, 300, 190, INK, 1.5, True), line(46, 190, 46, 14, INK, 1.5, True),
         text(304, 194, 'V', INK, 'start', italic=True), text(46, 10, 'p', INK, 'middle', italic=True)]
    for seg, col in ((AB, ACC), (BC, INK), (CD, ACC), (DA, INK)):
        b.append(path(seg, col, 2))
        m = len(seg) // 2
        b.append(line(*seg[m - 2], *seg[m + 1], col, 2, True))
    # 外側に延ばした等温線（薄く）
    b += [path(iso(TH, 0.95, 8.8), LINE, 1, '3 3'), path(iso(TL, 0.48, 8.8), LINE, 1, '3 3')]
    pts = {'A': (VA, TH / VA), 'B': (VB, TH / VB), 'C': (VC, TL / VC), 'D': (VD, TL / VD)}
    off = {'A': (-8, -4), 'B': (8, -4), 'C': (6, -8), 'D': (-8, 14)}
    for k, (v, p) in pts.items():
        b += [f'<circle cx="{f(X(v))}" cy="{f(Y(p))}" r="3" fill="{INK}" stroke="none"/>', text(X(v) + off[k][0], Y(p) + off[k][1], k, INK, 'middle')]
    b += [text(X(2.0) + 8, Y(TH / 2.0) - 12, '等温 T_H（吸熱 Q_H）', ACC, 'start', 11),
          text(X(6.0), Y(TL / 6.0) + 24, '等温 T_L（放熱 Q_L）', ACC, 'middle', 11),
          text(X(5.6) + 4, Y(0.5) - 6, '断熱', INK, 'start', 11), text(X(1.9) - 6, Y(0.75) + 8, '断熱', INK, 'end', 11),
          text(X(3.6), Y(0.52), 'W', ACC, 'middle', 13, True)]
    assert abs(pA - 2.0) < 1e-12
    return svg(W, H, ''.join(b), 'カルノーサイクルの p-V 図'), {
        'type': 'thermo-cycle', 'title': '理想気体のカルノーサイクル（p-V 図）',
        'caption': '単原子理想気体（γ=5/3）で、等温線 pV=nRT と断熱線 pV^γ=一定 を計算して描いた（T_H=2T_L、V_B=3V_A）。A→B（等温膨張・吸熱）→C（断熱膨張）→D（等温圧縮・放熱）→A（断熱圧縮）。囲まれた面積が 1 周でした仕事 W=Q_H−Q_L、効率は 1−T_L/T_H。実際の比で描くと、ループは細長くなる（教科書の図はふつう誇張している）。',
        'vars': [['p, V', '圧力と体積'], ['T_H, T_L', '高温・低温の熱源の温度（ここでは T_H=2T_L）'], ['W', '1 周で外にした仕事'], ['Q_H, Q_L', '吸収した熱・放出した熱']],
        'problems': ['TD-02-047', 'TD-02-008'], 'techniques': ['first-law-thermo']}


# ---------------------------------------------------------------- 5. 無限に深い井戸のエネルギー準位と波動関数
def infinite_well():
    W, H = 320, 220
    x0, x1 = 90, 250
    base = {1: 182, 2: 137, 3: 62}   # E_n ∝ n²（1:4:9 を縦に比例させた）
    E1 = 15
    for n in base:
        base[n] = 197 - n * n * E1
    b = [line(x0, 20, x0, 200, INK, 2.5), line(x1, 20, x1, 200, INK, 2.5), line(x0, 200, x1, 200, INK, 1.5),
         text(x0, 214, 'x = 0', SUB, 'middle', 11), text(x1, 214, 'x = L', SUB, 'middle', 11),
         text(x0 - 6, 30, 'V = ∞', SUB, 'end', 11), text(x1 + 6, 30, 'V = ∞', SUB, 'start', 11)]
    for n, y in base.items():
        b.append(line(x0, y, x1, y, LINE, 1, False, '4 3'))
        pts = [(x0 + (x1 - x0) * i / 120, y - 13 * math.sin(n * math.pi * i / 120)) for i in range(121)]
        b += [path(pts, ACC, 1.8), text(x1 + 8, y + 4, f'n = {n}　E = {n * n}E₁' if n > 1 else 'n = 1　E₁', INK, 'start', 11)]
    b.append(text(160, 14, 'ψ(0) = ψ(L) = 0 → kₙ = nπ/L', SUB, 'middle', 11))
    return svg(W + 30, H + 4, ''.join(b), '無限に深い井戸の準位と波動関数'), {
        'type': 'potential', 'title': '無限に深い井戸のエネルギー準位と波動関数',
        'caption': '境界条件 ψ(0)=ψ(L)=0 から kₙ=nπ/L、ψₙ ∝ sin(nπx/L)、Eₙ = n²π²ħ²/(2mL²) = n²E₁。各波動関数は自分の準位の高さに描いた（縦軸のエネルギーは 1:4:9 に比例。波動関数の振幅は任意）。節の数は n−1。',
        'vars': [['L', '井戸の幅'], ['n', '量子数（1, 2, 3, …）'], ['E₁', '基底状態のエネルギー π²ħ²/(2mL²)'], ['ψₙ', 'n 番目の固有関数']],
        'problems': ['QM-01-001', 'QM-01-087'], 'techniques': ['boundary-conditions', 'separation-of-variables']}


# ---------------------------------------------------------------- 6. 1 次元単原子鎖の分散関係
def chain_dispersion():
    W, H = 320, 210
    X = lambda ka: 160 + ka / math.pi * 125     # noqa: E731
    Y = lambda w: 180 - w * 140                  # ω/ω_max
    pts = [(X(-math.pi + 2 * math.pi * i / 200), Y(abs(math.sin((-math.pi + 2 * math.pi * i / 200) / 2)))) for i in range(201)]
    b = [line(20, 180, 304, 180, INK, 1.5, True), line(160, 192, 160, 18, INK, 1.5, True),
         text(308, 184, 'k', INK, 'start', italic=True), text(160, 13, 'ω', INK, 'middle', italic=True),
         path(pts, ACC, 2),
         line(X(-math.pi), 180, X(-math.pi), 30, SUB, 1, False, '3 3'), line(X(math.pi), 180, X(math.pi), 30, SUB, 1, False, '3 3'),
         text(X(-math.pi), 196, '−π/a', SUB, 'middle', 11), text(X(math.pi), 196, 'π/a', SUB, 'middle', 11),
         line(X(-math.pi) - 4, Y(1), X(math.pi) + 4, Y(1), LINE, 1, False, '2 3'), text(26, Y(1) + 4, 'ω_max', SUB, 'start', 11),
         # 長波長の接線 ω = c|k|（c = a√(K/m)）
         line(160, 180, X(0.9 * math.pi), Y(0.45), INK, 1.2, False, '5 3'),
         text(X(0.78 * math.pi), Y(0.1), 'ω ≈ c|k|（音速 c）', INK, 'middle', 11),
         text(X(math.pi) - 4, Y(1) - 8, 'v_g = 0', BAD, 'end', 11)]
    return svg(W + 8, H, ''.join(b), '1 次元単原子鎖の分散関係'), {
        'type': 'wave', 'title': '1 次元単原子鎖の分散関係',
        'caption': 'ω(k) = ω_max|sin(ka/2)|、ω_max = 2√(K/m) を計算して描いた。長波長（k→0）では傾き（群速度）が音速 c = a√(K/m)。ブリルアン帯の端 k=±π/a では傾きが 0（v_g=0、定在波）。',
        'vars': [['K', 'ばね定数'], ['m', '原子の質量'], ['a', '原子の間隔'], ['v_g', '群速度 dω/dk']],
        'problems': ['SS-02-001', 'SS-02-009'], 'techniques': ['group-velocity', 'normal-modes']}


# ---------------------------------------------------------------- 7. 時空図（ミンコフスキー図）と動く系の軸
def spacetime():
    W, H = 300, 260
    O = (150, 140)
    s = 110
    beta = 0.5
    b = [line(O[0] - s, O[1], O[0] + s + 8, O[1], INK, 1.5, True), line(O[0], O[1] + s - 10, O[0], O[1] - s - 8, INK, 1.5, True),
         text(O[0] + s + 12, O[1] + 4, 'x', INK, 'start', italic=True), text(O[0], O[1] - s - 12, 'ct', INK, 'middle', italic=True),
         line(O[0] - s, O[1] + s, O[0] + s, O[1] - s, SUB, 1, False, '4 3'), line(O[0] + s, O[1] + s, O[0] - s, O[1] - s, SUB, 1, False, '4 3'),
         text(O[0] + s - 2, O[1] - s + 14, '光', SUB, 'end', 11)]
    # 動く系の軸：ct' 軸は x = βct、x' 軸は ct = βx
    b += [line(O[0] - beta * 90, O[1] + 90, O[0] + beta * 110, O[1] - 110, ACC, 2, True), text(O[0] + beta * 110 + 6, O[1] - 110, "ct'", ACC, 'start', 12, True),
          line(O[0] - 90, O[1] + beta * 90, O[0] + 110, O[1] - beta * 110, ACC, 2, True), text(O[0] + 114, O[1] - beta * 110, "x'", ACC, 'start', 12, True)]
    # 不変双曲線 (ct)² − x² = 1（目盛りの較正）。単位長さ 60px
    u = 60
    hyp = [(O[0] + u * math.sinh(t), O[1] - u * math.cosh(t)) for t in [i / 40 - 1.1 for i in range(89)]]
    b.append(path(hyp, BAD, 1.2, '2 2'))
    g = 1 / math.sqrt(1 - beta * beta)
    b += [f'<circle cx="{f(O[0])}" cy="{f(O[1] - u)}" r="3" fill="{INK}" stroke="none"/>',
          f'<circle cx="{f(O[0] + u * g * beta)}" cy="{f(O[1] - u * g)}" r="3" fill="{ACC}" stroke="none"/>',
          text(O[0] - 6, O[1] - u + 4, 'ct=1', INK, 'end', 11), text(O[0] + u * g * beta + 6, O[1] - u * g - 2, "ct'=1", ACC, 'start', 11),
          text(O[0] - 100, O[1] - u * 1.62 + 30, '(ct)²−x²=1', BAD, 'start', 11)]
    return svg(W, H, ''.join(b), '時空図と動く系の座標軸'), {
        'type': 'spacetime', 'title': '時空図（ミンコフスキー図）と動く系の座標軸',
        'caption': '速さ v=0.5c で動く系の ct′ 軸（x=βct）と x′ 軸（ct=βx）は、光の世界線（45°）について対称に傾く。目盛りは不変双曲線 (ct)²−x²=1 との交点で決まる（ct′=1 の点は ct=γ、x=γβ）。x′ 軸に平行な線が、動く系での同時刻。',
        'vars': [['β', 'v/c（ここでは 0.5）'], ['γ', '1/√(1−β²)'], ["ct', x'", '動く系の座標']],
        'problems': ['SR-01-010', 'SR-01-006'], 'techniques': ['lorentz-invariants']}


MAKERS = [('fbd-incline', incline), ('image-charge-plane', image_plane), ('modes-two-mass', two_mass_modes), ('carnot-pv', carnot),
          ('infinite-well-levels', infinite_well), ('dispersion-1d-chain', chain_dispersion), ('minkowski-boost', spacetime)]


def build():
    items, files = [], {}
    for did, mk in MAKERS:
        s, meta = mk()
        files[f'{did}.svg'] = s
        items.append({'id': did, **meta, 'file': f'diagrams/{did}.svg', 'method': 'tools/make_diagrams.py で式から計算して描いた（手描きではない）',
                      'source': '自作', 'license': 'own', 'status': 'auto-checked', 'concepts': []})
    doc = {'schema': 'spinoza.diagrams/1',
           'note': '物理図（模式図）。tools/make_diagrams.py が式から生成する。status は人が確認するまで auto-checked（自動の検査が通っただけ）。',
           'diagrams': items}
    return doc, files


def files_by_id(doc, files):
    return {d['id']: files[Path(d['file']).name] for d in doc['diagrams'] if Path(d['file']).name in files}


def main():
    doc, files = build()
    out = json.dumps(doc, ensure_ascii=False, indent=1) + '\n'
    if '--check' in sys.argv:
        bad = [n for n, s in files.items() if not (DIR / n).exists() or (DIR / n).read_text(encoding='utf-8') != s]
        if (ROOT / 'content' / 'diagrams.json').read_text(encoding='utf-8') != out:
            bad.append('diagrams.json')
        if bad:
            sys.exit(f'物理図が生成したものと違う：{bad} → python3 tools/make_diagrams.py')
        # 参照先と SVG の検査（正規のデータに対して）
        sys.path.insert(0, str(ROOT / 'tools'))
        from build_app_data import diagram_errors
        pids = {e['id'] for e in json.loads((ROOT / 'data' / 'index.json').read_text(encoding='utf-8'))['problems']}
        tids = {t['id'] for t in json.loads((ROOT / 'content' / 'techniques.json').read_text(encoding='utf-8'))['techniques']}
        errs = diagram_errors(doc, files_by_id(doc, files), pids, tids)
        if errs:
            sys.exit('\n'.join(errs))
        print(f'物理図 {len(files)}枚：生成したものと一致')
        return
    DIR.mkdir(parents=True, exist_ok=True)
    for n, s in files.items():
        (DIR / n).write_text(s, encoding='utf-8')
    (ROOT / 'content' / 'diagrams.json').write_text(out, encoding='utf-8')
    print(f'物理図 {len(files)}枚を書きました')


if __name__ == '__main__':
    main()
