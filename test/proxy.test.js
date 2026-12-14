import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProxy } from '../server/proxy.js';
import { DEFAULT_CONFIG } from '../web/core/config.js';

const msgs = [{ role: 'system', content: 'x' }, { role: 'user', content: 'y' }];
function fakeFetch(calls, { model = 'glm-5p3-flash', usage = { prompt_tokens: 1000, completion_tokens: 100 } } = {}) {
  return async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: true, status: 200, headers: new Map(), json: async () => ({ model, usage, choices: [{ message: { content: '{"say":"hi","action":"none"}' } }] }) };
  };
}

test('no key means demo only', async () => {
  const p = createProxy({ config: DEFAULT_CONFIG, apiKey: '' });
  const r = await p.think({ messages: msgs });
  assert.equal(r.status, 503);
});

test('calls Fireworks with the key, returns the served model and cost, never the key', async () => {
  const calls = [];
  const p = createProxy({ config: DEFAULT_CONFIG, apiKey: 'fw_secret', fetchImpl: fakeFetch(calls) });
  const r = await p.think({ sessionId: 's1', lane: 'fast', model: 'auto', messages: msgs, effort: 'high' });
  assert.equal(r.status, 200);
  assert.equal(r.body.servedModel, 'glm-5p3-flash');
  assert.ok(r.body.costUsd > 0);
  assert.equal(calls[0].url, DEFAULT_CONFIG.endpoint);
  assert.equal(calls[0].init.headers.authorization, 'Bearer fw_secret');
  assert.equal(calls[0].body.model, 'auto');
  assert.equal(calls[0].body.reasoning_effort, undefined, 'effort field is off by default');
  assert.ok(!JSON.stringify(r.body).includes('fw_secret'));
});

test('reasoning_effort is sent only when the flag is on', async () => {
  const calls = [];
  const p = createProxy({ config: { ...DEFAULT_CONFIG, sendReasoningEffort: true }, apiKey: 'k', fetchImpl: fakeFetch(calls) });
  await p.think({ model: 'auto', messages: msgs, effort: 'high' });
  assert.equal(calls[0].body.reasoning_effort, 'high');
});

test('rejects models off the allowlist and bad messages', async () => {
  const p = createProxy({ config: DEFAULT_CONFIG, apiKey: 'k', fetchImpl: fakeFetch([]) });
  assert.equal((await p.think({ model: 'accounts/evil/models/x', messages: msgs })).status, 400);
  assert.equal((await p.think({ model: 'auto', messages: [{ role: 'tool', content: 'x' }] })).status, 400);
});

test('stops at the session spend cap', async () => {
  const calls = [];
  const cfg = { ...DEFAULT_CONFIG, caps: { ...DEFAULT_CONFIG.caps, sessionUsd: 0.01 } };
  const p = createProxy({ config: cfg, apiKey: 'k', fetchImpl: fakeFetch(calls, { model: 'kimi-k3p1-pro', usage: { prompt_tokens: 2000, completion_tokens: 500 } }) });
  let last;
  for (let i = 0; i < 5; i++) last = await p.think({ sessionId: 'a', model: 'auto', messages: msgs });
  assert.equal(last.status, 429);
  assert.equal(last.body.code, 'cap');
  assert.ok(calls.length < 5);
  // Another session still has room until the hourly cap.
  assert.equal((await p.think({ sessionId: 'b', model: 'auto', messages: msgs })).status, 200);
});

test('public demo uses the lower session cap', () => {
  const p = createProxy({ config: DEFAULT_CONFIG, apiKey: 'k', publicDemo: true });
  assert.equal(p.spendStatus('x').sessionCap, DEFAULT_CONFIG.caps.publicSessionUsd);
});
