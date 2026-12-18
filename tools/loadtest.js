// Add-on 41: load test. Starts the real Hamlet server on a spare port with a
// fake Fireworks upstream (nothing is billed, no key needed), then plays many
// visitors at once and checks the caps held.
//   node tools/loadtest.js --players 100 --seconds 30 [--rate 1.5] [--hourly 3]
import { createApp } from '../server/app.js';
import { DEFAULT_CONFIG } from '../web/core/config.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith('--') ? [...a, [x.slice(2), arr[i + 1]]] : a), []));
const players = +(args.players || 100);
const seconds = +(args.seconds || 30);
const rate = +(args.rate || 1.5); // live calls per second per player; a full game averages about 2
const hourly = args.hourly ? +args.hourly : DEFAULT_CONFIG.caps.hourlyUsd;
const quiet = args.quiet != null;

export async function loadTest({ players, seconds, rate, hourly, quiet = false }) {
  const config = { ...DEFAULT_CONFIG, caps: { ...DEFAULT_CONFIG.caps, hourlyUsd: hourly, callsPerMinute: 100_000 } };
  let upstreamCalls = 0;
  const fakeUpstream = async (url, init) => {
    upstreamCalls++;
    const body = JSON.parse(init.body);
    const strong = Math.random() < 0.12;
    await new Promise((r) => setTimeout(r, (strong ? 500 : 150) + Math.random() * 400));
    return {
      ok: true, status: 200, headers: new Map(),
      // Usage in line with the request: prompt tokens from its length, output within max_tokens.
      json: async () => ({ model: strong ? 'accounts/fireworks/models/glm-5p3' : 'accounts/fireworks/models/glm-5p3-flash', usage: { prompt_tokens: Math.ceil(body.messages.reduce((a, m) => a + m.content.length, 0) / 4) + 12, completion_tokens: Math.min(body.max_tokens, strong ? 110 : 45) }, choices: [{ message: { content: '{"say":"Fine day.","action":"none"}' } }] }),
    };
  };
  const { server, proxy, log } = createApp({ config, apiKey: 'fake-key-for-load-test', publicDemo: true, trustProxy: true, fetchImpl: fakeUpstream });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  // About the size of a real villager prompt.
  const msgs = [{ role: 'system', content: 'You are a villager of Hamlet. '.repeat(30) }, { role: 'user', content: 'Time, place, mood, nearby, memories, news and the task. '.repeat(40) }];
  const lat = [];
  const codes = {};
  let sent = 0, serverErrors = 0;
  const until = Date.now() + seconds * 1000;
  let maxRss = 0;
  const rssTimer = setInterval(() => { maxRss = Math.max(maxRss, process.memoryUsage().rss); }, 200);

  async function player(i) {
    const visitor = `10.0.${(i >> 8) & 255}.${i & 255}`;
    const sessionId = `load${i}`;
    await fetch(base + '/api/event', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': visitor }, body: JSON.stringify({ type: 'start', game: sessionId, errand: 'watch', mode: 'live' }) }).catch(() => {});
    const inflight = new Set();
    while (Date.now() < until) {
      const p = (async () => {
        const t0 = performance.now();
        sent++;
        try {
          const r = await fetch(base + '/api/think', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': visitor }, body: JSON.stringify({ sessionId, lane: 'fast', model: 'auto', messages: msgs }) });
          const d = await r.json().catch(() => ({}));
          const k = r.ok ? 'ok' : d.code || String(r.status);
          codes[k] = (codes[k] || 0) + 1;
          if (r.status >= 500 && d.code !== 'upstream') serverErrors++;
          if (r.ok) lat.push(performance.now() - t0);
        } catch { codes.network = (codes.network || 0) + 1; serverErrors++; }
      })();
      inflight.add(p);
      p.finally(() => inflight.delete(p));
      await new Promise((r) => setTimeout(r, (1000 / rate) * (0.5 + Math.random())));
    }
    await Promise.all(inflight);
  }
  const t0 = Date.now();
  await Promise.all(Array.from({ length: players }, (_, i) => player(i)));
  clearInterval(rssTimer);
  const wall = (Date.now() - t0) / 1000;
  const a = proxy.adminStats();
  // Per-game and per-visitor spend, read back from the proxy.
  let maxSession = 0;
  for (let i = 0; i < players; i++) maxSession = Math.max(maxSession, proxy.spendStatus(`load${i}`).session);
  server.close();
  lat.sort((x, y) => x - y);
  const q = (p) => (lat.length ? Math.round(lat[Math.min(lat.length - 1, Math.floor(p * lat.length))]) : 0);
  const res = {
    players, seconds: +wall.toFixed(1), sent, upstreamCalls, codes,
    p50: q(0.5), p95: q(0.95), p99: q(0.99),
    spentUsd: a.totalUsd, hourlyCapUsd: hourly, maxGameUsd: +maxSession.toFixed(4), gameCapUsd: config.caps.publicSessionUsd,
    serverErrors, logErrors: log.counts().error || 0, maxRssMb: Math.round(maxRss / 1e6),
  };
  res.capsHeld = res.spentUsd <= hourly + 1e-6 && res.maxGameUsd <= config.caps.publicSessionUsd + 1e-6;
  res.ok = res.capsHeld && serverErrors === 0;
  const perMin = res.spentUsd / (wall / 60);
  res.minutesToHourlyCap = perMin > 0 ? +(hourly / perMin).toFixed(1) : null;
  if (!quiet) {
    console.log(`Hamlet load test: ${players} players for ${res.seconds}s, ${rate} live calls a second each (fake upstream, nothing billed)`);
    console.log(`Requests ${sent}, reached the model ${upstreamCalls}. Answers: ${Object.entries(codes).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    console.log(`Round trip for answered calls: p50 ${res.p50} ms, p95 ${res.p95} ms, p99 ${res.p99} ms (fake model takes 150-900 ms)`);
    console.log(`Spend $${res.spentUsd.toFixed(4)} against the hourly cap $${hourly}; biggest game $${res.maxGameUsd} against $${res.gameCapUsd}.${res.minutesToHourlyCap != null ? ` At this pace the hourly cap is hit after about ${res.minutesToHourlyCap} min.` : ''}`);
    console.log(`Server errors ${serverErrors}, logged errors ${res.logErrors}, peak memory ${res.maxRssMb} MB (load test and server together)`);
    console.log(res.ok ? 'PASS: caps held and the server stayed up.' : 'FAIL: see above.');
  }
  return res;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  loadTest({ players, seconds, rate, hourly, quiet }).then((r) => process.exit(r.ok ? 0 : 1));
}
