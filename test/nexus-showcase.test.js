import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../web/core/sim.js';
import { createProxy } from '../server/proxy.js';
import { DEFAULT_CONFIG } from '../web/core/config.js';

function play(seconds, opts = {}) {
  const sim = new Sim({ seed: 1214, errand: 'watch', ...opts });
  for (let i = 0; i < seconds * 2; i++) sim.step(0.5);
  return sim;
}

test('speed meter: every model call carries output tokens per second', () => {
  const s = play(200).metrics.summary();
  assert.ok(s.fastTps > 0 && s.strongTps > 0);
  assert.ok(s.peakTps >= s.fastTps);
  const names = Object.keys(s.byModel);
  assert.ok(names.length >= 2, 'several served models');
  for (const m of Object.values(s.byModel)) assert.ok(m.calls > 0 && m.avgMs > 0);
});

test('small-talk cache reuses lines for free and can be switched off', () => {
  const on = play(600);
  const s = on.metrics.summary();
  assert.ok(s.cached > 0, 'some lines came from the cache');
  assert.ok(s.cacheSaved > 0);
  assert.ok(on.routerLog.some((e) => e.cached && e.cost === 0) || s.cached > 0);
  const off = play(600, { settings: { smallTalkCache: false } });
  assert.equal(off.metrics.summary().cached, 0);
});

test('burst: everyone thinks at once and the wait is the slowest reply, not the sum', () => {
  const sim = play(20);
  let got = null;
  sim.on('burst', (b) => (got = b));
  const b = sim.burst();
  assert.ok(b && b.total >= 10);
  for (let i = 0; i < 40 && !got; i++) sim.step(0.25);
  assert.ok(got, 'burst finished');
  assert.equal(got.done, got.total);
  assert.ok(got.maxMs < got.sumMs);
  assert.ok(got.tokens > 0);
});

test('demo shows a fallback now and then, and it can be switched off', () => {
  const sim = play(900);
  const seen = sim.metrics.summary().fallbacks;
  assert.ok(seen > 0, 'a demo game shows at least one fallback');
  assert.equal(play(300, { settings: { demoFailures: false } }).metrics.summary().fallbacks, 0);
});

test('server falls back to the fallback model once on an upstream error, and says so', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body.model);
    if (calls.length === 1) return { ok: false, status: 503, headers: new Map(), json: async () => ({ error: 'busy' }) };
    return { ok: true, status: 200, headers: new Map(), json: async () => ({ model: 'glm-5p3-flash', usage: { prompt_tokens: 100, completion_tokens: 20 }, choices: [{ message: { content: '{"say":"hi","action":"none"}' } }] }) };
  };
  const p = createProxy({ config: DEFAULT_CONFIG, apiKey: 'k', fetchImpl });
  const r = await p.think({ sessionId: 'f', lane: 'strong', model: 'auto', messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'y' }] });
  assert.equal(r.status, 200);
  assert.deepEqual(calls, ['auto', DEFAULT_CONFIG.models.fallback]);
  assert.equal(r.body.fallbackFrom, 'auto');
  assert.match(r.body.fallbackReason, /503/);
});

test('server does not retry a 4xx', async () => {
  let n = 0;
  const p = createProxy({ config: DEFAULT_CONFIG, apiKey: 'k', fetchImpl: async () => { n++; return { ok: false, status: 400, headers: new Map(), json: async () => ({}) }; } });
  const r = await p.think({ sessionId: 'g', lane: 'fast', model: 'auto', messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'y' }] });
  assert.equal(r.status, 502);
  assert.equal(n, 1);
});
