#!/usr/bin/env python3
"""正規データ（content/）→ アプリ用データ（data/index.json と data/b/<塊>.json）

    python3 tools/build_app_data.py [content フォルダ] [data フォルダ]

本文（問題文・答え・解説など）は「問題番号20番ごとの塊」に分けて data/b/ に出す（v0.32 から。それまでは分野ごとの f-<分野ID>.json）。
  塊の名前は問題IDだけで決まる：III-DIF-374 → III-DIF-18（360〜379番）。問題を足しても非表示にしても，ほかの問題の塊は変わらない
  index.json の "bodies"：{"layout": "chunks", "dir": "b", "size": 20, "chunks": {塊: 中身のハッシュ}}
  b/*.json の "_meta": {"h": 中身のハッシュ}（一覧と合わない＝一部のファイルだけ古いことに気づくため。中身が同じなら作り直しても同じファイル）
  アプリは問題に必要な塊だけを読む（初回の8問で分野のファイルを丸ごと読まない）。"bodies" が無い一覧（--legacy の取り込み）は f-*.json を読む
本文の中身（キー）：
  "fg"（問題の図。{m: モード, e: [式], a: 答え合わせのあとか, s: manual|auto}）
  "af"（解説の中に描く答えの図の配列。[{m: モード, e: [式], v: [xmin, xmax, ymin, ymax], n: 一言, t: 見出し, f: 縦横の縮尺を別にするか}]）
  "ch"（選択式の選択肢。content/choices.json から。tools/make_choices.mjs で作る）
  index.json の "format"（データ形式の版）・"dataVersion"（中身から計算する版）・"builtinUnits"（内蔵問題の単元→分野）
  タグはタグ辞書（content/tags.json）の正規名に置き換えて出す
  search.json（検索用の索引）・collections.json（問題セット）・techniques.json（解法カードと結びつく問題）
quality.status が "hidden" の問題は出さない。
"""
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from latex_html import WARN, render  # noqa: E402
import tags as TG  # noqa: E402
import techreview as TR  # noqa: E402
import re  # noqa: E402

FORMAT = 'lemma.data/1'
CHUNK = 20          # 本文の塊：問題番号20番ごと
CHUNK_DIR = 'b'
_ID_NUM = re.compile(r'(.+)-([0-9]+)')   # 半角の数字だけ（js/catalog.js の \d と同じ。全角の数字は番号とみなさない）


def chunk_of(pid, field):
    """問題の本文が入る塊の名前（js/catalog.js の chunkOf と同じ規則）。番号で終わらない ID は分野ごとの塊"""
    m = _ID_NUM.fullmatch(pid)
    return f'{m[1]}-{int(m[2]) // CHUNK}' if m else f'_{field}'


def body_hash(items):
    """塊の中身（_meta を除く）のハッシュ。キーの順に依らない"""
    return hashlib.sha1(json.dumps(items, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')).hexdigest()[:10]


def nat_key(pid):
    """問題IDの自然な順（III-DIF-9 < III-DIF-10）"""
    return [int(t) if t.isdigit() else t for t in re.split(r'([0-9]+)', pid)]


def check_explanations_x(data, content=None):
    """data/x/（構造化解説、v0.16〜）の整合を確かめる（v0.17〜。build_dist の検査とテストが使う）。
      ・一覧 data/x/index.json の各問題に data/x/<問題ID>.json があり、中身の sha1 の先頭 10 文字が一覧のハッシュと合う
      ・一覧に無い解説のファイルが data/x/ に無い
      ・一覧の問題が data/index.json の問題にある
      ・content を渡したら、各ファイルの中身が content/explanations/<問題ID>.json と同じ（ビルドし直し忘れを見つける）。
        data/index.json にある問題で content に解説があるのに一覧に無いものも誤り
    戻り値：[問題の説明]（空なら整合している）"""
    data = Path(data)
    xdir = data / 'x'
    errs = []
    if not (xdir / 'index.json').exists():
        return ['data/x/index.json がありません'] if (data / 'index.json').exists() else []
    try:
        xi = json.loads((xdir / 'index.json').read_text(encoding='utf-8'))
    except ValueError as e:
        return [f'data/x/index.json が読めません：{e}']
    items = xi.get('items')
    if not isinstance(items, dict):
        return ['data/x/index.json に items がありません']
    pids = set()
    if (data / 'index.json').exists():
        pids = {p['id'] for p in json.loads((data / 'index.json').read_text(encoding='utf-8')).get('problems', [])}
    for pid, h in sorted(items.items()):
        f = xdir / f'{pid}.json'
        if not f.exists():
            errs.append(f'{pid}：一覧にあるのに data/x/{pid}.json がありません')
            continue
        text = f.read_text(encoding='utf-8')
        real = hashlib.sha1(text.encode('utf-8')).hexdigest()[:10]
        if real != h:
            errs.append(f'{pid}：一覧のハッシュ {h} と中身のハッシュ {real} が違います（中身が書き換えられたか、一覧が古い）')
        try:
            ex = json.loads(text)
        except ValueError as e:
            errs.append(f'{pid}：data/x/{pid}.json が読めません：{e}')
            continue
        if ex.get('problemId') != pid:
            errs.append(f'{pid}：ファイルの problemId が {ex.get("problemId")} です')
        if pids and pid not in pids:
            errs.append(f'{pid}：問題の一覧（data/index.json）に無い問題の解説です')
        if content is not None:
            src = Path(content) / 'explanations' / f'{pid}.json'
            if not src.exists():
                errs.append(f'{pid}：content/explanations に元のファイルがありません')
            elif json.loads(src.read_text(encoding='utf-8')) != ex:
                errs.append(f'{pid}：data/x の中身が content/explanations と違います（python3 tools/build_app_data.py でビルドし直す）')
    for f in sorted(xdir.glob('*.json')):
        if f.name != 'index.json' and f.stem not in items:
            errs.append(f'{f.stem}：一覧に無い解説のファイル data/x/{f.name} があります')
    if content is not None and (Path(content) / 'explanations').is_dir():
        for f in sorted((Path(content) / 'explanations').glob('*.json')):
            if f.stem in pids and f.stem not in items:
                errs.append(f'{f.stem}：content に解説があるのに data/x の一覧にありません（ビルドし直す）')
    return errs


def load_bodies_checked(data):
    """data/ の一覧と本文を読み，欠け・重複・置き場所・ハッシュを確かめる（監査ツールが一部だけを見て成功しないように）。
    戻り値：(index, {問題ID: (ファイル名, 本文)}, [問題の説明])。説明が空なら，一覧の全問の本文がちょうど1つずつそろっている"""
    data = Path(data)
    idx = json.loads((data / 'index.json').read_text(encoding='utf-8'))
    bodies, errs = {}, []
    files = read_bodies(data)
    for name, _, items in files:
        for k, v in items.items():
            if k in bodies:
                errs.append(f'{k}: 本文が2つのファイルにある（{bodies[k][0]} と {name}）')
            bodies[k] = (name, v)
    bl = idx.get('bodies') or {}
    chunked = bl.get('layout') == 'chunks'
    if chunked:
        d = bl.get('dir', CHUNK_DIR)
        have = {name: meta for name, meta, _ in files}
        for name in sorted(n for n in have if n.startswith('f-')):
            errs.append(f'{name}: 塊の形の一覧なのに，前の形の本文ファイルが残っている')
        for key, h in sorted(bl.get('chunks', {}).items()):
            name = f'{d}/{key}.json'
            if name not in have:
                errs.append(f'{name}: 一覧にある本文ファイルが無い')
        for name, meta, items in files:
            if not name.startswith(d + '/'):
                continue
            key = name[len(d) + 1:-5]
            h = body_hash(items)
            if key not in bl.get('chunks', {}):
                errs.append(f'{name}: 一覧（bodies.chunks）に無い本文ファイル')
            elif not (meta.get('h') == h == bl['chunks'][key]):
                errs.append(f'{name}: 中身のハッシュ {h} が，ファイルの {meta.get("h")}・一覧の {bl["chunks"][key]} と合わない')
    for e in idx['problems']:
        if e['id'] not in bodies:
            errs.append(f'{e["id"]}: 本文が無い')
        elif chunked and bodies[e['id']][0] != f'{bl.get("dir", CHUNK_DIR)}/{chunk_of(e["id"], e["f"])}.json':
            errs.append(f'{e["id"]}: 本文が {bodies[e["id"]][0]} にある（{chunk_of(e["id"], e["f"])} のはず）')
    ids = {e['id'] for e in idx['problems']}
    for k in sorted(set(bodies) - ids):
        errs.append(f'{k}: 本文はあるが一覧に無い')
    return idx, bodies, errs


def read_bodies(data):
    """data/ の本文ファイルを読む（塊の形と，前の分野ごとの形のどちらでも）。
    戻り値：[(ファイル名 data/ からの相対, _meta, {問題ID: 本文})]"""
    data = Path(data)
    out = []
    for f in sorted((data / CHUNK_DIR).glob('*.json')) + sorted(data.glob('f-*.json')):
        d = json.loads(f.read_text(encoding='utf-8'))
        out.append((f.relative_to(data).as_posix(), d.get('_meta', {}), {k: v for k, v in d.items() if k != '_meta'}))
    return out


def load_content(content):
    content = Path(content)
    tax = json.loads((content / 'taxonomy.json').read_text(encoding='utf-8'))
    meta = json.loads((content / 'meta.json').read_text(encoding='utf-8'))
    order = {f['key']: f['order'] for f in tax['fields']}
    files = sorted((p for p in (content / 'problems').glob('*.json') if p.name != 'builtin.json'),
                   key=lambda p: order.get(p.stem, 10 ** 6))
    problems = []
    for p in files:
        problems += json.loads(p.read_text(encoding='utf-8'))
    return tax, meta, problems, files


def data_version(files, tax_path):
    h = hashlib.sha256()
    extra = [tax_path.parent / 'tags.json', tax_path.parent / 'choices.json', tax_path.parent / 'figures.json', tax_path.parent / 'values.json', tax_path.parent / 'techniques.json', tax_path.parent / 'derivations.json'] + sorted((tax_path.parent / 'collections').glob('*.json'))
    for p in [tax_path] + list(files) + [x for x in extra if x.exists()]:
        h.update(p.name.encode())
        h.update(p.read_bytes())
    return h.hexdigest()[:12]


MATH = re.compile(r'\$\$.*?\$\$|\$[^$]*\$|\\\[.*?\\\]', re.S)


def plain(tex):
    """検索用の平文：数式は関数名だけ残し、命令・記号を除く"""
    def keep(m):
        return ' ' + ' '.join(re.findall(r'\\(sin|cos|tan|log|int|sum|lim|sqrt)', m.group(0))) + ' '
    t = MATH.sub(keep, str(tex or ''))
    t = re.sub(r'\\(begin|end)\{[^}]*\}|\\item|\\[a-zA-Z]+', ' ', t)
    return re.sub(r'[{}\\&]', ' ', t)


AFTER = re.compile(r'図示|概形|グラフを(?:かけ|描け|書け|かき|描き)|図に(?:示|かけ)|領域を(?:求め|図)|軌跡|どのような(?:図形|曲線|直線|円|線|領域)|どんな(?:図形|曲線|直線)|表す図形|描く図形|えがく図形')   # figure_candidates.py と同じ


def entry_and_body(p, unknown):
    ctx = {'id': p['id'], 'unknown': unknown}
    e = {'id': p['id'], 'f': p['field'], 'lv': p['level']}
    if p.get('minutes'):
        e['t'] = p['minutes']
    if p.get('theme'):
        e['th'] = render(p['theme'], ctx)
    if p.get('tags'):
        e['tg'] = p['tags']   # build() で正規名に置き換える
    if p['quality'].get('verified'):
        e['ok'] = 1
    sol = p['solutions'][0]['tex'] if p.get('solutions') else ''
    b = {'q': render(p['statement']['tex'], ctx), 'a': render(p['answer']['tex'], ctx),
         's': render(sol, ctx), 'k': render(p['idea']['tex'] if p.get('idea') else '', ctx)}
    if p.get('grading', {}).get('format') == 'lemma-input/1':
        b['in'] = p['grading']['spec']
        e['in'] = 1
    return e, b


def builtin_ids(content):
    p = Path(content) / 'problems' / 'builtin.json'
    return {x['id'] for x in json.loads(p.read_text(encoding='utf-8'))} if p.exists() else set()



NO_MAIN = '主な解法なし'        # 管理表「主な解法」列の予約語：主な解法を明示的に空にする（content では technique_main: null）
NO_SUPPORT = '補助の解法なし'   # 管理表「補助の解法」列の予約語：補助の解法を明示的に空にする（content では technique_support: []）
RESERVED = (NO_MAIN, NO_SUPPORT)  # どちらも解法カードの ID・名前・旧 ID には使えない
MISSING = object()              # content の問題に項目が無い（＝未指定）


def technique_spec(p):
    """content の問題から (technique_main, technique_support) を取り出す。項目が無ければ MISSING。"""
    return p.get('technique_main', MISSING), p.get('technique_support', MISSING)


def auto_scope(t):
    """カードの autoLink → (除く場所の集合, 補助だけにする場所の集合)。場所は科目の記号（ME）か分野キー（ME-02）"""
    a = t.get('autoLink') or {}
    return set(a.get('exclude', [])), set(a.get('secondary', []))


def places_of(field):
    """問題の分野キー → それが属する場所（分野キーそのものと科目の記号）"""
    return {field, field.split('-')[0]}


LINK_DECISIONS = ('appropriate', 'inappropriate', 'secondary', 'hold')


def load_link_reviews(content, pids, tids):
    """content/link_reviews.json（人による関連付けの判定）→ {問題 ID: {解法 ID: (判定, 種類)}}・誤りの一覧。
    同じ組の判定が複数あれば、後に書いたもの（取り込んだ順）を使う。AI の名前の判定は使わない（誤り）"""
    import techreview as TR
    lp = Path(content) / 'link_reviews.json'
    if not lp.exists():
        return {}, []
    doc = json.loads(lp.read_text(encoding='utf-8'))
    out, errs = {}, []
    for i, r in enumerate(doc.get('reviews', [])):
        where = f'link_reviews.json の {i + 1} 件目（{r.get("problem")} × {r.get("technique")}）'
        if r.get('decision') not in LINK_DECISIONS:
            errs.append(f'{where}：判定「{r.get("decision")}」は {"・".join(LINK_DECISIONS)} のどれか')
        elif TR.is_ai(r.get('by')):
            errs.append(f'{where}：確認者「{r.get("by")}」は人の名前でない（AI の判定は使わない）')
        elif r.get('problem') not in pids or r.get('technique') not in tids:
            errs.append(f'{where}：問題か解法カードが無い')
        else:
            out.setdefault(r['problem'], {})[r['technique']] = (r['decision'], r.get('kind', 'link'))
    return out, errs


def select_techniques(main, support, tags, tag2tech, tname, places=frozenset(), scope=None, human=None):
    """1問の解法の結びつきを決める。戻り値：(how, 結びつく解法 ID（主が先、補助は書いた順）, 主な解法 ID（0か1個）, 誤りの一覧)

    main・support は content の technique_main・technique_support（項目が無ければ MISSING）、tags は正規名にしたタグ。
      - 両方とも未指定        → how='auto'  ：タグから自動。話題だけのタグ（weak）以外で最初に当たった解法を主、当たった解法すべてを結びつける
      - 両方とも指定          → 明示の指定。タグは使わない
          main が名前・ID     → how='manual'：その解法が主
          main が None        → how='none'  ：主な解法なし（明示）
          support が並び      → 補助（書いた順）。[] は補助なし（明示）
      - 片方だけ指定          → 誤り（未指定と明示の「なし」を混ぜない）
    誤り：片方だけの指定・無い解法の名前・補助の中の重複・主と同じ解法を補助に書く・予約語を名前として使う・旧形式の techniques。
    誤りがあっても主は推測しない（main が名前として正しいときだけ主にする）。
    """
    hits = [h for t in tags for h in tag2tech.get(t, [])]
    if scope:
        # カードの autoLink：その科目・分野では結びつけない（exclude）か、補助としてだけ結ぶ（secondary）
        hits = [(m, w or bool(scope[m][1] & places)) for m, w in hits if not (scope[m][0] & places)]
    if human:
        # 人の判定（content/link_reviews.json）：不適切は結ばない・補助は補助だけ。適切・保留は変えない
        hits = [(m, w or human.get(m, ('',))[0] == 'secondary') for m, w in hits if human.get(m, ('',))[0] != 'inappropriate']
    if main is MISSING and support is MISSING:
        ms, mn = list(dict.fromkeys(m for m, _ in hits)), [m for m, w in hits if not w][:1]
        # 人が「適切」「補助」と判定した提案（kind=suggestion）は、自動の結びつきに無ければ足す（適切は主な解法が無いときだけ主に）
        for t, (dec, kind) in (human or {}).items():
            if kind == 'suggestion' and dec in ('appropriate', 'secondary') and t not in ms and t in set(tname.values()):
                ms.append(t)
                if dec == 'appropriate' and not mn:
                    mn = [t]
        return 'auto', ms, mn, []
    errs = []
    if main is MISSING or support is MISSING:
        errs.append('technique_main と technique_support は両方そろえて書く（片方だけは誤り）')
    main_id = None
    if main is not MISSING and main is not None:
        if not isinstance(main, str) or main in RESERVED or main not in tname:
            errs.append(f'主な解法「{main}」が解法カードに無い')
        else:
            main_id = tname[main]
    sup_ids = []
    if support is not MISSING:
        if not isinstance(support, list):
            errs.append('technique_support は並び（リスト）で書く')
            support = []
        for x in support:
            if not isinstance(x, str) or x in RESERVED or x not in tname:
                errs.append(f'補助の解法「{x}」が解法カードに無い')
                continue
            t = tname[x]
            if t == main_id:
                errs.append(f'補助の解法「{x}」が主な解法と同じ')
            elif t in sup_ids:
                errs.append(f'補助の解法「{x}」が重複している')
            else:
                sup_ids.append(t)
    ms = ([main_id] if main_id else []) + sup_ids
    return ('manual' if main_id else 'none'), ms, ([main_id] if main_id else []), errs


def spec_errors(p, tname):
    """管理表由来の解法の指定の誤り（検査・テスト用。タグは見ない）"""
    errs = []
    if 'techniques' in p:
        errs.append('旧形式の techniques が残っている（technique_main・technique_support に移す）')
    errs += select_techniques(*technique_spec(p), [], {}, tname)[3]
    return errs


UNSAFE_SVG = re.compile(r'<\s*script|\bon[a-z]+\s*=|(?:href|src)\s*=\s*"(?!#)|<\s*foreignObject|javascript:', re.I)


def diagram_errors(doc, svgs, pids, tids):
    """物理図の検査：ID の重複・関連問題と解法カードの参照・SVG の安全性（スクリプト・外部参照なし）・大きさ"""
    errs, seen = [], set()
    for d in doc.get('diagrams', []):
        i = d.get('id', '?')
        if i in seen:
            errs.append(f'物理図 {i}: ID が重複')
        seen.add(i)
        for x in d.get('problems', []):
            if x not in pids:
                errs.append(f'物理図 {i}: 関連問題 {x} が無い')
        for x in d.get('techniques', []):
            if x not in tids:
                errs.append(f'物理図 {i}: 解法カード {x} が無い')
        sv = svgs.get(i)
        if sv is None:
            errs.append(f'物理図 {i}: SVG のファイル {d.get("file")} が無い')
            continue
        if UNSAFE_SVG.search(sv):
            errs.append(f'物理図 {i}: SVG にスクリプト・外部参照・イベント属性がある')
        if not sv.lstrip().startswith('<svg') or 'viewBox=' not in sv:
            errs.append(f'物理図 {i}: SVG の形が違う（<svg … viewBox> で始める）')
        if len(sv) > 60000:
            errs.append(f'物理図 {i}: SVG が大きすぎる（{len(sv)} 文字）')
    return errs


def write_diagrams(content, out, version, pids, tids):
    """content/diagrams.json と SVG → data/diagrams.json（SVG を中に入れる。画面の色の変数をそのまま使えるように）"""
    dp = Path(content) / 'diagrams.json'
    target = out / 'diagrams.json'
    if not dp.exists():
        if target.exists():
            target.unlink()
        return
    doc = json.loads(dp.read_text(encoding='utf-8'))
    svgs = {}
    for d in doc.get('diagrams', []):
        f = Path(content) / d.get('file', '')
        if f.is_file():
            svgs[d['id']] = f.read_text(encoding='utf-8')
    errs = diagram_errors(doc, svgs, pids, tids)
    fatal = [x for x in errs if '関連問題' not in x and '解法カード' not in x]
    if fatal:
        sys.exit('\n'.join(fatal))
    # 無い問題・カードへの参照は落として書き出す（一部の問題だけで作るときのため）。正規のデータでは make_diagrams.py --check が誤りにする
    WARN.extend(x for x in errs if x not in fatal)
    items = [{k: d[k] for k in ('id', 'type', 'title', 'caption', 'vars', 'status', 'license') if k in d}
             | {'problems': [x for x in d.get('problems', []) if x in pids], 'techniques': [x for x in d.get('techniques', []) if x in tids], 'svg': svgs[d['id']]}
             for d in doc['diagrams'] if d.get('status') != 'draft' and d['id'] in svgs]
    target.write_text(json.dumps({'dataVersion': version, 'diagrams': items}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


def write_derivations(content, out, version, pids):
    """content/derivations.json（導出問題の体系 spinoza.derivations/1，v0.18〜）→ data/derivations.json
    答えを見たあとに「導出の道筋」（導く → 使う → 条件を変える → 成立条件）を出すのに使う。公開中でない問題の ID は落とす。
    確認の状態（review.status）もそのまま出し，画面で「AI 作成・人の確認前」と示す。"""
    src = Path(content) / 'derivations.json'
    target = out / 'derivations.json'
    if not src.exists():
        if target.exists():
            target.unlink()
        return
    doc = json.loads(src.read_text(encoding='utf-8'))
    keep = ('id', 'name', 'subject', 'result', 'start', 'assumptions', 'validity', 'breakdown')
    items = []
    for d in doc.get('items', []):
        stages = {st: [x for x in ids if x in pids] for st, ids in (d.get('stages') or {}).items()}
        stages = {st: ids for st, ids in stages.items() if ids}
        if stages.get('derive'):
            items.append({k: d[k] for k in keep if k in d} | {'stages': stages})
    status = (doc.get('review') or {}).get('status', 'ai-draft')
    target.write_text(json.dumps({'dataVersion': version, 'status': status, 'items': items}, ensure_ascii=False,
                                 separators=(',', ':')), encoding='utf-8')


def write_explanations(content, out, version, pids):
    """content/explanations/<問題ID>.json（構造化解説 spinoza.explanation/1）→ data/x/（v0.16〜 問題ごとに分けた形）
      data/x/index.json      … {dataVersion, schema, layout:'per-problem', items:{問題ID: 中身のハッシュ}}（解説のある問題の一覧）
      data/x/<問題ID>.json   … 解説 1 件。アプリは data/x/<問題ID>.json?h=<ハッシュ> で読む（URL が中身で決まるので Service Worker は「まずキャッシュ」）
    中身の検査（スキーマ・意味）は node の tools/check_explanations.mjs（テストに登録）。ここでは形の最低限だけ見て、
    一覧に無い問題の解説は落とす（一部の問題だけで作るときのため）。問題データ（data/b）には混ぜない。
    data/x/ はビルドの出力なので、一覧に無くなった古いファイルは消す。v0.15 の 1 ファイルの形（data/explanations.json）も出力から外す。"""
    src = Path(content) / 'explanations'
    xdir = out / 'x'
    xdir.mkdir(parents=True, exist_ok=True)
    items = {}
    if src.is_dir():
        for f in sorted(src.glob('*.json')):
            ex = json.loads(f.read_text(encoding='utf-8'))
            if ex.get('schema') != 'spinoza.explanation/1' or ex.get('problemId') != f.stem:
                sys.exit(f'{f}: 構造化解説の schema か problemId が違います')
            if ex['problemId'] not in pids:
                continue
            text = json.dumps(ex, ensure_ascii=False, separators=(',', ':'))
            (xdir / f'{f.stem}.json').write_text(text, encoding='utf-8')
            items[ex['problemId']] = hashlib.sha1(text.encode('utf-8')).hexdigest()[:10]
    for f in xdir.glob('*.json'):
        if f.name != 'index.json' and f.stem not in items:
            f.unlink()
    (xdir / 'index.json').write_text(json.dumps({'dataVersion': version, 'schema': 'spinoza.explanation/1', 'layout': 'per-problem',
                                                 'items': items}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    legacy = out / 'explanations.json'
    if legacy.exists():
        legacy.unlink()


def write_learn(content, out, version):
    """content/lectures/<講義ID>.json（spinoza.lecture/1。v0.20.2〜）→ data/learn/（学習コンテンツ。起動時には読まない）
      data/learn/index.json        … {dataVersion, schema:'spinoza.learn/1', lectures:[{id, title, fields, chapter, order, summary, minutes, status, version, h}]}
      data/learn/cards/<科目>.json … 学習カード（v0.20.3〜）。index.json の cards（一覧）・cardFiles（科目 → ハッシュ）・teaches（講義 → カード）
      data/learn/lec/<講義ID>.json … 講義 1 本。アプリは ?h=<ハッシュ> を付けて読む（中身で URL が決まるので Service Worker は「まずキャッシュ」）
    中身の検査（スキーマ・意味・数式）は node の tools/check_learn.mjs（テストに登録）。ここでは形の最低限だけ見る。
    data/learn/ はビルドの出力なので、無くなった講義の古いファイルは消す。"""
    src = Path(content) / 'lectures'
    ldir = out / 'learn' / 'lec'
    ldir.mkdir(parents=True, exist_ok=True)
    lectures = []
    if src.is_dir():
        for f in sorted(src.glob('*.json')):
            lec = json.loads(f.read_text(encoding='utf-8'))
            if lec.get('schema') != 'spinoza.lecture/1' or lec.get('id') != f.stem:
                sys.exit(f'{f}: 講義の schema か id が違います')
            text = json.dumps(lec, ensure_ascii=False, separators=(',', ':'))
            (ldir / f'{f.stem}.json').write_text(text, encoding='utf-8')
            lectures.append({k: lec[k] for k in ('id', 'title', 'fields', 'chapter', 'order', 'summary', 'minutes', 'version')}
                            | {'status': lec['review']['status'], 'h': hashlib.sha1(text.encode('utf-8')).hexdigest()[:10]})
    keep = {x['id'] for x in lectures}
    for f in ldir.glob('*.json'):
        if f.stem not in keep:
            f.unlink()
    lectures.sort(key=lambda x: (x['chapter']['field'], x['chapter']['no'], x['order'], x['id']))
    teaches = {}
    for f in sorted(src.glob('*.json')) if src.is_dir() else []:
        lec = json.loads(f.read_text(encoding='utf-8'))
        teaches[lec['id']] = (lec.get('rel') or {}).get('teaches', [])
    # 学習カード（v0.20.3〜）：content/cards/<科目>.json（spinoza.cards/1）→ data/learn/cards/<科目>.json（?h= 付きで読む）
    csrc, cdir = Path(content) / 'cards', out / 'learn' / 'cards'
    cdir.mkdir(parents=True, exist_ok=True)
    cards, card_files = [], {}
    if csrc.is_dir():
        for f in sorted(csrc.glob('*.json')):
            doc = json.loads(f.read_text(encoding='utf-8'))
            if doc.get('schema') != 'spinoza.cards/1' or doc.get('subject') != f.stem:
                sys.exit(f'{f}: 学習カードの schema か subject が違います')
            text = json.dumps(doc, ensure_ascii=False, separators=(',', ':'))
            (cdir / f.name).write_text(text, encoding='utf-8')
            card_files[f.stem] = hashlib.sha1(text.encode('utf-8')).hexdigest()[:10]
            for c in doc['cards']:
                rel = c.get('rel') or {}
                cards.append({k: c[k] for k in ('id', 'kind', 'title', 'summary', 'fields', 'level')}
                             | {'subj': f.stem, 'status': c['review']['status'], 'requires': rel.get('requires', []), 'uses': rel.get('uses', []),
                                'checks': [q['id'] for q in c.get('checks', [])]})
    for f in cdir.glob('*.json'):
        if f.stem not in card_files:
            f.unlink()
    # 導出物理（v0.20.4〜）：content/derivations/<導出ID>.json（spinoza.derivation/2）→ data/learn/der/<導出ID>.json（?h= 付き）
    #   v0.18 の content/derivations.json（spinoza.derivations/1、10 項目）はそのまま（write_derivations が data/derivations.json に書く）
    dsrc, ddir = Path(content) / 'derivations', out / 'learn' / 'der'
    ddir.mkdir(parents=True, exist_ok=True)
    ders = []
    if dsrc.is_dir():
        for f in sorted(dsrc.glob('*.json')):
            dv = json.loads(f.read_text(encoding='utf-8'))
            if dv.get('schema') != 'spinoza.derivation/2' or dv.get('id') != f.stem:
                sys.exit(f'{f}: 導出の schema か id が違います')
            text = json.dumps(dv, ensure_ascii=False, separators=(',', ':'))
            (ddir / f.name).write_text(text, encoding='utf-8')
            ders.append({k: dv[k] for k in ('id', 'name', 'fields', 'dlv', 'version')}
                        | {'status': dv['review']['status'], 'h': hashlib.sha1(text.encode('utf-8')).hexdigest()[:10]})
    for f in ddir.glob('*.json'):
        if f.stem not in {x['id'] for x in ders}:
            f.unlink()
    (out / 'learn' / 'index.json').write_text(json.dumps({'dataVersion': version, 'schema': 'spinoza.learn/1', 'lectures': lectures,
                                                          'cards': cards, 'cardFiles': card_files, 'teaches': teaches, 'derivations': ders},
                                                         ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


def build(content=ROOT / 'content', out=ROOT / 'data'):
    content, out = Path(content), Path(out)
    tax, meta, problems, files = load_content(content)
    version = data_version(files, content / 'taxonomy.json')
    unknown = set()
    tagdict = TG.load(content)
    cmap = TG.canonical_map(tagdict) if tagdict else {}
    alias = {t['name']: t.get('aliases', []) for t in tagdict['tags']} if tagdict else {}
    fname = {f['key']: f['name'] for f in tax['fields']}
    cpath = content / 'choices.json'
    choices = json.loads(cpath.read_text(encoding='utf-8')) if cpath.exists() else {}
    fpath = content / 'figures.json'
    figures = json.loads(fpath.read_text(encoding='utf-8')) if fpath.exists() else {}
    vpath = content / 'values.json'
    values = json.loads(vpath.read_text(encoding='utf-8')) if vpath.exists() else {}
    tpath = content / 'techniques.json'
    tdoc = json.loads(tpath.read_text(encoding='utf-8')) if tpath.exists() else {'groups': [], 'techniques': []}
    techs = tdoc['techniques']
    tag2tech, tname = {}, {}   # タグ（正規名）→ [(解法 ID, 補助だけか)]、名前・ID・旧 ID → 解法 ID
    for t in techs:
        for x in [t['id'], t['name'], *t.get('former', [])]:
            if x in RESERVED:
                sys.exit(f'解法カード {t["id"]} の ID・名前・旧 ID に予約語「{x}」は使えません')
            tname[x] = t['id']
        weak = {TG.to_canonical(w, cmap) for w in t.get('weak', [])}
        for tg in t['tags']:
            c = TG.to_canonical(tg, cmap)
            tag2tech.setdefault(c, []).append((t['id'], c in weak))
    scope = {t['id']: auto_scope(t) for t in techs}
    human_links, lr_errs = load_link_reviews(content, {p['id'] for p in problems}, {t['id'] for t in techs})
    if lr_errs:
        sys.exit('\n'.join(lr_errs))
    tech_ids = {t['id']: [] for t in techs}
    tech_main = {t['id']: [] for t in techs}
    manual, nomain, bad_tech, links = [], [], [], {}
    index, bodies, hidden, search = [], {}, 0, []
    for p in problems:
        if p['quality']['status'] != 'published':
            hidden += 1
            continue
        e, b = entry_and_body(p, unknown)
        if e.get('tg'):
            e['tg'] = list(dict.fromkeys(TG.to_canonical(t, cmap) for t in e['tg']))
        words = [p.get('theme', ''), fname.get(p['field'], '')] + e.get('tg', []) + [a for t in e.get('tg', []) for a in alias.get(t, [])]
        search.append([p['id'], TG.norm(plain(' '.join(words)) + ' ' + plain(p['statement']['tex']))])
        # 問題の図：管理表の「図の式」（手書き）があればそれ、なければ問題文から自動で取り出したもの（問題文が同じときだけ）
        fg = p.get('figure')
        if fg:
            after = fg.get('after')
            if after is None:
                after = bool(AFTER.search(p['statement']['tex']))
            b['fg'] = {'m': fg['mode'], 'e': fg['exprs'], 'a': 1 if after else 0, 's': 'manual'}
        else:
            af = figures.get(p['id'])
            if af and af['h'] == hashlib.sha1(p['statement']['tex'].encode('utf-8')).hexdigest()[:12]:
                b['fg'] = {'m': af['mode'], 'e': af['exprs'], 'a': 1 if af['after'] else 0, 's': 'auto'}
        # 答えの図：管理表の「答えの図」列（解説の中に描く）
        afgs = p.get('answer_figures')
        if afgs:
            b['af'] = [{'m': f['mode'], 'e': f['exprs'], **({'v': f['view']} if f.get('view') else {}), **({'n': f['note']} if f.get('note') else {}),
                        **({'t': f['title']} if f.get('title') else {}), **({'f': 1} if f.get('free_aspect') else {})} for f in afgs]
        # 頻出度：管理表の「頻出度」列、なければ判定済みのもの（問題文が同じときだけ）。2（中）は書かない
        v = p.get('value')
        if not v:
            jv = values.get(p['id'])
            if jv and jv['h'] == hashlib.sha1(p['statement']['tex'].encode('utf-8')).hexdigest()[:12]:
                v = jv['v']
        if v and v != 2:
            e['v'] = v
        # 解法：管理表の「主な解法」「補助の解法」列（select_techniques を参照）
        how, ms, main, errs = select_techniques(*technique_spec(p), e.get('tg', []), tag2tech, tname, places_of(p['field']), scope, human_links.get(p['id']))
        if 'techniques' in p:
            errs = ['旧形式の techniques が残っている（technique_main・technique_support に移す）'] + errs
        bad_tech += [f"{p['id']}: {x}" for x in errs]
        if how != 'auto':
            manual.append(p['id'])      # 明示の指定（主な解法なしも含む）。画面の「（自動）」の表示に使う
        if how == 'none':
            nomain.append(p['id'])      # 明示の「主な解法なし」
        for m in ms:
            tech_ids[m].append(p['id'])
        for m in main:
            tech_main[m].append(p['id'])
        if ms:
            links[p['id']] = ms
        ch = choices.get(p['id'])
        if ch and b.get('in') == ch['spec']:
            b['ch'] = ch['f']      # 選択式の選択肢（欄の順。先頭が正解、表示のときに混ぜる。null の欄は入力式）
            e['ch'] = 1
        index.append(e)
        bodies.setdefault(chunk_of(p['id'], p['field']), {})[p['id']] = b
    used = {e['f'] for e in index}
    fields = [{'key': f['key'], 'subject': f['subject'], 'name': f['name']}
              for f in sorted(tax['fields'], key=lambda f: f['order']) if f['key'] in used]
    hashes = {key: body_hash(items) for key, items in sorted(bodies.items())}
    idx = {'format': FORMAT, 'dataVersion': version, 'generated': meta['generated'], 'source': meta['source'],
           'count': len(index), 'fields': fields, 'builtinUnits': tax.get('builtinUnits', {}),
           'bodies': {'layout': 'chunks', 'dir': CHUNK_DIR, 'size': CHUNK, 'chunks': hashes}, 'problems': index}
    out.mkdir(parents=True, exist_ok=True)
    for old in list(out.glob('f-*.json')) + list((out / CHUNK_DIR).glob('*.json')):
        old.unlink()
    (out / CHUNK_DIR).mkdir(exist_ok=True)
    (out / 'index.json').write_text(json.dumps(idx, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    for key, items in bodies.items():
        b = {'_meta': {'h': hashes[key]}, **{k: items[k] for k in sorted(items, key=nat_key)}}   # 問題IDの順（content の並びに依らず同じバイト）
        (out / CHUNK_DIR / f'{key}.json').write_text(json.dumps(b, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    # 検索用の索引：[ID, 比較用に正規化した文字列]（テーマ・分野名・タグと別名・問題文の文章部分）
    (out / 'search.json').write_text(json.dumps({'dataVersion': version, 'items': search}, ensure_ascii=False,
                                                separators=(',', ':')), encoding='utf-8')
    # 問題セット：公開中の問題だけを残す
    ids = {e['id'] for e in index} | builtin_ids(content)
    cols = []
    for f in sorted((content / 'collections').glob('*.json')) if (content / 'collections').exists() else []:
        c = json.loads(f.read_text(encoding='utf-8'))
        if c.get('visibility', 'public') == 'private':
            continue
        items = [it for it in c['items'] if it['id'] in ids]
        if items:
            cols.append({k: v for k, v in {**c, 'items': items}.items() if k != 'schema'})
    cols.sort(key=lambda c: (c.get('order', 10 ** 6), c['id']))
    (out / 'collections.json').write_text(json.dumps({'dataVersion': version, 'collections': cols}, ensure_ascii=False,
                                                     separators=(',', ':')), encoding='utf-8')
    # 解法カード：カードの内容と、結びつく問題の ID（難易度の低い順）
    lv = {e['id']: e['lv'] for e in index}
    # よく一緒に結びつく解法（同じ問題に結びつく回数。5問以上のものを多い順に3つまで）
    co = {t['id']: {} for t in techs}
    for ms in links.values():
        for a in ms:
            for b in ms:
                if a != b:
                    co[a][b] = co[a].get(b, 0) + 1
    srt = lambda ids: sorted(ids, key=lambda i: (lv[i], i))
    tout = [{**{k: v for k, v in t.items() if k not in ('tags', 'weak', 'review', 'autoLink')},
             'status': TR.derived_status(t), 'reviewed': TR.rank(TR.derived_status(t)) >= TR.rank('physics-reviewed'),
             'aspects': TR.summary(t), **({'lastReviewed': TR.last_reviewed(t)} if TR.last_reviewed(t) else {}),
             **({'stale': TR.stale_fields(t)} if TR.stale_fields(t) else {}), 'ids': srt(tech_ids[t['id']]), 'main': srt(tech_main[t['id']]),
             'with': [[b, n] for b, n in sorted(co[t['id']].items(), key=lambda x: -x[1]) if n >= 5][:3]} for t in techs]
    write_diagrams(content, out, version, {e['id'] for e in index}, {t['id'] for t in techs})
    write_explanations(content, out, version, {e['id'] for e in index})
    write_learn(content, out, version)
    write_derivations(content, out, version, {e['id'] for e in index})
    (out / 'techniques.json').write_text(json.dumps({'dataVersion': version, 'groups': tdoc['groups'], 'kinds': tdoc.get('kinds', []),
                                                     'manual': sorted(manual), 'nomain': sorted(nomain), 'techniques': tout},
                                                    ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    return {'techniques': len(techs), 'tech_linked': len(links), 'tech_main': len({i for v in tech_main.values() for i in v}), 'bad_tech': bad_tech,
            'collections': len(cols), 'count': len(index), 'choice': sum(1 for e in index if e.get('ch')), 'fields': len(fields), 'hidden': hidden, 'auto': sum(1 for e in index if e.get('in')),
            'dataVersion': version, 'unknown': sorted(unknown), 'warn': list(WARN)}


def main():
    args = sys.argv[1:]
    if args and args[0] == '--check-x':   # data/x の整合だけを確かめる：--check-x [data] [content]
        errs = check_explanations_x(args[1] if len(args) > 1 else ROOT / 'data', args[2] if len(args) > 2 else ROOT / 'content')
        for e in errs:
            print('✗', e)
        print('data/x：整合しています' if not errs else f'data/x：{len(errs)} 件の不整合')
        sys.exit(1 if errs else 0)
    r = build(args[0] if args else ROOT / 'content', args[1] if len(args) > 1 else ROOT / 'data')
    print(f"{r['count']}問を書き出しました（{r['fields']}分野、入力して採点できる問題 {r['auto']}問、"
          f"非表示 {r['hidden']}問、dataVersion {r['dataVersion']}）")
    print(f"解法カード {r['techniques']}枚（結びつく問題 {r['tech_linked']}問・うち主な解法がある {r['tech_main']}問）")
    for b in r['bad_tech']:
        print('  解法の指定の誤り', b)
    if r['unknown']:
        print('文章中の未対応命令（名前だけ表示）:', ', '.join(r['unknown']))
    for w in r['warn'][:50]:
        print('  注意', w)


if __name__ == '__main__':
    main()
