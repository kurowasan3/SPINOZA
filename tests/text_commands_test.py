"""問題文・答え・解説の「数式の外」に，文章の変換（tools/latex_html.py）が知らない命令が無いこと。
知らない命令は名前だけが表示される（例：\\AA が「AA」と出て，Å にならない）。v0.18.2〜
対象は build_app_data.entry_and_body が変換する文章（問題文・答え・解説・アイデア）。構造化解説（content/explanations）は別の経路で，ここでは見ない。
  python3 tests/text_commands_test.py"""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import build_app_data as B  # noqa: E402
import latex_html as LH  # noqa: E402

errs = []
# 変換の単体：\AA・\textdegree は記号に，知らない命令（\zzz）は記録される（記録が壊れると全体の検査が空振りするので確かめる）
u = set()
html = LH.text_inline('$a_0=0.529$ \\AA，\\textdegree', {'id': 'T', 'unknown': u, 'pos': 0})
if 'Å' not in html or '°' not in html or u:
    errs.append(f'\\AA・\\textdegree の変換：{html!r} 未対応 {sorted(u)}')
u = set()
LH.text_inline('ここに \\zzz がある', {'id': 'T', 'unknown': u, 'pos': 0})
if u != {'zzz'}:
    errs.append(f'知らない命令が記録されない（{sorted(u)}）：この検査が空振りする')
# 正規のデータ全体
_, _, problems, _ = B.load_content(ROOT / 'content')
for p in problems:
    u = set()
    B.entry_and_body(p, u)
    if u:
        errs.append(f'{p["id"]}：数式の外に未対応の命令 {", ".join(sorted(u))}（表示は名前だけになる）')
for e in errs:
    print('✗', e)
print(f'{len(problems)} 問：数式の外の命令はすべて変換できる' if not errs else f'{len(errs)} 件')
sys.exit(1 if errs else 0)
