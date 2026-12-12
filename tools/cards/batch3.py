#!/usr/bin/env python3
r"""解法カードの第 3 弾（2026-12-12）：不足の調査（docs/SPINOZA_CONTENT_ROADMAP.md）で優先度が高かった 4 枚。
主な解法の無い問題が多いのに、既存のカードと重ならないもの：剛体の回転・多重極展開・ビオ＝サバールとアンペール・散乱と断面積。
`python3 tools/cards/batch3.py` で content/techniques.json の同じ ID のカードを置き換える（status・review・compare・autoLink は残す）。
新しいカードは status: draft。自動の検査が通ったら auto-checked にする（人の確認ではない）。
"""
# 注意：カードができたあとの正本は content/techniques.json。このスクリプトは最初の原稿で、再実行しても
# 状態（status・review）・使い分け（compare）・結びつけ（tags・weak・autoLink）は content の値を残す。
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from first12 import E, F, H  # noqa: E402

CAT_ORDER = ['principle', 'technique', 'math', 'domain']
GROUPS = [
    {'id': 'domain-mechanics', 'name': '力学（剛体）', 'category': 'domain'},
    {'id': 'domain-scattering', 'name': '散乱', 'category': 'domain'},
]

CARDS = [
    {
        'id': 'biot-savart-ampere', 'name': 'ビオ＝サバールの法則とアンペールの法則', 'group': 'laws-em', 'kind': 'law', 'category': 'principle', 'level': 1,
        'examples': ['EM-03-001', 'EM-03-009'],
        'summary': '定常電流がつくる磁場を、電流素片の寄与の和（ビオ＝サバール）として積分するか、対称性があれば閉じた経路に沿った周回積分（アンペール）で一気に求める。',
        'essence': r'$d\boldsymbol B=\dfrac{\mu_0}{4\pi}\dfrac{I\,d\boldsymbol l\times\hat{\boldsymbol r}}{r^2}$。$\oint_C\boldsymbol B\cdot d\boldsymbol l=\mu_0I_{\text{enc}}$（定常電流。電場が時間変化するときは変位電流 $\mu_0\varepsilon_0\,d\Phi_E/dt$ を加える）。',
        'meaning': r'磁場は電流のまわりを回り、湧き出しが無い（$\nabla\cdot\boldsymbol B=0$）。アンペールの法則は $\nabla\times\boldsymbol B=\mu_0\boldsymbol j$ の積分形。',
        'when': '直線電流・円電流の軸上・ソレノイド・トロイダルコイル・同軸ケーブルの磁場、電流どうしの力、インダクタンスの計算の前段。',
        'conditions': ['定常電流（時間変化しないか、ゆっくり変化する準定常）', 'アンペールの法則で B を積分の外に出せるのは、対称性で向きと大きさが一定と言えるときだけ'],
        'notFor': ['有限の長さの導線、円電流の軸上以外の点（法則は成り立つが B は求まらない → ビオ＝サバールで積分）', '速く変化する電流（遅延の効果・電磁波）'],
        'cue': '「電流がつくる磁場」「ソレノイド」「円電流の中心・軸上」「同軸ケーブル」「平行な導線に働く力」。',
        'caution': '閉じていない電流（有限の線分）にアンペールの法則は使えない。経路の内側を通る電流が、張る面の選び方で変わってしまう。',
        'steps': ['電流分布の対称性を見る', 'ある程度対称なら、B が一定で経路に平行になるアンペールの経路を選ぶ',
                  'そうでなければビオ＝サバールで積分する（対称性で打ち消し合う成分を先に除く）', '重ね合わせで足し、導体の表面などでつながりを確かめる'],
        'formulas': [F(r'B=\frac{\mu_0I}{2\pi r}', '無限に長い直線電流'),
                     F(r'B_z=\frac{\mu_0IR^2}{2(R^2+z^2)^{3/2}}', '円電流（半径 R）の軸上'),
                     F(r'B=\mu_0nI', '十分長いソレノイドの内部（n は単位長さあたりの巻数）'),
                     F(r'\frac{F}{\ell}=\frac{\mu_0I_1I_2}{2\pi d}', '平行な 2 本の直線電流の間の力（同じ向きなら引力）')],
        'errors': [E(r'有限の長さの導線の磁場を、アンペールの法則で $\mu_0I/2\pi r$ とする', '端があると対称性が無く、B は経路上で一定でない', r'ビオ＝サバールで積分する：$B=\frac{\mu_0I}{4\pi r}(\sin\theta_2-\sin\theta_1)$（角は垂線から測る）'),
                   E(r'ソレノイドの外側にも $\mu_0nI$ の磁場があるとする', '十分長いソレノイドの外では B はほぼ 0', '長方形の経路を内外にまたがせてアンペールの法則で確かめる'),
                   E('ビオ＝サバールの外積の向きを逆にとる', r'$\hat{\boldsymbol r}$ は電流素片から観測点に向かう向き', '右ねじ（電流の向きに親指、磁場は残りの指の向き）で確かめる')],
        'byField': {'EM': H('静磁場・インダクタンス・電流の間の力'), 'CM': H('渦糸がつくる流速（流体力学のビオ＝サバールの法則）'),
                    'SR': H('直線電流の磁場は、運動する電荷の電場のローレンツ変換としても得られる')},
        'pre': [], 'rec': [], 'rel': ['symmetry-reduction'], 'alt': [], 'see': ['gauss-law', 'faraday-law', 'integral-theorems'],
        'tags': ['ビオ・サバールの法則', 'ビオ＝サバールの法則', 'アンペールの法則', 'ソレノイド', '円電流', '直線電流', 'トロイダルコイル', '同軸ケーブル', '変位電流'],
        'weak': ['変位電流', '同軸ケーブル'],
    },
    {
        'id': 'rigid-body-rotation', 'name': '剛体の回転（慣性モーメント・オイラー方程式）', 'group': 'domain-mechanics', 'kind': 'standard', 'category': 'domain', 'level': 2,
        'examples': ['ME-05-009', 'ME-05-020'],
        'summary': '剛体の運動を、重心の並進と、重心（または固定点）のまわりの回転に分ける。回転は慣性モーメント（慣性テンソル）とトルクの式で解く。',
        'essence': r'$M\ddot{\boldsymbol R}_G=\boldsymbol F_{\text{ext}}$、$\dfrac{d\boldsymbol L}{dt}=\boldsymbol N$（重心か固定点のまわり）。固定軸なら $I\dot\omega=N$、$I=\int r_\perp^2\,dm$。一般の回転では、主軸系のオイラー方程式 $I_1\dot\omega_1-(I_2-I_3)\,\omega_2\omega_3=N_1$（ほかの成分は添字を巡回）。',
        'meaning': '剛体の自由度は並進 3・回転 3。回転のしにくさは質量の分布で決まり、軸の向きによって違う（慣性テンソル）。',
        'when': '転がる物体・滑車・実体振子、棒への衝突、こまの歳差運動、自由回転の安定性（中間の主軸のまわりは不安定）。',
        'conditions': ['変形しない（剛体）とみなせる', '角運動量とトルクを同じ基準点（重心か、空間に固定した点）で書く'],
        'notFor': ['変形・振動する物体（弾性体）', '基準点が重心でも固定点でもない場合（余分な項が出る）'],
        'cue': '「慣性モーメント」「転がる」「棒が回転」「こま」「主軸」。',
        'caution': r'平行軸の定理 $I=I_G+Md^2$ は、重心を通る軸からの平行移動にだけ使う（重心を通らない 2 本の軸の間では使えない）。',
        'steps': ['運動を重心の並進と回転に分ける', '回転軸（固定軸か主軸）を決め、慣性モーメント・慣性テンソルを計算する（平行軸の定理・対称性）',
                  '並進の運動方程式とトルクの式を立てる', '転がりなどの拘束、エネルギー・角運動量の保存と連立する'],
        'formulas': [F(r'I=\int r_\perp^2\,dm,\quad I=I_G+Md^2', '慣性モーメントと平行軸の定理'),
                     F(r'I_1\dot\omega_1-(I_2-I_3)\,\omega_2\omega_3=N_1', 'オイラー方程式（主軸系。ほかの成分は添字を巡回）'),
                     F(r'\Omega_{\text{pr}}=\frac{Mg\ell}{I_3\omega_3}', r'速く回るこまの歳差の角速度（$I_3\omega_3$ が大きい近似）'),
                     F(r'T=2\pi\sqrt{\frac{I}{Mg\ell}}', '実体振子の微小振動の周期（I は支点のまわり、ℓ は支点から重心まで）')],
        'errors': [E('平行軸の定理を、重心を通らない 2 本の軸の間で使う', '定理は重心を通る軸を基準にしている', 'いったん重心を通る軸に戻してから移す'),
                   E(r'主軸でない軸のまわりで $\boldsymbol L=I\boldsymbol\omega$（I はスカラー）とする', 'L と ω は一般に平行でない', r'慣性テンソルで $L_i=\sum_jI_{ij}\omega_j$、または主軸の成分で書く'),
                   E('自由に回転する剛体は、どの主軸のまわりでも安定に回るとする', '慣性モーメントが中間の主軸のまわりの回転は不安定', 'オイラー方程式を線形化すると、最大・最小の主軸のまわりだけが安定')],
        'byField': {'ME': H('剛体の回転・転がり・衝突・こま'), 'AM': H('オイラー角を使ったラグランジアン（対称こま）'),
                    'QM': H(r'剛体回転子のエネルギー準位 $E=\hbar^2\ell(\ell+1)/2I$（分子の回転スペクトル）'), 'NU': H('変形した原子核の回転バンド')},
        'pre': [], 'rec': ['angular-momentum-conservation'], 'rel': ['constraints'], 'alt': [], 'see': ['linearization', 'lagrangian-eom'],
        'tags': ['慣性モーメント', '慣性テンソル', '平行軸の定理', '歳差運動', 'こま', '主軸', '剛体の回転', 'オイラー方程式', '剛体'],
        'weak': ['オイラー方程式', '剛体'],
    },
    {
        'id': 'multipole-expansion', 'name': '多重極展開', 'group': 'domain-em', 'kind': 'standard', 'category': 'domain', 'level': 2,
        'examples': ['EM-01-022', 'PM-01-036'],
        'summary': '遠方の電位（磁場ならベクトルポテンシャル）を、源からの距離の逆べきで展開する。全電荷（単極子）・双極子・四重極の順に効き、遠方では最初に 0 でない項だけが残る。',
        'essence': r"$\dfrac{1}{|\boldsymbol r-\boldsymbol r'|}=\sum_\ell\dfrac{r'^{\ell}}{r^{\ell+1}}P_\ell(\cos\gamma)$（$r>r'$）から $\phi=\dfrac{1}{4\pi\varepsilon_0}\Big[\dfrac{Q}{r}+\dfrac{\boldsymbol p\cdot\hat{\boldsymbol r}}{r^2}+\dfrac12\sum_{ij}\dfrac{Q_{ij}\hat r_i\hat r_j}{r^3}+\cdots\Big]$。",
        'meaning': '遠くから見ると電荷分布の細部は見えず、低い次数のモーメント（全電荷・双極子モーメント）だけが効く。',
        'when': '電気双極子・磁気双極子の場、分子・原子核の電気四重極、遠方の放射（双極子放射）、天体の重力ポテンシャルの展開。',
        'conditions': [r"観測点が電荷分布の外側で、十分遠い（$r>r'$ がすべての電荷で成り立つ）", 'モーメントを計算する原点を決めておく'],
        'notFor': ['分布の内側や、分布のすぐ近く（展開が収束しないか、収束が遅い）'],
        'cue': r'「遠方での電位（磁場）」「双極子モーメント」「四重極」「$r\gg a$」。',
        'caution': '最初に 0 でない次数のモーメントだけが、原点の取り方によらない。全電荷が 0 でなければ、双極子モーメントは原点の位置で変わる。',
        'steps': [r"全電荷 $Q$、双極子モーメント $\boldsymbol p=\int\boldsymbol r'\rho\,dV'$、必要なら四重極を計算する", '最初に 0 でない次数を見つける',
                  'その項で遠方の電位・電場を書く', r"磁場なら磁気双極子 $\boldsymbol m=\tfrac12\int\boldsymbol r'\times\boldsymbol j\,dV'$ で同じ形にする"],
        'formulas': [F(r'\boldsymbol E=\frac{1}{4\pi\varepsilon_0}\,\frac{3(\boldsymbol p\cdot\hat{\boldsymbol r})\hat{\boldsymbol r}-\boldsymbol p}{r^3}', '電気双極子の電場（原点以外）'),
                     F(r'\boldsymbol m=I\boldsymbol S,\quad\boldsymbol A=\frac{\mu_0}{4\pi}\,\frac{\boldsymbol m\times\hat{\boldsymbol r}}{r^2}', '小さな電流ループの磁気双極子'),
                     F(r"Q_{ij}=\int\rho(\boldsymbol r')\,\big(3x_i'x_j'-r'^2\delta_{ij}\big)\,dV'", r'電気四重極モーメント（この定義で展開の第 3 項は $\frac12\sum Q_{ij}\hat r_i\hat r_j/r^3$）')],
        'errors': [E('全電荷が 0 でない分布で、双極子モーメントを原点によらない値として使う', r'原点を a ずらすと、双極子モーメントは $Q\boldsymbol a$ だけ変わる', '全電荷が 0 のときだけ原点によらない。そうでなければ原点（ふつうは電荷の中心）を明示する'),
                   E(r'双極子の電場を $\boldsymbol p/(4\pi\varepsilon_0r^3)$ とする', '向きによる因子を落としている', r'$3(\boldsymbol p\cdot\hat{\boldsymbol r})\hat{\boldsymbol r}-\boldsymbol p$ を使う（軸上は $2p$、垂直な面の上は $-p$ の向き）')],
        'byField': {'EM': H('双極子・四重極の場、双極子放射'), 'NU': H('原子核の電気四重極モーメント（変形の目安）'),
                    'QM': H('双極子遷移の選択則'), 'AS': H(r'扁平な天体の重力ポテンシャル（$J_2$ の項）')},
        'pre': [], 'rec': [], 'rel': [], 'alt': [], 'see': ['separation-of-variables', 'green-function', 'symmetry-reduction'],
        'tags': ['多重極展開', '電気双極子', '磁気双極子', '双極子', '四重極', '双極子モーメント', '磁気モーメント'],
        'weak': ['磁気モーメント'],
    },
    {
        'id': 'scattering-cross-section', 'name': '散乱と断面積', 'group': 'domain-scattering', 'kind': 'standard', 'category': 'domain', 'level': 2,
        'examples': ['ME-06-006', 'NU-04-009'],
        'summary': '散乱の結果を、入射の流れに対して散乱される割合（断面積）で表す。古典的には衝突径数と散乱角の関係から、量子的には散乱振幅（ボルン近似・部分波）から求める。',
        'essence': r"古典（中心力）：$\dfrac{d\sigma}{d\Omega}=\dfrac{b}{\sin\theta}\Big|\dfrac{db}{d\theta}\Big|$。量子：$\dfrac{d\sigma}{d\Omega}=|f(\theta)|^2$、ボルン近似では $f=-\dfrac{m}{2\pi\hbar^2}\int e^{-i\boldsymbol q\cdot\boldsymbol r}V(\boldsymbol r)\,d^3r$（$\boldsymbol q=\boldsymbol k'-\boldsymbol k$、m は換算質量）。",
        'meaning': '断面積は、標的が入射粒子に対してもつ実効的な面積。散乱角の分布から、相互作用の形や標的の構造を逆に読み取る。',
        'when': r'ラザフォード散乱、剛体球の散乱、原子核・粒子の大きさの測定（形状因子）、中性子・X 線の散乱、低エネルギーの s 波散乱、反応の頻度（$n\sigma v$）。',
        'conditions': ['入射は一様な流れで、標的は十分まばら（多重散乱が無い）', 'ボルン近似はポテンシャルが弱い（または高エネルギー）とき',
                       '部分波展開は、短距離力で低エネルギー（少ない ℓ で足りる）とき'],
        'notFor': ['クーロン力の全断面積（長距離力で小角度の散乱が発散する）', '実験室系と重心系を区別しないままの比較'],
        'cue': '「微分断面積」「散乱角」「衝突径数」「ボルン近似」「s 波」。',
        'caution': '実験室系と重心系では、散乱角も微分断面積も違う。変換してから比べる（全断面積はどちらでも同じ）。',
        'steps': ['重心系で、入射と散乱の向きを決める', '古典なら軌道から b(θ) を求めて微分する。量子なら散乱振幅（ボルン近似か部分波）を計算する',
                  '微分断面積を出し、必要なら立体角で積分して全断面積にする', '実験室系に変換して、測定と比べる'],
        'formulas': [F(r'\frac{d\sigma}{d\Omega}=\Big(\frac{zZe^2}{4\pi\varepsilon_0\cdot4E}\Big)^2\frac{1}{\sin^4(\theta/2)}', 'ラザフォード散乱（重心系、E は運動エネルギー）'),
                     F(r'\sigma=\frac{4\pi}{k^2}\sum_{\ell}(2\ell+1)\sin^2\delta_\ell', r'部分波展開の全断面積（$\delta_\ell$ は位相のずれ）'),
                     F(r'\sigma_{\text{古典}}=\pi a^2,\qquad\sigma_{\text{量子}}\xrightarrow{\,ka\ll1\,}4\pi a^2', '剛体球（半径 a）の全断面積')],
        'errors': [E('ラザフォードの式から、全断面積を有限の値として出す', 'クーロン力は長距離力で、小さな散乱角で積分が発散する', '遮蔽（原子の電子）や最小の散乱角を入れて切る'),
                   E(r'低エネルギーの剛体球の量子的な全断面積を $\pi a^2$ とする', r'量子論では s 波の極限で $4\pi a^2$ になる（波の回折の効果）', r'$ka\ll1$ では $\sigma\to4\pi a^2$')],
        'byField': {'ME': H('ラザフォード散乱・剛体球（衝突径数と散乱角）'), 'QM': H('ボルン近似・部分波・位相のずれ'),
                    'NU': H('原子核の大きさ・形状因子・反応断面積'), 'PP': H('素粒子の散乱の断面積（単位 b）と反応の頻度')},
        'pre': [], 'rec': ['angular-momentum-conservation'], 'rel': [], 'alt': [], 'see': ['fourier-analysis', 'perturbation', 'lorentz-invariants'],
        'tags': ['微分断面積', 'ラザフォード散乱', '弾性散乱', '部分波', '位相のずれ', '衝突径数', '散乱振幅', '形状因子', '散乱'],
        'weak': ['散乱'],
    },
]

COMPARE = {
    'biot-savart-ampere': [
        {'id': 'gauss-law', 'how': '電場のガウスの法則と同じ構造。対称性があれば周回積分（アンペール）で、無ければ素片の寄与の積分（ビオ＝サバール）で。'},
        {'id': 'faraday-law', 'how': '電流から磁場を求めるのがこのカード、磁場（磁束）の変化から起電力を求めるのがファラデーの法則。'}],
    'rigid-body-rotation': [
        {'id': 'angular-momentum-conservation', 'how': 'トルクが 0 なら保存則で前後を結ぶ。トルクが働いて時間変化を問うなら回転の運動方程式（オイラー方程式）。'},
        {'id': 'lagrangian-eom', 'how': '拘束のある剛体（転がり・振り子・こま）は、オイラー角などでラグランジアンを書くほうが楽なことが多い。'}],
    'multipole-expansion': [
        {'id': 'separation-of-variables', 'how': '球座標でラプラス方程式を変数分離したときの外側の解と同じ形。境界条件があれば変数分離、源の分布が与えられていれば多重極展開。'},
        {'id': 'green-function', 'how': r"$1/|\boldsymbol r-\boldsymbol r'|$（グリーン関数）を遠方で展開したものが多重極展開。"}],
    'scattering-cross-section': [
        {'id': 'perturbation', 'how': 'ボルン近似は、散乱を摂動の 1 次で扱ったもの。ポテンシャルが強いときや低エネルギーでは部分波展開に切り替える。'},
        {'id': 'fourier-analysis', 'how': 'ボルン近似の散乱振幅は、ポテンシャルのフーリエ変換（移行運動量 q の関数）。'}],
}


def main():
    p = ROOT / 'content' / 'techniques.json'
    doc = json.loads(p.read_text(encoding='utf-8'))
    old = {t['id']: t for t in doc['techniques']}
    gids = {g['id'] for g in doc['groups']}
    doc['groups'] = sorted(doc['groups'] + [g for g in GROUPS if g['id'] not in gids], key=lambda g: CAT_ORDER.index(g.get('category', 'domain')))
    new = []
    for c in CARDS:
        o = old.get(c['id'], {})
        c = {**c, 'compare': COMPARE.get(c['id'], []), 'status': o.get('status', 'draft'), 'reviewed': bool(o.get('reviewed')),
             **{k: o[k] for k in ('review', 'autoLink', 'tags', 'weak') if k in o}}
        if o.get('compare'):
            c['compare'] = o['compare']
        new.append(c)
    ids = {c['id'] for c in new}
    doc['techniques'] = [t for t in doc['techniques'] if t['id'] not in ids] + new
    p.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'{len(new)}枚を書きました（全 {len(doc["techniques"])}枚）')


if __name__ == '__main__':
    main()
