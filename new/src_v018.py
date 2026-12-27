#!/usr/bin/env python3
"""v0.18 の新しい問題（導出問題 5 問・難関院試 2 問）の元。実行すると new/v018-derivations.json を書く。

    python3 new/src_v018.py

LaTeX の \\ を JSON に手で書くと誤りやすいので，Python の raw 文字列で書いて JSON に出す。
すべて AI（Claude）が作成。答えは tests/v018_physics_test.py で SymPy・数値計算により独立に検算する。人の確認前。
"""
import json
from pathlib import Path

P = []

# ---------------------------------------------------------------- 1. 電磁波の波動方程式（導出）
P.append(dict(
    id='EM-05-290', tid='D-EMWAVE', subject='電磁気学', field='マクスウェル方程式と電磁波', level=2, minutes=25,
    theme='マクスウェル方程式から電磁波の波動方程式を導く：真空と導体',
    q=r"""SI 単位系のマクスウェル方程式
\[ \nabla\cdot\boldsymbol E=\frac{\rho}{\varepsilon_0},\quad \nabla\cdot\boldsymbol B=0,\quad \nabla\times\boldsymbol E=-\frac{\partial\boldsymbol B}{\partial t},\quad \nabla\times\boldsymbol B=\mu_0\boldsymbol J+\mu_0\varepsilon_0\frac{\partial\boldsymbol E}{\partial t} \]
から出発する．ベクトル解析の恒等式 $\nabla\times(\nabla\times\boldsymbol A)=\nabla(\nabla\cdot\boldsymbol A)-\nabla^2\boldsymbol A$ を用いてよい．
\begin{enumerate}
\item 電荷も電流もない真空（$\rho=0$，$\boldsymbol J=\boldsymbol 0$）で，$\boldsymbol E$ が波動方程式 $\nabla^2\boldsymbol E=\dfrac{1}{v^2}\dfrac{\partial^2\boldsymbol E}{\partial t^2}$ を満たすことを導き，$v$ を $\varepsilon_0,\mu_0$ で表せ．
\item 真空中を $z$ 方向に進む平面波 $\boldsymbol E=\boldsymbol E_0\cos(kz-\omega t)$（$\boldsymbol E_0$ は一定のベクトル，$\omega=ck$，$c$ は (1) の $v$）について，$\boldsymbol E_0$ の $z$ 成分が $0$ であること（横波であること）を示し，磁場の振幅 $B_0$ を $E_0=|\boldsymbol E_0|$ と $c$ で表せ．ただし，時間によらない一様な磁場は含まないものとする．
\item 一様な導体（電気伝導率 $\sigma$，$\boldsymbol J=\sigma\boldsymbol E$，誘電率・透磁率は $\varepsilon_0,\mu_0$）の内部では $\rho=0$ としてよい．このとき $\boldsymbol E$ が満たす方程式を導け．さらに角振動数 $\omega$ の波 $\boldsymbol E\propto e^{i(kz-\omega t)}$ について，変位電流が無視できる条件を述べ，そのとき振幅が $1/e$ になる距離（表皮深さ）$\delta$ を $\mu_0,\sigma,\omega$ で表せ．
\end{enumerate}""",
    answer=r"""(1) $v=\dfrac{1}{\sqrt{\varepsilon_0\mu_0}}$　(2) $E_{0z}=0$，$B_0=\dfrac{E_0}{c}$　(3) $\nabla^2\boldsymbol E=\mu_0\sigma\dfrac{\partial\boldsymbol E}{\partial t}+\mu_0\varepsilon_0\dfrac{\partial^2\boldsymbol E}{\partial t^2}$．条件 $\sigma\gg\varepsilon_0\omega$ のとき $\delta=\sqrt{\dfrac{2}{\mu_0\sigma\omega}}$""",
    solution=r"""【問題の整理】与えられているのはマクスウェル方程式だけで，「電磁波が存在し，速さ $1/\sqrt{\varepsilon_0\mu_0}$ で進む」ことは結論として導く対象である．(1) 真空での波動方程式，(2) 平面波が横波であることと $E$・$B$ の大きさの関係，(3) 伝導電流があると方程式がどう変わり，波がどれだけ入り込めるか，を求める．

【物理的考察】マクスウェル方程式は $\boldsymbol E$ と $\boldsymbol B$ を互いに結びつける 1 階の方程式である．ファラデーの法則は「$\boldsymbol B$ の時間変化が $\boldsymbol E$ の回転をつくる」，アンペール＝マクスウェルの法則は「$\boldsymbol E$ の時間変化（変位電流）が $\boldsymbol B$ の回転をつくる」．この 2 つを組み合わせると，片方の場だけについての 2 階の方程式が得られるはずである．波が生じるには変位電流の項 $\mu_0\varepsilon_0\partial_t\boldsymbol E$ が欠かせない（これが無ければ (3) のように拡散型の方程式になる）．

【解法の選択】$\boldsymbol B$ を消去するために，ファラデーの法則の両辺の回転をとる．左辺は恒等式で $\nabla^2\boldsymbol E$ を含む形に，右辺は回転と時間微分の順序を入れ替えて $\nabla\times\boldsymbol B$ を作り，アンペール＝マクスウェルの法則を代入できる．回転と $\partial_t$ の入れ替えは，場が空間・時間について十分なめらか（2 回連続微分可能）なら許される．

(1) ファラデーの法則の両辺の回転をとる：
\[ \nabla\times(\nabla\times\boldsymbol E)=-\nabla\times\frac{\partial\boldsymbol B}{\partial t}=-\frac{\partial}{\partial t}(\nabla\times\boldsymbol B). \]
左辺は恒等式により $\nabla(\nabla\cdot\boldsymbol E)-\nabla^2\boldsymbol E$ で，$\rho=0$ なのでガウスの法則から $\nabla\cdot\boldsymbol E=0$，よって左辺 $=-\nabla^2\boldsymbol E$．右辺には $\boldsymbol J=\boldsymbol 0$ のアンペール＝マクスウェルの法則 $\nabla\times\boldsymbol B=\mu_0\varepsilon_0\partial_t\boldsymbol E$ を入れて $-\mu_0\varepsilon_0\partial_t^2\boldsymbol E$．符号をそろえると
\[ \nabla^2\boldsymbol E=\mu_0\varepsilon_0\frac{\partial^2\boldsymbol E}{\partial t^2}. \]
これは速さ $v$ の波動方程式と同じ形で，$1/v^2=\mu_0\varepsilon_0$ から $\boldsymbol{v=\dfrac{1}{\sqrt{\varepsilon_0\mu_0}}}$．数値を入れると $v\approx3.00\times10^8\,\mathrm{m/s}$ で光速に一致する．$\boldsymbol B$ についても同じ手順（アンペール＝マクスウェルの法則の回転をとり，$\nabla\cdot\boldsymbol B=0$ とファラデーの法則を使う）で同じ方程式が出る．

(2) 横波であること：$\rho=0$ のガウスの法則 $\nabla\cdot\boldsymbol E=0$ に平面波を入れる．$\boldsymbol E$ は $z$ と $t$ だけの関数なので $\nabla\cdot\boldsymbol E=\partial_zE_z=-kE_{0z}\sin(kz-\omega t)$．これがすべての $z,t$ で $0$ になるには $E_{0z}=0$．よって $\boldsymbol E_0$ は進行方向に垂直である．

磁場：ファラデーの法則 $\partial_t\boldsymbol B=-\nabla\times\boldsymbol E$ を使う．$\boldsymbol E=(E_{0x},E_{0y},0)\cos(kz-\omega t)$ の回転は
\[ \nabla\times\boldsymbol E=(-\partial_zE_y,\ \partial_zE_x,\ 0)=k\sin(kz-\omega t)\,(E_{0y},\,-E_{0x},\,0). \]
これを時間で積分する（$\int\sin(kz-\omega t)\,dt=\frac1\omega\cos(kz-\omega t)$）と
\[ \boldsymbol B=\frac{k}{\omega}\cos(kz-\omega t)\,(-E_{0y},\,E_{0x},\,0)=\frac{1}{\omega}\,\boldsymbol k\times\boldsymbol E,\qquad \boldsymbol k=k\hat{\boldsymbol z}. \]
積分定数は時間によらない一様な磁場で，問題の条件により $0$．大きさは $|\boldsymbol k\times\boldsymbol E_0|=kE_0$（$\boldsymbol E_0\perp\boldsymbol k$ だから）なので $\boldsymbol{B_0=\dfrac{k}{\omega}E_0=\dfrac{E_0}{c}}$．$\boldsymbol B$ は $\boldsymbol E$ とも進行方向とも垂直で，$\boldsymbol E,\boldsymbol B,\boldsymbol k$ は右手系をなす．

(3) なぜ $\rho=0$ としてよいか：$\boldsymbol J=\sigma\boldsymbol E$ を連続の式 $\partial_t\rho+\nabla\cdot\boldsymbol J=0$ に入れ，ガウスの法則 $\nabla\cdot\boldsymbol E=\rho/\varepsilon_0$ を使うと $\partial_t\rho=-(\sigma/\varepsilon_0)\rho$．内部の電荷は $\rho\propto e^{-\sigma t/\varepsilon_0}$ で消え，良導体では緩和時間 $\varepsilon_0/\sigma$ は（このモデルでは）$10^{-19}\,\mathrm{s}$ 程度ときわめて短い．実際の金属では電子の衝突時間（$10^{-14}\,\mathrm{s}$ 程度）より短い時間では $\sigma$ を定数とみなせないが，それでも内部の電荷はきわめて速く消える．

方程式：(1) と同じ手順で，アンペール＝マクスウェルの法則に $\boldsymbol J=\sigma\boldsymbol E$ が加わるので
\[ -\nabla^2\boldsymbol E=-\frac{\partial}{\partial t}\left(\mu_0\sigma\boldsymbol E+\mu_0\varepsilon_0\frac{\partial\boldsymbol E}{\partial t}\right)\quad\Longrightarrow\quad \boldsymbol{\nabla^2\boldsymbol E=\mu_0\sigma\frac{\partial\boldsymbol E}{\partial t}+\mu_0\varepsilon_0\frac{\partial^2\boldsymbol E}{\partial t^2}}. \]
（1 階の時間微分の項が加わった「電信方程式」．この項がエネルギーの散逸（ジュール熱）を表す．）

分散関係：$\boldsymbol E\propto e^{i(kz-\omega t)}$ では $\nabla^2\to-k^2$，$\partial_t\to-i\omega$ なので
\[ -k^2=-i\omega\mu_0\sigma-\omega^2\mu_0\varepsilon_0,\qquad k^2=\mu_0\omega\,(\varepsilon_0\omega+i\sigma). \]
括弧の中で，変位電流の寄与 $\varepsilon_0\omega$ と伝導電流の寄与 $\sigma$ を比べる．$\boldsymbol{\sigma\gg\varepsilon_0\omega}$ なら前者を落として $k^2\approx i\mu_0\sigma\omega$．$\sqrt i=(1+i)/\sqrt2$（$e^{i\pi/4}$ の根を選ぶ．もう一方の根 $-(1+i)/\sqrt2$ は $-z$ 方向に進む波を表す）より
\[ k=(1+i)\sqrt{\frac{\mu_0\sigma\omega}{2}}=\frac{1+i}{\delta},\qquad e^{ikz}=e^{iz/\delta}\,e^{-z/\delta}. \]
振幅は $e^{-z/\delta}$ で減るので，$\boldsymbol{\delta=\sqrt{\dfrac{2}{\mu_0\sigma\omega}}}$．

【検算】次元：$\varepsilon_0\mu_0$ の単位は $(\mathrm{F/m})(\mathrm{H/m})=\mathrm{s^2/m^2}$（$LC$ が時間の 2 乗であることから $\mathrm{F\,H}=\mathrm{s^2}$）で，$1/\sqrt{\varepsilon_0\mu_0}$ は速さ．$\mu_0\sigma\omega$ は $(\mathrm{H/m})(\mathrm{S/m})(\mathrm{s^{-1}})=\mathrm{m^{-2}}$（$\mathrm{H\,S}=\mathrm{s}$）なので $\delta$ は長さ．数値：銅（$\sigma\approx6\times10^7\,\mathrm{S/m}$），$50\,\mathrm{Hz}$ で $\delta\approx9\,\mathrm{mm}$．極限：$\sigma\to0$ で (3) の方程式は (1) に戻る．$\sigma\to\infty$ で $\delta\to0$ となり，完全導体の内部に場が入らないことと合う．条件の確かめ：銅では $\sigma/\varepsilon_0\approx7\times10^{18}\,\mathrm{s^{-1}}$ で，可視光（$\omega\sim3\times10^{15}\,\mathrm{s^{-1}}$）までは $\sigma\gg\varepsilon_0\omega$ が成り立つ（ただし実際の金属では高い振動数で $\sigma$ 自身が振動数に依存するので，この単純なモデルは赤外より高い振動数では使えない）．

【一般化】一様な線形媒質（$\boldsymbol D=\varepsilon\boldsymbol E$，$\boldsymbol B=\mu\boldsymbol H$）では同じ導出で速さ $1/\sqrt{\varepsilon\mu}$，屈折率 $n=\sqrt{\varepsilon\mu/\varepsilon_0\mu_0}$ になる．媒質が一様でない（$\varepsilon$ が場所による）と $\nabla\cdot\boldsymbol E\neq0$ になりうるので，(1) の「左辺の第 1 項を落とす」段階が成り立たない．導出のどの段階でどの仮定（電荷なし・一様・線形・場がなめらか）を使ったかを意識すると，適用範囲がはっきりする．""",
    idea=r"""ファラデーの法則とアンペール＝マクスウェルの法則を組み合わせて片方の場を消すと波動方程式になる．波が生じるのは変位電流のおかげで，伝導電流が勝つと波は拡散的に減衰する（表皮効果）．""",
    tags='導出問題,電磁波,波動方程式,マクスウェル方程式,変位電流,表皮効果,横波',
    input="(1) v：1/sqrt(ε_0 μ_0)\n(2) B_0：E_0/c\n(3) δ：sqrt(2/(μ_0 σ ω))",
))

# ---------------------------------------------------------------- 2. 境界条件の導出と誘電体の鏡像（導出 → 応用）
P.append(dict(
    id='EM-02-793', tid='D-BC', subject='電磁気学', field='導体と誘電体', level=3, minutes=35,
    theme='積分形から誘電体の境界条件を導き，鏡像電荷を決める',
    q=r"""静電場を考える．物質中のガウスの法則 $\displaystyle\oint_S\boldsymbol D\cdot d\boldsymbol A=Q_{\mathrm f}$（$Q_{\mathrm f}$ は閉曲面 $S$ の内部の自由電荷）と，$\displaystyle\oint_C\boldsymbol E\cdot d\boldsymbol l=0$ から出発する．
\begin{enumerate}
\item 2 つの媒質 1，2 の境界面に自由電荷の面密度 $\sigma_{\mathrm f}$ があるとき，境界面の法線方向（1 から 2 の向きの単位ベクトル $\boldsymbol n$）の成分について $D_{2n}-D_{1n}=\sigma_{\mathrm f}$ を導け．どのような閉曲面をとり，どの寄与をなぜ無視できるかを明記すること．
\item 境界面に平行な $\boldsymbol E$ の成分が連続であることを導け．
\item 平面 $z=0$ を境に，$z>0$ は誘電率 $\varepsilon_1$，$z<0$ は誘電率 $\varepsilon_2$ の一様な誘電体で，境界面に自由電荷はない．点 $(0,0,d)$ に点電荷 $q$ がある．$z>0$ の電位を「$q$ と点 $(0,0,-d)$ の電荷 $q'$ が誘電率 $\varepsilon_1$ の一様な空間につくる電位」，$z<0$ の電位を「点 $(0,0,d)$ の電荷 $q''$ が誘電率 $\varepsilon_2$ の一様な空間につくる電位」と仮定する．境界面上で軸から距離 $s$ の点で (1)(2) の条件を具体的に書き，$q'$ と $q''$ を求めよ．
\item (3) で鏡像を $(0,0,-d)$ 以外の点 $(0,0,-d')$（$d'\neq d$）に置くと，$\varepsilon_1\neq\varepsilon_2$ のとき，すべての $s$ で同時に条件を満たすことはできない．その理由を述べよ．また，(3) の仮定が正しい解を与えると言える根拠を述べよ．
\end{enumerate}""",
    answer=r"""(1) 記述（解説を参照）　(2) 記述（解説を参照）　(3) $q'=\dfrac{\varepsilon_1-\varepsilon_2}{\varepsilon_1+\varepsilon_2}q$，$q''=\dfrac{2\varepsilon_2}{\varepsilon_1+\varepsilon_2}q$　(4) 記述（解説を参照）""",
    solution=r"""【問題の整理】(1)(2) は，積分形の法則から境界面での「場のつながり方」を導く導出問題である．(3) はその条件を実際に使って鏡像電荷を決める応用，(4) は鏡像法がなぜ使えるのかを問う．EM-02-012 では鏡像の置き方を与えて $q',q''$ を求めさせるだけだったが，ここでは「どの式からどの式へ」を省かずに追う．

【物理的考察】境界面では誘電率が不連続に変わり，分極電荷が面に現れるので，$\boldsymbol E$ の法線成分は一般に跳ぶ．一方，$\boldsymbol D$ の源は自由電荷だけなので，自由電荷のない面では $D_n$ は連続になる．接線成分は「静電場は保存場（周回積分が $0$）」から連続になる．これらはマクスウェル方程式の積分形を，面を挟む非常に薄い領域に当てはめれば出てくる．

【解法の選択】微分形 $\nabla\cdot\boldsymbol D=\rho_{\mathrm f}$ は境界面（場が不連続）では直接使えないので，積分形を使う．面の法線成分には「薄い円筒（ピルボックス）」，接線成分には「細長い長方形のループ」を使い，厚さ・幅を $0$ に近づける極限をとる．

(1) 面を貫く，底面積 $\Delta A$，高さ $h$ の薄い円筒をとる．底面の一方は媒質 1，もう一方は媒質 2 の中にある．ガウスの法則の左辺は，上底・下底・側面からの寄与の和：
\[ \oint\boldsymbol D\cdot d\boldsymbol A=D_{2n}\,\Delta A-D_{1n}\,\Delta A+(\text{側面}). \]
下底（媒質 1 側）の外向きの法線は $-\boldsymbol n$ なので符号が負になる．$\Delta A$ は十分小さくとり，その範囲で $\boldsymbol D$ は一定とみなす．側面の面積は（周の長さ）$\times h$ で，$\boldsymbol D$ が有限なら $h\to0$ で側面の寄与は $0$ になる．右辺の自由電荷は，面上の $\sigma_{\mathrm f}\Delta A$ と体積に分布した電荷 $\rho_{\mathrm f}\Delta A\,h$ の和だが，後者は $h\to0$ で $0$（体積電荷密度が有限なら）．よって $(D_{2n}-D_{1n})\Delta A=\sigma_{\mathrm f}\Delta A$，すなわち $\boldsymbol{D_{2n}-D_{1n}=\sigma_{\mathrm f}}$．

(2) 面に沿った長さ $\Delta l$，面に垂直な幅 $h$ の長方形のループをとり，長い辺の一方を媒質 1，他方を媒質 2 に置く．面に平行な単位ベクトルを $\boldsymbol t$ とすると
\[ \oint\boldsymbol E\cdot d\boldsymbol l=E_{2t}\Delta l-E_{1t}\Delta l+(\text{短い辺})=0. \]
短い辺の寄与は $\boldsymbol E$ が有限なら $h\to0$ で $0$．よって $\boldsymbol{E_{1t}=E_{2t}}$（どの向きの $\boldsymbol t$ でも成り立つので，接線成分のベクトル全体が連続）．静電場でなくても，ループを貫く磁束の時間変化 $-d\Phi_B/dt$ は面積 $\Delta l\,h\to0$ で $0$ になるので，同じ結論になる．なお，接線成分の連続は，定数の差を除いて「電位が境界で連続」と同値である（面に沿って電位の差をとると $-\int E_t\,dl$ で，両側で等しい）．無限遠で両側とも $V\to0$ とそろえれば，定数の差も $0$ になる．

(3) 境界面上で軸から距離 $s$ の点を P とする．P から $(0,0,\pm d)$ までの距離はどちらも $R=\sqrt{s^2+d^2}$ である．

電位の連続（(2) と同値）：
\[ \frac{q+q'}{4\pi\varepsilon_1R}=\frac{q''}{4\pi\varepsilon_2R}\quad\Longrightarrow\quad \frac{q+q'}{\varepsilon_1}=\frac{q''}{\varepsilon_2}. \]
$R$ が両辺で約せたので，この条件はどの $s$ でも同じ式になる．

$D_z$ の連続（(1) で $\sigma_{\mathrm f}=0$，$\boldsymbol n=-\hat{\boldsymbol z}$ だが，両辺の符号が同時に変わるので $D_{1z}=D_{2z}$ と同じ）．点電荷 $Q$ が位置 $\boldsymbol r_0$ にあるとき，誘電率 $\varepsilon$ の空間での電場は $\dfrac{Q(\boldsymbol r-\boldsymbol r_0)}{4\pi\varepsilon|\boldsymbol r-\boldsymbol r_0|^3}$．P の $z$ 座標は $0$ なので，$z$ 成分の分子は $0-z_0$：
\[ D_{1z}=\varepsilon_1\left[\frac{q\,(0-d)}{4\pi\varepsilon_1R^3}+\frac{q'\,(0+d)}{4\pi\varepsilon_1R^3}\right]=\frac{(q'-q)\,d}{4\pi R^3},\qquad D_{2z}=\varepsilon_2\,\frac{q''\,(0-d)}{4\pi\varepsilon_2R^3}=\frac{-q''d}{4\pi R^3}. \]
$\boldsymbol D=\varepsilon\boldsymbol E$ の $\varepsilon$ が，電場の式の $1/\varepsilon$ と打ち消すことに注意する．$D_{1z}=D_{2z}$ から
\[ q-q'=q''. \]
2 式を連立する：$q''=q-q'$ を第 1 式に入れて $\varepsilon_2(q+q')=\varepsilon_1(q-q')$，$q'(\varepsilon_1+\varepsilon_2)=q(\varepsilon_1-\varepsilon_2)$．よって
\[ \boldsymbol{q'=\frac{\varepsilon_1-\varepsilon_2}{\varepsilon_1+\varepsilon_2}\,q},\qquad \boldsymbol{q''=q-q'=\frac{2\varepsilon_2}{\varepsilon_1+\varepsilon_2}\,q}. \]

(4) 鏡像を $(0,0,-d')$ に置くと，電位の連続の条件は
\[ \frac{q}{\varepsilon_1\sqrt{s^2+d^2}}+\frac{q'}{\varepsilon_1\sqrt{s^2+d'^2}}=\frac{q''}{\varepsilon_2\sqrt{s^2+d^2}} \]
となる．$q'\neq0$ なら $1/\sqrt{s^2+d'^2}$ と $1/\sqrt{s^2+d^2}$ は $s$ の関数として比例しない（比 $\sqrt{(s^2+d^2)/(s^2+d'^2)}$ が $s$ によって変わる）ので，定数 $q',q''$ をどう選んでもすべての $s$ で成り立たせることはできない．$q'=0$ とすると，今度は $D_z$ の条件 $q=q''$ と電位の条件 $q/\varepsilon_1=q''/\varepsilon_2$ が $\varepsilon_1\neq\varepsilon_2$ では両立しない．面に関して対称な位置だからこそ，どの点 P でも距離が等しくなり，条件が $s$ によらない代数方程式になった．

仮定が正しい根拠は一意性定理である．領域の中の自由電荷（$z>0$ の $q$ だけ）と，境界面での (1)(2) の接続条件，無限遠で $V\to0$ がすべて満たされれば，静電場の解はただ 1 つに決まる．(3) の電位はラプラス方程式を各領域で満たし（$z>0$ の特異点は実在の $q$ だけ，$q'$ は領域の外 $z<0$ にある．$z<0$ の解の特異点 $q''$ も領域の外 $z>0$ にある），接続条件も満たすので，それが唯一の解である．

【検算】極限：$\varepsilon_1=\varepsilon_2$ では $q'=0$，$q''=q$ となり，境界の無い一様な空間に戻る．$\varepsilon_2\to\infty$ では $q'\to-q$ で，接地導体平面の鏡像（EM-02-002）に一致する（導体の内部の電場は $0$，$D$ は有限で $E_2=D_2/\varepsilon_2\to0$）．符号：$\varepsilon_2>\varepsilon_1$ なら $q'$ は $q$ と逆符号で，$q$ は境界面に引き寄せられる．分極電荷：境界面の分極電荷の面密度は $\varepsilon_0(E_{1z}-E_{2z})=\varepsilon_0D_z\left(\frac1{\varepsilon_1}-\frac1{\varepsilon_2}\right)$ で，面全体で積分すると $\varepsilon_0q'/\varepsilon_1$（$\varepsilon_2>\varepsilon_1$ なら負，$\varepsilon_1=\varepsilon_2$ では $0$）．

【一般化】同じ方法は，誘電体球（EM-02-004），磁性体の平面と直線電流（EM-03-013，$\mu$ と $B_n$・$H_t$ の連続で同じ形になる），さらに時間変化する場での反射・透過（EM-05-029：電磁波の $E_t,H_t$ の連続からフレネルの式）にそのまま使える．境界条件はどれも「積分形を薄い領域に当てはめて，厚さを $0$ にする」という同じ手順で導かれる．""",
    idea=r"""境界条件は積分形を薄い円筒と細いループに当てはめて導く．鏡像は「境界上のすべての点で条件が $s$ によらない式になる」位置に置き，一意性定理で正しさを保証する．""",
    tags='導出問題,境界条件,誘電体,鏡像法,ガウスの法則,一意性定理',
    input="(1) 記述：薄い円筒でガウスの法則，側面と体積電荷は h→0 で消える\n(2) 記述：細いループで周回積分，短い辺は h→0 で消える\n(3) q'：(ε_1-ε_2) q/(ε_1+ε_2) ; q''：2 ε_2 q/(ε_1+ε_2)\n(4) 記述：対称な位置でだけ距離が等しく s によらない条件になる．一意性定理",
))

# ---------------------------------------------------------------- 3. ローレンツ変換の導出
P.append(dict(
    id='SR-01-238', tid='D-LORENTZ', subject='特殊相対論', field='ローレンツ変換', level=2, minutes=25,
    theme='相対性原理と光速不変からローレンツ変換を導く',
    q=r"""慣性系 S に対して，慣性系 S$'$ が $x$ 軸の正の向きに速さ $v$ で動いている．時刻 $t=t'=0$ に両者の原点は一致していた．$y,z$ 方向は考えない．次を仮定する．
\begin{itemize}
\item[(A)] 空間と時間は一様なので，$(x,t)$ と $(x',t')$ の関係は 1 次式である．
\item[(B)] 相対性原理と空間の等方性：S から見た S$'$ の運動と，S$'$ から見た S の運動は，向きを除いて同じ法則に従う．
\item[(C)] 光の速さはどちらの系でも $c$ である．
\end{itemize}
\begin{enumerate}
\item (A) と，S$'$ の原点が S で $x=vt$ にあることから $x'=\gamma\,(x-vt)$（$\gamma$ は $v$ だけで決まる定数）と書ける．(B) から逆向きの関係を $x=\gamma\,(x'+vt')$ と同じ $\gamma$ で書けることを用いて，$t'$ を $t,x,v,\gamma$ で表せ．
\item (C) を用いて $\gamma$ を $v,c$ で表せ（$\gamma>0$）．
\item $t'$ を $t,x,v,c,\gamma$ で表せ．
\item $x^2-c^2t^2=x'^2-c^2t'^2$ を示せ．また，ローレンツ変換がガリレイ変換 $x'=x-vt$，$t'=t$ で近似できる条件を述べよ．
\end{enumerate}""",
    answer=r"""(1) $t'=\gamma t-\dfrac{\gamma^2-1}{\gamma v}x$　(2) $\gamma=\dfrac{1}{\sqrt{1-v^2/c^2}}$　(3) $t'=\gamma\left(t-\dfrac{vx}{c^2}\right)$　(4) 記述（解説を参照．$v\ll c$ かつ $|x|\ll c^2|t|/v$）""",
    solution=r"""【問題の整理】求めるのは，2 つの慣性系の座標の変換そのものである．使ってよいのは (A) 一様性，(B) 相対性原理と等方性，(C) 光速不変の 3 つだけで，「時間はどの系でも共通」というガリレイの前提は置かない．

【物理的考察】(A) は変換が 1 次式であることを保証する．もし 2 次以上の項があれば，同じ長さの棒でも場所によって変換後の長さが変わり，空間の一様性に反する．(B) は S と S$'$ が対等であることを表し，変換の係数を互いに結びつける．(C) は変換を 1 つに決める最後の条件で，これを「時間は共通（$t'=t$）」に置き換えればガリレイ変換になる．

【解法の選択】まず (A)(B) だけで $x'$・$t'$ の形を決め，未知数を $\gamma$ だけにしてから (C) で $\gamma$ を決める．こうすると，どの結論がどの仮定から来たのかが分かれる．

(1) S$'$ の原点 $x'=0$ は S で $x=vt$ にあるので，1 次式 $x'=ax+bt$ は $x=vt$ で $0$ になる．よって $b=-av$ で $x'=a(x-vt)$．$a$ を $\gamma$ と書く．逆向きについては，S の原点 $x=0$ は S$'$ で $x'=-vt'$ にあるので，同様に $x=\gamma'(x'+vt')$．(B) により，S$'$ から見た S は「$-x$ 向きに速さ $v$」で，向きを反転して見れば S から見た S$'$ と同じ状況である．等方性から係数は向きによらないので $\gamma'=\gamma$．

2 式から $t'$ を求める．$x=\gamma(x'+vt')$ に $x'=\gamma(x-vt)$ を代入する：
\[ x=\gamma^2(x-vt)+\gamma vt'\quad\Longrightarrow\quad \gamma vt'=x-\gamma^2x+\gamma^2vt. \]
両辺を $\gamma v$ で割って
\[ \boldsymbol{t'=\gamma t-\frac{\gamma^2-1}{\gamma v}\,x}. \]
$\gamma=1$ なら $t'=t$（ガリレイ変換）になる．つまり $\gamma\neq1$ である限り，時刻は場所 $x$ にも依存する（同時刻の相対性）．

(2) 原点から $t=0$ に $+x$ 向きに出た光は，S で $x=ct$，(C) により S$'$ でも $x'=ct'$ である．これを (1) の 2 つの関係に入れる：
\[ ct'=\gamma(ct-vt)=\gamma t\,(c-v),\qquad ct=\gamma(ct'+vt')=\gamma t'\,(c+v). \]
2 式を辺々掛けて $c^2tt'=\gamma^2tt'(c-v)(c+v)$．$tt'\neq0$ で割ると $\gamma^2=\dfrac{c^2}{c^2-v^2}$，$\gamma>0$（$v\to0$ で恒等変換 $\gamma=1$ に連続につながる根）を選んで
\[ \boldsymbol{\gamma=\frac{1}{\sqrt{1-v^2/c^2}}}. \]

(3) (2) から $\gamma^2-1=\dfrac{v^2/c^2}{1-v^2/c^2}=\gamma^2\dfrac{v^2}{c^2}$．(1) に入れると $\dfrac{\gamma^2-1}{\gamma v}=\dfrac{\gamma v}{c^2}$ なので
\[ \boldsymbol{t'=\gamma\left(t-\frac{vx}{c^2}\right)}. \]

(4) 不変性：$x'^2-c^2t'^2=\gamma^2\left[(x-vt)^2-c^2\left(t-\dfrac{vx}{c^2}\right)^2\right]$．展開すると $xt$ の項は $-2vxt+2vxt=0$ で消え，
\[ \gamma^2\left[x^2\left(1-\frac{v^2}{c^2}\right)-c^2t^2\left(1-\frac{v^2}{c^2}\right)\right]=x^2-c^2t^2 \]
（$\gamma^2(1-v^2/c^2)=1$ を使った）．これは (C) を「光の世界線 $x^2-c^2t^2=0$ が保たれる」より強い形で表している．

ガリレイ変換に近づく条件：$x'$ では $\gamma\approx1$，すなわち $v\ll c$（$\gamma-1\approx v^2/2c^2$）．$t'$ では，さらに $vx/c^2$ が $t$ に比べて小さいこと，すなわち $|x|\ll c^2|t|/v$ が要る．$v\ll c$ だけでは足りない点に注意する．例えば $v=300\,\mathrm{m/s}$，$x=3000\,\mathrm{km}$ でも $vx/c^2=10^{-8}\,\mathrm{s}$ で，GPS のような精密な時刻合わせでは無視できない（同時刻のずれは距離に比例して大きくなる）．

【検算】$v\to0$ で $\gamma\to1$，$x'=x$，$t'=t$．逆変換：(3) の $v$ を $-v$ にした式に (1)(3) を入れると元に戻る（$\gamma^2(1-v^2/c^2)=1$ を使う）．次元：$vx/c^2$ は $(\mathrm{m/s})(\mathrm{m})/(\mathrm{m^2/s^2})=\mathrm{s}$．$v>c$ では $\gamma$ が実数でなくなり，変換が物理的に意味を持たない（慣性系は光より速く動けない）．

【一般化】(C) を使わずに (A)(B) と「変換の合成がまた同じ形の変換になる（群をなす）」ことだけを要請すると，$\gamma=1/\sqrt{1-Kv^2}$ の形までが決まり，普遍定数 $K$ が残る．$K=0$ がガリレイ変換，$K=1/c^2>0$ がローレンツ変換である．光速不変は $K$ の値を実験で決めることにあたる．この変換から速度の合成則（SR-01-007）や同時刻の相対性（SR-01-006）が導かれる．""",
    idea=r"""一様性で 1 次式，相対性原理で $x'$・$x$ の係数をそろえ，光速不変で $\gamma$ を決める．どの仮定がどの結論を生んだかを分けて追う．""",
    tags='導出問題,ローレンツ変換,相対性原理,光速不変,同時刻の相対性,世界間隔',
    input="(1) t'：γ t - (γ^2-1) x/(γ v)\n(2) γ：1/sqrt(1-v^2/c^2)\n(3) t'：γ (t - v x/c^2)\n(4) 記述：展開で xt の項が消える．v≪c かつ |x|≪c^2|t|/v",
))

# ---------------------------------------------------------------- 4. ケプラーの第 3 法則の導出（換算質量）
P.append(dict(
    id='ME-03-334', tid='D-KEPLER3', subject='力学', field='中心力と惑星運動', level=2, minutes=25,
    theme='2 体問題からケプラーの第 3 法則を導く：換算質量による補正',
    q=r"""質量 $M$ と $m$ の 2 つの天体が，互いの万有引力（万有引力定数 $G$）だけを受けて運動する．天体は球対称で，ほかの天体の影響はないとする．相対位置を $\boldsymbol r=\boldsymbol r_m-\boldsymbol r_M$，$r=|\boldsymbol r|$ とする．
\begin{enumerate}
\item $\boldsymbol r$ が $\ddot{\boldsymbol r}=-K\dfrac{\boldsymbol r}{r^3}$ を満たすことを導き，$K$ を求めよ．
\item 軌道面内の極座標 $(r,\varphi)$ で $h=r^2\dot\varphi$ が一定であることを用い，$u=1/r$ を $\varphi$ の関数とみて軌道の式を導け．軌道が楕円 $r=\dfrac{p}{1+e\cos\varphi}$（$0\le e<1$）になるとき，$p$ を $h,K$ で表せ．
\item 楕円の長半径を $a$ とする．公転周期 $T$ を $a,G,M,m$ で表せ．楕円の短半径 $b$ について $b^2=ap$ が成り立つことを用いてよい．
\item 地球と月（$m/M=0.0123$）について，月の質量を無視して（$m\to0$ として）(3) の式から求めた周期は，実際の周期の何倍か．
\end{enumerate}""",
    answer=r"""(1) $K=G(M+m)$　(2) $p=\dfrac{h^2}{K}$　(3) $T=2\pi\sqrt{\dfrac{a^3}{G(M+m)}}$　(4) $\sqrt{1+m/M}\approx1.0061$ 倍""",
    solution=r"""【問題の整理】ケプラーの第 3 法則「$T^2\propto a^3$」を，運動方程式から導く．とくに比例係数に 2 つの天体の質量の和 $M+m$ が入ること（片方を固定した 1 体問題とのちがい）を確かめる．与えられているのは万有引力の法則と，楕円の幾何学的な性質 $b^2=ap$ である．

【物理的考察】2 体の運動方程式は互いに結合しているが，重心の運動と相対運動に分けると，相対運動は「固定された力の中心のまわりの 1 体の運動」と同じ形になる．力は中心力なので角運動量が保存し（面積速度一定＝第 2 法則），周期は「楕円の面積 ÷ 面積速度」で求まる．したがって，面積速度 $h/2$ を楕円の形（$a,b$）と結びつけることが鍵になる．

【解法の選択】(2) で $u=1/r$ を使うのは，中心力の運動方程式が $u(\varphi)$ についての線形の方程式（ビネの式）になり，楕円解が直接得られるからである．時間 $t$ を消して軌道の形だけを問題にする．

(1) それぞれの運動方程式は
\[ m\ddot{\boldsymbol r}_m=-\frac{GMm}{r^3}\boldsymbol r,\qquad M\ddot{\boldsymbol r}_M=+\frac{GMm}{r^3}\boldsymbol r \]
（$\boldsymbol r$ は $M$ から $m$ に向かうので，$m$ が受ける力は $-\boldsymbol r$ 向き，作用・反作用で $M$ は $+\boldsymbol r$ 向き）．それぞれ質量で割って引くと
\[ \ddot{\boldsymbol r}=\ddot{\boldsymbol r}_m-\ddot{\boldsymbol r}_M=-\frac{GM}{r^3}\boldsymbol r-\frac{Gm}{r^3}\boldsymbol r=-G(M+m)\frac{\boldsymbol r}{r^3}. \]
よって $\boldsymbol{K=G(M+m)}$．換算質量 $\mu=Mm/(M+m)$ を使えば $\mu\ddot{\boldsymbol r}=-GMm\,\boldsymbol r/r^3$ とも書け，「質量 $\mu$ の粒子が固定された中心から力 $GMm/r^2$ を受ける」問題と同じである．

(2) 力が $\boldsymbol r$ に平行なので $\dfrac{d}{dt}(\boldsymbol r\times\dot{\boldsymbol r})=\boldsymbol r\times\ddot{\boldsymbol r}=\boldsymbol 0$．運動は $\boldsymbol r\times\dot{\boldsymbol r}$ に垂直な一定の平面内にあり，その大きさ $h=r^2\dot\varphi$ が一定である．極座標の動径方向の運動方程式は
\[ \ddot r-r\dot\varphi^2=-\frac{K}{r^2}. \]
$u=1/r$ と $\dot\varphi=hu^2$ を使って時間微分を $\varphi$ の微分に直す：
\[ \dot r=\frac{d}{dt}\frac1u=-\frac{1}{u^2}\frac{du}{d\varphi}\dot\varphi=-h\frac{du}{d\varphi},\qquad \ddot r=-h\frac{d^2u}{d\varphi^2}\dot\varphi=-h^2u^2\frac{d^2u}{d\varphi^2}. \]
代入して $-h^2u^2u''-h^2u^3=-Ku^2$，$h^2u^2$ で割ると
\[ \frac{d^2u}{d\varphi^2}+u=\frac{K}{h^2}. \]
一般解は $u=\dfrac{K}{h^2}\bigl(1+e\cos(\varphi-\varphi_0)\bigr)$．$\varphi_0=0$ に選ぶ（近点の向きを $\varphi=0$ にとる）と $r=\dfrac{h^2/K}{1+e\cos\varphi}$ で，$\boldsymbol{p=\dfrac{h^2}{K}}$．

(3) 面積速度は $\dfrac{dA}{dt}=\dfrac12r^2\dot\varphi=\dfrac h2$（一定）．1 周で掃く面積は楕円の面積 $\pi ab$ なので
\[ T=\frac{\pi ab}{h/2}=\frac{2\pi ab}{h}. \]
$h$ を $a,b$ で表す：(2) より $h=\sqrt{Kp}$，$b^2=ap$ より $p=b^2/a$ なので $h=b\sqrt{K/a}$．代入すると $b$ が消えて
\[ T=\frac{2\pi ab}{b\sqrt{K/a}}=2\pi\sqrt{\frac{a^3}{K}}=\boldsymbol{2\pi\sqrt{\frac{a^3}{G(M+m)}}}. \]
周期は長半径だけで決まり，離心率や角運動量によらない．

(4) $m\to0$ とした周期を $T_0=2\pi\sqrt{a^3/GM}$ とすると $\dfrac{T_0}{T}=\sqrt{\dfrac{M+m}{M}}=\sqrt{1+\dfrac mM}=\sqrt{1.0123}\approx\boldsymbol{1.0061}$．約 $0.6\%$，周期 $27.3$ 日では約 $4$ 時間のずれになり，月の観測精度では明らかに区別できる．逆にいえば，同じ $a$ と $T$ から求めた「中心の質量」は $M+m$ であり，1 体問題の式で求めると $m$ の分だけ過大になる．

【検算】次元：$a^3/(GM)$ は $\mathrm{m^3}/(\mathrm{m^3\,s^{-2}})=\mathrm{s^2}$．特別な場合：円軌道（$e=0$，$a=r$）では $r\dot\varphi^2=K/r^2$ から直接 $T=2\pi\sqrt{r^3/K}$ が出て一致する．極限：$m\ll M$ で 1 体問題の第 3 法則 $T^2=4\pi^2a^3/GM$ に戻る．保存則：(2) で使った $h$ 一定は，(1) の力が中心力であることだけから出ており，力の $r$ 依存によらない．

【一般化】太陽系の惑星では $T^2/a^3$ がわずかに惑星ごとに異なり，その差から惑星の質量が分かる（木星で $10^{-3}$ 程度）．分光連星（ME-06-004）では $a$ の代わりに視線速度から質量関数を作るが，そこでも組み合わせは $M+m$ である．力が $1/r^2$ でない場合（例：ME-01-212 の $-a/r+b/r^2$）には，(2) の $u$ の方程式に $u$ に比例する項が加わり（$u''+(1+\text{定数})u=\text{定数}$ の形），軌道は閉じなくなる（近点移動）．ただし ME-01-212 のとおり，この場合も動径方向の周期はエネルギーだけで決まる．逆 2 乗則に特有なのは，動径方向の周期と公転の周期が一致して軌道が閉じることである．""",
    idea=r"""相対座標に移ると 2 体問題は係数 $G(M+m)$ の 1 体問題になる．周期は「楕円の面積 ÷ 面積速度」で，ビネの式から得た $p=h^2/K$ と楕円の幾何 $b^2=ap$ を組み合わせると $b$ が消えて $a$ だけが残る．""",
    tags='導出問題,ケプラーの法則,2体問題,換算質量,面積速度,ビネの式',
    input="(1) K：G(M+m)\n(2) p：h^2/K\n(3) T：2π sqrt(a^3/(G(M+m)))\n(4) ≈1.0061",
))

# ---------------------------------------------------------------- 5. 非線形振動の振動数の振幅依存（難関院試）
P.append(dict(
    id='ME-01-645', tid='H-LINDSTEDT', subject='力学', field='質点の運動', level=4, minutes=40,
    theme='非線形振動の振幅による振動数のずれ：素朴な摂動の破綻とその修正',
    q=r"""質点の運動方程式が
\[ \ddot x+\omega_0^2x+\varepsilon x^3=0,\qquad x(0)=A,\quad \dot x(0)=0 \]
で与えられる（$\omega_0>0$，$|\varepsilon|A^2\ll\omega_0^2$）．
\begin{enumerate}
\item 解を $x=x_0+\varepsilon x_1+O(\varepsilon^2)$ と展開して $x_0$，$x_1$ を順に求めると，$\varepsilon x_1$ に $t\sin\omega_0t$ に比例する項が現れる．その係数を求めよ．また，この展開が近似として使える時間の範囲を $|\varepsilon|,A,\omega_0$ で評価し，その理由を述べよ．
\item (1) の困難を取り除く方法を考え，振動の角振動数 $\omega$ を $\varepsilon$ の 1 次まで求めよ．その方法がなぜ (1) の困難を避けられるのかも説明せよ．
\item 単振り子 $\ddot\theta+\omega_0^2\sin\theta=0$（振幅 $A$）に (2) を当てはめ，周期の比 $T/T_0$（$T_0=2\pi/\omega_0$）を $A$ の 2 次まで求めよ．
\item 振幅 $A=\pi/2$ の単振り子の周期は，数値積分によると $T/T_0\approx1.1803$ である．(3) の近似式の相対誤差を求めよ．また，(3) の近似式の誤差は $A$ の何次から生じるか答えよ．
\end{enumerate}""",
    answer=r"""(1) $-\dfrac{3\varepsilon A^3}{8\omega_0}$．$t\ll\dfrac{8\omega_0}{3|\varepsilon|A^2}$（その程度の時間で永年項が $A$ と同程度になる）　(2) $\omega=\omega_0+\dfrac{3\varepsilon A^2}{8\omega_0}$　(3) $T/T_0=1+\dfrac{A^2}{16}$　(4) 相対誤差 $\approx0.022$（$2.2\%$）．誤差は 4 次の項から生じる""",
    solution=r"""【問題の整理】非線形項 $\varepsilon x^3$ のある振動子で，振幅 $A$ による振動数のずれを求める．(1) は「素朴な摂動展開がなぜ長時間で破綻するか」，(2) はその修正，(3) は単振り子への応用，(4) は近似の誤差の評価である．問題文は解き方を指定していないので，何が困難の原因かを自分で見つける必要がある．

【物理的考察】非線形項があると，復元力の「ばね定数」が振幅によって実質的に変わり（$\varepsilon>0$ で硬く，$\varepsilon<0$ で柔らかく），振動数が $A$ に依存する．ところが $x_0=A\cos\omega_0t$ から出発する素朴な展開は，振動数を $\omega_0$ に固定したまま補正を足していく．振動数がわずかに違う 2 つの振動 $\cos\omega t$ と $\cos\omega_0t$ の差は，$\cos(\omega_0+\delta)t-\cos\omega_0t\approx-\delta\,t\sin\omega_0t$ のように時間に比例して大きくなる．(1) の $t\sin\omega_0t$ は，この「振動数のずれ」を誤って振幅の増大として表したものである．

【解法の選択】(2) では時間の尺度そのものを振幅に応じて変える（ポアンカレ＝リンドシュテットの方法）．$\tau=\omega t$ を新しい時間とし，$\omega$ も $\varepsilon$ で展開して，各次で共鳴を起こす項（永年項の源）がちょうど消えるように $\omega$ の補正を選ぶ．エネルギーが保存して運動は周期的であることが分かっているので，「周期解を探す」という要請が補正を決める条件になる．

(1) 0 次：$\ddot x_0+\omega_0^2x_0=0$，$x_0(0)=A$，$\dot x_0(0)=0$ より $x_0=A\cos\omega_0t$．

1 次：$\ddot x_1+\omega_0^2x_1=-x_0^3$，初期条件は $x_1(0)=\dot x_1(0)=0$（$x_0$ がすでに初期条件を満たしている）．$\cos^3\theta=\frac14(3\cos\theta+\cos3\theta)$ を使うと
\[ \ddot x_1+\omega_0^2x_1=-\frac{3A^3}{4}\cos\omega_0t-\frac{A^3}{4}\cos3\omega_0t. \]
右辺第 1 項は固有角振動数 $\omega_0$ そのもので振動する外力で，共鳴を起こす．$\ddot y+\omega_0^2y=F\cos\omega_0t$ の特解は $y=\dfrac{F}{2\omega_0}t\sin\omega_0t$（代入すると $\ddot y+\omega_0^2y=\frac{F}{2\omega_0}\cdot2\omega_0\cos\omega_0t$ で確かめられる）．$F=-3A^3/4$ として，$\varepsilon x_1$ の永年項は
\[ \varepsilon x_1\supset-\frac{3\varepsilon A^3}{8\omega_0}\,t\sin\omega_0t,\qquad \text{係数}\ \boldsymbol{-\frac{3\varepsilon A^3}{8\omega_0}}. \]
（第 2 項の特解 $\frac{A^3}{32\omega_0^2}\cos3\omega_0t$ と，初期条件を合わせる斉次解は有界なので問題にならない．）

使える時間：展開は「補正が主要項より小さい」ときだけ意味をもつ．永年項の大きさは $\frac{3|\varepsilon|A^3}{8\omega_0}t$ で，これが $A$ に比べて小さい必要があるので
\[ t\ll\frac{8\omega_0}{3|\varepsilon|A^2}. \]
$|\varepsilon|A^2\ll\omega_0^2$ でも，十分長い時間が経てば必ずこの条件が破れる．実際の解はエネルギー保存により有界なので，振幅が時間とともに増えるのは近似の誤りである．

(2) $\tau=\omega t$ とおくと $\dfrac{d}{dt}=\omega\dfrac{d}{d\tau}$ で，方程式は $\omega^2x''+\omega_0^2x+\varepsilon x^3=0$（$'$ は $\tau$ 微分）．$x$ を $\tau$ の周期 $2\pi$ の関数として探す．$x=x_0+\varepsilon x_1+\cdots$，$\omega=\omega_0+\varepsilon\omega_1+\cdots$ とし，$\omega^2=\omega_0^2+2\varepsilon\omega_0\omega_1+O(\varepsilon^2)$ を入れて $\varepsilon$ の次数ごとに分ける．

0 次：$\omega_0^2(x_0''+x_0)=0$ より $x_0=A\cos\tau$．

1 次：$\omega_0^2(x_1''+x_1)=-2\omega_0\omega_1x_0''-x_0^3=2\omega_0\omega_1A\cos\tau-\frac{3A^3}{4}\cos\tau-\frac{A^3}{4}\cos3\tau$．

$\cos\tau$ の項が残ると (1) と同じく $\tau\sin\tau$ が生じ，$x_1$ が周期的でなくなる．周期解であるためにはその係数が $0$：
\[ 2\omega_0\omega_1A=\frac{3A^3}{4}\quad\Longrightarrow\quad \omega_1=\frac{3A^2}{8\omega_0},\qquad \boldsymbol{\omega=\omega_0+\frac{3\varepsilon A^2}{8\omega_0}}. \]
なぜ困難が消えるか：素朴な展開では，振動数のずれ $\varepsilon\omega_1$ が，$\cos(\omega_0+\varepsilon\omega_1)t$ をテイラー展開した $-\varepsilon\omega_1t\sin\omega_0t$ の形でしか現れず，$t$ に比例して大きくなる．時間の尺度を $\omega$ ごと変えると，振動数のずれは位相 $\omega t$ の中に吸収され，展開の各項は有界のまま残る．展開の小さいパラメータは時間を含まない $\varepsilon A^2/\omega_0^2$ になる．ただし $\omega$ を 1 次で打ち切ると位相に $\varepsilon^2t$ 程度の誤差が残るので，近似が使えるのは $t\ll\omega_0^3/(\varepsilon^2A^4)$ まで（(1) より $\omega_0^2/(|\varepsilon|A^2)$ 倍長い）．

(3) $\sin\theta=\theta-\dfrac{\theta^3}{6}+O(\theta^5)$ より，$\ddot\theta+\omega_0^2\theta-\dfrac{\omega_0^2}{6}\theta^3\approx0$．(2) で $\varepsilon=-\omega_0^2/6$ とおくと $\omega=\omega_0\left(1-\dfrac{A^2}{16}\right)$．周期は $T=2\pi/\omega$ で，$A$ の 2 次までで
\[ \frac{T}{T_0}=\frac{1}{1-A^2/16}\approx\boldsymbol{1+\frac{A^2}{16}}. \]
$\varepsilon<0$（柔らかいばね）なので振動数は下がり，周期は延びる．

(4) $A=\pi/2$ で $1+\dfrac{(\pi/2)^2}{16}=1+\dfrac{2.4674}{16}=1.1542$．相対誤差は $\dfrac{1.1803-1.1542}{1.1803}\approx\boldsymbol{0.022}$（$2.2\%$）．

誤差の次数：(3) は 2 つの近似を含む．$\sin\theta$ を 3 次で打ち切ったこと（無視した $\theta^5/120$ の寄与は $A^4$ の次数）と，(2) を $\varepsilon$ の 1 次で止めたこと（$\varepsilon^2A^4/\omega_0^4\sim A^4$）である．どちらも $T/T_0$ に $\boldsymbol{A^4}$ の次数の補正を与える．実際，厳密な周期の展開は $T/T_0=1+\frac{A^2}{16}+\frac{11A^4}{3072}+\cdots$ で（ME-01-012 と同じ），$A=\pi/2$ で $A^4$ の項は $0.0218$，これを足すと $1.1760$ で誤差は $0.4\%$ に減る．残る誤差は $A^6$ の次数で，振幅を大きくすると展開そのものの収束が遅くなる（$A\to\pi$ で周期は対数的に発散する）．

【検算】次元：$\varepsilon x^3$ は $\omega_0^2x$ と同じ次元なので $\varepsilon$ は $[\mathrm{T^{-2}L^{-2}}]$，$\varepsilon A^2/\omega_0$ は $[\mathrm{T^{-1}}]$ で角振動数．別の方法との一致：エネルギー $E=\frac12\dot x^2+\frac12\omega_0^2x^2+\frac14\varepsilon x^4$ から周期を積分で表し，$\varepsilon$ について 1 次まで展開しても同じ $\omega_1$ が得られる．また，運動方程式に $x=A\cos\omega t$ を入れて $\cos\omega t$ の成分だけをつりあわせる（調和バランス法）と $-\omega^2+\omega_0^2+\frac34\varepsilon A^2=0$，$\omega\approx\omega_0+\frac{3\varepsilon A^2}{8\omega_0}$ で一致する．極限：$A\to0$ または $\varepsilon\to0$ で $\omega\to\omega_0$．

【一般化】同じ考え方は，ファン・デル・ポール振動子の振幅の決定（多重尺度法），量子力学の非調和振動子のエネルギー準位の 1 次の補正（QM-05-009：$\langle x^4\rangle$ が古典の $\frac38A^4$ に対応する），正準摂動論（AM-05-012：作用変数ごとの振動数のずれ）にもつながる．「長時間で発散する補正は，パラメータの再定義（ここでは振動数）で吸収できる」というくり込みの考え方の，最も簡単な例でもある．""",
    idea=r"""素朴な摂動で現れる $t\sin\omega_0t$ は振動数のずれを振幅の増大と取り違えたもの．時間の尺度を $\omega t$ に変え，共鳴項が消えるように $\omega$ の補正を選ぶと，各次の補正は有界に保たれる（1 次で打ち切った近似は，位相の誤差が $\varepsilon^2t$ 程度で積もるので $t\ll\omega_0^3/(\varepsilon^2A^4)$ まで使える）．""",
    tags='導出問題,非線形振動,摂動論,永年項,リンドシュテットの方法,単振り子,近似の誤差',
    input="(1) 係数：-3 ε A^3/(8 ω_0)\n(2) ω：ω_0 + 3 ε A^2/(8 ω_0)\n(3) T/T_0：1 + A^2/16\n(4) 相対誤差：≈0.022 (5%) ; 次数：4",
))

# ---------------------------------------------------------------- 6. 膨張する空洞の熱放射（難関院試：2 つの方法・条件の変更）
P.append(dict(
    id='AS-02-330', tid='H-PHOTONGAS', subject='宇宙物理学', field='宇宙論', level=3, minutes=35,
    theme='膨張する宇宙の熱放射と物質の温度：熱力学と赤方偏移の 2 つの見方',
    q=r"""一様等方に膨張する宇宙の中の，宇宙とともに膨張する体積 $V\propto R^3$（$R$ はスケール因子）の領域を考える．一様なので，この領域の境界を通る正味の熱の出入りはない．熱放射は内部エネルギー $U_\gamma=aVT^4$，圧力 $p_\gamma=\dfrac13aT^4$（$a$ は定数）をもつ．
\begin{enumerate}
\item 熱放射だけがあるとき，熱力学第 1 法則から温度 $T$ が $R^n$ に比例することを示し，$n$ を求めよ．
\item 同じ結論を，熱力学を使わずに導け．光子どうしは相互作用せず，膨張とともに各光子の波長は $R$ に比例して伸びる．温度 $T$ のプランク分布で，振動数 $\nu$ のモードの平均占有数は $\dfrac{1}{e^{h\nu/k_BT}-1}$ である．
\item 熱放射と相互作用しない単原子分子の理想気体（粒子数 $N$ 一定，$U=\frac32Nk_BT$）だけがあるとき，$T\propto R^m$ となる $m$ を求めよ．
\item 熱放射と単原子分子の理想気体が頻繁に衝突して同じ温度 $T$ を保つとき，$\dfrac{d\ln T}{d\ln R}$ を $x=\dfrac{Nk_B}{aVT^3}$ で表せ．また，現在の宇宙で $x$ が $10^{-9}$ 程度であることから何が言えるか述べよ．
\end{enumerate}""",
    answer=r"""(1) $n=-1$　(2) 記述（解説を参照．占有数が保存し $h\nu/k_BT$ が一定）　(3) $m=-2$　(4) $\dfrac{d\ln T}{d\ln R}=-\dfrac{4+3x}{4+\frac32x}$．$x\approx10^{-9}$ では $T\propto1/R$ がよい近似で，温度は放射が決める""",
    solution=r"""【問題の整理】膨張する空洞の中の放射と物質の温度が，スケール因子 $R$ とともにどう下がるかを求める．(1) は熱力学による方法，(2) は光子の赤方偏移による方法で，2 つの独立な見方が同じ答えを与えるかを確かめる．(3)(4) は物質が加わると結論がどう変わるかという条件の変更である．

【物理的考察】「一様なので熱の出入りがない」ことが要点である．どの領域も周囲とまったく同じ状態にあるので，境界を通って熱が流れる理由がない．したがって膨張は断熱的で，ゆっくり（準静的に）進むなら等エントロピーでもある．放射は圧力をもつので，膨張するとき $p\,dV$ の仕事をして内部エネルギーを失う．

【解法の選択】(1)(3)(4) は $dU=-p\,dV$（$d'Q=0$ の第 1 法則）に状態方程式を入れるだけで解ける．(2) では熱力学を使わず，モードごとの占有数が膨張で変わらないことから出発する．同じ結論が 2 つの方法で得られれば，仮定（準静的・断熱・相互作用なし）の整合性を確かめたことになる．

(1) $dU_\gamma=-p_\gamma dV$ に $U_\gamma=aVT^4$，$p_\gamma=\frac13aT^4$ を入れる：
\[ 4aVT^3dT+aT^4dV=-\frac13aT^4dV\quad\Longrightarrow\quad 4\frac{dT}{T}=-\frac43\frac{dV}{V}. \]
$\dfrac{dT}{T}=-\dfrac13\dfrac{dV}{V}$ より $T\propto V^{-1/3}\propto R^{-1}$，$\boldsymbol{n=-1}$．これはエントロピー $S_\gamma=\frac43aVT^3$ が一定であることと同じである（TD-02-014 の (1)）．

(2) 光子どうしが相互作用しないので，膨張の間に光子は生まれも消えもせず，あるモードにいた光子は膨張とともに伸びた同じモードに移るだけである．したがって各モードの占有数は保存する．一方，モードの振動数は $\nu\propto1/\lambda\propto1/R$ で下がる．初めの温度 $T_1$ のプランク分布で振動数 $\nu_1$ のモードの占有数 $\dfrac{1}{e^{h\nu_1/k_BT_1}-1}$ は，膨張後に振動数 $\nu_2=\nu_1R_1/R_2$ のモードの占有数になる．これがすべての $\nu_1$ について温度 $T_2$ のプランク分布の値 $\dfrac{1}{e^{h\nu_2/k_BT_2}-1}$ と一致するには，すべてのモードで $h\nu/k_BT$ が保たれればよい：$\nu_2/T_2=\nu_1/T_1$，すなわち $T_2=T_1R_1/R_2$．よって分布はプランク分布の形を保ったまま，温度が $T\propto1/R$ で下がる．(1) と同じ $n=-1$ が得られた．（モードの数も体積とともに増えるが，モードの密度 $\propto\nu^2d\nu\,V$ は $R^{-3}\cdot R^3$ で不変なので，「モードごとの占有数」で考えれば数え方の問題は生じない．）

(3) $dU=-p\,dV$ に $U=\frac32Nk_BT$，$p=Nk_BT/V$ を入れる：
\[ \frac32Nk_B\,dT=-\frac{Nk_BT}{V}dV\quad\Longrightarrow\quad \frac{dT}{T}=-\frac23\frac{dV}{V}. \]
$T\propto V^{-2/3}\propto R^{-2}$，$\boldsymbol{m=-2}$（断熱指数 $5/3$ の $TV^{\gamma-1}=$ 一定と同じ）．放射より速く冷える．運動量で見ると，非相対論的な粒子の運動量も $p\propto1/R$ で下がり，運動エネルギー $\propto p^2$ は $R^{-2}$ になる．

(4) 両者が同じ温度を保つとき，全体のエネルギーについて $d(U_\gamma+U)=-(p_\gamma+p)\,dV$：
\[ 4aVT^3dT+aT^4dV+\frac32Nk_BdT=-\frac13aT^4dV-\frac{Nk_BT}{V}dV. \]
$dT$ の項と $dV$ の項に分けて
\[ \left(4aVT^3+\frac32Nk_B\right)dT=-\left(\frac43aT^4+\frac{Nk_BT}{V}\right)dV. \]
両辺を $aVT^4$ で割り，$x=Nk_B/(aVT^3)$ を使うと $\left(4+\frac32x\right)\dfrac{dT}{T}=-\left(\frac43+x\right)\dfrac{dV}{V}$．$\dfrac{dV}{V}=3\dfrac{dR}{R}$ を入れて
\[ \boldsymbol{\frac{d\ln T}{d\ln R}=-\frac{4+3x}{4+\frac32x}}. \]
$x$ は（物質の粒子数）／（放射のエントロピー）の目安で，現在の宇宙では光子 1 個あたりのバリオン数が $10^{-9}$ 程度なので $x$ も同程度に小さい．このとき $\dfrac{d\ln T}{d\ln R}=-1-\dfrac38x+O(x^2)$ で，物質があっても温度は $T\propto1/R$ でほとんど変わらない．熱容量は放射が圧倒的に大きく，物質は放射に温度を「押しつけられる」．物質だけなら $R^{-2}$ で冷えるはずなので，物質が放射と結合している間（宇宙の晴れ上がりまで）は物質も放射と同じ温度で冷える．

【検算】極限：$x\to0$ で $-1$（(1)），$x\to\infty$ で $-\dfrac{3x}{\frac32x}=-2$（(3)）に一致する．次元：$x$ は $Nk_B$（$\mathrm{J/K}$）と $aVT^3$（$aT^4$ がエネルギー密度なので $aVT^3$ は $\mathrm{J/K}$）の比で無次元．エントロピー：放射のエントロピー $\frac43aVT^3$ と理想気体のエントロピー $Nk_B\ln(VT^{3/2})+$ 定数 の和が一定という条件 $d\left(\frac43aVT^3\right)+Nk_B\left(\frac{dV}{V}+\frac32\frac{dT}{T}\right)=0$ に $T$ を掛けて整理すると，(4) の途中の式 $\left(4aVT^3+\frac32Nk_B\right)dT=-\left(\frac43aT^4+\frac{Nk_BT}{V}\right)dV$ と一致する（準静的な断熱変化は等エントロピー）．

【一般化】(2) の考え方は，放射が物質と相互作用しなくなった後（宇宙マイクロ波背景放射）にも使え，現在の約 $2.7\,\mathrm{K}$ のプランク分布が保たれていることの説明になる．$x$ は厳密には一定でないことに注意：(4) の式は各瞬間の $x$ で成り立つ局所的な関係で，$T\propto1/R$ なら $aVT^3$ は一定，$N$ も一定なので，$x$ はほぼ一定に保たれる．""",
    idea=r"""一様な膨張は断熱的．放射は $p\,dV$ の仕事でエネルギーを失い $T\propto1/R$，これは光子の波長の伸びとプランク分布の形の保存からも出る．物質が混ざっても熱容量の大きい放射が温度を決める．""",
    tags='導出問題,熱放射,宇宙論,赤方偏移,プランク分布,分野横断',
    input="(1) n：-1\n(2) 記述：占有数が保存し hν/k_BT が一定になる\n(3) m：-2\n(4) dlnT/dlnR：-(4+3x)/(4+3x/2)",
))

# ---------------------------------------------------------------- 7. カノニカル分布の導出と成立条件
P.append(dict(
    id='SM-02-351', tid='D-CANONICAL', subject='統計力学', field='カノニカル分布', level=2, minutes=25,
    theme='熱浴と接する系のカノニカル分布を導き，近似の精度を評価する',
    q=r"""注目する系 S と，それよりはるかに大きい熱浴 R からなる孤立系を考える．全エネルギーは $E$ に固定され，S と R の相互作用は弱く，エネルギーは $E=\epsilon+E_R$ と和に分けられる．孤立系は等重率の原理に従う．熱浴の状態数を $\Omega_R(E_R)$ とする．
\begin{enumerate}
\item S がエネルギー $\epsilon_i$ のある 1 つの微視状態 $i$ にある確率 $P_i$ が $\Omega_R(E-\epsilon_i)$ に比例することを説明せよ．
\item $\ln\Omega_R(E-\epsilon)$ を $\epsilon$ について展開し，1 次まで残すと $P_i\propto e^{-\epsilon_i/k_BT}$ となることを導け．ここで $T$ をどのように定義したかを明記せよ．
\item 展開の 2 次の項を，熱浴の熱容量 $C_R=\left(\dfrac{\partial E_R}{\partial T}\right)$ を用いて表せ．$\epsilon=k_BT$ のとき，2 次の項と 1 次の項の大きさの比を $k_B,C_R$ で表せ．
\item 熱浴が $\Omega_R(E_R)\propto E_R^{bN}$（$N$ は熱浴の粒子数，$b$ は定数）で表されるとき，(3) の比を $b,N$ で表せ．また，カノニカル分布が成り立たなくなるのはどのような場合か，2 つ以上挙げよ．
\end{enumerate}""",
    answer=r"""(1) 記述（解説を参照）　(2) $\dfrac{1}{k_BT}=\dfrac{\partial\ln\Omega_R}{\partial E_R}$ と定義して $P_i\propto e^{-\epsilon_i/k_BT}$　(3) 2 次の項は $-\dfrac{\epsilon^2}{2k_BT^2C_R}$，比は $\dfrac{k_B}{2C_R}$　(4) $\dfrac{1}{2bN}$．熱浴が小さい・相互作用が強くエネルギーが和に分かれない・長距離力 など""",
    solution=r"""【問題の整理】カノニカル分布 $P_i\propto e^{-\epsilon_i/k_BT}$ を，孤立系の等重率の原理だけから導く．あわせて，どの近似を使い，その誤差がどれほどかを評価する．出発点は「孤立系では，許されるすべての微視状態が等しい確率で現れる」という原理と，エネルギーの加法性である．

【物理的考察】S が特定の状態 $i$ にあると決めると，熱浴に残るエネルギーは $E-\epsilon_i$ に決まる．全系の状態はすべて等しい確率なので，「S が $i$ にある」確率は，それと両立する全系の状態の数，すなわち熱浴の状態の数に比例する．熱浴の状態数はエネルギーとともに急激に増えるので，S が少しでもエネルギーを取ると熱浴の状態数は大きく減る．これが指数関数の形を生む．

【解法の選択】$\Omega_R$ そのものを展開すると，熱浴が大きいほど高次の項が大きくなって展開が意味をなさない（$\Omega_R\propto E_R^{bN}$ を見よ）．そこでゆっくり変わる $\ln\Omega_R$（示量的な量で，熱浴のエントロピー $S_R=k_B\ln\Omega_R$）を展開する．

(1) 等重率の原理により，エネルギー $E$ の全系の微視状態は等確率である．S の状態を $i$ に固定したとき，全系の状態の数は（S の状態の数 $1$）×（熱浴がエネルギー $E-\epsilon_i$ をもつ状態の数）$=\Omega_R(E-\epsilon_i)$ である．相互作用が弱くエネルギーが和に分かれるので，S の状態と R の状態は独立に数えられる．よって $P_i\propto\Omega_R(E-\epsilon_i)$．$P_i$ は 1 つの微視状態の確率で，同じエネルギーの状態が $g$ 個あれば，そのエネルギーをとる確率は $g$ 倍になる．

(2) $\epsilon\ll E$ として展開する：
\[ \ln\Omega_R(E-\epsilon)=\ln\Omega_R(E)-\epsilon\,\frac{\partial\ln\Omega_R}{\partial E_R}\bigg|_{E}+\frac{\epsilon^2}{2}\,\frac{\partial^2\ln\Omega_R}{\partial E_R^2}\bigg|_{E}-\cdots. \]
熱浴の温度を $\boldsymbol{\dfrac{1}{k_BT}=\dfrac{\partial\ln\Omega_R}{\partial E_R}}$ で定義する（エントロピー $S_R=k_B\ln\Omega_R$ を使えば熱力学の $1/T=\partial S/\partial E$ と同じ）．1 次まで残して指数をとると
\[ P_i\propto\Omega_R(E)\,e^{-\epsilon_i/k_BT}\propto\boldsymbol{e^{-\epsilon_i/k_BT}}. \]
$\Omega_R(E)$ は $i$ によらない定数なので，規格化の定数（$1/Z$）に入る．$T$ は熱浴の性質だけで決まり，S の性質は入っていない．

(3) 2 次の係数は $1/k_BT$ をもう一度微分したもの：
\[ \frac{\partial^2\ln\Omega_R}{\partial E_R^2}=\frac{\partial}{\partial E_R}\frac{1}{k_BT}=-\frac{1}{k_BT^2}\frac{\partial T}{\partial E_R}=-\frac{1}{k_BT^2C_R}. \]
よって 2 次の項は $\boldsymbol{-\dfrac{\epsilon^2}{2k_BT^2C_R}}$．1 次の項 $\epsilon/k_BT$ との比は $\dfrac{\epsilon}{2TC_R}$ で，$\epsilon=k_BT$ のとき $\boldsymbol{\dfrac{k_B}{2C_R}}$．

(4) $\ln\Omega_R=bN\ln E_R+$ 定数 より $\dfrac{1}{k_BT}=\dfrac{bN}{E_R}$，$E_R=bNk_BT$，$C_R=bNk_B$．比は $\dfrac{k_B}{2bNk_B}=\boldsymbol{\dfrac{1}{2bN}}$．熱浴の粒子数が $10^{20}$ 程度なら完全に無視できるが，$N$ が小さいと無視できない．実際，この熱浴では展開せずに $P(\epsilon)\propto(1-\epsilon/E)^{bN}$ が厳密に求まり（SM-01-005 と同じ形），$bN\to\infty$ で初めて $e^{-\epsilon/k_BT}$ に近づく．

成り立たなくなる場合：
・熱浴が小さい（$C_R$ が $k_B$ と同程度）．上の比が無視できない．
・S と R の相互作用が強く，エネルギーが $\epsilon+E_R$ と和に分けられない（界面のエネルギーが無視できない小さな系など）．(1) の「独立に数える」が成り立たない．
・重力のような長距離力の系．エネルギーが示量的でなく，熱容量が負になることもあり，(2)(3) の展開が意味を失う．
・全系が平衡に達していない（等重率の原理の前提が成り立たない）．

【検算】次元：$\partial\ln\Omega/\partial E$ は $1/\mathrm{J}$ なので $k_BT$ はエネルギー．$k_B/C_R$ は無次元．符号：$\Omega_R$ が $E_R$ の増加関数なら $T>0$．2 次の係数が負（$C_R>0$）であることは，$\ln\Omega_R$ が上に凸，すなわち熱浴が熱的に安定であることを表す．特別な場合：S が 2 準位系なら $P_1/P_0=e^{-\Delta/k_BT}$ で，SM-02-007 の分配関数の出発点と一致する．

【一般化】同じ手順で，粒子もやりとりする熱浴を考えて $\ln\Omega_R(E-\epsilon,N_R-n)$ を展開すれば，化学ポテンシャル $\mu$ を $-\mu/k_BT=\partial\ln\Omega_R/\partial N_R$ で定義して大カノニカル分布 $P\propto e^{-(\epsilon-\mu n)/k_BT}$ が得られる．(3) の 2 次の項の係数 $1/(k_BT^2C_R)$ は，熱浴のエネルギーのゆらぎ $k_BT^2C_R$ の逆数で，熱浴を有限にしたときの補正として現れる．""",
    idea=r"""等重率の原理で $P_i\propto\Omega_R(E-\epsilon_i)$．示量的な $\ln\Omega_R$ を展開すると 1 次の係数が温度を定義し，2 次の項は $k_B/C_R$ 程度で大きな熱浴では無視できる．""",
    tags='導出問題,カノニカル分布,ボルツマン因子,等重率の原理,熱浴,近似の精度',
    input="(1) 記述：全系の状態は等確率で，S を i に固定すると熱浴の状態の数だけ全系の状態がある\n(2) 記述：1/k_BT=∂lnΩ_R/∂E_R と定義すると P_i∝exp(-ε_i/k_BT)\n(3) 比：k_B/(2 C_R)\n(4) 比：1/(2 b N)",
))


def main():
    out = Path(__file__).resolve().parent / 'v018-derivations.json'
    out.write_text(json.dumps(P, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'書いた：{out}（{len(P)} 問）')


if __name__ == '__main__':
    main()
