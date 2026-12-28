// Draws docs/demo.svg from the tool's real output on a made-up project.
import fs from 'node:fs';
import path from 'node:path';
import { main } from '../src/cli.js';
import { git, repo, sink, tmp, write, writeSession } from './fixtures.js';

const dir = tmp();
const base = tmp();
const shop = path.join(base, 'tiny-shop');
fs.renameSync(repo({ 'src/cart.ts': '1', 'src/checkout.ts': '1', 'src/webhooks.ts': '1', 'src/theme.css': '1' }, 'refunds'), shop);
const at = (h) => Date.now() - h * 36e5;
const f = (...names) => names.map((n) => path.join(shop, 'src', n));
writeSession(dir, shop, [{
  ask: 'add partial refunds', edits: f('checkout.ts', 'webhooks.ts'),
  say: 'Partial refunds work end to end in the unit tests.\n\nI could not test the webhook retry, because there is no sandbox key here.\n\n**Before you deploy**\n- Add `REFUND_SECRET` to the server',
}], { start: at(3) });
writeSession(dir, shop, [{
  ask: 'multi currency', edits: f('cart.ts'),
  say: 'The cart now shows three currencies. The exchange rate is still hardcoded to 1.08.\n\nShould I read it from the rates API instead?',
}], { start: at(27) });
writeSession(dir, shop, [{ ask: 'dark mode', edits: f('theme.css'), say: 'Dark mode is in. Not tested on Safari.' }], { start: at(76) });
write(shop, { 'src/checkout.ts': '2', 'src/webhooks.ts': '2', 'src/cart.ts': '2' });
git(shop, 'add', '-A');
git(shop, 'commit', '-qm', 'refunds');

const out = sink();
out.columns = 84;
await main(['--diff'], { out, err: process.stderr, cwd: shop, env: { CLAUDE_CONFIG_DIR: dir, CAVEATS_STATE: path.join(dir, 's.json'), FORCE_COLOR: '1' } });
const text = `\u001b[2m~/tiny-shop (refunds)\u001b[22m\n\u001b[1m$ npx caveats --diff\u001b[22m\n\n${out.text}`.replaceAll(shop, '~/tiny-shop');

const COLORS = { 31: '#ff7b72', 32: '#7ee787', 33: '#f2cc60', 34: '#79c0ff', 35: '#d2a8ff', 36: '#76e3ea' };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rows = text.trimEnd().split('\n');
const W = 780; const L = 21; const X = 24; const Y = 62;
let body = '';
rows.forEach((row, i) => {
  let col = 0; let style = {}; let spans = '';
  for (const part of row.split(/(\u001b\[\d+m)/)) {
    const m = part.match(/^\u001b\[(\d+)m$/);
    if (m) {
      const n = Number(m[1]);
      if (n === 1) style.b = 1; else if (n === 2) style.d = 1; else if (n === 22) { delete style.b; delete style.d; } else if (n === 39) delete style.c; else style.c = COLORS[n];
    } else if (part) {
      const lead = part.length - part.trimStart().length;
      if (part.trim()) spans += `<tspan x="${(X + (col + lead) * 8.43).toFixed(1)}" fill="${style.c ?? (style.d ? '#8b949e' : '#e6edf3')}"${style.b ? ' font-weight="700"' : ''}>${esc(part.trim())}</tspan>`;
      col += part.length;
    }
  }
  if (spans) body += `<text y="${Y + i * L}">${spans}</text>\n`;
});
const H = Y + rows.length * L + 8;
fs.writeFileSync(new URL('../docs/demo.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="caveats --diff listing what the agent said it did not test, beside the changed files">
<rect width="${W}" height="${H}" rx="10" fill="#0d1117"/>
<circle cx="24" cy="22" r="6" fill="#ff5f57"/><circle cx="44" cy="22" r="6" fill="#febc2e"/><circle cx="64" cy="22" r="6" fill="#28c840"/>
<g font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,'DejaVu Sans Mono',monospace" font-size="14" xml:space="preserve">
${body}</g>
</svg>
`);
process.stdout.write(text);
