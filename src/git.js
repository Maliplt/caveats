import { execFileSync } from 'node:child_process';

const git = (cwd, args) => execFileSync('git', args, {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, windowsHide: true,
});
const attempt = (cwd, args) => { try { return git(cwd, args).trim() || null; } catch { return null; } };
const list = (s) => s.split('\0').filter(Boolean);

/** Paths (relative to the repo) changed since `base`, uncommitted and new files included. */
export function changedFiles(cwd, base) {
  if (base?.startsWith('-')) throw new Error(`not a git revision: ${base}`);
  const top = attempt(cwd, ['rev-parse', '--show-toplevel']);
  if (!top) throw new Error('--diff needs a git repository');
  const from = base ? verify(top, base) : defaultBase(top);
  const files = new Set(list(git(top, ['ls-files', '--others', '--exclude-standard', '-z'])));
  // --no-renames lists the old name too, which is where the agent may have edited it.
  if (from) for (const f of list(git(top, ['diff', '--name-only', '--no-renames', '-z', from.rev, '--']))) files.add(f);
  else for (const f of list(git(top, ['ls-files', '-z']))) files.add(f);
  return { files: [...files], base: from?.name ?? 'the first commit' };
}

function verify(top, base) {
  // main...HEAD style: compare from where the branch left main.
  const fork = attempt(top, ['merge-base', base, 'HEAD']);
  if (!fork) throw new Error(`git does not know "${base}"`);
  return { rev: fork, name: base };
}

function defaultBase(top) {
  const head = attempt(top, ['rev-parse', '--verify', '-q', 'HEAD']);
  if (!head) return null;
  const remote = attempt(top, ['symbolic-ref', '--short', '-q', 'refs/remotes/origin/HEAD']);
  for (const name of [remote, 'origin/main', 'origin/master', 'main', 'master'].filter(Boolean)) {
    const fork = attempt(top, ['merge-base', name, 'HEAD']);
    if (fork) return { rev: fork, name };
  }
  return { rev: head, name: 'HEAD' };
}
