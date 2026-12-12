#!/usr/bin/env python3
"""人による確認の CSV（確認ワークベンチ review/ が書き出す）を取り込む（docs/SPINOZA_REVIEW_WORKFLOW.md）

    python3 tools/import_reviews.py FILE.csv [--dry-run]

CSV の種類は 1 行目の列名で判断する（ワークベンチの書き出しのまま渡す）：
  カード     kind=card       card_id, aspect, result(ok|ng|hold), reviewer, date, note, digest
  関連付け   kind=link       problem_id, technique_id, decision(appropriate|inappropriate|secondary|hold), reviewer, date, note, digest, source(link|suggestion)
どちらも 1 つのファイルに混ぜてよい（列 kind で区別）。

取り込むときに確かめること（合わない行は取り込まず、理由を出す。1 行でも誤りがあれば何も書かない）：
  - reviewer が人の名前（空・AI の名前は拒否）。日付は YYYY-MM-DD
  - カード・観点・問題・解法が存在する
  - digest が今の内容の指紋と一致（確認したあとにカードや問題が変わっていたら、その確認は古いので取り込まない）
  - 判定・結果の値
取り込んだ結果：カードは content/techniques.json の review.aspects（status は記録から計算し直す）、
関連付けは content/link_reviews.json に追記（同じ組は後の判定が有効。前の判定も履歴として残る）。
"""
import csv
import hashlib
import io
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import techreview as TR  # noqa: E402

LINK_DECISIONS = ('appropriate', 'inappropriate', 'secondary', 'hold')
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def load_problems(root):
    out = {}
    for f in sorted((root / 'content' / 'problems').glob('*.json')):
        for p in json.loads(f.read_text(encoding='utf-8')):
            out[p['id']] = p
    return out


def link_digest(problem, technique_id):
    """関連付けの指紋：問題文・タグ・解法 ID。問題が変わると変わる（取り込み時に照合）"""
    s = (problem.get('statement') or {}).get('tex', '') + '|' + ','.join(problem.get('tags', [])) + '|' + technique_id
    return hashlib.sha1(s.encode('utf-8')).hexdigest()[:12]


def read_rows(text):
    text = text.lstrip('﻿')
    return list(csv.DictReader(io.StringIO(text)))


def check_and_apply(rows, root=ROOT, write=True):
    """戻り値：(取り込んだ件数 {card, link}, 誤りの一覧)。誤りがあれば何も書かない"""
    tp = root / 'content' / 'techniques.json'
    tdoc = json.loads(tp.read_text(encoding='utf-8'))
    cards = {t['id']: t for t in tdoc['techniques']}
    probs = load_problems(root)
    lp = root / 'content' / 'link_reviews.json'
    ldoc = json.loads(lp.read_text(encoding='utf-8')) if lp.exists() else {'schema': 'spinoza.linkReviews/1', 'reviews': []}
    errs, card_ops, link_ops = [], [], []
    for n, r in enumerate(rows, start=2):
        kind = (r.get('kind') or ('card' if r.get('card_id') else 'link')).strip()
        who, at, note = (r.get('reviewer') or '').strip(), (r.get('date') or '').strip(), (r.get('note') or '').strip()
        where = f'{n} 行目'
        if TR.is_ai(who):
            errs.append(f'{where}：確認者「{who}」は人の名前でない（空・AI の名前は取り込まない）')
            continue
        if not DATE.match(at):
            errs.append(f'{where}：日付「{at}」は YYYY-MM-DD')
            continue
        if kind == 'card':
            cid, asp, res = r.get('card_id', '').strip(), r.get('aspect', '').strip(), r.get('result', '').strip()
            t = cards.get(cid)
            if not t:
                errs.append(f'{where}：解法カード {cid} が無い')
            elif asp not in TR.ASPECTS:
                errs.append(f'{where}：観点「{asp}」は {"・".join(TR.ASPECTS)} のどれか')
            elif res not in TR.RESULTS:
                errs.append(f'{where}：結果「{res}」は ok・ng・hold のどれか')
            else:
                TR.migrate_legacy(t)
                if (r.get('digest') or '').strip() != TR.aspect_digest(t, asp):
                    errs.append(f'{where}：{cid} の「{TR.ASPECTS[asp][0]}」は、確認したあとに内容が変わっている（指紋が違う）。今の内容で確認し直す')
                else:
                    card_ops.append((t, asp, who, at, res, note))
        elif kind == 'link':
            pid, tid, dec = r.get('problem_id', '').strip(), r.get('technique_id', '').strip(), r.get('decision', '').strip()
            src = (r.get('source') or 'link').strip()
            if pid not in probs or tid not in cards:
                errs.append(f'{where}：問題 {pid} か解法カード {tid} が無い')
            elif dec not in LINK_DECISIONS:
                errs.append(f'{where}：判定「{dec}」は {"・".join(LINK_DECISIONS)} のどれか')
            elif src not in ('link', 'suggestion'):
                errs.append(f'{where}：source「{src}」は link・suggestion のどれか')
            elif (r.get('digest') or '').strip() != link_digest(probs[pid], tid):
                errs.append(f'{where}：問題 {pid} が、確認したあとに変わっている（指紋が違う）。今の問題で確認し直す')
            else:
                link_ops.append({'problem': pid, 'technique': tid, 'decision': dec, 'kind': src, 'by': who, 'at': at, **({'note': note} if note else {})})
        else:
            errs.append(f'{where}：kind「{kind}」は card・link のどれか')
    if errs or not write:
        return {'card': len(card_ops), 'link': len(link_ops)}, errs
    for t, asp, who, at, res, note in card_ops:
        TR.record(t, [asp], who, at, res, note)
    for t in tdoc['techniques']:
        TR.migrate_legacy(t)
        TR.sync(t)
    tp.write_text(json.dumps(tdoc, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    if link_ops:
        ldoc['reviews'] += link_ops
        lp.write_text(json.dumps(ldoc, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return {'card': len(card_ops), 'link': len(link_ops)}, []


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        sys.exit(__doc__)
    rows = read_rows(Path(args[0]).read_text(encoding='utf-8'))
    n, errs = check_and_apply(rows, ROOT, write='--dry-run' not in sys.argv)
    for e in errs:
        print('✗', e)
    if errs:
        sys.exit(f'誤りが {len(errs)} 件あるので、何も書きませんでした')
    print(f'カードの確認 {n["card"]} 件・関連付けの判定 {n["link"]} 件を' + ('確かめました（書いていない）' if '--dry-run' in sys.argv else '取り込みました。次に python3 tools/build_app_data.py'))


if __name__ == '__main__':
    main()
