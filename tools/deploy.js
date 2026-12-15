// Add-on 39: one-command deploy.
//   npm run deploy:check   checks only: tests, no keys in the repo, host config
//   npm run deploy         the checks, then `fly deploy` (Fly.io bills for this)
// Secrets never go in the repo: set them on the host, e.g.
//   fly secrets set FIREWORKS_API_KEY=... ADMIN_TOKEN=...
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const checkOnly = process.argv.includes('--check');
const problems = [];
const ok = (m) => console.log('  ok   ' + m);
const bad = (m) => { problems.push(m); console.log('  STOP ' + m); };

console.log('Hamlet deploy checks');
const t = spawnSync(process.execPath, ['--test', ...readdirTests()], { cwd: root, encoding: 'utf8' });
(t.status === 0 ? ok : bad)(t.status === 0 ? 'tests pass' : 'tests fail: run npm test');

try {
  const hits = execFileSync('git', ['grep', '-nIE', '\\b(fw|sk)_[A-Za-z0-9]{20,}', '--', '.', ':!test/*'], { cwd: root, encoding: 'utf8' }).trim();
  bad(`something like an API key is committed:\n${hits.split('\n').map((l) => '       ' + l.slice(0, 60)).join('\n')}`);
} catch (e) { if (e.status === 1) ok('no keys committed'); else console.log('  note git not available, skipped the key scan'); }

const fly = existsSync(join(root, 'fly.toml')) ? readFileSync(join(root, 'fly.toml'), 'utf8') : '';
if (/hamlet-CHANGE-ME/.test(fly)) bad('fly.toml: set `app` to your Fly app name (fly apps create <name>)');
else ok('fly.toml app name set');
console.log('  note set FIREWORKS_API_KEY and ADMIN_TOKEN (16+ characters) as host secrets, not in files');
console.log('  note the public build uses PUBLIC_DEMO=1: $1 a game, per-visitor limits, $3 an hour overall');

if (problems.length) { console.log(`\n${problems.length} thing(s) to fix before deploying.`); process.exit(1); }
if (checkOnly) { console.log('\nReady. `npm run deploy` deploys with flyctl.'); process.exit(0); }
const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['fly'], { encoding: 'utf8' });
if (which.status !== 0) { console.log('\nflyctl isn’t installed. See https://fly.io/docs/flyctl/install/, or deploy the Dockerfile to any host (render.yaml is there for Render).'); process.exit(1); }
console.log('\nDeploying with `fly deploy`…');
process.exit(spawnSync('fly', ['deploy'], { cwd: root, stdio: 'inherit' }).status ?? 1);

function readdirTests() {
  return readdirSync(join(root, 'test')).filter((f) => f.endsWith('.test.js')).map((f) => join('test', f));
}
