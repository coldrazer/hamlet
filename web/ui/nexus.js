// Nexus panels: budget slider, leaderboard, burst result and the end-of-game report.
export function nexusReport(sim) {
  const s = sim.metrics.summary();
  const models = Object.entries(s.byModel).sort((a, b) => b[1].calls - a[1].calls);
  return {
    generated: new Date().toISOString(),
    mode: s.mode === 'demo' ? 'demo (simulated)' : s.mode,
    liveRequests: s.live, failedRequests: s.failed,
    liveReplies: s.liveReplies, simulatedReplies: s.simulatedReplies,
    replacedLiveReplies: s.replacements, fallbackReasons: s.fallbackReasons,
    modelRetries: s.modelRetries,
    routing: sim.settings.routing,
    effort: sim.settings.effort,
    seed: sim.seed,
    errand: sim.errand.id,
    calls: s.calls,
    fastShare: +s.fastShare.toFixed(3),
    escalated: s.escalated,
    fallbacks: s.fallbacks,
    cacheHits: s.cached,
    replays: s.extraCalls,
    spendUsd: +s.liveSpend.toFixed(8),
    simulatedSpendUsd: +s.simulatedSpend.toFixed(8),
    allStrongUsd: +s.strongOnlyCost.toFixed(5),
    savedUsd: +Math.max(0, s.strongOnlyCost - s.cost).toFixed(5),
    cacheSavedUsd: +s.cacheSaved.toFixed(5),
    waitSavedSec: +(s.timeSavedMs / 1000).toFixed(1),
    avgMs: { fast: Math.round(s.fastAvgMs), strong: Math.round(s.strongAvgMs) },
    p95Ms: { fast: Math.round(s.fastP95Ms), strong: Math.round(s.strongP95Ms) },
    tokensPerSec: { fast: Math.round(s.fastTps), strong: Math.round(s.strongTps), peak: Math.round(s.peakTps) },
    models: models.map(([name, m]) => ({ model: name, calls: m.calls, replaced: m.replaced || 0, avgMs: Math.round(m.avgMs), tokensPerSec: Math.round(m.tps), costUsd: +m.cost.toFixed(5), lanes: m.lanes })),
  };
}

export function reasonCounts(reasons) {
  return Object.entries(reasons).map(([reason, count]) => count + ' × ' + reason).join(' · ');
}

export function reportHtml(r, { esc, usd }) {
  const rows = r.models.map((m) => `<tr><td>${esc(m.model)}</td><td class="num">${m.calls}</td><td class="num">${m.avgMs}ms</td><td class="num">${m.tokensPerSec}</td><td class="num">${usd(m.costUsd)}</td></tr>`).join('');
  return `<h3>Nexus report</h3>
    <p class="small">${esc(r.mode)} · ${r.liveReplies} live replies · ${r.simulatedReplies} simulated · ${r.cacheHits} cached</p>
    <p class="small">${r.liveRequests} live responses · ${r.failedRequests} requests failed · ${r.replacedLiveReplies} live responses replaced · ${r.modelRetries} routing fallbacks</p>
    <p class="small">${esc(reasonCounts(r.fallbackReasons))}</p>
    <p class="small">Estimated live spend ${usd(r.spendUsd)} · simulated cost ${usd(r.simulatedSpendUsd)} · ${r.replays} replays</p>
    <p class="small">${r.mode === 'demo (simulated)' ? 'Simulated' : 'Live'} model calls · all-strong estimate ${usd(r.allStrongUsd)} · estimated wait saved ${r.waitSavedSec}s</p>
    <table><thead><tr><th>Served by</th><th class="num">Calls</th><th class="num">Avg</th><th class="num">tok/s</th><th class="num">Cost</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="row" style="margin-top:8px"><button id="reportDownload">Download report (JSON)</button></div>`;
}

export function downloadJson(obj, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
