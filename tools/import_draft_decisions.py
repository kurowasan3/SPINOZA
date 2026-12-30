#!/usr/bin/env python3
"""下書きと新しい問題の確認画面（review/drafts.html）が書き出した人の判断の CSV を content/ に取り込む（v0.19.15〜）

    python3 tools/import_draft_decisions.py FILE.csv [--dry-run]
    python3 tools/build_app_data.py && python3 tools/make_draft_review_data.py   # 取り込んだら，アプリ用データと確認画面のデータを作り直す

CSV の列（確認画面の書き出しのまま）：kind（draft|newproblem）, problem_id, group, digest,
decision（adopt|fix|reject|hold）, reviewer, date, note（docs/SPINOZA_REVIEW_WORKFLOW.md §8）。

content/ に書くのは decision が adopt（採用）の行だけ：
  - kind draft（解説の下書き V019-EXPL-*）：content/ の問題の主な解説（solutions の main）を下書きの解説に置き換え，
    テーマの案（themeProposal）があればテーマも置き換える。問題文・答え・着想・検証の印（quality）は変えない。
    テーマを置き換えるときは単元・テーマ（unit・topic）も管理表からの取り込みと同じ規則で作り直す。
    下書きに答え・問題文の問題（answerIssue）があるものは，答えや問題文を人が直す必要があるので書かず「手で行うこと」に出す。
    content/ の問題に人の確認の印（checks.human・verified）がすでに付いているものも書かず「手で行うこと」に出す
    （その印は今の解説も含めた確認なので，AI の下書きに置き換えると誤りになる。二重解答・SymPy 等は答えの検算なので変わらない）。
  - kind draft の V019-ERRATA*（誤りの直し方）：置き換えの組 [{replaces, text}] だけで書かれ，replaces が今の解説・問題文に
    ちょうど 1 回あるものは機械で置き換える（v0.19.21〜。V019-ERRATA-2・-3）。置き換える箇所を言葉で示した直し方（V019-ERRATA）・
    答えの直し・作り直しの提案・元の文が変わっていて当たらないもの・人の確認の印のある問題・答えの検算の印（二重解答・SymPy 等）が
    ある問題の問題文の直し（印は元の問題文に対するもの）は「手で行うこと」に出す。答えは変えない。
  - kind newproblem（new/*.json の AI 作成の問題）：tools/add_new_problems.py と同じ変換で content/problems/ に足す
    （検証の印は二重解答・SymPy 等・人の確認とも「未」のまま。既存の問題は書き換えない）。
fix（直してから採用）・reject（採用しない）・hold（保留）は何も書かず，数と「手で行うこと」を出す。

人の確認の印について：採用は「この解説・この問題を使ってよい」という人の判断で，問題の答えを人が検算したことではない。
そこで quality.checks.human（問題の人の確認）は変えず，判断の記録を content/draft_decisions_log.jsonl に 1 行ずつ足す
（誰が・いつ・どの指紋の中身を採ったか。消さない）。

取り込む前に確かめること（1 行でも誤りがあれば何も書かない。理由を出す）：
  - 列名・kind・decision の値・日付（YYYY-MM-DD）
  - reviewer が人の名前（空・AI の名前は拒否。tools/techreview.py と同じ規則）
  - 項目（kind・group・problem_id）が今の drafts/・new/ にある
  - digest が今の中身の指紋と一致（判断したあとに下書き・問題が変わっていたら，その判断は古い）
  - 同じ項目の行が複数あれば日付の新しい方（同じ日付なら後の行）を使う
再実行しても同じ：記録（draft_decisions_log.jsonl）に同じ項目・同じ指紋の採用があれば何もしない。取り込んだあとで人が
content/ を直していても，古い CSV を読み直して上書きしない。記録が無く content/ がすでに同じ中身なら，記録だけ足す。
書くときはファイルごとに一時ファイルに書いて置き換える（途中で止まっても半端なファイルを残さない）。
"""
import csv
import io
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import techreview as TR  # noqa: E402
from add_new_problems import same_problem, to_content  # noqa: E402
from make_draft_review_data import NEW_FILES, digest, draft_files  # noqa: E402
from xlsx_to_content import Taxonomy, split_theme  # noqa: E402

COLUMNS = ['kind', 'problem_id', 'group', 'digest', 'decision', 'reviewer', 'date', 'note']
DECISIONS = ('adopt', 'fix', 'reject', 'hold')
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
NEW_KEYS = ('q', 'answer', 'solution', 'input', 'level', 'idea', 'theme', 'tags', 'minutes', 'field', 'subject')
LOG = 'draft_decisions_log.jsonl'


def read_rows(text):
    text = text.lstrip('\ufeff')
    reader = csv.DictReader(io.StringIO(text))
    return reader.fieldnames or [], list(reader)


def load_content(root):
    """id → (ファイル, 問題)。ファイルごとの一覧も返す（書き戻し用）"""
    files, where = {}, {}
    for f in sorted((root / 'content' / 'problems').glob('*.json')):
        files[f] = json.loads(f.read_text(encoding='utf-8'))
        for p in files[f]:
            where[p['id']] = f
    return files, where


def load_items(root):
    """(kind, group, id) → 項目。指紋は make_draft_review_data.py と同じ作り方"""
    items = {}
    for f in draft_files(root):
        doc = json.loads(f.read_text(encoding='utf-8'))
        g = doc.get('group') or f.stem
        errata = 'fix' in (doc['items'][0] if doc['items'] else {})
        for it in doc['items']:
            if errata:
                d = digest(it.get('fix') or {})
            else:
                d = digest({'solution': it.get('solution'), 'answerIssue': it.get('answerIssue'),
                            'themeProposal': it.get('themeProposal')})
            items[('draft', g, it['id'])] = {'errata': errata, 'digest': d, 'raw': it}
    for stem in NEW_FILES:
        f = root / 'new' / f'{stem}.json'
        if not f.exists():
            continue
        for p in json.loads(f.read_text(encoding='utf-8')):
            items[('newproblem', stem, p['id'])] = {'digest': digest({k: p.get(k) for k in NEW_KEYS}), 'raw': p}
    return items


def load_log(root):
    """記録にある採用の (kind, pid, digest) の集合"""
    f = root / 'content' / LOG
    if not f.exists():
        return set()
    out = set()
    for line in f.read_text(encoding='utf-8').splitlines():
        if line.strip():
            x = json.loads(line)
            if x.get('decision') == 'adopt':
                out.add((x.get('kind'), x.get('pid'), x.get('digest')))
    return out


def set_theme(p, theme):
    """テーマと，そこから作る単元・テーマ（xlsx_to_content.to_problem と同じ規則）"""
    p['theme'] = theme
    unit, topic = split_theme(theme)
    for k, v in (('unit', unit), ('topic', topic)):
        if v:
            p[k] = v
        else:
            p.pop(k, None)


def has_marks(p):
    """人の確認・verified が付いているか。二重解答・SymPy 等の印は答えの検算なので，解説を置き換えても変わらない"""
    q = p.get('quality') or {}
    return bool(q.get('verified')) or bool((q.get('checks') or {}).get('human'))


def write_atomic(f, text):
    tmp = f.with_name(f.name + '.tmp')
    tmp.write_text(text, encoding='utf-8')
    os.replace(tmp, f)


def errata_applied(p, fix):
    """誤りの直し方を機械で当てた後の問題（コピー）。当てられなければ (None, 理由)。
    当てるのは置き換えの組 [{replaces, text}] だけで書かれた直し方：解説（solution）と問題文（statement）。
    replaces が今の文にちょうど 1 か所（重なりも数える）あるときだけ置き換える（言葉で箇所を示した直し方・答えの直し・
    作り直しの提案は人が行う）。すでに直してある（replaces が無く text がちょうど 1 か所ある）組はそのまま（再実行で同じ）。
    replaces・text が空でない文字列で，text が replaces を含まない組だけを扱う（含むと「直してあるか」を決められない）"""
    if fix.get('proposal_only'):
        return None, '作り直しの提案だけな'
    other = [k for k in fix if k not in ('solution', 'statement', 'proposal_only')]
    if other:
        return None, f'置き換えの組でない直し（{"・".join(other)}）がある'
    after = json.loads(json.dumps(p, ensure_ascii=False))
    st = after.get('statement')
    targets = {'solution': main_solution(after), 'statement': st if isinstance(st, dict) else None}
    names = {'solution': '主な解説', 'statement': '問題文'}
    reps = []
    for k in ('solution', 'statement'):
        v = fix.get(k)
        if v is None:
            continue
        if not isinstance(v, list) or not all(isinstance(x, dict) and isinstance(x.get('replaces'), str) and x['replaces']
                                               and isinstance(x.get('text'), str) and x['text'] for x in v):
            return None, f'{names[k]}の直しが置き換えの組（空でない replaces・text）の形でない'
        if any(x['replaces'] in x['text'] for x in v):
            return None, f'{names[k]}の直しに，直した文が元の文を含む組がある（直してあるかを機械で決められない）'
        t = targets[k]
        if t is None or not isinstance(t.get('tex'), str):
            return None, ('主な解説がちょうど 1 つでない' if k == 'solution' else '問題文が無い')
        reps += [(k, x) for x in v]
    if not reps:
        return None, '置き換えが無い'

    def once(t, s):
        i = t.find(s)
        return i >= 0 and t.find(s, i + 1) < 0   # 重なりも数えて 1 か所だけ

    for k, x in reps:
        t = targets[k]['tex']
        if x['replaces'] not in t and once(t, x['text']):
            continue   # すでに直してある
        if not once(t, x['replaces']):
            return None, '置き換える箇所が今の文にちょうど 1 回でない（言葉で箇所を示した直し方か，元の文が変わった）'
        targets[k]['tex'] = t.replace(x['replaces'], x['text'])
    return after, ''


def answer_checked(p):
    """二重解答・SymPy 等の印（答えをその問題文で検算した印）があるか"""
    c = (p.get('quality') or {}).get('checks') or {}
    return bool(c.get('dual') or c.get('sympy'))


def main_solution(p):
    """主な解説（solutions の kind main・id main）。ちょうど 1 つでなければ None"""
    sols = [s for s in p.get('solutions') or [] if s.get('kind') == 'main' or s.get('id') == 'main']
    return sols[0] if len(sols) == 1 else None


def pick_rows(header, rows):
    """形を確かめ，項目ごとに新しい行を 1 つ選ぶ。戻り値 (選んだ行の一覧, 誤り)"""
    errs = []
    miss = [c for c in COLUMNS if c not in header]
    if miss:
        return [], [f'列が足りない：{", ".join(miss)}（確認画面の CSV の書き出しをそのまま渡す）']
    chosen = {}
    for i, r in enumerate(rows, start=2):
        r = {k: (r.get(k) or '').strip() for k in COLUMNS}
        where = f'{i} 行目（{r["problem_id"] or "ID なし"}）'
        if r['kind'] not in ('draft', 'newproblem'):
            errs.append(f'{where}：kind「{r["kind"]}」は draft か newproblem')
            continue
        if r['decision'] not in DECISIONS:
            errs.append(f'{where}：decision「{r["decision"]}」は {"・".join(DECISIONS)} のどれか')
            continue
        if TR.is_ai(r['reviewer']):
            errs.append(f'{where}：reviewer「{r["reviewer"]}」は人の名前ではない（空・AI の名前は取り込まない）')
            continue
        if not DATE.match(r['date']):
            errs.append(f'{where}：date「{r["date"]}」は YYYY-MM-DD')
            continue
        key = (r['kind'], r['group'], r['problem_id'])
        if key not in chosen or r['date'] >= chosen[key][1]['date']:
            chosen[key] = (i, r)
    return list(chosen.values()), errs


def log_entry(r, now, action):
    return {'at': now or datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'kind': r['kind'],
            'pid': r['problem_id'], 'group': r['group'], 'digest': r['digest'], 'decision': 'adopt',
            'by': r['reviewer'], 'date': r['date'], **({'note': r['note']} if r['note'] else {}), 'action': action}


def check_and_apply(header, rows, root=ROOT, write=True, now=None):
    """戻り値：(数え {applied, same, manual, notApplied}, 手で行うことの一覧, 誤りの一覧)。誤りがあれば何も書かない"""
    picked, errs = pick_rows(header, rows)
    items = load_items(root)
    files, where = load_content(root)
    tax = Taxonomy(root / 'content' / 'taxonomy.json')
    logged = load_log(root)
    count = {'applied': 0, 'same': 0, 'manual': 0, 'notApplied': 0}
    manual, logs, changed, added = [], [], set(), {}
    for i, r in picked:
        key = (r['kind'], r['group'], r['problem_id'])
        pid = r['problem_id']
        tag = f'{i} 行目（{pid}・{r["group"]}）'
        it = items.get(key)
        if it is None:
            errs.append(f'{tag}：drafts/・new/ にこの項目が無い（kind・group・problem_id を確かめる）')
            continue
        if it['digest'] != r['digest']:
            errs.append(f'{tag}：指紋 {r["digest"]} が今の中身 {it["digest"]} と合わない（判断のあとで中身が変わった。確認画面で判断し直す）')
            continue
        if r['decision'] != 'adopt':
            count['notApplied'] += 1
            if r['decision'] == 'fix':
                manual.append(f'{pid}（{r["group"]}）：直してから採用（{r["reviewer"]}）。メモ：{r["note"] or "なし"}')
            continue
        raw = it['raw']
        if (r['kind'], pid, r['digest']) in logged:   # 取り込み済み（そのあと人が直していても上書きしない）
            count['same'] += 1
            continue
        if r['kind'] == 'newproblem':
            try:
                fkey, p = to_content(raw, tax)
            except ValueError as e:
                errs.append(f'{tag}：{e}')
                continue
            if pid in where:
                if same_problem(next(x for x in files[where[pid]] if x['id'] == pid), p):
                    count['same'] += 1
                    logs.append(log_entry(r, now, 'record-only'))
                    continue
                errs.append(f'{tag}：{pid} は content/ にすでにあり，中身が違う（既存の問題は書き換えない）')
                continue
            added.setdefault(fkey, []).append(p)
        elif it['errata']:
            if pid not in where:
                errs.append(f'{tag}：content/ に {pid} が無い')
                continue
            p = next(x for x in files[where[pid]] if x['id'] == pid)
            after, why = errata_applied(p, raw.get('fix') or {})
            if after is None:
                count['manual'] += 1
                manual.append(f'{pid}（{r["group"]}）：{why}ので，人が content/ を直す（採用：{r["reviewer"]}）')
                continue
            if after == p:
                count['same'] += 1
                logs.append(log_entry(r, now, 'record-only'))
                continue
            if has_marks(p) or ('statement' in (raw.get('fix') or {}) and answer_checked(p)):
                count['manual'] += 1
                manual.append(f'{pid}（{r["group"]}）：content/ の問題に検証の印（人の確認，または問題文を直すときは答えの検算）があるので，'
                              f'直すなら人が印を見直して行う（採用：{r["reviewer"]}）')
                continue
            p.clear()
            p.update(after)
            changed.add(where[pid])
            count['applied'] += 1
            logs.append(log_entry(r, now, 'apply-errata'))
            continue
        else:
            if raw.get('answerIssue'):
                count['manual'] += 1
                manual.append(f'{pid}（{r["group"]}）：答え・問題文の問題があるので，答え・問題文を人が直してから解説を入れる（採用：{r["reviewer"]}）')
                continue
            if pid not in where:
                errs.append(f'{tag}：content/ に {pid} が無い')
                continue
            p = next(x for x in files[where[pid]] if x['id'] == pid)
            sol = main_solution(p)
            if sol is None:
                errs.append(f'{tag}：{pid} の主な解説（solutions の main）がちょうど 1 つでない')
                continue
            theme = raw.get('themeProposal')
            if not raw.get('solution'):
                errs.append(f'{tag}：下書きに解説が無い')
                continue
            after = json.loads(json.dumps(p, ensure_ascii=False))
            main_solution(after)['tex'] = raw['solution']
            if theme:
                set_theme(after, theme)
            if after == p:
                count['same'] += 1
                logs.append(log_entry(r, now, 'record-only'))
                continue
            if has_marks(p):
                count['manual'] += 1
                manual.append(f'{pid}（{r["group"]}）：content/ の問題に検証の印があるので，解説を置き換えるなら人が印を見直して行う（採用：{r["reviewer"]}）')
                continue
            p.clear()
            p.update(after)
            changed.add(where[pid])
        count['applied'] += 1
        logs.append(log_entry(r, now, 'add-problem' if r['kind'] == 'newproblem' else 'replace-solution'))
    if errs or not write:
        return count, manual, errs
    for fkey, ps in added.items():
        f = root / 'content' / 'problems' / f'{fkey}.json'
        files.setdefault(f, []).extend(ps)
        changed.add(f)
    for f in sorted(changed):
        write_atomic(f, json.dumps(files[f], ensure_ascii=False, indent=1) + '\n')
    if logs:
        with open(root / 'content' / LOG, 'a', encoding='utf-8') as fh:
            for x in logs:
                fh.write(json.dumps(x, ensure_ascii=False) + '\n')
    return count, manual, errs


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        sys.exit(__doc__)
    dry = '--dry-run' in sys.argv
    header, rows = read_rows(Path(args[0]).read_text(encoding='utf-8'))
    n, manual, errs = check_and_apply(header, rows, ROOT, write=not dry)
    for e in errs:
        print('✗', e)
    if errs:
        sys.exit(f'誤りが {len(errs)} 件あるので，何も書きませんでした')
    for m in manual:
        print('手で：', m)
    verb = '取り込める' if dry else '取り込んだ'
    print(f'採用を{verb} {n["applied"]} 件・取り込み済みで同じ {n["same"]} 件・手で行うこと {n["manual"]} 件・'
          f'採用でない判断 {n["notApplied"]} 件' + ('（--dry-run：何も書いていない）' if dry else
                                              ('。次に python3 tools/build_app_data.py と python3 tools/make_draft_review_data.py' if n['applied'] else '')))


if __name__ == '__main__':
    main()
