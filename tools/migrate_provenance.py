#!/usr/bin/env python3
"""出典・権利の移行（PHASE 1-1。docs/SPINOZA_DATA_MODEL.md §6）

    python3 tools/migrate_provenance.py          書き換える
    python3 tools/migrate_provenance.py --check  書き換えずに、何が変わるかだけ出す

1. private/sources.json（tid → 参考元の文字列）と new/*.json（tid → 問題 ID）から
   private/provenance.json（works：出典の一覧／problems：問題 ID → 出典・箇所）を作る。非公開・リポジトリに入れない。
2. content/problems/*.json の provenance に公開してよい要約（origin・rights）を入れる。
   - 参考元のある問題：origin=derived（類題・翻案）、rights=unverified（権利は未確認）
   - 参考元のない問題：origin=original（自作）、rights=own
   すでに origin・rights がある問題は変えない（人が確かめて書いた値を上書きしない）。
書名・問題番号は公開データに入れない。出典の許諾・商用の可否はすべて unknown から始め、人が確かめて書き換える。
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PRIVATE = ROOT / 'private'


def split_source(s):
    """参考元の文字列 → (書名など, 箇所)。書名は最初の閉じ括弧まで（無ければ章・番号の前まで）"""
    s = re.sub(r'\s+', ' ', str(s or '')).strip()
    m = re.match(r'^(.*?[）)])(?=\s|$|[第§〔0-9A-Z])', s)
    if not (m and len(m.group(1)) < 120):
        m = re.match(r'^(.*?)(?=\s+(?:第|§|Ch|Chapter|Problem|\d))', s)
    title = (m.group(1) if m else s).strip()
    return title, s[len(title):].strip(' 　,，—-')


def work_id(title):
    return 'w-' + hashlib.sha1(title.encode('utf-8')).hexdigest()[:8]


def build_private(sources, tid2id, old=None):
    old = old or {'works': {}, 'problems': {}}
    works, problems, missing = dict(old.get('works', {})), dict(old.get('problems', {})), []
    for tid, v in sorted(sources.items()):
        pid = tid2id.get(tid)
        if not pid:
            missing.append(tid)
            continue
        title, loc = split_source(v.get('source'))
        if not title:
            continue
        wid = work_id(title)
        works.setdefault(wid, {'title': title, 'type': 'book', 'license': 'unknown', 'permission': None,
                               'commercialUse': 'unknown', 'note': ''})
        rec = problems.get(pid) or {}
        # 人が書いた項目（rights・changes・reviewedBy など）は残し、出典と箇所だけ揃える
        problems[pid] = {'work': wid, 'locator': loc, 'origTid': tid, 'changes': rec.get('changes', []),
                         'similarity': rec.get('similarity'), 'reviewedBy': rec.get('reviewedBy'),
                         'reviewedAt': rec.get('reviewedAt'), 'rights': rec.get('rights', 'unverified'),
                         'method': v.get('method', ''), 'memo': v.get('memo', ''), 'date': v.get('date')}
    return {'schema': 'spinoza.provenance/1', 'works': works, 'problems': problems}, missing


def main():
    check = '--check' in sys.argv
    sources = json.loads((PRIVATE / 'sources.json').read_text(encoding='utf-8'))
    tid2id = {}
    for f in sorted((ROOT / 'new').glob('*.json')):
        for it in json.loads(f.read_text(encoding='utf-8')):
            if it.get('tid') and it.get('id'):
                tid2id[it['tid']] = it['id']
    pp = PRIVATE / 'provenance.json'
    old = json.loads(pp.read_text(encoding='utf-8')) if pp.exists() else None
    priv, missing = build_private(sources, tid2id, old)
    if missing:
        sys.exit(f'new/*.json に無い tid が {len(missing)}件あります（例 {", ".join(missing[:5])}）。移行を止めました')
    derived = set(priv['problems'])

    changed, counts = 0, {}
    files = {}
    for f in sorted((ROOT / 'content' / 'problems').glob('*.json')):
        if f.name == 'builtin.json':
            continue
        items = json.loads(f.read_text(encoding='utf-8'))
        dirty = False
        for p in items:
            pv = p.setdefault('provenance', {})
            want = ('derived', 'unverified') if p['id'] in derived else ('original', 'own')
            if 'origin' not in pv:
                pv['origin'] = want[0]
                dirty = True
            if 'rights' not in pv:
                pv['rights'] = want[1]
                dirty = True
            counts[(pv['origin'], pv['rights'])] = counts.get((pv['origin'], pv['rights']), 0) + 1
        if dirty:
            changed += 1
            files[f] = items
    print(f"出典 {len(priv['works'])}件、出典のある問題 {len(priv['problems'])}問 → private/provenance.json")
    for (o, r), n in sorted(counts.items(), key=lambda x: -x[1]):
        print(f'  origin={o} rights={r}: {n}問')
    print(f'書き換える content/problems のファイル：{len(files)}')
    if check:
        return
    pp.write_text(json.dumps(priv, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    for f, items in files.items():
        f.write_text(json.dumps(items, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print('書き換えました。次に python3 tools/make_xlsx.py（管理表に「出自」「権利」の列を入れる）と python3 tools/build_app_data.py')


if __name__ == '__main__':
    main()
