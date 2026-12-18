// Proves live mode on a running Hamlet server, local or public.
//   node tools/live-check.js                      (http://localhost:8787)
//   node tools/live-check.js http://1.2.3.4:8787
// It never sees or prints the key: it only asks the server, the same way the
// game does. Exit code 0 means every check passed.
const base = (process.argv[2] || 'http://localhost:8787').replace(/\/$/, '');
let failed = 0;
const line = (ok, label, detail) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `: ${detail}` : ''}`); };

async function get(path) {
  const r = await fetch(base + path);
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

const MEANING = {
  nokey: 'the server has no FIREWORKS_API_KEY (or was started with --demo)',
  paused: 'live calls were paused from the admin page',
  cap: 'a spend cap was reached; wait for the hour to roll over or raise the cap',
  rate: 'too many calls this minute; wait a minute',
  visitor: 'this address hit the public per-visitor limit',
  model: 'the model name is not on the allowlist in the config',
  upstream: 'Fireworks refused or failed the call (401 = wrong or revoked key, 403 = key not allowed this model, 429 = Fireworks rate limit)',
};

console.log(`Hamlet live check against ${base}`);
try {
  const h = await get('/healthz');
  line(h.status === 200 && h.body.live === true, 'GET /healthz live true', `status ${h.status}, live ${h.body.live}, paused ${h.body.paused}`);
  const c = await get('/api/config');
  line(c.status === 200 && c.body.live === true, 'GET /api/config live true', `status ${c.status}, live ${c.body.live}, auto model "${c.body.models?.auto}"`);
  const t0 = Date.now();
  const r = await fetch(base + '/api/think', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      sessionId: `livecheck-${t0}`, lane: 'fast', model: c.body.models?.auto || 'auto',
      messages: [
        { role: 'system', content: 'You are Mabel, the miller in the village of Hamlet. Reply in JSON: {"say": "..."} with one short sentence.' },
        { role: 'user', content: 'Good morning, Mabel. How is the mill today?' },
      ],
    }),
  });
  const d = await r.json().catch(() => ({}));
  const served = String(d.servedModel || '');
  const real = r.status === 200 && served && served !== 'auto';
  line(real, 'POST /api/think served by a real model', r.status === 200
    ? `servedModel ${served}, ${d.latencyMs} ms, $${Number(d.costUsd || 0).toFixed(6)}, tokens in ${d.usage?.prompt_tokens} out ${d.usage?.completion_tokens}${d.fallbackFrom ? `, fell back from ${d.fallbackFrom}` : ''}`
    : `status ${r.status}, code ${d.code}: ${d.error || ''}${MEANING[d.code] ? ` (${MEANING[d.code]})` : ''}`);
  if (r.status === 200) console.log(`  reply: ${String(d.text || '').slice(0, 160)}`);
  if (real) console.log(`  round trip ${Date.now() - t0} ms. Now open the Nexus dashboard and look for this call (model ${served}).`);
} catch (e) {
  line(false, 'reach the server', e.cause?.code || e.message);
}
console.log(failed ? `\n${failed} check(s) failed: live mode is NOT proven.` : '\nLive mode works.');
process.exit(failed ? 1 : 0);
