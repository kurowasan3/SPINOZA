// 構造化解説（spinoza.explanation/1）の検査
//   1. JSON Schema（content/schema/explanation.schema.json）の部分集合を検査する小さな検査器（依存ライブラリなし）：
//      type・const・enum・required・properties・additionalProperties・items・minItems・maxItems・minLength・pattern・
//      minimum・maximum・oneOf・$ref（#/$defs/…）。x-discriminator は oneOf の枝を type（図の要素は kind）で選ぶ拡張で、
//      誤りの場所を正確に言うために使う（標準の検査器は無視する）
//   2. スキーマでは書けない意味の検査：ID の一意性、確認の状態、式が読めて有限の値を出すこと、参照先（物理図・モデル・問題）の存在
import { parse, compile, freeVars } from '../parser.js';

export const FILE_VERSION = '0.15.0';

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
