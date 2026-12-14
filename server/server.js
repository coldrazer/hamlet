// Serves the game and proxies model calls to Fireworks.
//   FIREWORKS_API_KEY=... node server/server.js       (live + demo)
//   node server/server.js --demo                      (demo only)
//   PUBLIC_DEMO=1 lowers the per-session cap to the public figure.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG } from '../web/core/config.js';
import { PRICES } from '../web/core/prices.js';
import { createProxy } from './proxy.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const webDir = join(root, 'web');

function loadEnv() {
  const p = join(root, '.env');
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

function loadConfig() {
  const p = join(root, 'config', 'hamlet.config.json');
  const over = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
  return { ...DEFAULT_CONFIG, ...over, models: { ...DEFAULT_CONFIG.models, ...over.models }, lanes: { ...DEFAULT_CONFIG.lanes, ...over.lanes }, caps: { ...DEFAULT_CONFIG.caps, ...over.caps } };
}

loadEnv();
const config = loadConfig();
const demoOnly = process.argv.includes('--demo');
const apiKey = demoOnly ? '' : process.env.FIREWORKS_API_KEY || '';
const publicDemo = process.env.PUBLIC_DEMO === '1';
const proxy = createProxy({ config, apiKey, env: process.env, publicDemo });
const port = +(process.env.PORT || 8787);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/config' && req.method === 'GET') {
    return send(res, 200, {
      live: !!apiKey,
      models: config.models,
      prices: PRICES,
      caps: { sessionUsd: publicDemo ? config.caps.publicSessionUsd : config.caps.sessionUsd, hourlyUsd: config.caps.hourlyUsd },
      sendReasoningEffort: config.sendReasoningEffort,
    });
  }
  if (url.pathname === '/api/think' && req.method === 'POST') {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 64_000) return send(res, 413, { error: 'Too large' }); }
    let body;
    try { body = JSON.parse(raw); } catch { return send(res, 400, { error: 'Bad JSON' }); }
    const out = await proxy.think(body);
    return send(res, out.status, out.body);
  }
  // Static files from web/.
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  if (path === '/' || path === '\\') path = '/index.html';
  const file = join(webDir, path);
  if (!file.startsWith(webDir)) return send(res, 403, 'Forbidden', 'text/plain');
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error('not a file');
    return send(res, 200, await readFile(file), TYPES[extname(file)] || 'application/octet-stream');
  } catch {
    return send(res, 404, 'Not found', 'text/plain');
  }
});

server.listen(port, () => {
  console.log(`Hamlet on http://localhost:${port}  (${apiKey ? 'live: Fireworks key loaded' : 'demo only: no key'}${publicDemo ? ', public caps' : ''})`);
});
