// The Hamlet server as a function, so tests and the load test can start it
// on any port with a fake upstream. server.js starts the real one.
import http from 'node:http';
import { readFile, stat, writeFile, mkdir, rename } from 'node:fs/promises';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { PRICES } from '../web/core/prices.js';
import { createProxy } from './proxy.js';
import { createLog } from './log.js';
import { createLimiter } from './limits.js';
import { createStats, cleanEvent } from './stats.js';
import { createSaveStore, CODE_RE } from './saves.js';
import { createDailyBoard } from './daily.js';
import { createAlerter } from './alerts.js';
import { createFlagStore, cleanFlag } from './flags.js';
import { createAccountStore } from './accounts.js';
import { createWeeklyBoard } from './weekly.js';
import { createPackStore } from './packs.js';
import { ERRANDS } from '../web/core/errands.js';
import { isoWeek } from '../web/core/weekly.js';
import { utcDate } from '../web/core/daily.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const webDir = join(root, 'web');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'SAMEORIGIN', 'permissions-policy': 'camera=(), geolocation=()' };

export function createApp({
  config, apiKey = '', env = {}, publicDemo = false, fetchImpl = fetch, now = () => Date.now(),
  logDir = null, dataDir = null, trustProxy = false, adminToken = '', echo = false, alertFetch = fetch,
  packsDir = join(root, 'content', 'packs'),
} = {}) {
  const log = createLog({ dir: logDir, now, echo });
  const alerts = createAlerter({ log, webhookUrl: env.ALERT_WEBHOOK_URL || '', fetchImpl: alertFetch, now });
  const proxy = createProxy({ config, apiKey, env, publicDemo, fetchImpl, now, onAlert: (a) => alerts.fire(a) });
  // Production add-on 2: the spend ledger is kept in DATA_DIR, so a restart
  // never resets the hourly cap or a visitor's daily limit.
  const spendFile = dataDir ? join(dataDir, 'spend.json') : null;
  if (spendFile && existsSync(spendFile)) { try { proxy.importState(JSON.parse(readFileSync(spendFile, 'utf8'))); } catch (e) { log.error('spend-load', e); } }
  async function saveSpend() {
    if (!spendFile) return;
    await mkdir(dataDir, { recursive: true });
    await writeFile(spendFile + '.tmp', JSON.stringify(proxy.exportState()));
    await rename(spendFile + '.tmp', spendFile);
  }
  const limiter = createLimiter({ now });
  const stats = createStats({ now });
  const saves = createSaveStore({ dir: dataDir ? join(dataDir, 'saves') : null, now });
  const daily = createDailyBoard({ dir: dataDir ? join(dataDir, 'daily') : null, now });
  const flags = createFlagStore({ dir: dataDir ? join(dataDir, 'flags') : null, now });
  // Production add-ons 6 to 9.
  const accounts = createAccountStore({ dir: dataDir ? join(dataDir, 'accounts') : null, now });
  const packs = createPackStore({ dir: packsDir, now, log });
  const replays = createSaveStore({ dir: dataDir ? join(dataDir, 'replays') : null, now, maxSaves: 5000 });
  const weekly = createWeeklyBoard({ dir: dataDir ? join(dataDir, 'weekly') : null, now, errands: () => new Set([...Object.keys(ERRANDS), 'custom', ...packs.errandKeys()]) });
  packs.load().catch((e) => log.error('packs', e));
  // Visitor ids are a salted hash of the address. With DATA_DIR the salt is
  // kept, so per-visitor limits hold across a restart; it never leaves the box.
  const salt = (() => {
    const f = dataDir ? join(dataDir, 'visitor-salt') : null;
    try { if (f && existsSync(f)) { const v = readFileSync(f, 'utf8').trim(); if (/^[0-9a-f]{32}$/.test(v)) return v; } } catch { /* make a new one */ }
    const v = randomBytes(16).toString('hex');
    try { if (f) { mkdirSync(dataDir, { recursive: true }); writeFileSync(f, v, { mode: 0o600 }); } } catch { /* in memory only */ }
    return v;
  })();
  const adminHash = adminToken && adminToken.length >= 16 ? createHash('sha256').update(adminToken).digest() : null;
  const startedAt = now();
  const features = { feedback: true, analytics: true, cloudSave: true, logs: true, daily: true, flags: true, accounts: true, weekly: true, replays: true, packs: true };

  function visitorOf(req) {
    const fwd = trustProxy ? String(req.headers['fly-client-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
    const ip = fwd || req.socket?.remoteAddress || 'unknown';
    return createHash('sha256').update(salt + ip).digest('hex').slice(0, 12);
  }
  function isAdmin(req) {
    if (!adminHash) return false;
    const m = String(req.headers.authorization || '').match(/^Bearer (.+)$/);
    if (!m) return false;
    return timingSafeEqual(createHash('sha256').update(m[1]).digest(), adminHash);
  }
  function send(res, status, body, type = 'application/json', extra = {}) {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...SECURITY, ...extra });
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  }
  async function readJson(req, limit) {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > limit) return { tooBig: true }; }
    try { return { body: JSON.parse(raw) }; } catch { return { bad: true }; }
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    const visitor = visitorOf(req);
    if (p === '/healthz') return send(res, 200, { ok: true, live: !!apiKey, paused: proxy.isPaused(), upSeconds: Math.round((now() - startedAt) / 1000) });
    if (p === '/api/config' && req.method === 'GET') {
      return send(res, 200, {
        live: !!apiKey && !proxy.isPaused(),
        paused: proxy.isPaused(),
        models: config.models,
        prices: PRICES,
        caps: { sessionUsd: publicDemo ? config.caps.publicSessionUsd : config.caps.sessionUsd, hourlyUsd: config.caps.hourlyUsd },
        sendReasoningEffort: config.sendReasoningEffort,
        features,
      });
    }
    if (p === '/api/think' && req.method === 'POST') {
      const r = await readJson(req, 64_000);
      if (r.tooBig) return send(res, 413, { error: 'Too large' });
      if (r.bad) return send(res, 400, { error: 'Bad JSON' });
      const out = await proxy.think(r.body, { visitor });
      if (out.status >= 500) log.write('request', { status: out.status, code: out.body.code, visitor });
      if (out.body.code === 'guard') log.write('guard', { visitor });
      if (out.body.code === 'upstream') log.error('upstream', out.body.error, { visitor });
      return send(res, out.status, out.body);
    }
    // Add-on 35: errors from players' browsers.
    if (p === '/api/log' && req.method === 'POST') {
      if (!limiter.hit('log:' + visitor, 20, 600_000)) return send(res, 429, { error: 'Too many' });
      const r = await readJson(req, 4_000);
      if (!r.body) return send(res, 400, { error: 'Bad' });
      const b = r.body;
      log.write('error', { where: 'browser', message: String(b.message || '').slice(0, 300), stack: String(b.stack || '').slice(0, 1200), source: String(b.source || '').slice(0, 120), game: String(b.game || '').slice(0, 16), visitor });
      return send(res, 204, '');
    }
    // Add-on 36: anonymous play events.
    if (p === '/api/event' && req.method === 'POST') {
      if (!limiter.hit('ev:' + visitor, 120, 3600_000)) return send(res, 429, { error: 'Too many' });
      const r = await readJson(req, 2_000);
      const e = cleanEvent(r.body);
      if (!e) return send(res, 400, { error: 'Bad event' });
      stats.record(e);
      log.write('event', { ...e, visitor });
      return send(res, 204, '');
    }
    // Add-on 37: feedback from inside the game.
    if (p === '/api/feedback' && req.method === 'POST') {
      if (!limiter.hit('fb:' + visitor, 5, 3600_000)) return send(res, 429, { error: 'That’s plenty for one hour, thank you.' });
      const r = await readJson(req, 4_000);
      const text = String(r.body?.text || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 1000);
      if (!text) return send(res, 400, { error: 'Write something first' });
      const rating = ['good', 'ok', 'bad'].includes(r.body.rating) ? r.body.rating : null;
      const ctx = r.body.context && typeof r.body.context === 'object' ? { day: +r.body.context.day || null, errand: String(r.body.context.errand || '').slice(0, 24), code: String(r.body.context.code || '').slice(0, 24), mode: r.body.context.mode === 'live' ? 'live' : 'demo' } : null;
      log.write('feedback', { text, rating, context: ctx, visitor });
      return send(res, 200, { ok: true });
    }
    // Production add-on 10: flag a bad villager line with its model and prompt.
    if (p === '/api/flag' && req.method === 'POST') {
      if (!limiter.hit('flag:' + visitor, 20, 3600_000)) return send(res, 429, { error: 'That’s plenty of flags for one hour, thank you.' });
      const r = await readJson(req, 48_000);
      if (r.tooBig) return send(res, 413, { error: 'Too large' });
      const f = cleanFlag(r.body);
      if (!f) return send(res, 400, { error: 'Nothing to flag' });
      await flags.add(f).catch((e) => log.error('flag', e));
      return send(res, 200, { ok: true });
    }
    // Production add-on 9: content packs.
    if (p === '/api/packs' && req.method === 'GET') {
      if (!limiter.hit('packs:' + visitor, 120, 3600_000)) return send(res, 429, { error: 'Too many' });
      return send(res, 200, { packs: await packs.list() });
    }
    // Production add-on 7: weekly boards by errand.
    if (p === '/api/weekly' && req.method === 'GET') {
      if (!limiter.hit('wget:' + visitor, 120, 3600_000)) return send(res, 429, { error: 'Too many' });
      const week = url.searchParams.get('week') || isoWeek(now());
      return send(res, 200, { week, errand: url.searchParams.get('errand') || '', ...(await weekly.top(week, String(url.searchParams.get('errand') || ''))) });
    }
    if (p === '/api/weekly' && req.method === 'POST') {
      if (!limiter.hit('wpost:' + visitor, 20, 86_400_000)) return send(res, 429, { error: 'That’s enough scores for today' });
      const r = await readJson(req, 1_000);
      if (!r.body) return send(res, 400, { error: 'Bad score' });
      const out = await weekly.submit(r.body, visitor).catch((e) => { log.error('weekly', e); return { ok: false, why: 'Couldn’t store the score' }; });
      return send(res, out.ok ? 200 : 400, out.ok ? { ranks: out.ranks } : { error: out.why });
    }
    // Production add-on 8: a finished game kept under a code, opened as a replay.
    if (p === '/api/replay' && req.method === 'POST') {
      if (!limiter.hit('rsave:' + visitor, 10, 86_400_000)) return send(res, 429, { error: 'Too many replay links from here today' });
      const r = await readJson(req, 2_100_000);
      if (r.tooBig) return send(res, 413, { error: 'Game too large' });
      if (!r.body?.save?.sim?.gameOver) return send(res, 400, { error: 'Only a finished game can be shared' });
      const out = await replays.put(r.body.save).catch((e) => { log.error('replay', e); return { ok: false, why: 'Couldn’t store the replay' }; });
      return send(res, out.ok ? 200 : 400, out.ok ? { code: out.code, expiresDays: out.expiresDays } : { error: out.why });
    }
    if (p.startsWith('/api/replay/') && req.method === 'GET') {
      if (!limiter.hit('rload:' + visitor, 60, 3600_000)) return send(res, 429, { error: 'Too many tries' });
      const code = decodeURIComponent(p.slice('/api/replay/'.length)).toLowerCase();
      if (!CODE_RE.test(code)) return send(res, 400, { error: 'That doesn’t look like a replay link' });
      const save = await replays.get(code);
      return save ? send(res, 200, { save }) : send(res, 404, { error: 'No replay with that link (they last 30 days)' });
    }
    // Production add-on 6: optional accounts with cloud saves.
    if (p === '/api/account' && req.method === 'POST') {
      if (!limiter.hit('acct:' + visitor, 3, 86_400_000)) return send(res, 429, { error: 'Too many new accounts from here today' });
      const out = await accounts.create();
      return send(res, out.ok ? 200 : 503, out.ok ? { id: out.id, key: out.key } : { error: out.why });
    }
    if (p === '/api/account/link' && req.method === 'POST') {
      if (!limiter.hit('link:' + visitor, 10, 3600_000)) return send(res, 429, { error: 'Too many tries' });
      const r = await readJson(req, 200);
      const out = await accounts.link(r.body?.code);
      return send(res, out.ok ? 200 : 400, out.ok ? { id: out.id, key: out.key } : { error: out.why });
    }
    if (p === '/api/account' || p.startsWith('/api/account/')) {
      if (!limiter.hit('acctuse:' + visitor, 120, 3600_000)) return send(res, 429, { error: 'Too many' });
      const a = await accounts.auth(req.headers.authorization);
      if (!a) return send(res, 401, { error: 'Not signed in on this device' });
      if (p === '/api/account' && req.method === 'GET') return send(res, 200, accounts.view(a));
      if (p === '/api/account' && req.method === 'DELETE') { await accounts.remove(a); return send(res, 200, { ok: true }); }
      if (p === '/api/account/name' && req.method === 'POST') {
        const r = await readJson(req, 300);
        const out = await accounts.setName(a, r.body?.name);
        return send(res, out.ok ? 200 : 400, out.ok ? { name: out.name } : { error: out.why });
      }
      if (p === '/api/account/pair' && req.method === 'POST') return send(res, 200, accounts.pairCode(a));
      if (p === '/api/account/saves' && req.method === 'POST') {
        const r = await readJson(req, 2_100_000);
        if (r.tooBig) return send(res, 413, { error: 'Save too large' });
        const out = await accounts.putSave(a, r.body?.save);
        return send(res, out.ok ? 200 : 400, out.ok ? { kept: out.kept } : { error: out.why });
      }
      const m = p.match(/^\/api\/account\/saves\/(\d)$/);
      if (m && req.method === 'GET') { const save = accounts.getSave(a, m[1]); return save ? send(res, 200, { save }) : send(res, 404, { error: 'No save in that slot' }); }
      return send(res, 404, { error: 'Not found' });
    }
    // Add-on 38: save codes.
    if (p === '/api/save' && req.method === 'POST') {
      if (!limiter.hit('save:' + visitor, 20, 86_400_000)) return send(res, 429, { error: 'Too many saves from here today' });
      const r = await readJson(req, 2_100_000);
      if (r.tooBig) return send(res, 413, { error: 'Save too large' });
      if (!r.body) return send(res, 400, { error: 'Bad save' });
      const out = await saves.put(r.body.save).catch((e) => { log.error('save', e); return { ok: false, why: 'Couldn’t store the save' }; });
      return send(res, out.ok ? 200 : 400, out.ok ? { code: out.code, expiresDays: out.expiresDays } : { error: out.why });
    }
    if (p.startsWith('/api/save/') && req.method === 'GET') {
      if (!limiter.hit('load:' + visitor, 30, 3600_000)) return send(res, 429, { error: 'Too many tries' });
      const code = decodeURIComponent(p.slice('/api/save/'.length)).toLowerCase();
      if (!CODE_RE.test(code)) return send(res, 400, { error: 'That doesn’t look like a save code' });
      const save = await saves.get(code);
      return save ? send(res, 200, { save }) : send(res, 404, { error: 'No save with that code (they last 30 days)' });
    }
    // Add-on 47: the daily village's leaderboard.
    if (p === '/api/daily' && req.method === 'GET') {
      if (!limiter.hit('dget:' + visitor, 120, 3600_000)) return send(res, 429, { error: 'Too many' });
      const date = url.searchParams.get('date') || utcDate(now());
      return send(res, 200, { date, top: await daily.top(date) });
    }
    if (p === '/api/daily' && req.method === 'POST') {
      if (!limiter.hit('dpost:' + visitor, 10, 86_400_000)) return send(res, 429, { error: 'That’s enough scores for today' });
      const r = await readJson(req, 1_000);
      if (!r.body) return send(res, 400, { error: 'Bad score' });
      const out = await daily.submit(r.body, visitor).catch((e) => { log.error('daily', e); return { ok: false, why: 'Couldn’t store the score' }; });
      return send(res, out.ok ? 200 : 400, out.ok ? { rank: out.rank, kept: !!out.kept } : { error: out.why });
    }
    // Add-on 34: admin page and its API. Off unless ADMIN_TOKEN is set (16+ characters).
    if (p === '/admin' || p.startsWith('/api/admin/')) {
      if (!adminHash) return send(res, 404, 'Not found', 'text/plain');
      if (p === '/admin') {
        const html = await readFile(join(root, 'server', 'admin.html'));
        return send(res, 200, html, 'text/html; charset=utf-8', { 'content-security-policy': "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'" });
      }
      if (!limiter.hit('admin:' + visitor, 120, 60_000) || !isAdmin(req)) { log.write('request', { status: 401, path: p, visitor }); return send(res, 401, { error: 'Admin token needed' }); }
      if (p === '/api/admin/stats' && req.method === 'GET') {
        return send(res, 200, {
          spend: proxy.adminStats(), play: stats.summary(), logCounts: log.counts(),
          games: stats.inProgress(), alerts: alerts.recent(10), webhook: alerts.webhook,
          errors: log.recent('error', 30), feedback: log.recent('feedback', 30), guard: log.recent('guard', 10).length,
          flags: { total: flags.count(), byModel: flags.byModel(), recent: flags.recent(20).map(({ prompt, ...f }) => ({ ...f, hasPrompt: !!prompt })) },
          saves: await saves.count(), accounts: await accounts.count(), packs: { loaded: (await packs.list()).map((x) => ({ id: x.id, title: x.title, errands: x.errands.length })), errors: packs.errors() }, upSeconds: Math.round((now() - startedAt) / 1000), memoryMb: Math.round(process.memoryUsage().rss / 1e6),
        });
      }
      if (p === '/api/admin/flags' && req.method === 'GET') return send(res, 200, { flags: flags.recent(100) });
      if (p === '/api/admin/pause' && req.method === 'POST') {
        const r = await readJson(req, 200);
        const on = proxy.setPaused(!!r.body?.paused);
        log.write('admin', { action: on ? 'pause' : 'resume', visitor });
        return send(res, 200, { paused: on });
      }
      return send(res, 404, { error: 'Not found' });
    }
    // Static files from web/.
    let path = normalize(decodeURIComponent(p)).replace(/^(\.\.[/\\])+/, '');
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
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      log.error('server', err, { path: String(req.url).slice(0, 80) });
      if (!res.headersSent) send(res, 500, { error: 'Server error' }); else res.end();
    });
  });
  // Drop expired save codes once a day.
  const pruneTimer = setInterval(() => saves.prune().catch(() => {}), 86_400_000);
  pruneTimer.unref?.();
  const spendTimer = spendFile ? setInterval(() => saveSpend().catch((e) => log.error('spend-save', e)), 30_000) : null;
  spendTimer?.unref?.();
  server.on('close', () => { clearInterval(pruneTimer); clearInterval(spendTimer); saveSpend().catch(() => {}); });
  return { server, proxy, log, stats, saves, alerts, saveSpend, flags, accounts, weekly, packs, replays };
}
