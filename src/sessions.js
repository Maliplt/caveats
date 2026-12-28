// Reads Claude Code's own session files. Never writes to them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

export const claudeDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

/** Session files changed since `since` (ms), newest first. */
export function listSessions(dir, since = 0) {
  const projects = path.join(dir, 'projects');
  const out = [];
  for (const p of entries(projects)) {
    if (!p.isDirectory()) continue;
    const folder = path.join(projects, p.name);
    for (const f of entries(folder)) {
      if (!f.isFile() || !f.name.endsWith('.jsonl')) continue;
      const file = path.join(folder, f.name);
      let st;
      try { st = fs.statSync(file); } catch { continue; }
      if (st.mtimeMs < since) continue;
      const id = f.name.slice(0, -6);
      const subs = path.join(folder, id, 'subagents');
      const agents = walk(subs).filter((x) => x.endsWith('.jsonl'));
      out.push({ id, file, agents, mtime: st.mtimeMs });
    }
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

function entries(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
}
const walk = (dir) => entries(dir).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p) : e.isFile() ? [p] : [];
});

/** Lines of a file, read in pieces: a session can outgrow the longest string Node allows. */
function* lines(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1 << 20);
    let rest = [];
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      let from = 0;
      let at;
      while ((at = buf.indexOf(10, from)) !== -1 && at < n) {
        const part = buf.subarray(from, at);
        yield rest.length ? Buffer.concat([...rest, part]) : part;
        rest = [];
        from = at + 1;
      }
      if (from < n) rest.push(Buffer.from(buf.subarray(from, n)));
    }
    if (rest.length) yield Buffer.concat(rest);
  } finally { fs.closeSync(fd); }
}

const WANTED = ['"type":"assistant"', '"type":"user"', '-title"'].map((s) => Buffer.from(s));
const MAX_LINE = 64 << 20;

function* rows(file, stats) {
  for (const line of lines(file)) {
    // Most of a session file is request logs and attachments; skip them unparsed.
    if (line.length > MAX_LINE || !WANTED.some((w) => line.includes(w))) continue;
    let row;
    try { row = JSON.parse(line.toString('utf8')); } catch { stats.badLines++; continue; }
    if (row && typeof row === 'object') yield row;
  }
}

/** What a person typed, or null for tool results and text the app added. */
function humanText(row) {
  if (row.type !== 'user' || row.isMeta || row.isSidechain || row.isCompactSummary) return null;
  const c = row.message?.content;
  let text = null;
  if (typeof c === 'string') text = c;
  else if (Array.isArray(c) && !c.some((b) => b?.type === 'tool_result')) {
    text = c.filter((b) => b?.type === 'text').map((b) => b.text).join('\n');
    if (!text && c.some((b) => b?.type === 'image')) text = '[image]';
  }
  if (!text || /^\s*(?:<(?:task-notification|local-command|system-reminder)|\[Request interrupted)/.test(text)) return null;
  return text;
}

/**
 * One session as turns. A turn is a prompt, the agent's last message before the
 * next prompt, and the files it edited in between. Earlier messages in a turn are
 * working notes ("not tested yet, running it now") and are left out on purpose.
 */
export function readSession({ id, file, agents = [] }, stats = { badLines: 0 }) {
  const s = { id, file, cwd: null, title: null, branch: null, turns: [] };
  let named = false;
  let turn = null;
  const start = (row) => {
    turn = { at: Date.parse(row.timestamp) || 0, final: null, finalAt: 0, uuid: null, files: new Set(), asking: null, prompt: null };
    s.turns.push(turn);
  };
  for (const row of rows(file, stats)) {
    if (row.type === 'custom-title' && row.customTitle) { s.title = String(row.customTitle); named = true; continue; }
    if (row.type === 'ai-title' && row.aiTitle && !named) { s.title = String(row.aiTitle); continue; }
    if (row.type !== 'user' && row.type !== 'assistant') continue;
    if (row.isSidechain) continue;
    s.cwd ??= row.cwd || null;
    if (row.gitBranch) s.branch = row.gitBranch;
    if (row.type === 'user') {
      const text = humanText(row);
      if (text !== null) { start(row); turn.prompt = text; } else if (turn?.asking && answers(row, turn.asking.id)) turn.asking = null;
      continue;
    }
    if (row.isApiErrorMessage) continue;
    if (!turn) start(row);
    const content = Array.isArray(row.message?.content) ? row.message.content : [];
    for (const b of content) {
      if (b?.type === 'text' && b.text?.trim()) {
        const at = Date.parse(row.timestamp) || 0;
        // One message can be stored as several rows, one per block.
        turn.final = turn.uuid && turn.uuid === row.message.id ? `${turn.final}\n\n${b.text}` : b.text;
        turn.uuid = row.message.id || null;
        turn.finalAt = at;
      } else if (b?.type === 'tool_use') {
        turn.final = null;
        turn.uuid = null;
        const p = b.input?.file_path || b.input?.notebook_path;
        if (EDIT_TOOLS.has(b.name) && typeof p === 'string') turn.files.add(p);
        if (b.name === 'AskUserQuestion') {
          const q = b.input?.questions?.map((x) => x?.question).filter(Boolean).join(' / ');
          if (q) turn.asking = { id: b.id, text: q, at: Date.parse(row.timestamp) || 0 };
        }
      }
    }
  }
  for (const file of agents) addAgentEdits(s, file, stats);
  return s;
}

const answers = (row, id) => Array.isArray(row.message?.content)
  && row.message.content.some((b) => b?.type === 'tool_result' && b.tool_use_id === id);

/** A subagent's edits belong to the turn that was running when it made them. */
function addAgentEdits(s, file, stats) {
  if (!s.turns.length) return;
  try {
    for (const row of rows(file, stats)) {
      if (row.type !== 'assistant' || !Array.isArray(row.message?.content)) continue;
      for (const b of row.message.content) {
        if (b?.type !== 'tool_use' || !EDIT_TOOLS.has(b.name)) continue;
        const p = b.input?.file_path || b.input?.notebook_path;
        if (typeof p !== 'string') continue;
        const at = Date.parse(row.timestamp) || 0;
        const turn = s.turns.findLast((t) => t.at <= at) ?? s.turns[0];
        turn.files.add(p);
      }
    }
  } catch { stats.badFiles = (stats.badFiles || 0) + 1; }
}
