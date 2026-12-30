#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v0.19「誘導を外した版」第 4 弾 3 問（new/v019-unguided-4.json）を検算する。

問題ごとの検算は tests/v019_unguided_4/ にある（どれも答えの式を写さず，別の方法で出し直して入力用の答えと照合する）：
  CM-07-067：比エネルギーの二分法・制御体積の運動量の数値の釣り合い・1 次元浅水方程式の有限体積法の時間発展で
             跳水の位置・下流の水深・失われるエネルギーの割合を測る
  PP-02-145：π のアイソスピン行列のクロネッカー積で全アイソスピンを対角化し，2π・3π・ηπ の状態を
             交換について対称化して数え上げる（G パリティやクレブシュ＝ゴルダンの表を使わない）
  AS-02-331：元の座標でリーマンテンソルを計算し，測地線の方程式を RK4 で積分して遠方の角と固有時間を測る
このファイルは new/v019-unguided-4.json から 1 問ずつ取り出して一時ファイルにし，それぞれの検算に渡す。
AI（Claude）が書いた検算で，人の確認の代わりにはならない。content/ は読むだけで変えない。
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHECKS = {'CM-07-067': 'cm_07_067.py', 'PP-02-145': 'pp_02_145.py', 'AS-02-331': 'as_02_331.py'}
probs = json.loads((ROOT / 'new' / 'v019-unguided-4.json').read_text(encoding='utf-8'))
bad = []
if sorted(p['id'] for p in probs) != sorted(CHECKS):
    bad.append(f'問題の ID が想定と違う：{[p["id"] for p in probs]}')
with tempfile.TemporaryDirectory(prefix='spinoza-u4-') as tmp:
    for p in probs:
        f = Path(tmp) / f'{p["id"]}.json'
        f.write_text(json.dumps([p], ensure_ascii=False), encoding='utf-8')
        r = subprocess.run([sys.executable, str(ROOT / 'tests' / 'v019_unguided_4' / CHECKS[p['id']]), str(f)],
                           cwd=tmp, capture_output=True, text=True, env={**__import__('os').environ, 'SPINOZA_ROOT': str(ROOT)})
        lines = (r.stdout + r.stderr).strip().splitlines()
        fails = [x for x in lines if x.startswith('✗') or 'FAIL' in x or 'Traceback' in x]
        print(('✓ ' if r.returncode == 0 and not fails else '✗ ') + f'{p["id"]}：{lines[-1] if lines else "出力なし"}（確認 {sum(1 for x in lines if x.startswith("✓"))} 件）')
        if r.returncode != 0 or fails:
            bad.append(p['id'])
            print('\n'.join(fails[:10] or lines[-15:]))
print('✓ すべて通過' if not bad else f'✗ {len(bad)} 件：{bad}')
sys.exit(1 if bad else 0)
