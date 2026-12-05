// Syntax-checks every JS file and verifies the service worker caches every app file
// (including the prebuilt note editor, vendor/editor.js).
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const jsFiles = ['src', 'scripts', 'tests', 'editor', 'mcp'].flatMap((d) => walk(join(root, d))).filter((f) => f.endsWith('.js'));

for (const file of [...jsFiles, join(root, 'sw.js')]) execFileSync(process.execPath, ['--check', file]);

const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const appFiles = [...walk(join(root, 'src')), ...walk(join(root, 'vendor'))].map((f) => relative(root, f)).filter((f) => f.endsWith('.js'));
if (!appFiles.includes('vendor/editor.js')) {
  console.error('vendor/editor.js is missing: run npm run build:editor');
  process.exit(1);
}
const missing = appFiles.filter((f) => !sw.includes(`'${f}'`));
if (missing.length) {
  console.error(`sw.js SHELL is missing: ${missing.join(', ')}`);
  process.exit(1);
}
console.log(`Checked ${jsFiles.length + 1} files.`);
