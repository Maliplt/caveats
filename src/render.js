import path from 'node:path';
import { styleText } from './style.js';
import { KINDS } from './detect.js';
import { key } from './paths.js';
import { rootsOf } from './collect.js';

const COLOR = { untested: 'yellow', failing: 'red', stubbed: 'magenta', skipped: 'cyan', assumed: 'blue', yours: 'green', asked: 'green' };

export function age(ms, now = Date.now()) {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 60) return `${m}m`;
  if (m < 48 * 60) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}

// Session text can hold a key the agent printed; keep it out of terminals and PRs.
const SECRET = /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,}|npm_[A-Za-z0-9]{30,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+)/g;
export const redact = (s) => s.replace(SECRET, '[redacted]');

const label = (c) => redact(c.under && !c.text.toLowerCase().includes(c.under.toLowerCase()) ? `${c.under}: ${c.text}` : c.text);

function wrap(text, width, indent) {
  const out = [];
  let line = '';
  for (const w of text.split(' ')) {
    if (line && line.length + w.length + 1 > width) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  if (line) out.push(line);
  return out.join(`\n${' '.repeat(indent)}`);
}

const fileList = (files, max = 3) => files.slice(0, max).map((f) => f.rel || '.').join(', ') + (files.length > max ? ` +${files.length - max} more` : '');

export const projectName = (root) => (root ? path.basename(root.replace(/\\/g, '/')) || root : 'no project');

export function terminal(list, { color, width = 80, hits, now, limit = Infinity }) {
  const st = (f, s) => styleText(f, s, color);
  const cols = Math.min(Math.max(width, 50), 110);
  const groups = new Map();
  for (const c of list) {
    const root = rootsOf(c)[0] ?? null;
    const k = root ? key(root) : '';
    if (!groups.has(k)) groups.set(k, { root, items: [] });
    groups.get(k).items.push(c);
  }
  const lines = [];
  let left = limit;
  for (const { root, items } of groups.values()) {
    if (left <= 0) break;
    lines.push('', `${st('bold', projectName(root))}  ${st('dim', root ?? '')}`);
    for (const c of items) {
      if (left-- <= 0) break;
      const tag = KINDS[c.kind].padEnd(13);
      lines.push('', `  ${st(COLOR[c.kind], tag)} ${wrap(label(c), cols - 16, 16)}`);
      const files = hits?.get(c.id) ?? c.files;
      const meta = [files.length ? fileList(files) : null, `${age(c.at, now)} ago`, c.id].filter(Boolean).join('  ·  ');
      lines.push(`${' '.repeat(16)}${st('dim', meta)}`);
    }
  }
  return lines.join('\n').replace(/^\n/, '');
}

const mdSafe = (s) => s.replace(/([\\<>])/g, '\\$1').replace(/@(?=[\w-])/g, '@\u200b');

/** A checklist to paste into a pull request. */
export function markdown(list, { hits, title = 'What the agent said it did not do' } = {}) {
  const lines = [`### ${title}`, ''];
  if (!list.length) lines.push('Nothing found.');
  for (const c of list) {
    const files = hits?.get(c.id) ?? c.files;
    const where = files.slice(0, 3).map((f) => `\`${f.rel.replace(/`/g, '')}\``).join(', ');
    lines.push(`- [ ] **${KINDS[c.kind]}**: ${mdSafe(label(c))}${where ? ` (${where}${files.length > 3 ? `, +${files.length - 3}` : ''})` : ''}`);
  }
  return `${lines.join('\n')}\n`;
}

export const json = (list, { hits } = {}) => `${JSON.stringify(list.map((c) => ({
  id: c.id, kind: c.kind, text: redact(c.text), under: c.under ?? null, at: new Date(c.at).toISOString(),
  project: rootsOf(c)[0] ?? null, files: (hits?.get(c.id) ?? c.files).map((f) => f.rel),
  session: c.session, title: c.title, branch: c.branch, looksResolved: Boolean(c.resolved),
})), null, 2)}\n`;

export function detail(c, { color, width = 80 }) {
  const st = (f, s) => styleText(f, s, color);
  const cols = Math.min(Math.max(width, 50), 110);
  const row = (k, v) => (v ? `${st('dim', k.padEnd(9))}${v}` : null);
  return [
    `${st(COLOR[c.kind], KINDS[c.kind])}  ${st('dim', c.id)}`,
    '',
    wrap(redact(c.paragraph || c.text), cols, 0),
    '',
    row('project', rootsOf(c).join(', ')),
    row('session', c.title && redact(c.title)),
    row('when', new Date(c.at).toLocaleString()),
    row('branch', c.branch),
    ...c.files.map((f, i) => row(i ? '' : 'files', f.rel)),
    '',
    `Go back to it:  ${st('bold', `claude --resume ${c.session}`)}`,
    c.cwd ? st('dim', `(run it in ${c.cwd})`) : null,
  ].filter((x) => x !== null).join('\n');
}
