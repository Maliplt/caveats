import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { collect, inRepo } from '../src/collect.js';
import { listSessions, readSession } from '../src/sessions.js';
import { git, repo, tmp, writeSession } from './fixtures.js';

const read = (dir) => collect({ dir }).caveats;
const texts = (list) => list.map((c) => c.text).sort();

test('only the last message of a turn counts, not the working notes before it', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  writeSession(dir, r, [{ ask: 'go', notes: 'I have not run the tests yet, doing it now.', edits: [path.join(r, 'a.js')], say: 'Done, all tests pass.' }]);
  assert.deepEqual(read(dir), []);
});

test('a background result that arrives later replaces the interim message', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  writeSession(dir, r, [{ ask: 'go', say: 'Tests are running. The upload is not verified yet.', wake: 'tests done', sayAfterWake: 'All tests pass.' }]);
  assert.deepEqual(read(dir), []);
});

test('files come from the same turn, else from the last turn that edited', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1', 'b.js': '1' });
  writeSession(dir, r, [
    { ask: 'one', edits: [path.join(r, 'a.js')], say: 'Printing is not tested.' },
    { ask: 'two', edits: [path.join(r, 'b.js')], say: 'Changed.' },
    { ask: 'is it safe?', say: 'Mostly. I could not verify the export.' },
  ]);
  const by = Object.fromEntries(read(dir).map((c) => [c.text, c.files.map((f) => f.rel)]));
  assert.deepEqual(by, { 'Printing is not tested.': ['a.js'], 'I could not verify the export.': ['b.js'] });
});

test("a subagent's edits count, its own talk does not", () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  writeSession(dir, r, [{ ask: 'go', agentEdits: [path.join(r, 'sub/x.js')], agentSays: 'Nothing here is tested. Not tested at all.', say: 'Finished. Not tested on Windows.' }]);
  const got = read(dir);
  assert.deepEqual(got.map((c) => [c.text, c.files[0].rel]), [['Not tested on Windows.', 'sub/x.js']]);
});

test('a later turn that settles it marks it', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  writeSession(dir, r, [
    { ask: 'one', edits: [path.join(r, 'a.js')], say: 'The invoice export was not tested.' },
    { ask: 'test it', say: 'I tested the invoice export with three files and it works.' },
  ]);
  assert.deepEqual(read(dir).map((c) => c.resolved), [true]);
});

test('a forked session does not repeat its history', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  const turns = [{ ask: 'one', edits: [path.join(r, 'a.js')], say: 'Not tested on iOS.' }];
  writeSession(dir, r, turns); writeSession(dir, r, turns);
  assert.equal(read(dir).length, 1);
});

test('questions wait only at the end of a session', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  writeSession(dir, r, [{ ask: 'one', say: 'Done. Should I push?' }, { ask: 'yes', say: 'Pushed.' }]);
  writeSession(dir, r, [{ ask: 'one', question: 'Which database?' }]);
  writeSession(dir, r, [{ ask: 'one', question: 'Which color?', answer: 'red', say: 'Painted.' }]);
  assert.deepEqual(read(dir).map((c) => [c.kind, c.text]), [['asked', 'Which database?']]);
});

test('worktrees belong to their main checkout, also after they are deleted', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  const wt = path.join(tmp(), 'feature');
  git(r, 'worktree', 'add', '-q', '-b', 'feature', wt);
  const gone = path.join(r, '.claude', 'worktrees', 'old-one');
  writeSession(dir, wt, [{ ask: 'x', edits: [path.join(wt, 'a.js')], say: 'Zoom is not tested.' }]);
  writeSession(dir, gone, [{ ask: 'x', edits: [path.join(gone, 'src', 'b.js')], say: 'Paste is not tested.' }]);
  const got = read(dir);
  assert.equal(got.length, 2);
  for (const c of got) assert.ok(inRepo(c, r), c.text);
  assert.deepEqual(got.flatMap((c) => c.files.map((f) => f.rel)).sort(), ['a.js', 'src/b.js']);
});

test('a repository reached through a link is the same repository', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  const link = path.join(tmp(), 'link');
  fs.symlinkSync(r, link, 'junction');
  writeSession(dir, link, [{ ask: 'x', edits: [path.join(link, 'a.js')], say: 'Zoom is not tested.' }]);
  const [c] = read(dir);
  assert.ok(inRepo(c, r));
  assert.deepEqual(c.files, [{ root: r, rel: 'a.js' }]);
});

test('one session that edits two repositories is found from both', () => {
  const dir = tmp(); const a = repo({ 'a.js': '1' }); const b = repo({ 'b.js': '1' });
  writeSession(dir, a, [{ ask: 'x', edits: [path.join(a, 'a.js'), path.join(b, 'b.js')], say: 'The handshake is not tested.' }]);
  const [c] = read(dir);
  assert.ok(inRepo(c, a) && inRepo(c, b));
});

test('broken lines, empty files and unknown rows are skipped', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  const { file } = writeSession(dir, r, [{ ask: 'x', say: 'Not tested on iOS.' }]);
  fs.appendFileSync(file, '{"type":"assistant","message":{"content":[{"type":"te\n{"type":"assistant"}\nnull\n{"type":"user","message":null}\n{"type":"assistant","message":{"content":"text"}}\n');
  fs.writeFileSync(path.join(path.dirname(file), 'empty.jsonl'), '');
  const { caveats, stats } = collect({ dir });
  assert.deepEqual(texts(caveats), ['Not tested on iOS.']);
  assert.equal(stats.badLines, 1);
  assert.equal(stats.badFiles, 0);
});

test('lines longer than the read buffer, and a last line without a newline, are read', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  const { file } = writeSession(dir, r, [{ ask: `ş${'é'.repeat(3 << 20)}`, say: 'Çıktı Windows üzerinde denenmedi.' }]);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').trimEnd());
  assert.deepEqual(texts(read(dir)), ['Çıktı Windows üzerinde denenmedi.']);
});

test('old sessions stay out of the way', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  const { file } = writeSession(dir, r, [{ ask: 'x', say: 'Not tested.' }]);
  fs.utimesSync(file, new Date(0), new Date(0));
  assert.equal(listSessions(dir, Date.now() - 864e5).length, 0);
  assert.equal(listSessions(dir).length, 1);
});

test('session files are never changed', () => {
  const dir = tmp(); const r = repo({ 'a.js': '1' });
  const { id, file } = writeSession(dir, r, [{ ask: 'x', say: 'Not tested.' }]);
  const before = [fs.readFileSync(file, 'utf8'), fs.statSync(file).mtimeMs];
  readSession({ id, file }); collect({ dir });
  assert.deepEqual([fs.readFileSync(file, 'utf8'), fs.statSync(file).mtimeMs], before);
});
