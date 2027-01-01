#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v0.19 院試難関の少ない科目の新しい問題 3 問（new/v019-hard.json）を検算する。

問題ごとの検算は tests/v019_hard/ にある（どれも答えの式を写さず，別の方法で出し直して入力用の答えと照合する）：
  WV-03-191：弦を進行波の格子で表し，弓との固着・すべりの摩擦の規則で静止から 500 周期動かして，固着の割合・
             すべりの速さ・中点の振れ幅・振動のエネルギー・基本振動の割合を測る
  SR-04-090：ローレンツ力で軌道を RK4 で積分し，回らない局所の座標系を小さなブーストの積で運び，その系の磁場の
             まわりにスピンを回す（トーマス歳差や BMT の式を使わない）
  TD-01-157：非線形の第 1 法則を RK4 で積分して ε² の係数を外挿し，球と気体の非線形の運動から周期と減衰比を作り，
             3×3 の状態行列の固有値のニュートン法で γ・τ を逆に求める
このファイルは new/v019-hard.json から 1 問ずつ取り出して一時ファイルにし，それぞれの検算に渡す。
AI（Claude）が書いた検算で，人の確認の代わりにはならない。content/ は読むだけで変えない。
"""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHECKS = {'WV-03-191': 'wv_03_191.py', 'SR-04-090': 'sr_04_090.py', 'TD-01-157': 'td_01_157.py'}
probs = json.loads((ROOT / 'new' / 'v019-hard.json').read_text(encoding='utf-8'))
bad = []
if sorted(p['id'] for p in probs) != sorted(CHECKS):
    bad.append(f'問題の ID が想定と違う：{[p["id"] for p in probs]}')
with tempfile.TemporaryDirectory(prefix='spinoza-hard-') as tmp:
    for p in probs:
        f = Path(tmp) / f'{p["id"]}.json'
        f.write_text(json.dumps([p], ensure_ascii=False), encoding='utf-8')
        r = subprocess.run([sys.executable, str(ROOT / 'tests' / 'v019_hard' / CHECKS[p['id']]), str(f)],
                           cwd=tmp, capture_output=True, text=True, env={**os.environ, 'SPINOZA_ROOT': str(ROOT)})
        lines = (r.stdout + r.stderr).strip().splitlines()
        fails = [x for x in lines if x.startswith('✗') or 'Traceback' in x]
        print(('✓ ' if r.returncode == 0 and not fails else '✗ ') + f'{p["id"]}：{lines[-1] if lines else "出力なし"}（確認 {sum(1 for x in lines if x.startswith("✓"))} 件）')
        if r.returncode != 0 or fails:
            bad.append(p['id'])
            print('\n'.join(fails[:10] or lines[-15:]))
print('✓ すべて通過' if not bad else f'✗ {len(bad)} 件：{bad}')
sys.exit(1 if bad else 0)
