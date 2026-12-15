// Spend, latency and lane counts, per villager and for the whole village.
import { costOf, PRICES } from './prices.js';

const STRONG_REF = 'glm-5p3';

export class Metrics {
  constructor() {
    this.calls = [];
    this.total = { calls: 0, fast: 0, strong: 0, escalated: 0, cost: 0, strongOnlyCost: 0, tokens: 0, fastLatency: [], strongLatency: [], simulated: 0, live: 0, failed: 0, extraCalls: 0, extraCost: 0, cached: 0, cacheSaved: 0, fallbacks: 0, fastTps: [], strongTps: [], byModel: {} };
  }
  record(c) {
    const usage = c.usage || {};
    const cost = typeof c.costUsd === 'number' ? c.costUsd : costOf(c.servedModel, usage);
    const strongOnlyCost = costOf(STRONG_REF, usage);
    const tps = usage.completion_tokens && c.latencyMs ? usage.completion_tokens / (c.latencyMs / 1000) : 0;
    const entry = { ...c, cost, strongOnlyCost, tps };
    this.calls.push(entry);
    if (this.calls.length > 4000) this.calls.shift();
    const t = this.total;
    t.calls++;
    t[c.lane]++;
    if (c.escalated) t.escalated++;
    t.cost += cost;
    t.strongOnlyCost += strongOnlyCost;
    t.tokens += (usage.prompt_tokens || 0) + (usage.completion_tokens || 0);
    (c.lane === 'fast' ? t.fastLatency : t.strongLatency).push(c.latencyMs);
    if (tps) (c.lane === 'fast' ? t.fastTps : t.strongTps).push(tps);
    if (c.simulated) t.simulated++; else t.live++;
    if (c.fallbackFrom) t.fallbacks++;
    const name = String(c.servedModel || '?').split('/').pop();
    const m = (t.byModel[name] ||= { calls: 0, cost: 0, ms: 0, tokens: 0, lanes: {} });
    m.calls++; m.cost += cost; m.ms += c.latencyMs || 0; m.tokens += usage.completion_tokens || 0; m.lanes[c.lane] = (m.lanes[c.lane] || 0) + 1;
    return entry;
  }
  // A call outside village play (a what-if replay): counts toward spend,
  // not toward lane shares or latency averages.
  recordExtra(c) {
    const usage = c.usage || {};
    const cost = typeof c.costUsd === 'number' ? c.costUsd : costOf(c.servedModel, usage);
    const entry = { ...c, cost, strongOnlyCost: 0, extra: true };
    this.calls.push(entry);
    if (this.calls.length > 4000) this.calls.shift();
    this.total.extraCalls++;
    this.total.extraCost += cost;
    return entry;
  }
  // A small-talk line reused from the cache: no model call, no cost.
  // `wouldCost` is what the original call cost, which the cache saved.
  recordCached(c) {
    this.total.cached++;
    this.total.cacheSaved += c.wouldCost || 0;
    const entry = { ...c, cost: 0, strongOnlyCost: 0, cached: true };
    this.calls.push(entry);
    if (this.calls.length > 4000) this.calls.shift();
    return entry;
  }
  // Dollars per hour over the last `windowSec` of sim clock.
  perHour(now, windowSec = 60) {
    let sum = 0;
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const c = this.calls[i];
      if (now - c.at > windowSec) break;
      sum += c.cost;
    }
    return (sum / windowSec) * 3600;
  }
  liveSpend() {
    return this.calls.reduce((s, c) => s + (c.simulated ? 0 : c.cost), 0);
  }
  summary() {
    const t = this.total;
    const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
    const p95 = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length * 0.95)] ?? s[s.length - 1]; };
    return {
      calls: t.calls, fast: t.fast, strong: t.strong, escalated: t.escalated,
      fastShare: t.calls ? t.fast / t.calls : 0,
      cost: t.cost, strongOnlyCost: t.strongOnlyCost, tokens: t.tokens,
      fastAvgMs: avg(t.fastLatency), strongAvgMs: avg(t.strongLatency),
      fastP95Ms: p95(t.fastLatency), strongP95Ms: p95(t.strongLatency),
      simulated: t.simulated, live: t.live, failed: t.failed, extraCalls: t.extraCalls, extraCost: t.extraCost,
      cached: t.cached, cacheSaved: t.cacheSaved, fallbacks: t.fallbacks,
      fastTps: avg(t.fastTps), strongTps: avg(t.strongTps), peakTps: Math.max(0, ...t.fastTps.slice(-500), ...t.strongTps.slice(-500)),
      // time a strong-only village would have spent waiting, minus what it actually waited
      timeSavedMs: t.fastLatency.length * Math.max(0, avg(t.strongLatency) - avg(t.fastLatency)),
      byModel: Object.fromEntries(Object.entries(t.byModel).map(([k, m]) => [k, { ...m, avgMs: m.calls ? m.ms / m.calls : 0, tps: m.ms ? m.tokens / (m.ms / 1000) : 0 }])),
    };
  }
}

export { PRICES };
