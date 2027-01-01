#!/usr/bin/env python3
"""v0.18 監査の標本で見つかった「解説の行間」の補完案 → drafts/solutions/V018-GAPS.json

    python3 new/src_gap_drafts.py

既存の問題（content/）は変えない。人の確認のあとで反映する（docs/SPINOZA_SOLUTION_QUALITY.md §5 の手順）。AI（Claude）の下書き。
"""
import json
from pathlib import Path

ITEMS = [
 dict(id='AM-05-005',
      gaps=['J_θ の積分を「留数計算が標準的」「数値積分で確認した」として結果だけ示している（院試難関の核心の計算が抜けている）',
            'J_r の「標準積分」を導出なしで使っている', '(4) の「3 つの振動数が等しい」ことが軌道が閉じる理由になる論理が 1 文だけ'],
      flags=[{'kind': '問題文', 'text': '(4) の問題文が「3 つの振動数はすべて等しい」と結論を与えている．導かせる形（「3 つの振動数の関係を求め，その物理的な意味を述べよ」）にすると難易度に見合う．'}],
      checks=['J_θ・J_r を mpmath の数値積分で照合（α2=2, α3=0.7・A=−0.5, B=1, C=0.6 で 15 桁一致）'],
      solution=r"""【問題の整理】特性関数 $W$ の各項から作用変数 $J_\theta,J_r$ を計算し，エネルギーを作用変数で表して振動数を求める．核心は 2 つの周回積分の計算である．

【方針】周回積分 $\oint p\,dq$ は，$p$ の符号が往きと帰りで変わるので「回帰点の間の積分の 2 倍」である．どちらの積分も，被積分関数を「$\sqrt{\ }$ の中身 ÷ $\sqrt{\ }$」に書き直すと，$\int dx/\sqrt{(x-x_1)(x_2-x)}=\pi$ 型の初等的な積分に分かれる．

(1) $\theta$ の回帰点は $\sin\theta_0=\alpha_3/\alpha_2$ と $\pi-\theta_0$．$u=\cos\theta$（$d\theta=-du/\sin\theta$，$\sin^2\theta=1-u^2$）とおくと
\[ J_\theta=2\int_{-u_0}^{u_0}\frac{\sqrt{\alpha_2^2(1-u^2)-\alpha_3^2}}{1-u^2}\,du,\qquad u_0=\sqrt{1-\alpha_3^2/\alpha_2^2}. \]
分子の $\sqrt{\ }$ の中身を $Q=\beta^2-\alpha_2^2u^2$（$\beta^2=\alpha_2^2-\alpha_3^2$）と書くと，$\dfrac{\sqrt Q}{1-u^2}=\dfrac{Q}{(1-u^2)\sqrt Q}$ で，$Q=\alpha_2^2(1-u^2)-\alpha_3^2$ だから
\[ \frac{\sqrt Q}{1-u^2}=\frac{\alpha_2^2}{\sqrt Q}-\frac{\alpha_3^2}{(1-u^2)\sqrt Q}. \]
$u=(\beta/\alpha_2)\sin\varphi$（$-\pi/2\le\varphi\le\pi/2$）とおくと $\sqrt Q=\beta\cos\varphi$，$du=(\beta/\alpha_2)\cos\varphi\,d\varphi$ で
\[ \int\frac{\alpha_2^2\,du}{\sqrt Q}=\alpha_2\int_{-\pi/2}^{\pi/2}d\varphi=\pi\alpha_2,\qquad \int\frac{\alpha_3^2\,du}{(1-u^2)\sqrt Q}=\frac{\alpha_3^2}{\alpha_2}\int_{-\pi/2}^{\pi/2}\frac{d\varphi}{1-k^2\sin^2\varphi}\ \ (k=\beta/\alpha_2). \]
最後の積分は $\dfrac{\pi}{\sqrt{1-k^2}}=\dfrac{\pi\alpha_2}{\alpha_3}$（$\tan\varphi$ で置換すると $\int dt/(1+(1-k^2)t^2)$ になる）．よって第 2 項は $\pi\alpha_3$ で
\[ J_\theta=2\pi(\alpha_2-\alpha_3)\quad\Longrightarrow\quad \boldsymbol{J_\theta=2\pi(\alpha_2-\alpha_3)}. \]
$J_\theta+J_\varphi=2\pi\alpha_2$ は全角運動量だけで決まる．

(2) $p_r=\sqrt{A+2B/r-C/r^2}$（$A=2mE<0$，$B=mk$，$C=\alpha_2^2$）．$Q(r)=Ar^2+2Br-C=-|A|(r-r_1)(r_2-r)$（$r_1,r_2$ は近点・遠点）として，(1) と同じく
\[ \frac{\sqrt{Q}}{r}=\frac{Q}{r\sqrt Q}=\frac{Ar}{\sqrt Q}+\frac{2B}{\sqrt Q}-\frac{C}{r\sqrt Q}. \]
$r_1$ から $r_2$ までの積分は，$r=\frac{r_1+r_2}{2}+\frac{r_2-r_1}{2}\sin\varphi$ で $\displaystyle\int\frac{dr}{\sqrt Q}=\frac{\pi}{\sqrt{-A}}$，$\displaystyle\int\frac{r\,dr}{\sqrt Q}=\frac{r_1+r_2}{2}\cdot\frac{\pi}{\sqrt{-A}}=-\frac{B}{A}\frac{\pi}{\sqrt{-A}}$（根と係数の関係 $r_1+r_2=-2B/A$）．第 3 項は $s=1/r$ と置換すると同じ形になり $\displaystyle\int\frac{dr}{r\sqrt Q}=\frac{\pi}{\sqrt C}$．合わせて
\[ \int_{r_1}^{r_2}\frac{\sqrt Q}{r}dr=\pi\left(-\frac{B}{\sqrt{-A}}+\frac{2B}{\sqrt{-A}}-\sqrt C\right)=\pi\left(\frac{B}{\sqrt{-A}}-\sqrt C\right), \]
\[ \boldsymbol{J_r=2\pi\left(k\sqrt{\frac{m}{-2E}}-\alpha_2\right)}. \]

(3) $J=J_r+J_\theta+J_\varphi=2\pi k\sqrt{\dfrac{m}{-2E}}$（$\alpha_2,\alpha_3$ が消える）．$E$ について解いて $\boldsymbol{E=-\dfrac{2\pi^2mk^2}{J^2}}$．

(4) 振動数 $\nu_i=\partial E/\partial J_i$．$E$ が和 $J$ だけの関数なので，連鎖律で $\nu_r=\nu_\theta=\nu_\varphi=\dfrac{dE}{dJ}=\dfrac{4\pi^2mk^2}{J^3}$．動径の往復と角度の 1 周が同じ周期で終わるので，1 周期後に $r,\theta,\varphi$ がすべて元に戻り，軌道は閉じる（縮退していなければ準周期的で閉じない）．周期は $T=1/\nu=\dfrac{J^3}{4\pi^2mk^2}$ に $J=2\pi k\sqrt{m/(-2E)}$ を入れて $\boldsymbol{T=\pi k\sqrt{\dfrac m2}(-E)^{-3/2}}$．

【検算】$a=k/2|E|$ で $T=2\pi\sqrt{ma^3/k}$（ケプラーの第 3 法則，ME-03-334）．次元：$J$ は作用（$\mathrm{J\,s}$），$mk^2/J^2$ はエネルギー．$\alpha_3=\alpha_2$（赤道面の運動）で $J_\theta=0$．"""),
 dict(id='EM-02-012',
      gaps=['「電束密度の法線成分の連続から（ε_i と 1/ε_i が打ち消して）q−q′=q″」：D_z の具体的な計算（どの点で，どの成分を，どの符号で）が省かれている',
            '鏡像の仮定がなぜ正しいか（一意性定理）と，なぜ (0,0,−d) に置くのかの説明が無い'],
      flags=[{'kind': '関連', 'text': '導出問題 EM-02-793（v0.18）で境界条件そのものを導き，この問題の (1)(2) を省略なしで扱った．この問題の解説から EM-02-793 へ結ぶと「導く→使う」の経路になる．'}],
      checks=['電位と D_z の連続から SymPy で q′, q″ を解き直して一致（tests/v018_physics_test.py の EM-02-793）'],
      solution=r"""【方針】仮定された電位が境界条件をすべての境界上の点で満たすように $q',q''$ を決める．境界条件は (a) 電位の連続（接線成分の連続と同値），(b) 自由電荷が無いので $D_z$ の連続（導き方は EM-02-793）．仮定した電位が両方を満たせば，一意性定理によりそれが唯一の解である．

(1)(2) 境界上で軸から距離 $s$ の点を P とする．P から $(0,0,d)$ と $(0,0,-d)$ までの距離はどちらも $R=\sqrt{s^2+d^2}$（鏡像を対称な位置に置いたので等しい．これが条件を $s$ によらない式にする）．

(a) 電位の連続：$\dfrac{q+q'}{4\pi\varepsilon_1R}=\dfrac{q''}{4\pi\varepsilon_2R}$ より $\dfrac{q+q'}{\varepsilon_1}=\dfrac{q''}{\varepsilon_2}$．

(b) $D_z$ の連続：誘電率 $\varepsilon$ の中の点電荷 $Q$（位置 $z_0$）の電場の $z$ 成分は，P（$z=0$）で $\dfrac{Q(0-z_0)}{4\pi\varepsilon R^3}$．$D=\varepsilon E$ なので $\varepsilon$ が消えて
\[ D_{1z}=\frac{-qd+q'd}{4\pi R^3},\qquad D_{2z}=\frac{-q''d}{4\pi R^3}. \]
$D_{1z}=D_{2z}$ から $q-q'=q''$．2 式を連立して
\[ \boldsymbol{q'=\frac{\varepsilon_1-\varepsilon_2}{\varepsilon_1+\varepsilon_2}q},\qquad \boldsymbol{q''=\frac{2\varepsilon_2}{\varepsilon_1+\varepsilon_2}q}. \]
$\varepsilon_2\to\infty$ で $q'=-q$（接地導体の鏡像），$\varepsilon_1=\varepsilon_2$ で $q'=0$．

(3) $z>0$ の電場は $q$ と $q'$ がつくるもので，$q$ 自身の場は $q$ に力を及ぼさない．$q$ が受けるのは，距離 $2d$ の $q'$ からのクーロン力（誘電率 $\varepsilon_1$）：
\[ F_z=\frac{qq'}{4\pi\varepsilon_1(2d)^2}=\boldsymbol{\frac{(\varepsilon_1-\varepsilon_2)q^2}{16\pi\varepsilon_1(\varepsilon_1+\varepsilon_2)d^2}}. \]
$\varepsilon_2>\varepsilon_1$ なら $F_z<0$ で，電荷は誘電率の大きい側に引き寄せられる．

【検算】次元：$q^2/(\varepsilon d^2)$ は力．極限は上のとおり．"""),
 dict(id='QM-07-004',
      gaps=['(3) の ∫ψ0²ψ1² dx = ½∫ψ0⁴ dx が計算なしで使われている', '基底状態がスピン一重項である理由（反対称化）と，縮退した (2)(3) の状態に非縮退の 1 次摂動を使ってよい理由が書かれていない'],
      flags=[],
      checks=['ガウス積分を SymPy で再計算：∫ψ0⁴=√(mω/2πħ)，∫ψ0²ψ1²=½√(mω/2πħ)'],
      solution=r"""【方針】2 個のフェルミ粒子の状態は，空間部分とスピン部分の積が全体として反対称．スピン一重項は反対称，三重項は対称なので，空間部分はそれぞれ対称・反対称になる．接触相互作用 $g\delta(x_1-x_2)$ の 1 次の補正は $g\int|\Psi(x,x)|^2dx$ で，2 粒子が同じ場所にいる確率振幅だけで決まる．

【前提】$H'$ はスピンに作用しないので全スピンと可換．$2\hbar\omega$ の 4 重の縮退（一重項 1・三重項 3）は全スピンで分類すると $H'$ が対角になるので，各状態に 1 次摂動の式をそのまま使ってよい．

(1) 基底状態は 2 粒子とも $\psi_0$．空間部分 $\psi_0(x_1)\psi_0(x_2)$ は対称なので，スピンは一重項でなければならない．補正は
\[ g\int\psi_0^4dx=g\frac{m\omega}{\pi\hbar}\int e^{-2m\omega x^2/\hbar}dx=g\frac{m\omega}{\pi\hbar}\sqrt{\frac{\pi\hbar}{2m\omega}}=g\sqrt{\frac{m\omega}{2\pi\hbar}}, \]
$E=\boldsymbol{\hbar\omega+g\sqrt{\dfrac{m\omega}{2\pi\hbar}}}$（非摂動のエネルギーは $\frac12\hbar\omega\times2$）．

(2) 三重項：空間部分は反対称 $\frac{1}{\sqrt2}[\psi_0(x_1)\psi_1(x_2)-\psi_1(x_1)\psi_0(x_2)]$ で，$x_1=x_2$ で $0$．したがって補正は $0$（どの次数でも，デルタ関数の相互作用はこの状態に作用しない）．$E=\boldsymbol{2\hbar\omega}$．

(3) 一重項：空間部分は対称で，$x_1=x_2=x$ で $\frac{2}{\sqrt2}\psi_0\psi_1=\sqrt2\psi_0\psi_1$．補正は $2g\int\psi_0^2\psi_1^2dx$．$\psi_1^2=\frac{2m\omega}{\hbar}x^2\psi_0^2$ と $\int x^2e^{-ax^2}dx=\frac{1}{2a}\sqrt{\frac\pi a}$（$a=2m\omega/\hbar$）から
\[ \int\psi_0^2\psi_1^2dx=\frac{2m\omega}{\hbar}\cdot\frac{m\omega}{\pi\hbar}\cdot\frac{\hbar}{4m\omega}\sqrt{\frac{\pi\hbar}{2m\omega}}=\frac12\sqrt{\frac{m\omega}{2\pi\hbar}}. \]
よって補正は $g\sqrt{\dfrac{m\omega}{2\pi\hbar}}$，$E=\boldsymbol{2\hbar\omega+g\sqrt{\dfrac{m\omega}{2\pi\hbar}}}$．

【検算】$g>0$（斥力）なら一重項が三重項より上になり，交換相互作用で平行スピンが得をする（フント則と同じしくみ）．次元：$g\delta(x)$ がエネルギーなので $g$ は エネルギー×長さ，$\sqrt{m\omega/\hbar}$ は 1/長さ．"""),
 dict(id='SM-02-014',
      gaps=['(3) の「垂直成分は消え平行成分だけが残る」「これを繰り返して」の根拠（各結合の相対角が独立に同じ分布に従うこと，S_{i+r−1} のまわりの方位角の対称性，条件付き平均）が説明されていない',
            '(4) の u ≈ 1−1/K から ξ ≈ K への対数の展開が省かれている'],
      flags=[],
      checks=['u^r を N=4 の鎖の数値積分（モンテカルロではなく 1 次元の積分の積）で照合すべき．今回は解析的な確認のみ（AI）'],
      solution=r"""【方針】開いた鎖では，端から順に「1 つ前のスピンの向きを軸とした極座標」で積分できる．このとき各結合の重みは相対角 $\theta_j$ だけの関数 $e^{K\cos\theta_j}$ になり，結合ごとに独立になる．相関関数はこの独立性と方位角の対称性から求まる．

(1) $\boldsymbol S_N$ だけが入る因子は $e^{K\boldsymbol S_{N-1}\cdot\boldsymbol S_N}$．$\boldsymbol S_{N-1}$ を極軸にとると $\int d\Omega_N e^{K\cos\theta}=2\pi\int_{-1}^1e^{Kx}dx=\dfrac{4\pi\sinh K}{K}$ で，$\boldsymbol S_{N-1}$ の向きによらない（立体角の測度は回転で不変）．これを $\boldsymbol S_{N-1},\dots,\boldsymbol S_2$ と繰り返し，最後に $\int d\Omega_1=4\pi$：$\boldsymbol{Z=(4\pi)^N\left(\dfrac{\sinh K}{K}\right)^{N-1}}$．

(2) $\beta=1/k_BT$ で $K=\beta J$，$E=-\partial_\beta\ln Z=-J\,\partial_K\ln Z=\boldsymbol{-(N-1)J\left(\coth K-\dfrac1K\right)}$．

(3) (1) の計算から，相対角 $\theta_j$（$\boldsymbol S_j$ と $\boldsymbol S_{j+1}$ のなす角）と方位角 $\phi_j$ の同時分布は $\prod_j\frac{K}{4\pi\sinh K}e^{K\cos\theta_j}$ の積で，結合ごとに独立で同じ分布に従う．$\boldsymbol S_{j+1}$ を $\boldsymbol S_j$ に平行な成分と垂直な成分に分けると $\boldsymbol S_{j+1}=\cos\theta_j\,\boldsymbol S_j+\sin\theta_j\,\boldsymbol e_\perp(\phi_j)$．$\phi_j$ は一様に分布し，ほかの変数と独立なので，$\boldsymbol S_1,\dots,\boldsymbol S_j$ を固定した条件付き平均は
\[ \langle\boldsymbol S_{j+1}\,|\,\boldsymbol S_1,\dots,\boldsymbol S_j\rangle=\langle\cos\theta\rangle\boldsymbol S_j=u\,\boldsymbol S_j,\qquad u=\frac{\int_{-1}^1xe^{Kx}dx}{\int_{-1}^1e^{Kx}dx}=\coth K-\frac1K. \]
$\boldsymbol S_i$ を固定したまま $\boldsymbol S_{i+r}$ から順に条件付き平均をとると，1 段ごとに $u$ が掛かる：$\langle\boldsymbol S_i\cdot\boldsymbol S_{i+r}\rangle=u\langle\boldsymbol S_i\cdot\boldsymbol S_{i+r-1}\rangle=\cdots=u^r\langle\boldsymbol S_i\cdot\boldsymbol S_i\rangle=\boldsymbol{u^r}$．$i+r$ より先のスピンは積分で定数になるので影響しない．

(4) $K\gg1$ で $\coth K=1+O(e^{-2K})$ なので $u\simeq1-\dfrac1K$．$\ln u\simeq-\dfrac1K-\dfrac{1}{2K^2}$ より $\xi=-\dfrac{1}{\ln u}\simeq K\left(1-\dfrac{1}{2K}\right)$，主要項は $\boldsymbol{\xi\simeq K=\dfrac{J}{k_BT}}$．$E\simeq-(N-1)(J-k_BT)$ より $\boldsymbol{C=(N-1)k_B}$（各結合の小さな傾き 2 自由度に等分配で $\frac12k_BT\times2$）．

【検算】$K\to0$（高温）で $u\simeq K/3\to0$，相関は消える．$T\to0$ で $\xi\to\infty$．"""),
]


def main():
    root = Path(__file__).resolve().parent.parent
    out = {'schema': 'spinoza.solutionDrafts/1', 'group': 'V018-GAPS',
           'note': 'v0.18 監査の標本（院試・院試難関 6 問）で見つかった解説の行間の補完案．Claude が下書きしたもので，人の確認前．問題データ（content/）には入れていない．権利の状態は元の問題のまま．基準は docs/SPINOZA_SOLUTION_QUALITY.md と docs/SPINOZA_V018_AUDIT.md §3．',
           'drafted': {'by': 'Claude（AI）', 'at': '2026-12-25'},
           'items': [{'id': it['id'], 'gaps': it['gaps'], 'flags': it['flags'], 'checks': it['checks'], 'solution': it['solution']} for it in ITEMS]}
    (root / 'drafts' / 'solutions' / 'V018-GAPS.json').write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'補完案 {len(ITEMS)} 問')


if __name__ == '__main__':
    main()
