// The hamlet-demo server setup (deploy/) and the live check (tools/live-check.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { createApp } from '../server/app.js';
import { DEFAULT_CONFIG } from '../web/core/config.js';

const liveCheck = (url) => new Promise((resolve) => execFile(process.execPath, [new URL('../tools/live-check.js', import.meta.url).pathname, url], (err, stdout) => resolve({ code: err ? err.code : 0, out: stdout })));
async function serve(opts) {
  const { server } = createApp({ config: DEFAULT_CONFIG, ...opts });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

test('live check passes only when a real model answers, and never prints the key', async () => {
  const sent = [];
  const fakeFireworks = async (url, opts) => {
    sent.push({ url, auth: opts.headers.authorization, model: JSON.parse(opts.body).model });
    return new Response(JSON.stringify({ model: 'accounts/fireworks/models/glm-5p3-flash', choices: [{ message: { content: '{"say":"Rye, still warm."}' } }], usage: { prompt_tokens: 60, completion_tokens: 10 } }), { status: 200 });
  };
  const s = await serve({ apiKey: 'test-key-never-shown', publicDemo: true, fetchImpl: fakeFireworks });
  const r = await liveCheck(s.url);
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /servedModel accounts\/fireworks\/models\/glm-5p3-flash/);
  assert.ok(!r.out.includes('test-key-never-shown'));
  assert.equal(sent[0].url, 'https://api.fireworks.ai/inference/v1/chat/completions');
  assert.equal(sent[0].model, 'auto', 'Nexus Auto picks the model');
  assert.equal(sent[0].auth, 'Bearer test-key-never-shown');
});

test('live check fails clearly with no key, and with a refused key', async () => {
  const none = await serve({ apiKey: '' });
  const a = await liveCheck(none.url);
  none.close();
  assert.equal(a.code, 1);
  assert.match(a.out, /status 503, code nokey/);
  assert.match(a.out, /NOT proven/);
  const refused = await serve({ apiKey: 'revoked', fetchImpl: async () => new Response(JSON.stringify({ error: { message: 'Unauthorized' } }), { status: 401 }) });
  const b = await liveCheck(refused.url);
  refused.close();
  assert.equal(b.code, 1);
  assert.match(b.out, /status 502, code upstream: Upstream 401/);
});

test('the server unit runs public caps on 8787, trusts no proxy header, and keeps the key out of the repo', () => {
  const unit = readFileSync(new URL('../deploy/hamlet.service', import.meta.url), 'utf8');
  const active = unit.replace(/^#.*$/gm, '');
  assert.match(active, /^Environment=PUBLIC_DEMO=1$/m);
  assert.match(active, /^Environment=PORT=8787$/m);
  assert.match(active, /^Environment=HOST=0\.0\.0\.0$/m);
  assert.ok(!/TRUST_PROXY=1/.test(active));
  assert.ok(!/--demo/.test(active));
  assert.ok(!/FIREWORKS_API_KEY=/.test(active));
  assert.match(active, /^EnvironmentFile=-\/etc\/hamlet\/hamlet\.env$/m);
  const guide = readFileSync(new URL('../deploy/AWS.md', import.meta.url), 'utf8');
  assert.match(guide, /read -rs/, 'the key is read without echoing');
  assert.match(guide, /live-check\.js/);
});
