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

// ---------- 5: session recovery ----------
import { createAutosave, pickResume, recoveryOf, RECOVER_KEY } from '../web/core/recover.js';
const memStore = () => { const m = new Map(); return { m, get: (k, f = null) => (m.has(k) ? JSON.parse(m.get(k)) : f), set: (k, v) => (m.set(k, JSON.stringify(v)), true), del: (k) => m.delete(k) }; };

test('P5: a refreshed page resumes the same game, at the same moment, with the same session', () => {
  const store = memStore();
  let t = 1_000_000;
  const sim = new Sim({ seed: 11 });
  sim.gameId = 'game-abc';
  for (let i = 0; i < 400; i++) sim.step(0.25);
  const auto = createAutosave({ store, getSim: () => sim, getSessionId: () => 'sess-123', now: () => t });
  assert.equal(auto.tick(), true);
  t += 5000;
  assert.equal(auto.tick(), false, 'at most one write every 20 seconds');
  t += 20_000;
  for (let i = 0; i < 40; i++) sim.step(0.25);
  auto.tick();
  const pick = pickResume(store, t + 1000);
  assert.equal(pick.kind, 'recover');
  assert.equal(pick.sessionId, 'sess-123');
  const back = Sim.fromSave(pick.save);
  assert.equal(back.clock, sim.clock);
  assert.equal(back.gameId, 'game-abc');
  assert.deepEqual(back.villagers.map((v) => [v.id, v.x, v.y]), sim.villagers.map((v) => [v.id, v.x, v.y]));
  assert.ok(store.m.get(RECOVER_KEY).length < 1_500_000, 'the copy fits easily in browser storage');
});

test('P5: the newer of the day-start save and the recovery copy wins, and old copies are dropped', () => {
  const store = memStore();
  const sim = new Sim({ seed: 12 });
  store.set('hamlet.save', { ...sim.toSave(), savedAt: 5000 });
  store.set(RECOVER_KEY, recoveryOf(sim, 's', 4000));
  assert.equal(pickResume(store, 6000).kind, 'save', 'an older copy loses to a newer save');
  store.set(RECOVER_KEY, recoveryOf(sim, 's', 9000));
  assert.equal(pickResume(store, 10_000).kind, 'recover');
  assert.equal(pickResume(store, 9000 + 25 * 3600_000).kind, 'save', 'a copy more than a day old is ignored');
  assert.equal(store.get(RECOVER_KEY), null, 'and removed');
  store.del('hamlet.save');
  assert.equal(pickResume(store, 1), null);
});

test('P5: nothing is kept for a finished game or the spectator view, and a finished game clears its copy', () => {
  const store = memStore();
  const sim = new Sim({ seed: 13 });
  let spectator = true;
  const auto = createAutosave({ store, getSim: () => sim, getSessionId: () => 's', skip: () => spectator });
  assert.equal(auto.flush(), false);
  spectator = false;
  assert.equal(auto.flush(), true);
  auto.clear();
  assert.equal(store.get(RECOVER_KEY), null);
  sim.gameOver = { win: true };
  assert.equal(auto.flush(), false);
});

test('P5: the page wires recovery to refreshes, hidden tabs and the Continue button', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');
  for (const s of ["addEventListener('pagehide', () => state.recovery.flush())", "visibilityState === 'hidden'", 'pickResume(store)', 'if (pick.sessionId) state.sessionId = pick.sessionId', 'state.recovery?.clear()']) assert.ok(src.includes(s), s);
});
