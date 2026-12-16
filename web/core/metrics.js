// A live request can cost tokens even if a local reply replaces its output.
import { costOf, PRICES } from './prices.js';

const STRONG_REF = 'glm-5p3';

function measurements() {
  return { cost: 0, extraCost: 0, extraCalls: 0, strongOnlyCost: 0, tokens: 0,
    fastLatency: [], strongLatency: [], fastTps: [], strongTps: [], byModel: {} };
}

export class Metrics {
  constructor() {
    this.calls = [];
    this.total = { calls: 0, fast: 0, strong: 0, escalated: 0, simulated: 0, live: 0,
      failed: 0, extraCalls: 0, cached: 0, cacheSaved: 0, fallbacks: 0, modelRetries: 0,
      replacements: 0, reasons: {}, upstream: measurements(), demo: measurements() };
  }

  static restore({ total, calls }) {
    const metrics = new Metrics();
    if (total.upstream) {
      metrics.total = total;
    } else {
      // Old saves combined model measurements. Preserve single-source totals.
      // For mixed saves only the retained events have reliable attribution.
      if (total.live && total.simulated) {
        for (const c of calls) {
          if (c.extra) metrics.recordExtra(c);
          else if (!c.cached) metrics.record(c);
        }
      } else {
        const bucket = total.live ? metrics.total.upstream : metrics.total.demo;
        for (const key of Object.keys(bucket)) bucket[key] = total[key] ?? bucket[key];
      }
      for (const key of Object.keys(metrics.total)) {
        if (key in total) metrics.total[key] = total[key];
      }
      metrics.total.modelRetries = total.fallbacks || 0;
    }
    metrics.calls = calls;
    return metrics;
  }

  append(entry) {
    this.calls.push(entry);
    if (this.calls.length > 4000) this.calls.shift();
    return entry;
  }

  record(c) {
    const usage = c.usage || {};
    const cost = c.costUsd ?? costOf(c.servedModel, usage);
    const strongOnlyCost = costOf(STRONG_REF, usage);
    const tps = usage.completion_tokens && c.latencyMs ? usage.completion_tokens / (c.latencyMs / 1000) : 0;
    const t = this.total;
    t.calls++;
    t[c.lane]++;
    if (c.escalated) t.escalated++;
    if (c.simulated) t.simulated++; else t.live++;
    if (c.fallbackFrom) t.modelRetries++;
    if (c.fallbackFrom || c.replacementReason) t.fallbacks++;
    if (c.replacementReason) {
      if (!c.simulated) t.replacements++;
      t.reasons[c.replacementReason] = (t.reasons[c.replacementReason] || 0) + 1;
    }

    const bucket = c.simulated ? t.demo : t.upstream;
    bucket.cost += cost;
    bucket.strongOnlyCost += strongOnlyCost;
    bucket.tokens += (usage.prompt_tokens || 0) + (usage.completion_tokens || 0);
    bucket[c.lane + 'Latency'].push(c.latencyMs);
    if (tps) bucket[c.lane + 'Tps'].push(tps);
    const name = String(c.servedModel || '?').split('/').pop();
    const m = (bucket.byModel[name] ||= { calls: 0, cost: 0, ms: 0, tokens: 0, lanes: {} });
    m.calls++; m.cost += cost; m.ms += c.latencyMs || 0; m.tokens += usage.completion_tokens || 0; m.lanes[c.lane] = (m.lanes[c.lane] || 0) + 1;
    if (c.replacementReason) m.replaced = (m.replaced || 0) + 1;
    return this.append({ ...c, cost, strongOnlyCost, tps });
  }

  // Replays count toward spend, not lane shares or latency averages.
  recordExtra(c) {
    const cost = c.costUsd ?? costOf(c.servedModel, c.usage);
    const bucket = c.simulated ? this.total.demo : this.total.upstream;
    this.total.extraCalls++;
    bucket.extraCalls++;
    bucket.extraCost += cost;
    return this.append({ ...c, cost, strongOnlyCost: 0, extra: true });
  }

  recordCached(c) {
    this.total.cached++;
    this.total.cacheSaved += c.wouldCost || 0;
    return this.append({ ...c, cost: 0, strongOnlyCost: 0, cached: true });
  }

  // Pure demos show simulated benchmarks. Once live play starts, synthetic
  // speed and spend never enter the live measurements or the budget guard.
  hasLive() {
    const t = this.total;
    return !!(t.live || t.failed || t.upstream.extraCalls);
  }

  perHour(now, windowSec = 60) {
    let sum = 0;
    const live = this.hasLive();
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const c = this.calls[i];
      if (now - c.at > windowSec) break;
      if (!live || !c.simulated) sum += c.cost;
    }
    return (sum / windowSec) * 3600;
  }

  liveSpend() {
    const { cost, extraCost } = this.total.upstream;
    return cost + extraCost;
  }

  summary() {
    const t = this.total;
    const hasLive = this.hasLive();
    const b = hasLive ? t.upstream : t.demo;
    const simulatedReplies = t.simulated + t.replacements;
    const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
    const p95 = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length * 0.95)] ?? s[s.length - 1]; };
    return {
      calls: t.calls, fast: t.fast, strong: t.strong, escalated: t.escalated,
      fastShare: t.calls ? t.fast / t.calls : 0,
      hasLive, mode: !hasLive ? 'demo' : simulatedReplies || t.demo.extraCalls ? 'mixed' : 'live',
      cost: b.cost, extraCost: b.extraCost, spend: b.cost + b.extraCost,
      liveSpend: this.liveSpend(), simulatedSpend: t.demo.cost + t.demo.extraCost,
      strongOnlyCost: b.strongOnlyCost, tokens: b.tokens,
      fastAvgMs: avg(b.fastLatency), strongAvgMs: avg(b.strongLatency),
      fastP95Ms: p95(b.fastLatency), strongP95Ms: p95(b.strongLatency),
      simulated: t.simulated, live: t.live, failed: t.failed, extraCalls: t.extraCalls,
      liveReplies: t.live - t.replacements, simulatedReplies, replacements: t.replacements,
      fallbackReasons: { ...t.reasons }, modelRetries: t.modelRetries,
      cached: t.cached, cacheSaved: t.cacheSaved, fallbacks: t.fallbacks,
      fastTps: avg(b.fastTps), strongTps: avg(b.strongTps), peakTps: Math.max(0, ...b.fastTps.slice(-500), ...b.strongTps.slice(-500)),
      timeSavedMs: b.fastLatency.length * Math.max(0, avg(b.strongLatency) - avg(b.fastLatency)),
      byModel: Object.fromEntries(Object.entries(b.byModel).map(([k, m]) => [k, { ...m, avgMs: m.calls ? m.ms / m.calls : 0, tps: m.ms ? m.tokens / (m.ms / 1000) : 0 }])),
    };
  }
}

export { PRICES };
