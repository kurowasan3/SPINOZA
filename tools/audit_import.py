#!/usr/bin/env python3
"""取り込んだ問題の品質監査（docs/SPINOZA_IMPORT_V013_AUDIT.md）。問題データは書きかえない。

    python3 tools/audit_import.py           docs/audit/import_v013_quality.csv・import_v013_quality_summary.json を書く
    python3 tools/audit_import.py --check   書き換えが要るかだけ確かめる（テスト用）

対象：new/import2-*.json の問題（v0.13 で足した 8,551 問）。機械的な検査なので、出るのは「人が見るべき候補」であって誤りの断定ではない。

検査（コード：意味）
  構造
    S1 答えの無い小問がある / 小問の数より答えが多い（verify_math.lint）
    S2 小問に要求（求めよ・示せ など）が読み取れない（verify_math.lint）
    S3 答えに、問題文にも解説にも無い文字がある（条件不足・記号の未定義の候補。verify_math.lint）
  解説
    E1 解説が短い（120 字未満、または答えの 1.2 倍未満）
    E2 答えに出てくる数値（3 桁以上の有効数字・指数表記）が解説に 1 つも無い（答えと解説の食い違いの候補）
    E3 小問のある問題で、解説に出てこない小問の番号がある
  単位
    （単位の書き忘れの検査も試したが、標本 8 件で本当の書き忘れが 1 件以下と精度が低かったので入れていない）
  重複
    D1 既存の問題と問題文が同じ・数値だけ違う・数字を除いた類似度 0.9 以上（tools/audit_problems.py の similar_pairs）
    D2 今回の問題どうしで同じ・数値だけ違う・類似度 0.9 以上
  分野
    C1 分類器で分野を決めた問題で、判定スコアの差（下）が 0.2 未満
    C2 同じく 0.2 以上 0.5 未満
  改題（数値の答えを文字式に）
    R+ 答えが数値で、問題文が数値の条件を与え、見積もり・データ処理の問題ではない → 改題の候補
    R0 文字式を導く小問があり、数値の小問はその値を入れるだけ → 改題は要らない（数値の小問は ≈ の自動採点で足りる）
    R- 答えが数値だが、見積もり・測定データ・表・グラフの読み取りなど数値で答えること自体が目的 → 改題しない（≈ で自動採点を増やす側）

判定スコアの差（docs/audit/import_v013_fields.csv の列）：線形 SVM の決定関数で、選んだ分野の値から 2 番目に大きい分野の値を引いたもの。
確率ではない（負にも 1 を超える値にもなる）。負になるのは、科目を元の表の科目に寄せる補正で最大でない分野を選んだとき。
区間ごとの一致率は、v0.7 の取り込み 7,650 問（分野は当時の割り当て）を分野名ごとに分けた 5 分割の交差検証で測った値（BINS）。

優先度（人が見る順。標本で確かめた精度は docs/SPINOZA_IMPORT_V013_AUDIT.md §3）
  1：S1・E1・E3・D1（答えの抜け・解説が要点だけ・既存との重複）……学習者がいちばん困るもの
  2：C1（分野がほぼ当て推量）
  3：S2・D2・C2
  E2・S3 は参考（標本で誤検出がほとんどだった。E2 は丸め方・単位の違い、S3 は U(1)・p6mm のような記号名）
  それ以外は空欄（今回の検査では候補なし）
S2・S3 は verify_math の検査に、標本で見つかった誤検出の型を除く条件を足してある（REQUEST_MORE・定数と答えの中で定義した記号）。
"""
import csv
import io
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import verify_math as VM  # noqa: E402
import audit_problems as AP  # noqa: E402
from make_input_answers import split_answer  # noqa: E402

OUT = ROOT / 'docs' / 'audit'
FIELDS_CSV = OUT / 'import_v013_fields.csv'
# 判定スコアの差の区間 → 交差検証での分野の一致率（v0.7 の 7,650 問、分野名ごとの 5 分割。2026-12-12 に測定）
BINS = [(-9.0, 0.0, 430, 0.193), (0.0, 0.2, 2098, 0.410), (0.2, 0.5, 2005, 0.614), (0.5, 1.0, 2118, 0.835), (1.0, 9.0, 999, 0.987)]
CODES = {
    'S1': '答えの無い小問・余分な答え', 'S2': '要求が読み取れない小問', 'S3': '答えに問題文・解説に無い文字',
    'E1': '解説が短い', 'E2': '答えの数値が解説に無い', 'E3': '解説に出てこない小問',
    'D1': '既存の問題と重複・数値違い・高い類似', 'D2': '今回の問題どうしで重複・数値違い・高い類似',
    'C1': '分野の判定スコアの差 0.2 未満', 'C2': '分野の判定スコアの差 0.2〜0.5',
}
PRIORITY = {'S1': 1, 'E1': 1, 'E3': 1, 'D1': 1, 'C1': 2, 'S2': 3, 'D2': 3, 'C2': 3}   # E2・S3 は標本で誤検出ばかりだったので参考（優先度に入れない）
# verify_math の「要求」の語に無いが、物理の問題でよく使う要求（標本の誤検出から）
REQUEST_MORE = re.compile(r'見積も|絞り込|予想|評価せよ|評価し|考察|議論|説明|比較|書き下|対応を|確認せよ|検証|調べよ|推定|決めよ|か[．。]|は何')
# 答えに出てきても未定義と見なさない記号（光速・プランク定数・素電荷・重力定数・重力加速度・ボルツマン定数）
CONSTANTS = set('cheGgk')
UNIT_UNUSED = re.compile(r'\\(?:mathrm|text|rm|unit|si|SI)\b|[%°Å]|\\%|\\circ|(?<![A-Za-z])(?:eV|keV|MeV|GeV|Hz|kHz|MHz|GHz|nm|mm|cm|km|kg|mol|Pa|W|J|K|s|m|N|V|A|T|Ω|g|L)(?![A-Za-z])')
NUMBER = re.compile(r'(?<![A-Za-z_^{])(\d+\.\d+|\d+(?:\.\d+)?\s*\\times\s*10\^\{?-?\d+\}?|\d+(?:\.\d+)?[eE]-?\d+)')
KEEP_NUMERIC = re.compile(r'測っ|得た|であった|測ると|観測され|見積|概算|オーダー|程度か|有効数字|測定|データ|実験値|観測値|表[のに]|グラフ|読み取|フィット|最小二乗|統計誤差|誤差')


def maths(t):
    return re.findall(r'\$\$(.+?)\$\$|\\\[(.+?)\\\]|\$(.+?)\$', t, re.S)


def math_text(t):
    return ' '.join(''.join(m) for m in maths(t))


def numbers(t):
    """答えなどの数式の中の、目立つ数値（小数・指数表記）。比較のため空白を除いた形"""
    out = set()
    for m in NUMBER.finditer(math_text(t)):
        s = re.sub(r'\s+', '', m.group(1))
        if '.' in s and len(re.sub(r'\D', '', s.split('\\times')[0])) < 2 and 'times' not in s:
            continue
        out.add(s)
    return out


def solution_tex(p):
    return '\n'.join(x.get('tex', '') for x in p.get('solutions', []))


def answer_kind(an):
    """答えの各小問：'num'（数値だけ）・'sym'（文字式あり）・'text'（証明・説明・数式なし）"""
    kinds = []
    for _, part in split_answer(an):
        m = math_text(part)
        if not m.strip():
            kinds.append('text')
            continue
        body = re.sub(r'\\(?:mathrm|text|rm)\{[^}]*\}', ' ', m)
        body = re.sub(r'\\(?:times|approx|simeq|sim|,|;|quad|qquad|cdot|left|right|pm|mp|leq|geq|le|ge|lt|gt)', ' ', body)
        body = re.sub(r'^[^=]*=', '', body) if body.count('=') == 1 else body   # 左辺（記号名）を除く
        letters = re.findall(r'(?<![\\A-Za-z])[A-Za-z](?![A-Za-z])|\\(?:alpha|beta|gamma|delta|theta|omega|lambda|mu|nu|rho|sigma|tau|phi|psi|hbar|epsilon|varepsilon|kappa|eta|xi|zeta|chi|Omega|Phi|Psi|Delta|Gamma|Lambda|Sigma|Theta)\b', body)
        kinds.append('sym' if letters else ('num' if re.search(r'\d', body) else 'text'))
    return kinds


def load_batch(root=ROOT):
    ids = set()
    for f in sorted((root / 'new').glob('import2-*.json')):
        ids |= {x['id'] for x in json.loads(f.read_text(encoding='utf-8'))}
    return ids


def audit(root=ROOT):
    ps = AP.load(root)
    byid = {p['id']: p for p in ps}
    batch = load_batch(root)
    fields = {}
    if (root / FIELDS_CSV.relative_to(ROOT)).exists():
        with open(root / FIELDS_CSV.relative_to(ROOT), encoding='utf-8-sig') as f:
            for r in csv.DictReader(f):
                fields[r['問題ID']] = r
    flags = {pid: [] for pid in batch if pid in byid}
    # 重複・類似（全問で探し、今回の問題を含む組だけ）
    for a, b, jm, jr, short in AP.similar_pairs(ps, thr=0.9):
        if short or (a not in flags and b not in flags):
            continue
        same = AP.norm(byid[a]['statement']['tex'], False) == AP.norm(byid[b]['statement']['tex'], False)
        what = '同一' if same else ('数値違い' if jm >= 0.999 else f'類似{jm:.2f}')
        for x, y in ((a, b), (b, a)):
            if x in flags:
                flags[x].append(('D2' if y in batch else 'D1', f'{y}（{what}）'))
    rewrite = {}
    for pid in flags:
        p = byid[pid]
        st, an, sol = p['statement']['tex'], p['answer']['tex'], solution_tex(p)
        qi_all = VM.items_of(st)
        for msg in VM.lint(p):
            code = 'S2' if '要求' in msg else 'S3' if '文字' in msg else 'S1'
            if code == 'S2':
                m = re.search(r'小問(\d+)', msg)
                t = qi_all[int(m.group(1)) - 1] if m and int(m.group(1)) <= len(qi_all) else st
                if REQUEST_MORE.search(re.sub(r'\$[^$]*\$', ' ', t)):
                    continue
            if code == 'S3':
                defined = set(re.findall(r'([A-Za-z])(?:_\{?[^=$]*?\}?)?\s*=', math_text(an)))
                left = [x for x in re.findall(r'文字 ([^（]+)', msg)[0].split('・') if x not in CONSTANTS | defined]
                if not left:
                    continue
                msg = '答えに問題文と解説に無い文字 ' + '・'.join(left)
            flags[pid].append((code, msg))
        if len(sol) < 120 or len(sol) < 1.2 * len(an):
            flags[pid].append(('E1', f'解説 {len(sol)} 字・答え {len(an)} 字'))
        nums = numbers(an)
        if nums and not any(n in re.sub(r'\s+', '', sol) for n in nums):
            flags[pid].append(('E2', '答えの数値 ' + '・'.join(sorted(nums)[:3])))
        qi = VM.items_of(st)
        if len(qi) >= 2:
            soltxt = re.sub(r'\$[^$]*\$', ' ', sol)
            n_items = len(re.findall(r'\\item(?!\[)', sol))
            miss = [k for k in range(1, len(qi) + 1) if f'({k})' not in soltxt and f'（{k}）' not in soltxt]
            if miss and n_items < len(qi):
                flags[pid].append(('E3', '小問 ' + '・'.join(f'({k})' for k in miss)))
        fr = fields.get(pid)
        if fr and fr.get('方法', '').startswith('分類器') and fr.get(SCORE_COL):
            s = float(fr[SCORE_COL])
            if s < 0.2:
                flags[pid].append(('C1', f'{s:.2f}（一致率の目安 {bin_rate(s):.0%}）'))
            elif s < 0.5:
                flags[pid].append(('C2', f'{s:.2f}（一致率の目安 {bin_rate(s):.0%}）'))
        kinds = answer_kind(an)
        if 'num' in kinds:
            # 改題の候補は、数式の答えがすべて数値（文字式の小問が無い）の問題だけ。文字式を導いてから数値を入れる問題は
            # すでに文字式で答えさせているので、数値の小問は ≈ の自動採点で足りる（R0）
            if KEEP_NUMERIC.search(re.sub(r'\$[^$]*\$', ' ', st)):
                rewrite[pid] = 'R-'
            else:
                rewrite[pid] = 'R0' if 'sym' in kinds else 'R+'
    return byid, flags, rewrite


SCORE_COL = '判定スコアの差（分類器のみ。確率ではない。docs/SPINOZA_IMPORT_V013_AUDIT.md §2）'


def bin_rate(s):
    return next(r for lo, hi, _, r in BINS if lo <= s < hi)


def build(root=ROOT):
    byid, flags, rewrite = audit(root)
    rows, cnt, pri = [], Counter(), Counter()
    for pid in sorted(flags):
        p = byid[pid]
        fl = flags[pid]
        codes = sorted({c for c, _ in fl})
        for c in codes:
            cnt[c] += 1
        pr = min((PRIORITY[c] for c in codes if c in PRIORITY), default='')
        pri[pr] += 1
        auto = sum(1 for line in (p.get('grading') or {}).get('spec', '').split('\n') if line.strip() and not re.search(r'(記述|証明|図示)\s*$', line))
        rows.append([pid, p['field'], p.get('theme', ''), p.get('level'), pr, ' '.join(codes),
                     ' ／ '.join(f'{c} {CODES[c]}：{m}' for c, m in fl), rewrite.get(pid, ''), auto])
    head = ['問題ID', '分野', 'テーマ', '難易度', '優先度', '検査コード', '内容', '改題（R+ 候補・R0 不要・R- 数値のまま）', '自動採点の小問数']
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator='\r\n')
    w.writerow(head)
    w.writerows(sorted(rows, key=lambda r: (r[4] if r[4] != '' else 9, r[0])))
    summ = {'problems': len(rows), 'byCode': {c: cnt[c] for c in CODES}, 'byPriority': {str(k): v for k, v in sorted(pri.items(), key=lambda x: str(x[0]))},
            'rewrite': dict(sorted(Counter(rewrite.values()).items())), 'numericAnswer': len(rewrite),
            'noAutoGrading': sum(1 for r in rows if r[8] == 0), 'scoreBins': [{'range': [lo, hi], 'n': n, 'agreement': r} for lo, hi, n, r in BINS]}
    return {'import_v013_quality.csv': '\ufeff' + buf.getvalue(),
            'import_v013_quality_summary.json': json.dumps(summ, ensure_ascii=False, indent=1) + '\n'}, summ


def main():
    files, summ = build()
    if '--check' in sys.argv:
        old = [n for n, s in files.items() if not (OUT / n).exists() or (OUT / n).read_bytes().decode('utf-8') != s]
        if old:
            sys.exit(f'{"・".join(old)} が古い：python3 tools/audit_import.py')
        print('取り込みの品質監査は最新')
        return
    for n, s in files.items():
        (OUT / n).write_text(s, encoding='utf-8', newline='')
    print(json.dumps(summ, ensure_ascii=False))


if __name__ == '__main__':
    main()
