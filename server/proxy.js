// The only place the Fireworks key is used. Enforces model allowlist,
// call rate and spend caps; never returns the key or upstream headers.
import { createHash } from 'node:crypto';
import { costOf } from '../web/core/prices.js';
import { CONTROL_TOKENS } from '../web/core/guard.js';
import { screenInput, screenOutput, isHamletPrompt } from './safety.js';
import { extractJson } from '../web/core/mind.js';
import { filterReply } from '../web/core/guard.js';

export function createProxy({ config, apiKey, env = {}, fetchImpl = fetch, now = () => Date.now(), publicDemo = false, onAlert = () => {} }) {
  const caps = config.caps;
  const sessionCap = publicDemo ? caps.publicSessionUsd : caps.sessionUsd;
  const sessions = new Map(); // id -> { spend, calls: [t] }
  let hourly = []; // [{ t, cost }]
  let minute = []; // [t]
  // Calls still waiting on the model hold an upper estimate of their cost, so
  // many calls at once can't carry spend past a cap (found by the load test).
  let pendingAll = 0;
  // Cache model-level access denials only. A changed key gets a fresh proxy.
  const unavailableUntil = new Map();
  const checking = new Map();
  const allowed = new Set([...Object.values(config.models), 'auto']);
  // Add-on 33: on the public demo each visitor (a hashed address) also has
  // a call rate, an hourly spend and a limit on fresh game ids.
  const visitors = new Map(); // visitor -> { calls: [t], spend: [{t, cost}], sessions: Map(id -> t) }
  let paused = false; // add-on 34: the admin's kill switch
  const totals = { calls: 0, ok: 0, spendUsd: 0, msSum: 0, fallbacks: 0, rejected: {}, safety: { input: 0, output: 0, dropped: 0, reasons: {} } };
  // Production add-on 3: latency and spend by model, and spend by clock hour.
  const byModel = new Map(); // served model -> { calls, spend, ms: [] }
  const buckets = new Map(); // 'YYYY-MM-DDTHH' -> { usd, calls }
  // Production add-on 2: warn the host before the hourly cap is hit.
  const alertAt = Math.min(1, Math.max(0.1, +(config.alertAt ?? 0.8)));
  // Production add-on 4: a shared small-talk cache. Only fast-lane calls the
  // game marks as small talk are kept, under a hash of the whole prompt with
  // the clock rounded to the hour, so a line is only reused for exactly the
  // same villager, place, mood, memories and news. A hit costs nothing.
  const cacheCfg = { ttlMs: 30 * 60_000, max: 1000, ...(config.smallTalkCache || {}) };
  const cache = new Map(); // key -> { at, text, servedModel, cost }
  // Only a reply that parses to a real, clean line of dialogue is worth reusing.
  const cacheableReply = (text) => {
    if (!text) return false;
    const obj = extractJson(text);
    const say = typeof obj?.say === 'string' ? obj.say.trim() : '';
    return !!say && !filterReply(say).flagged;
  };
  const cacheStats = { hits: 0, misses: 0, savedUsd: 0 };
  const cacheKey = (model, messages) => createHash('sha256').update(model + '\u0000' + JSON.stringify(messages.map((m) => [m.role, m.content.replace(/\b(\d{1,2}):\d{2}\b/g, '$1:xx')]))).digest('hex');
  const countSafety = (where, reasons) => { totals.safety[where]++; for (const r of reasons) totals.safety.reasons[r] = (totals.safety.reasons[r] || 0) + 1; };
  const reject = (code, status, body) => { totals.rejected[code] = (totals.rejected[code] || 0) + 1; return { status, body: { ...body, code } }; };
  function visitorState(v) {
    if (!visitors.has(v)) visitors.set(v, { calls: [], spend: [], sessions: new Map(), pending: 0 });
    return visitors.get(v);
  }

  function state(id) {
    if (!sessions.has(id)) sessions.set(id, { spend: 0, calls: [], pending: 0 });
    return sessions.get(id);
  }

  function spendStatus(id) {
    const t = now();
    hourly = hourly.filter((h) => t - h.t < 3600_000);
    return { session: +state(id).spend.toFixed(6), sessionCap, hour: +hourly.reduce((s, h) => s + h.cost, 0).toFixed(6), hourCap: caps.hourlyUsd };
  }

  async function think(body, { visitor = 'local' } = {}) {
    const t = now();
    totals.calls++;
    if (!apiKey) return reject('nokey', 503, { error: 'No FIREWORKS_API_KEY on the server. Play in demo mode.' });
    if (paused) return reject('paused', 503, { error: 'Live calls are paused by the host. The village carries on in demo mode.' });
    const id = String(body.sessionId || 'anon').slice(0, 64);
    const lane = body.lane === 'strong' ? 'strong' : 'fast';
    const model = String(body.model || 'auto');
    if (!allowed.has(model)) return reject('model', 400, { error: 'Model not allowed' });
    const msgs = Array.isArray(body.messages) ? body.messages : [];
    if (!msgs.length || msgs.length > 6 || msgs.some((m) => !m || typeof m.content !== 'string' || m.content.length > 6000 || !['system', 'user', 'assistant'].includes(m.role))) {
      return reject('messages', 400, { error: 'Bad messages' });
    }
    // Add-on 31, server side: chat-template control tokens never reach a model.
    if (msgs.some((m) => CONTROL_TOKENS.test(m.content))) return reject('guard', 400, { error: 'Message refused' });
    // Production add-on 1: on the public demo the key only answers villagers.
    if (publicDemo && !isHamletPrompt(msgs)) return reject('scope', 400, { error: 'Only Hamlet’s villagers answer here' });
    const screened = screenInput(msgs);
    if (screened.reasons.length) countSafety('input', screened.reasons);
    const system = msgs.find((m) => m.role === 'system')?.content || '';
    const s = state(id);
    minute = minute.filter((x) => t - x < 60_000);
    s.calls = s.calls.filter((x) => t - x < 60_000);
    const throttle = (calls) => reject('rate', 429, {
      error: 'Too many calls this minute', retryAfterMs: 60_000 - (t - (calls[0] ?? t)),
    });
    if (minute.length >= caps.callsPerMinute) return throttle(minute);
    if (s.calls.length >= caps.sessionCallsPerMinute) return throttle(s.calls);
    const vs = visitorState(visitor);
    if (publicDemo) {
      vs.calls = vs.calls.filter((x) => t - x < 60_000);
      vs.day = (vs.day || []).filter((x) => t - x.t < 86_400_000);
      vs.spend = vs.spend.filter((x) => t - x.t < 3600_000);
      for (const [sid, at] of vs.sessions) if (t - at > 3600_000) vs.sessions.delete(sid);
      if (!vs.sessions.has(id) && vs.sessions.size >= (caps.visitorGamesPerHour ?? 4)) return reject('visitor', 429, { error: 'Too many new games from here this hour' });
      if (vs.calls.length >= (caps.visitorCallsPerMinute ?? 90)) return throttle(vs.calls);
    }
    const laneCfg = config.lanes[lane];
    const ckey = cacheCfg.max > 0 && lane === 'fast' && body.cacheable === true ? cacheKey(model, screened.messages) : null;
    if (ckey) {
      const hit = cache.get(ckey);
      if (hit && t - hit.at < cacheCfg.ttlMs) {
        cache.delete(ckey); cache.set(ckey, hit); // most recently used last
        cacheStats.hits++; cacheStats.savedUsd += hit.cost;
        minute.push(t); s.calls.push(t); vs.calls.push(t); vs.sessions.set(id, t);
        return { status: 200, body: { text: hit.text, finishReason: 'stop', servedModel: hit.servedModel, latencyMs: 0, usage: { prompt_tokens: 0, completion_tokens: 0, cached_tokens: 0 }, costUsd: 0, cached: true, wouldCost: hit.cost, spend: spendStatus(id) } };
      }
      cacheStats.misses++;
    }
    const est = Math.max(costOf(config.models?.strong || model, { prompt_tokens: Math.ceil(msgs.reduce((a, m) => a + m.content.length, 0) / 3), completion_tokens: laneCfg.maxTokens }), 0.0005);
    if (publicDemo && vs.spend.reduce((a, x) => a + x.cost, 0) + vs.pending + est > (caps.visitorHourlyUsd ?? 1.5)) return reject('cap', 429, { error: 'Spend cap reached for this visitor', spend: spendStatus(id) });
    // Production add-on 2: a daily limit per visitor too, so one person can't
    // come back every hour and take the whole day's budget.
    if (publicDemo && vs.day.reduce((a, x) => a + x.cost, 0) + vs.pending + est > (caps.visitorDailyUsd ?? 4)) return reject('cap', 429, { error: 'Daily spend limit reached for this visitor', spend: spendStatus(id) });
    const sp = spendStatus(id);
    if (sp.hour + pendingAll + est > caps.hourlyUsd) { onAlert({ kind: 'capHit', hourUsd: sp.hour, capUsd: caps.hourlyUsd }); return reject('cap', 429, { error: 'Spend cap reached', spend: sp }); }
    if (sp.session + s.pending + est > sessionCap) return reject('cap', 429, { error: 'Spend cap reached', spend: sp });
    minute.push(t);
    s.calls.push(t);
    vs.calls.push(t);
    vs.sessions.set(id, t);
    s.pending += est; vs.pending += est; pendingAll += est;
    const release = () => { s.pending -= est; vs.pending -= est; pendingAll -= est; };
    try {
      return await upstream();
    } finally {
      release();
    }

    async function upstream() {
      const payload = { model, messages: screened.messages, max_tokens: laneCfg.maxTokens, temperature: laneCfg.temperature };
      if (config.jsonMode) payload.response_format = { type: 'json_object' };
      if (config.sendReasoningEffort && body.effort) payload.reasoning_effort = { low: 'low', normal: 'medium', high: 'high', max: 'high' }[body.effort] || 'medium';
      const auto = config.models.auto || 'auto';
      const isDirect = m => m !== auto && m !== 'auto';

      // One upstream call. On a timeout, network error or 5xx, ask the fallback model once.
      async function call(m) {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), config.timeoutMs);
        const t0 = now();
        try {
          // Choose credentials per attempt, including direct → Auto fallback.
          const key = isDirect(m) && env.FIREWORKS_DIRECT_API_KEY || apiKey;
          const headers = { 'content-type': 'application/json', authorization: `Bearer ${key}` };
          if (!isDirect(m)) {
            if (env.ANTHROPIC_API_KEY) headers['x-anthropic-api-key'] = env.ANTHROPIC_API_KEY;
            if (env.OPENAI_API_KEY) headers['x-openai-api-key'] = env.OPENAI_API_KEY;
          }
          const body = { ...payload, model: m };
          // Lightning can spend the entire small-talk budget on reasoning.
          // Apply this per attempt so an Auto retry keeps its own defaults.
          if (lane === 'fast' && m === 'accounts/fireworks/models/nemotron-lightning-3p5-30b-a3b') {
            body.reasoning_effort = 'none';
          }
          const r = await fetchImpl(config.endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal: ac.signal });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) return { ok: false, retry: r.status >= 500, unavailable: r.status === 403 || r.status === 404, why: `Upstream ${r.status}`, ms: now() - t0 };
          return { ok: true, res: r, data: d, ms: now() - t0 };
        } catch (e) {
          return { ok: false, retry: true, why: e.name === 'AbortError' ? 'Upstream timed out' : 'Upstream unreachable', ms: now() - t0 };
        } finally {
          clearTimeout(timer);
        }
      }
      const started = now();
      const direct = isDirect(model);
      const fb = direct ? auto : config.models.fallback || auto;
      // Share only the access check, never a villager's prompt or answer.
      // A slow first reply must not serialize a whole burst on a supported model.
      async function directCall() {
        const pending = checking.get(model);
        if (pending) await pending;
        if (unavailableUntil.get(model) > now()) return { unavailable: true, why: 'Model access unavailable' };
        const request = call(model).then(result => {
          if (result.unavailable) unavailableUntil.set(model, now() + 300_000);
          return result;
        });
        if (!pending) {
          const wait = new Promise(resolve => {
            const timer = setTimeout(resolve, 400);
            request.finally(() => { clearTimeout(timer); resolve(); });
          });
          checking.set(model, wait);
          wait.then(() => checking.delete(model));
        }
        return request;
      }
      let out = await (direct ? directCall() : call(model));
      let fallbackFrom = null, fallbackReason = null;
      if (!out.ok && (out.retry || (direct && out.unavailable))) {
        fallbackFrom = model; fallbackReason = out.why;
        out = await call(fb);
      }
      if (!out.ok) return reject('upstream', 502, { fallbackFrom, fallbackReason, latencyMs: now() - started, error: fallbackFrom ? `${fallbackReason}; fallback also failed: ${out.why}` : out.why });
      const { res, data } = out;
      const latencyMs = now() - started;
      const raw = data?.choices?.[0]?.message?.content ?? '';
      // Production add-on 1: the reply is screened here as well as in the browser.
      const out1 = screenOutput(raw, system);
      if (out1.reasons.length) { countSafety('output', out1.reasons); if (out1.drop) totals.safety.dropped++; }
      const text = out1.text;
      const finishReason = data?.choices?.[0]?.finish_reason ?? null;
      const servedModel = data?.model || res.headers?.get?.('llm_provider-x-firerouter-served-model') || (fallbackFrom ? fb : model);
      const u = data?.usage || {};
      const usage = { prompt_tokens: u.prompt_tokens || 0, completion_tokens: u.completion_tokens || 0, cached_tokens: u.prompt_tokens_details?.cached_tokens || 0 };
      const cost = costOf(servedModel, usage);
      s.spend += cost;
      hourly.push({ t: now(), cost });
      vs.spend.push({ t: now(), cost });
      (vs.day ||= []).push({ t: now(), cost });
      totals.ok++; totals.spendUsd += cost; totals.msSum += latencyMs; if (fallbackFrom) totals.fallbacks++;
      noteModel(servedModel, latencyMs, cost);
      if (ckey && cacheableReply(text) && !out1.reasons.length && !fallbackFrom && finishReason !== 'length') {
        cache.set(ckey, { at: now(), text, servedModel, cost });
        while (cache.size > cacheCfg.max) cache.delete(cache.keys().next().value);
      }
      const after = spendStatus(id);
      if (after.hour >= alertAt * caps.hourlyUsd) onAlert({ kind: 'hourly', hourUsd: after.hour, capUsd: caps.hourlyUsd, at: alertAt });
      return { status: 200, body: { text, finishReason, servedModel, latencyMs, usage, costUsd: cost, spend: after, ...(out1.drop ? { replacementReason: 'reply filter' } : {}), ...(fallbackFrom ? { fallbackFrom, fallbackReason } : {}) } };
    }
  }

  function noteModel(m, ms, cost) {
    const k = String(m || 'unknown').replace(/^accounts\/fireworks\/models\//, '');
    const x = byModel.get(k) || { calls: 0, spend: 0, ms: [] };
    x.calls++; x.spend += cost; x.ms.push(ms); if (x.ms.length > 500) x.ms.shift();
    byModel.set(k, x);
    const hk = new Date(now()).toISOString().slice(0, 13);
    const b = buckets.get(hk) || { usd: 0, calls: 0 };
    b.usd += cost; b.calls++;
    buckets.set(hk, b);
    while (buckets.size > 48) buckets.delete(buckets.keys().next().value);
  }
  const pct = (arr, p) => { if (!arr.length) return 0; const a = [...arr].sort((x, y) => x - y); return Math.round(a[Math.min(a.length - 1, Math.floor(p * a.length))]); };

  // Production add-on 2: the spend ledger survives a restart, so restarting
  // the server never resets the hourly cap. Only sums and times are kept.
  function exportState() {
    const t = now();
    return {
      v: 1, savedAt: t,
      hourly: hourly.filter((h) => t - h.t < 3600_000),
      sessions: [...sessions.entries()].filter(([, x]) => x.spend > 0).slice(-2000).map(([k, x]) => [k, +x.spend.toFixed(6)]),
      visitors: [...visitors.entries()].map(([k, x]) => [k, (x.day || []).filter((d) => t - d.t < 86_400_000)]).filter(([, d]) => d.length).slice(-5000),
      buckets: [...buckets.entries()],
      totals: { calls: totals.calls, ok: totals.ok, spendUsd: totals.spendUsd },
    };
  }
  function importState(st) {
    if (!st || st.v !== 1) return false;
    const t = now();
    hourly = (st.hourly || []).filter((h) => Number.isFinite(h.t) && Number.isFinite(h.cost) && t - h.t < 3600_000);
    for (const [k, spend] of st.sessions || []) if (Number.isFinite(spend)) state(String(k)).spend = spend;
    for (const [k, day] of st.visitors || []) {
      const vs = visitorState(String(k));
      vs.day = (day || []).filter((d) => Number.isFinite(d.t) && Number.isFinite(d.cost) && t - d.t < 86_400_000);
      vs.spend = vs.day.filter((d) => t - d.t < 3600_000);
    }
    for (const [k, b] of st.buckets || []) if (b && Number.isFinite(b.usd)) buckets.set(String(k), { usd: b.usd, calls: +b.calls || 0 });
    if (st.totals) { totals.spendUsd += +st.totals.spendUsd || 0; }
    return true;
  }

  // For the admin page (add-on 34).
  function adminStats() {
    const t = now();
    hourly = hourly.filter((h) => t - h.t < 3600_000);
    const activeSessions = [...sessions.values()].filter((x) => x.calls.some((c) => t - c < 600_000)).length;
    const activeVisitors = [...visitors.values()].filter((x) => x.calls.some((c) => t - c < 600_000)).length;
    const top = [...sessions.entries()].sort((a, b) => b[1].spend - a[1].spend).slice(0, 8).map(([id, x]) => ({ id: id.slice(0, 6) + '…', spend: +x.spend.toFixed(4) }));
    return {
      live: !!apiKey, paused, publicDemo,
      caps: { sessionUsd: sessionCap, hourlyUsd: caps.hourlyUsd, visitorHourlyUsd: caps.visitorHourlyUsd ?? 1.5, visitorCallsPerMinute: caps.visitorCallsPerMinute ?? 90, visitorDailyUsd: caps.visitorDailyUsd ?? 4, callsPerMinute: caps.callsPerMinute },
      lastHourUsd: +hourly.reduce((a, h) => a + h.cost, 0).toFixed(4),
      totalUsd: +totals.spendUsd.toFixed(4),
      calls: totals.calls, ok: totals.ok, fallbacks: totals.fallbacks, rejected: { ...totals.rejected },
      avgMs: totals.ok ? Math.round(totals.msSum / totals.ok) : 0,
      sessions: sessions.size, activeSessions, visitors: visitors.size, activeVisitors, topSessions: top,
      // Production add-ons 1 to 3.
      safety: { ...totals.safety, reasons: { ...totals.safety.reasons } },
      cache: { ...cacheStats, savedUsd: +cacheStats.savedUsd.toFixed(4), size: cache.size, hitRate: cacheStats.hits + cacheStats.misses ? +(cacheStats.hits / (cacheStats.hits + cacheStats.misses)).toFixed(3) : 0 },
      alertAt,
      models: [...byModel.entries()].map(([model, x]) => ({ model, calls: x.calls, spend: +x.spend.toFixed(4), p50: pct(x.ms, 0.5), p95: pct(x.ms, 0.95) })).sort((a, b) => b.calls - a.calls),
      hours: [...buckets.entries()].slice(-24).map(([hour, b]) => ({ hour, usd: +b.usd.toFixed(4), calls: b.calls })),
      liveGames: [...sessions.entries()].filter(([, x]) => x.calls.some((c) => t - c < 600_000)).map(([id, x]) => ({ id: id.slice(0, 6) + '…', spend: +x.spend.toFixed(4), callsLastMin: x.calls.filter((c) => t - c < 60_000).length })).slice(0, 30),
    };
  }

  return { think, spendStatus, adminStats, exportState, importState, setPaused: (on) => { paused = !!on; return paused; }, isPaused: () => paused };
}
