// 構造化解説（spinoza.explanation/1）の検査
//   1. JSON Schema（content/schema/explanation.schema.json）の部分集合を検査する小さな検査器（依存ライブラリなし）：
//      type・const・enum・required・properties・additionalProperties・items・minItems・maxItems・minLength・pattern・
//      minimum・maximum・oneOf・$ref（#/$defs/…）。x-discriminator は oneOf の枝を type（図の要素は kind）で選ぶ拡張で、
//      誤りの場所を正確に言うために使う（標準の検査器は無視する）
//   2. スキーマでは書けない意味の検査：ID の一意性、確認の状態、式が読めて有限の値を出すこと、参照先（物理図・モデル・問題）の存在
import { parse, compile, freeVars } from '../parser.js';
import { cycleProblems } from './physfig.js';

export const FILE_VERSION = '0.16.0';
export const PLACEHOLDER = '【要記入】';

const typeOf = (v) => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
const typeOk = (v, t) => (Array.isArray(t) ? t : [t]).some(x => x === typeOf(v) || (x === 'number' && typeof v === 'number' && Number.isFinite(v)));

export function validateSchema(value, schema, root = schema, path = '$') {
  const errs = [];
  const err = (p, m) => errs.push({ path: p, msg: m });
  const walk = (v, s, p) => {
    if (s.$ref) { const name = s.$ref.replace('#/$defs/', ''); return walk(v, root.$defs[name], p); }
    if (s.type && !typeOk(v, s.type)) return err(p, `型が違います（期待 ${[].concat(s.type).join('|')}、実際 ${typeOf(v)}）`);
    if ('const' in s && v !== s.const) return err(p, `値は ${JSON.stringify(s.const)} でなければなりません`);
    if (s.enum && !s.enum.includes(v)) return err(p, `値 ${JSON.stringify(v)} は ${s.enum.map(x => JSON.stringify(x)).join('・')} のどれかでなければなりません`);
    if (typeof v === 'string') {
      if (s.minLength != null && v.length < s.minLength) err(p, '空の文字列です');
      if (s.pattern && !new RegExp(s.pattern).test(v)) err(p, `形が違います（${s.pattern}）`);
    }
    if (typeof v === 'number') {
      if (s.minimum != null && v < s.minimum) err(p, `${s.minimum} 以上にしてください`);
      if (s.maximum != null && v > s.maximum) err(p, `${s.maximum} 以下にしてください`);
    }
    if (Array.isArray(v)) {
      if (s.minItems != null && v.length < s.minItems) err(p, `要素が ${s.minItems} 個以上必要です`);
      if (s.maxItems != null && v.length > s.maxItems) err(p, `要素は ${s.maxItems} 個までです`);
      if (s.items) v.forEach((x, i) => walk(x, s.items, `${p}[${i}]`));
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const r of s.required || []) if (!(r in v)) err(p, `「${r}」がありません`);
      const props = s.properties || {};
      for (const [k, x] of Object.entries(v)) {
        if (props[k]) walk(x, props[k], `${p}.${k}`);
        else if (s.additionalProperties === false) err(`${p}.${k}`, `知らない項目「${k}」です`);
        else if (s.additionalProperties && typeof s.additionalProperties === 'object') walk(x, s.additionalProperties, `${p}.${k}`);
      }
    }
    if (s.oneOf) {
      const disc = s['x-discriminator'];
      if (disc && v && typeof v === 'object') {
        const branch = s.oneOf.find(b => b.properties && b.properties[disc] && b.properties[disc].const === v[disc]);
        if (!branch) return err(p, `未対応の${disc === 'type' ? 'ブロック' : '図の要素'}「${v[disc]}」です（この版の解説スキーマに無い）`);
        return walk(v, branch, `${p}<${v[disc]}>`);
      }
      const ok = s.oneOf.filter(b => validateSchema(v, b, root, p).length === 0).length;
      if (ok !== 1) err(p, ok === 0 ? 'どの形にも当てはまりません' : '複数の形に当てはまります（どれか一つにしてください）');
    }
  };
  walk(value, schema, path);
  return errs;
}

// 式 fn（変数 x と params）が読めて、範囲の中で有限の値を出すか
function checkFn(src, params, range, vars = ['x', 't']) {
  let ast;
  try { ast = parse(src); } catch (e) { return `式「${src}」が読めません：${e.message}`; }
  const free = [...freeVars(ast)].filter(v => !vars.includes(v) && !(params && v in params));
  if (free.length) return `式「${src}」に値の決まっていない文字があります：${free.join('、')}`;
  if (range) {
    const f = compile(ast);
    let finite = 0;
    for (let i = 0; i <= 20; i++) { const x = range[0] + (range[1] - range[0]) * i / 20; const y = f({ ...(params || {}), x, t: x }); if (Number.isFinite(y)) finite++; }
    if (finite < 11) return `式「${src}」が範囲の大半で有限の値になりません`;
  }
  return null;
}

// 意味の検査。ctx：{ problemIds: Set, diagramIds: Set, models: { id: { params: [keys], state: [keys] } }, fileName }
export function validateSemantics(ex, ctx = {}) {
  const errs = [];
  const err = (p, m) => errs.push({ path: p, msg: m });
  if (!ex || !Array.isArray(ex.blocks)) return errs;
  if (ctx.problemIds && !ctx.problemIds.has(ex.problemId)) err('$.problemId', `問題 ${ex.problemId} がありません`);
  if (ctx.fileName && ctx.fileName !== `${ex.problemId}.json`) err('$.problemId', `ファイル名（${ctx.fileName}）と問題 ID が合いません`);
  const r = ex.review || {};
  if (r.status === 'human-checked' && !r.human) err('$.review', '人の確認の記録（human）が無いのに「human-checked」になっています');
  if (r.status === 'ai-draft' && r.human) err('$.review', '人の確認の記録があるのに「ai-draft」のままです');
  // テンプレートの「【要記入】」が残っていたら公開しない（制作画面では下書きとしてだけ置ける）
  const todo = [];
  const walkStr = (v, p) => { if (typeof v === 'string') { if (v.includes(PLACEHOLDER)) todo.push(p); } else if (Array.isArray(v)) v.forEach((x, k) => walkStr(x, `${p}[${k}]`)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walkStr(x, `${p}.${k}`); };
  walkStr(ex, '$');
  for (const p of todo) err(p, `まだ書いていないところ（${PLACEHOLDER}）があります`);
  const seen = new Set();
  ex.blocks.forEach((b, i) => {
    const p = `$.blocks[${i}]`;
    if (b.id) { if (seen.has(b.id)) err(`${p}.id`, `ID「${b.id}」が重複しています`); seen.add(b.id); }
    if (b.type === 'graph') (b.series || []).forEach((s, j) => {
      if (s.fn) { const m = checkFn(s.fn, s.params, s.x); if (m) err(`${p}.series[${j}]`, m); }
      if (s.x && !(s.x[1] > s.x[0])) err(`${p}.series[${j}].x`, '範囲は [小さい値, 大きい値] にしてください');
      if (s.data && s.data.x.length !== s.data.y.length) err(`${p}.series[${j}].data`, 'x と y の個数が違います');
    });
    if (b.type === 'graph') for (const ax of ['xAxis', 'yAxis']) if (b[ax] && b[ax].min != null && b[ax].max != null && !(b[ax].max > b[ax].min)) err(`${p}.${ax}`, '軸の範囲が逆です');
    if (b.type === 'diagram' && b.ref && ctx.diagramIds && !ctx.diagramIds.has(b.ref)) err(`${p}.ref`, `物理図「${b.ref}」がありません`);
    if (b.type === 'diagram' && b.figure) {
      const v = b.figure.view || [];
      if (!(v[1] > v[0] && v[3] > v[2])) err(`${p}.figure.view`, 'view は [xmin, xmax, ymin, ymax] で、xmax > xmin、ymax > ymin にしてください');
      (b.figure.items || []).forEach((it, j) => {
        const q = `${p}.figure.items[${j}]`;
        if (it.kind === 'vector' && !it.to && !it.d) err(q, 'ベクトルには終点 to か成分 d が必要です');
        if (it.kind === 'curve') {
          if (it.param) { for (const k of ['fx', 'fy']) { if (!it[k]) err(q, `媒介変数の曲線には ${k} が必要です`); else { const m = checkFn(it[k], it.params, it.x, ['t']); if (m) err(q, m); } } }
          else if (!it.fn || !it.x) err(q, '曲線には fn と x が必要です');
          else { const m = checkFn(it.fn, it.params, it.x); if (m) err(q, m); }
        }
        // v0.16 の部品
        if ((it.kind === 'charge' && it.q === 0) || ((it.kind === 'fieldlines' || it.kind === 'equipotential') && it.charges.some(c => c.q === 0))) err(q, '電荷 q が 0 です');
        if (it.kind === 'fieldlines' || it.kind === 'equipotential') {
          const at = it.charges.map(c => c.at.join(','));
          if (new Set(at).size !== at.length) err(q, '同じ位置に電荷が 2 つあります');
        }
        if ((it.kind === 'fieldlines' || it.kind === 'equipotential') && it.region && !(it.region[0] < it.region[1] && it.region[2] < it.region[3])) err(q, '描く範囲 region は [xmin, xmax, ymin, ymax] の順で、min < max にしてください');
        if (it.kind === 'element' && it.from[0] === it.to[0] && it.from[1] === it.to[1]) err(q, '素子の両端（from・to）が同じ点です');
        if (it.kind === 'cycle') for (const m of cycleProblems(it)) err(q, m);
        if (it.kind === 'cycle' && it.names && it.names.length !== it.states.length) err(q, `状態の名前（names）は状態と同じ ${it.states.length} 個にしてください`);
        if (it.kind === 'lens' && it.f === 0) err(q, 'レンズの焦点距離 f が 0 です');
        if (it.kind === 'ray') {
          if (it.slope == null && !it.through) err(q, '光線には初めの傾き slope か、通る点 through が必要です');
          if (it.through && it.through[0] === it.from[0]) err(q, '通る点 through が出発点の真上・真下です（傾きが決まりません）');
          if (!(it.until > it.from[0])) err(q, '光線は左から右へ：until は出発点の x より大きくしてください');
          if ((it.lenses || []).some(L => L.f === 0)) err(q, 'レンズの焦点距離 f が 0 です');
        }
      });
    }
    if (b.type === 'simulation' && ctx.models) {
      const m = ctx.models[b.model];
      if (!m) err(`${p}.model`, `ワークベンチのモデル「${b.model}」がありません`);
      else {
        for (const k of Object.keys(b.params || {})) if (!m.params.includes(k)) err(`${p}.params.${k}`, `モデル ${b.model} にパラメータ「${k}」がありません`);
        for (const k of Object.keys(b.init || {})) if (!m.state.map(s => s + '0').includes(k)) err(`${p}.init.${k}`, `モデル ${b.model} に初期条件「${k}」がありません（${m.state.map(s => s + '0').join('・')}）`);
      }
    }
  });
  return errs;
}

export function validateExplanation(ex, schema, ctx = {}) {
  const e1 = validateSchema(ex, schema);
  return e1.length ? e1 : validateSemantics(ex, ctx);
}

// 表示の側で使う：既知のブロックの型（未対応の型は安全に飛ばす）
export const KNOWN_BLOCKS = new Set(['section', 'paragraph', 'intuition', 'prerequisite', 'formula', 'derivation', 'calculation', 'diagram', 'graph', 'table', 'why', 'check', 'pitfall', 'summary', 'simulation', 'reference']);

// ---------------------------------------------------------------- 学習コンテンツ（講義・学習カード・導出）のブロック（v0.20.1〜）
//   構造化解説の 16 種に 9 種を足す（content/schema/learn.schema.json）。構造化解説そのものは 16 種のまま（KNOWN_BLOCKS は変えない）。
//   calc（計算パネル）は v0.20.5 から表示する（記号微分 js/calc/diff.js）
export const LEARN_NEW_BLOCKS = ['definition', 'theorem', 'approximation', 'example', 'aside', 'card', 'quiz', 'plot', 'calc'];
export const LEARN_BLOCKS = new Set([...KNOWN_BLOCKS, ...LEARN_NEW_BLOCKS]);

// ブロックの並び（aside の中も）を [ブロック, 場所] の平らな列に
export function flatBlocks(blocks, base = '$.blocks') {
  const out = [];
  (blocks || []).forEach((b, i) => {
    const p = `${base}[${i}]`;
    out.push([b, p]);
    if (b && b.type === 'aside') out.push(...flatBlocks(b.blocks, `${p}.blocks`));
  });
  return out;
}

// 学習コンテンツのブロックの意味の検査。ctx：構造化解説と同じもの＋任意で { cardIds, derivationIds, lectureIds, goalIds: Set, analyze: graph.js の analyzeFlat, parseSpec: answer.js の parseSpec }
export function validateLearnBlocks(blocks, ctx = {}, base = '$.blocks') {
  const errs = [];
  const err = (p, m) => errs.push({ path: p, msg: m });
  const seen = new Set();
  for (const [b, p] of flatBlocks(blocks, base)) {
    if (!b || typeof b !== 'object') continue;
    if (b.id) { if (seen.has(b.id)) err(`${p}.id`, `ID「${b.id}」が重複しています`); seen.add(b.id); }
    // 16 種の検査は構造化解説と同じものを使う（場所だけ付け替える）
    if (KNOWN_BLOCKS.has(b.type)) {
      const { problemIds, fileName, ...rest } = ctx;
      for (const e of validateSemantics({ blocks: [b] }, rest)) err(e.path.replace('$.blocks[0]', p), e.msg);
      continue;
    }
    const todo = [];
    const walkStr = (v, q) => { if (typeof v === 'string') { if (v.includes(PLACEHOLDER)) todo.push(q); } else if (Array.isArray(v)) v.forEach((x, k) => walkStr(x, `${q}[${k}]`)); else if (v && typeof v === 'object' && v !== b.blocks) for (const [k, x] of Object.entries(v)) if (k !== 'blocks') walkStr(x, `${q}.${k}`); };
    walkStr(b, p);
    for (const q of todo) err(q, `まだ書いていないところ（${PLACEHOLDER}）があります`);
    if (b.type === 'aside') (b.blocks || []).forEach((c, j) => { if (c && c.type === 'aside') err(`${p}.blocks[${j}]`, '補足（aside）の中に補足は入れられません'); });
    if (b.type === 'card' && ctx.cardIds && !ctx.cardIds.has(b.ref)) err(`${p}.ref`, `カード「${b.ref}」がありません`);
    if (b.type === 'theorem' && b.proof) {
      if (b.proof.derivation && ctx.derivationIds && !ctx.derivationIds.has(b.proof.derivation)) err(`${p}.proof.derivation`, `導出「${b.proof.derivation}」がありません`);
      if (b.proof.lecture && ctx.lectureIds && !ctx.lectureIds.has(b.proof.lecture)) err(`${p}.proof.lecture`, `講義「${b.proof.lecture}」がありません`);
      if (!b.proof.derivation && !b.proof.lecture && !b.proof.text) err(`${p}.proof`, '証明（proof）には derivation・lecture・text のどれかが要ります');
    }
    if (b.type === 'quiz') {
      if (b.goal && ctx.goalIds && !ctx.goalIds.has(b.goal)) err(`${p}.goal`, `学習目標「${b.goal}」がありません`);
      if (b.form === 'choice') {
        if (!Array.isArray(b.choices)) err(`${p}.choices`, '4 択などの選択肢（choices）が要ります');
        else if (!(Number.isInteger(b.answer) && b.answer >= 0 && b.answer < b.choices.length)) err(`${p}.answer`, `答えは選択肢の番号（0〜${b.choices.length - 1}）にしてください`);
        else if (new Set(b.choices).size !== b.choices.length) err(`${p}.choices`, '同じ選択肢が 2 つあります');
      } else {
        if (b.choices) err(`${p}.choices`, `${b.form === 'truefalse' ? '正誤' : '式の入力'}の問いに選択肢は要りません`);
        if (b.form === 'truefalse' && typeof b.answer !== 'boolean') err(`${p}.answer`, '正誤の問いの答えは true か false にしてください');
        if (b.form === 'expr') {
          if (typeof b.answer !== 'string') err(`${p}.answer`, '式の入力の答えは文字列（問題の答えと同じ書き方）にしてください');
          else if (ctx.parseSpec) {
            let spec = null; try { spec = ctx.parseSpec(b.answer); } catch (e) { /* 下で誤り */ }
            const fields = spec ? spec.parts.flatMap(x => x.fields) : [];
            if (fields.length !== 1 || fields[0].kind === 'self') err(`${p}.answer`, '式の入力の答えは、自動で採点できる答えを 1 つだけにしてください');
          }
        }
      }
    }
    if (b.type === 'plot') {
      const v = b.view || [];
      if (!(v[1] > v[0] && v[3] > v[2])) err(`${p}.view`, 'view は [xmin, xmax, ymin, ymax] で、xmax > xmin、ymax > ymin にしてください');
      for (const [k, a] of Object.entries(b.params || {})) {
        const [val, lo, hi] = a;
        if (!(hi > lo)) err(`${p}.params.${k}`, `スライダー ${k} の範囲が逆か幅がありません（[値, 最小, 最大(, 刻み)]）`);
        else if (!(val >= lo && val <= hi)) err(`${p}.params.${k}`, `スライダー ${k} の初めの値が範囲の外です`);
        if (a.length === 4 && !(a[3] > 0)) err(`${p}.params.${k}`, `スライダー ${k} の刻みは正の数にしてください`);
      }
      if (ctx.analyze) {
        const res = ctx.analyze(b.exprs);
        const params = new Set();
        res.forEach((r, j) => {
          if (r.error || !r.a) err(`${p}.exprs[${j}]`, `式「${b.exprs[j]}」が描けません${r.error ? `：${r.error}` : ''}`);
          else { if (r.a.kind === 'param') params.add(r.a.name); else for (const q of r.a.params || []) params.add(q); }
        });
        const defined = new Set([...Object.keys(b.params || {}), ...res.filter(r => r.a && r.a.kind === 'param').map(r => r.a.name)]);
        for (const q of params) if (!defined.has(q)) err(`${p}.params`, `式の文字「${q}」にスライダー（params）か「${q}=…」の行がありません`);
      }
    }
    if (b.type === 'calc' && ctx.models && b.model && !ctx.models[b.model]) err(`${p}.model`, `ワークベンチのモデル「${b.model}」がありません`);
    if (b.type === 'calc' && b.op === 'integrate') {
      const s = splitIntegral(b.input);
      if (!s) err(`${p}.input`, '定積分は「f(x) @ a..b」の形で書きます');
      else if (ctx.integrate) {
        try { const r = ctx.integrate(s.f, s.lo, s.hi); if (!r.ok) err(`${p}.input`, `積分の値を出せません：${r.reason || ''}`); }
        catch (e) { err(`${p}.input`, `計算できません：${e.message}`); }
      }
    }
    if (b.type === 'calc' && b.op === 'eigen' && ctx.eigen) {
      try { ctx.eigen(b.input); } catch (e) { err(`${p}.input`, `計算できません：${e.message}`); }
    }
    if (b.type === 'calc' && (b.op || 'eom-from-lagrangian') === 'eom-from-lagrangian' && ctx.eom) {
      try { const r = ctx.eom(b.input, b.vars || []); if (!ctx.eomCheck(r).ok) err(`${p}.input`, '記号計算の結果が数値微分と一致しません'); }
      catch (e) { err(`${p}.input`, `計算できません：${e.message}`); }
    }
  }
  return errs;
}

// 計算パネルの定積分の入力「f(x) @ a..b」を分ける（グラフの「面積:」の行と同じ書き方）。形が違えば null
export function splitIntegral(src) {
  const m = String(src || '').match(/^\s*(.+?)\s*[@＠]\s*(.+?)\s*(?:\.\.|〜|~)\s*(.+?)\s*$/);
  return m ? { f: m[1], lo: m[2], hi: m[3] } : null;
}

// 学習コンテンツのブロックの中の数式（texOf と同じ形）。新しい 9 種の項目も拾う
export function texOfBlocks(blocks, base = 'blocks') {
  const out = [];
  const inline = (where, s) => {
    if (typeof s !== 'string') return;
    const parts = s.split('$');
    if (parts.length % 2 === 0) out.push([where, null, false, `「$」の数が奇数です：${s.slice(0, 40)}`]);
    for (let i = 1; i < parts.length; i += 2) out.push([where, parts[i], false]);
  };
  (blocks || []).forEach((b, i) => {
    const w = `${base}[${i}]<${b.type}:${b.id}>`;
    if (b.type === 'aside') { inline(`${w}.title`, b.title); out.push(...texOfBlocks(b.blocks, `${w}.blocks`)); return; }
    for (const [where, tex, display, bad] of texOf({ blocks: [b] })) out.push([where.replace(/^blocks\[0\]<[^>]*>/, w), tex, display, bad]);
    for (const k of ['term', 'statement', 'what', 'condition', 'validity', 'breakdown', 'prompt', 'explain']) inline(`${w}.${k}`, b[k]);
    (b.assumptions || []).forEach((t, j) => inline(`${w}.assumptions[${j}]`, t));
    (b.choices || []).forEach((t, j) => inline(`${w}.choices[${j}]`, t));
    if (b.proof && b.proof.text) inline(`${w}.proof.text`, b.proof.text);
  });
  return out;
}

export function texErrorsBlocks(blocks, katex) {
  const errors = [];
  let count = 0;
  for (const [where, tex, display, bad] of texOfBlocks(blocks)) {
    if (bad) { errors.push({ path: where, msg: bad }); continue; }
    count++;
    try { katex.renderToString(tex, { displayMode: display, throwOnError: true, strict: 'ignore' }); }
    catch (e) { errors.push({ path: where, msg: `数式を描けません：${String(e.message).slice(0, 120)}` }); }
  }
  return { count, errors };
}

// 解説の中の数式をすべて取り出す（[場所, TeX, 表示数式か]）
export function texOf(ex) {
  const out = [];
  const inline = (where, s) => {
    if (typeof s !== 'string') return;
    const parts = s.split('$');
    if (parts.length % 2 === 0) out.push([where, null, false, `「$」の数が奇数です：${s.slice(0, 40)}`]);
    for (let i = 1; i < parts.length; i += 2) out.push([where, parts[i], false]);
  };
  ex.blocks.forEach((b, i) => {
    const w = `blocks[${i}]<${b.type}:${b.id}>`;
    for (const k of ['title', 'text', 'q', 'a', 'meaning', 'conditions', 'caption', 'wrong', 'right', 'result', 'name', 'alt']) inline(`${w}.${k}`, b[k]);
    if (b.tex) out.push([`${w}.tex`, b.tex, true]);
    (b.steps || []).forEach((s, j) => { out.push([`${w}.steps[${j}].tex`, s.tex, true]); inline(`${w}.steps[${j}].reason`, s.reason); });
    (b.symbols || []).forEach((s, j) => { out.push([`${w}.symbols[${j}]`, s[0], false]); inline(`${w}.symbols[${j}].meaning`, s[1]); });
    (b.items || []).forEach((it, j) => inline(`${w}.items[${j}]`, it.text));
    for (const k of ['points', 'criteria']) (b[k] || []).forEach((t, j) => inline(`${w}.${k}[${j}]`, t));
    (b.columns || []).forEach((t, j) => inline(`${w}.columns[${j}]`, t));
    (b.rows || []).forEach((r, j) => r.forEach((t, c) => inline(`${w}.rows[${j}][${c}]`, t)));
    if (b.figure && Array.isArray(b.figure.items)) b.figure.items.forEach((it, j) => {
      if (it.kind === 'label') out.push([`${w}.figure.items[${j}]`, it.tex, false]);
      (it.names || []).forEach((t, k) => out.push([`${w}.figure.items[${j}].names[${k}]`, t, false]));
      for (const k of ['label', 'xLabel', 'yLabel']) if (it[k]) out.push([`${w}.figure.items[${j}].${k}`, it[k], false]);
    });
  });
  return out;
}

// 数式を KaTeX で描けるか（katex は vendor/katex.min.js。node でもブラウザでも同じ）→ {count, errors:[{path,msg}]}
export function texErrors(ex, katex) {
  const errors = [];
  let count = 0;
  if (!ex || !Array.isArray(ex.blocks)) return { count, errors };
  for (const [where, tex, display, bad] of texOf(ex)) {
    if (bad) { errors.push({ path: where, msg: bad }); continue; }
    count++;
    try { katex.renderToString(tex, { displayMode: display, throwOnError: true, strict: 'ignore' }); }
    catch (e) { errors.push({ path: where, msg: `数式を描けません：${String(e.message).slice(0, 120)}` }); }
  }
  return { count, errors };
}
