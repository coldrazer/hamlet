// Production add-on 10: what a flag on one villager line carries. Built from
// the router log entry, so it names the model and lane that actually wrote
// the line. The prompt goes along only when the player leaves it ticked.
export const FLAG_CHOICES = [
  ['rude', 'Rude or hurtful'],
  ['out_of_character', 'Out of character'],
  ['nonsense', 'Doesn’t make sense'],
  ['wrong_facts', 'Gets the village wrong'],
  ['other', 'Something else'],
];

export function flagPayload(sim, entry, { reason = 'other', note = '', includePrompt = true } = {}) {
  if (!entry || !entry.done || !entry.say) return null;
  const v = sim.byId?.[entry.villager];
  const prompt = includePrompt && Array.isArray(entry.req?.messages)
    ? entry.req.messages.map((m) => ({ role: m.role, content: String(m.content).slice(0, 6000) }))
    : null;
  return {
    line: entry.say, reason, note: String(note || '').slice(0, 500),
    villager: v?.first || entry.name || '', intent: entry.intent, lane: entry.lane,
    servedModel: entry.served || '', requestedModel: entry.model || '', source: entry.source || (entry.cached ? 'cache' : 'simulated'),
    latencyMs: entry.latencyMs ?? null, costUsd: entry.cost ?? null, score: entry.score ?? null,
    replacementReason: entry.replacementReason || null,
    game: sim.gameId || '', errand: sim.errand?.custom ? 'custom' : sim.errand?.id || '', day: sim.day?.() ?? null, clock: entry.at || '',
    prompt,
  };
}

// Without a server the flag is copied as plain text instead.
export function flagText(p) {
  return `Hamlet flagged line (${p.reason}): ${p.villager}: “${p.line}” [${p.intent}, ${p.lane}, ${p.servedModel || p.source}${p.latencyMs != null ? `, ${Math.round(p.latencyMs)} ms` : ''}]${p.note ? ` Note: ${p.note}` : ''}`;
}
