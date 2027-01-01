#!/usr/bin/env python3
"""new/*.json の問題（"id" を明示したもの）を，管理表を経ずに正規データ content/problems/ に足す（v0.18〜）。

    python3 tools/add_new_problems.py new/v018-derivations.json [--sympy-checked]
    python3 tools/build_app_data.py        # そのあとアプリ用データを作り直す

背景：問題管理表（xlsx）は非公開でリポジトリに無い。管理表のない環境でも，ID を固定した新しい問題を足せるようにする。
- 足すだけ。既存の問題を書き換えない・消さない。同じ ID が content/ にあれば止める（再実行は同じ中身なら何もしない）。
- 行の変換は xlsx_to_content.to_problem と同じ（管理表から取り込み直しても同じ形になる）。
- "technique_main"・"technique_support" があれば解法カードとの結びつきを明示する（タグからの自動の結びつきの代わり）。
- 出自 original・権利 own（自作）。検証の印は二重解答・人の確認とも「未」。--sympy-checked で「SymPy 等」だけ「済」。
- 管理表に反映するには，管理表のある環境で python3 tools/make_xlsx.py（new/*.json の id で同じ ID を保つ）。
"""
import json
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from xlsx_to_content import Taxonomy, to_problem  # noqa: E402

ROOT = HERE.parent


def to_content(it, tax, sympy_ok=False):
    """new/*.json の 1 問を content/problems の形に直す。戻り値 (分野の key, 問題)。合わなければ ValueError"""
    pid = it.get('id')
    if not pid:
        raise ValueError(f'"id" の無い問題があります（{it.get("tid")}）。ID を明示してください')
    key = tax.key(it['subject'], it['field'])
    if not key:
        raise ValueError(f'{pid}: 分野「{it["subject"]}／{it["field"]}」が taxonomy にありません')
    prefix = next(f['idPrefix'] for f in tax.data['fields'] if f['key'] == key)
    if not pid.startswith(prefix + '-'):
        raise ValueError(f'{pid}: 分野 {key} の ID は {prefix}-… で始まるはずです')
    rec = {'id': pid, 'tags': it.get('tags'), 'level': it['level'], 'minutes': it.get('minutes'),
           'theme': it.get('theme'), 'q': it['q'], 'answer': it['answer'], 'solution': it['solution'],
           'idea': it.get('idea'), 'input': it.get('input'), 'date': it.get('created') or date.today().isoformat(),
           'v1': None, 'v2': '済' if sympy_ok else None, 'v3': None, 'verified': None,
           '_rights': {'origin': 'original', 'rights': 'own'}}
    if 'technique_main' in it:   # 主な解法を明示（管理表の「主な解法」「補助の解法」列と同じ）
        rec['_tech'] = {'technique_main': it['technique_main'], 'technique_support': it.get('technique_support', [])}
    return key, to_problem(rec, key, [])


def same_problem(old, new):
    """作った日を除いて同じ中身か（再実行で何もしないための判定）"""
    a, b = dict(old), dict(new)
    a['provenance'] = {k: v for k, v in (a.get('provenance') or {}).items() if k != 'created'}
    b['provenance'] = {k: v for k, v in (b.get('provenance') or {}).items() if k != 'created'}
    return a == b


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        sys.exit(__doc__)
    sympy_ok = '--sympy-checked' in sys.argv
    content = ROOT / 'content'
    tax = Taxonomy(content / 'taxonomy.json')
    existing = {}
    for f in (content / 'problems').glob('*.json'):
        for p in json.loads(f.read_text(encoding='utf-8')):
            existing[p['id']] = p
    added, same = {}, 0
    for path in args:
        for it in json.loads(Path(path).read_text(encoding='utf-8')):
            try:
                key, p = to_content(it, tax, sympy_ok)
            except ValueError as e:
                sys.exit(f'{path}: {e}')
            pid = p['id']
            if pid in existing:
                if same_problem(existing[pid], p):
                    same += 1
                    continue
                sys.exit(f'{pid} は content/ にすでにあり，中身が違います。既存の問題は書き換えません')
            added.setdefault(key, []).append(p)
    for key, items in added.items():
        f = content / 'problems' / f'{key}.json'
        cur = json.loads(f.read_text(encoding='utf-8')) if f.exists() else []
        cur.extend(items)
        f.write_text(json.dumps(cur, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    n = sum(len(v) for v in added.values())
    print(f'足した問題 {n}（{", ".join(p["id"] for v in added.values() for p in v)}）・同じ中身で既にある {same}')


if __name__ == '__main__':
    main()
