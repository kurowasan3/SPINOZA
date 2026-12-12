#!/usr/bin/env python3
"""関連付けの監査の判定（docs/SPINOZA_LINKAGE_AUDIT.md）

    python3 tools/linkage_verdicts.py           判定を content/techniques.json の autoLink とタグに反映し、
                                                docs/audit/linkage/ に CSV を書く
    python3 tools/linkage_verdicts.py --check   反映済みかだけ確かめる（書き換えない）

audit_techniques.py が「分野が外れている自動の結びつき」とした組（その解法の結びつきの 3% 未満の分野）を、
カード × 科目でまとめて判定した（2026-12-12、Claude による判定。**人の確認ではない**）。
  O 妥当（AI 判定）：解法の手順がその分野の問題にも当てはまる（分野をまたぐ利用）→ そのまま
  S 要確認       ：当てはまる問題と当てはまらない問題が混ざる、または判断しきれない → その分野では補助としてだけ結ぶ
  X 不適切       ：タグが別の意味で使われているなど、解法と無関係 → その分野では結びつけない
判定は「その組で疑われた分野」だけに効かせる（同じ科目でも、その解法が普通に使われる分野には触れない）。
タグそのものが別の意味でも使われている場合は、カードのタグから外す（TAG_REMOVE）。
"""
import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'audit' / 'linkage'

# 別の意味でも使われるタグ：カードから外す（理由）
TAG_REMOVE = {
    'canonical-hj': {'母関数': '確率・特殊関数の母関数と区別できない', 'ハミルトニアン': '量子力学・場の理論のハミルトニアン一般に付く'},
    'angular-momentum-addition': {'スピン': 'スピン一般に付き、合成を使わない問題が多い', 'パウリ行列': '行列計算・回転の表示にも付く'},
    'first-law-thermo': {'効率': '電気回路・モーター・生体の効率にも付く'},
    'group-velocity': {'分散': '統計の分散（ばらつき）と区別できない'},
    'integral-theorems': {'回転': '回転運動・回転群にも付く', '発散': '級数・積分の発散にも付く', '立体角': '検出器の幾何・放射の立体角にも付く'},
    'equation-of-motion': {'ドリフト': '測定のドリフト・統計の偏りにも付く'},
    'coordinate-choice': {'ヤコビアン': '熱力学の偏微分の変換（ヤコビアンの方法）にも付く'},
    'linearization': {'周期': '周期一般（厳密な周期・量子化）に付く'},
    'lorentz-invariants': {'相対速度': 'ニュートン力学・気体分子の相対速度にも付く'},
    'multipole-expansion': {'磁気モーメント': 'NMR・粒子の磁気モーメントなど、展開を使わない問題にも付く'},
    'partition-function': {'同種粒子': '散乱の同種粒子にも付く'},
    'perturbation': {'縮退': '行列の固有値の縮退・統計の縮退にも付く'},
    'variational-method': {'サイクロイド': '幾何・宇宙論の媒介変数表示にも付く'},
    'separation-of-variables': {'変数分離': '常微分方程式の変数分離形（別の技法）にも付く'},
}
# 変数分離は PDE と ODE の区別ができないので外す代わりに、PDE を示すタグ（ラプラス方程式など）だけで結ぶ。

# カード → 科目 → (判定, 理由)。書いていない組は O（妥当・AI 判定）
V = {
    'angular-momentum-addition': {
        'EM': ('X', '古典の回転する帯電球（スピンのタグだけ）'), 'EX': ('X', '数値計算の行列'), 'ME': ('X', '回転の合成の行列表示'),
        'WV': ('X', '光の角運動量（波長板）'), 'AS': ('S', '線幅の内訳で合成は補助'), 'BP': ('S', '超微細相互作用'),
        'PM': ('S', 'SU(2)・パウリ行列の数学'), 'PP': ('S', 'スピンの数え上げ'), 'QF': ('S', '交換関係・電荷'),
        'QM': ('S', '選択則・スピン一般が混ざる'), 'RQ': ('S', 'ディラック方程式の全角運動量'), 'SM': ('S', 'スピン系の統計'),
        'SR': ('S', 'トーマス歳差'), 'X': ('S', 'トーマス歳差とスピン軌道'),
    },
    'angular-momentum-conservation': {
        'AS': ('X', '自由落下時間（ケプラーの法則のタグだけ）'), 'EX': ('X', '最小二乗法のデータ処理'),
        'CM': ('S', '循環・回転散水器'), 'GR': ('S', '連星の合体（ケプラーの法則のタグ）'), 'NU': ('S', '半古典の角運動量'),
        'PM': ('S', '回転群の生成子・線積分'), 'QM': ('S', '角運動量の演算子（保存則そのものでない）'), 'SR': ('S', '相対論的ケプラー問題'),
    },
    'biot-savart-ampere': {'EX': ('X', '同軸ケーブルの反射（伝送線路）'), 'EM': ('S', '変位電流・遅延ポテンシャル')},
    'boundary-conditions': {
        'EX': ('X', 'チェレンコフ光の全反射（幾何光学）'), 'SR': ('X', 'チェレンコフ光の全反射'), 'ME': ('X', '古典粒子の屈折（井戸型のタグ）'),
        'AS': ('S', 'ガモフピーク（トンネル効果は結果だけ使う）'), 'PP': ('S', 'インスタントン'), 'SS': ('S', '周期境界・トンネル電流が混ざる'),
        'TD': ('S', '定常温度分布と第 2 ビリアル係数が混ざる'),
    },
    'canonical-hj': {'BP': ('X', '確率の母関数'), 'RQ': ('X', 'ディラック・ハミルトニアン'), 'EX': ('X', '確率の母関数'),
                     'PM': ('S', '特殊関数の母関数・リウヴィルの定理が混ざる'), 'SM': ('S', '確率の母関数と断熱圧縮が混ざる'),
                     'EM': ('S', 'ルジャンドルの母関数と断熱変化が混ざる'), 'SR': ('S', '正準運動量・断熱不変量')},
    'complex-amplitude': {'NU': ('X', '核反応の Q 値'), 'PP': ('X', '崩壊の Q 値・干渉'),
                          'AM': ('S', '減衰振動のラグランジアン（複素振幅は使わない）'), 'EX': ('S', '対数減衰率の測定'),
                          'QF': ('S', '振幅の干渉'), 'QM': ('S', '波の重ね合わせ・確率流'), 'SR': ('S', '平面波の変換')},
    'constraints': {'CM': ('X', '弾性体の熱応力（機械的な拘束）'), 'QF': ('S', 'ゲージの拘束'), 'RQ': ('S', 'プロカ場の自由度')},
    'coordinate-choice': {'NU': ('X', 'ヤコビアン（分布の変換）'), 'TD': ('X', '熱力学のヤコビアンの方法'),
                          'CM': ('S', '回転座標系の流体'), 'PM': ('S', '座標の数学'), 'RQ': ('S', 'ブーストの保存電荷'),
                          'SM': ('S', '分布の変数変換'), 'SR': ('S', '重心系')},
    'dimensional-analysis': {'PM': ('X', 'デルタ関数のスケーリング則'), 'AM': ('S', 'スケーリングのタグ'), 'QM': ('S', 'スケーリングのタグ'),
                             'SM': ('S', 'スケーリング則（臨界現象）')},
    'energy-conservation': {'EX': ('X', '物質中のエネルギー損失（阻止能）'), 'QF': ('X', '場の理論の有効ポテンシャル（別の概念）'),
                            'NU': ('S', '静電エネルギー・質量欠損'), 'QM': ('S', '有効ポテンシャル・エネルギー収支が混ざる'),
                            'SS': ('S', 'ドルーデ模型のジュール熱')},
    'equation-of-motion': {'EX': ('X', '測定のドリフト'), 'RQ': ('X', 'ハイゼンベルクの運動方程式'),
                           'CM': ('S', '流体の回転系'), 'GR': ('S', '回転系の計量'), 'QM': ('S', '回転系の 2 準位系'),
                           'SM': ('S', '遠心分離の分布'), 'TD': ('S', '遠心分離')},
    'faraday-law': {'BP': ('X', '膜の現象論的インダクタンス')},
    'find-conserved': {'NU': ('S', '核子数の保存の数え上げ'), 'QM': ('S', '交換関係の計算が混ざる'), 'SM': ('S', '置換対称性')},
    'first-law-thermo': {'AS': ('X', '降着の効率'), 'EM': ('X', '回路・モーターの効率と準静的な充電'),
                         'BP': ('S', '生体の自由エネルギーと効率'), 'CM': ('S', '潜熱'), 'ME': ('S', '準静的な仕事'),
                         'QM': ('S', '量子系の断熱変化'), 'SM': ('S', '熱容量のゆらぎ'), 'SS': ('S', '潜熱'), 'X': ('S', '効率')},
    'free-body': {'GR': ('X', '弦（宇宙ひも）のつり合い'), 'SM': ('X', '張力アンサンブル'), 'WV': ('S', '波の速さの張力')},
    'gauss-law': {'AM': ('X', '粗い球殻（球殻のタグ）'), 'CM': ('X', '同軸円筒の流れ'), 'SM': ('X', '同軸円筒の気体'), 'WV': ('X', '球殻の吸収'),
                  'PM': ('S', '複素ポテンシャル・アポロニウスの円'), 'QF': ('S', '場の正準運動量'), 'QM': ('S', '球殻ポテンシャルが混ざる')},
    'green-function': {'CM': ('S', '梁の重ね合わせ'), 'EM': ('S', '回路の重ね合わせ'), 'ME': ('S', '重力の重ね合わせ'),
                       'QM': ('S', 'デルタ関数・重ね合わせが混ざる'), 'WV': ('S', '波の重ね合わせ')},
    'group-velocity': {'EX': ('X', '統計の分散'), 'ME': ('X', '分散のタグ（無関係）'), 'AS': ('S', '分散測度と円盤の不安定性'),
                       'BP': ('S', 'チューリング不安定性の分散関係'), 'PM': ('S', '波束・分布'), 'X': ('S', 'チューリング条件')},
    'integral-theorems': {'AM': ('X', '回転群'), 'EX': ('X', '検出器の立体角'), 'ME': ('X', '回転運動・立体角'), 'PP': ('X', '角度分布の立体角'),
                          'RQ': ('X', 'スピノルの回転'), 'SM': ('X', '分配関数の発散・回転'), 'WV': ('X', '音源の立体角'),
                          'AS': ('S', '連続の式と立体角が混ざる'), 'BP': ('S', 'スカロップ定理'), 'EM': ('S', '電荷保存（回路の電荷）'),
                          'GR': ('S', '平行移動と面積'), 'NU': ('S', '光学模型の連続の式'), 'PM': ('S', '回転・テンソルが混ざる'),
                          'QM': ('S', '確率の連続の式と回転が混ざる'), 'SR': ('S', '4 元電流と回転')},
    'ladder-operators': {'AM': ('X', '古典の調和振動子'), 'EM': ('X', '古典の調和振動子'), 'ME': ('X', '古典の調和振動子'),
                         'SR': ('X', '相対論的な古典振動子'), 'WV': ('X', '古典の調和振動子'),
                         'NU': ('S', '殻模型の準位'), 'PM': ('S', 'エルミート多項式'), 'QM': ('S', '調和振動子一般が混ざる'),
                         'SM': ('S', '量子調和振動子の分配関数'), 'SS': ('S', '格子振動の振幅')},
    'limit-check': {'AM': ('S', '極限のタグ（計算としての極限）'), 'ME': ('S', '極限のタグ'), 'PM': ('S', '極限のタグ'),
                    'TD': ('S', '極限のタグ'), 'WV': ('S', '極限のタグ')},
    'linearization': {'EX': ('X', 'データの線形化フィット'), 'QM': ('X', '量子化条件の周期'), 'SR': ('X', '相対論的振動子の厳密な周期'),
                      'PM': ('S', '周期・単振動のタグ')},
    'lorentz-invariants': {'ME': ('X', 'ニュートン力学の相対速度・不変量'), 'QM': ('X', '束縛のしきい値'), 'SM': ('X', '気体分子の相対速度'),
                           'WV': ('X', '音のドップラー効果'), 'AS': ('S', '非相対論的なドップラー偏移'), 'GR': ('S', '重力による時間の遅れ'),
                           'NU': ('S', 'メスバウアー効果のドップラー'), 'PM': ('S', 'テンソルの不変量'), 'X': ('S', 'ドップラー冷却')},
    'momentum-conservation': {'CM': ('S', '応力波・流れ'), 'QM': ('S', '重心系の波長'), 'SM': ('S', '反発係数と位相空間'), 'SR': ('S', '崩壊長')},
    'multipole-expansion': {'NU': ('X', 'NMR の磁気モーメント'), 'PP': ('X', 'バリオンの磁気モーメント'), 'RQ': ('X', 'ゴルドン分解'),
                            'QM': ('S', '磁気モーメント一般が混ざる'), 'SM': ('S', '極性分子の統計')},
    'partition-function': {'PP': ('X', '散乱の同種粒子'), 'RQ': ('X', '弦の状態の数え上げ'), 'SR': ('X', '同種粒子の衝突'), 'WV': ('X', '振動子の回避交差（2 準位のタグ）'),
                           'AM': ('S', '状態密度'), 'GR': ('S', '光子気体の状態方程式'), 'NU': ('S', 'NMR の偏極・フェルミ気体'),
                           'QM': ('S', '熱平衡でない 2 準位系・状態密度が混ざる')},
    'perturbation': {'EX': ('X', '級数の数値計算'), 'NU': ('S', '1 次の近似'), 'PM': ('S', 'テイラー展開・行列の縮退'),
                     'SM': ('S', '縮退した準位の数え上げ'), 'SR': ('S', 'テイラー展開'), 'SS': ('S', '縮退・バンド')},
    'rigid-body-rotation': {'CM': ('X', '流体のオイラー方程式・流れの回転'), 'PM': ('S', '2 次形式の主軸'), 'SM': ('S', '分子の回転')},
    'saddle-point': {'AM': ('S', 'WKB'), 'ME': ('S', '漸近展開一般'), 'QM': ('S', 'WKB'), 'WV': ('S', 'WKB'), 'X': ('S', 'WKB')},
    'scattering-cross-section': {'AM': ('X', '散乱のタグ（ヤコビの定理）'), 'WV': ('X', '反射の位相のずれ・光の散乱'),
                                 'EM': ('S', '回路の位相のずれとトムソン散乱が混ざる'), 'SS': ('S', '電気抵抗の散乱')},
    'separation-of-variables': {'EX': ('X', '差分法の数値計算'), 'ME': ('X', '常微分方程式の変数分離形'), 'SR': ('X', '波動方程式のガリレイ変換'),
                                'X': ('X', 'ボーア模型'), 'BP': ('S', '拡散の見積もり'), 'CM': ('S', '流体の常微分方程式が混ざる'),
                                'PM': ('S', '常微分方程式と偏微分方程式が混ざる'), 'PP': ('S', '球面調和関数の角分布'), 'RQ': ('S', '特殊関数'),
                                'SM': ('S', '特殊関数'), 'WV': ('S', '回折のベッセル関数')},
    'symmetry-reduction': {'CM': ('S', '応力の対称性'), 'EM': ('S', '対称性のタグ（回路の対称性）'), 'ME': ('S', '対称性のタグ'),
                           'WV': ('S', '対称性のタグ')},
    'variation-of-parameters': {'EX': ('S', '数値解法')},
    'variational-method': {'AS': ('X', '宇宙論の媒介変数表示'), 'PM': ('X', 'サイクロイドの幾何'),
                           'ME': ('S', 'サイクロイド・測地線が混ざる'), 'SR': ('S', 'プロカ場・サイクロイド'), 'TD': ('S', '仮想変位のつり合い')},
}
# 分野ごとの判定（最初の判定のあと、ほかの結びつきが減って新しく「外れている」側に入った組。科目の判定より優先）
VF = {
    ('coordinate-choice', 'GR-70'): ('S', '回転系の計量（一般相対論）'), ('coordinate-choice', 'ME-09'): ('O', '自転する地球の回転座標系'),
    ('coordinate-choice', 'SM-93'): ('S', '円筒座標の熱伝導と分子の相対速さが混ざる'),
    ('perturbation', 'QM-41'): ('O', '障壁を摂動とした準位のずれ'), ('perturbation', 'WV-13'): ('O', '質量の変化による基準振動数のずれ'),
    ('perturbation', 'QM-42'): ('S', '演算子の計算が混ざる'), ('perturbation', 'AM-21'): ('O', '非調和振動の振動数のずれ'),
    ('group-velocity', 'QM-41'): ('S', '運動量分布の幅（波束のタグ）'), ('group-velocity', 'WV-15'): ('O', '包絡線の速度'),
    ('canonical-hj', 'QM-42'): ('S', '量子力学のユニタリ変換'), ('variational-method', 'EM-91'): ('X', '軌道が懸垂線の形になるだけ（変分法は使わない）'),
    ('separation-of-variables', 'AM-21'): ('O', 'ハミルトン＝ヤコビの主関数の分離'), ('partition-function', 'QM-47'): ('S', '殻構造の状態の数え上げ'),
    ('multipole-expansion', 'QM-121'): ('O', '超微細構造の四重極定数'),
}
VERDICT = {'O': '妥当（AI 判定）', 'S': '要確認（補助に下げた）', 'X': '不適切（結びつけない）', '?': '未判定（変えない）'}


def load_suspects():
    sys.path.insert(0, str(ROOT / 'tools'))
    import audit_techniques as AT
    _, _, rep = AT.check(ROOT)
    idx = {e['id']: e for e in json.loads((ROOT / 'data' / 'index.json').read_text(encoding='utf-8'))['problems']}
    return rep['suspect'], idx


def main():
    check = '--check' in sys.argv
    p = ROOT / 'content' / 'techniques.json'
    doc = json.loads(p.read_text(encoding='utf-8'))
    T = {t['id']: t for t in doc['techniques']}
    suspects, idx = load_suspects()
    # 最初の判定（2026-12-12）で見た組：その時点の疑義の一覧（CSV）にある (解法, 分野)
    seen = set()
    prev = OUT / 'suspect_verdicts.csv'
    if prev.exists():
        with open(prev, encoding='utf-8-sig') as f:
            seen = {(r['解法ID'], r['分野']) for r in csv.DictReader(f)}
    # 判定済みの組は、反映して疑義の一覧から外れていても CSV に残す（除いた・補助にした記録）
    groups = defaultdict(list)
    for pid, tid in suspects:
        groups[(tid, idx[pid]['f'])].append(pid)
    rows, apply = [], defaultdict(lambda: {'exclude': set(), 'secondary': set(), 'aiOk': set()})
    for (tid, field), pids in sorted(groups.items()):
        subj = field.split('-')[0]
        if (tid, field) in VF:
            v, why = VF[(tid, field)]
        elif subj in V.get(tid, {}):
            v, why = V[tid][subj]
        elif (tid, field) in seen:
            v, why = 'O', '解法の手順がその分野の問題にも当てはまる（分野をまたぐ利用）'
        else:
            v, why = '?', 'まだ判定していない'
        fields = [field]
        if v == 'X':
            apply[tid]['exclude'] |= set(fields)
        elif v == 'S':
            apply[tid]['secondary'] |= set(fields)
        else:
            apply[tid]['aiOk'] |= set(fields)
        for pid in pids:
            tags = [t for t in idx[pid].get('tg', []) if t in set(T[tid]['tags'])]
            rows.append([pid, idx[pid]['f'], idx[pid].get('th', ''), tid, subj, VERDICT[v], why, '、'.join(tags)])
    changed = 0
    for tid, a in sorted(apply.items()):
        t = T[tid]
        old = t.get('autoLink') or {}
        new = {'exclude': sorted(set(old.get('exclude', [])) | a['exclude']), 'secondary': sorted(set(old.get('secondary', [])) | a['secondary']),
               'aiOk': sorted(set(old.get('aiOk', [])) | a['aiOk']),
               'note': '関連付けの監査（2026-12-12、AI 判定・人の確認ではない）。docs/SPINOZA_LINKAGE_AUDIT.md'}
        new = {k: v for k, v in new.items() if v}
        if new != old:
            changed += 1
            t['autoLink'] = new
    for tid, rm in TAG_REMOVE.items():
        t = T[tid]
        keep = [x for x in t['tags'] if x not in rm]
        if keep != t['tags']:
            changed += 1
            t['tags'] = keep
            t['weak'] = [x for x in t.get('weak', []) if x not in rm]
    cnt = Counter(r[5] for r in rows)
    print(f'疑義のある結びつき {len(rows)}件（{len(groups)}組）：' + '・'.join(f'{k} {n}件' for k, n in cnt.most_common()))
    if check:
        if changed:
            sys.exit(f'判定がまだ反映されていない（{changed}枚）→ python3 tools/linkage_verdicts.py')
        return
    p.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    OUT.mkdir(parents=True, exist_ok=True)
    # 記録は積み上げる：前の判定のうち、反映して疑義から外れた行（除いた・補助にした結びつき）も残す
    head = ['問題ID', '分野', 'テーマ', '解法ID', '科目', '判定', '理由', '当たったタグ']
    now = {(r[0], r[3]) for r in rows}
    kept = []
    if prev.exists():
        with open(prev, encoding='utf-8-sig') as f:
            kept = [[r[h] for h in head] for r in csv.DictReader(f) if (r['問題ID'], r['解法ID']) not in now]
    with open(OUT / 'suspect_verdicts.csv', 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.writer(f)
        w.writerow(head)
        w.writerows(sorted(kept + rows, key=lambda r: (r[3], r[1], r[0])))
    with open(OUT / 'removed_tags.csv', 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.writer(f)
        w.writerow(['解法ID', '外したタグ', '理由'])
        w.writerows([[tid, tag, why] for tid, rm in TAG_REMOVE.items() for tag, why in rm.items()])
    print(f'{changed}枚のカードを書き換え、{OUT.relative_to(ROOT)}/ に CSV を書きました')


if __name__ == '__main__':
    main()
