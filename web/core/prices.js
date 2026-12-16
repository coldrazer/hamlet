// Fireworks serverless prices, USD per 1M tokens (docs.fireworks.ai/serverless/pricing).
// Check these against the pricing page before the video; they change.
export const PRICES = {
  'nemotron-lightning-3p5-30b-a3b': { input: 0.05, cached: 0.01, output: 0.2 },
  'glm-5p3-flash': { input: 0.15, cached: 0.03, output: 0.5 },
  'gpt-oss-120b': { input: 0.15, cached: 0.015, output: 0.6 },
  'deepseek-v4p1-flash-1214': { input: 0.15, cached: 0.003, output: 0.6 },
  'deepseek-v4p1-flash': { input: 0.3, cached: 0.006, output: 1.2 },
  'deepseek-v4p1-flash-1214-ultrafast': { input: 0.375, cached: 0.0075, output: 1.5 },
  'minimax-m3': { input: 0.3, cached: 0.06, output: 1.2 },
  'glm-5p3': { input: 1.4, cached: 0.26, output: 4.4 },
  'kimi-k3p1-pro-ultrafast': { input: 5, cached: 0.5, output: 25 },
  'kimi-k3p1-pro': { input: 2.0, cached: 0.2, output: 10.0 },
  'qwen3p8-max': { input: 2.0, cached: 0.25, output: 6.0 },
};

// When Nexus Auto serves a model we have no price for, charge the dearest
// listed price so the spend cap errs on the safe side.
export const FALLBACK_PRICE = { input: 5, cached: 0.5, output: 25 };

export function slugOf(model) {
  if (!model) return '';
  const m = String(model).toLowerCase();
  const parts = m.split('/');
  return parts[parts.length - 1];
}

export function priceFor(model) {
  return PRICES[slugOf(model)] || FALLBACK_PRICE;
}

export function costOf(model, usage = {}) {
  const p = priceFor(model);
  const prompt = usage.prompt_tokens || 0;
  const cachedTok = Math.min(prompt, usage.cached_tokens || 0);
  const completion = usage.completion_tokens || 0;
  return ((prompt - cachedTok) * p.input + cachedTok * p.cached + completion * p.output) / 1e6;
}
