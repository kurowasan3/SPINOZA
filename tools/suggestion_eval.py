#!/usr/bin/env python3
"""主な解法の無い問題への「提案」（候補の解法カード）の評価（docs/SPINOZA_LINKAGE_QUALITY.md §3）

    python3 tools/suggestion_eval.py           docs/audit/linkage/suggestions.csv・suggestion_summary.json を書く
    python3 tools/suggestion_eval.py --check   書き換えが要るかだけ確かめる（テスト用）
    python3 tools/suggestion_eval.py --sample  評価用の標本を表示する

提案の規則はここが正本で、linkage_report.py の unlinked.csv もこれを使う（カードの名前の全体と tags が、問題の文章・タグに出てくるか。分野名は使わない）で作る。
ここでは各提案の**根拠の種類**を分けて記録し、機械的に見える弱さに印を付ける。**提案はどれも結びつきに使わない**（人が判定する）。

  根拠      text      問題文（statement）に、カードの名前かタグの語が出てくる
            theme     問題のテーマ（題名）に出てくる
            tag-only  問題のタグにだけ当たる（文章・テーマには出てこない）
  印        tag-only        タグだけに頼った提案
            ambiguous       候補が 2 つ以上で、根拠の強さが同じ（どれが主な解法か、機械的には決められない）
            weak-word       当たった語が 1 つだけで、カードの一般的な語（例：対称性）
  順位      根拠の強さ（text ＞ theme ＞ tag-only、同じなら当たった語の数）で並べ、1 位を「主の候補」、ほかを「補助の候補」とする

AI による標本の評価は SAMPLE（下）に書き、CSV の列 ai_verdict・ai_reason に出す（**人の確認ではない**）。
"""
import csv
import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'audit' / 'linkage'
sys.path.insert(0, str(ROOT / 'tools'))
from build_app_data import plain  # noqa: E402

STRENGTH = {'text': 3, 'theme': 2, 'tag-only': 1}
GENERIC = {'対称性', '極限', '近似', '保存量', '境界条件', '初期条件', '微小振動', '角運動量', '運動量', '仕事'}

# 標本（problem_id, 主の候補のカード）を Claude が問題文を読んで判定したもの。AI 判定・人の確認ではない
# 判定：main（主な解法として適切）・secondary（使うが補助）・wrong（不適切）・unclear（問題文だけでは決められない）
SAMPLE = {
    ('NU-03-066', 'lorentz-invariants'): ('main', '相対論的な電子の運動量とエネルギーの関係 E²=(pc)²+(mc²)² が中心'),
    ('PM-01-097', 'group-velocity'): ('secondary', '主題は curl curl と縦波・横波の分離。分散の条件は (2) の一部'),
    ('NU-04-012', 'integral-theorems'): ('secondary', '確率の連続の式は使うが、主題は複素ポテンシャルと平均自由行程'),
    ('EM-02-392', 'coordinate-choice'): ('wrong', '容量からエネルギーと力を出す問題（極座標の選択ではない）'),
    ('EM-05-105', 'group-velocity'): ('wrong', 'S 行列（マジック T）の計算。導波管のタグだけで当たった'),
    ('WV-03-024', 'complex-amplitude'): ('wrong', '実数の定在波の位相関係。複素振幅は要らない'),
    ('QM-11-083', 'equation-of-motion'): ('secondary', '主はコンプトン散乱の保存則。磁場中の曲率半径は補助'),
    ('TD-03-036', 'partition-function'): ('wrong', 'クラウジウスの不等式と有効仕事（熱力学）。分配関数は使わない'),
    ('AM-05-028', 'free-body'): ('secondary', '主はハミルトン＝ヤコビ。壁からの抗力の算出に使う'),
    ('EM-02-268', 'gauss-law'): ('secondary', 'RC=ε/σ の関係（ガウスの法則で導ける）と鏡映対称'),
    ('EM-05-146', 'group-velocity'): ('secondary', '導波管の電力と損失が主。群速度は補助'),
    ('QM-08-003', 'separation-of-variables'): ('wrong', '複素エネルギーと寿命。「水素原子」の語で当たった'),
    ('SR-04-004', 'gauss-law'): ('secondary', '主はローレンツ変換（電荷密度の変換）。線電荷の場は補助'),
    ('ME-05-436', 'free-body'): ('main', '接触力（垂直抗力・摩擦）を書き出して離脱・滑りの条件を出す'),
    ('TD-01-080', 'first-law-thermo'): ('main', '熱力学第 1 法則で過程の方程式を出す'),
    ('QM-11-022', 'separation-of-variables'): ('wrong', 'リュードベリの式で線を数える。変数分離は使わない'),
    ('PP-02-068', 'symmetry-reduction'): ('main', 'パリティ保存による崩壊の選別'),
    ('EM-02-536', 'multipole-expansion'): ('secondary', '主は一様分極の楕円体（反電場係数）。双極子モーメントは補助'),
    ('TD-03-037', 'partition-function'): ('wrong', 'マクスウェルの関係式（熱力学ポテンシャル）。該当するカードが無い'),
    ('SM-04-012', 'partition-function'): ('wrong', 'ギンツブルク＝ランダウの自由エネルギーの変分。分配関数は使わない'),
    ('TD-01-070', 'first-law-thermo'): ('main', '流れの第 1 法則（エンタルピー）で最大速度'),
    ('PM-03-088', 'linearization'): ('main', '平衡点のまわりの線形化と特性方程式'),
    ('QM-01-045', 'biot-savart-ampere'): ('wrong', 'ソレノイドの磁束が入った環上の量子力学。磁場の計算はしない'),
    ('PP-05-029', 'angular-momentum-addition'): ('wrong', '「微細構造定数」の部分一致で当たった（角運動量の合成ではない）'),
    ('EM-02-513', 'multipole-expansion'): ('secondary', '重なった一様帯電球の相互作用（ガウスの法則が主）と分極率'),
    ('EM-02-414', 'faraday-law'): ('wrong', '可変コンデンサーの設計。インダクタンスは関係しない'),
    ('GR-01-010', 'variational-method'): ('secondary', '測地線方程式は使うが、クリストッフェル記号からの計算が主'),
    ('EM-01-149', 'multipole-expansion'): ('secondary', '主はガウスの法則の微分形。双極子層は結果の解釈'),
    ('QM-02-092', 'ladder-operators'): ('main', '2 つの振動子の生成消滅演算子（シュウィンガー表示）'),
    ('EM-05-104', 'complex-amplitude'): ('main', '複素振幅で多重反射を足し合わせる'),
    ('EM-06-066', 'equation-of-motion'): ('secondary', '主はラーモアの放射の式。力と加速度の関係は補助'),
    ('NU-01-046', 'angular-momentum-addition'): ('main', '超微細構造の F=I+J の合成と間隔則'),
    ('AM-03-007', 'lagrangian-eom'): ('secondary', '主はハミルトン形式（共役運動量とハミルトニアン）'),
    ('EM-03-073', 'biot-savart-ampere'): ('secondary', '軸上の磁界は与えられている。等価電流の考えは補助'),
    ('AM-05-003', 'canonical-hj'): ('main', 'ハミルトン＝ヤコビ方程式と主関数'),
    ('EM-03-071', 'rigid-body-rotation'): ('secondary', '磁石の振動周期に慣性モーメントを使う（主は地磁気の測定）'),
    ('PM-01-171', 'energy-conservation'): ('wrong', '円柱座標での変数分離が主（2 番目の候補の変数分離が正しい）'),
    ('EM-04-195', 'faraday-law'): ('main', '超伝導リングの磁束の保存とトルク'),
    ('EM-08-106', 'faraday-law'): ('wrong', '交流回路の電力の最大化（複素振幅が主。2 番目の候補）'),
    ('RQ-04-017', 'lagrangian-eom'): ('secondary', '主はハイゼンベルクの運動方程式。オイラー＝ラグランジュ方程式との一致の確認'),
    ('SM-02-107', 'energy-conservation'): ('wrong', '統計的ポテンシャル（量子統計のビリアル係数）。エネルギー保存ではない'),
    ('PM-01-173', 'separation-of-variables'): ('main', '放物線座標での変数分離'),
    ('TD-03-040', 'partition-function'): ('wrong', 'ギブス自由エネルギーと化学ポテンシャル（熱力学）。該当するカードが無い'),
    ('WV-01-038', 'free-body'): ('secondary', 'つり合いの伸びを使うが、主は区分的な単振動の周期'),
    ('WV-06-011', 'gauss-law'): ('wrong', '一軸結晶の光学（電束密度の語だけで当たった）'),
    ('BP-06-013', 'linearization'): ('main', '反応拡散系の線形化とチューリング不安定'),
    ('QM-03-092', 'angular-momentum-addition'): ('main', '2 スピンの一重項・三重項（σ₁·σ₂）'),
    ('EM-06-023', 'multipole-expansion'): ('main', '双極子放射の遠方の場'),
    ('QM-04-007', 'separation-of-variables'): ('wrong', '水素様イオンの縮退度とスペクトル。変数分離は使わない'),
    ('NU-03-101', 'lorentz-invariants'): ('main', '横ドップラー効果（時間の遅れ）'),
    ('PM-04-029', 'partition-function'): ('wrong', '摂動級数の収束半径（2 番目の候補の摂動展開が正しい）'),
    ('SM-02-084', 'equation-of-motion'): ('secondary', '主は古典分配関数（ボーア＝ファン・リューエンの定理）'),
    ('RQ-03-001', 'lorentz-invariants'): ('secondary', 'ディラック方程式の射影演算子。4 元運動量の関係は補助'),
    ('SM-06-124', 'first-law-thermo'): ('secondary', '壁との衝突から断熱変化を導く（断熱不変量が近い）'),
    ('ME-01-248', 'equation-of-motion'): ('main', '巻きつく振り子の運動方程式を導く'),
    ('ME-03-077', 'scattering-cross-section'): ('main', '衝突径数と偏向角'),
    ('QM-04-034', 'separation-of-variables'): ('wrong', '水素原子のスケーリング（有効質量・誘電率）。変数分離は使わない'),
    ('EM-02-214', 'gauss-law'): ('main', '同心球の容量（ガウスの法則で D から）'),
    ('EM-02-287', 'gauss-law'): ('main', '導体表面の静電張力'),
    ('QM-07-001', 'boundary-conditions'): ('secondary', '主は同種粒子の詰め方。井戸の準位は既知として使う'),
    ('PM-01-033', 'angular-momentum-conservation'): ('main', '自由粒子の角運動量一定と面積速度'),
    ('PM-04-084', 'gauss-law'): ('secondary', '主は複素関数の平均値の定理。2 次元の殻定理はその応用'),
    ('ME-05-366', 'free-body'): ('unclear', '潮汐場のトルク。剛体の回転のカードの方が近い可能性がある'),
    ('SM-07-003', 'boundary-conditions'): ('wrong', 'ポアソン過程のマスター方程式（「初期条件」の語だけ）'),
    ('ME-05-250', 'linearization'): ('main', '実体振子の微小振動の周期'),
    ('QM-12-166', 'coordinate-choice'): ('wrong', 'フランク＝コンドン因子（生成消滅演算子・コヒーレント状態が主。2 番目の候補）'),
    ('PP-04-034', 'angular-momentum-addition'): ('wrong', '「微細構造定数」の部分一致で当たった'),
    ('GR-05-014', 'coordinate-choice'): ('main', '地平面近くを極座標に直し、円錐特異点が無い条件で温度を出す'),
    ('QM-12-117', 'coordinate-choice'): ('wrong', '次元解析による見積もり（3 番目の候補が正しい）'),
    ('EM-07-155', 'linearization'): ('main', '平衡軌道のまわりの線形化（ベータトロン振動）'),
    ('EM-04-180', 'biot-savart-ampere'): ('secondary', '直線電流の磁場は既知。主はファラデーの法則（2 番目の候補）'),
    ('WV-03-066', 'equation-of-motion'): ('secondary', '薄い層の運動方程式から圧力を出すが、主は音波のエネルギーとインピーダンス'),
    ('PM-03-051', 'boundary-conditions'): ('wrong', '非斉次の常微分方程式の特解（定数変化法が近い。「初期条件」の語だけ）'),
    ('CM-06-003', 'energy-conservation'): ('wrong', 'ケルビンの循環定理（「保存力」の語だけ）'),
    ('TD-03-024', 'first-law-thermo'): ('wrong', '自由エネルギーと磁化率の熱力学（熱力学ポテンシャルのカードが要る）'),
    ('WV-01-088', 'boundary-conditions'): ('wrong', '異方性振動子の軌道（「初期条件」の語だけ）'),
    ('PP-03-008', 'symmetry-reduction'): ('main', '空間反転とヘリシティ'),
    ('SR-04-064', 'lorentz-invariants'): ('main', '場のローレンツ変換と不変量'),
    ('QM-04-028', 'boundary-conditions'): ('main', '球形の無限井戸の境界条件'),
    ('TD-01-015', 'first-law-thermo'): ('main', '不可逆な断熱圧縮の第 1 法則'),
    ('QM-06-064', 'green-function'): ('main', '1 次元グリーン関数とリップマン＝シュウィンガー方程式'),
    ('NU-05-040', 'lorentz-invariants'): ('wrong', '液滴模型の分裂のしきい値（「しきい値」の語だけ。相対論ではない）'),
    ('SM-02-004', 'boundary-conditions'): ('wrong', '古典気体の第 2 ビリアル係数（井戸型の語だけ）'),
    ('GR-05-011', 'linearization'): ('secondary', 'エントロピー最大の安定性（2 階微分の符号）'),
    ('EM-01-174', 'linearization'): ('main', '軸上の微小振動'),
}


def build():
    idx = json.loads((ROOT / 'data' / 'index.json').read_text(encoding='utf-8'))
    fname = {f['key']: f['name'] for f in idx['fields']}
    data = {t['id']: t for t in json.loads((ROOT / 'data' / 'techniques.json').read_text(encoding='utf-8'))['techniques']}
    cards = json.loads((ROOT / 'content' / 'techniques.json').read_text(encoding='utf-8'))['techniques']
    main = {i for d in data.values() for i in d['main']}
    probs = {}
    for f in sorted((ROOT / 'content' / 'problems').glob('*.json')):
        for p in json.loads(f.read_text(encoding='utf-8')):
            probs[p['id']] = p
    keys = {}
    for t in cards:
        base = re.sub(r'[（(].*$', '', t['name'])
        keys[t['id']] = sorted({base} | {x for x in t['tags'] if x not in set(t.get('weak', [])) and len(x) >= 3})
    rows, per_problem = [], {}
    for e in idx['problems']:
        if e['id'] in main:
            continue
        p = probs[e['id']]
        text = plain(p['statement']['tex'])
        theme = p.get('theme', '')
        tags = ' '.join(e.get('tg', []))
        cands = []
        for t in cards:
            ex = (t.get('autoLink') or {}).get('exclude', [])
            if e['f'] in ex or e['f'].split('-')[0] in ex:
                continue
            hit = []
            for w in keys[t['id']]:
                if w in text:
                    hit.append((w, 'text'))
                elif w in theme:
                    hit.append((w, 'theme'))
                elif w in tags:
                    hit.append((w, 'tag-only'))
            if hit:
                best = max(STRENGTH[k] for _, k in hit)
                ev = next(k for k, v in STRENGTH.items() if v == best)
                cands.append({'id': t['id'], 'evidence': ev, 'words': [w for w, _ in hit], 'score': (best, len(hit))})
        if not cands:
            continue
        cands.sort(key=lambda c: (-c['score'][0], -c['score'][1], c['id']))
        top = cands[0]
        flags = []
        if top['evidence'] == 'tag-only':
            flags.append('tag-only')
        if len(cands) > 1 and cands[1]['score'] == top['score']:
            flags.append('ambiguous')
        if len(top['words']) == 1 and top['words'][0] in GENERIC:
            flags.append('weak-word')
        per_problem[e['id']] = {'field': e['f'], 'cands': cands, 'flags': flags}
        for rank, c in enumerate(cands, 1):
            s = SAMPLE.get((e['id'], c['id']))
            rows.append({'problem_id': e['id'], 'field': e['f'], 'field_name': fname.get(e['f'], ''), 'theme': theme, 'level': e.get('lv'),
                         'technique_id': c['id'], 'role': '主の候補' if rank == 1 else '補助の候補', 'evidence': c['evidence'],
                         'matched': '・'.join(c['words'][:4]), 'flags': '・'.join(flags) if rank == 1 else '',
                         'ai_verdict': s[0] if s else '', 'ai_reason': s[1] if s else ''})
    nocand = Counter(e['f'] for e in idx['problems'] if e['id'] not in main and e['id'] not in per_problem)
    build.no_candidate = nocand
    return rows, per_problem, probs, fname


def sample_pool(per_problem, n=80, seed=20261212):
    """評価用の標本：印の種類と根拠の種類で層に分けて取る（偏らないように）"""
    layers = defaultdict(list)
    for pid, v in sorted(per_problem.items()):
        layers[(v['cands'][0]['evidence'], bool(v['flags']))].append(pid)
    rnd = random.Random(seed)
    out = []
    for k in sorted(layers):
        out += rnd.sample(layers[k], min(len(layers[k]), max(8, n * len(layers[k]) // len(per_problem))))
    return out


def main():
    rows, per, probs, fname = build()
    import io
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()), lineterminator='\r\n')
    w.writeheader()
    w.writerows(rows)
    files = {'suggestions.csv': '\ufeff' + buf.getvalue()}
    top = [v['cands'][0] for v in per.values()]
    flags = Counter(x for v in per.values() for x in v['flags'])
    # 標本は判定した組で固定する（v0.12 の 9,423 問から層別に取った 85 件。問題が増えても同じ標本で比べる）。
    # その問題の主の候補が今も同じ組だけを数える。--sample は新しく層別に取り直して表示する（判定を足すとき用）
    sampled = [(pid, tid) for pid, tid in SAMPLE if pid in per and per[pid]['cands'][0]['id'] == tid]
    if '--sample' in sys.argv:
        sampled = [(pid, per[pid]['cands'][0]['id']) for pid in sample_pool(per)]
    judged = [SAMPLE[k] for k in sampled if k in SAMPLE]
    by_ev = defaultdict(Counter)
    for pid, tid in sampled:
        if (pid, tid) in SAMPLE:
            by_ev[per[pid]['cands'][0]['evidence']][SAMPLE[(pid, tid)][0]] += 1
    summ = {'problems_with_suggestion': len(per), 'suggestions': len(rows),
            'top_evidence': dict(Counter(c['evidence'] for c in top)), 'flags': dict(flags),
            'multi_candidate': sum(1 for v in per.values() if len(v['cands']) > 1),
            'sample_size': len(sampled), 'sample_judged': len(judged), 'sample_verdicts': dict(Counter(v[0] for v in judged)),
            'sample_by_evidence': {k: dict(v) for k, v in by_ev.items()},
            # 候補が 1 つも無い（既存のカードの語が問題に出てこない）問題の多い分野。新しいカードが要るかの手がかり
            'no_candidate': sum(build.no_candidate.values()),
            'no_candidate_fields': [[f, fname.get(f, ''), n] for f, n in build.no_candidate.most_common(20)]}
    files['suggestion_summary.json'] = json.dumps(summ, ensure_ascii=False, indent=1) + '\n'
    if '--check' in sys.argv:
        old = [n for n, s in files.items() if not (OUT / n).exists() or (OUT / n).read_bytes().decode('utf-8') != s]
        if old:
            sys.exit(f'{"・".join(old)} が古い：python3 tools/suggestion_eval.py')
        print('提案の評価は最新')
        return
    OUT.mkdir(parents=True, exist_ok=True)
    for n, s in files.items():
        (OUT / n).write_text(s, encoding='utf-8', newline='')
    if '--sample' in sys.argv:
        for pid, tid in sampled:
            p = probs[pid]
            v = per[pid]
            print(f'## {pid} [{fname.get(p["field"], "")}] {p.get("theme", "")} → {tid}（{v["cands"][0]["evidence"]}・{"・".join(v["cands"][0]["words"][:3])}）'
                  + (f' 他: {",".join(c["id"] for c in v["cands"][1:3])}' if len(v['cands']) > 1 else '') + (f' 印:{"・".join(v["flags"])}' if v['flags'] else ''))
            print('   ' + plain(p['statement']['tex'])[:260])
    print(json.dumps(summ, ensure_ascii=False))


if __name__ == '__main__':
    main()
