// Production add-ons 4, 5 and 10: the shared small-talk cache, session
// recovery, and flagging a bad villager line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProxy } from '../server/proxy.js';
import { DEFAULT_CONFIG } from '../web/core/config.js';
import { LiveProvider } from '../web/core/providers.js';
import { Sim } from '../web/core/sim.js';

const SYSTEM = 'You are Mabel Crouch, the miller of Hamlet, a small river village. It is 9:41 on day 1.';
const msgs = (sys = SYSTEM) => [{ role: 'system', content: sys }, { role: 'user', content: 'Chat with Corwin.' }];
function counting(content = '{"say":"Fine morning for it.","action":"none"}') {
  const calls = [];
  const fetchImpl = async (_, init) => { calls.push(JSON.parse(init.body)); return { ok: true, status: 200, headers: new Map(), json: async () => ({ model: 'glm-5p3-flash', usage: { prompt_tokens: 400, completion_tokens: 40 }, choices: [{ message: { content }, finish_reason: 'stop' }] }) }; };
  return { calls, fetchImpl };
}

// ---------- 4: shared small-talk cache ----------
test('P4: two identical small-talk calls cost one model call; the second is free and marked cached', async () => {
  const { calls, fetchImpl } = counting();
  const p = createProxy({ config: DEFAULT_CONFIG, apiKey: 'k', fetchImpl });
  const a = await p.think({ sessionId: 'g1', lane: 'fast', messages: msgs(), cacheable: true });
  const b = await p.think({ sessionId: 'g2', lane: 'fast', messages: msgs(SYSTEM.replace('9:41', '9:47')), cacheable: true });
  assert.equal(calls.length, 1, 'minutes on the clock do not split the cache');
  assert.equal(a.body.cached, undefined);
  assert.equal(b.body.cached, true);
  assert.equal(b.body.costUsd, 0);
  assert.ok(b.body.wouldCost > 0);
  assert.equal(b.body.text, a.body.text);
  const c = p.adminStats().cache;
  assert.deepEqual({ hits: c.hits, misses: c.misses, size: c.size }, { hits: 1, misses: 1, size: 1 });
  assert.ok(c.savedUsd > 0 && c.hitRate === 0.5);
});

test('P4: nothing is cached without the flag, on the strong lane, or when the reply is bad or filtered', async () => {
  for (const [body, content] of [
    [{ lane: 'fast' }, undefined],
    [{ lane: 'strong', cacheable: true }, undefined],
    [{ lane: 'fast', cacheable: true }, 'not JSON'],
    [{ lane: 'fast', cacheable: true }, '{}'],
    [{ lane: 'fast', cacheable: true }, '{"say":"Visit https://example.test for more."}'],
  ]) {
    const { calls, fetchImpl } = counting(content);
    const p = createProxy({ config: DEFAULT_CONFIG, apiKey: 'k', fetchImpl });
    await p.think({ sessionId: 'a', messages: msgs(), ...body });
    await p.think({ sessionId: 'b', messages: msgs(), ...body });
    assert.equal(calls.length, 2, JSON.stringify([body, content]));
  }
});

test('P4: cached lines expire and the cache keeps to its size', async () => {
  let t = 0;
  const { calls, fetchImpl } = counting();
  const p = createProxy({ config: { ...DEFAULT_CONFIG, smallTalkCache: { ttlMs: 1000, max: 2 } }, apiKey: 'k', now: () => t, fetchImpl });
  const ask = (sys) => p.think({ sessionId: 's', lane: 'fast', messages: msgs(sys), cacheable: true });
  await ask('You are A of Hamlet.'); await ask('You are B of Hamlet.'); await ask('You are C of Hamlet.');
  assert.equal(p.adminStats().cache.size, 2);
  await ask('You are A of Hamlet.');
  assert.equal(calls.length, 4, 'the oldest line was dropped');
  t += 2000;
  await ask('You are C of Hamlet.');
  assert.equal(calls.length, 5, 'an expired line is asked for again');
});

test('P4: the game counts a server-cached reply as cached, with no spend', async () => {
  const { calls, fetchImpl } = counting();
  const proxy = createProxy({ config: DEFAULT_CONFIG, apiKey: 'k', fetchImpl });
  const live = () => new LiveProvider({ sessionId: 'x', fetchImpl: async (_, init) => { const { status, body } = await proxy.think(JSON.parse(init.body)); return { ok: status === 200, status, json: async () => body }; } });
  const tick = () => new Promise((r) => setImmediate(r));
  const play = async () => {
    const sim = new Sim({ seed: 7, provider: live(), settings: { provider: 'live', smallTalkCache: true } });
    sim.think(sim.byId.corwin, { intent: 'small_talk', target: 'mabel' });
    await tick(); await tick();
    return sim;
  };
  const first = await play();
  const second = await play();
  assert.equal(calls.length, 1, 'the second game reused the first game’s line');
  const e = second.routerLog.at(-1);
  assert.equal(e.source, 'cache');
  assert.equal(e.cached, true);
  assert.equal(second.metrics.liveSpend(), 0);
  assert.ok(first.routerLog.at(-1).source === 'live');
});
