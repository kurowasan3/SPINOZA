#!/usr/bin/env python3
"""配信用のフォルダ dist/ を作る（アプリが動くのに必要なファイルだけ）。

    python3 tools/build_dist.py            # dist/ を作り直す
    python3 tools/build_dist.py OUT        # 出力先を変える
    python3 tools/build_dist.py --commercial [OUT]   # 商用版：権利を確かめた問題だけ（既定の出力先 dist-commercial/）

リポジトリを非公開にしたあとは、GitHub Pages（リポジトリ全体が配信される）ではなく、
この dist/ だけを Cloudflare Pages などに置く。content/（正規データ）・tools/・tests/・docs/・supabase/ は配信しない。

入れるもの：index.html・privacy.html・terms.html・manifest.webmanifest・sw.js・css/・js/・vendor/・icons/・data/*.json・data/b/*.json・data/x/*.json・data/learn/**/*.json
足すもの　：_headers（セキュリティヘッダー。Cloudflare Pages・Netlify の書式）・robots.txt（検索・収集ツールに読ませない）
確かめること：sw.js の FILES がすべて揃っている、data/index.json の全問の本文がちょうど1つずつある（塊のハッシュも一致・前の形のファイルが残っていない）、配信してはいけないものが無い。
"""
import json
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_app_data as BA  # noqa: E402
ROOT = Path(__file__).resolve().parent.parent
PAGES = ['index.html', 'privacy.html', 'terms.html', 'manifest.webmanifest', 'sw.js']
DIRS = ['css', 'js', 'vendor', 'icons']
# 確認ワークベンチ（docs/SPINOZA_REVIEW_WORKFLOW.md）。通常版だけに入れる（アプリからはリンクしない・SW は保存しない）。商用版には入れない
REVIEW_DIR = 'review'
FORBIDDEN = ['content', 'tools', 'tests', 'docs', 'supabase', '.github', 'README.md', 'private']
# 商用版に出してよい権利（docs/SPINOZA_DATA_MODEL.md §6.3）。unverified・excluded・欠けているものは出さない
COMMERCIAL_RIGHTS = {'own', 'licensed', 'public-domain', 'cc-by'}


def commercial_content(content, dst):
    """content/ を dst に写し、商用に出せない問題を除く。問題セットからも除き、空になったセットは消す。
    戻り値：(残した問題数, 除いた問題数)"""
    content, dst = Path(content), Path(dst)
    shutil.copytree(content, dst)
    keep, drop = set(), 0
    for f in sorted((dst / 'problems').glob('*.json')):
        items = json.loads(f.read_text(encoding='utf-8'))
        ok = [p for p in items if f.name == 'builtin.json' or (p.get('provenance') or {}).get('rights') in COMMERCIAL_RIGHTS]
        drop += len(items) - len(ok)
        keep |= {p['id'] for p in ok}
        if ok:
            f.write_text(json.dumps(ok, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        else:
            f.unlink()
    for f in sorted((dst / 'collections').glob('*.json')) if (dst / 'collections').is_dir() else []:
        c = json.loads(f.read_text(encoding='utf-8'))
        c['items'] = [x for x in c.get('items', []) if x.get('id') in keep]
        if c['items']:
            f.write_text(json.dumps(c, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        else:
            f.unlink()
    return len(keep), drop


def supabase_origin():
    m = re.search(r"SUPABASE_URL\s*=\s*'([^']*)'", (ROOT / 'js' / 'config.js').read_text(encoding='utf-8'))
    url = (m.group(1) if m else '').rstrip('/')
    return re.match(r'https://[^/]+', url).group(0) if url else ''


def headers_text():
    supa = supabase_origin()
    # script-src の 'unsafe-eval'：js/parser.js の compile() が new Function で式を関数にするため（グラフ・採点）。
    # style-src の 'unsafe-inline'：画面の HTML と KaTeX が style 属性を使うため。
    csp = '; '.join([
        "default-src 'self'",
        "script-src 'self' 'unsafe-eval'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        f"connect-src 'self' {supa}".strip(),
        "manifest-src 'self'",
        "worker-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
    ])
    return f"""/*
  Content-Security-Policy: {csp}
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Robots-Tag: noindex, nofollow, noarchive

/sw.js
  Cache-Control: no-cache

/data/*
  Cache-Control: no-cache
"""


ROBOTS = """# SPINOZAのアプリ本体は検索・収集の対象にしない（利用規約 3. 禁止事項）
User-agent: *
Disallow: /
"""


def build(out, commercial=False):
    out = Path(out)
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    for f in PAGES:
        shutil.copy2(ROOT / f, out / f)
    for d in DIRS:
        shutil.copytree(ROOT / d, out / d, ignore=shutil.ignore_patterns('.*', '__pycache__'))
    if not commercial and (ROOT / REVIEW_DIR / 'data.json').exists():
        # 解説の下書きと新しい問題の確認画面（drafts.*）は配信しない：人の確認前の AI の下書き・答えの直しの案・アプリに入っていない AI 作成の新しい問題を含むので，手元で開くだけにする
        shutil.copytree(ROOT / REVIEW_DIR, out / REVIEW_DIR, ignore=shutil.ignore_patterns('.*', '__pycache__', 'drafts.*'))
    note = None
    if commercial:
        # 商用版：権利を確かめた問題だけで data/ を作り直す（元の data/ は使わない）
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            kept, dropped = commercial_content(ROOT / 'content', Path(tmp) / 'content')
            BA.build(Path(tmp) / 'content', out / 'data')
        note = f'商用版：{kept}問を入れ、権利が未確認などの {dropped}問を除きました'
    else:
        (out / 'data').mkdir()
        for f in sorted((ROOT / 'data').glob('*.json')):
            shutil.copy2(f, out / 'data' / f.name)
        for sub in ('b', 'x', 'learn', 'learn/lec', 'learn/cards', 'learn/der'):   # 本文の塊（v0.32〜）・構造化解説（v0.16〜、問題ごと）・講義（v0.20.2〜）
            if (ROOT / 'data' / sub).is_dir():
                (out / 'data' / sub).mkdir(parents=True)
                for f in sorted((ROOT / 'data' / sub).glob('*.json')):
                    shutil.copy2(f, out / 'data' / sub / f.name)
    (out / '_headers').write_text(headers_text(), encoding='utf-8')
    (out / 'robots.txt').write_text(ROBOTS, encoding='utf-8')
    r = check(out)
    if commercial:
        r['problems'] += commercial_leaks(out)
        if (out / REVIEW_DIR).exists():
            r['problems'].append('商用版に確認ワークベンチ review/ が入っている')
    r['note'] = note
    return r


def commercial_leaks(out):
    """商用版の data/ に、商用に出せない問題が1問も無いことを確かめる"""
    allowed = set()
    for f in (ROOT / 'content' / 'problems').glob('*.json'):
        for p in json.loads(f.read_text(encoding='utf-8')):
            if f.name == 'builtin.json' or (p.get('provenance') or {}).get('rights') in COMMERCIAL_RIGHTS:
                allowed.add(p['id'])
    idx = json.loads((Path(out) / 'data' / 'index.json').read_text(encoding='utf-8'))
    ids = [p['id'] for p in idx.get('problems', [])]
    bad = [i for i in ids if i not in allowed]
    return [f'商用版に権利を確かめていない問題 {len(bad)}問（例 {", ".join(bad[:5])}）'] if bad else []


def check(out):
    out = Path(out)
    bad = []
    sw = (out / 'sw.js').read_text(encoding='utf-8')
    files = re.findall(r'"([^"]+)"', sw[sw.index('const FILES'):sw.index('];', sw.index('const FILES'))])
    for f in files:
        if f != './' and not (out / f).exists():
            bad.append(f'sw.js の FILES にある {f} が dist に無い')
    # 一覧の全問の本文が dist にちょうど1つずつあり，塊のハッシュが一覧と合うこと（開発環境では動くのに dist に欠ける，を防ぐ）
    _, _, errs = BA.load_bodies_checked(out / 'data')
    bad += [f'dist/data：{x}' for x in errs]
    # 構造化解説（v0.17〜）：一覧と各ファイルのハッシュ・ファイルの過不足・content との一致（ずれていたら dist を作らない）
    bad += [f'dist/data/x：{x}' for x in BA.check_explanations_x(out / 'data', ROOT / 'content')]
    for f in FORBIDDEN:
        if (out / f).exists():
            bad.append(f'配信してはいけない {f} が入っている')
    for p in out.rglob('*'):
        if p.suffix in ('.xlsx', '.py', '.pyc', '.mjs', '.cjs', '.sql', '.md'):
            bad.append(f'配信してはいけない種類のファイル {p.relative_to(out)}')
    if 'Content-Security-Policy' not in (out / '_headers').read_text(encoding='utf-8'):
        bad.append('_headers に CSP が無い')
    n = sum(1 for p in out.rglob('*') if p.is_file())
    size = sum(p.stat().st_size for p in out.rglob('*') if p.is_file())
    return {'files': n, 'bytes': size, 'problems': bad}


if __name__ == '__main__':
    commercial = '--commercial' in sys.argv
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    out = args[0] if args else ROOT / ('dist-commercial' if commercial else 'dist')
    r = build(out, commercial)
    if r.get('note'):
        print(r['note'])
    for b in r['problems']:
        print('✗', b)
    print(f"dist：{r['files']}ファイル・{r['bytes'] / 1e6:.1f} MB → {out}")
    sys.exit(1 if r['problems'] else 0)
