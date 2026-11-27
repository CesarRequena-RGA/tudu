// Syntax-checks every JS file and verifies the service worker caches every app file.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const jsFiles = ['src', 'scripts', 'tests'].flatMap((d) => walk(join(root, d))).filter((f) => f.endsWith('.js'));

for (const file of [...jsFiles, join(root, 'sw.js')]) execFileSync(process.execPath, ['--check', file]);

const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const missing = walk(join(root, 'src')).map((f) => relative(root, f)).filter((f) => !sw.includes(`'${f}'`));
if (missing.length) {
  console.error(`sw.js SHELL is missing: ${missing.join(', ')}`);
  process.exit(1);
}
console.log(`Checked ${jsFiles.length + 1} files.`);
