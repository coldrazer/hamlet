import test from 'node:test';
import assert from 'node:assert/strict';
import { createProxy } from '../server/proxy.js';
import { DEFAULT_CONFIG } from '../web/core/config.js';
import { LiveProvider } from '../web/core/providers.js';
import { Sim } from '../web/core/sim.js';
import { nexusReport, reportHtml } from '../web/ui/nexus.js';

const ok = '{"say":"Fine morning.","action":"none"}';
const tick = () => new Promise(resolve => setImmediate(resolve));

// Exercise the actual request and response adapters without network or credentials.
function game(reply, opts = {}) {
  const requests = [];
  const proxy = createProxy({
    config: DEFAULT_CONFIG, apiKey: 'test', ...opts,
    fetchImpl: async (_, init) => {
      requests.push(JSON.parse(init.body));
      const { text = ok, finish = 'stop', status = 200 } = reply(requests.length);
      return { ok: status === 200, status, json: async () => ({
        model: 'deepseek-v4p1-flash-1214-ultrafast',
        usage: { prompt_tokens: 400, completion_tokens: 100 },
        choices: [{ message: { content: text }, finish_reason: finish }],
      }) };
    },
  });
  const provider = new LiveProvider({ sessionId: 'test', fetchImpl: async (_, init) => {
    const { status, body } = await proxy.think(JSON.parse(init.body));
    return { ok: status === 200, status, json: async () => body };
  } });
  const sim = new Sim({ provider, settings: { provider: 'live' } });
  return { sim, proxy, requests };
}

test('20 responses with 13 cutoffs show 7 live lines and retain the full request cost', async () => {
  const { sim, proxy, requests } = game(i => i <= 13 ? { text: null, finish: 'length' } : {});
  let result;
  sim.on('burst', b => { result = { ...b }; });
  sim.burst();
  await tick();
  assert.equal(requests.length, 20);
  assert.ok(requests.every(p => p.model === 'auto' && p.max_tokens === 512));
  assert.equal(result.liveReplies, 7);
  assert.equal(result.simulatedReplies, 13);
  assert.equal(result.fallbacks, 13);
  const r = nexusReport(sim);
  assert.equal(r.mode, 'mixed');
  assert.equal(r.liveRequests, 20);
  assert.equal(r.liveReplies, 7);
  assert.equal(r.simulatedReplies, 13);
  assert.equal(r.models[0].replaced, 13);
  assert.equal(r.spendUsd, proxy.spendStatus('test').session);
  assert.equal(r.spendUsd, .006);
  assert.equal(r.simulatedSpendUsd, 0);
  assert.deepEqual(r.fallbackReasons, { 'token limit': 13 });
  assert.match(reportHtml(r, { esc: String, usd: String }), /13 × token limit/);
  assert.equal(sim.talkLog.filter(l => l.model === 'Simulated · token limit').length, 13);
  const e = sim.routerLog[0];
  assert.equal(e.finishReason, 'length');
  assert.ok(e.liveRequest && e.simulated && e.fallback && e.parseFailed);
  assert.equal(e.served, r.models[0].model);
  assert.equal(nexusReport(Sim.fromSave(sim.toSave())).liveReplies, 7);
});

test('invalid replies are replaced once and never cached', async () => {
  const { sim } = game(i => [{ text: 'not JSON' }, { text: '{}' },
    { text: '{"say":"As an AI, I am unable to play."}' }, {}][i - 1]);
  for (const reason of ['invalid JSON', 'empty reply', 'reply filter', null]) {
    sim.think(sim.byId.corwin, { intent: 'small_talk', target: 'mabel' });
    await tick();
    const e = sim.routerLog.at(-1);
    assert.equal(e.replacementReason, reason);
    assert.equal(e.source, reason ? 'simulated' : 'live');
    assert.equal(sim.talkCache.size, reason ? 0 : 1);
  }
  assert.equal(sim.metrics.summary().fallbacks, 3);
});

test('a model retry with valid dialogue is still a live reply', async () => {
  const { sim, requests } = game(i => i === 1 ? { status: 503 } : {});
  sim.playerAction('say', { villagerId: 'corwin', text: 'What news?' });
  await tick();
  assert.deepEqual(requests.map(p => p.max_tokens), [1024, 1024]);
  const r = nexusReport(sim);
  assert.equal(r.liveReplies, 1);
  assert.equal(r.modelRetries, 1);
  assert.equal(r.replacedLiveReplies, 0);
  assert.equal(r.mode, 'live');
});

test('visitor throttling is temporary and simulated replies never inflate live spend', async () => {
  let now = 0;
  const { sim, requests } = game(() => ({}), {
    publicDemo: true, now: () => now,
    config: { ...DEFAULT_CONFIG, caps: { ...DEFAULT_CONFIG.caps, visitorCallsPerMinute: 1 } },
  });
  const ask = async () => {
    sim.think(sim.byId.corwin, { intent: 'react_player', act: 'chat', target: 'player' });
    await tick();
  };
  await ask();
  const cost = sim.metrics.liveSpend();
  await ask();
  assert.equal(sim.capReached, false);
  assert.equal(sim.liveBlock(), 'rate limit');
  assert.equal(sim.routerLog.at(-1).replacementReason, 'rate limit');
  assert.equal(requests.length, 1);
  assert.equal(nexusReport(sim).spendUsd, cost);
  assert.ok(nexusReport(sim).simulatedSpendUsd > 0);
  assert.equal(nexusReport(sim).mode, 'mixed');
  now += 60001;
  sim.retryAt = Date.now() - 1;
  await ask();
  assert.equal(requests.length, 2);
  assert.equal(nexusReport(sim).liveReplies, 2);
});

test('an unparseable vote is attributed to the simulator, including after a replay', async () => {
  const { sim } = game(() => ({ text: '', finish: 'length' }));
  sim.think(sim.byId.corwin, { intent: 'vote' }, { ctx: { options: ['yes','no'], motion: sim.errand.motion, demoVote: 'yes' } });
  await tick();
  assert.equal(sim.meeting.votes.corwin.choice, 'yes');
  assert.equal(nexusReport(sim).liveReplies, 0);
  await sim.whatIf(sim.routerLog[0].id, 'fast');
  assert.equal(nexusReport(sim).spendUsd, .0006);
  assert.equal(nexusReport(sim).replays, 1);
  assert.equal(nexusReport(sim).simulatedReplies, 1);
});

test('live spend survives a truncated save and excludes simulated calls and replays', () => {
  const { sim } = game(() => ({}));
  const call = { lane: 'fast', servedModel: 'mock', latencyMs: 200, costUsd: .001 };
  for (let i = 0; i < 700; i++) sim.metrics.record({ ...call, at: i, simulated: false });
  sim.metrics.record({ ...call, at: 700, simulated: true, latencyMs: 5000 });
  sim.metrics.recordExtra({ ...call, at: 701, simulated: true });
  sim.metrics.recordExtra({ ...call, at: 702, simulated: false });
  const restored = Sim.fromSave(sim.toSave());
  assert.equal(restored.metrics.calls.length, 600);
  const r = nexusReport(restored);
  assert.equal(r.spendUsd, .701);
  assert.equal(r.simulatedSpendUsd, .002);
  assert.equal(r.avgMs.fast, 200);
  assert.equal(r.mode, 'mixed');
});

test('all-demo results have zero live spend and cache hits do not inflate reply counts', () => {
  const sim = new Sim();
  const ask = () => {
    sim.think(sim.byId.corwin, { intent: 'small_talk', target: 'mabel' });
    sim.clock += 6;
    sim.flushPending();
  };
  ask(); ask();
  const r = nexusReport(sim);
  assert.equal(r.cacheHits, 1);
  assert.equal(r.liveRequests, 0);
  assert.equal(r.simulatedReplies, 1);
  assert.equal(r.spendUsd, 0);
  assert.ok(r.simulatedSpendUsd > 0);
});

test('all 20 villagers use their assigned model when direct access is available', async () => {
  const { models } = DEFAULT_CONFIG;
  for (const [routing, expected] of [
    ['auto', { auto: 20 }],
    ['economy', { [models.economy]: 20 }],
    ['mixed', { [models.economy]: 12, [models.glm]: 5, [models.deepseek]: 3 }],
  ]) {
    const { sim, requests } = game(() => ({}));
    sim.settings.routing = routing;
    sim.burst();
    await tick();
    const counts = {};
    for (const r of requests) {
      counts[r.model] = (counts[r.model] || 0) + 1;
      assert.equal(r.reasoning_effort, r.model === models.economy ? 'none' : undefined);
    }
    assert.deepEqual(counts, expected);
    assert.equal(sim.metrics.summary().liveReplies, 20);
    assert.equal(sim.metrics.summary().fallbacks, 0);
    const corwin = sim.routerLog.find(e => e.villager === 'corwin');
    await sim.whatIf(corwin.id, 'strong');
    assert.equal(requests.at(-1).model, 'auto');
    await sim.whatIf(corwin.id, 'fast');
    assert.equal(requests.at(-1).model, corwin.model);
  }
});

test('a direct denial falls back to Auto, remains live, and expires after five minutes', async () => {
  let now = 100;
  const { sim, requests } = game(i => i === 1 ? { status: 403 } : {}, { now: () => now });
  sim.settings.routing = 'mixed';
  const ask = async id => {
    sim.think(sim.byId[id], { intent: 'muse', forced: true });
    await tick();
  };
  await ask('wren');
  await ask('corwin');
  await ask('mabel');
  now += 300001;
  await ask('liesel');
  const { deepseek, glm } = DEFAULT_CONFIG.models;
  assert.deepEqual(requests.map(r => r.model), [deepseek, 'auto', 'auto', glm, deepseek]);
  assert.equal(sim.routerLog[0].fallbackFrom, deepseek);
  assert.equal(sim.routerLog[1].source, 'live');
  assert.equal(sim.metrics.summary().modelRetries, 2);
  assert.equal(sim.metrics.summary().simulatedReplies, 0);
});

test('a missing direct model retries Auto only once even if Auto fails', async () => {
  const { sim, requests } = game(i => ({ status: i === 1 ? 404 : 503 }));
  sim.settings.routing = 'economy';
  sim.think(sim.byId.garrick, { intent: 'small_talk', forced: true });
  await tick();
  assert.deepEqual(requests.map(r => r.model), [DEFAULT_CONFIG.models.economy, 'auto']);
  assert.deepEqual(requests.map(r => r.reasoning_effort), ['none', undefined]);
  assert.equal(sim.metrics.summary().simulatedReplies, 1);
});

test('a simultaneous mixed burst shares access checks but each villager gets a separate Auto call', async () => {
  const { sim, requests } = game(i => i <= 3 ? { status: 403 } : {});
  sim.settings.routing = 'mixed';
  sim.burst();
  await tick();
  const direct = requests.filter(r => r.model !== 'auto');
  assert.equal(direct.length, 3);
  assert.equal(new Set(direct.map(r => r.model)).size, 3);
  const auto = requests.filter(r => r.model === 'auto');
  assert.equal(new Set(auto.map(r => r.messages[0].content)).size, 20);
  assert.equal(sim.metrics.summary().modelRetries, 20);
  assert.equal(sim.metrics.summary().liveReplies, 20);
});

test('direct requests use the serverless key and Auto fallback uses the Nexus key', async () => {
  const seen = [];
  const proxy = createProxy({
    config: DEFAULT_CONFIG, apiKey: 'nexus-test', env: { FIREWORKS_DIRECT_API_KEY: 'direct-test' },
    fetchImpl: async (_, init) => {
      seen.push([JSON.parse(init.body).model, init.headers.authorization]);
      return { ok: seen.length > 1, status: seen.length === 1 ? 403 : 200, json: async () => ({}) };
    },
  });
  const messages = [{ role: 'user', content: 'Hello' }];
  await proxy.think({ model: DEFAULT_CONFIG.models.economy, messages });
  await proxy.think({ model: 'auto', messages });
  assert.deepEqual(seen, [[DEFAULT_CONFIG.models.economy, 'Bearer direct-test'], ['auto', 'Bearer nexus-test'], ['auto', 'Bearer nexus-test']]);
});
