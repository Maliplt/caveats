// Stops a publish while a placeholder is still in place.
import fs from 'node:fs';

const left = ['package.json', 'README.md', 'LICENSE'].filter((f) => /YOUR-(?:GITHUB-)?NAME/.test(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')));
if (left.length) {
  console.error(`Replace YOUR-NAME and YOUR-GITHUB-NAME first, in: ${left.join(', ')}`);
  process.exit(1);
}
