import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { key, repoFinder } from '../src/paths.js';
import { fromSession, touching } from '../src/collect.js';

/** A pretend Windows disk, so drive letters and backslashes are checked on any system. */
const disk = (tree) => ({
  statSync(p) {
    if (!(p in tree)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    return { isDirectory: () => tree[p] === null, isFile: () => tree[p] !== null };
  },
  readFileSync: (p) => tree[p],
});
const locate = repoFinder({
  path: path.win32,
  io: disk({ 'C:\\code\\shop\\.git': null, 'D:\\wt\\cart\\.git': 'gitdir: C:/code/shop/.git/worktrees/cart\n' }),
});

test('Windows: a file maps to its repository with forward slashes', () => {
  assert.deepEqual(locate('C:\\code\\shop\\src\\cart.ts'), { root: 'C:\\code\\shop', rel: 'src/cart.ts' });
  assert.deepEqual(locate('C:/code/shop/src/cart.ts'), { root: 'C:\\code\\shop', rel: 'src/cart.ts' });
});

test('Windows: a worktree on another drive maps to the main checkout', () => {
  const got = locate('D:\\wt\\cart\\src\\cart.ts');
  assert.equal(key(got.root, 'win32'), key('C:\\code\\shop', 'win32'));
  assert.equal(got.rel, 'src/cart.ts');
});

test('Windows: a deleted Claude worktree maps to the main checkout', () => {
  assert.deepEqual(locate('C:\\code\\shop\\.claude\\worktrees\\old\\src\\a.ts'), { root: 'C:\\code\\shop', rel: 'src/a.ts' });
});

test('Windows: a file outside any repository keeps its own path', () => {
  assert.deepEqual(locate('E:\\notes\\a.txt'), { root: null, rel: 'E:/notes/a.txt' });
});

test('Windows: letter case does not split a path, on Linux it does', () => {
  assert.equal(key('C:\\Code\\Shop\\', 'win32'), key('c:/code/shop', 'win32'));
  assert.notEqual(key('/Code', 'linux'), key('/code', 'linux'));
  assert.equal(key('/', 'linux'), '/');
});

test('Windows: a session is matched to a git diff', () => {
  const [c] = fromSession({
    id: 's', cwd: 'C:\\code\\shop', turns: [{ at: 1, finalAt: 2, final: 'The cart total is not tested.', prompt: 'x', files: new Set(['C:\\code\\shop\\src\\cart.ts']) }],
  }, locate);
  assert.equal(touching(c, 'C:\\code\\shop', ['src/cart.ts']).length, 1);
  assert.equal(touching(c, 'C:\\code\\shop', ['src/other.ts']).length, 0);
});
