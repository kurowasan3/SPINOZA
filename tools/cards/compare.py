#!/usr/bin/env python3
r"""解法カードの「使い分け」（compare）：他のカードとどう選び分けるか。
`python3 tools/cards/compare.py` で content/techniques.json の compare を置き換える（ほかの項目は変えない）。
人が物理の確認をしたカードでは、compare は確認のあとに足した項目なので、techreview.py が「要再確認」と出す。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
C = lambda i, how: {'id': i, 'how': how}   # noqa: E731

COMPARE = {
    'momentum-conservation': [
        C('energy-conservation', '衝突の前後を結ぶとき、運動量はいつも使えるが、運動エネルギーは弾性衝突のときだけ。両方使えれば式が 2 本になり、未知数 2 つが決まる。'),
        C('equation-of-motion', '途中の力が分かっていて時間変化を問うなら運動方程式。力が分からない（撃力・内力）なら運動量保存。')],
    'energy-conservation': [
        C('equation-of-motion', '時刻を問わず位置と速さの関係だけを知りたいならエネルギー。時間変化や力（張力・垂直抗力）を問うなら運動方程式。'),
        C('momentum-conservation', '衝突・分裂の瞬間は運動量、その前後のなめらかな運動はエネルギー、と区間を分けて使う。')],
    'angular-momentum-conservation': [
        C('energy-conservation', '中心力では両方を使って、r だけの 1 次元の問題（有効ポテンシャル）にする。'),
        C('momentum-conservation', '固定軸のある物体への衝突では、軸から撃力が働くので運動量は保存しないが、軸のまわりの角運動量は保存する。')],
    'gauss-law': [
        C('symmetry-reduction', 'ガウスの法則で電場が出るのは、対称性から向きと大きさが一定だと言えるときだけ。言えなければクーロンの法則の積分か電位から。'),
        C('image-method', '導体の近くの点電荷は対称性が低く、ガウスの法則では電場が求まらない。境界条件を鏡像電荷で満たす。'),
        C('integral-theorems', r'微分形 $\nabla\cdot\boldsymbol E=\rho/\varepsilon_0$ と積分形は、発散定理で行き来する。')],
    'dimensional-analysis': [
        C('limit-check', '次元解析は答えの形（べき）を、極限は係数や関数の形の一部を確かめる。両方を組み合わせて検算する。')],
    'limit-check': [
        C('dimensional-analysis', '極限で確かめられない項の誤り（次元の違う項の混入）は次元解析で見つかる。'),
        C('perturbation', '摂動の答えは、摂動を 0 にした極限で無摂動の答えに戻るかで確かめる。')],
    'symmetry-reduction': [
        C('find-conserved', '連続的な対称性は保存量を与え、離散的な対称性（鏡映・入れ替え）は 0 になる成分や状態の分類を与える。運動の問題では保存量、場の問題では変数を減らすのに使うことが多い。'),
        C('coordinate-choice', '対称性を見つけたら、それに合う座標を選ぶと方程式が分離する。')],
    'boundary-conditions': [
        C('separation-of-variables', '変数分離で出た一般解を、境界条件でとびとびの固有値に絞る。2 つは組で使う。'),
        C('green-function', '源があるときは、境界条件をグリーン関数そのものに課す（平面・球なら鏡像法で作れる）。')],
    'linearization': [
        C('normal-modes', '1 自由度なら線形化で ω が出る。自由度が複数なら、線形化したあと基準振動に分ける。'),
        C('perturbation', '線形化は 2 次で止める。振幅による周期のずれなど、その次の補正は摂動展開で。')],
    'normal-modes': [
        C('symmetry-reduction', '対称な系では、対称・反対称の組合せがそのままモードになることが多く、行列式を解かずに済む。'),
        C('fourier-analysis', '同じ要素が周期的に並ぶ系（格子）は、波数ごとに分ければ一度に対角化できる。')],
    'fourier-analysis': [
        C('separation-of-variables', '有限の区間で境界条件があれば変数分離とフーリエ級数、無限の区間で並進対称ならフーリエ変換。'),
        C('green-function', 'フーリエ変換は、並進対称な系のグリーン関数を求める代表的な方法。'),
        C('complex-amplitude', '振動数が 1 つだけなら複素振幅で十分。多くの振動数の重ね合わせ（パルス・波束）ならフーリエ解析。')],
    'gaussian-integral': [
        C('saddle-point', '指数の中が 2 次ならガウス積分で厳密に。2 次でなく大きなパラメータがあるなら、最大点のまわりで 2 次に近似する鞍点法。')],
    'equation-of-motion': [
        C('lagrangian-eom', '拘束が多い・座標が曲がっているならラグランジアン。拘束力そのものを求めたいなら運動方程式（または未定乗数）。'),
        C('energy-conservation', '時間変化が要らなければ、エネルギーで 1 階の式にできる。')],
    'faraday-law': [
        C('integral-theorems', '積分形と微分形 $\\nabla\\times\\boldsymbol E=-\\partial\\boldsymbol B/\\partial t$ は、ストークスの定理で行き来する。'),
        C('complex-amplitude', '正弦的に変化する電流による誘導は、複素振幅で $i\\omega L$ として回路方程式に入れる。')],
    'first-law-thermo': [
        C('partition-function', '第 1 法則は過程の収支、分配関数は状態量（U・F）そのものを微視的に求める。状態量が分かれば、第 1 法則で熱と仕事に分ける。'),
        C('energy-conservation', '力学的エネルギーが散逸する（摩擦・非弾性衝突）とき、失われた分は内部エネルギーに入る。')],
    'least-action': [
        C('lagrangian-eom', '原理（なぜラグランジアンで書けるか）と、計算の手順（オイラー＝ラグランジュ方程式を立てる）の関係。問題を解くときは手順のほうを使う。'),
        C('variational-method', '作用の停留は変分法の特別な場合で、数学の手順は同じ。')],
    'free-body': [
        C('equation-of-motion', '自由物体図で力を出し、運動方程式に入れる。2 つは続けて使う。'),
        C('lagrangian-eom', '拘束力を求めないなら、ラグランジアンを使えば自由物体図を書かずに済む。')],
    'coordinate-choice': [
        C('symmetry-reduction', '座標は、見つけた対称性に合わせて選ぶ。'),
        C('separation-of-variables', '偏微分方程式が変数分離できるかどうかは、座標の選び方で決まる。')],
    'constraints': [
        C('lagrangian-eom', '拘束を座標の選び方で消すのがラグランジアン。拘束力を残したいなら未定乗数を入れる。'),
        C('free-body', '拘束力を図に描いて、運動方程式で求めるのがニュートン形式。')],
    'find-conserved': [
        C('symmetry-reduction', '保存量は対称性から探す（並進→運動量、回転→角運動量、時間→エネルギー）。'),
        C('canonical-hj', '自由度と同じ数の保存量があれば、作用・角変数で運動を積分できる。')],
    'complex-amplitude': [
        C('fourier-analysis', '振動数が 1 つなら複素振幅、多くの振動数を含む入力ならフーリエ解析で成分ごとに複素振幅を使う。'),
        C('variation-of-parameters', '正弦的な外力の定常解なら複素振幅。一般の外力や、初期条件からの過渡的な応答なら定数変化法・グリーン関数。')],
    'separation-of-variables': [
        C('green-function', '源（非斉次の項）があり境界が単純でなければグリーン関数。斉次で境界が座標面なら変数分離。'),
        C('fourier-analysis', '分離したあとの重ね合わせの係数は、固有関数の直交性（フーリエ級数など）で決める。')],
    'green-function': [
        C('variation-of-parameters', '常微分方程式では同じ答えになる。グリーン関数は「点源への応答を一度求めて使い回す」考え方。'),
        C('image-method', '平面・球の境界では、鏡像法でディリクレ境界のグリーン関数が作れる。')],
    'perturbation': [
        C('variational-method', '摂動は補正の系列を、変分法は基底状態のエネルギーの上限を与える。小さなパラメータが無いときは変分法。'),
        C('linearization', '線形化は摂動展開の最低次。振幅の効果など次の次数が要るときに摂動展開に進む。')],
    'variational-method': [
        C('perturbation', '小さなパラメータがあれば摂動、無ければ試行関数での変分法。'),
        C('least-action', '力学では、作用を汎関数とした変分法がハミルトンの原理。')],
    'integral-theorems': [
        C('gauss-law', '発散定理を電場に使ったものがガウスの法則の積分形と微分形の関係。')],
    'saddle-point': [
        C('gaussian-integral', '鞍点のまわりで 2 次に近似したあとの積分はガウス積分。'),
        C('perturbation', '鞍点のまわりの 2 次が主要項、その先の補正は 1/N の展開になる。')],
    'variation-of-parameters': [
        C('complex-amplitude', '外力が正弦的で定常状態だけを問うなら、複素振幅のほうが早い。'),
        C('green-function', '同じ内容を「点源への応答」として書いたものがグリーン関数。')],
    'lagrangian-eom': [
        C('equation-of-motion', '拘束力を求めたいとき、非慣性系の力の直観を使いたいときは運動方程式。'),
        C('constraints', '拘束を数えて自由度を決めることが、一般化座標を選ぶ第一歩。')],
    'canonical-hj': [
        C('lagrangian-eom', '運動方程式を出すだけならラグランジアンで十分。周期・断熱不変量・量子化との対応を問うならハミルトン＝ヤコビ・作用角変数。')],
    'partition-function': [
        C('first-law-thermo', '分配関数で状態量を出し、過程の熱と仕事は第 1 法則で分ける。'),
        C('saddle-point', 'N が大きいとき、状態の和を最大項で近似する（アンサンブルの同等性）。')],
    'ladder-operators': [
        C('perturbation', '非調和項の摂動の行列要素は、生成消滅演算子で書くと一目で求まる。'),
        C('angular-momentum-addition', '角運動量の昇降演算子で、合成した多重項の状態を順に作る。')],
    'angular-momentum-addition': [
        C('symmetry-reduction', '回転対称性で状態を分類する一般論の具体例。'),
        C('perturbation', 'スピン軌道相互作用のような摂動は合成した基底で対角になるので、縮退のある摂動論で行列を対角化する手間が省ける。')],
    'lorentz-invariants': [
        C('momentum-conservation', '相対論的な衝突では 4 元運動量が保存する。しきい値は保存則を直接解くより、不変質量で 1 行で出る。')],
    'group-velocity': [
        C('fourier-analysis', '波束の運動を、フーリエ成分の重ね合わせとして見る。'),
        C('complex-amplitude', '1 つの振動数の波の伝わり方（位相速度・減衰）は複素振幅で。')],
    'image-method': [
        C('green-function', '鏡像法は、ディリクレ境界のグリーン関数を作る方法の 1 つ。'),
        C('separation-of-variables', '鏡像では境界条件を満たせない配置（一般の電位の分布を与えた球面など）は、ルジャンドル展開で解く。')],
}


def main():
    p = ROOT / 'content' / 'techniques.json'
    doc = json.loads(p.read_text(encoding='utf-8'))
    ids = {t['id'] for t in doc['techniques']}
    for t in doc['techniques']:
        cs = COMPARE.get(t['id'])
        if cs:
            bad = [c['id'] for c in cs if c['id'] not in ids or c['id'] == t['id']]
            if bad:
                raise SystemExit(f'{t["id"]}：使い分けの相手 {bad} が無い')
            t['compare'] = cs
    p.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'使い分けを {sum(1 for t in doc["techniques"] if t.get("compare"))}枚に書きました')


if __name__ == '__main__':
    main()
