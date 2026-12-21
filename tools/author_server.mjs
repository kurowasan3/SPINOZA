// 構造化解説の制作・確認環境（手元だけで動かす。配信用 dist/ には入らない）
//   node tools/author_server.mjs [--port 8790] [--content <content のディレクトリ>]
//   → http://127.0.0.1:8790/author/ を開く。127.0.0.1 だけで待ち受ける（ほかの機械からは開けない）
//
// できること
//   ・解説の一覧（確認の状態つき）・問題文と答えの表示（権利の状態は読むだけ）
//   ・編集しながらの検査（アプリと同じ js/explain/validate.js）と、アプリと同じ描画でのプレビュー（ブラウザの側）
//   ・新しく作る：骨組み（author/templates.js）を private/drafts/explanations/ に下書きとして置く（「【要記入】」が残るうちは公開できない）
//   ・保存：検査に通ったものだけ content/explanations/<問題ID>.json に書く。通らないものは private/drafts/explanations/ に
//     「下書き」として置ける（private/ は公開しない）
//   ・人の確認：人が名前を入れ「全ブロックを読んだ」に印を付けたときだけ human-checked にする。取り消しもできる。
//     一部の項目だけ確かめたときは、途中経過（progress）として記録に残す（確認の状態は変えない。v0.17.6〜）。
//     記録は content/explanation_review_log.jsonl に 1 行ずつ足す（消さない）
//
// 守ること（サーバーの側で強制する）
//   ・保存では確認の状態（review）を変えない。編集画面から送られた review は使わず、ファイルにあるものを残す。
//     新しい解説は必ず ai-draft・human=null で始まる
//   ・人の確認済みの解説の中身を変えて保存するときは、確認を外して ai-draft に戻すことを明示（resetReview）しないと保存しない
//   ・人の確認は、検査の誤りが 0 で、画面で読んだ中身（ハッシュ）がファイルと同じときだけ
//   ・ほかの人（別のタブ）が先に保存していたら上書きしない（base のハッシュが違えば 409）
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, appendFileSync, statSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join, dirname, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateExplanation, texErrors } from '../js/explain/validate.js';
import { MODELS } from '../js/phys/models.js';
import { skeleton } from '../author/templates.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const katex = require(join(ROOT, 'vendor', 'katex.min.js'));
const PID = /^[A-Z]{2}-\d{2}-\d{3}$/;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
// 静的に出してよい場所（content/ や private/ はここからは出さない。中身は API を通して必要な分だけ）
const STATIC = ['author/', 'js/', 'css/', 'vendor/', 'data/index.json', 'data/diagrams.json'];

export const formatJSON = (x) => JSON.stringify(x, null, 1) + '\n';
export const hashText = (t) => createHash('sha1').update(t).digest('hex').slice(0, 12);
// 確認の状態を除いた中身（確認したものと同じかを比べる）
const bodyOf = (ex) => JSON.stringify({ ...ex, review: undefined, version: undefined });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function createAuthorServer({ root = ROOT, content = join(ROOT, 'content'), privateDir = join(ROOT, 'private') } = {}) {
  const exDir = join(content, 'explanations');
  const draftDir = join(privateDir, 'drafts', 'explanations');
  const logFile = join(content, 'explanation_review_log.jsonl');
  const schema = JSON.parse(readFileSync(join(content, 'schema', 'explanation.schema.json'), 'utf8'));
  const index = JSON.parse(readFileSync(join(root, 'data', 'index.json'), 'utf8'));
  const entry = new Map(index.problems.map(p => [p.id, p]));
  const fieldName = Object.fromEntries(index.fields.map(f => [f.key, `${f.subject}・${f.name}`]));
  const dg = existsSync(join(content, 'diagrams.json')) ? JSON.parse(readFileSync(join(content, 'diagrams.json'), 'utf8')) : { diagrams: [] };
  const ctx = {
    schema, problemIds: new Set(entry.keys()), diagramIds: new Set(dg.diagrams.map(d => d.id)),
    models: Object.fromEntries(MODELS.map(m => [m.id, { params: m.params.map(p => p.key), state: m.state.map(s => s.key) }])),
  };
  let provenance = null;   // 問題の権利の状態（読むだけ）
  const problemMeta = (pid) => {
    if (!provenance) {
      provenance = new Map();
      const pd = join(content, 'problems');
      if (existsSync(pd)) for (const f of readdirSync(pd).filter(x => x.endsWith('.json'))) {
        for (const p of JSON.parse(readFileSync(join(pd, f), 'utf8'))) provenance.set(p.id, { origin: p.provenance && p.provenance.origin, rights: p.rights || (p.provenance && p.provenance.rights) || null });
      }
    }
    return provenance.get(pid) || null;
  };
  const body = (pid) => {
    const b = index.bodies, e = entry.get(pid);
    if (!b || !e) return null;
    const m = /^(.+)-(\d+)$/.exec(pid);
    const key = m ? `${m[1]}-${Math.floor(+m[2] / b.size)}` : `_${e.f}`;
    const f = join(root, 'data', b.dir || 'b', key + '.json');
    return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8'))[pid] || null : null;
  };
  const fileOf = (pid) => join(exDir, pid + '.json');
  const readEx = (pid) => { const f = fileOf(pid); if (!existsSync(f)) return null; const text = readFileSync(f, 'utf8'); return { text, hash: hashText(text), ex: JSON.parse(text) }; };
  const check = (ex, pid) => {
    const errs = validateExplanation(ex, schema, { ...ctx, fileName: pid + '.json' });
    if (!errs.length) errs.push(...texErrors(ex, katex).errors);
    return errs;
  };
  const log = (rec) => appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), ...rec }) + '\n');

  const api = {
    'GET /api/explanations': () => {
      const items = existsSync(exDir) ? readdirSync(exDir).filter(f => f.endsWith('.json')).sort().map(f => {
        const pid = f.replace(/\.json$/, '');
        try {
          const { ex, hash } = readEx(pid);
          const r = ex.review || {};
          return { pid, title: ex.title || '', status: r.status, author: r.author, human: r.human || null, version: ex.version, blocks: (ex.blocks || []).length, errors: check(ex, pid).length, hash, draft: existsSync(join(draftDir, f)) };
        } catch (e) { return { pid, title: '', status: 'broken', errors: 1, error: String(e.message) }; }
      }) : [];
      const drafts = existsSync(draftDir) ? readdirSync(draftDir).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, '')).filter(p => !existsSync(fileOf(p))) : [];
      return [200, { items, drafts }];
    },
    'GET /api/problem': (q) => {
      const pid = q.get('pid');
      if (!PID.test(pid || '') || !entry.has(pid)) return [404, { error: `問題 ${pid} がありません` }];
      const e = entry.get(pid), b = body(pid);
      return [200, { pid, field: fieldName[e.f] || e.f, theme: e.th || '', q: b ? b.q : null, a: b ? b.a : null, s: b ? b.s || null : null, meta: problemMeta(pid) }];
    },
    'GET /api/explanation': (q) => {
      const pid = q.get('pid');
      if (!PID.test(pid || '')) return [400, { error: '問題 ID の形が違います' }];
      const cur = readEx(pid);
      const df = join(draftDir, pid + '.json');
      const draft = existsSync(df) ? readFileSync(df, 'utf8') : null;
      if (!cur) return draft ? [200, { pid, text: draft, hash: null, draftOnly: true, errors: [] }] : [404, { error: 'まだ解説がありません' }];
      return [200, { pid, text: cur.text, hash: cur.hash, errors: check(cur.ex, pid), draft }];
    },
    // 制作画面で検査に使うもの（スキーマ・物理図の ID・ワークベンチのモデル）
    'GET /api/context': () => [200, { schema, diagramIds: [...ctx.diagramIds], models: ctx.models }],
    // 新しく作る：骨組み（テンプレート）から。「【要記入】」が残っているうちは content/ に入らないので、下書き（private/）に置く
    'POST /api/new': (q, d) => {
      const pid = d.pid;
      if (!PID.test(pid || '') || !entry.has(pid)) return [404, { error: `問題 ${pid} がありません` }];
      if (existsSync(fileOf(pid))) return [409, { error: 'この問題の解説はもうあります' }];
      const author = String(d.author || '').trim();
      if (!author) return [400, { error: '作成者（author）を入れてください。AI が書いた場合は「AI（モデル名）」のように' }];
      const df = join(draftDir, pid + '.json');
      if (existsSync(df) && readFileSync(df, 'utf8').trim()) return [409, { error: 'この問題の下書きがもうあります（一覧の「下書き」から開いてください）' }];
      const text = formatJSON(skeleton(pid, entry.get(pid).th || '', author));
      mkdirSync(draftDir, { recursive: true });
      writeFileSync(df, text);
      return [200, { pid, text, hash: null }];
    },
    // 保存：検査に通ったものだけ。確認の状態はファイルのものを残す
    'POST /api/save': (q, d) => {
      const pid = d.pid;
      if (!PID.test(pid || '')) return [400, { error: '問題 ID の形が違います' }];
      let ex;
      try { ex = JSON.parse(d.text); } catch (e) { return [422, { error: `JSON が読めません：${e.message}`, errors: [{ path: '$', msg: e.message }] }]; }
      if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return [422, { error: '解説はオブジェクトでなければなりません', errors: [{ path: '$', msg: 'オブジェクトではありません' }] }];
      const cur = readEx(pid);
      if (!cur) {   // はじめての保存（下書きから）：確認の状態は必ず ai-draft・human=null
        if (d.base !== null) return [409, { error: 'ファイルが見つかりません（消されたか、名前が変わった）。読み直してください' }];
        if (!entry.has(pid)) return [404, { error: `問題 ${pid} がありません` }];
        const author = ex.review && typeof ex.review.author === 'string' && ex.review.author.trim() ? ex.review.author : '';
        ex.review = { status: 'ai-draft', author, human: null };
        ex.version = 1;
        const errs = check(ex, pid);
        if (errs.length) return [422, { error: `検査の誤りが ${errs.length} 件あるので保存しませんでした（下書きとしてなら置けます）`, errors: errs }];
        mkdirSync(exDir, { recursive: true });
        const text = formatJSON(ex);
        writeFileSync(fileOf(pid), text);
        log({ pid, action: 'create', author });
        const df = join(draftDir, pid + '.json');
        if (existsSync(df)) renameSync(df, join(draftDir, `${pid}.saved-${Date.now()}.bak`));
        return [200, { pid, text, hash: hashText(text), version: 1, created: true }];
      }
      if (d.base !== cur.hash) return [409, { error: 'ファイルが、開いたあとで変わっています（別のタブか、手で編集した）。読み直してから保存してください', hash: cur.hash }];
      const changed = bodyOf(ex) !== bodyOf(cur.ex);
      let review = cur.ex.review;
      if (changed && review && review.status === 'human-checked') {
        if (!d.resetReview) return [409, { error: `この解説は ${review.human.by} さんが確認済みです。中身を変えると確認を外して「確認待ち」に戻します。よければもう一度、確認を外して保存してください`, needReset: true }];
        review = { ...review, status: 'ai-draft', human: null };
      }
      ex.review = review;   // 送られてきた review は使わない
      ex.version = (cur.ex.version || 1) + (changed ? 1 : 0);
      const errs = check(ex, pid);
      if (errs.length) return [422, { error: `検査の誤りが ${errs.length} 件あるので保存しませんでした（下書きとしてなら置けます）`, errors: errs }];
      const text = formatJSON(ex);
      if (text === cur.text) return [200, { pid, text, hash: cur.hash, unchanged: true }];
      writeFileSync(fileOf(pid), text);
      if (changed && cur.ex.review && cur.ex.review.status === 'human-checked') log({ pid, action: 'revoke-by-edit', was: cur.ex.review.human });
      const df = join(draftDir, pid + '.json');
      if (existsSync(df)) renameSync(df, join(draftDir, `${pid}.saved-${Date.now()}.bak`));   // 保存できたら下書きは消さずに脇へ
      return [200, { pid, text, hash: hashText(text), version: ex.version }];
    },
    // 下書き：検査に通らなくても置ける（private/ の中。公開しない・アプリは読まない）
    'POST /api/draft': (q, d) => {
      const pid = d.pid;
      if (!PID.test(pid || '')) return [400, { error: '問題 ID の形が違います' }];
      if (typeof d.text !== 'string' || d.text.length > 2_000_000) return [400, { error: '下書きが空か、大きすぎます' }];
      mkdirSync(draftDir, { recursive: true });
      writeFileSync(join(draftDir, pid + '.json'), d.text);
      return [200, { pid, saved: true }];
    },
    // 人の確認：人が名前を入れ、全ブロックを読んだと印を付けたときだけ
    'POST /api/review': (q, d) => {
      const pid = d.pid;
      const cur = PID.test(pid || '') && readEx(pid);
      if (!cur) return [404, { error: '解説がありません' }];
      if (d.hash !== cur.hash) return [409, { error: '画面で読んだものとファイルが違います。読み直してから確認してください', hash: cur.hash }];
      const ex = cur.ex;
      if (d.action === 'check') {
        const by = String(d.by || '').trim();
        if (!by) return [400, { error: '確認した人の名前を入れてください' }];
        if (/^(ai|claude|gpt|chatgpt|gemini|bot)\b|ＡＩ|（AI|\(AI/i.test(by)) return [400, { error: 'AI の確認を人の確認として記録することはできません' }];
        if (d.confirm !== true) return [400, { error: '「全ブロックを読み、式・図・グラフの数値を確かめた」に印を付けてください' }];
        if (ex.review.status === 'human-checked') return [409, { error: 'もう確認済みです' }];
        const errs = check(ex, pid);
        if (errs.length) return [422, { error: `検査の誤りが ${errs.length} 件あるので確認済みにできません`, errors: errs }];
        const note = String(d.note || '').trim();
        ex.review = { ...ex.review, status: 'human-checked', human: { by, at: today(), ...(note ? { note } : {}) } };
        log({ pid, action: 'check', by, note, version: ex.version, hash: cur.hash });
      } else if (d.action === 'progress') {
        // 確認の途中経過（v0.17.6〜）：確かめた項目と、まだの項目を記録に残すだけ。確認の状態は変えない（ファイルも書かない）。
        //   全項目を確かめるまでは確認済みにしない、という決まりのため。全部そろったら check で確認済みにする
        const by = String(d.by || '').trim();
        if (!by) return [400, { error: '確認した人の名前を入れてください' }];
        if (/^(ai|claude|gpt|chatgpt|gemini|bot)\b|ＡＩ|（AI|\(AI/i.test(by)) return [400, { error: 'AI の確認を人の確認として記録することはできません' }];
        const list = (v) => (Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : []);
        const done = list(d.done), pending = list(d.pending);
        if (!done.length) return [400, { error: '確かめた項目（done）を 1 つ以上入れてください' }];
        if (!pending.length) return [400, { error: 'まだの項目が無いなら、途中経過ではなく確認（check）で記録してください' }];
        if (ex.review.status === 'human-checked') return [409, { error: 'もう確認済みです' }];
        log({ pid, action: 'progress', by, done, pending, note: String(d.note || '').trim(), version: ex.version, hash: cur.hash });
        return [200, { pid, text: cur.text, hash: cur.hash, review: ex.review, progress: { done, pending } }];
      } else if (d.action === 'revoke') {
        if (ex.review.status !== 'human-checked') return [409, { error: '確認済みではありません' }];
        const by = String(d.by || '').trim();
        if (!by) return [400, { error: '取り消す人の名前を入れてください' }];
        log({ pid, action: 'revoke', by, was: ex.review.human, note: String(d.note || '') });
        ex.review = { ...ex.review, status: 'ai-draft', human: null };
      } else return [400, { error: 'action は check・progress・revoke のどれか' }];
      const text = formatJSON(ex);
      writeFileSync(fileOf(pid), text);
      return [200, { pid, text, hash: hashText(text), review: ex.review }];
    },
  };

  return http.createServer((req, res) => {
    const send = (code, obj, type = 'application/json; charset=utf-8') => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(typeof obj === 'string' || Buffer.isBuffer(obj) ? obj : JSON.stringify(obj));
    };
    const url = new URL(req.url, 'http://127.0.0.1');
    const route = api[`${req.method} ${url.pathname}`];
    if (route) {
      // 別のサイトのページからの書き込みを断る（ブラウザは Origin を付ける）
      const origin = req.headers.origin;
      if (req.method === 'POST' && origin && new URL(origin).host !== req.headers.host) return send(403, { error: '別のサイトからの書き込みは受け付けません' });
      if (req.method === 'POST' && !String(req.headers['content-type'] || '').startsWith('application/json')) return send(415, { error: 'JSON で送ってください' });
      let raw = '';
      req.on('data', c => { raw += c; if (raw.length > 4_000_000) req.destroy(); });
      req.on('end', () => {
        try {
          const d = req.method === 'POST' ? JSON.parse(raw || '{}') : {};
          const [code, obj] = route(url.searchParams, d);
          send(code, obj);
        } catch (e) { send(500, { error: String(e.message) }); }
      });
      return;
    }
    if (req.method !== 'GET') return send(405, { error: 'GET だけ' });
    let p = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (p === '' ) { res.writeHead(302, { Location: '/author/' }); return res.end(); }
    if (p.endsWith('/')) p += 'index.html';
    const full = normalize(join(root, p));
    if (!full.startsWith(root + sep) || !STATIC.some(s => p === s || p.startsWith(s)) || !existsSync(full) || !statSync(full).isFile()) return send(404, 'not found', 'text/plain; charset=utf-8');
    send(200, readFileSync(full), TYPES[extname(full)] || 'application/octet-stream');
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (k, def) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : def; };
  const port = +arg('--port', 8790);
  const srv = createAuthorServer({ content: arg('--content', join(ROOT, 'content')) });
  srv.listen(port, '127.0.0.1', () => console.log(`構造化解説の制作・確認：http://127.0.0.1:${port}/author/  （止めるには Ctrl+C）`));
}
