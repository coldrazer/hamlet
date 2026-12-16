// Hamlet's router: decides whether a thought is small talk (fast lane) or a
// plot turn (strong lane). Effort is one input; importance and spend are others.

export const INTENT_BASE = {
  muse: 0.05,
  small_talk: 0.1,
  gossip: 0.25,
  trade: 0.35,
  react_player: 0.42,
  confront: 0.6,
  plot: 0.85,
  vote: 0.95,
  reflect: 0.3,
};

export const EFFORT = { low: 0.1, normal: 0.45, high: 0.75, max: 1.0 };
export const PLOT_ACTIONS = new Set(['accuse', 'forgive', 'ally', 'report', 'vote']);

export function scoreImportance(req) {
  const parts = [];
  const add = (label, v) => { if (v) parts.push([label, +v.toFixed(2)]); return v; };
  let s = add('intent ' + req.intent, INTENT_BASE[req.intent] ?? 0.2);
  if (req.involvesPlayer) s += add('player', 0.15);
  if (req.playerText) s += add('typed line', 0.1);
  if (req.grudgeWeight) s += add('grudge', 0.2 * req.grudgeWeight);
  if (req.stakes) s += add('stakes', Math.min(0.15, req.stakes));
  if (req.escalated) s += add('escalated', 0.5);
  if (req.repeat) s += add('repeat', -0.05);
  return { score: Math.max(0, Math.min(1.5, s)), parts };
}

export function thresholdFor(effort) {
  const e = EFFORT[effort] ?? EFFORT.normal;
  return 0.78 - 0.5 * e;
}

// spend: { perHourUsd, budgetPerHourUsd } — the guard raises the bar when
// the village is spending faster than the budget allows.
export function budgetBump(spend) {
  if (!spend || !spend.budgetPerHourUsd || !spend.perHourUsd) return 0;
  const over = spend.perHourUsd / spend.budgetPerHourUsd - 1;
  return over > 0 ? Math.min(0.3, 0.3 * over) : 0;
}

export function route(req, settings, spend, config) {
  const { score, parts } = scoreImportance(req);
  const bump = budgetBump(spend);
  const threshold = thresholdFor(settings.effort) + bump;
  let lane = score >= threshold ? 'strong' : 'fast';
  let reason = lane === 'strong' ? 'score at or above threshold' : 'score below threshold';
  if (settings.routing === 'fast-only') { lane = 'fast'; reason = 'fast-only mode'; }
  if (settings.routing === 'strong-only') { lane = 'strong'; reason = 'strong-only mode'; }
  if (req.intent === 'vote' && settings.routing !== 'fast-only') { lane = 'strong'; reason = 'meeting vote'; }
  const model = modelFor(settings.routing, lane, req.villagerId, config?.models);
  return { lane, model, score: +score.toFixed(3), threshold: +threshold.toFixed(3), bump: +bump.toFixed(3), parts, reason, effort: settings.effort };
}

// Stable cast IDs keep assignments independent of the seed, edits and call order.
const deepseek = new Set(['wren', 'liesel', 'corwin']);
const glm = new Set(['garrick', 'mabel', 'aldous', 'elric', 'hester']);

export function modelFor(routing, lane, villagerId, models = {}) {
  const auto = models.auto || 'auto';
  if (routing === 'two-lane' || routing === 'fast-only' || routing === 'strong-only') return models[lane] || auto;
  if (lane === 'strong') return auto;
  if (routing === 'mixed') {
    if (deepseek.has(villagerId)) return models.deepseek || auto;
    if (glm.has(villagerId)) return models.glm || auto;
    return models.economy || auto;
  }
  return routing === 'economy' ? models.economy || auto : auto;
}
