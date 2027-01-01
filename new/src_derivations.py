#!/usr/bin/env python3
"""導出問題の体系（content/derivations.json）と問題セット（content/collections/col-derivation.json）の元。

    python3 new/src_derivations.py

各項目＝「導く対象の法則・公式」1 つ。stages：derive（導く）→ apply（基本に使う）→ extend（条件を変えて使う）→ limits（成立条件を検討する）。
既存の問題は ID で結ぶだけで，中身は変えない。AI（Claude）が問題文を読んで段に割り当てた。人の確認前（review.status = ai-draft）。
"""
import json
from pathlib import Path

D = [
 dict(id='em-wave-equation', name='電磁波の波動方程式', subject='電磁気学',
      result=r'\nabla^2\boldsymbol E=\frac{1}{c^2}\frac{\partial^2\boldsymbol E}{\partial t^2},\quad c=\frac{1}{\sqrt{\varepsilon_0\mu_0}}',
      start='マクスウェル方程式（微分形）', laws=['ファラデーの法則', 'アンペール＝マクスウェルの法則', 'ガウスの法則'],
      prerequisites=['ベクトル解析の恒等式 ∇×(∇×A)=∇(∇·A)−∇²A', '平面波と分散関係'],
      assumptions=['電荷・電流なし（真空）', '一様・線形な媒質', '場が 2 回連続微分可能'],
      validity='一様な線形媒質の中．媒質中では c → 1/√(εμ)', breakdown=['導体中（伝導電流で拡散型の項が加わる：表皮効果）', '不均一な媒質（∇·E≠0 になりうる）', '非線形光学'],
      special=['σ→0 で真空の波動方程式', '平面波は横波で B=E/c'],
      stages=dict(derive=['EM-05-290'], apply=['EM-05-025', 'EM-05-017'], extend=['EM-05-151', 'EM-05-156'], limits=['EM-05-290'])),
 dict(id='interface-conditions', name='電磁場の境界条件（法線成分・接線成分）', subject='電磁気学',
      result=r'D_{2n}-D_{1n}=\sigma_{\mathrm f},\qquad E_{1t}=E_{2t}',
      start='ガウスの法則と周回積分の積分形', laws=['ガウスの法則', 'ファラデーの法則（積分形）'],
      prerequisites=['面積分・線積分', '電束密度 D と分極'],
      assumptions=['場が境界の両側で有限', '体積電荷密度が有限（面電荷は別に数える）'],
      validity='静電場・時間変化する場のどちらでも（接線成分は磁束の時間変化が面積 0 で消えるため）', breakdown=['表面に面電流・面電荷が集中する理想化（完全導体）では跳びが生じる'],
      special=['ε2→∞ で接地導体の鏡像', 'ε1=ε2 で境界なし'],
      stages=dict(derive=['EM-02-793'], apply=['EM-02-012', 'EM-05-029'], extend=['EM-02-004', 'EM-03-013'], limits=['EM-02-793'])),
 dict(id='lorentz-transformation', name='ローレンツ変換', subject='特殊相対論',
      result=r"x'=\gamma(x-vt),\quad t'=\gamma\left(t-\frac{vx}{c^2}\right),\quad \gamma=\frac{1}{\sqrt{1-v^2/c^2}}",
      start='一様性・相対性原理・光速不変', laws=['相対性原理', '光速不変の原理'],
      prerequisites=['慣性系', '1 次変換'], assumptions=['時空の一様性（1 次式）', '空間の等方性', 'どの慣性系でも光速は c'],
      validity='慣性系どうし（|v|<c）', breakdown=['加速度系・重力場（一般相対論）'],
      special=['v≪c かつ |x|≪c²|t|/v でガリレイ変換', '世界間隔 x²−c²t² が不変'],
      stages=dict(derive=['SR-01-238'], apply=['SR-01-006', 'SR-01-007'], extend=['SR-01-016', 'SR-01-021'], limits=['SR-01-238'])),
 dict(id='kepler-third-law', name='ケプラーの第 3 法則（2 体問題）', subject='力学',
      result=r'T=2\pi\sqrt{\frac{a^3}{G(M+m)}}',
      start='万有引力の法則と運動方程式', laws=['運動方程式', '角運動量保存（面積速度一定）'],
      prerequisites=['極座標の運動方程式', '楕円の幾何（b²=ap）'], assumptions=['2 体だけ', '球対称な天体（点とみなせる）', '逆 2 乗の力'],
      validity='孤立した 2 体の束縛軌道', breakdown=['第 3 の天体の摂動', '逆 2 乗からのずれ（近点移動）', '一般相対論的効果'],
      special=['m≪M で 1 体問題の式', '円軌道で直接計算と一致'],
      stages=dict(derive=['ME-03-334'], apply=['ME-06-001', 'ME-06-004'], extend=['ME-03-161', 'ME-06-009'], limits=['ME-01-212'])),
 dict(id='amplitude-dependent-frequency', name='非線形振動の振動数の振幅依存', subject='力学',
      result=r'\omega=\omega_0+\frac{3\varepsilon A^2}{8\omega_0}+O(\varepsilon^2)\quad(\ddot x+\omega_0^2x+\varepsilon x^3=0)',
      start='運動方程式と摂動展開', laws=['運動方程式', 'エネルギー保存（周期性）'],
      prerequisites=['強制振動と共鳴', '三角関数の積和公式'], assumptions=['|ε|A²≪ω0²', '散逸なし'],
      validity='振幅が小さい弱非線形の範囲', breakdown=['素朴な摂動は t ~ ω0/(|ε|A²) で破綻（永年項）', '振幅が大きい（振り子で A→π）'],
      special=['単振り子 T/T0 ≈ 1+A²/16', 'ε→0 で調和振動'],
      stages=dict(derive=['ME-01-645'], apply=['ME-01-012', 'ME-01-011'], extend=['AM-05-012', 'QM-05-009'], limits=['ME-01-645'])),
 dict(id='canonical-distribution', name='カノニカル分布（ボルツマン因子）', subject='統計力学',
      result=r'P_i=\frac{e^{-\epsilon_i/k_BT}}{Z},\qquad \frac{1}{k_BT}=\frac{\partial\ln\Omega_R}{\partial E_R}',
      start='等重率の原理（孤立系）', laws=['等重率の原理', 'エネルギーの加法性'],
      prerequisites=['状態数とエントロピー'], assumptions=['熱浴が十分大きい', '系と熱浴の相互作用が弱い'],
      validity='熱浴の熱容量 C_R ≫ k_B', breakdown=['有限の熱浴（補正は k_B/2C_R 程度）', '長距離力の系', '強い相互作用'],
      special=['2 準位系で P1/P0=e^{−Δ/kT}'],
      stages=dict(derive=['SM-02-351', 'SM-01-005'], apply=['SM-02-006', 'SM-02-007'], extend=['SM-02-001', 'SM-02-003'], limits=['SM-01-005'])),
 dict(id='radiation-adiabatic', name='断熱膨張する熱放射の温度（T∝1/R）', subject='宇宙物理学',
      result=r'T\propto V^{-1/3}\propto R^{-1}',
      start='熱力学第 1 法則と放射の状態方程式', laws=['熱力学第 1 法則', 'プランク分布', '赤方偏移'],
      prerequisites=['放射の U=aVT⁴，p=U/3V'], assumptions=['準静的・断熱（一様性）', '光子の数が保存'],
      validity='放射が支配的な系', breakdown=['物質の熱容量が無視できないとき（x が大きい）'],
      special=['物質だけなら T∝R^{−2}'],
      stages=dict(derive=['AS-02-330'], apply=['TD-02-014'], extend=['AS-02-330'], limits=['AS-02-330'])),
 dict(id='cp-minus-cv', name='定圧比熱と定積比熱の差', subject='熱力学',
      result=r'C_p-C_V=\frac{TV\alpha^2}{\kappa_T}',
      start='エントロピー S(T,V) とマクスウェルの関係式', laws=['熱力学第 1・第 2 法則', 'マクスウェルの関係式'],
      prerequisites=['偏微分の連鎖律'], assumptions=['単一成分の平衡状態'],
      validity='安定な平衡状態（κ_T>0）', breakdown=['相転移点（α，κ_T が発散）'],
      special=['理想気体で C_p−C_V=R'],
      stages=dict(derive=['TD-03-002'], apply=['TD-03-017'], extend=['TD-03-022', 'TD-03-045'], limits=['TD-03-002'])),
 dict(id='poynting-theorem', name='ポインティングの定理（電磁場のエネルギー保存）', subject='電磁気学',
      result=r'\frac{\partial u}{\partial t}+\nabla\cdot\boldsymbol S=-\boldsymbol J\cdot\boldsymbol E',
      start='マクスウェル方程式', laws=['ファラデーの法則', 'アンペール＝マクスウェルの法則'],
      prerequisites=['∇·(E×H) の展開'], assumptions=['線形・分散のない媒質'],
      validity='線形媒質', breakdown=['分散のある媒質（エネルギー密度の定義が変わる）'],
      special=['平面波で S=cu'],
      stages=dict(derive=['EM-05-017'], apply=['EM-05-028', 'EM-05-156'], extend=['EM-02-532'], limits=[])),
 dict(id='ladder-operators', name='生成・消滅演算子と調和振動子の準位', subject='量子力学',
      result=r'E_n=\hbar\omega\left(n+\tfrac12\right),\quad [a,a^\dagger]=1',
      start='交換関係 [x,p]=iħ', laws=['正準交換関係'],
      prerequisites=['演算子の交換子'], assumptions=['ノルムが非負（N=a†a≥0）'],
      validity='調和ポテンシャル', breakdown=['非調和項（摂動で補正）'],
      special=['基底状態 a|0⟩=0'],
      stages=dict(derive=['QF-02-001'], apply=['QM-02-001'], extend=['QM-02-009', 'QM-02-152'], limits=['QM-02-088'])),
]
# 問題セット：導く → 使う → 条件を変える の順に並べる（各項目の derive・apply・extend の最初の問題）。
# 正規のデータ（content/problems）にある問題だけ。v0.18 で AI が作った導出問題 7 問は new/v018-derivations.json に
# 置いたまま（人の確認の前は正規のデータに入れない）。確認を経て取り込めば，このスクリプトを走らせ直すと入る
def published():
    root = Path(__file__).resolve().parent.parent
    return {p['id'] for f in (root / 'content' / 'problems').glob('*.json') for p in json.loads(f.read_text(encoding='utf-8'))}


PUB = published()
items, seen = [], set()
for d in D:
    for st in ('derive', 'apply', 'extend'):
        for pid in [x for x in d['stages'][st] if x in PUB][:2 if st == 'derive' else 1]:
            if pid not in seen:
                seen.add(pid)
                items.append({'id': pid})


def main():
    root = Path(__file__).resolve().parent.parent
    cat = {'schema': 'spinoza.derivations/1',
           'note': '有名な法則・公式を「導く」問題と，それを「使う」問題を結ぶ体系（v0.18）。段：derive 導く → apply 基本に使う → extend 条件を変えて使う → limits 成立条件を検討する。AI（Claude）が問題文を読んで割り当てた。人の確認前。段には，人の確認待ちで正規のデータにまだ無い問題（new/v018-derivations.json）の ID も入る。アプリ用のデータ（data/derivations.json）には公開中の問題だけを出し，導く問題が公開されていない項目は出さない。',
           'review': {'status': 'ai-draft', 'by': 'Claude（AI）', 'human': None},
           'items': D}
    (root / 'content' / 'derivations.json').write_text(json.dumps(cat, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    col = {'id': 'col-derivation', 'schema': 'lemma.collection/1', 'title': '導いてから使う（有名な結果の導出）',
           'description': '有名な法則・公式を自分で導き（導出問題），その法則を基本の問題に使い，条件を変えた問題に広げる順に並べた。導出問題は「どの仮定からどの結論が出たか」を問う。AI 作成・人の確認前。',
           'level': 2, 'order': 5, 'items': items}
    (root / 'content' / 'collections' / 'col-derivation.json').write_text(json.dumps(col, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'導出の項目 {len(D)}・問題セット {len(items)} 問')


if __name__ == '__main__':
    main()
