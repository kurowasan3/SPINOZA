#!/usr/bin/env python3
"""導出問題の体系（content/derivations.json）の整合：ID の重複・段の名前・結んだ問題が実在して公開中・必須の項目。"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STAGES = ('derive', 'apply', 'extend', 'limits')
REQ = ('id', 'name', 'subject', 'result', 'start', 'laws', 'assumptions', 'validity', 'breakdown', 'stages')
errs = []
probs = {p['id']: p for f in (ROOT / 'content' / 'problems').glob('*.json') for p in json.loads(f.read_text(encoding='utf-8'))}
# 人の確認待ちの新しい問題：new/*.json（取り込みの元）にあって，正規のデータにまだ無い ID。
# v0.18 で AI が作った導出問題は，人の確認の前は正規のデータに入れない（new/v018-derivations.json に置く）
staged = {}
for f in (ROOT / 'new').glob('*.json'):
    d = json.loads(f.read_text(encoding='utf-8'))
    for x in (d if isinstance(d, list) else d.get('problems', [])):
        if isinstance(x, dict) and x.get('id') and x['id'] not in probs:
            staged[x['id']] = x
cat = json.loads((ROOT / 'content' / 'derivations.json').read_text(encoding='utf-8'))
if cat.get('schema') != 'spinoza.derivations/1':
    errs.append('schema が spinoza.derivations/1 でない')
if (cat.get('review') or {}).get('human') is not None and cat['review'].get('status') != 'human-checked':
    errs.append('人の確認の記録と状態が合わない')
seen = set()
for it in cat['items']:
    for k in REQ:
        if not it.get(k):
            errs.append(f'{it.get("id")}: {k} が空')
    if it['id'] in seen:
        errs.append(f'{it["id"]} が重複')
    seen.add(it['id'])
    if set(it['stages']) - set(STAGES):
        errs.append(f'{it["id"]}: 段の名前 {set(it["stages"]) - set(STAGES)}')
    if not it['stages'].get('derive'):
        errs.append(f'{it["id"]}: 導く問題（derive）が無い')
    for st, ids in it['stages'].items():
        for pid in ids:
            p = probs.get(pid)
            if not p and pid in staged:
                continue   # 確認待ち：アプリには出ない（build_app_data が落とす）
            if not p:
                errs.append(f'{it["id"]}.{st}: {pid} が無い')
            elif (p.get('quality') or {}).get('status') == 'hidden':
                errs.append(f'{it["id"]}.{st}: {pid} は非表示')
# 新しい導出問題には「導出問題」のタグがある
for it in cat['items']:
    for pid in it['stages']['derive']:
        p = probs.get(pid) or staged.get(pid) or {}
        if (p.get('provenance') or {}).get('created', '') >= '2026-12-25' and '導出問題' not in p.get('tags', []):
            errs.append(f'{pid}: 導出問題のタグが無い')
col = json.loads((ROOT / 'content' / 'collections' / 'col-derivation.json').read_text(encoding='utf-8'))
for x in col['items']:
    if x['id'] not in probs:
        errs.append(f'問題セット：{x["id"]} が無い')
# アプリ用 data/derivations.json（tools/build_app_data.py が書く）が content と合っている
dpath = ROOT / 'data' / 'derivations.json'
if not dpath.exists():
    errs.append('data/derivations.json が無い → python3 tools/build_app_data.py')
else:
    dd = json.loads(dpath.read_text(encoding='utf-8'))
    idx = json.loads((ROOT / 'data' / 'index.json').read_text(encoding='utf-8'))
    if dd.get('dataVersion') != idx.get('dataVersion'):
        errs.append('data/derivations.json の dataVersion が data/index.json と違う')
    if dd.get('status') != (cat.get('review') or {}).get('status'):
        errs.append('data/derivations.json の確認の状態が content と違う')
    src = {it['id']: it for it in cat['items']}
    for it in dd['items']:
        c = src.get(it['id'])
        if not c:
            errs.append(f'data/derivations.json：{it["id"]} は content に無い')
            continue
        for st, ids in it['stages'].items():
            if not set(ids) <= set(c['stages'].get(st, [])):
                errs.append(f'data/derivations.json：{it["id"]}.{st} に content に無い問題')
    # アプリに出るのは，導く問題が公開中（content にある）項目だけ。確認待ち（new/）の問題しか無い項目は出さない
    visible = {it['id'] for it in cat['items'] if any(x in probs for x in it['stages'].get('derive', []))}
    if {it['id'] for it in dd['items']} != visible:
        errs.append(f'data/derivations.json の項目が，導く問題が公開中の項目（{len(visible)}）と違う')
for e in errs:
    print('✗', e)
print(f'導出の項目 {len(cat["items"])}・問題セット {len(col["items"])} 問' + ('' if errs else '：整合'))
sys.exit(1 if errs else 0)
