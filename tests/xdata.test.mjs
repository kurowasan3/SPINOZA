// data/x（構造化解説の配信データ）の整合の検査が、ずれを確実に見つけること（v0.17）
//   python3 tools/build_app_data.py --check-x <data> <content>（build_dist.py も同じ関数で dist を検査し、ずれていれば失敗する）
//   一時フォルダに写して、わざとずらした 8 通りで終了コード 1 と理由を確かめる。本物の data/ と content/ は触らない
import { mkdtempSync, cpSync, readFileSync, writeFileSync, unlinkSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const fresh = () => {
  const d = mkdtempSync(join(tmpdir(), 'spinoza-xdata-'));
  cpSync(join(ROOT, 'data/x'), join(d, 'data/x'), { recursive: true });
  cpSync(join(ROOT, 'data/index.json'), join(d, 'data/index.json'));
  cpSync(join(ROOT, 'content/explanations'), join(d, 'content/explanations'), { recursive: true });
  return d;
};
const check = (d) => spawnSync('python3', [join(ROOT, 'tools/build_app_data.py'), '--check-x', join(d, 'data'), join(d, 'content')], { encoding: 'utf8' });
const idxOf = (d) => JSON.parse(readFileSync(join(d, 'data/x/index.json'), 'utf8'));
const any = Object.keys(JSON.parse(readFileSync(join(ROOT, 'data/x/index.json'), 'utf8')).items)[0];

{
  const r = check(join(ROOT, '.'));   // 本物（data/ と content/ は ROOT の下）
  ok(r.status === 0, '本物の data/x は content と整合している（ビルドし直し忘れなし） ' + r.stdout.trim());
  const d = fresh();
  ok(check(d).status === 0, '写しただけなら整合');
}
const cases = [
  ['解説のファイルを書き換える（1 文字）', (d) => { const f = join(d, 'data/x', any + '.json'); writeFileSync(f, readFileSync(f, 'utf8').replace('"version":', '"version" :')); }, /ハッシュ/],
  ['一覧のハッシュを書き換える', (d) => { const x = idxOf(d); x.items[any] = '0000000000'; writeFileSync(join(d, 'data/x/index.json'), JSON.stringify(x)); }, /ハッシュ/],
  ['一覧にある解説のファイルを消す', (d) => unlinkSync(join(d, 'data/x', any + '.json')), /ありません/],
  ['一覧に無い解説のファイルを足す', (d) => cpSync(join(d, 'data/x', any + '.json'), join(d, 'data/x/ZZ-99-999.json')), /一覧に無い/],
  ['content の解説を直したのにビルドしていない', (d) => { const f = join(d, 'content/explanations', any + '.json'); const ex = JSON.parse(readFileSync(f, 'utf8')); ex.title += '（直した）'; writeFileSync(f, JSON.stringify(ex)); }, /ビルドし直す/],
  ['content に新しい解説を足したのにビルドしていない', (d) => { const ids = JSON.parse(readFileSync(join(d, 'data/index.json'), 'utf8')).problems.map(p => p.id); const pid = ids.find(p => !readdirSync(join(d, 'content/explanations')).includes(p + '.json')); writeFileSync(join(d, 'content/explanations', pid + '.json'), JSON.stringify({ problemId: pid })); }, /一覧にありません/],
  ['ファイルの problemId が名前と違う（ハッシュは付け直す）', (d) => {
    const f = join(d, 'data/x', any + '.json'); const ex = JSON.parse(readFileSync(f, 'utf8')); ex.problemId = 'PM-03-006'; const t = JSON.stringify(ex); writeFileSync(f, t);
    const x = idxOf(d); x.items[any] = spawnSync('python3', ['-c', 'import hashlib,sys;print(hashlib.sha1(sys.stdin.buffer.read()).hexdigest()[:10])'], { input: t, encoding: 'utf8' }).stdout.trim(); writeFileSync(join(d, 'data/x/index.json'), JSON.stringify(x));
  }, /problemId/],
  ['一覧が壊れている', (d) => writeFileSync(join(d, 'data/x/index.json'), '{"items":'), /読めません/],
];
for (const [name, tamper, re] of cases) {
  const d = fresh(); tamper(d);
  const r = check(d);
  ok(r.status === 1 && re.test(r.stdout), `ずれを見つけて止める：${name}（${(r.stdout.split('\n')[0] || '').slice(0, 80)}）`);
}
// 配信用 dist を作る検査（build_dist.py の check）が同じ関数を使っている
ok(/BA\.check_explanations_x\(out \/ 'data', ROOT \/ 'content'\)/.test(readFileSync(join(ROOT, 'tools/build_dist.py'), 'utf8')), 'dist の検査（build_dist.py）が data/x の整合を見る＝ずれていれば dist を作らない（CI が失敗する）');

console.log(`xdata: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
