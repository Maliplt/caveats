import fs from 'node:fs';
import nodePath from 'node:path';

const MANAGED_WORKTREE = /^(.*?)[\\/]\.claude[\\/]worktrees[\\/][^\\/]+(?=[\\/]|$)/;

/** One spelling per path, so C:\App\a.js and c:/app/a.js compare equal on Windows. */
export function key(p, platform = process.platform) {
  const s = p.replace(/\\/g, '/').replace(/(?<=.)\/+$/, '');
  return platform === 'win32' ? s.toLowerCase() : platform === 'darwin' ? s.toLowerCase().normalize('NFC') : s;
}

/** Maps a file or folder to the repository it belongs to, main checkout and worktrees alike. */
export function repoFinder({ path = nodePath, io = fs } = {}) {
  const seen = new Map();
  // Git writes the real path of the main checkout into a worktree, while a session may have come
  // through a link or a short Windows name (C:\Users\RUNNER~1). One repository, one root.
  const real = (dir) => {
    try { return io.realpathSync.native(dir); } catch { return dir; }
  };
  const up = (dir) => {
    if (seen.has(dir)) return seen.get(dir);
    let hit = null;
    const dot = path.join(dir, '.git');
    let st = null;
    try { st = io.statSync(dot); } catch { /* not here */ }
    if (st?.isDirectory()) hit = { root: real(dir), top: dir };
    else if (st?.isFile()) hit = { root: real(mainCheckout(dir, dot) ?? dir), top: dir };
    else {
      const parent = path.dirname(dir);
      hit = parent === dir ? null : up(parent);
    }
    seen.set(dir, hit);
    return hit;
  };
  const mainCheckout = (dir, dot) => {
    try {
      const to = io.readFileSync(dot, 'utf8').match(/^gitdir:\s*(.+?)\s*$/m)?.[1];
      const full = to && path.resolve(dir, to);
      // <main>/.git/worktrees/<name>; a submodule points at .git/modules and stays itself.
      const m = full?.match(/^(.*)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/);
      return m ? m[1] : null;
    } catch { return null; }
  };
  /** { root, rel } for a path. rel is '' for the root itself. */
  return function locate(p, fallbackRoot) {
    const norm = path.normalize(p);
    // A deleted Claude worktree has no .git left to ask, but its path says where it was.
    const wt = norm.match(MANAGED_WORKTREE);
    if (wt) return { root: real(wt[1]), rel: slash(path.relative(wt[0], norm)) };
    const hit = up(norm);
    if (hit) return { root: hit.root, rel: slash(path.relative(hit.top, norm)) };
    if (fallbackRoot) {
      const rel = path.relative(fallbackRoot, norm);
      if (!rel.startsWith('..') && !path.isAbsolute(rel)) return { root: fallbackRoot, rel: slash(rel) };
    }
    return { root: null, rel: slash(norm) };
  };
}

const slash = (p) => p.replace(/\\/g, '/');
