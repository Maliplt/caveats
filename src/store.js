// The one file caveats writes: the ids you marked as handled.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const file = (env = process.env) => env.CAVEATS_STATE || path.join(os.homedir(), '.caveats.json');

export function readDone(env) {
  let text;
  try { text = fs.readFileSync(file(env), 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw e;
  }
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`${file(env)} is not valid JSON; fix or remove it`); }
  return data?.done && typeof data.done === 'object' ? data.done : {};
}

export function writeDone(done, env) {
  const to = file(env);
  const tmp = `${to}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ done }, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, to);
}
