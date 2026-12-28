import crypto from 'node:crypto';
import path from 'node:path';
import { detect, closingQuestion, resolvedBy } from './detect.js';
import { listSessions, readSession } from './sessions.js';
import { key, repoFinder } from './paths.js';

const idOf = (...parts) => crypto.createHash('sha256').update(parts.join('\u0000')).digest('hex').slice(0, 7);

/** Every caveat in every session changed since `since`, newest first. */
export function collect({ dir, since = 0, locate = repoFinder() }) {
  const stats = { sessions: 0, badLines: 0, badFiles: 0 };
  const byId = new Map();
  for (const entry of listSessions(dir, since)) {
    let s;
    try { s = readSession(entry, stats); } catch { stats.badFiles++; continue; }
    if (!s.turns.length) continue;
    stats.sessions++;
    for (const c of fromSession(s, locate)) {
      if (c.at < since) continue;
      // A forked or resumed session repeats its history, and agents repeat themselves.
      const old = byId.get(c.id);
      if (!old) { byId.set(c.id, c); continue; }
      const [keep, drop] = c.at > old.at ? [c, old] : [old, c];
      const have = new Set(keep.files.map((f) => key(`${f.root}/${f.rel}`)));
      keep.files = [...keep.files, ...drop.files.filter((f) => !have.has(key(`${f.root}/${f.rel}`)))];
      byId.set(c.id, keep);
    }
  }
  return { caveats: [...byId.values()].sort((a, b) => b.at - a.at), stats };
}

export function fromSession(s, locate) {
  const home = s.cwd ? locate(s.cwd, s.cwd) : { root: null };
  const root = home.root ?? s.cwd;
  const out = [];
  let files = [];
  s.turns.forEach((t, i) => {
    // A turn that edits nothing is talking about the edits before it.
    if (t.files.size) files = [...t.files].map((f) => locate(path.isAbsolute(f) || /^[a-z]:[\\/]/i.test(f) ? f : path.join(s.cwd || '', f), root));
    const last = i === s.turns.length - 1;
    const base = {
      at: t.finalAt || t.at, files, root, session: s.id, title: s.title, branch: s.branch, cwd: s.cwd, prompt: t.prompt,
    };
    const add = (kind, text, extra) => out.push({ id: idOf(key(root || ''), kind, text.toLowerCase()), kind, text, ...base, ...extra });
    for (const c of t.final ? detect(t.final) : []) {
      const later = s.turns.slice(i + 1).find((x) => x.final && resolvedBy(c, x.final));
      add(c.kind, c.text, { under: c.under, paragraph: c.paragraph, resolved: Boolean(later) });
    }
    if (!last) return;
    // Only the last word of a session can still be waiting for an answer.
    if (t.asking) add('asked', t.asking.text, { at: t.asking.at, resolved: false });
    else if (t.final) {
      const q = closingQuestion(t.final);
      if (q) add('asked', q, { resolved: false });
    }
  });
  return out;
}

/** Repositories a caveat concerns: where its files live, else where the session ran. */
export const rootsOf = (c) => {
  const roots = [...new Set(c.files.map((f) => f.root).filter(Boolean))];
  return roots.length ? roots : [c.root].filter(Boolean);
};

export const inRepo = (c, root) => rootsOf(c).some((r) => key(r) === key(root));

/** The caveat's files that are among `changed`, a list of paths relative to `root`. */
export function touching(c, root, changed) {
  const set = changed instanceof Set ? changed : new Set(changed.map((p) => key(p)));
  return c.files.filter((f) => f.root && key(f.root) === key(root) && set.has(key(f.rel)));
}
