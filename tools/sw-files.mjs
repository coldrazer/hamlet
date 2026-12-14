// Rewrites the offline file list in web/sw.js from what's in web/, and bumps
// the cache name so phones pick up the new files.   node tools/sw-files.mjs
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(dirname(fileURLToPath(import.meta.url))), 'web');
const SKIP = new Set(['sw.js']);
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = walk(web).map((f) => relative(web, f).split('\\').join('/')).filter((f) => !SKIP.has(f) && !f.startsWith('.')).sort();
const p = join(web, 'sw.js');
let s = readFileSync(p, 'utf8');
const list = `const FILES = [\n  './',\n${files.map((f) => `  '${f}',`).join('\n')}\n];`;
s = s.replace(/const FILES = \[[\s\S]*?\];/, list);
s = s.replace(/const CACHE = 'hamlet-v(\d+)';/, (_, n) => `const CACHE = 'hamlet-v${+n + 1}';`);
writeFileSync(p, s);
console.log(`sw.js: ${files.length} files, ${s.match(/const CACHE = '([^']+)'/)[1]}`);
