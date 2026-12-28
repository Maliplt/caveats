// Writes made-up session files in the row shapes Claude Code 2.1.357 writes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const tmp = (name = 'caveats-') => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), name)));
const uuid = () => crypto.randomUUID();

/**
 * turns: [{ ask, edits: [file], notes: 'text before the tools', say, agentEdits: [file], question }]
 * Times run forward from `start`, a minute per row.
 */
export function writeSession(configDir, cwd, turns, { start = Date.now() - 36e5, title, branch = 'main', id = uuid(), step = 60000 } = {}) {
  const folder = path.join(configDir, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-').slice(0, 200));
  fs.mkdirSync(folder, { recursive: true });
  let t = start;
  let parent = null;
  const rows = [];
  const agentRows = [];
  const base = () => ({ isSidechain: false, uuid: uuid(), timestamp: new Date((t += step)).toISOString(), userType: 'external', cwd, sessionId: id, version: '2.1.357', gitBranch: branch });
  const add = (row) => { const r = { parentUuid: parent, ...row, ...base() }; parent = r.uuid; rows.push(r); return r; };
  const assistant = (msgId, block, stop) => add({ message: { id: msgId, type: 'message', role: 'assistant', model: 'claude', content: [block], stop_reason: stop }, type: 'assistant' });
  const user = (content, extra = {}) => add({ type: 'user', message: { role: 'user', content }, ...extra });
  rows.push({ type: 'mode', mode: 'normal', sessionId: id });
  for (const turn of turns) {
    user(turn.ask);
    // Noise the real files carry too: it names the same words and must not count.
    rows.push({ type: 'api-request-blob', sessionId: id, message: { role: 'assistant', content: [{ type: 'text', text: 'Not tested: noise.' }] } });
    add({ type: 'attachment', attachment: { type: 'date', date: '2026-01-01' } });
    if (turn.notes) assistant(uuid(), { type: 'text', text: turn.notes }, 'tool_use');
    for (const file of turn.edits ?? []) {
      const call = `toolu_${uuid().slice(0, 8)}`;
      assistant(uuid(), { type: 'tool_use', id: call, name: 'Edit', input: { file_path: file, old_string: 'a', new_string: 'b' } }, 'tool_use');
      user([{ tool_use_id: call, type: 'tool_result', content: `The file ${file} has been updated. Not tested.` }]);
    }
    for (const file of turn.agentEdits ?? []) {
      agentRows.push({ parentUuid: null, agentId: 'a1', type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_s', name: 'Write', input: { file_path: file, content: '1' } }] }, ...base(), isSidechain: true });
    }
    if (turn.agentSays) agentRows.push({ parentUuid: null, agentId: 'a1', type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: turn.agentSays }] }, ...base(), isSidechain: true });
    if (turn.question) {
      const call = `toolu_${uuid().slice(0, 8)}`;
      assistant(uuid(), { type: 'tool_use', id: call, name: 'AskUserQuestion', input: { questions: [{ question: turn.question, options: [] }] } }, 'tool_use');
      if (turn.answer) user([{ tool_use_id: call, type: 'tool_result', content: turn.answer }]);
    }
    if (turn.say) assistant(uuid(), { type: 'text', text: turn.say }, 'end_turn');
    if (turn.wake) user(`<task-notification>${turn.wake}</task-notification>`);
    if (turn.sayAfterWake) assistant(uuid(), { type: 'text', text: turn.sayAfterWake }, 'end_turn');
  }
  if (title) rows.push({ type: 'ai-title', aiTitle: title, sessionId: id });
  const file = path.join(folder, `${id}.jsonl`);
  fs.writeFileSync(file, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
  if (agentRows.length) {
    const dir = path.join(folder, id, 'subagents');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'agent-a1.jsonl'), `${agentRows.map((r) => JSON.stringify(r)).join('\n')}\n`);
  }
  return { id, file };
}

export function git(cwd, ...args) {
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** A repo on main with the given files, then a branch. */
export function repo(files, branch) {
  const dir = tmp('caveats-repo-');
  git(dir, 'init', '-q', '-b', 'main');
  write(dir, files);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'first');
  if (branch) git(dir, 'checkout', '-qb', branch);
  return dir;
}

export function write(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
}

export function sink() {
  const s = { text: '', columns: 90, isTTY: false, write(x) { s.text += x; return true; } };
  return s;
}
