// tools/git_net.sh（通信を伴う git の操作の歯止め）が、SPINOZA 以外への操作を止めること。通信はしない（止まる場合だけを試す）
import { mkdtempSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const repo = (readme) => {
  const d = mkdtempSync(join(tmpdir(), 'spinoza-gitnet-'));
  const g = (...a) => spawnSync('git', a, { cwd: d, encoding: 'utf8' });
  g('init', '-q'); writeFileSync(join(d, 'README.md'), readme);
  mkdirSync(join(d, 'tools')); copyFileSync(join(ROOT, 'tools/git_net.sh'), join(d, 'tools/git_net.sh'));
  return { d, g, run: (...a) => spawnSync('sh', ['tools/git_net.sh', ...a], { cwd: d, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }) };
};
{
  const r = repo('# ぶつりば\n');
  r.g('remote', 'add', 'spinoza', 'https://github.com/kurowasan3/spinoza');
  const x = r.run('fetch');
  ok(x.status === 1 && /README が SPINOZA ではありません/.test(x.stderr), '中身が SPINOZA でなければ止める');
}
{
  const r = repo('# SPINOZA\n');
  r.g('remote', 'add', 'spinoza', 'https://github.com/kurowasan3/butsuriba');
  for (const c of ['fetch', 'push', 'pull', 'ls-remote']) {
    const x = r.run(c, 'main');
    ok(x.status === 1 && /butsuriba/.test(x.stderr) && !/→ git/.test(x.stderr), `送信先 spinoza が butsuriba なら ${c} をしない`);
  }
  ok(/butsuriba/.test(r.g('remote', 'get-url', 'spinoza').stdout), '間違った URL を自動では直さない（人が調べる）');
}
{
  const r = repo('# SPINOZA\n');
  r.g('remote', 'add', 'spinoza', 'https://github.com/kurowasan3/spinoza');
  r.g('remote', 'set-url', '--push', 'spinoza', 'https://github.com/kurowasan3/butsuriba');
  const x = r.run('push', 'main');
  ok(x.status === 1 && /送信用/.test(x.stderr), '送信用の URL だけが違っていても止める');
}
{
  const r = repo('# SPINOZA\n');
  for (const c of ['status', 'remote', 'reset', '-c']) ok(r.run(c).status === 2, `通信以外のコマンド（${c}）は通さない`);
  r.g('remote', 'add', 'spinoza', 'https://github.com/kurowasan3/spinoza.evil');
  ok(r.run('fetch').status === 1, '似た名前の URL（spinoza.evil）も止める');
}
// 送信の直前の歯止め（.githooks/pre-push）：送信先の名前と URL の両方を見る（v0.17.1〜）
{
  const hook = (name, url) => spawnSync('sh', [join(ROOT, '.githooks/pre-push'), name, url], { cwd: ROOT, encoding: 'utf8', input: '' });
  ok(hook('spinoza', 'https://github.com/kurowasan3/spinoza').status === 0, '歯止め：spinoza・正しい URL なら通す');
  ok(hook('spinoza', 'https://github.com/kurowasan3/spinoza.git').status === 0, '歯止め：.git つきの URL も通す');
  const o = hook('origin', 'https://github.com/kurowasan3/spinoza');
  ok(o.status === 1 && /git_net\.sh/.test(o.stderr), '歯止め：URL が正しくても、送信先の名前が origin なら止める（ラッパーを通さない送信）');
  ok(hook('origin', 'https://github.com/kurowasan3/butsuriba').status === 1, '歯止め：origin・butsuriba を止める');
  ok(hook('spinoza', 'https://github.com/kurowasan3/butsuriba').status === 1, '歯止め：名前が spinoza でも URL が butsuriba なら止める');
  ok(hook('https://github.com/kurowasan3/spinoza', 'https://github.com/kurowasan3/spinoza').status === 1, '歯止め：URL を直接指定した送信も止める');
}
console.log(`git_net: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
