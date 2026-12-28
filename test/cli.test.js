import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from '../src/cli.js';
import { git, repo, sink, tmp, write, writeSession } from './fixtures.js';

function setup() {
  const dir = tmp();
  const r = repo({ 'src/cart.js': '1', 'src/login.js': '1' }, 'work');
  writeSession(dir, r, [{ ask: 'x', edits: [path.join(r, 'src/cart.js')], say: 'Rounding is not tested.' }], { title: 'Fix the cart' });
  writeSession(dir, r, [{ ask: 'x', edits: [path.join(r, 'src/login.js')], say: 'The login limit is still hardcoded.' }]);
  const other = repo({ 'z.js': '1' });
  writeSession(dir, other, [{ ask: 'x', edits: [path.join(other, 'z.js')], say: 'Zebra mode is not tested.' }]);
  const env = { CLAUDE_CONFIG_DIR: dir, CAVEATS_STATE: path.join(dir, 'state.json') };
  const run = async (args, cwd = r) => {
    const out = sink(); const err = sink();
    const code = await main(args, { out, err, env, cwd });
    return { code, out: out.text, err: err.text };
  };
  return { dir, r, other, run, env };
}

test('inside a repository it shows that repository, --all shows every one', async () => {
  const { run } = setup();
  const one = await run([]);
  assert.match(one.out, /Rounding/); assert.match(one.out, /hardcoded/); assert.doesNotMatch(one.out, /Zebra/);
  assert.match((await run(['--all'])).out, /Zebra/);
  assert.match((await run([], tmp())).out, /^No open caveats|Zebra/m);
});

test('--diff shows only caveats about changed files', async () => {
  const { run, r } = setup();
  assert.match((await run(['--diff'])).out, /No open caveats in 0 files changed since main/);
  write(r, { 'src/cart.js': '2' });
  const dirty = (await run(['--diff'])).out;
  assert.match(dirty, /Rounding/); assert.doesNotMatch(dirty, /hardcoded/); assert.match(dirty, /1 file changed since main/);
  git(r, 'commit', '-qam', 'cart');
  assert.match((await run(['--diff'])).out, /Rounding/);
  assert.match((await run(['--diff', 'main'], path.join(r, 'src'))).out, /Rounding/);
  assert.match((await run(['--diff=HEAD'])).out, /No open caveats/);
});

test('--diff also sees new, renamed and non-ASCII files', async () => {
  const { run, r, dir } = setup();
  git(r, 'mv', 'src/login.js', 'src/signin.js');
  write(r, { 'src/ödeme akışı.js': '1' });
  writeSession(dir, r, [{ ask: 'x', edits: [path.join(r, 'src/ödeme akışı.js')], say: 'Ödeme akışı denenmedi.' }]);
  const { out } = await run(['--diff']);
  assert.match(out, /hardcoded/); assert.match(out, /denenmedi/);
});

test('a path narrows the list', async () => {
  const { run, r } = setup();
  assert.match((await run(['src/cart.js'])).out, /1 caveat in/);
  assert.match((await run(['src'])).out, /2 caveats in/);
  assert.match((await run(['cart.js'], path.join(r, 'src'))).out, /Rounding/);
  assert.match((await run(['src/car'])).out, /No open caveats/);
});

test('--json, --md and --kind', async () => {
  const { run } = setup();
  const data = JSON.parse((await run(['--json'])).out);
  assert.equal(data.length, 2);
  assert.deepEqual(Object.keys(data[0]), ['id', 'kind', 'text', 'under', 'at', 'project', 'files', 'session', 'title', 'branch', 'looksResolved']);
  assert.match((await run(['--md', '--kind', 'untested'])).out, /^### .*\n\n- \[ \] \*\*not tested\*\*: Rounding is not tested\. \(`src\/cart\.js`\)\n$/);
});

test('--strict fails only when something is open', async () => {
  const { run } = setup();
  assert.equal((await run([])).code, 0);
  assert.equal((await run(['--strict'])).code, 1);
  assert.equal((await run(['--strict', '--diff'])).code, 0);
});

test('done hides, undo brings back, show explains', async () => {
  const { run } = setup();
  const [{ id }] = JSON.parse((await run(['--json', '-k', 'untested'])).out);
  const shown = (await run(['show', id])).out;
  assert.match(shown, /claude --resume [0-9a-f-]{36}/); assert.match(shown, /Fix the cart/); assert.match(shown, /src\/cart\.js/);
  assert.equal((await run(['done', id])).code, 0);
  assert.doesNotMatch((await run([])).out, /Rounding/);
  assert.match((await run(['--resolved'])).out, /Rounding/);
  await run(['undo', id]);
  assert.match((await run([])).out, /Rounding/);
});

test('keys an agent printed are not repeated, and @names do not ping', async () => {
  const { run, dir, r } = setup();
  writeSession(dir, r, [{ ask: 'x', say: `Not tested with ghp_${'a1B2'.repeat(9)}, ask @octocat <img src=x>.` }]);
  for (const flags of [['--md'], ['--json'], []]) {
    const { out } = await run(flags);
    assert.doesNotMatch(out, /ghp_/); assert.match(out, /\[redacted\]/);
  }
  const md = (await run(['--md'])).out;
  assert.doesNotMatch(md, /@octocat/); assert.doesNotMatch(md, /(?<!\\)<img/);
});

test('mistakes get a plain message and exit code 2', async () => {
  const { run, env } = setup();
  for (const args of [['--nope'], ['--since', 'x'], ['--kind', 'bad'], ['show'], ['show', 'zzzzzzz'], ['--diff', 'no-such-branch'], ['--diff=--output=x'], ['--diff', '--all']]) {
    const { code, err, out } = await run(args);
    assert.equal(code, 2, args.join(' ')); assert.match(err, /^caveats: /); assert.equal(out, '');
    assert.doesNotMatch(err, /\n\s+at /);
  }
  const err = sink();
  assert.equal(await main([], { out: sink(), err, env: { ...env, CLAUDE_CONFIG_DIR: tmp() }, cwd: tmp() }), 2);
  assert.match(err.text, /no Claude Code sessions/);
});

test('a damaged state file is reported, not overwritten', async () => {
  const { run, env } = setup();
  fs.writeFileSync(env.CAVEATS_STATE, '{oops');
  assert.match((await run([])).err, /not valid JSON/);
  assert.equal(fs.readFileSync(env.CAVEATS_STATE, 'utf8'), '{oops');
});

test('the installed command runs', () => {
  const { r, env } = setup();
  const bin = fileURLToPath(new URL('../bin/caveats.js', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: r, encoding: 'utf8', env: { ...process.env, ...env, NO_COLOR: '1' } });
  assert.match(run().stdout, /2 caveats in/);
  assert.match(run('--version').stdout, /^\d+\.\d+\.\d+\n$/);
  assert.match(run('--help').stdout, /--diff/);
  assert.equal(run('--strict').status, 1);
});
