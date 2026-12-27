#!/usr/bin/env python3
"""難易度の体系 v2（docs/SPINOZA_DIFFICULTY_V2.md）の較正：層化標本 80 問の AI の判定（docs/audit/v019/sample_review.json）から，
旧 level ごと・判定した層ごとの 8 観点の平均と分布を数え，層の規則（観点の最低の形）が判定の層をどれだけ再現するかを測る。

    python3 tools/calibrate_difficulty.py           docs/audit/v019/difficulty_calibration.json を書く
    python3 tools/calibrate_difficulty.py --check   上のファイルが今の標本・問題データと合っているか（古ければ exit 1）

規則は 2 版を並べる：
  v0 … 最初の案（課題で示した最低の形だけ。方針発見・論証・洞察の門）
  v1 … 標本で 1 回だけ直した採用案（思考の合計 T と「代入だけ」の門を足した）
一致は AI の判定どうしの一致であり，人の判定との一致ではない（標本 80 問・判定者 1 体／問）。
機械的な目安（tools/audit_quality.py の measure）と判定した観点の関係も載せる（問題データを読む）。
AI（Claude）が作ったもので，人の確認前。Python 3.9。
"""
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLE = ROOT / 'docs' / 'audit' / 'v019' / 'sample_review.json'
OUT = ROOT / 'docs' / 'audit' / 'v019' / 'difficulty_calibration.json'
LEVELS = ['基礎', '標準', '演習', '院試', '院試難関']          # 旧 level 0〜4（変えない）
TIERS = ['基礎', '標準', '応用', '発展', '院試難関', '研究準備']  # 新しい 6 層
AXES = ['prereq', 'strategy_discovery', 'concept_links', 'math', 'argument_length_rigor',
        'physical_insight', 'approx_bc_handling', 'foresight']
# 思考の観点（計算の量・前提知識を除く）。T はこの合計（0〜18）
THINK = ['strategy_discovery', 'concept_links', 'argument_length_rigor', 'physical_insight', 'approx_bc_handling', 'foresight']
MODEL_DESIGN = {'E', 'F', 'G'}   # 近似・漸近／反例・検証／一般化（研究準備の門）


def think(a):
    return sum(a[k] for k in THINK)


def tier_v0(x):
    """最初の案：課題で示した最低の形だけ。"""
    a = x['axes']
    s, r, c = a['strategy_discovery'], a['argument_length_rigor'], a['concept_links']
    ia = max(a['physical_insight'], a['approx_bc_handling'])
    if s >= 3 and r >= 3 and ia >= 3 and MODEL_DESIGN & set(x.get('design') or []):
        return '研究準備'
    if s >= 2 and r >= 2 and ia >= 2:
        return '院試難関'
    if s >= 2:
        return '発展'
    if c >= 2:
        return '応用'
    if think(a) <= 2:
        return '基礎'
    return '標準'


def tier_v1(x):
    """採用案：v0 の門に，思考の合計 T の下限と「代入だけなら応用に上げない」を足した。
    計算（math）と前提知識（prereq）は 基礎／標準 の境にだけ使い，応用より上には効かせない。"""
    a = x['axes']
    s, r = a['strategy_discovery'], a['argument_length_rigor']
    ia = max(a['physical_insight'], a['approx_bc_handling'])
    t = think(a)
    if s >= 3 and r >= 3 and ia >= 3 and MODEL_DESIGN & set(x.get('design') or []):
        return '研究準備'
    if s >= 2 and r >= 2 and ia >= 2 and t >= 10:
        return '院試難関'
    if s >= 2 and t >= 7:
        return '発展'
    if t >= 6 and not x.get('substitution_only'):
        return '応用'
    if t <= 2 and a['math'] <= 1:
        return '基礎'
    return '標準'


RULES = {'v0': tier_v0, 'v1': tier_v1}


def mean(v):
    return round(sum(v) / len(v), 2) if v else None


def profile(items):
    out = {'n': len(items)}
    if not items:
        return out
    out['mean'] = {k: mean([x['axes'][k] for x in items]) for k in AXES}
    out['min'] = {k: min(x['axes'][k] for x in items) for k in AXES}
    out['max'] = {k: max(x['axes'][k] for x in items) for k in AXES}
    out['dist'] = {k: [sum(1 for x in items if x['axes'][k] == v) for v in range(4)] for k in AXES}
    out['think_T'] = {'mean': mean([think(x['axes']) for x in items]),
                      'min': min(think(x['axes']) for x in items), 'max': max(think(x['axes']) for x in items)}
    out['guided_away'] = sum(1 for x in items if x.get('guided_away'))
    out['substitution_only'] = sum(1 for x in items if x.get('substitution_only'))
    out['design'] = dict(sorted(Counter(d for x in items for d in (x.get('design') or [])).items()))
    return out


def agreement(items, fn):
    conf = {t: {u: 0 for u in TIERS} for t in TIERS}   # conf[判定の層][規則の層]
    exact = near = 0
    miss = []
    for x in items:
        p = fn(x)
        conf[x['tier']][p] += 1
        d = abs(TIERS.index(p) - TIERS.index(x['tier']))
        exact += d == 0
        near += d <= 1
        if d:
            miss.append({'id': x['id'], 'judged': x['tier'], 'rule': p})
    n = len(items)
    # Cohen の κ（偶然の一致を除いた一致）
    pe = sum(sum(conf[t].values()) * sum(conf[u][t] for u in TIERS) for t in TIERS) / (n * n)
    po = exact / n
    kappa = round((po - pe) / (1 - pe), 3) if pe < 1 else None
    per_tier = {t: {'judged': sum(conf[t].values()), 'rule': sum(conf[u][t] for u in TIERS), 'both': conf[t][t]} for t in TIERS}
    return {'n': n, 'exact': exact, 'exact_rate': round(po, 3), 'within_one': near, 'within_one_rate': round(near / n, 3),
            'kappa': kappa, 'per_tier': per_tier,
            'confusion_judged_by_rule': {t: {u: v for u, v in r.items() if v} for t, r in conf.items() if any(r.values())},
            'disagreements': sorted(miss, key=lambda m: m['id'])}


def mechanical(items):
    """tools/audit_quality.py の機械的な目安と，判定した観点の関係（標本の問題だけ）。"""
    sys.path.insert(0, str(ROOT / 'tools'))
    import audit_quality as aq   # noqa: E402
    ids = {x['id'] for x in items}
    groups = aq.tech_groups()
    m = {p['id']: aq.measure(p, groups) for p in aq.problems() if p['id'] in ids}
    rows = [(x, m[x['id']]) for x in items if x['id'] in m]
    out = {'n_found': len(rows)}
    # 誘導の数 → 方針発見の平均
    g = defaultdict(list)
    for x, mm in rows:
        g[min(mm['guide'], 2)].append(x['axes']['strategy_discovery'])
    out['guide_count_to_strategy_mean'] = {('2+' if k == 2 else str(k)): {'n': len(v), 'strategy_mean': mean(v)} for k, v in sorted(g.items())}
    # 機械的な「代入だけ」と判定の「代入だけ」の一致
    c = Counter((bool(mm['substitution']), bool(x.get('substitution_only'))) for x, mm in rows)
    out['substitution_mech_vs_judged'] = {'both': c[(True, True)], 'mech_only': c[(True, False)],
                                          'judged_only': c[(False, True)], 'neither': c[(False, False)]}
    # 機械的な「概念の接続」と判定の concept_links
    cl = defaultdict(list)
    for x, mm in rows:
        cl['multi' if mm['multi'] else 'single'].append(x['axes']['concept_links'])
    out['mech_multi_to_concept_links_mean'] = {k: {'n': len(v), 'concept_links_mean': mean(v)} for k, v in sorted(cl.items())}
    # 要求の語（導出・近似・モデル化…）の有無と思考の合計 T
    dm = defaultdict(list)
    for x, mm in rows:
        dm['demand' if any(mm[k] for k in ('derive', 'approx', 'model', 'explain', 'general', 'change')) else 'none'].append(think(x['axes']))
    out['demand_words_to_think_T_mean'] = {k: {'n': len(v), 'T_mean': mean(v)} for k, v in sorted(dm.items())}
    # 導出の語と論証の観点
    dr = defaultdict(list)
    for x, mm in rows:
        dr['derive_word' if mm['derive'] else 'no_derive_word'].append(x['axes']['argument_length_rigor'])
    out['derive_word_to_rigor_mean'] = {k: {'n': len(v), 'rigor_mean': mean(v)} for k, v in sorted(dr.items())}
    return out


def build():
    items = json.loads(SAMPLE.read_text(encoding='utf-8'))['items']
    by_level = defaultdict(list)
    by_tier = defaultdict(list)
    for x in items:
        by_level[LEVELS[x['level']]].append(x)
        by_tier[x['tier']].append(x)
    level_to_tier = {lv: {t: sum(1 for x in by_level[lv] if x['tier'] == t) for t in TIERS if any(x['tier'] == t for x in by_level[lv])}
                     for lv in LEVELS if by_level[lv]}
    label_fit = {lv: dict(sorted(Counter(x.get('label_fit') for x in by_level[lv]).items())) for lv in LEVELS if by_level[lv]}
    return {
        'note': '難易度 v2 の較正（AI の判定 80 問に対する AI の規則の一致。人の確認前）。tools/calibrate_difficulty.py が書く',
        'source': 'docs/audit/v019/sample_review.json',
        'think_axes_T': THINK,
        'by_old_level': {lv: profile(by_level[lv]) for lv in LEVELS if by_level[lv]},
        'by_judged_tier': {t: profile(by_tier[t]) for t in TIERS},
        'old_level_to_judged_tier': level_to_tier,
        'old_level_label_fit': label_fit,
        'rule_agreement': {k: agreement(items, fn) for k, fn in RULES.items()},
        'rule_tier_by_old_level': {lv: dict(Counter(tier_v1(x) for x in by_level[lv])) for lv in LEVELS if by_level[lv]},
        'mechanical_vs_judged': mechanical(items),
    }


def main():
    data = build()
    text = json.dumps(data, ensure_ascii=False, indent=1, sort_keys=True) + '\n'
    if '--check' in sys.argv:
        stale = not OUT.exists() or OUT.read_text(encoding='utf-8') != text
        print('難易度の較正（docs/audit/v019/difficulty_calibration.json）は最新' if not stale
              else '古い：difficulty_calibration.json → python3 tools/calibrate_difficulty.py')
        sys.exit(1 if stale else 0)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    a = data['rule_agreement']
    print(f'書いた：{OUT}（一致 v0 {a["v0"]["exact"]}/{a["v0"]["n"]}・v1 {a["v1"]["exact"]}/{a["v1"]["n"]}，κ v1 {a["v1"]["kappa"]}）')


if __name__ == '__main__':
    main()
