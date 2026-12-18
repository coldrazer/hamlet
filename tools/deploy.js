// Add-on 39: one-command deploy.
//   npm run deploy:check   checks only: tests, no keys in the repo, host config
//   npm run deploy         the checks, then `fly deploy` (Fly.io bills for this)
//   npm run deploy:check -- --vps   checks for a plain Linux server with systemd
//                                   (the hamlet-demo EC2 box): see deploy/AWS.md
// Secrets never go in the repo: set them on the host, e.g.
//   fly secrets set FIREWORKS_API_KEY=... ADMIN_TOKEN=...
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const checkOnly = process.argv.includes('--check');
const vps = process.argv.includes('--vps');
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

if (vps) {
  const unit = existsSync(join(root, 'deploy', 'hamlet.service')) ? readFileSync(join(root, 'deploy', 'hamlet.service'), 'utf8') : '';
  if (!unit) bad('deploy/hamlet.service is missing');
  else {
    (/^Environment=PUBLIC_DEMO=1$/m.test(unit) ? ok : bad)('systemd unit runs with PUBLIC_DEMO=1 (public caps)');
    (/^Environment=PORT=8787$/m.test(unit) && /^Environment=HOST=0\.0\.0\.0$/m.test(unit) ? ok : bad)('systemd unit listens on 0.0.0.0:8787');
    (!/^Environment=TRUST_PROXY=1$/m.test(unit) ? ok : bad)('TRUST_PROXY stays off (players reach Node directly)');
    (!/--demo/.test(unit) ? ok : bad)('no --demo flag, so a key set on the server turns live mode on');
    (!/FIREWORKS_API_KEY=\S/.test(unit.replace(/^#.*$/gm, '')) ? ok : bad)('no key in the unit file; it reads /etc/hamlet/hamlet.env');
  }
  const major = +process.versions.node.split('.')[0];
  (major >= 20 ? ok : bad)(`Node ${process.versions.node} (needs 20 or newer)`);
  if (existsSync(join(root, '.env'))) console.log('  note a .env file is in this folder; on the server keep secrets in /etc/hamlet/hamlet.env instead');
} else {
  const fly = existsSync(join(root, 'fly.toml')) ? readFileSync(join(root, 'fly.toml'), 'utf8') : '';
  if (/hamlet-CHANGE-ME/.test(fly)) bad('fly.toml: set `app` to your Fly app name (fly apps create <name>)');
  else ok('fly.toml app name set');
}
console.log('  note set FIREWORKS_API_KEY and ADMIN_TOKEN (16+ characters) as host secrets, not in files');
console.log('  note the public build uses PUBLIC_DEMO=1: $1 a game, per-visitor limits, $3 an hour overall');

if (problems.length) { console.log(`\n${problems.length} thing(s) to fix before deploying.`); process.exit(1); }
if (checkOnly || vps) { console.log(vps ? '\nReady for the server: follow deploy/AWS.md.' : '\nReady. `npm run deploy` deploys with flyctl.'); process.exit(0); }
const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['fly'], { encoding: 'utf8' });
if (which.status !== 0) { console.log('\nflyctl isn’t installed. See https://fly.io/docs/flyctl/install/, or deploy the Dockerfile to any host (render.yaml is there for Render).'); process.exit(1); }
console.log('\nDeploying with `fly deploy`…');
process.exit(spawnSync('fly', ['deploy'], { cwd: root, stdio: 'inherit' }).status ?? 1);

function readdirTests() {
  return readdirSync(join(root, 'test')).filter((f) => f.endsWith('.test.js')).map((f) => join('test', f));
}
