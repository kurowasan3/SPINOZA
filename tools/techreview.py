#!/usr/bin/env python3
"""解法カードの確認（docs/SPINOZA_REVIEW_WORKFLOW.md）

    python3 tools/techreview.py                     状態の一覧（観点ごと・確認後に変わった観点）
    python3 tools/techreview.py --sync              status・reviewed を確認の記録から計算し直して書く
    python3 tools/techreview.py ID… --aspect physics,math --by 名前 [--result ok|ng|hold] [--note 文] [--at 2026-12-12]
                                                    人の確認を観点ごとに記録する（AI の名前は拒否）
    python3 tools/techreview.py ID… --physics --by 名前     互換：--aspect physics,math と同じ
    python3 tools/techreview.py ID… --pedagogy --by 名前    互換：--aspect pedagogy と同じ
    python3 tools/techreview.py ID… --publish --by 名前     公開（6 観点がすべて有効なときだけ）

確認は 6 観点に分ける。観点ごとに、確認した時点のその観点の項目の指紋（項目ごとの短いハッシュ）を残す。
その後に項目が変わると、その観点の確認は**自動で無効**になり、状態（status）も記録から計算し直すと下がる。

  physics      物理的正確性      法則・意味・式・誤りの例・分野ごとの使い方・注意点が物理として正しいか
  math         数学的正確性      式・核心・手順の数学（係数・符号・条件）が正しいか
  conditions   適用条件          使える条件・使えない場合・注意点が正しく、足りているか
  explanation  解法の説明        要約・使う場面・着眼点・手順が、その解法の説明として的確か
  compare      他の解法との使い分け  使い分け・別のアプローチ・組み合わせ・前提の関係が妥当か
  pedagogy     教育的な分かりやすさ  カード全体の粒度・順序・言葉づかい（カードのすべての内容の項目が対象）

status（低い順。記録から計算する。content の値は --sync で書き、audit が一致を検査する）：
  draft              書きかけ（content で draft と書いたカード）。自動の検査も通っていない
  auto-checked       自動の検査は通った。人の確認で有効な観点が physics・math の両方にはない
  physics-reviewed   physics と math の確認が有効（人による）
  pedagogy-reviewed  6 観点すべての確認が有効（人による）＝カード全体の確認済み
  published          6 観点が有効で、公開の記録（review.published）がある
reviewed（lemma.techniques/2 からの項目）は physics-reviewed 以上と同じ値。
"""
import hashlib
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATUSES = ['draft', 'auto-checked', 'physics-reviewed', 'pedagogy-reviewed', 'published']
# 内容の項目でないもの（結びつけ・状態・確認の記録）。指紋に含めない
NOT_CONTENT = {'tags', 'weak', 'examples', 'status', 'review', 'reviewed', 'autoLink'}
ASPECTS = {
    'physics': ('物理的正確性', ['meaning', 'essence', 'formulas', 'errors', 'byField', 'caution']),
    'math': ('数学的正確性', ['formulas', 'essence', 'steps']),
    'conditions': ('適用条件', ['conditions', 'notFor', 'caution']),
    'explanation': ('解法の説明', ['name', 'summary', 'when', 'cue', 'steps']),
    'compare': ('他の解法との使い分け', ['compare', 'alt', 'rel', 'pre', 'rec', 'see']),
    'pedagogy': ('教育的な分かりやすさ', None),   # None＝内容のすべての項目
}
RESULTS = {'ok': '問題なし', 'ng': '要修正', 'hold': '判断保留'}
AI_NAMES = ('ai', 'claude', 'auto', 'gpt', 'chatgpt', 'gemini', 'llm', 'bot', 'assistant')


def is_ai(name):
    n = (name or '').strip().lower()
    return not n or any(n == a or n.startswith(a + ' ') or n.startswith(a + '（') or n.startswith(a + '(') for a in AI_NAMES)


def rank(status):
    return STATUSES.index(status) if status in STATUSES else -1


def fingerprint(card):
    """内容の項目ごとの指紋（項目名の順）"""
    return {k: hashlib.sha1(json.dumps(v, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()[:10]
            for k, v in sorted(card.items()) if k not in NOT_CONTENT}


def aspect_fields(card, aspect):
    fs = ASPECTS[aspect][1]
    return sorted(fingerprint(card)) if fs is None else fs


def aspect_hash(card, aspect):
    """その観点の項目の指紋（無い項目は 'なし' として含める。項目が増えても検出できるように）"""
    fp = fingerprint(card)
    keys = sorted(set(aspect_fields(card, aspect)) | (set(fp) if ASPECTS[aspect][1] is None else set()))
    return {k: fp.get(k, '-') for k in keys}


def aspect_digest(card, aspect):
    """観点の内容の短い指紋（ワークベンチの CSV に書き、取り込むときに今の内容と照合する）"""
    return hashlib.sha1(json.dumps(aspect_hash(card, aspect), sort_keys=True).encode('utf-8')).hexdigest()[:12]


def aspect_state(card, aspect):
    """観点の状態：none（記録なし）・ok（有効）・stale（確認後に変わった）・ng（要修正）・hold（保留）・ai（AI の名前で無効）"""
    r = ((card.get('review') or {}).get('aspects') or {}).get(aspect)
    if not r:
        return 'none'
    if is_ai(r.get('by')):
        return 'ai'
    if r.get('result', 'ok') != 'ok':
        return r['result']
    return 'ok' if r.get('hash') == aspect_hash(card, aspect) else 'stale'


def changed_fields(card, aspect):
    r = ((card.get('review') or {}).get('aspects') or {}).get(aspect) or {}
    now = aspect_hash(card, aspect)
    snap = r.get('hash') or {}
    return sorted(k for k in set(now) | set(snap) if now.get(k) != snap.get(k))


def derived_status(card):
    st = {a: aspect_state(card, a) for a in ASPECTS}
    if all(v == 'ok' for v in st.values()):
        pub = (card.get('review') or {}).get('published')
        return 'published' if pub and not is_ai(pub.get('by')) else 'pedagogy-reviewed'
    if st['physics'] == 'ok' and st['math'] == 'ok':
        return 'physics-reviewed'
    return 'draft' if card.get('status') == 'draft' else 'auto-checked'


def stale_fields(card):
    """確認のあとに変わった項目（確認が無効になった観点の、変わった項目の和）。画面・build の互換用"""
    out = set()
    for a in ASPECTS:
        if aspect_state(card, a) == 'stale':
            out |= set(changed_fields(card, a))
    return sorted(out)


def summary(card):
    """画面・ワークベンチ用の要約：観点ごとの状態・確認者・日付・変わった項目"""
    rv = ((card.get('review') or {}).get('aspects') or {})
    out = {}
    for a in ASPECTS:
        s = aspect_state(card, a)
        r = rv.get(a) or {}
        out[a] = {'state': s, **({'by': r['by'], 'at': r['at']} if r.get('by') else {}),
                  **({'changed': changed_fields(card, a)} if s == 'stale' else {}), **({'note': r['note']} if r.get('note') else {})}
    return out


def last_reviewed(card):
    ats = [r.get('at') for r in ((card.get('review') or {}).get('aspects') or {}).values() if r and r.get('at') and not is_ai(r.get('by'))]
    return max(ats) if ats else None


def migrate_legacy(card):
    """旧形式 review.physics = {by, at, hash（カード全体の項目ごと）} → aspects の physics と math。
    当時の指紋が項目ごとにあるので、観点の項目だけを取り出して正確に移す。元の記録は review.history に残す"""
    rv = card.get('review') or {}
    old = rv.get('physics')
    if not old or 'aspects' in rv:
        return False
    full = old.get('hash') or {}
    aspects = {}
    for a in ('physics', 'math'):
        keys = aspect_fields(card, a)
        aspects[a] = {'by': old['by'], 'at': old['at'], 'result': 'ok', 'hash': {k: full.get(k, '-') for k in sorted(keys)},
                      'note': 'カード全体の物理・数学の確認（旧形式 review.physics）から移した'}
    hist = rv.get('history', []) + [{'kind': 'physics', **old}]
    if rv.get('pedagogy'):
        hist.append({'kind': 'pedagogy', **rv['pedagogy']})
    card['review'] = {'aspects': aspects, 'history': hist}
    return True


def record(card, aspects, by, at, result='ok', note=''):
    """人の確認を記録する（呼び出し側で名前を検査済みであること）"""
    if is_ai(by):
        raise ValueError(f'確認者「{by}」：AI の確認は人の確認として記録しない（名前が必要）')
    if result not in RESULTS:
        raise ValueError(f'結果「{result}」は ok・ng・hold のどれか')
    rv = card.setdefault('review', {})
    rv.setdefault('aspects', {})
    for a in aspects:
        if a not in ASPECTS:
            raise ValueError(f'観点「{a}」は {"・".join(ASPECTS)} のどれか')
        prev = rv['aspects'].get(a)
        if prev:
            rv.setdefault('history', []).append({'kind': a, **{k: v for k, v in prev.items() if k != 'hash'}})
        rv['aspects'][a] = {'by': by, 'at': at, 'result': result, 'hash': aspect_hash(card, a), **({'note': note} if note else {})}
    sync(card)


def sync(card):
    card['status'] = derived_status(card)
    card['reviewed'] = rank(card['status']) >= rank('physics-reviewed')


def problems(card):
    """状態の矛盾（検査用）"""
    errs, st = [], card.get('status')
    if st is None:
        return []   # status の無い旧形式（reviewed だけ）は互換として認める
    if st not in STATUSES:
        return [f'status「{st}」は {"・".join(STATUSES)} のどれか']
    rv = card.get('review') or {}
    if rv.get('physics') and 'aspects' not in rv:
        errs.append('旧形式の review.physics が残っている → python3 tools/techreview.py --sync')
    d = derived_status(card)
    if st != d:
        errs.append(f'status（{st}）が確認の記録から計算した状態（{d}）と違う → python3 tools/techreview.py --sync')
    if bool(card.get('reviewed')) != (rank(st) >= rank('physics-reviewed')):
        errs.append(f'reviewed（{card.get("reviewed")}）と status（{st}）が合わない')
    for a, r in (rv.get('aspects') or {}).items():
        if a not in ASPECTS:
            errs.append(f'review.aspects の観点「{a}」は無い')
        elif r and is_ai(r.get('by')):
            errs.append(f'review.aspects.{a}.by が「{r.get("by")}」：AI の確認は人の確認として記録しない')
    return errs


def load():
    p = ROOT / 'content' / 'techniques.json'
    return p, json.loads(p.read_text(encoding='utf-8'))


def save(p, doc):
    p.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


def main():
    args = sys.argv[1:]
    p, doc = load()
    opt = lambda k: args[args.index(k) + 1] if k in args and args.index(k) + 1 < len(args) else None   # noqa: E731
    valued = {'--by', '--at', '--aspect', '--result', '--note'}
    ids = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or args[i - 1] not in valued)]
    if '--sync' in args or not ids:
        changed = 0
        for t in doc['techniques']:
            before = (t.get('status'), t.get('reviewed'), json.dumps(t.get('review'), sort_keys=True))
            migrate_legacy(t)
            sync(t)
            changed += before != (t.get('status'), t.get('reviewed'), json.dumps(t.get('review'), sort_keys=True))
        if '--sync' in args:
            save(p, doc)
            print(f'{changed}枚の状態・記録を書き直しました')
            return
        for t in doc['techniques']:
            s = summary(t)
            marks = ' '.join(f'{a}:{v["state"]}' for a, v in s.items())
            print(f'{t["status"]:18s} {t["id"]:28s} {marks}')
        return
    byid = {t['id']: t for t in doc['techniques']}
    by, at, note = opt('--by'), opt('--at') or date.today().isoformat(), opt('--note') or ''
    if '--publish' in args:
        for i in ids:
            t = byid.get(i) or sys.exit(f'解法カード {i} が無い')
            migrate_legacy(t)
            if any(aspect_state(t, a) != 'ok' for a in ASPECTS):
                sys.exit(f'{i}：公開は 6 観点の確認がすべて有効なときだけ')
            if is_ai(by):
                sys.exit('公開した人の名前が必要（AI の名前は不可）')
            t.setdefault('review', {})['published'] = {'by': by, 'at': at}
            sync(t)
        save(p, doc)
        print(f'{len(ids)}枚を公開にしました')
        return
    aspects = (opt('--aspect') or '').split(',') if '--aspect' in args else []
    if '--physics' in args:
        aspects += ['physics', 'math']
    if '--pedagogy' in args:
        aspects += ['pedagogy']
    aspects = list(dict.fromkeys(a for a in aspects if a))
    if not aspects:
        sys.exit('--aspect（physics・math・conditions・explanation・compare・pedagogy）を指定する')
    try:
        for i in ids:
            t = byid.get(i) or sys.exit(f'解法カード {i} が無い')
            migrate_legacy(t)
            record(t, aspects, by, at, opt('--result') or 'ok', note)
    except ValueError as e:
        sys.exit(str(e))
    save(p, doc)
    print(f'{len(ids)}枚 × {"・".join(aspects)} の確認を記録しました')


if __name__ == '__main__':
    main()
