// The only place the Fireworks key is used. Enforces model allowlist,
// call rate and spend caps; never returns the key or upstream headers.
import { costOf } from '../web/core/prices.js';

export function createProxy({ config, apiKey, env = {}, fetchImpl = fetch, now = () => Date.now(), publicDemo = false }) {
  const caps = config.caps;
  const sessionCap = publicDemo ? caps.publicSessionUsd : caps.sessionUsd;
  const sessions = new Map(); // id -> { spend, calls: [t] }
  let hourly = []; // [{ t, cost }]
  let minute = []; // [t]
  const allowed = new Set([...Object.values(config.models), 'auto']);

  function state(id) {
    if (!sessions.has(id)) sessions.set(id, { spend: 0, calls: [] });
    return sessions.get(id);
  }

  function spendStatus(id) {
    const t = now();
    hourly = hourly.filter((h) => t - h.t < 3600_000);
    return { session: +state(id).spend.toFixed(6), sessionCap, hour: +hourly.reduce((s, h) => s + h.cost, 0).toFixed(6), hourCap: caps.hourlyUsd };
  }

  async function think(body) {
    const t = now();
    if (!apiKey) return { status: 503, body: { error: 'No FIREWORKS_API_KEY on the server. Play in demo mode.', code: 'nokey' } };
    const id = String(body.sessionId || 'anon').slice(0, 64);
    const lane = body.lane === 'strong' ? 'strong' : 'fast';
    const model = String(body.model || 'auto');
    if (!allowed.has(model)) return { status: 400, body: { error: 'Model not allowed', code: 'model' } };
    const msgs = Array.isArray(body.messages) ? body.messages : [];
    if (!msgs.length || msgs.length > 6 || msgs.some((m) => !m || typeof m.content !== 'string' || m.content.length > 6000 || !['system', 'user', 'assistant'].includes(m.role))) {
      return { status: 400, body: { error: 'Bad messages', code: 'messages' } };
    }
    const s = state(id);
    minute = minute.filter((x) => t - x < 60_000);
    s.calls = s.calls.filter((x) => t - x < 60_000);
    if (minute.length >= caps.callsPerMinute || s.calls.length >= caps.sessionCallsPerMinute) return { status: 429, body: { error: 'Too many calls this minute', code: 'rate' } };
    const sp = spendStatus(id);
    if (sp.session >= sessionCap || sp.hour >= caps.hourlyUsd) return { status: 429, body: { error: 'Spend cap reached', code: 'cap', spend: sp } };
    minute.push(t);
    s.calls.push(t);

    const laneCfg = config.lanes[lane];
    const payload = { model, messages: msgs, max_tokens: laneCfg.maxTokens, temperature: laneCfg.temperature };
    if (config.jsonMode) payload.response_format = { type: 'json_object' };
    if (config.sendReasoningEffort && body.effort) payload.reasoning_effort = { low: 'low', normal: 'medium', high: 'high', max: 'high' }[body.effort] || 'medium';
    const headers = { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` };
    if (env.ANTHROPIC_API_KEY) headers['x-anthropic-api-key'] = env.ANTHROPIC_API_KEY;
    if (env.OPENAI_API_KEY) headers['x-openai-api-key'] = env.OPENAI_API_KEY;

    // One upstream call. On a timeout, network error or 5xx, ask the fallback model once.
    async function call(m) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), config.timeoutMs);
      const t0 = now();
      try {
        const r = await fetchImpl(config.endpoint, { method: 'POST', headers, body: JSON.stringify({ ...payload, model: m }), signal: ac.signal });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) return { ok: false, retry: r.status >= 500, why: `Upstream ${r.status}: ${String(d?.error?.message || d?.error || '').slice(0, 200)}`, ms: now() - t0 };
        return { ok: true, res: r, data: d, ms: now() - t0 };
      } catch (e) {
        return { ok: false, retry: true, why: e.name === 'AbortError' ? 'Upstream timed out' : 'Upstream unreachable', ms: now() - t0 };
      } finally {
        clearTimeout(timer);
      }
    }
    const started = now();
    let out = await call(model);
    let fallbackFrom = null, fallbackReason = null;
    const fb = config.models?.fallback;
    if (!out.ok && out.retry && fb && fb !== model) {
      fallbackFrom = model; fallbackReason = out.why;
      out = await call(fb);
    }
    if (!out.ok) return { status: 502, body: { error: fallbackFrom ? `${fallbackReason}; fallback also failed: ${out.why}` : out.why, code: 'upstream' } };
    const { res, data } = out;
    const latencyMs = now() - started;
    const text = data?.choices?.[0]?.message?.content ?? '';
    const servedModel = data?.model || res.headers?.get?.('llm_provider-x-firerouter-served-model') || (fallbackFrom ? fb : model);
    const u = data?.usage || {};
    const usage = { prompt_tokens: u.prompt_tokens || 0, completion_tokens: u.completion_tokens || 0, cached_tokens: u.prompt_tokens_details?.cached_tokens || 0 };
    const cost = costOf(servedModel, usage);
    s.spend += cost;
    hourly.push({ t: now(), cost });
    return { status: 200, body: { text, servedModel, latencyMs, usage, costUsd: cost, spend: spendStatus(id), ...(fallbackFrom ? { fallbackFrom, fallbackReason } : {}) } };
  }

  return { think, spendStatus };
}
