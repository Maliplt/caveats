import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { collect, inRepo, touching } from './collect.js';
import { KINDS } from './detect.js';
import { changedFiles } from './git.js';
import { key, repoFinder } from './paths.js';
import { detail, json, markdown, projectName, terminal } from './render.js';
import { claudeDir } from './sessions.js';
import { readDone, writeDone } from './store.js';
import { styleText, wantsColor } from './style.js';

const HELP = `caveats: what your coding agent told you it did not do

  caveats                 this repository, or every project when run outside one
  caveats --diff [base]   only caveats about files you changed since base
  caveats <path>...       only caveats about these files or folders
  caveats show <id>       the full text, the session, and how to resume it
  caveats done <id>...    hide it; "caveats undo <id>" brings it back

Options
  -a, --all               every project
  -k, --kind <list>       ${Object.keys(KINDS).join(', ')}
      --since <days>      how far back to look (default 30)
      --limit <n>         how many to print (default 20, 0 for all)
      --resolved          include ones a later message says are settled, and done ones
      --md                a Markdown checklist, ready for a pull request
      --json              for scripts
      --strict            exit 1 when anything is found, for hooks and CI
  -h, --help   -v, --version

Reads Claude Code session files on this computer. Sends nothing anywhere.
`;

class Usage extends Error {}

const number = (v, name) => {
  if (!/^\d+(\.\d+)?$/.test(v)) throw new Usage(`--${name} needs a number, got "${v}"`);
  return Number(v);
};

/** --diff takes an optional value, which parseArgs cannot express. */
function takeDiff(argv) {
  const rest = [];
  let diff = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--') { rest.push(...argv.slice(i)); break; }
    if (argv[i].startsWith('--diff=')) diff = { base: argv[i].slice(7) || undefined };
    else if (argv[i] === '--diff') {
      const next = argv[i + 1];
      diff = { base: next && !next.startsWith('-') ? argv[++i] : undefined };
    } else rest.push(argv[i]);
  }
  return { diff, rest };
}

export async function main(argv, io = {}) {
  const { out = process.stdout, err = process.stderr, env = process.env, cwd = process.cwd() } = io;
  try {
    return run(argv, { out, err, env, cwd });
  } catch (e) {
    err.write(`caveats: ${e.message}\n`);
    if (e instanceof Usage || e.code?.startsWith('ERR_PARSE_ARGS')) err.write('Try "caveats --help".\n');
    return 2;
  }
}

function run(argv, { out, err, env, cwd }) {
  const { diff, rest } = takeDiff(argv);
  const { values: o, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      all: { type: 'boolean', short: 'a' }, kind: { type: 'string', short: 'k' }, since: { type: 'string' },
      limit: { type: 'string' }, resolved: { type: 'boolean' }, md: { type: 'boolean' }, json: { type: 'boolean' },
      strict: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
    },
  });
  if (o.help) { out.write(HELP); return 0; }
  if (o.version) {
    out.write(`${JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version}\n`);
    return 0;
  }
  const kinds = o.kind?.split(',').map((k) => k.trim());
  for (const k of kinds ?? []) if (!KINDS[k]) throw new Usage(`no such kind: ${k} (${Object.keys(KINDS).join(', ')})`);
  const days = number(o.since ?? '30', 'since');
  const limit = number(o.limit ?? '20', 'limit') || Infinity;
  const command = ['show', 'done', 'undo'].includes(positionals[0]) ? positionals[0] : null;
  if (diff && (command || o.all)) throw new Usage('--diff works on one repository');

  const dir = claudeDir(env);
  if (!fs.existsSync(path.join(dir, 'projects'))) {
    throw new Error(`no Claude Code sessions in ${dir} (set CLAUDE_CONFIG_DIR if yours live elsewhere)`);
  }
  const locate = repoFinder();
  const { caveats, stats } = collect({ dir, since: days ? Date.now() - days * 864e5 : 0, locate });
  if (stats.badFiles) err.write(`caveats: could not read ${stats.badFiles} session file(s)\n`);
  const done = readDone(env);
  const color = wantsColor(out, env);
  const width = out.columns || 80;

  if (command) return act(command, positionals.slice(1), { caveats, done, env, out, color, width });

  const repo = locate(cwd).root;
  const here = o.all ? null : repo;
  let list = caveats;
  let hits = null;
  let scope = here ? projectName(here) : 'all projects';
  if (diff) {
    if (!repo) throw new Error('--diff needs a git repository');
    const { files, base } = changedFiles(cwd, diff.base);
    const set = new Set(files.map((f) => key(f)));
    hits = new Map(list.map((c) => [c.id, touching(c, repo, set)]).filter(([, f]) => f.length));
    list = list.filter((c) => hits.has(c.id));
    scope = `${files.length} file${files.length === 1 ? '' : 's'} changed since ${base}`;
  } else if (positionals.length) {
    const want = positionals.map((p) => {
      const full = path.resolve(cwd, p);
      const at = locate(full, cwd);
      return at.root ? { root: key(at.root), rel: key(at.rel) } : { root: null };
    });
    const match = (f) => f.root && want.some((w) => w.root === key(f.root) && (!w.rel || key(f.rel) === w.rel || key(f.rel).startsWith(`${w.rel}/`)));
    hits = new Map(list.map((c) => [c.id, c.files.filter(match)]).filter(([, f]) => f.length));
    list = list.filter((c) => hits.has(c.id));
    scope = positionals.join(', ');
  } else if (here) list = list.filter((c) => inRepo(c, here));

  if (kinds) list = list.filter((c) => kinds.includes(c.kind));
  const open = list.filter((c) => !c.resolved && !done[c.id]);
  const hidden = list.length - open.length;
  if (!o.resolved) list = open;

  if (o.json) out.write(json(list, { hits }));
  else if (o.md) out.write(markdown(list, { hits }));
  else {
    const st = (f, s) => styleText(f, s, color);
    if (list.length) {
      out.write(`${terminal(list, { color, width, hits, limit })}\n\n`);
      const more = list.length - limit;
      out.write(`${st('bold', `${list.length} caveat${list.length === 1 ? '' : 's'}`)} in ${scope}${more > 0 ? `, ${more} not shown (--limit 0)` : ''}\n`);
    } else out.write(`No open caveats in ${scope}.\n`);
    const notes = [days ? `${stats.sessions} session${stats.sessions === 1 ? '' : 's'} from the last ${days} days` : `${stats.sessions} sessions`];
    if (hidden && !o.resolved) notes.push(`${hidden} settled or done, hidden (--resolved)`);
    out.write(`${st('dim', notes.join('  ·  '))}\n`);
  }
  return o.strict && open.length ? 1 : 0;
}

function act(command, ids, { caveats, done, env, out, color, width }) {
  if (!ids.length) throw new Usage(`"caveats ${command}" needs an id`);
  const find = (id) => {
    const hits = caveats.filter((c) => c.id.startsWith(id.toLowerCase()));
    if (!hits.length) throw new Error(`no caveat ${id}`);
    if (hits.length > 1) throw new Error(`${id} fits ${hits.length} caveats, type more of it`);
    return hits[0];
  };
  const picked = ids.map(find);
  if (command === 'show') { out.write(`${picked.map((c) => detail(c, { color, width })).join('\n\n')}\n`); return 0; }
  for (const c of picked) {
    if (command === 'done') done[c.id] = new Date().toISOString().slice(0, 10);
    else delete done[c.id];
    out.write(`${command === 'done' ? 'Hidden' : 'Back'}: ${c.id}  ${c.text}\n`);
  }
  writeDone(done, env);
  return 0;
}
