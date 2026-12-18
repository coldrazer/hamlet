// Serves the game and proxies model calls to Fireworks.
//   FIREWORKS_API_KEY=... node server/server.js       (live + demo)
//   node server/server.js --demo                      (demo only)
//   PUBLIC_DEMO=1     public caps, per-visitor limits
//   ADMIN_TOKEN=...   turns on /admin (16+ characters; keep it in .env)
//   TRUST_PROXY=1     behind a host's proxy: read the visitor from its header
//   LOG_DIR, DATA_DIR where logs and save codes go (default ./logs, ./data)
//   ALERT_WEBHOOK_URL optional: spend alerts are also posted here as JSON
//   PACKS_DIR         content packs folder (default ./content/packs)
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG } from '../web/core/config.js';
import { createApp } from './app.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function loadEnv() {
  const p = join(root, '.env');
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

export function loadConfig() {
  const p = join(root, 'config', 'hamlet.config.json');
  const over = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
  return { ...DEFAULT_CONFIG, ...over, models: { ...DEFAULT_CONFIG.models, ...over.models }, lanes: { ...DEFAULT_CONFIG.lanes, ...over.lanes }, caps: { ...DEFAULT_CONFIG.caps, ...over.caps } };
}

loadEnv();
const env = process.env;
const demoOnly = process.argv.includes('--demo');
const apiKey = demoOnly ? '' : env.FIREWORKS_API_KEY || '';
const publicDemo = env.PUBLIC_DEMO === '1';
const adminToken = env.ADMIN_TOKEN || '';
const { server } = createApp({
  config: loadConfig(), apiKey, env, publicDemo, adminToken, echo: true,
  trustProxy: env.TRUST_PROXY === '1',
  logDir: env.LOG_DIR || join(root, 'logs'),
  dataDir: env.DATA_DIR || join(root, 'data'),
  packsDir: env.PACKS_DIR || join(root, 'content', 'packs'),
});
const port = +(env.PORT || 8787);
server.listen(port, env.HOST || undefined, () => {
  const admin = adminToken.length >= 16 ? `, admin page at /admin` : adminToken ? ' (ADMIN_TOKEN too short: admin off)' : '';
  console.log(`Hamlet on http://localhost:${port}  (${apiKey ? 'live: Fireworks key loaded' : 'demo only: no key'}${publicDemo ? ', public caps' : ''}${admin})`);
});
